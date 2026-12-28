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
    const { auth, realtime } = createClient();
    const { data: current, error } = await auth.getSession();
    if (error) throw error;
    let session = current.session;
    if (!session) {
      const signedIn = await auth.signInAnonymously();
      if (signedIn.error) throw signedIn.error;
      session = signedIn.data.session;
    }
    if (!session) throw new Error('Missing guest session');
    // Bind the first channel join to the verified session, even on a fresh signup.
    await realtime.setAuth(session.access_token);
  })().finally(() => { pending = undefined; });
  return pending;
}
