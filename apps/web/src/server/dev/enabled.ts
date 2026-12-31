import { isLocalDatabase } from "@nom-nom/db/local";

/**
 * Whether test users may sign in without a code: only under `next dev`
 * (NODE_ENV is fixed at build time, so a production build can never turn it
 * on) and only on a database on this machine.
 */
export const devSignInEnabled = () =>
  process.env.NODE_ENV === "development" && isLocalDatabase(process.env.DATABASE_URL);
