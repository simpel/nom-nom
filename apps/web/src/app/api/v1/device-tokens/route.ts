import { z } from "zod";
import { prisma, route } from "@/server/api/handler";
import { apnsToken } from "@/server/account/device-token";

const registration = z.object({
  apns_token: apnsToken,
  environment: z.enum(["sandbox", "production"]).default("sandbox"),
});

/**
 * Register this device for pushes (the device_tokens upsert on
 * user_id,apns_token). The row is always the caller's: a `user_id` in the
 * body is ignored. A token belongs to one device, so it is taken off any other
 * account it was still registered to (one that signed out without
 * unregistering), or that account's pushes would land on this person's phone.
 */
export const POST = route(async ({ user, body }) => {
  const { apns_token, environment } = await body(registration);
  const [, row] = await prisma.$transaction([
    prisma.deviceToken.deleteMany({ where: { apnsToken: apns_token, userId: { not: user.id } } }),
    prisma.deviceToken.upsert({
      where: { userId_apnsToken: { userId: user.id, apnsToken: apns_token } },
      create: { userId: user.id, apnsToken: apns_token, environment },
      update: { environment },
    }),
  ]);
  return row;
});
