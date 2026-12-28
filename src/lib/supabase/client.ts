import { createBrowserClient } from '@supabase/ssr';

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}

let pending: Promise<void> | undefined;

// Share sign-in across simultaneous mounts, including React Strict Mode.
export function ensureSession() {
  pending ??= (async () => {
    const { auth } = createClient();
    const { data } = await auth.getSession();
    if (data.session) return;
    const { error } = await auth.signInAnonymously();
    if (error) throw error;
  })().finally(() => { pending = undefined; });
  return pending;
}
