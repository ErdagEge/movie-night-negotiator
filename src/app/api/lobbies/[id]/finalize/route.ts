export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase/server';
import { getOrSetClientUserId } from '@/lib/user';

import { borda } from '@/lib/vote/borda';

export async function POST(
  _req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const { id } = await ctx.params;
  const supabase = await createServerClient();
  const userId = await getOrSetClientUserId();

  // Host guard
  const { data: lobby, error: lErr } = await supabase
    .from('lobbies')
    .select('id, creator')
    .eq('id', id)
    .single();

  if (lErr || !lobby) return NextResponse.json({ error: 'lobby not found' }, { status: 404 });
  if (lobby.creator !== userId) return NextResponse.json({ error: 'host only' }, { status: 403 });

  // Load candidates & rankings & member nicknames
  const [{ data: cands, error: cErr }, { data: ranks, error: rErr }, { data: members, error: mErr }] = await Promise.all([
    supabase.from('candidates').select('id,title').eq('lobby_id', id),
    supabase.from('rankings').select('user_id,candidate_id,position').eq('lobby_id', id),
    supabase.from('lobby_members').select('user_id,nickname').eq('lobby_id', id),
  ]);
  if (cErr) return NextResponse.json({ error: cErr.message }, { status: 500 });
  if (rErr) return NextResponse.json({ error: rErr.message }, { status: 500 });
  if (mErr) return NextResponse.json({ error: mErr.message }, { status: 500 });

  const tally = borda(cands ?? [], members ?? [], ranks ?? []);
  if (!tally) {
    return NextResponse.json({ error: 'At least one complete ballot is required.' }, { status: 409 });
  }

  const { details, scores, winner_candidate_id } = tally;
  const { data: result, error } = await supabase.from('results')
    .upsert({
      lobby_id: id, method: details.method, tie_breaker: details.tie_breaker,
      scores, winner_candidate_id, details, vote_revision: crypto.randomUUID(), rationale: null,
    }, { onConflict: 'lobby_id' })
    .select('lobby_id,winner_candidate_id,scores,rationale')
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ result, details });
}

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const { id } = await ctx.params;
  const supabase = await createServerClient();

  // Has a result been stored?
  const { data: resRow, error: resErr } = await supabase
    .from('results')
    .select('lobby_id, winner_candidate_id, scores, details, rationale')
    .eq('lobby_id', id)
    .maybeSingle();

  if (resErr) return NextResponse.json({ error: resErr.message }, { status: 500 });
  if (!resRow) return NextResponse.json({ error: 'no result' }, { status: 404 });

  // Legacy results have no historical ballots. Never mix them with live votes.
  const { details, ...result } = resRow;
  return NextResponse.json({ result, details });
}
