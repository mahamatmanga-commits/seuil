import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { DbProvider } from '@/components/db-provider';
import './globals.css';

export const metadata: Metadata = {
  title: 'SEUIL',
  description: 'Suivi de musculation gamifié. Données locales à cet appareil.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#060a18',
};

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="fr">
      <body className="min-h-dvh antialiased">
        <DbProvider>{children}</DbProvider>
      </body>
    </html>
  );
}
