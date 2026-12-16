import { createBrowserClient } from "@supabase/ssr";

function getPublicUrl(): string {
  return process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
}

function getPublicKey(): string {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    ""
  );
}

export function isSupabaseClientConfigured(): boolean {
  return Boolean(getPublicUrl() && getPublicKey());
}

export function createSupabaseBrowserClient() {
  const url = getPublicUrl();
  const anonKey = getPublicKey();
  if (!url || !anonKey) {
    throw new Error("Supabase browser credentials are not configured.");
  }
  return createBrowserClient(url, anonKey);
}
