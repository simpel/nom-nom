import { processStalePartyInsights } from "@/server/admin/party-insights";

/**
 * Scheduled daily at 00:00 UTC (src/worker/index.ts): refreshes the taste
 * profiles of parties whose meals or ratings changed. It replaced the Vercel
 * cron that called /api/cron/insights.
 */
export async function run(): Promise<void> {
  const result = await processStalePartyInsights();
  console.info("[party-insights]", JSON.stringify(result));
}
