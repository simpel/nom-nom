import { prisma } from "@nom-nom/db";
import { hasPro } from "@/server/api/access";
import { ApiError, notFound } from "@/server/api/errors";

/**
 * Feature flag: whether Nom Nom Pro is paid for (RevenueCat). Off by default,
 * so anyone signed in can turn Pro on for free. Set PRO_PAYMENTS_ENABLED=true
 * together with `BillingConfig.paymentsEnabled` in the iOS app.
 */
export const proPaymentsEnabled = () => process.env.PRO_PAYMENTS_ENABLED === "true";

/**
 * Turns Pro on for the caller while payments are off. A free grant is `active`
 * with no expiry and no RevenueCat id, which tells it apart from a purchase.
 */
export async function claimFreePro(uid: string) {
  if (proPaymentsEnabled()) {
    throw new ApiError(403, "Nom Nom Pro is a subscription now. Update the app to subscribe.", "payments_enabled");
  }
  if (!(await hasPro(uid))) {
    await prisma.profile.updateMany({
      where: { id: uid },
      data: { subscriptionStatus: "active", subscriptionExpiresAt: null, revenuecatAppUserId: null },
    });
  }
  const profile = await prisma.profile.findUnique({ where: { id: uid } });
  if (!profile) throw notFound("Your profile");
  return profile;
}
