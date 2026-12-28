import { completeBallots } from '@/lib/vote/borda';
export const dynamic = 'force-dynamic';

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

    const { data, error } = await supabase.rpc('vote_snapshot', { p_lobby: id });
    if (error || !data) return NextResponse.json({ error: 'Could not load ballots.' }, { status: 500 });
    const ids = data.candidates.map((c: { id: string }) => c.id);
    const ballots = completeBallots(ids, data.members, data.rankings);
    return NextResponse.json({
        candidateCount: ids.length, memberCount: data.members.length,
        fullBallots: ballots.size, myIsFull: ballots.has(userId), revision: data.revision,
    });
}
