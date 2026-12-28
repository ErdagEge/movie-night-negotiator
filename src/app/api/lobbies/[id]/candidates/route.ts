import { NextResponse } from 'next/server';
import { authorize } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const { id } = await ctx.params;            // ⬅️ await params
  const access = await authorize(id);
  if (access instanceof Response) return access;
  const { supabase } = access;
  const { data, error } = await supabase
    .from('candidates')
    .select('id,title,created_at,added_by')
    .eq('lobby_id', id)
    .order('created_at', { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ candidates: data ?? [] });
}

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const { id } = await ctx.params;            // ⬅️ await params
  const access = await authorize(id);
  if (access instanceof Response) return access;
  const { supabase, userId } = access;

  const title = (await req.json().catch(() => null))?.title;
  if (!title || typeof title !== 'string' || !title.trim()) {
    return NextResponse.json({ error: 'title required' }, { status: 400 });
  }

  const { error } = await supabase.from('candidates').insert({
    lobby_id: id,
    title: title.trim(),
    added_by: userId,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
