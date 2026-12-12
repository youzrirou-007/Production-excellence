import React from 'react';
import { bannerSources, BannerName } from '../assets/banners';

/**
 * Photo de fond d'une bannière de page (à placer comme premier enfant du conteneur
 * de la bannière, qui doit être `relative overflow-hidden` et porter la classe `photo-banner`).
 * La photo couvre toute la bannière ; un voile sombre garde les textes lisibles.
 */
export function PhotoBannerBg({ name, pos = '50% 50%', priority = true }: { name: BannerName; pos?: string; priority?: boolean }) {
  const s = bannerSources(name);
  return (
    <>
      <picture>
        <source type="image/avif" srcSet={s.avif} sizes="(min-width: 1280px) 1280px, 100vw" />
        <img
          src={s.fallback}
          srcSet={s.webp}
          sizes="(min-width: 1280px) 1280px, 100vw"
          alt=""
          aria-hidden="true"
          decoding="async"
          {...(priority ? { fetchPriority: 'high' as const } : { loading: 'lazy' as const })}
          className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
          style={{ objectPosition: pos }}
        />
      </picture>
      <div className="photo-banner-shade absolute inset-0 pointer-events-none" aria-hidden="true" />
    </>
  );
}

export default PhotoBannerBg;
