import { NextResponse } from 'next/server';
import { adminGuard } from '@/lib/admin-auth';
import { backfillRecipeEmbeddings } from '@/server/admin/backfills';

export const maxDuration = 300;

/** Embeds up to 100 recipes that have no embedding. */
export async function POST() {
    const denied = await adminGuard();
    if (denied) return denied;

    try {
        return NextResponse.json({ success: true, ...(await backfillRecipeEmbeddings()) });
    } catch (e) {
        return NextResponse.json({ error: (e as Error).message }, { status: 500 });
    }
}
