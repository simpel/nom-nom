import { NextResponse } from 'next/server';
import { z } from 'zod';
import { adminGuard } from '@/lib/admin-auth';
import { backfillHealthScores } from '@/server/admin/backfills';
import { jsonBody } from '@/server/admin/insight-common';

export const maxDuration = 300;

// `recipe_id`: one recipe. `mode: 'missing_taxonomy'`: recipes lacking recipe kind / cooking
// method links. Otherwise: recipes without a health score.
const Body = z.object({ recipe_id: z.string().uuid().optional(), mode: z.literal('missing_taxonomy').optional() });

export async function POST(request: Request) {
    const denied = await adminGuard();
    if (denied) return denied;

    const body = Body.safeParse(await jsonBody(request));
    if (!body.success) return NextResponse.json({ error: 'Invalid body' }, { status: 400 });

    try {
        const result = await backfillHealthScores({ recipeId: body.data.recipe_id, missingTaxonomy: body.data.mode === 'missing_taxonomy' });
        return NextResponse.json({ success: true, ...result });
    } catch (e) {
        return NextResponse.json({ error: (e as Error).message }, { status: 500 });
    }
}
