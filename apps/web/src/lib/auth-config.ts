/** Sign-in settings from the environment (see apps/web/env.example). */
export type AuthConfig = {
  baseURL: string | undefined;
  secret: string | undefined;
  trustedOrigins: string[];
  appleBundleId: string | undefined;
  adminEmails: Set<string>;
  reviewer: { email: string; code: string } | undefined;
  resendApiKey: string | undefined;
  emailFrom: string;
  production: boolean;
};

const list = (value: string | undefined) =>
  (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

export function authConfig(env: NodeJS.ProcessEnv = process.env): AuthConfig {
  const reviewerEmail = env.REVIEWER_EMAIL?.trim().toLowerCase();
  const reviewerCode = env.REVIEWER_CODE?.trim();
  if (reviewerCode && !/^\d{6}$/.test(reviewerCode)) {
    throw new Error("REVIEWER_CODE must be 6 digits.");
  }
  const reviewer = reviewerEmail && reviewerCode ? { email: reviewerEmail, code: reviewerCode } : undefined;
  const adminEmails = new Set(list(env.ADMIN_EMAILS).map((email) => email.toLowerCase()));
  if (reviewer && adminEmails.has(reviewer.email)) {
    // The reviewer's code is shared with App Review; that account must never
    // open /admin.
    throw new Error("REVIEWER_EMAIL must not be in ADMIN_EMAILS.");
  }

  return {
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: list(env.AUTH_TRUSTED_ORIGINS),
    appleBundleId: env.APPLE_BUNDLE_ID?.trim() || undefined,
    adminEmails,
    reviewer,
    resendApiKey: env.RESEND_API_KEY,
    emailFrom: env.EMAIL_FROM ?? "Nom Nom <app@nomnom.casa>",
    production: env.NODE_ENV === "production",
  };
}

export function isReviewerSignIn(email: string, config: AuthConfig): boolean {
  return Boolean(config.reviewer) && email.trim().toLowerCase() === config.reviewer?.email;
}

export function isAdminEmail(email: string, config: AuthConfig): boolean {
  return config.adminEmails.has(email.trim().toLowerCase());
}
