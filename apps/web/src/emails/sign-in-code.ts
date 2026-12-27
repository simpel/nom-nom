// The sign-in code email (email OTP), moved from Supabase's magic_link template.
// `code` is digits only and `siteUrl` comes from config, so neither needs escaping.
export function signInCodeEmail({ code, siteUrl }: { code: string; siteUrl: string }) {
  return {
    subject: "Your Nom Nom code",
    text: `Your Nom Nom code is ${code}. It can only be used once. If you didn't ask to sign in, you can ignore this email.`,
    html: `
<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <title>Your Nom Nom code</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Newsreader:opsz,wght@6..72,400;500;600;700;800&display=swap" rel="stylesheet">
  <!--[if mso]>
  <style>
    * { font-family: sans-serif !important; }
  </style>
  <![endif]-->
  <style>
    body {
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      background-color: #f8fafc;
      color: #0f172a;
      margin: 0;
      padding: 0;
      -webkit-font-smoothing: antialiased;
      -webkit-text-size-adjust: 100%;
    }
    table {
      border-collapse: collapse;
      mso-table-lspace: 0pt;
      mso-table-rspace: 0pt;
    }
    td {
      padding: 0;
    }
    img {
      border: 0;
      height: auto;
      line-height: 100%;
      outline: none;
      text-decoration: none;
    }
    .wrapper {
      width: 100%;
      table-layout: fixed;
      background-color: #f8fafc;
      padding: 40px 0 60px 0;
    }
    .container {
      max-width: 560px;
      margin: 0 auto;
      background-color: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 20px;
      overflow: hidden;
      box-shadow: 0 12px 30px rgba(0, 0, 0, 0.08);
    }
    .header {
      background: linear-gradient(135deg, #f97316 0%, #ea580c 100%);
      padding: 36px 32px 32px 32px;
      text-align: center;
    }
    .logo-badge {
      display: inline-block;
      background: rgba(255, 255, 255, 0.2);
      border-radius: 50%;
      width: 56px;
      height: 56px;
      line-height: 56px;
      font-size: 20px;
      font-weight: 800;
      letter-spacing: 1px;
      color: #ffffff;
      margin-bottom: 12px;
      text-align: center;
    }
    .brand-title {
      font-family: 'Newsreader', ui-serif, Georgia, serif;
      font-size: 26px;
      font-weight: 800;
      letter-spacing: -0.5px;
      color: #ffffff;
      margin: 0;
    }
    .brand-subtitle {
      font-size: 13px;
      color: rgba(255, 255, 255, 0.85);
      margin: 4px 0 0 0;
      font-weight: 500;
    }
    .content {
      padding: 36px 32px 28px 32px;
      color: #334155;
      font-size: 16px;
      line-height: 1.6;
    }
    .headline {
      font-family: 'Newsreader', ui-serif, Georgia, serif;
      font-size: 22px;
      font-weight: 700;
      color: #0f172a;
      margin: 0 0 14px 0;
      line-height: 1.3;
      text-align: center;
    }
    .lead-text {
      text-align: center;
      font-size: 16px;
      color: #475569;
      margin: 0 0 24px 0;
      line-height: 1.5;
    }
    .item-card {
      background-color: #f1f5f9;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      padding: 32px 20px;
      margin: 0 0 28px 0;
      text-align: center;
    }
    .item-badge {
      display: inline-block;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 1.2px;
      color: #ea580c;
      background: rgba(249, 115, 22, 0.12);
      padding: 4px 12px;
      border-radius: 100px;
      margin-bottom: 10px;
    }
    .item-name {
      font-size: 36px;
      font-weight: 700;
      letter-spacing: 8px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      color: #0f172a;
      margin: 0;
    }
    .cta-container {
      text-align: center;
      margin: 28px 0 32px 0;
    }
    .cta-button {
      display: inline-block;
      background: linear-gradient(135deg, #f97316 0%, #ea580c 100%);
      color: #ffffff !important;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      font-size: 17px;
      font-weight: 700;
      text-decoration: none;
      padding: 16px 36px;
      border-radius: 14px;
      box-shadow: 0 6px 20px rgba(249, 115, 22, 0.4);
      letter-spacing: -0.2px;
    }
    .helper-box {
      background-color: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 18px 20px;
      margin-top: 24px;
      font-size: 14px;
      color: #64748b;
      line-height: 1.5;
    }
    .helper-title {
      font-size: 13px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.8px;
      color: #475569;
      margin: 0 0 6px 0;
    }
    .footer {
      background-color: #f1f5f9;
      padding: 24px 32px;
      font-size: 12px;
      color: #64748b;
      text-align: center;
      border-top: 1px solid #e2e8f0;
    }
    .footer a {
      color: #475569;
      text-decoration: underline;
    }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="container">
      
      <!-- Header -->
      <div class="header">
        <img src="${siteUrl}/icon.png" width="64" height="64" alt="Nom Nom Logo" style="border-radius: 14px; margin-bottom: 12px; box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);" />
        <h1 class="brand-title">Nom Nom</h1>
        <p class="brand-subtitle">Share good food with the people you care about</p>
      </div>

      <!-- Content -->
      <div class="content">
        <h2 class="headline">Your Nom Nom code</h2>
        <p class="lead-text">Enter this code in the app to sign in:</p>

        <!-- Highlight Card -->
        <div class="item-card">
          <div class="item-name">${code}</div>
        </div>

        <!-- Instructions & Fallback -->
        <div class="helper-box">
          <div class="helper-title">Note</div>
          It can only be used once. If you didn't ask to sign in, you can safely ignore this email.
        </div>
      </div>

      <!-- Footer -->
      <div class="footer">
Sent via Nom Nom.<br>If you weren't expecting this email, you can safely ignore it.
      </div>

    </div>
  </div>
</body>
</html>
`,
  };
}
