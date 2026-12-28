// The "rate this meal" invite email, moved from the send-invite-email edge
// function. Same look as the party invite email (parties/invite-email-template.ts).
// Names come from people, so everything interpolated into HTML is escaped.

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function mealInviteEmail(input: {
  inviterName: string;
  recipeName: string;
  inviteeEmail: string;
  isExistingUser: boolean;
  actionUrl: string;
}) {
  const inviter = escape(input.inviterName);
  const recipe = escape(input.recipeName);
  const email = escape(input.inviteeEmail);
  const url = escape(input.actionUrl);
  const steps = input.isExistingUser
    ? `Tap the button above to open <strong>Nom Nom</strong> on your device, or open the app anytime to find the meal in your inbox.`
    : `1. Tap the button above to open or install <strong>Nom Nom</strong> on your phone.<br>2. Sign in with your email (<strong>${email}</strong>).<br>3. The meal will be waiting for your rating as soon as you sign in!`;

  return {
    subject: `${input.inviterName} invited you to rate ${input.recipeName} on Nom Nom`,
    text:
      `${input.inviterName} cooked or shared ${input.recipeName} and invited you to rate it on Nom Nom.\n\n` +
      `Rate the meal: ${input.actionUrl}\n\n` +
      `If you weren't expecting this invitation, you can safely ignore this email.`,
    html: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>You're invited to Nom Nom</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; color: #0f172a; margin: 0; padding: 0; }
    .wrapper { width: 100%; background-color: #f8fafc; padding: 40px 0 60px 0; }
    .container { max-width: 560px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 20px; overflow: hidden; }
    .header { background: linear-gradient(135deg, #f97316 0%, #ea580c 100%); padding: 36px 32px 32px 32px; text-align: center; }
    .brand-title { font-family: 'Newsreader', ui-serif, Georgia, serif; font-size: 26px; font-weight: 800; color: #ffffff; margin: 0; }
    .brand-subtitle { font-size: 13px; color: rgba(255, 255, 255, 0.85); margin: 4px 0 0 0; }
    .content { padding: 36px 32px 28px 32px; color: #334155; font-size: 16px; line-height: 1.6; }
    .headline { font-family: 'Newsreader', ui-serif, Georgia, serif; font-size: 22px; font-weight: 700; color: #0f172a; margin: 0 0 14px 0; text-align: center; }
    .lead-text { text-align: center; color: #475569; margin: 0 0 24px 0; }
    .item-card { background-color: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 14px; padding: 22px 20px; margin: 0 0 28px 0; text-align: center; }
    .item-badge { display: inline-block; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1.2px; color: #ea580c; background: rgba(249, 115, 22, 0.12); padding: 4px 12px; border-radius: 100px; margin-bottom: 10px; }
    .item-name { font-family: 'Newsreader', ui-serif, Georgia, serif; font-size: 22px; font-weight: 800; color: #0f172a; margin: 0; }
    .cta-container { text-align: center; margin: 28px 0 32px 0; }
    .cta-button { display: inline-block; background: #ea580c; color: #ffffff !important; font-size: 17px; font-weight: 700; text-decoration: none; padding: 16px 36px; border-radius: 14px; }
    .helper-box { background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px 20px; margin-top: 24px; font-size: 14px; color: #64748b; }
    .helper-title { font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.8px; color: #475569; margin: 0 0 6px 0; }
    .footer { background-color: #f1f5f9; padding: 24px 32px; font-size: 12px; color: #64748b; text-align: center; border-top: 1px solid #e2e8f0; }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="container">
      <div class="header">
        <img src="https://www.nomnom.casa/icon.png" width="64" height="64" alt="Nom Nom" style="border-radius: 14px; margin-bottom: 12px;" />
        <h1 class="brand-title">Nom Nom</h1>
        <p class="brand-subtitle">Share good food with the people you care about</p>
      </div>
      <div class="content">
        <h2 class="headline">You're invited!</h2>
        <p class="lead-text"><strong>${inviter}</strong> cooked or shared <strong>${recipe}</strong> and invited you to rate it on <strong>Nom Nom</strong>.</p>
        <div class="item-card">
          <div class="item-badge">Meal to rate</div>
          <div class="item-name">${recipe}</div>
        </div>
        <div class="cta-container"><a href="${url}" class="cta-button" target="_blank">Rate Meal</a></div>
        <div class="helper-box">
          <div class="helper-title">How to get started</div>
          ${steps}
        </div>
      </div>
      <div class="footer">
        Sent by <strong>${inviter}</strong> via Nom Nom.<br>
        If you weren't expecting this invitation, you can safely ignore this email.
      </div>
    </div>
  </div>
</body>
</html>`,
  };
}
