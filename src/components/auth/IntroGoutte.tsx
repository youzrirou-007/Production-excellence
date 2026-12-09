import React from 'react';
import './IntroGoutte.css';
import logoHq from '../../assets/login/logo-hq.png';     // couleurs d'origine : sur l'eau claire
import logoDark from '../../assets/login/logo-dark.png'; // version fond sombre : celle du formulaire

// Intro HYDROSMI (≈ 4,5 s) :
// 1. une vraie goutte tombe sur l'eau : couronne d'éclaboussures, jet de rebond, ondes et caustiques calculées en direct ;
// 2. le logo s'assemble : piliers, briques de l'arche jusqu'à la clé de voûte (éclat doré), puis la goutte de rebond
//    devient la goutte du logo ; l'arc vert, HYDRO, MINES, le slogan ;
// 3. le logo se tient sur l'eau avec son reflet, la caméra s'approche doucement ;
// 4. l'eau s'ouvre en cercle sur la galerie et le logo vole à sa place dans le formulaire.

const LW = 720, LH = 544;                 // repère du fichier logo
const AX = 360, AY = 161;                 // centre de l'arche
const LAND = { x: 360, y: 226 };          // centre du bulbe de la goutte du logo : point d'impact
const T0 = 0.72;                          // impact
const T_DROP = 1.5;                       // la goutte du rebond retombe : naissance de la goutte du logo
const T_KEY = 1.6;                        // la clé de voûte se pose
const T_OPEN = 3.45;                      // l'eau s'ouvre sur la galerie
const T_END = 4.45;

const pct = (pts: [number, number][]) => `polygon(${pts.map(([x, y]) => `${(x / LW * 100).toFixed(2)}% ${(y / LH * 100).toFixed(2)}%`).join(',')})`;
const rect = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

type Piece = { clip: string; anim: string; d: number; dur?: number; ease?: string; tx?: string; ty?: string; rot?: string; clip0?: string; origin?: string };

function buildPieces(): Piece[] {
  const out: Piece[] = [];
  // les deux piliers montent
  out.push({ clip: pct(rect(176, 148, 277, 340)), anim: 'hi-rise', d: T0 + .06, dur: .42, origin: '50% 100%' });
  out.push({ clip: pct(rect(443, 148, 544, 340)), anim: 'hi-rise', d: T0 + .06, dur: .42, origin: '50% 100%' });
  // l'intérieur blanc de l'arche (le blanc autour de la goutte) apparaît avec les piliers
  out.push({ clip: pct([[268, 340], [268, 161], [280, 116], [312, 82], [360, 69], [408, 82], [440, 116], [452, 161], [452, 340]]), anim: 'hi-up', d: T0 + .2, dur: .5, ease: 'ease-out' });
  // l'arche : 9 briques en secteurs, de la base vers la clé de voûte
  const N = 9, rIn = 76, rOut = 182;
  const order = [0, 8, 1, 7, 2, 6, 3, 5, 4];
  for (let k = 0; k < N; k++) {
    const a0 = Math.PI - (k / N) * Math.PI, a1 = Math.PI - ((k + 1) / N) * Math.PI;
    const pts: [number, number][] = [];
    for (let j = 0; j <= 4; j++) { const a = a0 + (a1 - a0) * j / 4; pts.push([AX + rOut * Math.cos(a), Math.min(158, AY - rOut * Math.sin(a))]); }
    for (let j = 4; j >= 0; j--) { const a = a0 + (a1 - a0) * j / 4; pts.push([AX + rIn * Math.cos(a), Math.min(158, AY - rIn * Math.sin(a))]); }
    const mid = (a0 + a1) / 2, dist = 70;
    out.push({
      clip: pct(pts), anim: 'hi-brick', d: T0 + .14 + order.indexOf(k) * .045, dur: .42,
      tx: `${(Math.cos(mid) * dist).toFixed(0)}%`, ty: `${(-Math.sin(mid) * dist * 1.3).toFixed(0)}%`, rot: `${k < 4 ? -28 : k > 4 ? 28 : 0}deg`,
    });
  }
  // la goutte du logo : naît quand la goutte du rebond retombe
  out.push({ clip: pct([[360, 86], [338, 128], [317, 164], [299, 199], [296, 230], [305, 257], [325, 277], [360, 290], [395, 277], [415, 257], [424, 230], [421, 199], [403, 164], [382, 128]]), anim: 'hi-pop', d: T_DROP - .04, dur: .55, ease: 'cubic-bezier(.3,1.5,.5,1)' });
  // l'arc vert : se dessine depuis le centre
  const top: [number, number][] = [], bot: [number, number][] = [];
  for (let x = 104; x <= 616; x += 32) { const u = (x - 360) / 256; top.push([x, 384 - 72 * (1 - u * u)]); bot.push([x, 392]); }
  const arc = [...top, ...bot.reverse()];
  out.push({ clip: pct(arc), clip0: pct(arc.map(([, y]) => [360, y] as [number, number])), anim: 'hi-wipe', d: T0 + .58, dur: .45, ease: 'cubic-bezier(.65,0,.35,1)' });
  // HYDRO de gauche, MINES de droite, puis le slogan
  out.push({ clip: pct(rect(0, 398, 377, 496)), anim: 'hi-left', d: T0 + .72, dur: .48, ease: 'cubic-bezier(.16,1,.3,1)' });
  out.push({ clip: pct(rect(377, 398, 720, 496)), anim: 'hi-right', d: T0 + .72, dur: .48, ease: 'cubic-bezier(.16,1,.3,1)' });
  out.push({ clip: pct(rect(20, 498, 700, 544)), anim: 'hi-up', d: T0 + 1.02, dur: .4, ease: 'cubic-bezier(.16,1,.3,1)' });
  return out;
}

const SPLASH = [
  { x: -46, y: 34, s: 6 }, { x: -28, y: 52, s: 5 }, { x: -12, y: 64, s: 4 }, { x: 10, y: 60, s: 5 },
  { x: 26, y: 50, s: 6 }, { x: 44, y: 36, s: 5 }, { x: -60, y: 18, s: 4 }, { x: 58, y: 20, s: 4 },
];

export const IntroGoutte: React.FC<{
  onReveal: () => void;     // l'ouverture commence : la page de connexion peut démarrer
  onDone: () => void;       // l'intro est terminée : on la retire
  targetSelector?: string;  // le logo du formulaire, où le logo de l'intro va se poser
}> = ({ onReveal, onDone, targetSelector = '.hs-login .hs-logo' }) => {
  const rootRef = React.useRef<HTMLDivElement>(null);
  const waterRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const logoRef = React.useRef<HTMLDivElement>(null);
  const pieces = React.useMemo(buildPieces, []);
  const cb = React.useRef({ onReveal, onDone }); cb.current = { onReveal, onDone };
  const finished = React.useRef(false);

  const finish = React.useCallback(() => {
    if (finished.current) return; finished.current = true;
    cb.current.onReveal(); cb.current.onDone();
  }, []);

  React.useEffect(() => {
    const root = rootRef.current, water = waterRef.current, canvas = canvasRef.current, logo = logoRef.current;
    if (!root || !water || !canvas || !logo) return;
    const timers: number[] = [];
    const at = (s: number, fn: () => void) => timers.push(window.setTimeout(fn, s * 1000));
    let raf = 0, alive = true;
    const start = performance.now();

    // position du logo et du point d'impact à l'écran
    const lr = logo.getBoundingClientRect();
    const lx = lr.left + LAND.x / LW * lr.width, ly = lr.top + LAND.y / LH * lr.height;
    const kx = lr.left + AX / LW * lr.width, ky = lr.top + 14 / LH * lr.height;   // clé de voûte
    root.style.setProperty('--lx', `${lx}px`); root.style.setProperty('--ly', `${ly}px`);
    root.style.setProperty('--cx', `${lx}px`); root.style.setProperty('--cy', `${ly}px`);
    root.style.setProperty('--kx', `${kx}px`); root.style.setProperty('--ky', `${ky}px`);
    root.style.setProperty('--refl', `${lr.height * .5}px`);

    // ---- Surface d'eau : équation des ondes (8 voisins), ombrage, caustiques et reflet du logo ----
    const SC = 2;
    const BR = 255, BG = 255, BB = 255;     // la surface : blanc pur
    const cw = Math.ceil(window.innerWidth / SC), ch = Math.ceil(window.innerHeight / SC);
    canvas.width = cw; canvas.height = ch;
    const ctx = canvas.getContext('2d');
    let a = new Float32Array(cw * ch), b = new Float32Array(cw * ch);
    const img = ctx ? ctx.createImageData(cw, ch) : null;
    if (img) { for (let k = 0; k < img.data.length; k += 4) { img.data[k] = BR; img.data[k + 1] = BG; img.data[k + 2] = BB; img.data[k + 3] = 255; } ctx!.putImageData(img, 0, 0); }
    const drop = (x: number, y: number, rad: number, amp: number) => {
      const gx = Math.round(x / SC), gy = Math.round(y / SC), r = Math.max(1, Math.ceil(rad / SC));
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
        const d2 = (i * i + j * j) / (r * r); if (d2 > 1) continue;
        const X = gx + i, Y = gy + j; if (X < 1 || Y < 1 || X >= cw - 1 || Y >= ch - 1) continue;
        a[Y * cw + X] -= amp * Math.exp(-d2 * 3);   // impact en cloche, sans bord dur
      }
    };

    // Reflet : le logo retourné sous lui-même, déformé par les ondes
    const RX0 = Math.floor(lr.left / SC), RW = Math.ceil(lr.width / SC);
    const RY0 = Math.ceil((lr.bottom + 2) / SC), RH = Math.ceil(lr.height * .5 / SC);
    let refl: Uint8ClampedArray | null = null; let rlw = 0, rlh = 0;
    const li = new Image(); li.src = logoHq;
    li.onload = () => {
      rlw = RW; rlh = Math.ceil(lr.height / SC);
      const oc = document.createElement('canvas'); oc.width = rlw; oc.height = rlh;
      const ox = oc.getContext('2d'); if (!ox) return;
      ox.drawImage(li, 0, 0, rlw, rlh); refl = ox.getImageData(0, 0, rlw, rlh).data;
    };
    let reflA = 0, gold = 0;

    const step = () => {
      if (!alive) return;
      const t = (performance.now() - start) / 1000;
      reflA = Math.max(0, Math.min(1, (t - 2.0) / .5)) * (t > T_OPEN ? Math.max(0, 1 - (t - T_OPEN) / .18) : 1);
      const damp = t > T_OPEN ? .86 : .992;   // l'eau se calme dès que le logo s'envole
      gold *= .96;
      for (let y = 1; y < ch - 1; y++) {
        const o = y * cw;
        for (let x = 1; x < cw - 1; x++) {
          const i = o + x;
          b[i] = (((a[i - 1] + a[i + 1] + a[i - cw] + a[i + cw]) + (a[i - cw - 1] + a[i - cw + 1] + a[i + cw - 1] + a[i + cw + 1]) * .5) / 3 - b[i]) * damp;
        }
      }
      const sw = a; a = b; b = sw;
      if (img && ctx) {
        const D = img.data;
        const gr = 255, gg = 255 - 30 * gold, gb = 255 - 95 * gold;   // les reflets virent à l'or après la clé de voûte
        for (let y = 1; y < ch - 1; y++) {
          const o = y * cw;
          for (let x = 1; x < cw - 1; x++) {
            const i = o + x;
            const nx = a[i - 1] - a[i + 1], ny = a[i - cw] - a[i + cw];
            const l = nx * .55 + ny * .85;                               // lumière venant du haut à gauche
            const sh = Math.max(-1, Math.min(1, l * .018));
            const lap = a[i - 1] + a[i + 1] + a[i - cw] + a[i + cw] - 4 * a[i];
            const cau = Math.max(0, Math.min(1, -lap * .012));          // caustiques : la courbure concentre la lumière
            // sur du blanc pur, l'eau se lit par ses ombres : flanc à l'ombre plus marqué, flanc éclairé plus léger
            const v = sh < 0 ? -sh : sh * .38;
            let r = BR - v * 118, g = BG - v * 92, bl = BB - v * 62;
            // caustiques et anneau doré : une teinte chaude très légère sur les crêtes
            const warm = Math.max(cau * .35, 0) * gold;
            r -= warm * 10; g -= warm * 34; bl -= warm * 95;
            void gr; void gg; void gb;
            if (refl && reflA > 0 && x >= RX0 && x < RX0 + RW && y >= RY0 && y < RY0 + RH) {
              const ry = y - RY0, sx = Math.round(x - RX0 + nx * .04), sy = Math.round(rlh - 1 - ry + ny * .04);
              if (sx >= 0 && sx < rlw && sy >= 0 && sy < rlh) {
                const p = (sy * rlw + sx) * 4, f = refl[p + 3] / 255 * Math.pow(1 - ry / RH, 2) * .22 * reflA;
                r += (refl[p] - r) * f; g += (refl[p + 1] - g) * f; bl += (refl[p + 2] - bl) * f;
              }
            }
            const k = i * 4; D[k] = r; D[k + 1] = g; D[k + 2] = bl;
          }
        }
        ctx.putImageData(img, 0, 0);
      }
      raf = requestAnimationFrame(step);
    };

    // ---- Chronologie ----
    root.classList.add('play');
    at(T0, () => { drop(lx, ly, 10, 700); raf = requestAnimationFrame(step); });
    // les éclaboussures retombent et font leurs propres petites ondes
    at(T0 + .3, () => { SPLASH.slice(0, 6).forEach(p => drop(lx + p.x * 1.1, ly + p.y * .45, 5, 84)); });
    at(T_DROP, () => drop(lx, ly, 6, 260));                    // la goutte du rebond retombe
    at(T_KEY, () => { gold = 1; drop(lx, ly, 14, 220); });     // clé de voûte : un anneau doré traverse l'eau
    at(T_OPEN, () => {
      // l'eau s'ouvre sur la galerie, le logo s'envole vers le formulaire
      root.classList.add('is-open');
      cb.current.onReveal();
      const diag = Math.hypot(Math.max(lx, window.innerWidth - lx), Math.max(ly, window.innerHeight - ly)) + 40;
      const t0 = performance.now(), D = 950;
      const open = (now: number) => {
        if (!alive) return;
        const p = Math.min(1, (now - t0) / D), e = p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        const r = -30 + e * (diag + 30);   // part fermé, sans trou
        water.style.setProperty('--r', `${r}px`); root.style.setProperty('--r', `${r}px`);
        if (p < 1) requestAnimationFrame(open);
      };
      requestAnimationFrame(open);
      // la légère avancée de caméra revient en douceur à 1 pendant le vol (pas de saut)
      const inner = logo.querySelector('.hi-inner') as HTMLElement | null;
      if (inner) {
        const cur = getComputedStyle(inner).transform;
        inner.style.animation = 'none'; inner.style.transform = cur === 'none' ? '' : cur;
        inner.animate?.([{ transform: cur === 'none' ? 'scale(1)' : cur }, { transform: 'scale(1)' }], { duration: 950, easing: 'cubic-bezier(.65,0,.35,1)', fill: 'forwards' });
      }
      const target = document.querySelector(targetSelector) as HTMLElement | null;
      if (target) {
        const tr = target.getBoundingClientRect(), cr = logo.getBoundingClientRect();
        const s = tr.width / cr.width;
        const dx = (tr.left + tr.width / 2) - (cr.left + cr.width / 2), dy = (tr.top + tr.height / 2) - (cr.top + cr.height / 2);
        logo.classList.add('is-flying');
        logo.style.transform = `translate(-50%,-50%) translate(${dx}px,${dy}px) scale(${s})`;
      }
    });
    at(T_END, () => { alive = false; finish(); });

    return () => { alive = false; cancelAnimationFrame(raf); timers.forEach(clearTimeout); };
  }, [finish, targetSelector]);

  return (
    <div ref={rootRef} className="hs-intro" aria-hidden="true">
      <div ref={waterRef} className="hi-water"><canvas ref={canvasRef} /></div>
      <div className="hi-ring" />
      <svg className="hi-drop" viewBox="0 0 30 71">
        <defs>
          <linearGradient id="hiTrail" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#B9CAD5" stopOpacity="0" />
            <stop offset=".7" stopColor="#A6BAC7" stopOpacity=".12" />
            <stop offset="1" stopColor="#93AABA" stopOpacity=".3" />
          </linearGradient>
          {/* corps de l'eau : presque transparent au centre, bord sombre où la lumière se réfracte */}
          <radialGradient id="hiWater" cx="50%" cy="48%" r="52%">
            <stop offset="0" stopColor="#FFFFFF" stopOpacity=".06" />
            <stop offset=".62" stopColor="#DCE8F0" stopOpacity=".28" />
            <stop offset=".86" stopColor="#7F99AB" stopOpacity=".62" />
            <stop offset="1" stopColor="#3E5A6E" stopOpacity=".85" />
          </radialGradient>
          {/* le monde inversé vu à travers la goutte : la moitié basse plus sombre */}
          <linearGradient id="hiLens" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
            <stop offset=".55" stopColor="#5D7689" stopOpacity="0" />
            <stop offset=".8" stopColor="#5D7689" stopOpacity=".38" />
            <stop offset="1" stopColor="#5D7689" stopOpacity=".1" />
          </linearGradient>
          <radialGradient id="hiCaus" cx="50%" cy="50%" r="50%">
            <stop offset="0" stopColor="#FFFFFF" stopOpacity="1" />
            <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
          </radialGradient>
          <filter id="hiMotion" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="0 .9" /></filter>
        </defs>
        {/* sillage : un filet effilé qui s'efface vers le haut et touche la goutte */}
        <path d="M14.75 6 L15.25 6 L22 50 Q15 44.6 8 50 Z" fill="url(#hiTrail)" filter="url(#hiMotion)" />
        <g transform="translate(15 56)" filter="url(#hiMotion)">
          <ellipse rx="10.5" ry="12" fill="url(#hiWater)" />
          <ellipse rx="10.5" ry="12" fill="url(#hiLens)" />
          <ellipse rx="10.3" ry="11.8" fill="none" stroke="#2E475A" strokeOpacity=".45" strokeWidth=".7" />
          <ellipse cx="-3.6" cy="-5" rx="2.6" ry="1.7" fill="#FFFFFF" transform="rotate(-28 -3.6 -5)" />
          <ellipse cx="-3.6" cy="-5" rx="3.6" ry="2.6" fill="none" stroke="#2E475A" strokeOpacity=".18" strokeWidth=".6" transform="rotate(-28 -3.6 -5)" />
          <ellipse cx="3.2" cy="6.8" rx="3.4" ry="2" fill="url(#hiCaus)" opacity=".9" />
          <circle cx="5.6" cy="-2.4" r=".8" fill="#FFFFFF" opacity=".9" />
        </g>
      </svg>
      <div className="hi-splash">
        {SPLASH.map((p, i) => <i key={i} style={{ ['--x' as any]: `${p.x}px`, ['--y' as any]: `${p.y}px`, ['--s' as any]: `${p.s}px` }} />)}
      </div>
      <div className="hi-jet" /><div className="hi-jetdrop" />
      <div ref={logoRef} className="hi-logo" style={{ ['--logo' as any]: `url(${logoHq})` }}>
        <div className="hi-inner">
          {pieces.map((p, i) => (
            <div key={i} className="hi-pc" style={{
              clipPath: p.clip, transformOrigin: p.origin,
              ['--anim' as any]: p.anim, ['--d' as any]: `${p.d}s`, ['--dur' as any]: `${p.dur ?? .42}s`, ['--ease' as any]: p.ease,
              ['--tx' as any]: p.tx, ['--ty' as any]: p.ty, ['--rot' as any]: p.rot, ['--clip' as any]: p.clip, ['--clip0' as any]: p.clip0,
            }} />
          ))}
          <img className="hi-dark" src={logoDark} alt="" />
        </div>
      </div>
      <div className="hi-spark" />
      <div className="hi-sub">Production · SMI</div>
      <button type="button" className="hi-skip" onClick={() => { if (logoRef.current) logoRef.current.style.opacity = '0'; finish(); }}>Passer</button>
    </div>
  );
};
