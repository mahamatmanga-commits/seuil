import type { Metadata, Viewport } from 'next';
import type { CSSProperties, ReactNode } from 'react';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import { DbProvider } from '@/components/db-provider';
import { loadGameConfig } from '@/lib/config';
import { TIERS } from '@/lib/engine';
import './globals.css';

const { theme, lore } = loadGameConfig();

/** Couleurs de config/theme.json, posées en variables CSS. */
const themeVars = {
  '--bg': theme.colors.bg,
  '--bg-glow': theme.colors.bgGlow,
  '--panel': theme.colors.panel,
  '--surface': theme.colors.surface,
  '--line': theme.colors.line,
  '--text': theme.colors.text,
  '--muted': theme.colors.muted,
  '--accent': theme.colors.accent,
  '--accent-deep': theme.colors.accentDeep,
  '--ink': theme.colors.ink,
  '--danger': theme.colors.danger,
  '--seal': theme.colors.seal,
  '--series': theme.colors.series,
  ...Object.fromEntries(TIERS.map((t) => [`--tier-${t}`, theme.tiers[t]])),
} as CSSProperties;

export const metadata: Metadata = {
  title: lore.app.name,
  description: `${lore.app.tagline} Suivi de musculation gamifié, données locales à cet appareil.`,
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: theme.colors.bg,
};

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="fr" style={themeVars}>
      <body className="min-h-dvh antialiased">
        <DbProvider>{children}</DbProvider>
      </body>
    </html>
  );
}
