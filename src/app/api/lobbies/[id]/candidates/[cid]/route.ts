export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { authorize } from '@/lib/supabase/server';

export async function DELETE(
  _req: Request,
  ctx: { params: Promise<{ id: string; cid: string }> }
) {
  const { id, cid } = await ctx.params;
  const access = await authorize(id, true);
  if (access instanceof Response) return access;
  const { supabase } = access;

  const { error: dErr } = await supabase
    .from('candidates')
    .delete()
    .eq('id', cid)
    .eq('lobby_id', id);

  if (dErr) return NextResponse.json({ error: dErr.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
