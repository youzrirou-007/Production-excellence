// Bannières photo des pages (validées par Yaya) — AVIF + WebP en 3 largeurs.
// Les fichiers sont nommés <nom>-<largeur>.<format> ; Vite les copie avec un hash (cache long possible).
const files = import.meta.glob('./*.{avif,webp}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

export type BannerName =
  | 'planification' | 'registre' | 'rotation' | 'boulonnage' | 'explications'
  | 'chantiers' | 'volees' | 'formations' | 'mineur' | 'technique' | 'entete';

const WIDTHS: Record<string, number[]> = { entete: [1440, 2576] };

export function bannerSources(name: BannerName) {
  const widths = WIDTHS[name] ?? [960, 1600, 2560];
  const set = (ext: string) => widths.map(w => `${files[`./${name}-${w}.${ext}`]} ${w}w`).join(', ');
  return {
    avif: set('avif'),
    webp: set('webp'),
    fallback: files[`./${name}-${widths[Math.min(1, widths.length - 1)]}.webp`],
  };
}
