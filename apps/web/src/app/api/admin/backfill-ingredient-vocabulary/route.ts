import { NextResponse } from 'next/server';
import { z } from 'zod';
import { adminGuard } from '@/lib/admin-auth';
import { backfillIngredientVocabulary } from '@/server/admin/backfills';
import { jsonBody } from '@/server/admin/insight-common';

export const maxDuration = 300;

const Body = z.object({ recipe_id: z.string().uuid().optional() });

/** Queues canonicalize-ingredients jobs: one recipe (`recipe_id`, always) or up to 50 not yet done. */
export async function POST(request: Request) {
    const denied = await adminGuard();
    if (denied) return denied;

    const body = Body.safeParse(await jsonBody(request));
    if (!body.success) return NextResponse.json({ error: 'Invalid body' }, { status: 400 });

    try {
        const result = await backfillIngredientVocabulary(body.data.recipe_id);
        return NextResponse.json({ success: true, updated: result.queued, ...result });
    } catch (e) {
        return NextResponse.json({ error: (e as Error).message }, { status: 500 });
    }
}
