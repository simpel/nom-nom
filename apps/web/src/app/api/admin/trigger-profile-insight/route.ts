import { NextResponse } from 'next/server';
import { z } from 'zod';
import { adminGuard } from '@/lib/admin-auth';
import { failure, jsonBody } from '@/server/admin/insight-common';
import { generateProfileInsight } from '@/server/admin/profile-insight';

export const maxDuration = 60;

const Body = z.object({ profile_id: z.string().uuid() });

export async function POST(request: Request) {
    const denied = await adminGuard();
    if (denied) return denied;

    const body = Body.safeParse(await jsonBody(request));
    if (!body.success) return NextResponse.json({ error: 'Missing profile_id' }, { status: 400 });

    try {
        const result = await generateProfileInsight(body.data.profile_id);
        if (!result.success) return failure(result);
        return NextResponse.json({ success: true });
    } catch (e) {
        return NextResponse.json({ error: (e as Error).message }, { status: 500 });
    }
}
