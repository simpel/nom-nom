import { prepareUserDeletion, prisma, setUpNewAccount } from "@nom-nom/db";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { admin, bearer, emailOTP } from "better-auth/plugins";
import { enqueue } from "@/server/api/jobs";
import { sendSignInCode } from "./auth-email";
import { authConfig, isAdminEmail, isReviewerSignIn } from "./auth-config";

/**
 * Sign-in for Nom Nom (Better Auth).
 *
 * - The iOS app signs in with a 6-digit email code or Sign in with Apple
 *   (the native ID token), then sends `Authorization: Bearer <token>` on every
 *   request (bearer plugin; the token comes back in `set-auth-token`).
 * - The web admin signs in with an email code too and gets a session cookie.
 *   Only users with role `admin` get past /admin and /api/admin; ADMIN_EMAILS
 *   decides who that is (promoted when they sign in).
 * - The App Store reviewer account signs in with REVIEWER_CODE instead of an
 *   emailed code. It is never an admin.
 */
const config = authConfig();

export const auth = betterAuth({
  appName: "Nom Nom",
  baseURL: config.baseURL,
  secret: config.secret,
  trustedOrigins: config.trustedOrigins,
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  advanced: { database: { generateId: "uuid" } },

  // A phone stays signed in: sessions last 60 days and renew daily while used.
  session: { expiresIn: 60 * 60 * 24 * 60, updateAge: 60 * 60 * 24 },

  // Accounts are deleted through DELETE /api/v1/me (deleteAccount), which also
  // removes their photos and works however old the session is. Better Auth's
  // own /delete-user stays off; the hooks below run on either path.
  user: { deleteUser: { enabled: false } },

  databaseHooks: {
    user: {
      create: {
        // Profile + claim the invites sent to this email before sign-up.
        after: async (user) => {
          const notifications = await setUpNewAccount(prisma, user);
          for (const notificationId of notifications) await enqueue("push-notification", { notificationId });
        },
      },
      delete: {
        // Hand over or delete the user's parties; the foreign keys do the rest.
        before: async (user) => {
          await prepareUserDeletion(prisma, user.id);
          return true;
        },
      },
    },
    session: {
      create: {
        after: async (session) => {
          const user = await prisma.user.findUnique({
            where: { id: session.userId },
            select: { email: true, role: true },
          });
          if (user && user.role !== "admin" && isAdminEmail(user.email, config)) {
            await prisma.user.update({ where: { id: session.userId }, data: { role: "admin" } });
          }
        },
      },
    },
  },

  socialProviders: config.appleBundleId
    ? {
        // Native Sign in with Apple only: the app sends Apple's ID token, whose
        // audience is the bundle id. No web redirect flow, so no client secret.
        apple: {
          clientId: config.appleBundleId,
          clientSecret: "",
          appBundleIdentifier: config.appleBundleId,
        },
      }
    : {},

  rateLimit: {
    customRules: {
      "/email-otp/send-verification-otp": { window: 60, max: 3 },
      "/sign-in/email-otp": { window: 60, max: 10 },
    },
  },

  plugins: [
    emailOTP({
      otpLength: 6,
      expiresIn: 10 * 60,
      allowedAttempts: 5,
      storeOTP: "hashed",
      // The reviewer's code is fixed (and never emailed); everyone else gets a
      // random one.
      generateOTP: ({ email }) => (isReviewerSignIn(email, config) ? config.reviewer?.code : undefined),
      sendVerificationOTP: async ({ email, otp }) => {
        if (isReviewerSignIn(email, config)) return;
        await sendSignInCode({ email, code: otp, config });
      },
    }),
    bearer(),
    admin(),
  ],
});

export type Session = typeof auth.$Infer.Session;
