// The sign-in code email (email OTP).
// `code` is digits only and `siteUrl` comes from config, so neither needs escaping.
// Colours are the design system's Stone and Pine roles; mail clients read no CSS variables.
export function signInCodeEmail({ code, siteUrl }: { code: string; siteUrl: string }) {
  return {
    subject: "Your Nom Nom code",
    text: `Your Nom Nom code is ${code}. It can only be used once. If you didn't ask to sign in, you can ignore this email.`,
    html: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Your Nom Nom code</title>
  <style>
    body { margin: 0; padding: 0; background-color: #EFF1F4; color: #16181A; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 16px; line-height: 1.5; }
    .content { max-width: 480px; margin: 0 auto; padding: 40px 24px; }
    .icon { display: block; border: 0; border-radius: 12px; }
    h1 { margin: 24px 0 8px; font-family: Newsreader, Georgia, serif; font-size: 28px; font-weight: 400; line-height: 1.25; }
    p { margin: 0; color: #3A3F45; }
    .code { margin: 24px 0; padding: 20px 24px; border-radius: 16px; background-color: #FFFFFF; color: #16181A; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 32px; line-height: 1.25; letter-spacing: 6px; }
  </style>
</head>
<body>
  <div class="content">
    <img class="icon" src="${siteUrl}/icon.png" width="48" height="48" alt="Nom Nom">
    <h1>Your sign-in code</h1>
    <p>Enter it in the app to sign in.</p>
    <div class="code">${code}</div>
    <p>It can only be used once. If you didn't ask to sign in, you can ignore this email.</p>
  </div>
</body>
</html>
`,
  };
}
