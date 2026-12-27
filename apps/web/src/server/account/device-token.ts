import { z } from "zod";

/** An APNs device token as the app sends it: hex. */
export const apnsToken = z.string().regex(/^[0-9a-fA-F]{16,200}$/, "Not an APNs device token.");
