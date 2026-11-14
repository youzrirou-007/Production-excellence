import { PAGE_W, PAGE_H } from '../components/RotationPrintPages';
import { getReportSiteName } from './reportBranding';

/**
 * Génération du PDF de la rotation (A4 paysage, une image par page, plein cadre).
 * Utilisé par « Télécharger PDF » et « Imprimer » : les deux produisent exactement le même fichier.
 */

/* ───────── html2canvas ne sait pas lire oklch()/oklab() (couleurs Tailwind v4) ───────── */

const linearToSrgb = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);

const num = (s: string | undefined, fallback = 0): number => {
  if (s === undefined) return fallback;
  const v = s.endsWith('%') ? parseFloat(s) / 100 : parseFloat(s);
  return Number.isFinite(v) ? v : fallback;
};

const oklabToRgb = (L: number, a: number, b: number, alpha: number): string => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const channel = (v: number) => Math.round(Math.max(0, Math.min(1, linearToSrgb(v))) * 255);
  const r = channel(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
  const g = channel(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
  const bl = channel(-0.0041960863 * l + 0.7034186147 * m + 1.707614701 * s);
  return alpha >= 1 ? `rgb(${r}, ${g}, ${bl})` : `rgba(${r}, ${g}, ${bl}, ${alpha})`;
};

export function replaceModernColors(input: string): string {
  if (typeof input !== 'string') return input;
  let out = input;
  if (out.includes('oklch')) {
    out = out.replace(/oklch\(([^)]+)\)/gi, (_m, body: string) => {
      const p = body.trim().split(/[\s,/]+/);
      if (p.length < 3) return '#ffffff';
      let h = parseFloat(p[2]);
      if (!Number.isFinite(h)) h = 0;
      if (p[2].endsWith('rad')) h *= 180 / Math.PI;
      else if (p[2].endsWith('turn')) h *= 360;
      const c = num(p[1]);
      const hr = (h * Math.PI) / 180;
      return oklabToRgb(num(p[0]), c * Math.cos(hr), c * Math.sin(hr), num(p[3], 1));
    });
  }
  if (out.includes('oklab')) {
    out = out.replace(/oklab\(([^)]+)\)/gi, (_m, body: string) => {
      const p = body.trim().split(/[\s,/]+/);
      if (p.length < 3) return '#ffffff';
      return oklabToRgb(num(p[0]), num(p[1]), num(p[2]), num(p[3], 1));
    });
  }
  if (out.includes('color(srgb')) {
    out = out.replace(/color\(srgb\s+([^)]+)\)/gi, (_m, body: string) => {
      const p = body.trim().split(/[\s,/]+/).map(x => num(x));
      const to255 = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);
      const alpha = p.length > 3 ? p[3] : 1;
      return alpha >= 1 ? `rgb(${to255(p[0])}, ${to255(p[1])}, ${to255(p[2])})` : `rgba(${to255(p[0])}, ${to255(p[1])}, ${to255(p[2])}, ${alpha})`;
    });
  }
  return out;
}

const isModern = (v: unknown): v is string => typeof v === 'string' && (v.includes('oklch') || v.includes('oklab') || v.includes('color(srgb'));

/** Remplace window.getComputedStyle le temps de la capture ; renvoie la fonction de restauration. */
function patchComputedStyle(): () => void {
  const original = window.getComputedStyle;
  window.getComputedStyle = function (elt: Element, pseudo?: string | null) {
    const style = original.call(window, elt, pseudo);
    return new Proxy(style, {
      get(target, prop) {
        if (prop === 'getPropertyValue') {
          return (name: string) => {
            const v = target.getPropertyValue(name);
            return isModern(v) ? replaceModernColors(v) : v;
          };
        }
        const v = Reflect.get(target, prop);
        if (typeof v === 'function') return v.bind(target);
        return isModern(v) ? replaceModernColors(v) : v;
      },
    });
  } as typeof window.getComputedStyle;
  return () => { window.getComputedStyle = original; };
}

/* ───────── attente des polices et des images avant la capture ───────── */

const nextFrame = () => new Promise<void>(r => requestAnimationFrame(() => r()));

export async function waitForAssets(root: HTMLElement): Promise<void> {
  try { await (document as any).fonts?.ready; } catch { /* ignore */ }
  const imgs = Array.from(root.querySelectorAll('img'));
  await Promise.all(imgs.map(img => (img.complete && img.naturalWidth > 0)
    ? Promise.resolve()
    : new Promise<void>(res => { img.addEventListener('load', () => res(), { once: true }); img.addEventListener('error', () => res(), { once: true }); })));
  await nextFrame();
  await nextFrame();
}

/* ───────── construction du PDF ───────── */

const CAPTURE_SCALE = 2.5; // ≈ 240 dpi sur une feuille A4 : texte net à l'impression

/** Vrai si la capture est quasi entièrement blanche (rendu raté). */
function looksBlank(canvas: HTMLCanvasElement): boolean {
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    const w = canvas.width;
    const h = canvas.height;
    const cols = 40;
    const rows = 28;
    let ink = 0;
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const d = ctx.getImageData(Math.floor(((i + 0.5) / cols) * w), Math.floor(((j + 0.5) / rows) * h), 1, 1).data;
        if (d[3] > 0 && (d[0] < 235 || d[1] < 235 || d[2] < 235)) ink++;
      }
    }
    return ink < 12;
  } catch {
    return false;
  }
}

/** Les images (logo) sont converties en données intégrées : le rendu « natif » du navigateur ne charge pas de fichiers externes. */
async function inlineImages(root: HTMLElement): Promise<() => void> {
  const restores: Array<() => void> = [];
  for (const img of Array.from(root.querySelectorAll('img'))) {
    const src = img.getAttribute('src') || '';
    if (!src || src.startsWith('data:') || !img.naturalWidth) continue;
    try {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      c.getContext('2d')?.drawImage(img, 0, 0);
      const data = c.toDataURL('image/png');
      img.setAttribute('src', data);
      await (img.decode ? img.decode().catch(() => undefined) : Promise.resolve());
      restores.push(() => img.setAttribute('src', src));
    } catch { /* image non convertible : on la laisse telle quelle */ }
  }
  return () => restores.forEach(fn => fn());
}

export async function buildRotationPdf(root: HTMLElement): Promise<import('jspdf').jsPDF> {
  const pages = Array.from(root.querySelectorAll<HTMLElement>('[data-rot-page]'));
  if (pages.length === 0) throw new Error('Aucune page à exporter.');
  await waitForAssets(root);

  const restoreImages = await inlineImages(root);
  const restore = patchComputedStyle();
  try {
    const html2canvas = (await import('html2canvas')).default;
    const { jsPDF } = await import('jspdf');
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });

    const capture = (el: HTMLElement, native: boolean) => html2canvas(el, {
      scale: CAPTURE_SCALE,
      useCORS: true,
      logging: false,
      backgroundColor: '#ffffff',
      width: PAGE_W,
      height: PAGE_H,
      windowWidth: PAGE_W,
      windowHeight: PAGE_H,
      foreignObjectRendering: native,
      // le conteneur d'export est hors écran : on le ramène à (0,0) dans la copie utilisée pour la capture,
      // et on masque le conteneur d'origine (toutes les pages) pour ne capturer que la page isolée
      onclone: (clonedDoc) => {
        clonedDoc.querySelectorAll('[data-rot-export]').forEach(h => { (h as HTMLElement).style.display = 'none'; });
        const holder = clonedDoc.querySelector('[data-rot-capture]') as HTMLElement | null;
        if (holder) { holder.style.left = '0px'; holder.style.top = '0px'; }
      },
    });

    for (let i = 0; i < pages.length; i++) {
      // Chaque page est capturée SEULE, en haut à gauche d'un conteneur à elle : une page placée plus bas dans
      // le conteneur d'export sortait décalée (cadres détachés du texte, par exemple le badge « Validée »).
      const holder = document.createElement('div');
      holder.setAttribute('data-rot-capture', '');
      holder.setAttribute('aria-hidden', 'true');
      holder.style.cssText = `position:fixed;left:-20000px;top:0;width:${PAGE_W}px;height:${PAGE_H}px;pointer-events:none;`;
      const solo = pages[i].cloneNode(true) as HTMLElement;
      holder.appendChild(solo);
      document.body.appendChild(holder);
      try {
        // 1) rendu natif du navigateur (texte parfaitement aligné) ; 2) à défaut, rendu html2canvas classique
        let canvas: HTMLCanvasElement | null = null;
        try { canvas = await capture(solo, true); } catch { canvas = null; }
        if (!canvas || canvas.width === 0 || looksBlank(canvas)) canvas = await capture(solo, false);
        if (i > 0) pdf.addPage('a4', 'landscape');
        pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, 297, 210, undefined, 'FAST');
        canvas.width = 0;
        canvas.height = 0;
      } finally {
        holder.remove();
      }
    }
    pdf.setProperties({ title: `Rotation des postes ${getReportSiteName()}`, subject: 'Rotation hebdomadaire des équipes', author: getReportSiteName(), creator: getReportSiteName() });
    return pdf;
  } finally {
    restore();
    restoreImages();
  }
}

export const rotationPdfFileName = (monday: string, scope: 'overview' | 'full'): string =>
  `Rotation-Postes-HYDROMINES-${monday}-${scope === 'overview' ? 'vue-ensemble' : 'dossier-complet'}.pdf`;

export async function downloadRotationPdf(root: HTMLElement, fileName: string): Promise<void> {
  const pdf = await buildRotationPdf(root);
  pdf.save(fileName);
}

/**
 * Impression : le PDF s'ouvre dans l'onglet `popup` (ouvert par le clic, avant la génération, pour ne pas
 * être bloqué) et la boîte d'impression se lance. Si l'onglet n'a pas pu s'ouvrir, le PDF est téléchargé.
 */
export async function printRotationPdf(root: HTMLElement, fileName: string, popup: Window | null): Promise<'printed' | 'downloaded'> {
  const pdf = await buildRotationPdf(root);
  if (popup && !popup.closed) {
    pdf.autoPrint();
    const url = URL.createObjectURL(pdf.output('blob'));
    popup.location.href = url;
    window.setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
    return 'printed';
  }
  pdf.save(fileName);
  return 'downloaded';
}
