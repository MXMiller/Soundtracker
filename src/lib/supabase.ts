import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_PUBLIC_SUPABASE_URL;
const publishableKey = import.meta.env.VITE_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

const offlineMode = typeof window !== "undefined" && Boolean(
  (window as Window & { __SOUNDTRACKER_OFFLINE_BOOTSTRAP__?: unknown })
    .__SOUNDTRACKER_OFFLINE_BOOTSTRAP__,
);

if (!offlineMode && (!url || !publishableKey)) {
  throw new Error(
    "Supabase is not configured. Set VITE_PUBLIC_SUPABASE_URL and VITE_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.",
  );
}

// Only the browser-safe publishable key belongs in VITE_ variables.
export const supabase = createClient(
  url || "https://offline.soundtracker.invalid",
  publishableKey || "offline-placeholder-key",
  {
  auth: offlineMode
    ? { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    : undefined,
  },
);
