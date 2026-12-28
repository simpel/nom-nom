import { Resend } from "resend";
import { signInCodeEmail } from "@/emails/sign-in-code";
import type { AuthConfig } from "./auth-config";
import { emailSender } from "./email-sender";

/**
 * Emails a sign-in code through Resend. Without RESEND_API_KEY outside
 * production, the code is logged instead, so local sign-in needs no inbox.
 * Not awaited by the caller's response timing: a failed send is logged, and
 * the person asks for a new code.
 */
export async function sendSignInCode({
  email,
  code,
  config,
}: {
  email: string;
  code: string;
  config: AuthConfig;
}): Promise<void> {
  if (!config.resendApiKey) {
    if (config.production) throw new Error("RESEND_API_KEY is not set.");
    console.log(`[auth] sign-in code for ${email}: ${code}`);
    return;
  }

  const message = signInCodeEmail({ code, siteUrl: config.baseURL ?? "https://www.nomnom.casa" });
  const resend = new Resend(config.resendApiKey);
  void resend.emails
    .send({ ...emailSender(), to: email, ...message })
    .then(({ error }) => {
      if (error) console.error(`[auth] sign-in code email failed: ${error.message}`);
    })
    .catch((error: unknown) => console.error("[auth] sign-in code email failed", error));
}
