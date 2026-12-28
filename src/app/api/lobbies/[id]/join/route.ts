export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { authorize } from '@/lib/supabase/server';

type JoinBody = { nickname?: string };

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const { id } = await ctx.params;
  const access = await authorize();
  if (access instanceof Response) return access;
  const { supabase, userId } = access;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const nickname = (body as JoinBody | null)?.nickname;
  const nick = typeof nickname === 'string' && nickname.trim() ? nickname.trim() : null;

  // Ensure lobby exists
  const { data: lobby, error: lerr } = await supabase
    .from('lobbies')
    .select('id, creator, title, code')
    .eq('id', id)
    .single();
  if (lerr || !lobby) return NextResponse.json({ error: 'lobby not found' }, { status: 404 });

  const role = userId === lobby.creator ? 'host' : 'guest';
  const { error } = await supabase.from('lobby_members').upsert({
    lobby_id: id, user_id: userId, role, nickname: nick,
  }, { onConflict: 'lobby_id,user_id' });
  if (error) return NextResponse.json({ error: 'Could not join lobby.' }, { status: 500 });
  return NextResponse.json({ userId, role, nickname: nick, title: lobby.title, code: lobby.code });
}
