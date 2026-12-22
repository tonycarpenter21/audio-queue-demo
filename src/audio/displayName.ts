import { extractFileName } from 'audioq';

/**
 * A readable name for a bundled audio file. The build adds a content hash
 * (laser.Bx3_k9Qa.mp3, see vite.config.mjs); this removes it.
 */
export function displayName(src: string): string {
  return extractFileName(src).replace(/\.[\w-]{8}(?=\.\w+$)/, '');
}
