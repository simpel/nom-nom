import { route } from "@/server/api/handler";
import { claimFreePro } from "@/server/account/pro";

/** Turn on Nom Nom Pro for free while payments are off (403 once they're on). Returns your profile. */
export const POST = route(async ({ user }) => claimFreePro(user.id));
