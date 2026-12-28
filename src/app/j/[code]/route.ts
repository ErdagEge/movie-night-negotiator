export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { database } from '@/lib/supabase/server';

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ code: string }> }
) {
  const { code } = await ctx.params;
  if (!/^[a-f0-9]{8}$/i.test(code)) return NextResponse.json({ error: 'Invalid invite' }, { status: 404 });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Server database access is not configured.' }, { status: 503 });
  }
  const supabase = database();

  const { data, error } = await supabase
    .from('lobbies')
    .select('id')
    .eq('code', code.toLowerCase())
    .single();

  if (error || !data) {
    return NextResponse.json({ error: 'Invite not found' }, { status: 404 });
  }

  return new NextResponse(null, {
    status: 302,
    headers: { Location: `/l/${data.id}`, 'Cache-Control': 'no-store' },
  });
}
