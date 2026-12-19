import type { Metadata } from 'next';
import { Outfit, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { MATERIAL_SYMBOLS_STYLESHEET_URL } from '@cfm/config';
import { AppProviders } from '@cfm/ui/AppProviders';

const outfit = Outfit({
  subsets: ['latin'],
  variable: '--font-outfit',
  display: 'swap',
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-jakarta',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'CelebrityForMe Admin | Governance Console',
  description:
    'Isolated governance console for CelebrityForMe administrators: KYC verification, dispute resolution, escrow ledger, config, audit logs, and accounts.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`scroll-smooth ${outfit.variable} ${plusJakartaSans.variable}`}
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href={MATERIAL_SYMBOLS_STYLESHEET_URL} rel="stylesheet" />
      </head>
      <body className="bg-background font-body-md text-on-surface antialiased selection:bg-secondary-fixed selection:text-on-secondary-fixed min-h-screen relative overflow-x-hidden">
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none -z-10 golden-hour-backdrop"
        />
        <AppProviders>
          <main className="w-full pt-20 bg-transparent min-h-screen">{children}</main>
        </AppProviders>
      </body>
    </html>
  );
}
