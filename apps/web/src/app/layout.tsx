import type { Metadata, Viewport } from 'next';
import { Noto_Sans_Sinhala, Nunito } from 'next/font/google';
import './global.css';

// Variable font: every weight the stylesheet uses (500 to 700) is available.
// next/font self-hosts it at build time; browsers never contact Google.
const nunito = Nunito({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-nunito',
});

// Sinhala letters, for bills printed in Sinhala. Nunito has none. Fetched only
// when a page shows Sinhala text, so other pages load nothing more.
const sinhala = Noto_Sans_Sinhala({
  subsets: ['sinhala'],
  display: 'swap',
  preload: false,
  variable: '--font-sinhala',
});

export const metadata: Metadata = {
  title: {
    default: 'Kyndex POS',
    template: '%s · Kyndex POS',
  },
  description: 'Point of sale for retail and wholesale businesses.',
};

export const viewport: Viewport = {
  themeColor: '#092c4c',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${nunito.variable} ${sinhala.variable}`}>
      <body>{children}</body>
    </html>
  );
}
