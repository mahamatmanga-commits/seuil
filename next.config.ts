import type { NextConfig } from 'next';

const config: NextConfig = {
  // Application entièrement client, servie en fichiers statiques : elle doit tourner hors ligne.
  output: 'export',
  trailingSlash: true,
  reactStrictMode: true,
  images: { unoptimized: true },
};

export default config;
