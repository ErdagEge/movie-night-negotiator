import 'server-only';
import { lobbySchema } from './schema';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;

// Isolate the service role from user-controlled cookies and Authorization headers.
export function database() {
  return createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    db: { schema: lobbySchema },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export async function authorize(lobbyId?: string, hostOnly = false) {
  const store = await cookies();
  const client = createServerClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: entries => entries.forEach(({ name, value, options }) => store.set(name, value, options)),
    },
  });
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Server database access is not configured.' }, { status: 503 });
  }
  const supabase = database();
  if (lobbyId !== undefined) {
    const query = hostOnly
      ? supabase.from('lobbies').select('id').eq('id', lobbyId).eq('creator', user.id)
      : supabase.from('lobby_members').select('lobby_id').eq('lobby_id', lobbyId).eq('user_id', user.id);
    const { data, error } = await query.maybeSingle();
    if (error) return NextResponse.json({ error: 'Cannot verify access.' }, { status: 503 });
    if (!data) return NextResponse.json({ error: hostOnly ? 'Host only.' : 'Join this lobby first.' }, { status: 403 });
  }
  return { supabase, userId: user.id };
}
