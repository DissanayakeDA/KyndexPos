import type { Metadata, Viewport } from 'next';
import './global.css';

export const metadata: Metadata = {
  title: {
    default: 'Kyndex POS',
    template: '%s · Kyndex POS',
  },
  description: 'Point of sale for retail and wholesale businesses.',
};

export const viewport: Viewport = {
  themeColor: '#0f172a',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
