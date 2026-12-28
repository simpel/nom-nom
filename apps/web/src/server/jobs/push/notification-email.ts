import type { Notification, NotificationKind } from "@nom-nom/db";
import { Resend } from "resend";
import { emailSender } from "@/lib/email-sender";

// Kinds that are emailed here. Invite kinds are not: the invite emails
// (notify-invitees, party invites) own them, so they aren't sent twice.
const EMAIL_KINDS = new Set<NotificationKind>(["rating_received", "party_joined", "party_followed", "recipe_liked"]);

export const emailsKind = (kind: NotificationKind) => EMAIL_KINDS.has(kind);

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** /invite universal-links into the app, and falls back to the web landing page. */
export function deepLink(note: Pick<Notification, "mealId" | "partyId">): string {
  if (note.mealId) return `https://www.nomnom.casa/invite?meal_id=${note.mealId}`;
  if (note.partyId) return `https://www.nomnom.casa/invite?party_id=${note.partyId}`;
  // recipe_liked carries only a recipe_id, which has no deep-link target.
  return "https://www.nomnom.casa";
}

/** The old notify-invitees email: the notification's title and body with an "Open Nom Nom" button. */
export function notificationEmail(note: Pick<Notification, "title" | "body" | "mealId" | "partyId">) {
  const url = deepLink(note);
  const [title, body, href] = [escape(note.title), escape(note.body), escape(url)];
  return {
    subject: `${note.title} · Nom Nom`,
    text: `${note.title}\n\n${note.body}\n\nOpen Nom Nom: ${url}\n\nYou're receiving this because email notifications are on in Nom Nom. Turn them off any time in Settings.`,
    html: `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background-color:#0d0e12;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <div style="width:100%;background-color:#0d0e12;padding:40px 0 60px 0;">
    <div style="max-width:520px;margin:0 auto;background-color:#16181f;border:1px solid #272a38;border-radius:20px;overflow:hidden;">
      <div style="background:linear-gradient(135deg,#f97316 0%,#ea580c 100%);padding:28px 32px;text-align:center;">
        <div style="display:inline-block;background:rgba(255,255,255,0.2);border-radius:50%;width:48px;height:48px;line-height:48px;font-size:18px;font-weight:800;color:#ffffff;margin-bottom:8px;">NN</div>
        <h1 style="font-size:22px;font-weight:800;color:#ffffff;margin:0;">Nom Nom</h1>
      </div>
      <div style="padding:32px;color:#cbd5e1;font-size:16px;line-height:1.6;">
        <h2 style="font-size:20px;font-weight:700;color:#ffffff;margin:0 0 10px 0;text-align:center;">${title}</h2>
        <p style="text-align:center;font-size:16px;color:#94a3b8;margin:0 0 26px 0;">${body}</p>
        <div style="text-align:center;">
          <a href="${href}" target="_blank" style="display:inline-block;background:linear-gradient(135deg,#f97316 0%,#ea580c 100%);color:#ffffff;font-size:16px;font-weight:700;text-decoration:none;padding:14px 32px;border-radius:14px;">Open Nom Nom</a>
        </div>
      </div>
      <div style="background-color:#0f1117;padding:20px 32px;font-size:12px;color:#64748b;text-align:center;border-top:1px solid #232736;">
        You're receiving this because email notifications are on in Nom Nom. Turn them off any time in Settings.
      </div>
    </div>
  </div>
</body>
</html>`,
  };
}

/**
 * Emails a notification through Resend. The idempotency key (one per
 * notification, honoured 24 hours) keeps a retried job from sending twice.
 * Throws on failures worth a retry (no status, 429, 5xx); logs the rest.
 * Without RESEND_API_KEY it logs, an error in production.
 */
export async function sendNotificationEmail(note: Notification, to: string): Promise<void> {
  const message = notificationEmail(note);
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    if (process.env.NODE_ENV === "production") console.error("[push] RESEND_API_KEY is not set; notification email not sent.");
    else console.log(`[push] notification email to ${to}: ${message.subject}`);
    return;
  }

  const { error } = await new Resend(key).emails.send(
    { ...emailSender(), to, ...message },
    { idempotencyKey: `notification/${note.id}` },
  );
  if (!error) return;
  if (error.statusCode === null || error.statusCode === 429 || error.statusCode >= 500) {
    throw new Error(`notification email failed: ${error.message}`);
  }
  console.error(`[push] notification email to ${to} failed: ${error.message}`);
}
