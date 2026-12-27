import { createAuthClient } from "better-auth/react";
import { adminClient, emailOTPClient } from "better-auth/client/plugins";

// No baseURL: same origin as the page (the web admin).
export const authClient = createAuthClient({
  plugins: [emailOTPClient(), adminClient()],
});
