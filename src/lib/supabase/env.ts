/**
 * Unified Supabase & PostgreSQL environment resolution.
 * Supports both classic Supabase env names (NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY)
 * and newer Vercel Marketplace Supabase integration names (NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
 * SUPABASE_SECRET_KEY, POSTGRES_URL, POSTGRES_PRISMA_URL, POSTGRES_URL_NON_POOLING).
 */

export function getSupabaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    process.env.SUPABASE_URL?.trim() ||
    ""
  );
}

export function getSupabaseAnonKey(): string {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.SUPABASE_ANON_KEY?.trim() ||
    process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ||
    ""
  );
}

export function getSupabaseServiceRoleKey(): string {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    ""
  );
}

export function getPostgresConnectionString(): string {
  return (
    process.env.POSTGRES_URL?.trim() ||
    process.env.POSTGRES_PRISMA_URL?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    process.env.POSTGRES_URL_NON_POOLING?.trim() ||
    ""
  );
}

function getExplicitMode(): string {
  return (process.env.SHONGI_BACKEND_MODE || "").trim().toLowerCase();
}

/**
 * True when PostgreSQL should be used as the server database.
 * - Explicitly disabled when SHONGI_BACKEND_MODE=sqlite, or locally when SHONGI_BACKEND_MODE=local (outside Vercel).
 * - Automatically enabled on Vercel whenever POSTGRES_URL / DATABASE_URL is connected via Supabase integration.
 */
export function isPostgresConfigured(): boolean {
  const mode = getExplicitMode();
  if (mode === "sqlite") return false;
  if (mode === "local" && !process.env.VERCEL) return false;
  return Boolean(getPostgresConnectionString());
}

/**
 * True when Supabase Auth (auth.users + @supabase/ssr cookies) should back authentication.
 * Activated whenever Supabase credentials are present and backend is not forced to local SQLite.
 */
export function isSupabaseAuthConfigured(): boolean {
  const mode = getExplicitMode();
  if (mode === "sqlite") return false;
  if (mode === "local" && !process.env.VERCEL) return false;
  const hasSupabaseCreds = Boolean(getSupabaseUrl() && getSupabaseAnonKey());
  if (!hasSupabaseCreds) return false;
  return mode === "supabase" || isPostgresConfigured();
}

/**
 * Private Supabase Storage bucket name for Health Vault attachments.
 * Must always be provisioned with `public = false`.
 */
export function getHealthVaultBucket(): string {
  return process.env.SHONGI_VAULT_BUCKET?.trim() || "health-vault";
}

/**
 * True when Health Vault attachments should use private Supabase Storage
 * instead of local private disk storage (`.shongi-local/vault-storage`).
 */
export function isSupabaseStorageConfigured(): boolean {
  const mode = getExplicitMode();
  if (mode === "sqlite") return false;
  if (mode === "local" && !process.env.VERCEL) return false;
  return Boolean(getSupabaseUrl() && getSupabaseServiceRoleKey());
}
