/**
 * Manifeste de l'application installable (écran d'accueil, plein écran, hors ligne).
 */
import type { MetadataRoute } from 'next';
import { loadGameConfig } from '@/lib/config';

export const dynamic = 'force-static';

const { lore, theme } = loadGameConfig();

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: lore.app.name,
    short_name: lore.app.name,
    description: `${lore.app.tagline} Suivi de musculation gamifié, données locales à cet appareil.`,
    lang: 'fr',
    dir: 'ltr',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: theme.colors.bg,
    theme_color: theme.colors.bg,
    categories: ['health', 'fitness', 'sports'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
