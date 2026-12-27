import { NextResponse } from 'next/server';
import { z } from 'zod';
import { adminGuard } from '@/lib/admin-auth';
import { failure, jsonBody } from '@/server/admin/insight-common';
import { generatePartyInsightsForParty, processStalePartyInsights } from '@/server/admin/party-insights';

export const maxDuration = 60;

const Body = z.object({ party_id: z.string().uuid().optional(), all: z.boolean().optional(), force: z.boolean().optional() });

/** Regenerates one party's insight (`party_id`) or every stale party's (`all`, 10 at a time). */
export async function POST(request: Request) {
    const denied = await adminGuard();
    if (denied) return denied;

    const body = Body.safeParse(await jsonBody(request));
    if (!body.success) return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
    const { party_id, all, force } = body.data;

    try {
        if (all) {
            const result = await processStalePartyInsights({ force: !!force, batchLimit: 10 });
            return NextResponse.json({ success: true, ...result });
        }
        if (!party_id) return NextResponse.json({ error: 'Missing party_id or all flag' }, { status: 400 });
        const result = await generatePartyInsightsForParty(party_id, { force: !!force });
        if (!result.success) return failure(result);
        return NextResponse.json({ success: true, skipped: result.skipped || false });
    } catch (e) {
        return NextResponse.json({ error: (e as Error).message }, { status: 500 });
    }
}
