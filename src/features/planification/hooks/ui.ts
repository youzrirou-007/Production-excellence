import { useEffect } from 'react';
import { serverNow } from '../../../lib/serverClock';

export interface UseBannerStylesEffectDeps {

}

/** Appel de hook déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 294 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const useBannerStylesEffect = (deps: UseBannerStylesEffectDeps) => {
  const {  } = deps;
  return useEffect(() => {
    const styleEl = document.createElement('style');
    styleEl.innerHTML = `
      @keyframes shimmer {
        0% { background-position: -200% center; }
        100% { background-position: 200% center; }
      }
      @keyframes subtleGlow {
        0%, 100% { opacity: 0.4; }
        50% { opacity: 0.9; }
      }
      .gold-title {
        font-size: 26px;
        font-weight: 900;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        background: linear-gradient(
          90deg,
          #475569 0%,
          #b8860b 20%,
          #ffd700 35%,
          #e5c158 50%,
          #ffd700 65%,
          #b8860b 80%,
          #475569 100%
        );
        background-size: 200% auto;
        -webkit-background-clip: text;
        -webkit-text-fill-color: transparent;
        background-clip: text;
        animation: shimmer 4s linear infinite;
      }
      .subtle-glow-line {
        height: 1px;
        background: linear-gradient(90deg, transparent, #b8860b, #ffd700, #b8860b, transparent);
        animation: subtleGlow 3s ease-in-out infinite;
      }
    `;
    document.head.appendChild(styleEl);
    return () => {
      if (document.head.contains(styleEl)) {
        document.head.removeChild(styleEl);
      }
    };
  }, []);
};

export interface UseClockTickEffectDeps {
  clockNeededRef: any;
  setCurrentTime: any;
}

/** Appel de hook déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 272 à l'extraction) : texte identique mot pour mot ; appelé à la même place dans la page (ordre des hooks inchangé) ; les variables lues sont passées dans `deps`, sous le même nom. */
export const useClockTickEffect = (deps: UseClockTickEffectDeps) => {
  const { clockNeededRef, setCurrentTime } = deps;
  return useEffect(() => {
    const timer = setInterval(() => {
      if (clockNeededRef.current) setCurrentTime(serverNow());
    }, 10000); // toutes les 10 s : compte à rebours exact à la minute
    return () => clearInterval(timer);
  }, []);
};
