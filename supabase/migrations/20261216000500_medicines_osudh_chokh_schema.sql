-- Shongi 2 — Additive Medicines & Osudh Chokh AI Prescription Schema
-- Strictly non-destructive: extends medication_schedules and adds private
-- prescription vault, structured extraction review, inventory, refills,
-- investigations, follow-ups, voice reminders, notification prefs & audit logs.

-- 1. Extend existing medication_schedules cleanly (preserving all active records)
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

-- 2. Private Prescriptions Vault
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
  document_language text NOT NULL DEFAULT 'unknown' CHECK (document_language IN ('en', 'bn', 'mixed', 'unknown')),
  extracted_text text NOT NULL DEFAULT '',
  general_instructions_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  unresolved_fields_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  review_status text NOT NULL DEFAULT 'draft' CHECK (review_status IN ('draft', 'needs_review', 'partially_confirmed', 'confirmed', 'archived')),
  ai_provider text NOT NULL DEFAULT 'none',
  ai_status text NOT NULL DEFAULT 'manual' CHECK (ai_status IN ('extracted', 'unconfigured', 'provider_error', 'manual')),
  shared_with_family boolean NOT NULL DEFAULT false,
  content_hash text,
  duplicate_of_prescription_id uuid REFERENCES public.prescriptions(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_prescriptions_patient_created ON public.prescriptions(patient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_prescriptions_hash ON public.prescriptions(patient_id, content_hash) WHERE content_hash IS NOT NULL;

-- 3. Private Prescription Pages (original preserved + optional processed preview)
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
);
CREATE INDEX IF NOT EXISTS idx_prescription_pages_rx ON public.prescription_pages(prescription_id, page_number);

-- 4. Structured Extracted & Reviewed Prescription Medicines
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
  review_status text NOT NULL DEFAULT 'needs_review' CHECK (review_status IN ('clearly_read', 'needs_review', 'unreadable', 'confirmed', 'removed')),
  needs_doctor_clarification boolean NOT NULL DEFAULT false,
  confirmed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  confirmed_at timestamptz,
  linked_schedule_ids_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_prescription_medicines_rx ON public.prescription_medicines(prescription_id, sort_order);

-- 5. Medical Investigations (strictly separated from medicines)
CREATE TABLE IF NOT EXISTS public.prescription_investigations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prescription_id uuid REFERENCES public.prescriptions(id) ON DELETE SET NULL,
  patient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL,
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'confirmed', 'completed', 'dismissed')),
  due_date date,
  attachment_name text,
  attachment_data_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_rx_investigations_patient ON public.prescription_investigations(patient_id, status);

-- 6. Follow-Up Appointments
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
  status text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'confirmed', 'completed', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_followups_patient ON public.follow_up_appointments(patient_id, status, scheduled_date);

-- 7. Smart Medicine Inventory & Transaction Ledger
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
);
CREATE INDEX IF NOT EXISTS idx_med_inventory_patient ON public.medicine_inventory(patient_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.medicine_inventory_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inventory_id uuid NOT NULL REFERENCES public.medicine_inventory(id) ON DELETE CASCADE,
  patient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  delta_quantity double precision NOT NULL,
  unit text NOT NULL,
  reason text NOT NULL CHECK (reason IN ('initial', 'dose_taken', 'dose_undo', 'purchase', 'manual_correction', 'lost_damaged', 'removed')),
  note text NOT NULL DEFAULT '',
  actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  related_occurrence_id uuid REFERENCES public.dose_occurrences(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_med_inv_tx_inv ON public.medicine_inventory_transactions(inventory_id, created_at DESC);

-- 8. Bazar Medicine Refill Requests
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
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'purchased', 'confirmed_stocked', 'cancelled')),
  purchased_by_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  purchased_quantity integer,
  purchased_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_med_refills_patient ON public.medicine_refill_requests(patient_id, status, created_at DESC);

-- 9. Personalized Family Voice Reminders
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
);
CREATE INDEX IF NOT EXISTS idx_med_voice_patient ON public.medicine_voice_reminders(patient_id, enabled);

-- 10. Medicine Notification Preferences (including discreet lock-screen mode)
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
);

-- 11. Medicine Audit Events
CREATE TABLE IF NOT EXISTS public.medicine_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  summary text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_med_audit_patient ON public.medicine_audit_events(patient_id, created_at DESC);

-- ============================================================================
-- Strict Row Level Security (patient ownership + explicit share_medicines grant)
-- ============================================================================
ALTER TABLE public.prescriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prescription_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prescription_medicines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prescription_investigations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.follow_up_appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medicine_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medicine_inventory_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medicine_refill_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medicine_voice_reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medicine_notification_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medicine_audit_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS prescriptions_access ON public.prescriptions;
CREATE POLICY prescriptions_access ON public.prescriptions
  FOR ALL TO authenticated
  USING (
    patient_id = (SELECT auth.uid())
    OR (
      shared_with_family = true
      AND EXISTS (
        SELECT 1 FROM public.guardian_sharing_grants g
        WHERE g.guardian_id = prescriptions.patient_id
          AND g.caregiver_id = (SELECT auth.uid())
          AND g.status = 'approved'
          AND g.share_medicines = true
      )
    )
  )
  WITH CHECK (
    patient_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.guardian_sharing_grants g
      WHERE g.guardian_id = prescriptions.patient_id
        AND g.caregiver_id = (SELECT auth.uid())
        AND g.status = 'approved'
        AND g.share_medicines = true
    )
  );

DROP POLICY IF EXISTS prescription_pages_access ON public.prescription_pages;
CREATE POLICY prescription_pages_access ON public.prescription_pages
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.prescriptions p
      WHERE p.id = prescription_pages.prescription_id
        AND (
          p.patient_id = (SELECT auth.uid())
          OR (
            p.shared_with_family = true
            AND EXISTS (
              SELECT 1 FROM public.guardian_sharing_grants g
              WHERE g.guardian_id = p.patient_id
                AND g.caregiver_id = (SELECT auth.uid())
                AND g.status = 'approved'
                AND g.share_medicines = true
            )
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.prescriptions p
      WHERE p.id = prescription_pages.prescription_id
        AND (
          p.patient_id = (SELECT auth.uid())
          OR EXISTS (
            SELECT 1 FROM public.guardian_sharing_grants g
            WHERE g.guardian_id = p.patient_id
              AND g.caregiver_id = (SELECT auth.uid())
              AND g.status = 'approved'
              AND g.share_medicines = true
          )
        )
    )
  );

DROP POLICY IF EXISTS prescription_medicines_access ON public.prescription_medicines;
CREATE POLICY prescription_medicines_access ON public.prescription_medicines
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.prescriptions p
      WHERE p.id = prescription_medicines.prescription_id
        AND (
          p.patient_id = (SELECT auth.uid())
          OR (
            p.shared_with_family = true
            AND EXISTS (
              SELECT 1 FROM public.guardian_sharing_grants g
              WHERE g.guardian_id = p.patient_id
                AND g.caregiver_id = (SELECT auth.uid())
                AND g.status = 'approved'
                AND g.share_medicines = true
            )
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.prescriptions p
      WHERE p.id = prescription_medicines.prescription_id
        AND (
          p.patient_id = (SELECT auth.uid())
          OR EXISTS (
            SELECT 1 FROM public.guardian_sharing_grants g
            WHERE g.guardian_id = p.patient_id
              AND g.caregiver_id = (SELECT auth.uid())
              AND g.status = 'approved'
              AND g.share_medicines = true
          )
        )
    )
  );

DROP POLICY IF EXISTS rx_investigations_access ON public.prescription_investigations;
CREATE POLICY rx_investigations_access ON public.prescription_investigations
  FOR ALL TO authenticated
  USING (
    patient_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.guardian_sharing_grants g
      WHERE g.guardian_id = prescription_investigations.patient_id
        AND g.caregiver_id = (SELECT auth.uid())
        AND g.status = 'approved'
        AND g.share_medicines = true
    )
  )
  WITH CHECK (
    patient_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.guardian_sharing_grants g
      WHERE g.guardian_id = prescription_investigations.patient_id
        AND g.caregiver_id = (SELECT auth.uid())
        AND g.status = 'approved'
        AND g.share_medicines = true
    )
  );

DROP POLICY IF EXISTS follow_up_appointments_access ON public.follow_up_appointments;
CREATE POLICY follow_up_appointments_access ON public.follow_up_appointments
  FOR ALL TO authenticated
  USING (
    patient_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.guardian_sharing_grants g
      WHERE g.guardian_id = follow_up_appointments.patient_id
        AND g.caregiver_id = (SELECT auth.uid())
        AND g.status = 'approved'
        AND g.share_medicines = true
    )
  )
  WITH CHECK (
    patient_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.guardian_sharing_grants g
      WHERE g.guardian_id = follow_up_appointments.patient_id
        AND g.caregiver_id = (SELECT auth.uid())
        AND g.status = 'approved'
        AND g.share_medicines = true
    )
  );

DROP POLICY IF EXISTS medicine_inventory_access ON public.medicine_inventory;
CREATE POLICY medicine_inventory_access ON public.medicine_inventory
  FOR ALL TO authenticated
  USING (
    patient_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.guardian_sharing_grants g
      WHERE g.guardian_id = medicine_inventory.patient_id
        AND g.caregiver_id = (SELECT auth.uid())
        AND g.status = 'approved'
        AND g.share_medicines = true
    )
  )
  WITH CHECK (
    patient_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.guardian_sharing_grants g
      WHERE g.guardian_id = medicine_inventory.patient_id
        AND g.caregiver_id = (SELECT auth.uid())
        AND g.status = 'approved'
        AND g.share_medicines = true
    )
  );

DROP POLICY IF EXISTS medicine_inventory_tx_access ON public.medicine_inventory_transactions;
CREATE POLICY medicine_inventory_tx_access ON public.medicine_inventory_transactions
  FOR ALL TO authenticated
  USING (
    patient_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.guardian_sharing_grants g
      WHERE g.guardian_id = medicine_inventory_transactions.patient_id
        AND g.caregiver_id = (SELECT auth.uid())
        AND g.status = 'approved'
        AND g.share_medicines = true
    )
  )
  WITH CHECK (actor_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS medicine_refill_requests_access ON public.medicine_refill_requests;
CREATE POLICY medicine_refill_requests_access ON public.medicine_refill_requests
  FOR ALL TO authenticated
  USING (
    patient_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.guardian_sharing_grants g
      WHERE g.guardian_id = medicine_refill_requests.patient_id
        AND g.caregiver_id = (SELECT auth.uid())
        AND g.status = 'approved'
        AND g.share_medicines = true
    )
  )
  WITH CHECK (
    patient_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.guardian_sharing_grants g
      WHERE g.guardian_id = medicine_refill_requests.patient_id
        AND g.caregiver_id = (SELECT auth.uid())
        AND g.status = 'approved'
        AND g.share_medicines = true
    )
  );

DROP POLICY IF EXISTS medicine_voice_reminders_access ON public.medicine_voice_reminders;
CREATE POLICY medicine_voice_reminders_access ON public.medicine_voice_reminders
  FOR ALL TO authenticated
  USING (
    patient_id = (SELECT auth.uid())
    OR recorded_by_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.guardian_sharing_grants g
      WHERE g.guardian_id = medicine_voice_reminders.patient_id
        AND g.caregiver_id = (SELECT auth.uid())
        AND g.status = 'approved'
        AND g.share_medicines = true
    )
  )
  WITH CHECK (
    patient_id = (SELECT auth.uid())
    OR recorded_by_id = (SELECT auth.uid())
  );

DROP POLICY IF EXISTS medicine_notif_settings_self ON public.medicine_notification_settings;
CREATE POLICY medicine_notif_settings_self ON public.medicine_notification_settings
  FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS medicine_audit_events_access ON public.medicine_audit_events;
CREATE POLICY medicine_audit_events_access ON public.medicine_audit_events
  FOR SELECT TO authenticated
  USING (
    patient_id = (SELECT auth.uid())
    OR actor_id = (SELECT auth.uid())
  );

-- Register real-time publication where supported
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.prescriptions; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.medicine_inventory; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.medicine_refill_requests; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.medicine_voice_reminders; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.follow_up_appointments; EXCEPTION WHEN duplicate_object THEN NULL; END;
  END IF;
END $$;
