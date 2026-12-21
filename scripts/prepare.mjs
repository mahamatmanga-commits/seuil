// Prépare les fichiers servis tels quels : moteur SQLite WebAssembly et migrations embarquées.
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import './bundle-migrations.mjs';

const require = createRequire(import.meta.url);
const dist = dirname(require.resolve('@sqlite.org/sqlite-wasm/sqlite3.wasm'));
mkdirSync(new URL('../public/', import.meta.url), { recursive: true });
copyFileSync(join(dist, 'sqlite3.wasm'), new URL('../public/sqlite3.wasm', import.meta.url));
console.log('sqlite3.wasm copié dans public/.');
