/**
 * Hachage FNV-1a 32 bits : départage déterministe, sans état ni Math.random.
 * Mêmes entrées, mêmes quêtes, sur tous les appareils.
 */
export function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
