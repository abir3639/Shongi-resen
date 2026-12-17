import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const globalForDb = globalThis as unknown as {
  __shongiSqliteDb?: DatabaseSync;
  __shongiSqlitePath?: string;
};

export function resolveDbPath(): string {
  const custom = process.env.SHONGI_LOCAL_DB_PATH?.trim();
  if (custom) return custom;
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join(os.tmpdir(), "shongi-local", "shongi.sqlite");
  }
  return path.join(process.cwd(), ".shongi-local", "shongi.sqlite");
}

function initSchema(db: DatabaseSync) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      role TEXT NOT NULL CHECK (role IN ('guardian', 'caregiver')),
      relationship_label TEXT NOT NULL DEFAULT '',
      display_name TEXT NOT NULL,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      verified_email_at TEXT,
      phone TEXT NOT NULL DEFAULT '',
      verified_phone_at TEXT,
      language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'bn')),
      timezone TEXT NOT NULL DEFAULT 'Asia/Dhaka',
      onboarding_completed INTEGER NOT NULL DEFAULT 0,
      avatar_color TEXT NOT NULL DEFAULT '#FCECE0',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS auth_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      purpose TEXT NOT NULL CHECK (purpose IN ('email_verify', 'password_reset')),
      token_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_auth_tokens_user ON auth_tokens(user_id, purpose);

    CREATE TABLE IF NOT EXISTS family_pools (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      created_by TEXT NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pool_memberships (
      id TEXT PRIMARY KEY,
      pool_id TEXT NOT NULL REFERENCES family_pools(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      member_role TEXT NOT NULL CHECK (member_role IN ('guardian', 'caregiver')),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'left', 'removed')),
      joined_at TEXT NOT NULL,
      left_at TEXT,
      UNIQUE (pool_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_pool_memberships_user ON pool_memberships(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_pool_memberships_pool ON pool_memberships(pool_id, status);

    CREATE TABLE IF NOT EXISTS pool_invitations (
      id TEXT PRIMARY KEY,
      pool_id TEXT NOT NULL REFERENCES family_pools(id) ON DELETE CASCADE,
      inviter_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      intended_role TEXT NOT NULL CHECK (intended_role IN ('guardian', 'caregiver')),
      relationship_hint TEXT NOT NULL DEFAULT '',
      invitee_name_hint TEXT NOT NULL DEFAULT '',
      is_bound INTEGER NOT NULL DEFAULT 0,
      token_hash TEXT NOT NULL UNIQUE,
      code_hash TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (
        status IN ('pending', 'awaiting_inviter_approval', 'accepted', 'declined', 'revoked', 'expired')
      ),
      claimed_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      claimed_at TEXT,
      accepted_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      accepted_at TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pool_invitations_pool ON pool_invitations(pool_id, status);

    CREATE TABLE IF NOT EXISTS guardian_sharing_grants (
      id TEXT PRIMARY KEY,
      pool_id TEXT NOT NULL REFERENCES family_pools(id) ON DELETE CASCADE,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      caregiver_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'pending_approval' CHECK (status IN ('pending_approval', 'approved', 'revoked')),
      share_medicines INTEGER NOT NULL DEFAULT 1,
      share_meals INTEGER NOT NULL DEFAULT 1,
      share_games INTEGER NOT NULL DEFAULT 1,
      share_check_ins INTEGER NOT NULL DEFAULT 1,
      share_emergency INTEGER NOT NULL DEFAULT 1,
      approved_at TEXT,
      revoked_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (pool_id, guardian_id, caregiver_id)
    );
    CREATE INDEX IF NOT EXISTS idx_grants_guardian ON guardian_sharing_grants(guardian_id, status);
    CREATE INDEX IF NOT EXISTS idx_grants_caregiver ON guardian_sharing_grants(caregiver_id, status);

    CREATE TABLE IF NOT EXISTS medication_schedules (
      id TEXT PRIMARY KEY,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      generic_name TEXT NOT NULL DEFAULT '',
      dosage TEXT NOT NULL DEFAULT '1 tablet',
      instructions TEXT NOT NULL DEFAULT '',
      reminder_time TEXT NOT NULL,
      strip_image TEXT NOT NULL DEFAULT '/images/med-strip-bp.jpg',
      child_voice_script_bn TEXT NOT NULL DEFAULT '',
      recorded_audio_url TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      archived_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_med_schedules_guardian ON medication_schedules(guardian_id, active);

    CREATE TABLE IF NOT EXISTS dose_occurrences (
      id TEXT PRIMARY KEY,
      schedule_id TEXT REFERENCES medication_schedules(id) ON DELETE SET NULL,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      local_date TEXT NOT NULL,
      scheduled_time TEXT NOT NULL,
      scheduled_for_utc TEXT NOT NULL,
      label_snapshot TEXT NOT NULL,
      generic_name_snapshot TEXT NOT NULL DEFAULT '',
      dosage_snapshot TEXT NOT NULL,
      instructions_snapshot TEXT NOT NULL DEFAULT '',
      strip_image_snapshot TEXT NOT NULL DEFAULT '/images/med-strip-bp.jpg',
      status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'taken', 'skipped')),
      snoozed_until_utc TEXT,
      confirmed_at_utc TEXT,
      confirmed_source TEXT,
      idempotency_key TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (schedule_id, local_date)
    );
    CREATE INDEX IF NOT EXISTS idx_dose_occ_guardian_date ON dose_occurrences(guardian_id, local_date, scheduled_for_utc);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_dose_occ_idempotency ON dose_occurrences(guardian_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

    CREATE TABLE IF NOT EXISTS dose_corrections (
      id TEXT PRIMARY KEY,
      occurrence_id TEXT NOT NULL REFERENCES dose_occurrences(id) ON DELETE CASCADE,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      previous_status TEXT NOT NULL,
      new_status TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      corrected_at_utc TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_dose_corr_occ ON dose_corrections(occurrence_id);

    CREATE TABLE IF NOT EXISTS meal_logs (
      id TEXT PRIMARY KEY,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      local_date TEXT NOT NULL,
      meal_slot TEXT NOT NULL CHECK (meal_slot IN ('breakfast', 'lunch', 'dinner', 'snack')),
      adequacy TEXT NOT NULL CHECK (adequacy IN ('full', 'light', 'skipped', 'unsure')),
      food_note TEXT NOT NULL DEFAULT '',
      photo_url TEXT,
      logged_at_utc TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_meals_guardian_date ON meal_logs(guardian_id, local_date, logged_at_utc);

    CREATE TABLE IF NOT EXISTS game_sessions (
      id TEXT PRIMARY KEY,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      game_kind TEXT NOT NULL,
      game_title TEXT NOT NULL,
      local_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('playing', 'paused', 'completed', 'abandoned')),
      active_seconds INTEGER NOT NULL DEFAULT 0,
      started_at_utc TEXT NOT NULL,
      last_activity_at_utc TEXT NOT NULL,
      ended_at_utc TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_games_guardian_date ON game_sessions(guardian_id, local_date, last_activity_at_utc);

    CREATE TABLE IF NOT EXISTS check_ins (
      id TEXT PRIMARY KEY,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      local_date TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('im_okay', 'mood', 'symptom')),
      mood TEXT,
      symptom_code TEXT,
      note TEXT NOT NULL DEFAULT '',
      is_urgent INTEGER NOT NULL DEFAULT 0,
      created_at_utc TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_check_ins_guardian_date ON check_ins(guardian_id, local_date, created_at_utc);

    CREATE TABLE IF NOT EXISTS caregiver_nudges (
      id TEXT PRIMARY KEY,
      pool_id TEXT NOT NULL REFERENCES family_pools(id) ON DELETE CASCADE,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      sender_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      preset_key TEXT NOT NULL,
      message_en TEXT NOT NULL,
      message_bn TEXT NOT NULL,
      response_key TEXT,
      response_note TEXT,
      responded_at_utc TEXT,
      created_at_utc TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_nudges_guardian ON caregiver_nudges(guardian_id, created_at_utc);

    CREATE TABLE IF NOT EXISTS sos_incidents (
      id TEXT PRIMARY KEY,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK (status IN ('active', 'cancelled', 'resolved')),
      is_test INTEGER NOT NULL DEFAULT 0,
      triggered_at_utc TEXT NOT NULL,
      cancelled_at_utc TEXT,
      resolved_at_utc TEXT,
      resolved_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      idempotency_key TEXT UNIQUE,
      saved_home_address_snapshot TEXT NOT NULL DEFAULT '',
      blood_group_snapshot TEXT NOT NULL DEFAULT '',
      allergies_snapshot TEXT NOT NULL DEFAULT '[]',
      active_meds_snapshot TEXT NOT NULL DEFAULT '[]',
      notified_recipient_count INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_sos_guardian ON sos_incidents(guardian_id, triggered_at_utc);

    CREATE TABLE IF NOT EXISTS sos_location_samples (
      id TEXT PRIMARY KEY,
      incident_id TEXT NOT NULL REFERENCES sos_incidents(id) ON DELETE CASCADE,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      source TEXT NOT NULL CHECK (source IN ('live_gps', 'last_known')),
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      accuracy_meters REAL,
      captured_at_utc TEXT NOT NULL,
      expires_at_utc TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sos_loc_incident ON sos_location_samples(incident_id, captured_at_utc);

    CREATE TABLE IF NOT EXISTS sos_heart_rate_samples (
      id TEXT PRIMARY KEY,
      incident_id TEXT REFERENCES sos_incidents(id) ON DELETE CASCADE,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      bpm INTEGER NOT NULL,
      source TEXT NOT NULL CHECK (source IN ('bluetooth_hr', 'manual')),
      device_name TEXT NOT NULL DEFAULT '',
      measured_at_utc TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sos_hr_guardian ON sos_heart_rate_samples(guardian_id, measured_at_utc);

    CREATE TABLE IF NOT EXISTS sos_acknowledgements (
      id TEXT PRIMARY KEY,
      incident_id TEXT NOT NULL REFERENCES sos_incidents(id) ON DELETE CASCADE,
      caregiver_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'responding' CHECK (status IN ('responding', 'arrived', 'called')),
      note TEXT NOT NULL DEFAULT '',
      created_at_utc TEXT NOT NULL,
      UNIQUE (incident_id, caregiver_id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      recipient_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      guardian_id TEXT REFERENCES profiles(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'routine' CHECK (priority IN ('urgent', 'routine')),
      title_en TEXT NOT NULL,
      title_bn TEXT NOT NULL,
      body_en TEXT NOT NULL,
      body_bn TEXT NOT NULL,
      deep_link TEXT NOT NULL DEFAULT '/',
      dedupe_key TEXT,
      group_key TEXT,
      read_at_utc TEXT,
      expires_at_utc TEXT,
      delivery_status TEXT NOT NULL DEFAULT 'pending',
      retry_count INTEGER NOT NULL DEFAULT 0,
      created_at_utc TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient_id, created_at_utc);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedupe ON notifications(recipient_id, dedupe_key) WHERE dedupe_key IS NOT NULL;

    CREATE TABLE IF NOT EXISTS notification_preferences (
      id TEXT PRIMARY KEY,
      caregiver_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      routine_mode TEXT NOT NULL DEFAULT 'immediate' CHECK (routine_mode IN ('immediate', 'digest', 'muted')),
      quiet_hours_enabled INTEGER NOT NULL DEFAULT 0,
      quiet_start_hhmm TEXT NOT NULL DEFAULT '22:00',
      quiet_end_hhmm TEXT NOT NULL DEFAULT '07:00',
      updated_at_utc TEXT NOT NULL,
      UNIQUE (caregiver_id, guardian_id)
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_agent TEXT NOT NULL DEFAULT '',
      created_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS emergency_contacts (
      id TEXT PRIMARY KEY,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      relationship TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL,
      is_primary INTEGER NOT NULL DEFAULT 0,
      created_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS medical_safety_profiles (
      guardian_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
      blood_group TEXT NOT NULL DEFAULT '',
      allergies TEXT NOT NULL DEFAULT '[]',
      conditions TEXT NOT NULL DEFAULT '[]',
      home_address TEXT NOT NULL DEFAULT '',
      updated_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sugar_readings (
      id TEXT PRIMARY KEY,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      mmol REAL NOT NULL,
      timing TEXT NOT NULL,
      recorded_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS scheduled_calls (
      id TEXT PRIMARY KEY,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      contact_name TEXT NOT NULL,
      relationship TEXT NOT NULL DEFAULT '',
      call_type TEXT NOT NULL,
      location_or_note TEXT NOT NULL DEFAULT '',
      scheduled_at_utc TEXT NOT NULL,
      created_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bazar_items (
      id TEXT PRIMARY KEY,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      quantity_label TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'groceries',
      guard_warning_json TEXT,
      created_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rate_limits (
      rate_key TEXT PRIMARY KEY,
      hits INTEGER NOT NULL DEFAULT 0,
      window_start_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS realtime_events (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      target_user_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at_utc TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_realtime_user_seq ON realtime_events(target_user_id, seq);

    CREATE TABLE IF NOT EXISTS family_moments (
      id TEXT PRIMARY KEY,
      pool_id TEXT NOT NULL REFERENCES family_pools(id) ON DELETE CASCADE,
      sender_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      recipient_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      moment_type TEXT NOT NULL CHECK (moment_type IN ('love', 'hug', 'good_morning', 'good_night', 'voice', 'photo', 'note')),
      message_text TEXT NOT NULL DEFAULT '',
      audio_data_url TEXT,
      photo_data_url TEXT,
      reply_to_moment_id TEXT REFERENCES family_moments(id) ON DELETE SET NULL,
      read_at_utc TEXT,
      idempotency_key TEXT,
      created_at_utc TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_family_moments_pool ON family_moments(pool_id, created_at_utc);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_family_moments_idem ON family_moments(sender_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

    CREATE TABLE IF NOT EXISTS moment_reactions (
      id TEXT PRIMARY KEY,
      moment_id TEXT NOT NULL REFERENCES family_moments(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      reaction_key TEXT NOT NULL CHECK (reaction_key IN ('heart', 'hug', 'smile', 'pray')),
      created_at_utc TEXT NOT NULL,
      UNIQUE (moment_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS mood_entries (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      local_date TEXT NOT NULL,
      mood_level TEXT NOT NULL CHECK (mood_level IN ('great', 'good', 'okay', 'sad', 'unwell')),
      note TEXT NOT NULL DEFAULT '',
      audio_data_url TEXT,
      is_shared INTEGER NOT NULL DEFAULT 0,
      shared_with_user_ids TEXT NOT NULL DEFAULT '[]',
      created_at_utc TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_mood_entries_user ON mood_entries(user_id, local_date, created_at_utc);

    CREATE TABLE IF NOT EXISTS family_gardens (
      garden_key TEXT PRIMARY KEY,
      pool_id TEXT REFERENCES family_pools(id) ON DELETE CASCADE,
      owner_id TEXT REFERENCES profiles(id) ON DELETE CASCADE,
      stage INTEGER NOT NULL DEFAULT 1,
      leaves_count INTEGER NOT NULL DEFAULT 0,
      flowers_count INTEGER NOT NULL DEFAULT 0,
      butterflies_count INTEGER NOT NULL DEFAULT 0,
      plants_count INTEGER NOT NULL DEFAULT 0,
      hearts_count INTEGER NOT NULL DEFAULT 0,
      decorations_json TEXT NOT NULL DEFAULT '[]',
      updated_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS garden_events (
      id TEXT PRIMARY KEY,
      garden_key TEXT NOT NULL REFERENCES family_gardens(garden_key) ON DELETE CASCADE,
      pool_id TEXT REFERENCES family_pools(id) ON DELETE CASCADE,
      actor_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      event_kind TEXT NOT NULL CHECK (event_kind IN ('daily_checkin', 'family_call', 'photo_shared', 'daily_puzzle', 'love_sent', 'milestone')),
      reward_type TEXT NOT NULL CHECK (reward_type IN ('leaf', 'flower', 'butterfly', 'plant', 'heart', 'decoration')),
      label_en TEXT NOT NULL,
      label_bn TEXT NOT NULL,
      dedupe_key TEXT NOT NULL UNIQUE,
      created_at_utc TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_garden_events_key ON garden_events(garden_key, created_at_utc);

    CREATE TABLE IF NOT EXISTS family_memories (
      id TEXT PRIMARY KEY,
      pool_id TEXT REFERENCES family_pools(id) ON DELETE CASCADE,
      uploader_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      caption TEXT NOT NULL DEFAULT '',
      voice_caption_url TEXT,
      image_data_url TEXT NOT NULL,
      captured_date TEXT NOT NULL,
      audience_scope TEXT NOT NULL DEFAULT 'family' CHECK (audience_scope IN ('family', 'selected', 'private')),
      audience_user_ids TEXT NOT NULL DEFAULT '[]',
      is_favorite INTEGER NOT NULL DEFAULT 0,
      created_at_utc TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_family_memories_pool ON family_memories(pool_id, created_at_utc);

    CREATE TABLE IF NOT EXISTS memory_reactions (
      id TEXT PRIMARY KEY,
      memory_id TEXT NOT NULL REFERENCES family_memories(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      reaction_key TEXT NOT NULL DEFAULT 'heart',
      created_at_utc TEXT NOT NULL,
      UNIQUE (memory_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS memory_comments (
      id TEXT PRIMARY KEY,
      memory_id TEXT NOT NULL REFERENCES family_memories(id) ON DELETE CASCADE,
      author_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS daily_fun_progress (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      local_date TEXT NOT NULL,
      activity_id TEXT NOT NULL,
      activity_kind TEXT NOT NULL,
      completed INTEGER NOT NULL DEFAULT 1,
      created_at_utc TEXT NOT NULL,
      UNIQUE (user_id, local_date, activity_id)
    );

    CREATE TABLE IF NOT EXISTS user_today_preferences (
      user_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
      preferred_city TEXT NOT NULL DEFAULT '',
      city_lat REAL,
      city_lng REAL,
      companion_voice_lang TEXT NOT NULL DEFAULT 'bn-BD',
      notify_moments INTEGER NOT NULL DEFAULT 1,
      notify_memories INTEGER NOT NULL DEFAULT 1,
      notify_garden INTEGER NOT NULL DEFAULT 1,
      notify_fun INTEGER NOT NULL DEFAULT 0,
      updated_at_utc TEXT NOT NULL
    );

    -- ========================================================================
    -- Medicines & Osudh Chokh AI Prescription Tables (Additive)
    -- ========================================================================
    CREATE TABLE IF NOT EXISTS prescriptions (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      uploaded_by_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      prescription_date TEXT,
      doctor_name TEXT,
      doctor_reg_no TEXT,
      hospital_name TEXT,
      patient_name_extracted TEXT,
      patient_mismatch_warning INTEGER NOT NULL DEFAULT 0,
      document_language TEXT NOT NULL DEFAULT 'unknown',
      extracted_text TEXT NOT NULL DEFAULT '',
      general_instructions_json TEXT NOT NULL DEFAULT '[]',
      unresolved_fields_json TEXT NOT NULL DEFAULT '[]',
      review_status TEXT NOT NULL DEFAULT 'draft',
      ai_provider TEXT NOT NULL DEFAULT 'none',
      ai_status TEXT NOT NULL DEFAULT 'manual',
      shared_with_family INTEGER NOT NULL DEFAULT 0,
      content_hash TEXT,
      duplicate_of_prescription_id TEXT REFERENCES prescriptions(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_prescriptions_patient_created ON prescriptions(patient_id, created_at);

    CREATE TABLE IF NOT EXISTS prescription_pages (
      id TEXT PRIMARY KEY,
      prescription_id TEXT NOT NULL REFERENCES prescriptions(id) ON DELETE CASCADE,
      page_number INTEGER NOT NULL DEFAULT 1,
      mime_type TEXT NOT NULL,
      file_name TEXT NOT NULL DEFAULT 'prescription',
      original_data_url TEXT NOT NULL,
      processed_data_url TEXT,
      width INTEGER,
      height INTEGER,
      quality_report_json TEXT,
      created_at TEXT NOT NULL,
      UNIQUE (prescription_id, page_number)
    );

    CREATE TABLE IF NOT EXISTS prescription_medicines (
      id TEXT PRIMARY KEY,
      prescription_id TEXT NOT NULL REFERENCES prescriptions(id) ON DELETE CASCADE,
      sort_order INTEGER NOT NULL DEFAULT 0,
      original_text TEXT NOT NULL DEFAULT '',
      brand_name TEXT,
      generic_name TEXT,
      dosage_form TEXT,
      strength_value TEXT,
      strength_unit TEXT,
      prescribed_quantity TEXT,
      prescribed_quantity_unit TEXT,
      administration_route TEXT,
      frequency_raw TEXT,
      morning_quantity REAL,
      afternoon_quantity REAL,
      evening_quantity REAL,
      night_quantity REAL,
      exact_time_instructions TEXT,
      interval_instructions TEXT,
      food_instructions TEXT,
      duration_value INTEGER,
      duration_unit TEXT,
      duration_type TEXT NOT NULL DEFAULT 'unknown',
      proposed_start_date TEXT,
      proposed_end_date TEXT,
      as_needed INTEGER NOT NULL DEFAULT 0,
      special_instructions TEXT,
      phases_json TEXT NOT NULL DEFAULT '[]',
      source_page INTEGER NOT NULL DEFAULT 1,
      source_bbox_json TEXT,
      field_evidence_json TEXT NOT NULL DEFAULT '{}',
      field_review_status_json TEXT NOT NULL DEFAULT '{}',
      unresolved_fields_json TEXT NOT NULL DEFAULT '[]',
      review_status TEXT NOT NULL DEFAULT 'needs_review',
      needs_doctor_clarification INTEGER NOT NULL DEFAULT 0,
      confirmed_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      confirmed_at TEXT,
      linked_schedule_ids_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_prescription_medicines_rx ON prescription_medicines(prescription_id, sort_order);

    CREATE TABLE IF NOT EXISTS prescription_investigations (
      id TEXT PRIMARY KEY,
      prescription_id TEXT REFERENCES prescriptions(id) ON DELETE SET NULL,
      patient_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'proposed',
      due_date TEXT,
      attachment_name TEXT,
      attachment_data_url TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS follow_up_appointments (
      id TEXT PRIMARY KEY,
      prescription_id TEXT REFERENCES prescriptions(id) ON DELETE SET NULL,
      patient_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      doctor_name TEXT NOT NULL DEFAULT '',
      hospital_name TEXT NOT NULL DEFAULT '',
      relative_instruction TEXT NOT NULL DEFAULT '',
      scheduled_date TEXT,
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'proposed',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS medicine_inventory (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      schedule_group_key TEXT NOT NULL,
      primary_schedule_id TEXT REFERENCES medication_schedules(id) ON DELETE SET NULL,
      medicine_name TEXT NOT NULL,
      strength_label TEXT NOT NULL DEFAULT '',
      dosage_form TEXT NOT NULL DEFAULT 'Tablet',
      available_quantity REAL,
      quantity_unit TEXT NOT NULL DEFAULT 'tablets',
      package_size INTEGER,
      purchase_date TEXT,
      expiry_date TEXT,
      batch_number TEXT,
      low_stock_threshold INTEGER NOT NULL DEFAULT 5,
      pharmacy_name TEXT NOT NULL DEFAULT '',
      pharmacy_phone TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      UNIQUE (patient_id, schedule_group_key)
    );

    CREATE TABLE IF NOT EXISTS medicine_inventory_transactions (
      id TEXT PRIMARY KEY,
      inventory_id TEXT NOT NULL REFERENCES medicine_inventory(id) ON DELETE CASCADE,
      patient_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      delta_quantity REAL NOT NULL,
      unit TEXT NOT NULL,
      reason TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      actor_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      related_occurrence_id TEXT REFERENCES dose_occurrences(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS medicine_refill_requests (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      inventory_id TEXT REFERENCES medicine_inventory(id) ON DELETE SET NULL,
      bazar_item_id TEXT,
      medicine_name TEXT NOT NULL,
      strength_label TEXT NOT NULL DEFAULT '',
      dosage_form TEXT NOT NULL DEFAULT 'Tablet',
      requested_quantity INTEGER NOT NULL DEFAULT 1,
      quantity_unit TEXT NOT NULL DEFAULT 'tablets',
      prescription_id TEXT REFERENCES prescriptions(id) ON DELETE SET NULL,
      assigned_to_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'requested',
      purchased_by_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      purchased_quantity INTEGER,
      purchased_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS medicine_voice_reminders (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      schedule_id TEXT REFERENCES medication_schedules(id) ON DELETE SET NULL,
      recorded_by_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      medicine_label TEXT NOT NULL DEFAULT '',
      script_bn TEXT NOT NULL DEFAULT '',
      audio_data_url TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS medicine_notification_settings (
      user_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
      discreet_lock_screen INTEGER NOT NULL DEFAULT 0,
      remind_upcoming INTEGER NOT NULL DEFAULT 1,
      remind_due INTEGER NOT NULL DEFAULT 1,
      remind_followup INTEGER NOT NULL DEFAULT 1,
      remind_low_stock INTEGER NOT NULL DEFAULT 1,
      remind_course_end INTEGER NOT NULL DEFAULT 1,
      remind_appointments INTEGER NOT NULL DEFAULT 1,
      remind_family_voice INTEGER NOT NULL DEFAULT 1,
      quiet_start TEXT NOT NULL DEFAULT '22:30',
      quiet_end TEXT NOT NULL DEFAULT '07:00',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS medicine_audit_events (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      actor_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    -- Living Veranda (Adda) Companion, Memories, Letters, Shared Garden, Games & Leisure
    CREATE TABLE IF NOT EXISTS adda_preferences (
      user_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
      view_mode TEXT NOT NULL DEFAULT 'veranda',
      companion_id TEXT NOT NULL DEFAULT 'tuni',
      preferred_address TEXT NOT NULL DEFAULT '',
      atmosphere_override TEXT NOT NULL DEFAULT 'auto',
      ambient_sound_enabled INTEGER NOT NULL DEFAULT 0,
      animations_enabled INTEGER NOT NULL DEFAULT 1,
      memory_consent_enabled INTEGER NOT NULL DEFAULT 0,
      updated_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS companion_memories (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      category TEXT NOT NULL DEFAULT 'topic',
      summary_text TEXT NOT NULL,
      follow_up_date TEXT,
      confirmed_by_user INTEGER NOT NULL DEFAULT 1,
      expires_at_utc TEXT,
      created_at_utc TEXT NOT NULL,
      updated_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS family_memory_albums (
      id TEXT PRIMARY KEY,
      pool_id TEXT NOT NULL REFERENCES family_pools(id) ON DELETE CASCADE,
      creator_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      cover_photo_url TEXT,
      created_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS memory_voice_stories (
      id TEXT PRIMARY KEY,
      memory_id TEXT NOT NULL REFERENCES family_memories(id) ON DELETE CASCADE,
      pool_id TEXT REFERENCES family_pools(id) ON DELETE CASCADE,
      author_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      audio_data_url TEXT NOT NULL,
      duration_seconds INTEGER NOT NULL DEFAULT 0,
      transcript_note TEXT NOT NULL DEFAULT '',
      shared_with_family INTEGER NOT NULL DEFAULT 0,
      recipient_ids_json TEXT NOT NULL DEFAULT '[]',
      created_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS family_letters (
      id TEXT PRIMARY KEY,
      pool_id TEXT NOT NULL REFERENCES family_pools(id) ON DELETE CASCADE,
      sender_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      recipient_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      title TEXT NOT NULL DEFAULT '',
      body_text TEXT NOT NULL DEFAULT '',
      paper_style TEXT NOT NULL DEFAULT 'ivory',
      audio_data_url TEXT,
      photo_data_url TEXT,
      video_data_url TEXT,
      drawing_data_url TEXT,
      status TEXT NOT NULL DEFAULT 'sent',
      is_favorite INTEGER NOT NULL DEFAULT 0,
      is_archived INTEGER NOT NULL DEFAULT 0,
      read_at_utc TEXT,
      created_at_utc TEXT NOT NULL,
      updated_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS family_letter_replies (
      id TEXT PRIMARY KEY,
      letter_id TEXT NOT NULL REFERENCES family_letters(id) ON DELETE CASCADE,
      author_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      body_text TEXT NOT NULL DEFAULT '',
      audio_data_url TEXT,
      created_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS garden_plants (
      id TEXT PRIMARY KEY,
      garden_key TEXT NOT NULL REFERENCES family_gardens(garden_key) ON DELETE CASCADE,
      pool_id TEXT REFERENCES family_pools(id) ON DELETE CASCADE,
      planted_by_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      variety TEXT NOT NULL,
      plot_x INTEGER NOT NULL DEFAULT 50,
      plot_y INTEGER NOT NULL DEFAULT 55,
      growth_stage INTEGER NOT NULL DEFAULT 1,
      water_count INTEGER NOT NULL DEFAULT 0,
      last_watered_by_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      last_watered_at_utc TEXT,
      voice_note_url TEXT,
      note_text TEXT NOT NULL DEFAULT '',
      created_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS garden_contributions (
      id TEXT PRIMARY KEY,
      garden_key TEXT NOT NULL REFERENCES family_gardens(garden_key) ON DELETE CASCADE,
      pool_id TEXT REFERENCES family_pools(id) ON DELETE CASCADE,
      actor_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      action_kind TEXT NOT NULL,
      plant_id TEXT REFERENCES garden_plants(id) ON DELETE SET NULL,
      variety TEXT,
      message_text TEXT NOT NULL DEFAULT '',
      voice_note_url TEXT,
      idempotency_key TEXT,
      created_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS courtyard_game_progress (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      game_key TEXT NOT NULL,
      sessions_played INTEGER NOT NULL DEFAULT 0,
      best_score INTEGER NOT NULL DEFAULT 0,
      difficulty TEXT NOT NULL DEFAULT 'relaxed',
      state_json TEXT NOT NULL DEFAULT '{}',
      last_played_at_utc TEXT NOT NULL,
      UNIQUE (user_id, game_key)
    );

    CREATE TABLE IF NOT EXISTS ludo_rooms (
      id TEXT PRIMARY KEY,
      pool_id TEXT REFERENCES family_pools(id) ON DELETE CASCADE,
      host_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      guest_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      mode TEXT NOT NULL DEFAULT 'family',
      status TEXT NOT NULL DEFAULT 'waiting',
      invite_code TEXT NOT NULL,
      state_json TEXT NOT NULL,
      updated_at_utc TEXT NOT NULL,
      created_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ludo_moves (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL REFERENCES ludo_rooms(id) ON DELETE CASCADE,
      actor_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      turn_number INTEGER NOT NULL,
      action_type TEXT NOT NULL,
      payload_json TEXT NOT NULL DEFAULT '{}',
      idempotency_key TEXT,
      created_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS leisure_playback_state (
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      item_id TEXT NOT NULL,
      is_favorite INTEGER NOT NULL DEFAULT 0,
      last_position_sec INTEGER NOT NULL DEFAULT 0,
      play_count INTEGER NOT NULL DEFAULT 0,
      last_played_at_utc TEXT,
      PRIMARY KEY (user_id, item_id)
    );
  `);

  // Idempotently extend family_memories with album/location/people columns
  const memCols = db
    .prepare("PRAGMA table_info(family_memories)")
    .all() as Array<{ name: string }>;
  const existingMemCols = new Set(memCols.map((c) => c.name));
  const additiveMemCols: [string, string][] = [
    ["album_id", "TEXT"],
    ["location_label", "TEXT NOT NULL DEFAULT ''"],
    ["people_labels_json", "TEXT NOT NULL DEFAULT '[]'"],
  ];
  for (const [col, def] of additiveMemCols) {
    if (!existingMemCols.has(col)) {
      db.exec(`ALTER TABLE family_memories ADD COLUMN ${col} ${def};`);
    }
  }

  // Idempotently extend medication_schedules with rich course/prescription columns
  const schedCols = db
    .prepare("PRAGMA table_info(medication_schedules)")
    .all() as Array<{ name: string }>;
  const existingSchedCols = new Set(schedCols.map((c) => c.name));
  const additiveSchedCols: [string, string][] = [
    ["strength_value", "TEXT"],
    ["strength_unit", "TEXT"],
    ["dosage_form", "TEXT"],
    ["food_instruction", "TEXT"],
    ["schedule_type", "TEXT NOT NULL DEFAULT 'daily'"],
    ["weekdays_json", "TEXT"],
    ["interval_hours", "INTEGER"],
    ["start_date", "TEXT"],
    ["end_date", "TEXT"],
    ["duration_value", "INTEGER"],
    ["duration_unit", "TEXT"],
    ["duration_type", "TEXT NOT NULL DEFAULT 'ongoing'"],
    ["prescription_id", "TEXT"],
    ["prescription_medicine_id", "TEXT"],
    ["dose_quantity_num", "REAL"],
    ["dose_quantity_unit", "TEXT"],
    ["skip_elapsed_on_start", "INTEGER NOT NULL DEFAULT 0"],
    ["course_status", "TEXT NOT NULL DEFAULT 'active'"],
    ["course_notes", "TEXT NOT NULL DEFAULT ''"],
  ];
  for (const [col, def] of additiveSchedCols) {
    if (!existingSchedCols.has(col)) {
      db.exec(`ALTER TABLE medication_schedules ADD COLUMN ${col} ${def};`);
    }
  }

  // Migrate legacy local SQLite DBs where meal_logs had updated_at_utc instead of updated_at
  const mealCols = db
    .prepare("PRAGMA table_info(meal_logs)")
    .all() as Array<{ name: string }>;
  const hasUpdatedAt = mealCols.some((c) => c.name === "updated_at");
  const hasUpdatedAtUtc = mealCols.some((c) => c.name === "updated_at_utc");
  if (!hasUpdatedAt && hasUpdatedAtUtc) {
    db.exec("ALTER TABLE meal_logs RENAME COLUMN updated_at_utc TO updated_at;");
  }

  // Phase 1-3 Caregiver Experience additive columns & tables (idempotent)
  const addColsIfMissing = (table: string, cols: [string, string][]) => {
    const existing = new Set(
      (db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map(
        (c) => c.name
      )
    );
    for (const [col, def] of cols) {
      if (!existing.has(col)) {
        db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def};`);
      }
    }
  };

  addColsIfMissing("profiles", [
    ["avatar_url", "TEXT NOT NULL DEFAULT ''"],
    ["city", "TEXT NOT NULL DEFAULT ''"],
    ["country", "TEXT NOT NULL DEFAULT ''"],
    ["low_data_mode", "INTEGER NOT NULL DEFAULT 0"],
    ["auto_download_media", "INTEGER NOT NULL DEFAULT 1"],
    ["bengali_calendar_opt_in", "INTEGER NOT NULL DEFAULT 0"],
    ["ramadan_routine_opt_in", "INTEGER NOT NULL DEFAULT 0"],
    ["analytics_consent", "INTEGER NOT NULL DEFAULT 0"],
    ["ai_processing_consent", "INTEGER NOT NULL DEFAULT 1"],
    // Phase 8: account deletion tombstones the profile instead of cascading
    // deletes through shared family records.
    ["deleted_at", "TEXT"],
  ]);

  addColsIfMissing("guardian_sharing_grants", [
    ["role_template", "TEXT NOT NULL DEFAULT 'co_caregiver'"],
    ["relationship_to_parent", "TEXT NOT NULL DEFAULT ''"],
    ["parent_facing_nickname", "TEXT NOT NULL DEFAULT ''"],
    ["share_financial", "INTEGER NOT NULL DEFAULT 0"],
    ["connected_since_utc", "TEXT"],
  ]);

  addColsIfMissing("notification_preferences", [
    ["preset", "TEXT NOT NULL DEFAULT 'balanced'"],
    ["event_matrix_json", "TEXT NOT NULL DEFAULT '{}'"],
    ["emergency_bypass_quiet", "INTEGER NOT NULL DEFAULT 1"],
    ["digest_time_hhmm", "TEXT NOT NULL DEFAULT '20:00'"],
    ["travel_timezone", "TEXT"],
  ]);

  addColsIfMissing("sos_incidents", [
    ["active_responder_id", "TEXT REFERENCES profiles(id) ON DELETE SET NULL"],
  ]);

  db.exec(`
    CREATE TABLE IF NOT EXISTS caregiver_availability (
      user_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
      work_start_hhmm TEXT NOT NULL DEFAULT '09:00',
      work_end_hhmm TEXT NOT NULL DEFAULT '17:30',
      sleep_start_hhmm TEXT NOT NULL DEFAULT '23:00',
      sleep_end_hhmm TEXT NOT NULL DEFAULT '07:00',
      weekend_days_json TEXT NOT NULL DEFAULT '[0,6]',
      call_window_start_hhmm TEXT NOT NULL DEFAULT '18:00',
      call_window_end_hhmm TEXT NOT NULL DEFAULT '21:30',
      share_call_hours INTEGER NOT NULL DEFAULT 0,
      temporary_absence_enabled INTEGER NOT NULL DEFAULT 0,
      absence_start_utc TEXT,
      absence_end_utc TEXT,
      absence_note TEXT NOT NULL DEFAULT '',
      backup_contact_user_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      backup_contact_name TEXT NOT NULL DEFAULT '',
      backup_contact_phone TEXT NOT NULL DEFAULT '',
      updated_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sos_coordination_events (
      id TEXT PRIMARY KEY,
      incident_id TEXT NOT NULL REFERENCES sos_incidents(id) ON DELETE CASCADE,
      actor_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      target_user_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      idempotency_key TEXT,
      created_at_utc TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sos_coord_incident ON sos_coordination_events(incident_id, created_at_utc);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_sos_coord_idemp ON sos_coordination_events(incident_id, actor_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

    CREATE TABLE IF NOT EXISTS care_tasks (
      id TEXT PRIMARY KEY,
      pool_id TEXT NOT NULL REFERENCES family_pools(id) ON DELETE CASCADE,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      instructions TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'general',
      owner_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      backup_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      created_by TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      due_at_utc TEXT,
      due_local_date TEXT,
      timezone TEXT NOT NULL DEFAULT 'Asia/Dhaka',
      recurrence_rule TEXT NOT NULL DEFAULT 'none',
      status TEXT NOT NULL DEFAULT 'open',
      linked_appointment_id TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      created_at_utc TEXT NOT NULL,
      updated_at_utc TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_care_tasks_guardian_status ON care_tasks(guardian_id, status, due_at_utc);

    CREATE TABLE IF NOT EXISTS care_task_events (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL REFERENCES care_tasks(id) ON DELETE CASCADE,
      actor_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      action TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS caregiver_coverage_requests (
      id TEXT PRIMARY KEY,
      pool_id TEXT NOT NULL REFERENCES family_pools(id) ON DELETE CASCADE,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      requester_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      assignee_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      start_at_utc TEXT NOT NULL,
      end_at_utc TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      responded_at_utc TEXT,
      created_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS family_coordination_notes (
      id TEXT PRIMARY KEY,
      pool_id TEXT NOT NULL REFERENCES family_pools(id) ON DELETE CASCADE,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      author_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      recipient_ids_json TEXT NOT NULL DEFAULT '[]',
      body_text TEXT NOT NULL,
      created_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS caregiver_feedback (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      category TEXT NOT NULL DEFAULT 'general',
      message TEXT NOT NULL,
      created_at_utc TEXT NOT NULL
    );

    -- Phase 4-7 Caregiver Experience Tables
    CREATE TABLE IF NOT EXISTS doctor_appointments (
      id TEXT PRIMARY KEY,
      pool_id TEXT NOT NULL REFERENCES family_pools(id) ON DELETE CASCADE,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      clinician_name TEXT NOT NULL DEFAULT '',
      specialty TEXT NOT NULL DEFAULT '',
      clinic_name TEXT NOT NULL DEFAULT '',
      clinic_phone TEXT NOT NULL DEFAULT '',
      clinic_address TEXT NOT NULL DEFAULT '',
      scheduled_at_utc TEXT NOT NULL,
      timezone TEXT NOT NULL DEFAULT 'Asia/Dhaka',
      notes TEXT NOT NULL DEFAULT '',
      questions_json TEXT NOT NULL DEFAULT '[]',
      assigned_to_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      linked_task_id TEXT REFERENCES care_tasks(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'scheduled',
      created_by TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      created_at_utc TEXT NOT NULL,
      updated_at_utc TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_doctor_appointments_guardian ON doctor_appointments(guardian_id, scheduled_at_utc);

    CREATE TABLE IF NOT EXISTS doctor_visit_shares (
      id TEXT PRIMARY KEY,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      created_by TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      recipient_label TEXT NOT NULL DEFAULT '',
      included_sections_json TEXT NOT NULL DEFAULT '[]',
      date_from TEXT NOT NULL,
      date_to TEXT NOT NULL,
      snapshot_json TEXT NOT NULL DEFAULT '{}',
      parent_authorized_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      parent_authorized_at TEXT,
      expires_at_utc TEXT NOT NULL,
      revoked_at_utc TEXT,
      created_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS health_vault_documents (
      id TEXT PRIMARY KEY,
      pool_id TEXT NOT NULL REFERENCES family_pools(id) ON DELETE CASCADE,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      uploaded_by TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      document_date TEXT,
      provider_name TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      tags_json TEXT NOT NULL DEFAULT '[]',
      mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
      file_data_url TEXT NOT NULL DEFAULT '',
      file_size_bytes INTEGER NOT NULL DEFAULT 0,
      ocr_draft_json TEXT,
      ocr_source_label TEXT NOT NULL DEFAULT '',
      shared_with_caregivers INTEGER NOT NULL DEFAULT 1,
      created_at_utc TEXT NOT NULL,
      updated_at_utc TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_health_vault_guardian ON health_vault_documents(guardian_id, category, created_at_utc);

    CREATE TABLE IF NOT EXISTS family_celebrations (
      id TEXT PRIMARY KEY,
      pool_id TEXT NOT NULL REFERENCES family_pools(id) ON DELETE CASCADE,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      created_by TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      kind TEXT NOT NULL DEFAULT 'scheduled_greeting',
      title TEXT NOT NULL,
      local_date TEXT NOT NULL,
      timezone TEXT NOT NULL DEFAULT 'Asia/Dhaka',
      message_text TEXT NOT NULL DEFAULT '',
      audio_data_url TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'scheduled',
      sent_at_utc TEXT,
      cancelled_at_utc TEXT,
      created_at_utc TEXT NOT NULL,
      updated_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS family_expenses (
      id TEXT PRIMARY KEY,
      pool_id TEXT NOT NULL REFERENCES family_pools(id) ON DELETE CASCADE,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      created_by TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'medicine',
      custom_category TEXT NOT NULL DEFAULT '',
      expense_date TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'BDT',
      amount_minor INTEGER NOT NULL,
      exchange_rate_to_bdt REAL,
      exchange_rate_date TEXT,
      payer_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      payer_name TEXT NOT NULL DEFAULT '',
      receipt_data_url TEXT NOT NULL DEFAULT '',
      linked_purchase_ref TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_at_utc TEXT NOT NULL,
      updated_at_utc TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_family_expenses_guardian ON family_expenses(guardian_id, expense_date);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_family_expenses_linked_ref ON family_expenses(guardian_id, linked_purchase_ref) WHERE linked_purchase_ref IS NOT NULL AND linked_purchase_ref <> '';

    CREATE TABLE IF NOT EXISTS family_expense_contributions (
      id TEXT PRIMARY KEY,
      expense_id TEXT NOT NULL REFERENCES family_expenses(id) ON DELETE CASCADE,
      contributor_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      contributor_name TEXT NOT NULL,
      share_minor INTEGER NOT NULL,
      reimbursement_status TEXT NOT NULL DEFAULT 'pending',
      reimbursed_at_utc TEXT,
      created_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS caregiver_ai_cache (
      id TEXT PRIMARY KEY,
      caregiver_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      grant_version_stamp TEXT NOT NULL,
      query_hash TEXT NOT NULL,
      response_json TEXT NOT NULL DEFAULT '{}',
      created_at_utc TEXT NOT NULL,
      expires_at_utc TEXT NOT NULL,
      UNIQUE (caregiver_id, guardian_id, grant_version_stamp, query_hash)
    );

    CREATE TABLE IF NOT EXISTS consented_analytics_events (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      event_name TEXT NOT NULL,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS family_entitlements (
      pool_id TEXT PRIMARY KEY REFERENCES family_pools(id) ON DELETE CASCADE,
      plan_code TEXT NOT NULL DEFAULT 'free',
      is_preview_only INTEGER NOT NULL DEFAULT 1,
      updated_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS health_vault_upload_intents (
      id TEXT PRIMARY KEY,
      guardian_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      uploaded_by TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      storage_provider TEXT NOT NULL,
      storage_bucket TEXT NOT NULL,
      storage_object_path TEXT NOT NULL UNIQUE,
      expected_mime_type TEXT NOT NULL,
      expected_size_bytes INTEGER NOT NULL,
      sha256_checksum TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      expires_at_utc TEXT NOT NULL,
      created_at_utc TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_health_vault_intents_status_exp
      ON health_vault_upload_intents(status, expires_at_utc);

    CREATE TABLE IF NOT EXISTS mobile_push_devices (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      installation_id TEXT NOT NULL,
      platform TEXT NOT NULL CHECK (platform IN ('android', 'ios')),
      expo_push_token TEXT NOT NULL,
      device_name TEXT NOT NULL DEFAULT '',
      app_env TEXT NOT NULL DEFAULT 'development',
      active INTEGER NOT NULL DEFAULT 1,
      created_at_utc TEXT NOT NULL,
      updated_at_utc TEXT NOT NULL,
      UNIQUE (user_id, installation_id)
    );
    CREATE INDEX IF NOT EXISTS idx_mobile_push_devices_user_active
      ON mobile_push_devices(user_id, active);
    CREATE INDEX IF NOT EXISTS idx_mobile_push_devices_installation
      ON mobile_push_devices(installation_id);
  `);

  addColsIfMissing("health_vault_documents", [
    ["storage_provider", "TEXT NOT NULL DEFAULT 'inline_legacy'"],
    ["storage_bucket", "TEXT NOT NULL DEFAULT ''"],
    ["storage_object_path", "TEXT NOT NULL DEFAULT ''"],
    ["sha256_checksum", "TEXT NOT NULL DEFAULT ''"],
    ["migrated_at_utc", "TEXT"],
    ["verified_at_utc", "TEXT"],
    ["legacy_inline_cleared_at_utc", "TEXT"],
  ]);
}

export function getDb(): DatabaseSync {
  const dbPath = resolveDbPath();
  if (globalForDb.__shongiSqliteDb && globalForDb.__shongiSqlitePath === dbPath) {
    return globalForDb.__shongiSqliteDb;
  }

  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  initSchema(db);
  globalForDb.__shongiSqliteDb = db;
  globalForDb.__shongiSqlitePath = dbPath;
  return db;
}

export function resetDbConnectionForTests() {
  if (globalForDb.__shongiSqliteDb) {
    try {
      globalForDb.__shongiSqliteDb.close();
    } catch {
      // ignore
    }
    globalForDb.__shongiSqliteDb = undefined;
    globalForDb.__shongiSqlitePath = undefined;
  }
}

export function plainRow<T extends Record<string, unknown>>(
  row: unknown
): T | null {
  if (!row || typeof row !== "object") return null;
  return { ...(row as Record<string, unknown>) } as T;
}

export function plainRows<T extends Record<string, unknown>>(rows: unknown[]): T[] {
  return rows.map((r) => ({ ...(r as Record<string, unknown>) }) as T);
}

export function runTransaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn(db);
    db.exec("COMMIT");
    return result;
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}
