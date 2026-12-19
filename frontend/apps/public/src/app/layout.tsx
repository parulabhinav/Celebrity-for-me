import type { Metadata } from 'next';
import { Outfit, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { MATERIAL_SYMBOLS_STYLESHEET_URL } from '@cfm/config';
import { AppProviders } from '@cfm/ui/AppProviders';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';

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
  title: 'CelebrityForMe | Exclusive VIP Celebrity Booking',
  description:
    'India’s sovereign gateway for direct VIP celebrity engagements, 10-minute private consultations, and bespoke concierge mandates.',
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
          <Header />
          <main className="w-full pt-20 bg-transparent min-h-[calc(100vh-280px)]">
            {children}
          </main>
          <Footer />
        </AppProviders>
      </body>
    </html>
  );
}
