import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";

// Every Better Auth endpoint: /api/auth/email-otp/send-verification-otp,
// /api/auth/sign-in/email-otp, /api/auth/sign-in/social, /api/auth/get-session,
// /api/auth/sign-out, /api/auth/delete-user, /api/auth/admin/*.
export const { GET, POST } = toNextJsHandler(auth);
