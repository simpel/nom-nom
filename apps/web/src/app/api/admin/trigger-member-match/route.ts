import { NextResponse } from 'next/server';
import { z } from 'zod';
import { adminGuard } from '@/lib/admin-auth';
import { failure, jsonBody } from '@/server/admin/insight-common';
import { generatePartyInsightsForParty } from '@/server/admin/party-insights';

export const maxDuration = 60;

const Body = z.object({ party_id: z.string().uuid() });

/** Member matches are part of the party insight: this always regenerates it. */
export async function POST(request: Request) {
    const denied = await adminGuard();
    if (denied) return denied;

    const body = Body.safeParse(await jsonBody(request));
    if (!body.success) return NextResponse.json({ error: 'Missing party_id' }, { status: 400 });

    try {
        const result = await generatePartyInsightsForParty(body.data.party_id, { force: true });
        if (!result.success) return failure(result);
        return NextResponse.json({ success: true });
    } catch (e) {
        return NextResponse.json({ error: (e as Error).message }, { status: 500 });
    }
}
