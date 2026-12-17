import crypto from "node:crypto";
import { Pool, types, type PoolClient } from "pg";
import {
  getPostgresConnectionString,
  isPostgresConfigured,
} from "@/lib/supabase/env";
import { getDb, plainRow, plainRows } from "./sqlite-db";

// Ensure PostgreSQL returns identical JS scalar types as SQLite:
// - DATE (1082) stays raw 'YYYY-MM-DD' string
// - TIMESTAMPTZ (1184) & TIMESTAMP (1114) become UTC ISO strings
// - NUMERIC (1700) & INT8/BIGINT (20) become JS numbers
types.setTypeParser(1082, (val: string) => val);
types.setTypeParser(1184, (val: string) => new Date(val).toISOString());
types.setTypeParser(1114, (val: string) =>
  new Date(val.endsWith("Z") ? val : `${val}Z`).toISOString()
);
types.setTypeParser(1700, (val: string) => Number(val));
types.setTypeParser(20, (val: string) => Number(val));

export interface DbClient {
  readonly dialect: "sqlite" | "postgres";
  queryOne<T extends Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<T | null>;
  queryAll<T extends Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<T[]>;
  execute(sql: string, params?: unknown[]): Promise<{ rowCount: number }>;
}

export interface TestPgExecutor {
  query(
    sql: string,
    params?: unknown[]
  ): Promise<{ rows: Record<string, unknown>[]; affectedRows?: number }>;
}

const globalForPg = globalThis as unknown as {
  __shongiPgPool?: Pool;
  __shongiPgConnKey?: string;
  __shongiPgBootstrapped?: Promise<void>;
  __shongiTestPgExecutor?: TestPgExecutor | null;
};

export function setTestPgExecutor(executor: TestPgExecutor | null) {
  globalForPg.__shongiTestPgExecutor = executor;
  globalForPg.__shongiPgBootstrapped = undefined;
}

export function isUsingPostgres(): boolean {
  return Boolean(globalForPg.__shongiTestPgExecutor) || isPostgresConfigured();
}

/**
 * Safely converts positional `?` SQL placeholders into PostgreSQL `$1, $2, ...`
 * while preserving any `?` characters inside single-quoted string literals.
 */
export function convertPlaceholdersToPg(sql: string): string {
  let out = "";
  let index = 0;
  let inSingleQuote = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingleQuote && sql[i + 1] === "'") {
        out += sql[i + 1];
        i++;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }
    if (ch === "?" && !inSingleQuote) {
      index += 1;
      out += `$${index}`;
      continue;
    }
    out += ch;
  }
  return out;
}

function normalizeSqliteParam(val: unknown): string | number | null | Uint8Array {
  if (val === undefined || val === null) return null;
  if (typeof val === "boolean") return val ? 1 : 0;
  if (typeof val === "number" || typeof val === "string") return val;
  if (val instanceof Uint8Array) return val;
  return String(val);
}

function normalizePgParam(val: unknown): unknown {
  if (val === undefined) return null;
  return val;
}

function normalizeRowValues<T extends Record<string, unknown>>(
  row: Record<string, unknown> | null | undefined
): T | null {
  if (!row || typeof row !== "object") return null;
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(row)) {
    if (val instanceof Date) {
      // Preserve DATE-only columns (local_date) as YYYY-MM-DD and timestamps as ISO UTC
      if (key === "local_date") {
        out[key] = val.toISOString().slice(0, 10);
      } else {
        out[key] = val.toISOString();
      }
    } else if (typeof val === "bigint") {
      out[key] = Number(val);
    } else {
      out[key] = val;
    }
  }
  return out as T;
}

function buildPgPoolConfig(rawConnString: string) {
  let cleanConnString = rawConnString;
  let isLocalHost = false;
  try {
    const parsed = new URL(rawConnString);
    isLocalHost =
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "::1";
    // Strip sslmode / pgbouncer / supa params that conflict with node-postgres ssl option
    parsed.searchParams.delete("sslmode");
    parsed.searchParams.delete("supa");
    parsed.searchParams.delete("pgbouncer");
    cleanConnString = parsed.toString();
  } catch {
    // Keep raw string if non-standard URL format
  }

  return {
    connectionString: cleanConnString,
    ssl: isLocalHost ? false : { rejectUnauthorized: false },
    max: 5,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: true,
  };
}

function getPgPool(): Pool {
  const connStr = getPostgresConnectionString();
  if (!connStr) {
    throw new Error("PostgreSQL connection string (POSTGRES_URL) is not configured.");
  }
  if (globalForPg.__shongiPgPool && globalForPg.__shongiPgConnKey === connStr) {
    return globalForPg.__shongiPgPool;
  }
  const pool = new Pool(buildPgPoolConfig(connStr));
  globalForPg.__shongiPgPool = pool;
  globalForPg.__shongiPgConnKey = connStr;
  globalForPg.__shongiPgBootstrapped = undefined;
  return pool;
}

async function ensurePgBootstrap(
  runRaw: (sql: string) => Promise<unknown>
): Promise<void> {
  if (!globalForPg.__shongiPgBootstrapped) {
    globalForPg.__shongiPgBootstrapped = (async () => {
      await runRaw("CREATE SCHEMA IF NOT EXISTS private");
      await runRaw(`
        CREATE TABLE IF NOT EXISTS private.realtime_events (
          seq BIGSERIAL PRIMARY KEY,
          target_user_id UUID NOT NULL,
          event_type TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          created_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await runRaw(`
        CREATE INDEX IF NOT EXISTS idx_private_realtime_user_seq
          ON private.realtime_events (target_user_id, seq)
      `);
      // Idempotently ensure additive Today Experience tables exist on hosted Postgres
      await runRaw(`
        DO $$
        BEGIN
          IF EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conrelid = 'public.notifications'::regclass
              AND conname = 'notifications_category_check'
          ) THEN
            ALTER TABLE public.notifications DROP CONSTRAINT notifications_category_check;
          END IF;
          ALTER TABLE public.notifications ADD CONSTRAINT notifications_category_check
            CHECK (category IN (
              'sos', 'medicines', 'meals', 'games', 'check_ins', 'emergency', 'invites', 'nudges',
              'moments', 'memories', 'garden', 'fun', 'letters', 'ludo', 'adda',
              'appointments', 'refills', 'tasks', 'system_test'
            ));
        EXCEPTION WHEN undefined_table THEN NULL;
        END $$;
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.family_moments (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          pool_id uuid NOT NULL REFERENCES public.family_pools(id) ON DELETE CASCADE,
          sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          moment_type text NOT NULL CHECK (moment_type IN ('love', 'hug', 'good_morning', 'good_night', 'voice', 'photo', 'note')),
          message_text text NOT NULL DEFAULT '',
          audio_data_url text,
          photo_data_url text,
          reply_to_moment_id uuid REFERENCES public.family_moments(id) ON DELETE SET NULL,
          read_at_utc timestamptz,
          idempotency_key text,
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.moment_reactions (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          moment_id uuid NOT NULL REFERENCES public.family_moments(id) ON DELETE CASCADE,
          user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          reaction_key text NOT NULL CHECK (reaction_key IN ('heart', 'hug', 'smile', 'pray')),
          created_at_utc timestamptz NOT NULL DEFAULT now(),
          UNIQUE (moment_id, user_id)
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.mood_entries (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          local_date date NOT NULL,
          mood_level text NOT NULL CHECK (mood_level IN ('great', 'good', 'okay', 'sad', 'unwell')),
          note text NOT NULL DEFAULT '',
          audio_data_url text,
          is_shared boolean NOT NULL DEFAULT false,
          shared_with_user_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.family_gardens (
          garden_key text PRIMARY KEY,
          pool_id uuid REFERENCES public.family_pools(id) ON DELETE CASCADE,
          owner_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
          stage integer NOT NULL DEFAULT 1,
          leaves_count integer NOT NULL DEFAULT 0,
          flowers_count integer NOT NULL DEFAULT 0,
          butterflies_count integer NOT NULL DEFAULT 0,
          plants_count integer NOT NULL DEFAULT 0,
          hearts_count integer NOT NULL DEFAULT 0,
          decorations_json jsonb NOT NULL DEFAULT '[]'::jsonb,
          updated_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.garden_events (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          garden_key text NOT NULL REFERENCES public.family_gardens(garden_key) ON DELETE CASCADE,
          pool_id uuid REFERENCES public.family_pools(id) ON DELETE CASCADE,
          actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          event_kind text NOT NULL,
          reward_type text NOT NULL,
          label_en text NOT NULL,
          label_bn text NOT NULL,
          dedupe_key text NOT NULL UNIQUE,
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.family_memories (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          pool_id uuid REFERENCES public.family_pools(id) ON DELETE CASCADE,
          uploader_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          caption text NOT NULL DEFAULT '',
          voice_caption_url text,
          image_data_url text NOT NULL,
          captured_date date NOT NULL,
          audience_scope text NOT NULL DEFAULT 'family',
          audience_user_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
          is_favorite boolean NOT NULL DEFAULT false,
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.memory_reactions (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          memory_id uuid NOT NULL REFERENCES public.family_memories(id) ON DELETE CASCADE,
          user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          reaction_key text NOT NULL DEFAULT 'heart',
          created_at_utc timestamptz NOT NULL DEFAULT now(),
          UNIQUE (memory_id, user_id)
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.memory_comments (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          memory_id uuid NOT NULL REFERENCES public.family_memories(id) ON DELETE CASCADE,
          author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          body text NOT NULL,
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.daily_fun_progress (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          local_date date NOT NULL,
          activity_id text NOT NULL,
          activity_kind text NOT NULL,
          completed boolean NOT NULL DEFAULT true,
          created_at_utc timestamptz NOT NULL DEFAULT now(),
          UNIQUE (user_id, local_date, activity_id)
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.user_today_preferences (
          user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
          preferred_city text NOT NULL DEFAULT '',
          city_lat double precision,
          city_lng double precision,
          companion_voice_lang text NOT NULL DEFAULT 'bn-BD',
          notify_moments boolean NOT NULL DEFAULT true,
          notify_memories boolean NOT NULL DEFAULT true,
          notify_garden boolean NOT NULL DEFAULT true,
          notify_fun boolean NOT NULL DEFAULT false,
          updated_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      // Idempotently ensure additive Medicines & Osudh Chokh columns & tables exist
      await runRaw(`
        DO $$
        BEGIN
          ALTER TABLE public.medication_schedules
            ADD COLUMN IF NOT EXISTS strength_value text,
            ADD COLUMN IF NOT EXISTS strength_unit text,
            ADD COLUMN IF NOT EXISTS dosage_form text,
            ADD COLUMN IF NOT EXISTS food_instruction text,
            ADD COLUMN IF NOT EXISTS schedule_type text NOT NULL DEFAULT 'daily',
            ADD COLUMN IF NOT EXISTS weekdays_json jsonb,
            ADD COLUMN IF NOT EXISTS interval_hours integer,
            ADD COLUMN IF NOT EXISTS start_date date,
            ADD COLUMN IF NOT EXISTS end_date date,
            ADD COLUMN IF NOT EXISTS duration_value integer,
            ADD COLUMN IF NOT EXISTS duration_unit text,
            ADD COLUMN IF NOT EXISTS duration_type text NOT NULL DEFAULT 'ongoing',
            ADD COLUMN IF NOT EXISTS prescription_id uuid,
            ADD COLUMN IF NOT EXISTS prescription_medicine_id uuid,
            ADD COLUMN IF NOT EXISTS dose_quantity_num double precision,
            ADD COLUMN IF NOT EXISTS dose_quantity_unit text,
            ADD COLUMN IF NOT EXISTS skip_elapsed_on_start boolean NOT NULL DEFAULT false,
            ADD COLUMN IF NOT EXISTS course_status text NOT NULL DEFAULT 'active',
            ADD COLUMN IF NOT EXISTS course_notes text NOT NULL DEFAULT '';
        EXCEPTION WHEN undefined_table THEN NULL;
        END $$;
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.prescriptions (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          patient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          uploaded_by_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          prescription_date date,
          doctor_name text,
          doctor_reg_no text,
          hospital_name text,
          patient_name_extracted text,
          patient_mismatch_warning boolean NOT NULL DEFAULT false,
          document_language text NOT NULL DEFAULT 'unknown',
          extracted_text text NOT NULL DEFAULT '',
          general_instructions_json jsonb NOT NULL DEFAULT '[]'::jsonb,
          unresolved_fields_json jsonb NOT NULL DEFAULT '[]'::jsonb,
          review_status text NOT NULL DEFAULT 'draft',
          ai_provider text NOT NULL DEFAULT 'none',
          ai_status text NOT NULL DEFAULT 'manual',
          shared_with_family boolean NOT NULL DEFAULT false,
          content_hash text,
          duplicate_of_prescription_id uuid REFERENCES public.prescriptions(id) ON DELETE SET NULL,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.prescription_pages (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          prescription_id uuid NOT NULL REFERENCES public.prescriptions(id) ON DELETE CASCADE,
          page_number integer NOT NULL DEFAULT 1,
          mime_type text NOT NULL,
          file_name text NOT NULL DEFAULT 'prescription',
          original_data_url text NOT NULL,
          processed_data_url text,
          width integer,
          height integer,
          quality_report_json jsonb,
          created_at timestamptz NOT NULL DEFAULT now(),
          UNIQUE (prescription_id, page_number)
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.prescription_medicines (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          prescription_id uuid NOT NULL REFERENCES public.prescriptions(id) ON DELETE CASCADE,
          sort_order integer NOT NULL DEFAULT 0,
          original_text text NOT NULL DEFAULT '',
          brand_name text,
          generic_name text,
          dosage_form text,
          strength_value text,
          strength_unit text,
          prescribed_quantity text,
          prescribed_quantity_unit text,
          administration_route text,
          frequency_raw text,
          morning_quantity double precision,
          afternoon_quantity double precision,
          evening_quantity double precision,
          night_quantity double precision,
          exact_time_instructions text,
          interval_instructions text,
          food_instructions text,
          duration_value integer,
          duration_unit text,
          duration_type text NOT NULL DEFAULT 'unknown',
          proposed_start_date date,
          proposed_end_date date,
          as_needed boolean NOT NULL DEFAULT false,
          special_instructions text,
          phases_json jsonb NOT NULL DEFAULT '[]'::jsonb,
          source_page integer NOT NULL DEFAULT 1,
          source_bbox_json jsonb,
          field_evidence_json jsonb NOT NULL DEFAULT '{}'::jsonb,
          field_review_status_json jsonb NOT NULL DEFAULT '{}'::jsonb,
          unresolved_fields_json jsonb NOT NULL DEFAULT '[]'::jsonb,
          review_status text NOT NULL DEFAULT 'needs_review',
          needs_doctor_clarification boolean NOT NULL DEFAULT false,
          confirmed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
          confirmed_at timestamptz,
          linked_schedule_ids_json jsonb NOT NULL DEFAULT '[]'::jsonb,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.prescription_investigations (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          prescription_id uuid REFERENCES public.prescriptions(id) ON DELETE SET NULL,
          patient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          name text NOT NULL,
          notes text NOT NULL DEFAULT '',
          status text NOT NULL DEFAULT 'proposed',
          due_date date,
          attachment_name text,
          attachment_data_url text,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.follow_up_appointments (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          prescription_id uuid REFERENCES public.prescriptions(id) ON DELETE SET NULL,
          patient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          title text NOT NULL,
          doctor_name text NOT NULL DEFAULT '',
          hospital_name text NOT NULL DEFAULT '',
          relative_instruction text NOT NULL DEFAULT '',
          scheduled_date date,
          notes text NOT NULL DEFAULT '',
          status text NOT NULL DEFAULT 'proposed',
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.medicine_inventory (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          patient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          schedule_group_key text NOT NULL,
          primary_schedule_id uuid REFERENCES public.medication_schedules(id) ON DELETE SET NULL,
          medicine_name text NOT NULL,
          strength_label text NOT NULL DEFAULT '',
          dosage_form text NOT NULL DEFAULT 'Tablet',
          available_quantity double precision,
          quantity_unit text NOT NULL DEFAULT 'tablets',
          package_size integer,
          purchase_date date,
          expiry_date date,
          batch_number text,
          low_stock_threshold integer NOT NULL DEFAULT 5,
          pharmacy_name text NOT NULL DEFAULT '',
          pharmacy_phone text NOT NULL DEFAULT '',
          updated_at timestamptz NOT NULL DEFAULT now(),
          UNIQUE (patient_id, schedule_group_key)
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.medicine_inventory_transactions (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          inventory_id uuid NOT NULL REFERENCES public.medicine_inventory(id) ON DELETE CASCADE,
          patient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          delta_quantity double precision NOT NULL,
          unit text NOT NULL,
          reason text NOT NULL,
          note text NOT NULL DEFAULT '',
          actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          related_occurrence_id uuid REFERENCES public.dose_occurrences(id) ON DELETE SET NULL,
          created_at timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.medicine_refill_requests (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          patient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          inventory_id uuid REFERENCES public.medicine_inventory(id) ON DELETE SET NULL,
          bazar_item_id uuid,
          medicine_name text NOT NULL,
          strength_label text NOT NULL DEFAULT '',
          dosage_form text NOT NULL DEFAULT 'Tablet',
          requested_quantity integer NOT NULL DEFAULT 1,
          quantity_unit text NOT NULL DEFAULT 'tablets',
          prescription_id uuid REFERENCES public.prescriptions(id) ON DELETE SET NULL,
          assigned_to_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
          status text NOT NULL DEFAULT 'requested',
          purchased_by_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
          purchased_quantity integer,
          purchased_at timestamptz,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.medicine_voice_reminders (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          patient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          schedule_id uuid REFERENCES public.medication_schedules(id) ON DELETE SET NULL,
          recorded_by_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          medicine_label text NOT NULL DEFAULT '',
          script_bn text NOT NULL DEFAULT '',
          audio_data_url text NOT NULL,
          enabled boolean NOT NULL DEFAULT true,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.medicine_notification_settings (
          user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
          discreet_lock_screen boolean NOT NULL DEFAULT false,
          remind_upcoming boolean NOT NULL DEFAULT true,
          remind_due boolean NOT NULL DEFAULT true,
          remind_followup boolean NOT NULL DEFAULT true,
          remind_low_stock boolean NOT NULL DEFAULT true,
          remind_course_end boolean NOT NULL DEFAULT true,
          remind_appointments boolean NOT NULL DEFAULT true,
          remind_family_voice boolean NOT NULL DEFAULT true,
          quiet_start text NOT NULL DEFAULT '22:30',
          quiet_end text NOT NULL DEFAULT '07:00',
          updated_at timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.medicine_audit_events (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          patient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          event_type text NOT NULL,
          entity_type text NOT NULL,
          entity_id text NOT NULL,
          summary text NOT NULL DEFAULT '',
          created_at timestamptz NOT NULL DEFAULT now()
        )
      `);
      // Living Veranda (Adda) additive schema bootstrap
      await runRaw(`
        DO $$
        BEGIN
          IF EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conrelid = 'public.notifications'::regclass
              AND conname = 'notifications_category_check'
          ) THEN
            ALTER TABLE public.notifications DROP CONSTRAINT notifications_category_check;
          END IF;
          ALTER TABLE public.notifications ADD CONSTRAINT notifications_category_check
            CHECK (category IN (
              'sos', 'medicines', 'meals', 'games', 'check_ins', 'emergency', 'invites', 'nudges',
              'moments', 'memories', 'garden', 'fun', 'letters', 'ludo', 'adda',
              'appointments', 'refills', 'tasks', 'system_test'
            ));
        EXCEPTION WHEN undefined_table THEN NULL;
        END $$;
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.adda_preferences (
          user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
          view_mode text NOT NULL DEFAULT 'veranda',
          companion_id text NOT NULL DEFAULT 'tuni',
          preferred_address text NOT NULL DEFAULT '',
          atmosphere_override text NOT NULL DEFAULT 'auto',
          ambient_sound_enabled boolean NOT NULL DEFAULT false,
          animations_enabled boolean NOT NULL DEFAULT true,
          memory_consent_enabled boolean NOT NULL DEFAULT false,
          updated_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.companion_memories (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          category text NOT NULL DEFAULT 'topic',
          summary_text text NOT NULL,
          follow_up_date date,
          confirmed_by_user boolean NOT NULL DEFAULT true,
          expires_at_utc timestamptz,
          created_at_utc timestamptz NOT NULL DEFAULT now(),
          updated_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.family_memory_albums (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          pool_id uuid NOT NULL REFERENCES public.family_pools(id) ON DELETE CASCADE,
          creator_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          title text NOT NULL,
          description text NOT NULL DEFAULT '',
          cover_photo_url text,
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        DO $$
        BEGIN
          ALTER TABLE public.family_memories
            ADD COLUMN IF NOT EXISTS album_id uuid REFERENCES public.family_memory_albums(id) ON DELETE SET NULL,
            ADD COLUMN IF NOT EXISTS location_label text NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS people_labels_json jsonb NOT NULL DEFAULT '[]'::jsonb;
        EXCEPTION WHEN undefined_table THEN NULL;
        END $$;
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.memory_voice_stories (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          memory_id uuid NOT NULL REFERENCES public.family_memories(id) ON DELETE CASCADE,
          pool_id uuid REFERENCES public.family_pools(id) ON DELETE CASCADE,
          author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          audio_data_url text NOT NULL,
          duration_seconds integer NOT NULL DEFAULT 0,
          transcript_note text NOT NULL DEFAULT '',
          shared_with_family boolean NOT NULL DEFAULT false,
          recipient_ids_json jsonb NOT NULL DEFAULT '[]'::jsonb,
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.family_letters (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          pool_id uuid NOT NULL REFERENCES public.family_pools(id) ON DELETE CASCADE,
          sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          title text NOT NULL DEFAULT '',
          body_text text NOT NULL DEFAULT '',
          paper_style text NOT NULL DEFAULT 'ivory',
          audio_data_url text,
          photo_data_url text,
          video_data_url text,
          drawing_data_url text,
          status text NOT NULL DEFAULT 'sent',
          is_favorite boolean NOT NULL DEFAULT false,
          is_archived boolean NOT NULL DEFAULT false,
          read_at_utc timestamptz,
          created_at_utc timestamptz NOT NULL DEFAULT now(),
          updated_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.family_letter_replies (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          letter_id uuid NOT NULL REFERENCES public.family_letters(id) ON DELETE CASCADE,
          author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          body_text text NOT NULL DEFAULT '',
          audio_data_url text,
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.garden_plants (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          garden_key text NOT NULL REFERENCES public.family_gardens(garden_key) ON DELETE CASCADE,
          pool_id uuid REFERENCES public.family_pools(id) ON DELETE CASCADE,
          planted_by_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          variety text NOT NULL,
          plot_x integer NOT NULL DEFAULT 50,
          plot_y integer NOT NULL DEFAULT 55,
          growth_stage integer NOT NULL DEFAULT 1,
          water_count integer NOT NULL DEFAULT 0,
          last_watered_by_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
          last_watered_at_utc timestamptz,
          voice_note_url text,
          note_text text NOT NULL DEFAULT '',
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.garden_contributions (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          garden_key text NOT NULL REFERENCES public.family_gardens(garden_key) ON DELETE CASCADE,
          pool_id uuid REFERENCES public.family_pools(id) ON DELETE CASCADE,
          actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          action_kind text NOT NULL,
          plant_id uuid REFERENCES public.garden_plants(id) ON DELETE SET NULL,
          variety text,
          message_text text NOT NULL DEFAULT '',
          voice_note_url text,
          idempotency_key text,
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.courtyard_game_progress (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          game_key text NOT NULL,
          sessions_played integer NOT NULL DEFAULT 0,
          best_score integer NOT NULL DEFAULT 0,
          difficulty text NOT NULL DEFAULT 'relaxed',
          state_json jsonb NOT NULL DEFAULT '{}'::jsonb,
          last_played_at_utc timestamptz NOT NULL DEFAULT now(),
          UNIQUE (user_id, game_key)
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.ludo_rooms (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          pool_id uuid REFERENCES public.family_pools(id) ON DELETE CASCADE,
          host_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          guest_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
          mode text NOT NULL DEFAULT 'family',
          status text NOT NULL DEFAULT 'waiting',
          invite_code text NOT NULL,
          state_json jsonb NOT NULL,
          updated_at_utc timestamptz NOT NULL DEFAULT now(),
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.ludo_moves (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          room_id uuid NOT NULL REFERENCES public.ludo_rooms(id) ON DELETE CASCADE,
          actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          turn_number integer NOT NULL,
          action_type text NOT NULL,
          payload_json jsonb NOT NULL DEFAULT '{}'::jsonb,
          idempotency_key text,
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.leisure_playback_state (
          user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          item_id text NOT NULL,
          is_favorite boolean NOT NULL DEFAULT false,
          last_position_sec integer NOT NULL DEFAULT 0,
          play_count integer NOT NULL DEFAULT 0,
          last_played_at_utc timestamptz,
          PRIMARY KEY (user_id, item_id)
        )
      `);
      // Phase 1-3 Caregiver Experience additive columns & tables (idempotent)
      await runRaw(`
        ALTER TABLE public.profiles
          ADD COLUMN IF NOT EXISTS avatar_url text NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS city text NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS country text NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS low_data_mode boolean NOT NULL DEFAULT false,
          ADD COLUMN IF NOT EXISTS auto_download_media boolean NOT NULL DEFAULT true,
          ADD COLUMN IF NOT EXISTS bengali_calendar_opt_in boolean NOT NULL DEFAULT false,
          ADD COLUMN IF NOT EXISTS ramadan_routine_opt_in boolean NOT NULL DEFAULT false,
          ADD COLUMN IF NOT EXISTS analytics_consent boolean NOT NULL DEFAULT false,
          ADD COLUMN IF NOT EXISTS ai_processing_consent boolean NOT NULL DEFAULT true,
          ADD COLUMN IF NOT EXISTS deleted_at timestamptz
      `);
      await runRaw(`
        ALTER TABLE public.guardian_sharing_grants
          ADD COLUMN IF NOT EXISTS role_template text NOT NULL DEFAULT 'co_caregiver',
          ADD COLUMN IF NOT EXISTS relationship_to_parent text NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS parent_facing_nickname text NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS share_financial boolean NOT NULL DEFAULT false,
          ADD COLUMN IF NOT EXISTS connected_since_utc timestamptz
      `);
      await runRaw(`
        ALTER TABLE public.notification_preferences
          ADD COLUMN IF NOT EXISTS preset text NOT NULL DEFAULT 'balanced',
          ADD COLUMN IF NOT EXISTS event_matrix_json jsonb NOT NULL DEFAULT '{}'::jsonb,
          ADD COLUMN IF NOT EXISTS emergency_bypass_quiet boolean NOT NULL DEFAULT true,
          ADD COLUMN IF NOT EXISTS digest_time_hhmm text NOT NULL DEFAULT '20:00',
          ADD COLUMN IF NOT EXISTS travel_timezone text
      `);
      await runRaw(`
        ALTER TABLE public.sos_incidents
          ADD COLUMN IF NOT EXISTS active_responder_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.caregiver_availability (
          user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
          work_start_hhmm text NOT NULL DEFAULT '09:00',
          work_end_hhmm text NOT NULL DEFAULT '17:30',
          sleep_start_hhmm text NOT NULL DEFAULT '23:00',
          sleep_end_hhmm text NOT NULL DEFAULT '07:00',
          weekend_days_json jsonb NOT NULL DEFAULT '[0,6]'::jsonb,
          call_window_start_hhmm text NOT NULL DEFAULT '18:00',
          call_window_end_hhmm text NOT NULL DEFAULT '21:30',
          share_call_hours boolean NOT NULL DEFAULT false,
          temporary_absence_enabled boolean NOT NULL DEFAULT false,
          absence_start_utc timestamptz,
          absence_end_utc timestamptz,
          absence_note text NOT NULL DEFAULT '',
          backup_contact_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
          backup_contact_name text NOT NULL DEFAULT '',
          backup_contact_phone text NOT NULL DEFAULT '',
          updated_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.sos_coordination_events (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          incident_id uuid NOT NULL REFERENCES public.sos_incidents(id) ON DELETE CASCADE,
          actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          event_type text NOT NULL,
          note text NOT NULL DEFAULT '',
          target_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
          idempotency_key text,
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.care_tasks (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          pool_id uuid NOT NULL REFERENCES public.family_pools(id) ON DELETE CASCADE,
          guardian_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          title text NOT NULL,
          instructions text NOT NULL DEFAULT '',
          category text NOT NULL DEFAULT 'general',
          owner_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
          backup_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
          created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          due_at_utc timestamptz,
          due_local_date date,
          timezone text NOT NULL DEFAULT 'Asia/Dhaka',
          recurrence_rule text NOT NULL DEFAULT 'none',
          status text NOT NULL DEFAULT 'open',
          linked_appointment_id uuid,
          version integer NOT NULL DEFAULT 1,
          created_at_utc timestamptz NOT NULL DEFAULT now(),
          updated_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.care_task_events (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          task_id uuid NOT NULL REFERENCES public.care_tasks(id) ON DELETE CASCADE,
          actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          action text NOT NULL,
          note text NOT NULL DEFAULT '',
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.caregiver_coverage_requests (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          pool_id uuid NOT NULL REFERENCES public.family_pools(id) ON DELETE CASCADE,
          guardian_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          requester_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          assignee_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
          start_at_utc timestamptz NOT NULL,
          end_at_utc timestamptz NOT NULL,
          note text NOT NULL DEFAULT '',
          status text NOT NULL DEFAULT 'pending',
          responded_at_utc timestamptz,
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.family_coordination_notes (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          pool_id uuid NOT NULL REFERENCES public.family_pools(id) ON DELETE CASCADE,
          guardian_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          recipient_ids_json jsonb NOT NULL DEFAULT '[]'::jsonb,
          body_text text NOT NULL,
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.caregiver_feedback (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          category text NOT NULL DEFAULT 'general',
          message text NOT NULL,
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      // Phase 4-7 Caregiver Experience tables (idempotent full schema parity on hosted Postgres)
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.doctor_appointments (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          pool_id uuid NOT NULL REFERENCES public.family_pools(id) ON DELETE CASCADE,
          guardian_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          title text NOT NULL,
          clinician_name text NOT NULL DEFAULT '',
          specialty text NOT NULL DEFAULT '',
          clinic_name text NOT NULL DEFAULT '',
          clinic_phone text NOT NULL DEFAULT '',
          clinic_address text NOT NULL DEFAULT '',
          scheduled_at_utc timestamptz NOT NULL,
          timezone text NOT NULL DEFAULT 'Asia/Dhaka',
          notes text NOT NULL DEFAULT '',
          questions_json jsonb NOT NULL DEFAULT '[]'::jsonb,
          assigned_to_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
          linked_task_id uuid REFERENCES public.care_tasks(id) ON DELETE SET NULL,
          status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'completed', 'cancelled')),
          created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          created_at_utc timestamptz NOT NULL DEFAULT now(),
          updated_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE INDEX IF NOT EXISTS idx_doctor_appointments_guardian
          ON public.doctor_appointments (guardian_id, scheduled_at_utc ASC)
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.doctor_visit_shares (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          guardian_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          token_hash text NOT NULL UNIQUE,
          recipient_label text NOT NULL DEFAULT '',
          included_sections_json jsonb NOT NULL DEFAULT '[]'::jsonb,
          date_from date NOT NULL,
          date_to date NOT NULL,
          snapshot_json jsonb NOT NULL DEFAULT '{}'::jsonb,
          parent_authorized_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
          parent_authorized_at timestamptz,
          expires_at_utc timestamptz NOT NULL,
          revoked_at_utc timestamptz,
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE INDEX IF NOT EXISTS idx_doctor_visit_shares_guardian
          ON public.doctor_visit_shares (guardian_id, created_at_utc DESC)
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.health_vault_documents (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          pool_id uuid NOT NULL REFERENCES public.family_pools(id) ON DELETE CASCADE,
          guardian_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          uploaded_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          title text NOT NULL,
          category text NOT NULL CHECK (category IN (
            'prescription', 'test_report', 'hospital_document', 'vaccination',
            'certificate', 'insurance', 'doctor_contact', 'emergency_info'
          )),
          document_date date,
          provider_name text NOT NULL DEFAULT '',
          notes text NOT NULL DEFAULT '',
          tags_json jsonb NOT NULL DEFAULT '[]'::jsonb,
          mime_type text NOT NULL DEFAULT 'application/octet-stream',
          file_data_url text NOT NULL DEFAULT '',
          file_size_bytes integer NOT NULL DEFAULT 0,
          ocr_draft_json jsonb,
          ocr_source_label text NOT NULL DEFAULT '',
          shared_with_caregivers boolean NOT NULL DEFAULT true,
          created_at_utc timestamptz NOT NULL DEFAULT now(),
          updated_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE INDEX IF NOT EXISTS idx_health_vault_guardian_cat
          ON public.health_vault_documents (guardian_id, category, created_at_utc DESC)
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.family_celebrations (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          pool_id uuid NOT NULL REFERENCES public.family_pools(id) ON DELETE CASCADE,
          guardian_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          kind text NOT NULL DEFAULT 'scheduled_greeting' CHECK (kind IN (
            'birthday', 'visit', 'eid', 'anniversary', 'scheduled_greeting', 'milestone'
          )),
          title text NOT NULL,
          local_date date NOT NULL,
          timezone text NOT NULL DEFAULT 'Asia/Dhaka',
          message_text text NOT NULL DEFAULT '',
          audio_data_url text NOT NULL DEFAULT '',
          status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'sent', 'cancelled')),
          sent_at_utc timestamptz,
          cancelled_at_utc timestamptz,
          created_at_utc timestamptz NOT NULL DEFAULT now(),
          updated_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE INDEX IF NOT EXISTS idx_family_celebrations_guardian
          ON public.family_celebrations (guardian_id, local_date ASC)
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.family_expenses (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          pool_id uuid NOT NULL REFERENCES public.family_pools(id) ON DELETE CASCADE,
          guardian_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          title text NOT NULL,
          category text NOT NULL DEFAULT 'medicine' CHECK (category IN (
            'medicine', 'appointments', 'diagnostics', 'hospital',
            'groceries', 'care', 'travel', 'custom'
          )),
          custom_category text NOT NULL DEFAULT '',
          expense_date date NOT NULL,
          currency text NOT NULL DEFAULT 'BDT',
          amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
          exchange_rate_to_bdt double precision,
          exchange_rate_date date,
          payer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
          payer_name text NOT NULL DEFAULT '',
          receipt_data_url text NOT NULL DEFAULT '',
          linked_purchase_ref text,
          notes text NOT NULL DEFAULT '',
          created_at_utc timestamptz NOT NULL DEFAULT now(),
          updated_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE INDEX IF NOT EXISTS idx_family_expenses_guardian_date
          ON public.family_expenses (guardian_id, expense_date DESC)
      `);
      await runRaw(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_family_expenses_linked_purchase
          ON public.family_expenses (guardian_id, linked_purchase_ref)
          WHERE linked_purchase_ref IS NOT NULL AND linked_purchase_ref <> ''
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.family_expense_contributions (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          expense_id uuid NOT NULL REFERENCES public.family_expenses(id) ON DELETE CASCADE,
          contributor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
          contributor_name text NOT NULL,
          share_minor bigint NOT NULL CHECK (share_minor >= 0),
          reimbursement_status text NOT NULL DEFAULT 'pending' CHECK (reimbursement_status IN ('pending', 'reimbursed', 'waived')),
          reimbursed_at_utc timestamptz,
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE INDEX IF NOT EXISTS idx_expense_contrib_expense
          ON public.family_expense_contributions (expense_id)
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.caregiver_ai_cache (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          caregiver_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          guardian_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          grant_version_stamp text NOT NULL,
          query_hash text NOT NULL,
          response_json jsonb NOT NULL DEFAULT '{}'::jsonb,
          created_at_utc timestamptz NOT NULL DEFAULT now(),
          expires_at_utc timestamptz NOT NULL
        )
      `);
      await runRaw(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_cache_key
          ON public.caregiver_ai_cache (caregiver_id, guardian_id, grant_version_stamp, query_hash)
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.consented_analytics_events (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          event_name text NOT NULL,
          metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE INDEX IF NOT EXISTS idx_consented_analytics_user
          ON public.consented_analytics_events (user_id, created_at_utc DESC)
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.family_entitlements (
          pool_id uuid PRIMARY KEY REFERENCES public.family_pools(id) ON DELETE CASCADE,
          plan_code text NOT NULL DEFAULT 'free' CHECK (plan_code IN ('free', 'family_plus', 'family_premium')),
          is_preview_only boolean NOT NULL DEFAULT true,
          updated_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      // Phase 8 P1-8: idempotently add Health Vault private storage columns & upload intents if table exists
      await runRaw(`
        DO $$
        BEGIN
          IF EXISTS (
            SELECT 1 FROM information_schema.tables
            WHERE table_schema = 'public' AND table_name = 'health_vault_documents'
          ) THEN
            ALTER TABLE public.health_vault_documents
              ADD COLUMN IF NOT EXISTS storage_provider text NOT NULL DEFAULT 'inline_legacy',
              ADD COLUMN IF NOT EXISTS storage_bucket text NOT NULL DEFAULT '',
              ADD COLUMN IF NOT EXISTS storage_object_path text NOT NULL DEFAULT '',
              ADD COLUMN IF NOT EXISTS sha256_checksum text NOT NULL DEFAULT '',
              ADD COLUMN IF NOT EXISTS migrated_at_utc timestamptz,
              ADD COLUMN IF NOT EXISTS verified_at_utc timestamptz,
              ADD COLUMN IF NOT EXISTS legacy_inline_cleared_at_utc timestamptz;
          END IF;
        END $$;
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.health_vault_upload_intents (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          guardian_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          uploaded_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          storage_provider text NOT NULL,
          storage_bucket text NOT NULL,
          storage_object_path text NOT NULL UNIQUE,
          expected_mime_type text NOT NULL,
          expected_size_bytes integer NOT NULL,
          sha256_checksum text NOT NULL DEFAULT '',
          status text NOT NULL DEFAULT 'pending',
          expires_at_utc timestamptz NOT NULL,
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.mobile_push_devices (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          installation_id text NOT NULL,
          platform text NOT NULL CHECK (platform IN ('android', 'ios')),
          expo_push_token text NOT NULL,
          device_name text NOT NULL DEFAULT '',
          app_env text NOT NULL DEFAULT 'development',
          active boolean NOT NULL DEFAULT true,
          created_at_utc timestamptz NOT NULL DEFAULT now(),
          updated_at_utc timestamptz NOT NULL DEFAULT now(),
          UNIQUE (user_id, installation_id)
        )
      `);
      // Ensure RLS is enabled on all newly bootstrapped tables so PostgREST never exposes unprotected rows
      await runRaw(`
        DO $$
        DECLARE
          tbl text;
        BEGIN
          FOREACH tbl IN ARRAY ARRAY[
            'doctor_appointments',
            'doctor_visit_shares',
            'health_vault_documents',
            'family_celebrations',
            'family_expenses',
            'family_expense_contributions',
            'caregiver_ai_cache',
            'consented_analytics_events',
            'family_entitlements',
            'health_vault_upload_intents',
            'mobile_push_devices'
          ]
          LOOP
            EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
          END LOOP;
        END $$;
      `);
    })().catch((err) => {
      globalForPg.__shongiPgBootstrapped = undefined;
      throw err;
    });
  }
  await globalForPg.__shongiPgBootstrapped;
}

function wrapPgRunner(
  queryFn: (
    sql: string,
    params?: unknown[]
  ) => Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null; affectedRows?: number }>
): DbClient {
  return {
    dialect: "postgres",
    async queryOne<T extends Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<T | null> {
      const res = await queryFn(
        convertPlaceholdersToPg(sql),
        params.map(normalizePgParam)
      );
      return normalizeRowValues<T>(res.rows[0]);
    },
    async queryAll<T extends Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<T[]> {
      const res = await queryFn(
        convertPlaceholdersToPg(sql),
        params.map(normalizePgParam)
      );
      return res.rows
        .map((r) => normalizeRowValues<T>(r))
        .filter((r): r is T => r !== null);
    },
    async execute(
      sql: string,
      params: unknown[] = []
    ): Promise<{ rowCount: number }> {
      const res = await queryFn(
        convertPlaceholdersToPg(sql),
        params.map(normalizePgParam)
      );
      return { rowCount: Number(res.rowCount ?? res.affectedRows ?? 0) };
    },
  };
}

function createSqliteClient(): DbClient {
  const db = getDb();
  return {
    dialect: "sqlite",
    async queryOne<T extends Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<T | null> {
      const row = db
        .prepare(sql)
        .get(...params.map(normalizeSqliteParam));
      return plainRow<T>(row);
    },
    async queryAll<T extends Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<T[]> {
      const rows = db
        .prepare(sql)
        .all(...params.map(normalizeSqliteParam));
      return plainRows<T>(rows);
    },
    async execute(
      sql: string,
      params: unknown[] = []
    ): Promise<{ rowCount: number }> {
      const info = db
        .prepare(sql)
        .run(...params.map(normalizeSqliteParam));
      return { rowCount: Number(info.changes ?? 0) };
    },
  };
}

export async function getDbClient(): Promise<DbClient> {
  if (globalForPg.__shongiTestPgExecutor) {
    const exec = globalForPg.__shongiTestPgExecutor;
    await ensurePgBootstrap((sql) => exec.query(sql));
    return wrapPgRunner((sql, params) => exec.query(sql, params));
  }

  if (isPostgresConfigured()) {
    const pool = getPgPool();
    await ensurePgBootstrap((sql) => pool.query(sql));
    return wrapPgRunner((sql, params) => pool.query(sql, params));
  }

  return createSqliteClient();
}

export async function dbQueryOne<T extends Record<string, unknown>>(
  sql: string,
  params?: unknown[]
): Promise<T | null> {
  const client = await getDbClient();
  return client.queryOne<T>(sql, params);
}

export async function dbQueryAll<T extends Record<string, unknown>>(
  sql: string,
  params?: unknown[]
): Promise<T[]> {
  const client = await getDbClient();
  return client.queryAll<T>(sql, params);
}

export async function dbExecute(
  sql: string,
  params?: unknown[]
): Promise<{ rowCount: number }> {
  const client = await getDbClient();
  return client.execute(sql, params);
}

export async function dbTransaction<T>(
  fn: (tx: DbClient) => Promise<T>
): Promise<T> {
  if (globalForPg.__shongiTestPgExecutor) {
    const exec = globalForPg.__shongiTestPgExecutor;
    await ensurePgBootstrap((sql) => exec.query(sql));
    await exec.query("BEGIN");
    try {
      const res = await fn(wrapPgRunner((sql, params) => exec.query(sql, params)));
      await exec.query("COMMIT");
      return res;
    } catch (err) {
      try {
        await exec.query("ROLLBACK");
      } catch {
        // ignore rollback error
      }
      throw err;
    }
  }

  if (isPostgresConfigured()) {
    const pool = getPgPool();
    await ensurePgBootstrap((sql) => pool.query(sql));
    const pgClient: PoolClient = await pool.connect();
    try {
      await pgClient.query("BEGIN");
      const res = await fn(
        wrapPgRunner((sql, params) => pgClient.query(sql, params))
      );
      await pgClient.query("COMMIT");
      return res;
    } catch (err) {
      try {
        await pgClient.query("ROLLBACK");
      } catch {
        // ignore rollback error
      }
      throw err;
    } finally {
      pgClient.release();
    }
  }

  const db = getDb();
  const sqliteClient = createSqliteClient();
  db.exec("BEGIN IMMEDIATE");
  try {
    const res = await fn(sqliteClient);
    db.exec("COMMIT");
    return res;
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // ignore rollback error
    }
    throw err;
  }
}

export function parseJsonValue<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  return raw as T;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function ensureUuid(candidate?: string | null): string {
  if (candidate && UUID_PATTERN.test(candidate.trim())) {
    return candidate.trim();
  }
  return crypto.randomUUID();
}
