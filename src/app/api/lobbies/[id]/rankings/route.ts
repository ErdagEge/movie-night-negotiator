import { NextResponse } from 'next/server';
import { authorize } from '@/lib/supabase/server';

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const { id } = await ctx.params;
  const access = await authorize(id);
  if (access instanceof Response) return access;
  const { supabase, userId } = access;

  const { data, error } = await supabase
    .from('rankings')
    .select('candidate_id, position')
    .eq('lobby_id', id)
    .eq('user_id', userId)
    .order('position', { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ranking: (data ?? []).map(r => r.candidate_id) });
}

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const { id } = await ctx.params;
  const access = await authorize(id);
  if (access instanceof Response) return access;
  const { supabase, userId } = access;
  const body = await req.json().catch(() => null);
  const ranking: unknown = body?.ranking;
  if (!Array.isArray(ranking) || !ranking.length ||
      !ranking.every(cid => typeof cid === 'string' && cid.length > 0) ||
      new Set(ranking).size !== ranking.length) {
    return NextResponse.json({ error: 'Rank each movie exactly once.' }, { status: 400 });
  }

  const { data, error } = await supabase.rpc('replace_ballot', {
    p_lobby: id, p_user: userId, p_order: ranking,
  });
  if (error) return NextResponse.json({ error: 'Could not save your ranking.' }, { status: 500 });
  if (data === 'not_member') return NextResponse.json({ error: 'Join the lobby first.' }, { status: 403 });
  if (data !== 'saved') {
    return NextResponse.json({ error: 'Review the updated movie list and save again.' }, { status: 409 });
  }
  return NextResponse.json({ ok: true });
}
