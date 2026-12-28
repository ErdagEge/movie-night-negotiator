export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { authorize } from '@/lib/supabase/server';

import { borda } from '@/lib/vote/borda';

export async function POST(
  _req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const { id } = await ctx.params;
  const access = await authorize(id, true);
  if (access instanceof Response) return access;
  const { supabase, userId } = access;

  const { data: snapshot, error } = await supabase.rpc('vote_snapshot', { p_lobby: id });
  if (error || !snapshot) return NextResponse.json({ error: 'Could not load ballots.' }, { status: 500 });
  const tally = borda(snapshot.candidates, snapshot.members, snapshot.rankings);
  if (!tally) {
    return NextResponse.json({ error: 'At least one complete ballot is required.' }, { status: 409 });
  }

  const { details, scores, winner_candidate_id } = tally;
  const { data: published, error: publishError } = await supabase.rpc('publish_vote', {
    p_lobby: id, p_host: userId, p_snapshot: snapshot, p_tally: tally,
  });
  if (publishError) return NextResponse.json({ error: 'Could not publish result.' }, { status: 500 });
  if (!published) return NextResponse.json({ error: 'Voting changed. Review progress and retry.' }, { status: 409 });
  return NextResponse.json({ result: { lobby_id: id, scores, winner_candidate_id, rationale: null }, details });
}

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const { id } = await ctx.params;
  const access = await authorize(id);
  if (access instanceof Response) return access;
  const { supabase } = access;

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
