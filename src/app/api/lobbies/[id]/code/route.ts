export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { authorize } from '@/lib/supabase/server';
import { randomBytes } from 'crypto';

function genCode(): string {
    return randomBytes(4).toString('hex'); // 8-char lowercase hex
}

export async function POST(
    _req: Request,
    ctx: { params: Promise<{ id: string }> }
) {
    const { id } = await ctx.params;
    const access = await authorize(id, true);
    if (access instanceof Response) return access;
    const { supabase } = access;

    for (let i = 0; i < 5; i++) {
        const code = genCode();
        const { data, error } = await supabase
            .from('lobbies')
            .update({ code })
            .eq('id', id)
            .select('code')
            .single();

        if (!error && data) return NextResponse.json({ code: data.code });

        const pgCode = (error as { code?: string } | null)?.code;
        if (pgCode !== '23505') return NextResponse.json({ error: error?.message ?? 'update failed' }, { status: 500});
    }

    return NextResponse.json({ error: 'could not allocate new code' }, { status: 500 });
}