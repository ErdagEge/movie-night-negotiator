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
  const { supabase } = access;
  const { data, error } = await supabase
    .from('lobby_members')
    .select('user_id, role, nickname, joined_at')
    .eq('lobby_id', id)
    .order('joined_at', { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ members: data ?? [] });
}
