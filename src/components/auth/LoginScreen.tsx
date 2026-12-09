import React from 'react';
import './LoginScreen.css';
import mineVideo from '../../assets/login/login-mine.mp4';
import minePoster from '../../assets/login/login-poster.jpg';
import logoDark from '../../assets/login/logo-dark.png';   // version fond sombre (slogan blanc, MINES plus lumineux)

// Page de connexion HYDROSMI : la galerie en vidéo plein écran (le chargeur et le vrai logo Hydromines),
// le formulaire en verre transparent dont la teinte suit la vidéo, la connexion Google.

const GOOGLE_ICON = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" fill="#FBBC05" />
    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" fill="#EA4335" />
  </svg>
);

function errorMessage(err: any): string {
  const code: string = err?.code || '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request' || code === 'auth/user-cancelled')
    return 'Fenêtre Google fermée. Cliquez à nouveau pour vous connecter.';
  if (code === 'auth/popup-blocked')
    return 'Votre navigateur a bloqué la fenêtre Google. Autorisez les fenêtres pour ce site, puis réessayez.';
  if (code === 'auth/network-request-failed')
    return 'Pas de connexion internet. Vérifiez le réseau, puis réessayez.';
  return 'Connexion impossible pour le moment. Réessayez dans un instant.';
}

const fmtClock = () =>
  new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' }).format(new Date());

// holdLogo : pendant que le logo de l'intro vole vers la plaque, celui du formulaire reste caché (pas de double logo)
export const LoginScreen: React.FC<{ onSignIn: () => Promise<void>; ready: boolean; holdLogo?: boolean }> = ({ onSignIn, ready, holdLogo = false }) => {
  const rootRef = React.useRef<HTMLDivElement>(null);
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const cardRef = React.useRef<HTMLElement>(null);
  const dustRef = React.useRef<HTMLCanvasElement>(null);
  const btnRef = React.useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState('');
  const [clock, setClock] = React.useState(fmtClock);

  const reduce = React.useMemo(() =>
    typeof window !== 'undefined' && (
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      !!(navigator as any).connection?.saveData
    ), []);

  React.useEffect(() => { const t = setInterval(() => setClock(fmtClock()), 15000); return () => clearInterval(t); }, []);

  // La vidéo démarre quand l'intro est finie ; une seule lecture, puis elle reste sur sa dernière image.
  React.useEffect(() => {
    const v = videoRef.current;
    if (!ready || !v || reduce) return;
    v.muted = true;
    const p = v.play();
    if (p && typeof p.catch === 'function') p.catch(() => { /* lecture refusée : l'image d'attente reste affichée */ });
  }, [ready, reduce]);

  // Téléphone : caméra qui suit l'action, de l'arrière de l'engin (droite) vers le godet (gauche),
  // calée sur le temps de la vidéo pour arriver sur la place où les roches tombent au moment du basculement.
  React.useEffect(() => {
    const v = videoRef.current; if (!v || !ready || reduce) return;
    const mq = window.matchMedia('(max-width: 820px)');
    const PAN_FROM = 100, PAN_TO = 12, T_START = .6, T_END = 9.2;   // % horizontal de la vidéo, secondes
    let raf = 0;
    const ease = (x: number) => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    const tick = () => {
      if (mq.matches) {
        const k = ease(Math.max(0, Math.min(1, (v.currentTime - T_START) / (T_END - T_START))));
        v.style.objectPosition = `${(PAN_FROM + (PAN_TO - PAN_FROM) * k).toFixed(2)}% 50%`;
      } else if (v.style.objectPosition) v.style.objectPosition = '';
      if (!v.ended) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ready, reduce]);

  // La lumière dorée qui passe sur la roche dans la vidéo (vers 5 s) traverse ensuite le bouton
  React.useEffect(() => {
    const v = videoRef.current, btn = btnRef.current; if (!v || !btn || !ready || reduce) return;
    const GLOW_AT = 5.4; let done = false;
    const onTime = () => {
      if (done || v.currentTime < GLOW_AT) return;
      done = true; btn.classList.add('glint-now');
      window.setTimeout(() => btn.classList.remove('glint-now'), 1100);
    };
    v.addEventListener('timeupdate', onTime);
    return () => v.removeEventListener('timeupdate', onTime);
  }, [ready, reduce]);

  // Verre adaptatif : lit la couleur de la vidéo derrière le formulaire et règle la teinte et le voile.
  React.useEffect(() => {
    const v = videoRef.current, card = cardRef.current, root = rootRef.current;
    if (!v || !card || !root) return;
    const cv = document.createElement('canvas'); const CW = 96, CH = 54; cv.width = CW; cv.height = CH;
    const cx = cv.getContext('2d', { willReadFrequently: true }); if (!cx) return;
    let cur: number[] | null = null;
    const sample = () => {
      if (!v.videoWidth || v.readyState < 2) return;
      const vr = v.getBoundingClientRect(), cr = card.getBoundingClientRect();
      const s = Math.max(vr.width / v.videoWidth, vr.height / v.videoHeight);
      const dw = v.videoWidth * s, dh = v.videoHeight * s;
      const op = getComputedStyle(v).objectPosition.split(' ').map(parseFloat);
      const ox = (vr.width - dw) * ((op[0] || 0) / 100), oy = (vr.height - dh) * ((op[1] ?? 50) / 100);
      const sx = (cr.left - vr.left - ox) / s, sy = (cr.top - vr.top - oy) / s, sw = cr.width / s, sh = cr.height / s;
      try { cx.drawImage(v, Math.max(0, sx), Math.max(0, sy), Math.min(sw, v.videoWidth), Math.min(sh, v.videoHeight), 0, 0, CW, CH); } catch { return; }
      const d = cx.getImageData(0, 0, CW, CH).data; let r = 0, g = 0, b = 0; const n = d.length / 4;
      for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
      r /= n; g /= n; b /= n;
      const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      const t = [r * .35 + 14 * .65, g * .35 + 42 * .65, b * .35 + 56 * .65];
      const veil = Math.min(.55, Math.max(.16, .16 + (lum - .18) * .9));
      cur = cur ? [cur[0] + (t[0] - cur[0]) * .35, cur[1] + (t[1] - cur[1]) * .35, cur[2] + (t[2] - cur[2]) * .35, cur[3] + (veil - cur[3]) * .35] : [t[0], t[1], t[2], veil];
      root.style.setProperty('--tint', `${cur[0].toFixed(0)},${cur[1].toFixed(0)},${cur[2].toFixed(0)}`);
      root.style.setProperty('--veil', cur[3].toFixed(3));
      root.style.setProperty('--edge', `${Math.round(Math.min(255, r * 1.3 + 60))},${Math.round(Math.min(255, g * 1.2 + 50))},${Math.round(b * .8 + 40)}`);
    };
    const timer = window.setInterval(sample, 250);
    const onEnd = () => { sample(); window.clearInterval(timer); v.parentElement?.classList.add('is-ended'); };
    v.addEventListener('loadeddata', sample); v.addEventListener('ended', onEnd); window.addEventListener('resize', sample);
    return () => { window.clearInterval(timer); v.removeEventListener('loadeddata', sample); v.removeEventListener('ended', onEnd); window.removeEventListener('resize', sample); };
  }, []);

  // Poussière dorée : quelques grains qui flottent dans la lumière des phares, au-dessus de la vidéo
  React.useEffect(() => {
    const cv = dustRef.current; if (!cv || !ready || reduce) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    let w = 0, h = 0; const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = () => { w = cv.clientWidth; h = cv.clientHeight; cv.width = w * dpr; cv.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    size(); window.addEventListener('resize', size);
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const N = w < 700 ? 26 : 46;
    const P = Array.from({ length: N }, () => ({ x: rnd(.3, 1), y: rnd(.15, .9), r: rnd(.6, 2.2), vx: rnd(-.006, .012), vy: rnd(-.012, .004), ph: rnd(0, 6.28), sp: rnd(.4, 1.1) }));
    let raf = 0; const t0 = performance.now();
    const draw = (now: number) => {
      const t = (now - t0) / 1000, fade = Math.min(1, t / 2.5);
      ctx.clearRect(0, 0, w, h); ctx.globalCompositeOperation = 'lighter';
      for (const p of P) {
        p.x += p.vx / 60 + Math.sin(t * .6 + p.ph) * .00012; p.y += p.vy / 60 + Math.cos(t * .5 + p.ph) * .0001;
        if (p.x > 1.02) p.x = .28; if (p.x < .25) p.x = 1; if (p.y < .1) p.y = .92; if (p.y > .95) p.y = .12;
        const tw = .45 + .55 * Math.max(0, Math.sin(t * p.sp + p.ph));
        const a = .5 * tw * fade, x = p.x * w, y = p.y * h, R = p.r * 3.2;
        const g = ctx.createRadialGradient(x, y, 0, x, y, R);
        g.addColorStop(0, `rgba(255,232,170,${a})`); g.addColorStop(1, 'rgba(255,220,150,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', size); };
  }, [ready, reduce]);

  const signIn = async () => {
    if (busy) return;
    setBusy(true); setMsg('');
    try { await onSignIn(); }
    catch (err) { setMsg(errorMessage(err)); }
    finally { setBusy(false); }
  };

  return (
    <div ref={rootRef} className={`hs-login${ready ? ' is-ready' : ''}${holdLogo ? ' is-handoff' : ''}`}>
      <section className="hs-gal" aria-hidden="true">
        <canvas ref={dustRef} className="hs-dust" />
        <video ref={videoRef} muted playsInline preload={reduce ? 'none' : 'auto'} poster={minePoster} src={reduce ? undefined : mineVideo}
          disablePictureInPicture />
      </section>
      <section ref={cardRef} className="hs-card" aria-labelledby="hs-login-title">
        <span className="hs-plate"><img className="hs-logo" src={logoDark} alt="Hydromines · Mines, Eau, Environnement" width={136} height={103} /></span>
        <span className="hs-rule" aria-hidden="true" />
        <h1 id="hs-login-title">Connexion à HYDROSMI</h1>
        <p className="hs-lead">La plateforme de production du site SMI.</p>
        <button ref={btnRef} type="button" className="hs-google" onClick={signIn} disabled={busy} aria-busy={busy}>
          {busy ? <span className="hs-spin" aria-hidden="true" /> : <span className="hs-gi">{GOOGLE_ICON}</span>}
          <span>{busy ? 'Connexion…' : 'Continuer avec Google'}</span>
        </button>
        <p className="hs-msg" role="status" aria-live="polite">{msg}</p>
        <p className="hs-note">Accès réservé au personnel Hydromines.</p>
        <div className="hs-foot"><span>Imiter <b>{clock}</b></span></div>
      </section>
    </div>
  );
};
