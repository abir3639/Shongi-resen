-- Shongi Mobile: Native Push Installation Registrations (Android / iOS)
-- Additive & idempotent. Server-managed via Next.js API routes (zero direct PostgREST access).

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
);

CREATE INDEX IF NOT EXISTS idx_mobile_push_devices_user_active
  ON public.mobile_push_devices (user_id, active);

CREATE INDEX IF NOT EXISTS idx_mobile_push_devices_installation
  ON public.mobile_push_devices (installation_id);

ALTER TABLE public.mobile_push_devices ENABLE ROW LEVEL SECURITY;

-- Intentionally NO anon/authenticated policies:
-- All native push device registrations, rotations, and logouts go strictly through
-- authenticated Next.js API routes using service-role / server DB credentials.
