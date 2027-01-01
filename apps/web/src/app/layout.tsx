import type { Metadata, Viewport } from 'next';
import { Geist } from 'next/font/google';
import localFont from 'next/font/local';
import './globals.css';
import './site.css';
import { cn } from "@/lib/utils";
import { Toaster } from 'sonner';
import { DevSwitcher } from '@/components/dev/DevSwitcher';
import { devSignInEnabled } from '@/server/dev/enabled';

// The exact Newsreader cuts the iOS app bundles (apps/ios/NomNom/Core/Fonts):
// the 16pt text cut for serif-xs/sm, the 72pt display cut for serif-md and up.
const newsreaderText = localFont({
  src: [
    { path: './fonts/Newsreader-Regular.ttf', weight: '400', style: 'normal' },
    { path: './fonts/Newsreader-Italic.ttf', weight: '400', style: 'italic' },
  ],
  variable: '--font-newsreader',
});
const newsreaderDisplay = localFont({
  src: './fonts/Newsreader-DisplayRegular.ttf',
  weight: '400',
  variable: '--font-newsreader-display',
});

const geist = Geist({subsets:['latin'],variable:'--font-sans'});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL || 'https://www.nomnom.casa'
  ),
  title: 'Nom Nom, a dinner diary for groups',
  description:
    'Log a dinner in a few taps, let everyone give it a score, and see what to cook next. An iPhone app for families, friends and housemates.',
  icons: {
    icon: '/icon.png',
    apple: '/icon.png',
  },
  openGraph: {
    title: 'Nom Nom, a dinner diary for groups',
    description:
      'Log a dinner in a few taps, let everyone give it a score, and see what to cook next.',
    url: 'https://www.nomnom.casa',
    siteName: 'Nom Nom',
    images: [
      {
        url: '/icon.png',
        width: 512,
        height: 512,
        alt: 'Nom Nom Icon',
      },
    ],
    locale: 'en_US',
    type: 'website',
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F5F7F9' },
    { media: '(prefers-color-scheme: dark)', color: '#06080C' },
  ],
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={cn(geist.variable, newsreaderText.variable, newsreaderDisplay.variable)}>
      <body>
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        {children}
        <Toaster />
        {devSignInEnabled() && <DevSwitcher />}
      </body>
    </html>
  );
}
