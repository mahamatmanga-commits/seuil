import { describe, expect, it } from 'vitest';
import { precacheList, versionOf } from '../scripts/build-sw.mjs';

describe('service worker : liste hors ligne', () => {
  it('pages par leur adresse, fichiers tels quels, sans polices inutiles ni le worker lui-même', () => {
    expect(
      precacheList([
        'index.html',
        'donjons/index.html',
        'donjons/index.txt',
        '404.html',
        'sw.js',
        'sqlite3.wasm',
        '_next/static/media/barlow-latin-400-normal.abc.woff2',
        '_next/static/media/barlow-latin-400-normal.abc.woff',
        '_next/static/media/barlow-vietnamese-400-normal.abc.woff2',
        'icons/icon-192.png',
        'manifest.webmanifest',
      ]),
    ).toEqual([
      '/',
      '/404.html',
      '/_next/static/media/barlow-latin-400-normal.abc.woff2',
      '/donjons/',
      '/donjons/index.txt',
      '/icons/icon-192.png',
      '/manifest.webmanifest',
      '/sqlite3.wasm',
    ]);
  });

  it('la version dépend du contenu, pas de l’ordre', () => {
    const a = versionOf([
      ['a.js', '1'],
      ['b.js', '2'],
    ]);
    expect(
      versionOf([
        ['b.js', '2'],
        ['a.js', '1'],
      ]),
    ).toBe(a);
    expect(
      versionOf([
        ['a.js', '1'],
        ['b.js', '3'],
      ]),
    ).not.toBe(a);
    expect(a).toMatch(/^[0-9a-f]{12}$/);
  });
});
