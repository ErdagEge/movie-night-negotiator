import { authorize } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

export async function GET() {
  const access = await authorize();
  if (access instanceof Response) return access;
  return NextResponse.json({ userId: access.userId });
}
