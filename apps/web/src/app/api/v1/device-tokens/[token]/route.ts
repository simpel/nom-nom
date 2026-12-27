import { route, prisma } from "@/server/api/handler";
import { apnsToken } from "@/server/account/device-token";

/** Unregister this device before sign-out (device_tokens_all_own). Idempotent: 204 either way. */
export const DELETE = route<{ token: string }>(async ({ user, params }) => {
  const token = apnsToken.parse(params.token);
  await prisma.deviceToken.deleteMany({ where: { userId: user.id, apnsToken: token } });
});
