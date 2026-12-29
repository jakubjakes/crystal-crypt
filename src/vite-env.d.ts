/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL Supabase projektu pro online žebříček (volitelné). */
  readonly VITE_SUPABASE_URL?: string;
  /** Veřejný anon klíč Supabase (volitelné). */
  readonly VITE_SUPABASE_ANON_KEY?: string;
}
