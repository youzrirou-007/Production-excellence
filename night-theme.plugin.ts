/**
 * MODE NUIT — générateur automatique (plugin Vite)
 * ------------------------------------------------
 * Le mode nuit repose sur deux couches :
 *   1. src/theme/night.css : les couleurs Tailwind (slate-50, amber-100…) sont des variables CSS ; en mode nuit on
 *      redéfinit ces variables. Les milliers de classes existantes basculent sans toucher aux pages.
 *   2. CE PLUGIN : il lit tout le code (src/**) à chaque build et génère les règles pour ce que les variables ne
 *      couvrent pas : les couleurs écrites en dur (bg-[#FFF8E1], text-[#7C6A3E]…), les tons clairs utilisés comme
 *      texte sur fond sombre, les tons foncés utilisés comme fond/bordure, et la liste des « îlots ».
 *      Une nouvelle couleur ajoutée demain dans le code est donc couverte automatiquement au prochain build.
 *
 * Îlot = zone rendue exactement comme en mode jour (fonds volontairement sombres comme les en-têtes de tableau,
 * boutons dorés, bannières photo, zones d'export PDF). Mécanisme : dans un îlot, les variables de couleur reprennent
 * leur valeur d'origine et l'interrupteur --nt-d / --nt-l fait choisir la couleur d'origine aux règles générées.
 *
 * Utilisation : import 'virtual:night-theme.css' (dans src/main.tsx). Rien à faire d'autre.
 */
import fs from 'fs';
import path from 'path';
import type { Plugin } from 'vite';
import { createRequire } from 'module';

const VIRTUAL_ID = 'virtual:night-theme.css';
const RESOLVED_ID = '\0' + VIRTUAL_ID + '';

/* ───────── Couleurs : sRGB <-> OKLCH ───────── */
type Lch = { l: number; c: number; h: number };
const toLin = (u: number) => (u <= 0.04045 ? u / 12.92 : Math.pow((u + 0.055) / 1.055, 2.4));
function hexToRgb(hex: string): [number, number, number, number] {
  let h = hex.replace('#', '');
  if (h.length === 3 || h.length === 4) h = h.split('').map(ch => ch + ch).join('');
  const r = parseInt(h.slice(0, 2), 16) / 255, g = parseInt(h.slice(2, 4), 16) / 255, b = parseInt(h.slice(4, 6), 16) / 255;
  const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
  return [r, g, b, a];
}
function rgbToOklch(r: number, g: number, b: number): Lch {
  const R = toLin(r), G = toLin(g), B = toLin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const Bb = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  const C = Math.sqrt(A * A + Bb * Bb);
  let H = (Math.atan2(Bb, A) * 180) / Math.PI;
  if (H < 0) H += 360;
  return { l: L, c: C, h: H };
}
const fmt = (x: number, d = 3) => +x.toFixed(d);
const oklch = (c: Lch, a = 1) => `oklch(${fmt(c.l * 100, 1)}% ${fmt(c.c)} ${fmt(c.h, 1)}${a < 1 ? ` / ${fmt(a, 2)}` : ''})`;
function parseOklch(s: string): Lch | null {
  const m = s.match(/oklch\(\s*([\d.]+)%\s+([\d.]+)\s+([\d.]+)/);
  return m ? { l: +m[1] / 100, c: +m[2], h: +m[3] } : null;
}

/* Rôle d'une couleur dans la classe : texte, fond, bordure */
type Role = 'text' | 'bg' | 'line';
const PROP: Record<string, { role: Role; decl: (v: string) => string; sel?: string }> = {
  text: { role: 'text', decl: v => `color:${v}` },
  placeholder: { role: 'text', decl: v => `color:${v}`, sel: '::placeholder' },
  caret: { role: 'text', decl: v => `caret-color:${v}` },
  decoration: { role: 'text', decl: v => `text-decoration-color:${v}` },
  fill: { role: 'text', decl: v => `fill:${v}` },
  stroke: { role: 'text', decl: v => `stroke:${v}` },
  accent: { role: 'text', decl: v => `accent-color:${v}` },
  bg: { role: 'bg', decl: v => `background-color:${v}` },
  from: { role: 'bg', decl: v => `--tw-gradient-from:${v}` },
  via: { role: 'bg', decl: v => `--tw-gradient-via:${v}` },
  to: { role: 'bg', decl: v => `--tw-gradient-to:${v}` },
  border: { role: 'line', decl: v => `border-color:${v}` },
  'border-t': { role: 'line', decl: v => `border-top-color:${v}` },
  'border-b': { role: 'line', decl: v => `border-bottom-color:${v}` },
  'border-l': { role: 'line', decl: v => `border-left-color:${v}` },
  'border-r': { role: 'line', decl: v => `border-right-color:${v}` },
  'border-x': { role: 'line', decl: v => `border-left-color:${v};border-right-color:${v}` },
  'border-y': { role: 'line', decl: v => `border-top-color:${v};border-bottom-color:${v}` },
  ring: { role: 'line', decl: v => `--tw-ring-color:${v}` },
  outline: { role: 'line', decl: v => `outline-color:${v}` },
  divide: { role: 'line', decl: v => `border-color:${v}`, sel: ' > :not(:last-child)' },
};

/* Couleur en mode nuit pour une couleur écrite en dur, selon son rôle */
function nightOf(c: Lch, role: Role): Lch | null {
  if (role === 'bg') {
    if (c.l > 0.8) return { l: 0.19 + (1 - c.l) * 0.35, c: Math.min(c.c * 0.6, 0.05), h: c.h };
    return null; // couleurs moyennes ou foncées : inchangées (boutons, pastilles)
  }
  if (role === 'text') {
    if (c.l < 0.56) return { l: 0.9 - c.l * 0.28, c: Math.min(c.c, 0.13), h: c.h };
    if (c.l < 0.66) return { l: 0.8, c: Math.min(c.c, 0.14), h: c.h };
    return null;
  }
  // bordures
  if (c.l > 0.84) return { l: 0.3 + (1 - c.l) * 0.5, c: Math.min(c.c * 0.6, 0.05), h: c.h };
  if (c.l < 0.3) return { l: 0.38, c: Math.min(c.c, 0.05), h: c.h };
  return null;
}


/* ───────── Couleurs écrites dans les feuilles CSS (index.css) et dans les styles en ligne ───────── */
const COLOR_IN_VALUE = /#[0-9A-Fa-f]{8}\b|#[0-9A-Fa-f]{6}\b|#[0-9A-Fa-f]{3,4}\b|rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*(?:,\s*[\d.]+\s*)?\)/g;
function parseAnyColor(tok: string): { c: Lch; a: number } | null {
  if (tok.startsWith('#')) { const [r, g, b, a] = hexToRgb(tok); return { c: rgbToOklch(r, g, b), a }; }
  const m = tok.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+))?/);
  if (!m) return null;
  return { c: rgbToOklch(+m[1] / 255, +m[2] / 255, +m[3] / 255), a: m[4] !== undefined ? +m[4] : 1 };
}
/** Remplace chaque couleur d'une valeur CSS par sa version nuit ; renvoie null si rien ne change. */
function nightValue(value: string, role: Role): string | null {
  let changed = false;
  const out = value.replace(COLOR_IN_VALUE, tok => {
    const pc = parseAnyColor(tok);
    if (!pc) return tok;
    const n = nightOf(pc.c, role);
    if (!n) return tok;
    changed = true;
    return oklch(n, pc.a);
  });
  return changed ? out : null;
}
const roleOfProp = (prop: string): Role | null => {
  if (prop === 'color' || prop === 'fill' || prop === 'stroke' || prop === '-webkit-text-fill-color' || prop === 'caret-color') return 'text';
  if (prop === 'background' || prop === 'background-color' || prop === 'background-image') return 'bg';
  if (/^border(-(top|bottom|left|right))?(-color)?$/.test(prop) || prop === 'outline' || prop === 'outline-color') return 'line';
  return null;
};
const SKIP_SEL = /(^|[\s,])(:root|html|body)([\s,.:]|$)|photo-banner|pb-keep|gold-title|subtle-glow-line|html\.dark|::-webkit-scrollbar|@/;

function nightFromCssFile(file: string, rules: string[]) {
  let postcss: any;
  // postcss est installé avec Vite : on le cherche depuis le projet, puis dans le dossier de Vite.
  const req = createRequire(file); // résolution depuis src/index.css → remonte jusqu'au node_modules du projet
  try { postcss = req('postcss'); }
  catch {
    try { postcss = createRequire(req.resolve('vite/package.json'))('postcss'); }
    catch { console.warn('[mode nuit] postcss introuvable : index.css non traité'); return; }
  }
  const root = postcss.parse(fs.readFileSync(file, 'utf8'));
  root.walkRules((rule: any) => {
    let p = rule.parent; let media = '';
    while (p && p.type !== 'root') {
      if (p.type === 'atrule') {
        if (/keyframes/i.test(p.name)) return;
        if (p.name === 'media') { if (/print/.test(p.params)) return; media = p.params; }
        if (p.name === 'layer' || p.name === 'theme') return;
      }
      p = p.parent;
    }
    if (SKIP_SEL.test(rule.selector)) return;
    const decls: string[] = [];
    rule.walkDecls((d: any) => {
      const role = roleOfProp(d.prop);
      if (!role) return;
      const nv = nightValue(d.value, role);
      if (!nv) return;
      decls.push(`${d.prop}:var(--nt-d,${nv}) var(--nt-l,${d.value})${d.important ? ' !important' : ''}`);
    });
    if (!decls.length) return;
    const sel = rule.selectors.map((x: string) => `:where(html.dark) ${x}`).join(',');
    const r = `${sel}{${decls.join(';')}}`;
    rules.push(media ? `@media ${media}{${r}}` : r);
  });
}

const SVG_ATTR_RE = /\b(fill|stroke)\s*=\s*\{?\s*["'`](#[0-9A-Fa-f]{6}|#[0-9A-Fa-f]{3})["'`]/g;
function nightFromSvgAttrs(src: string, seen: Set<string>, rules: string[]) {
  for (const m of src.matchAll(SVG_ATTR_RE)) {
    const attr = m[1]; const hex = m[2].toLowerCase();
    const key = 'attr|' + attr + '|' + hex;
    if (seen.has(key)) continue; seen.add(key);
    const pc = parseAnyColor(hex); if (!pc) continue;
    const o = oklch(pc.c);
    const asText = nightOf(pc.c, 'text');
    if (attr === 'stroke') {
      if (asText) rules.push(`:where(html.dark) [stroke="${hex}" i]{stroke:var(--nt-d,${oklch(asText)}) var(--nt-l,${o})}`);
      else { const asBg = nightOf(pc.c, 'line'); if (asBg) rules.push(`:where(html.dark) [stroke="${hex}" i]{stroke:var(--nt-d,${oklch(asBg)}) var(--nt-l,${o})}`); }
      continue;
    }
    // fill : texte -> règle texte ; formes -> règle fond
    if (asText) rules.push(`:where(html.dark) :is(text,tspan)[fill="${hex}" i]{fill:var(--nt-d,${oklch(asText)}) var(--nt-l,${o})}`);
    const asBg = nightOf(pc.c, 'bg');
    if (asBg) rules.push(`:where(html.dark) :not(text):not(tspan)[fill="${hex}" i]{fill:var(--nt-d,${oklch(asBg)}) var(--nt-l,${o})}`);
  }
}
const INLINE_RE = /\b(background|backgroundColor|color|fill|stroke|borderColor|borderTopColor|borderBottomColor|borderLeftColor|borderRightColor)\s*:\s*['"`](#[0-9A-Fa-f]{6}|#[0-9A-Fa-f]{3}|rgba?\([^)'"`]*\))['"`]/g;
const CSS_PROP: Record<string, string> = { fill: 'fill', stroke: 'stroke', background: 'background', backgroundColor: 'background-color', color: 'color', borderColor: 'border-color', borderTopColor: 'border-top-color', borderBottomColor: 'border-bottom-color', borderLeftColor: 'border-left-color', borderRightColor: 'border-right-color' };
/** Valeur telle que le navigateur l'écrit dans l'attribut style (rgb(253, 252, 250)) */
function serialize(tok: string): string | null {
  if (tok.startsWith('#')) {
    const [r, g, b] = hexToRgb(tok).map(x => Math.round(x * 255));
    return `rgb(${r}, ${g}, ${b})`;
  }
  const m = tok.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+))?\s*\)/);
  if (!m) return null;
  if (m[4] === undefined || +m[4] === 1) return `rgb(${m[1]}, ${m[2]}, ${m[3]})`;
  return `rgba(${m[1]}, ${m[2]}, ${m[3]}, ${+m[4]})`;
}
function nightFromInline(src: string, seen: Set<string>, rules: string[]) {
  for (const m of src.matchAll(INLINE_RE)) {
    const prop = CSS_PROP[m[1]]; const tok = m[2];
    const key = 'inline|' + prop + '|' + tok.toLowerCase();
    if (seen.has(key)) continue; seen.add(key);
    const role = roleOfProp(prop); if (!role) continue;
    const pc = parseAnyColor(tok); if (!pc) continue;
    const n = nightOf(pc.c, role); if (!n) continue;
    const ser = serialize(tok); if (!ser) continue;
    const target = prop === 'background' ? 'background-color' : prop;
    const sels = prop === 'color'
      ? [`[style^="color: ${ser}"]`, `[style*="; color: ${ser}"]`]
      : [`[style*="${prop}: ${ser}"]`];
    rules.push(`${sels.map(x => `:where(html.dark) ${x}`).join(',')}{${target}:var(--nt-d,${oklch(n, pc.a)}) var(--nt-l,${oklch(pc.c, pc.a)}) !important}`);
  }
}

/* Variantes Tailwind -> sélecteur */
const BP: Record<string, string> = { sm: '40rem', md: '48rem', lg: '64rem', xl: '80rem', '2xl': '96rem' };
function variantSelector(variants: string[], cls: string): { sel: string; media?: string } | null {
  let sel = `.${esc(cls)}`;
  let media: string | undefined;
  for (const v of variants) {
    if (BP[v]) { media = `(min-width:${BP[v]})`; continue; }
    switch (v) {
      case 'hover': sel += ':hover'; break;
      case 'focus': sel += ':focus'; break;
      case 'focus-visible': sel += ':focus-visible'; break;
      case 'focus-within': sel += ':focus-within'; break;
      case 'active': sel += ':active'; break;
      case 'disabled': sel += ':disabled'; break;
      case 'checked': sel += ':checked'; break;
      case 'first': sel += ':first-child'; break;
      case 'last': sel += ':last-child'; break;
      case 'odd': sel += ':nth-child(odd)'; break;
      case 'even': sel += ':nth-child(even)'; break;
      case 'group-hover': sel = `.group:hover ${sel}`; break;
      case 'group-focus': sel = `.group:focus ${sel}`; break;
      case 'peer-checked': sel = `.peer:checked ~ ${sel}`; break;
      case 'placeholder': sel += '::placeholder'; break;
      default: return null; // variante inconnue : ignorée
    }
  }
  return { sel, media };
}
const esc = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, ch => '\\' + ch);

/* ───────── Lecture du code ───────── */
function walk(dir: string, out: string[]) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(tsx?|jsx?)$/.test(e.name)) out.push(p);
  }
}
const COLOR_UTIL = '(text|placeholder|caret|decoration|fill|stroke|accent|bg|from|via|to|border(?:-[trblxy])?|ring|outline|divide)';
const PALETTE = 'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const TOKEN_RE = new RegExp(`(?<![\\w\\-\\[])((?:[a-z0-9-]+:)*)${COLOR_UTIL}-(?:\\[(#[0-9A-Fa-f]{3,8})\\]|(${PALETTE})-(\\d{2,3})|(white|black))(?:\\/(\\d{1,3}))?(?![\\w\\-\\[])`, 'g');

function loadPalette(root: string): Record<string, string> {
  const pal: Record<string, string> = {};
  const candidates = [path.join(root, 'node_modules/tailwindcss/theme.css')];
  for (const f of candidates) {
    if (!fs.existsSync(f)) continue;
    const t = fs.readFileSync(f, 'utf8');
    for (const m of t.matchAll(/--color-([a-z]+-\d+):\s*([^;]+);/g)) pal[m[1]] = m[2].trim();
    break;
  }
  return pal;
}

/* Îlot « encre » : seulement les petits éléments (boutons, pastilles, cellules), jamais les blocs (cadres dégradés) */
const INK = ':is(button,a,span,label,th,td,li,p,small,strong,b,em,h1,h2,h3,h4,h5,h6,input,select,option)';
const NEUTRALS = new Set(['slate', 'gray', 'zinc', 'neutral', 'stone']);
const ISLAND_STATIC = [
  '.photo-banner', '.pb-keep', '.nt-light', '[data-theme-light]', '[data-rot-export]', '[data-rot-capture]',
  '[data-rot-page]', /* pages A4 de l'aperçu PDF Rotation : elles montrent le papier, elles restent blanches */
  '.bg-black', '.bg-nuit', '.bg-sterile-deep', '.bg-verrou', '.bg-minage', '.bg-minage-bright', '.bg-sterile',
  /* Instruments dessinés « or sur ivoire » (Espace DT) : cadrans de secteur, petits cadrans du Journal / Bure / Tirs,
     médailles du podium RH, horloge des postes. Leurs faces sont des dégradés (qui ne changent pas la nuit) et certaines
     couleurs de chiffres sont calculées selon les données : on les garde entiers, comme en mode jour (cadran éclairé). */
  'svg.dt-dial', 'svg[viewBox="0 0 64 64"]', 'svg[viewBox="0 0 88 88"]', 'svg[viewBox="0 0 120 120"]',
];

export function generateNightCss(root: string): string {
  const files: string[] = [];
  walk(path.join(root, 'src'), files);
  const pal = loadPalette(root);
  const seen = new Set<string>();
  const islands = new Set<string>(ISLAND_STATIC);
  const rules: string[] = [];
  const mediaRules: Record<string, string[]> = {};

  const emit = (variants: string[], cls: string, util: string, dark: string, orig: string) => {
    const vs = variantSelector(variants, cls);
    if (!vs) return;
    const p = PROP[util];
    const sel = `:where(html.dark) ${vs.sel}${p.sel || ''}`;
    const body = p.decl(`var(--nt-d,${dark}) var(--nt-l,${orig})`);
    const r = `${sel}{${body}}`;
    if (vs.media) (mediaRules[vs.media] ||= []).push(r); else rules.push(r);
  };

  const inlineSeen = new Set<string>();
  const cssRules: string[] = [];
  const indexCss = path.join(root, 'src', 'index.css');
  if (fs.existsSync(indexCss)) nightFromCssFile(indexCss, cssRules);
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    nightFromInline(src, inlineSeen, cssRules);
    nightFromSvgAttrs(src, inlineSeen, cssRules);
    for (const m of src.matchAll(TOKEN_RE)) {
      const full = m[0];
      if (seen.has(full)) continue;
      seen.add(full);
      const variants = m[1] ? m[1].slice(0, -1).split(':') : [];
      const util = m[2], hex = m[3], fam = m[4], shade = m[5] ? +m[5] : 0, bw = m[6], op = m[7] ? +m[7] / 100 : 1;
      const p = PROP[util];
      if (!p) continue;
      const baseClass = full; // la classe complète (avec variantes) est le nom CSS réel

      if (hex) {
        const [r, g, b, a] = hexToRgb(hex);
        const c = rgbToOklch(r, g, b);
        const alpha = a * op;
        // îlots : fonds opaques foncés, ou fonds vifs/dorés (le texte posé dessus est prévu pour eux)
        if (p.role === 'bg' && util !== 'via' && util !== 'to' && variants.length === 0 && alpha >= 0.8) {
          if (c.l < 0.42) islands.add('.' + esc(baseClass));                                   // fond foncé : toute la zone
          else if (c.l >= 0.5 && c.l <= 0.9 && c.c > 0.09) islands.add(INK + '.' + esc(baseClass)); // fond vif : boutons, pastilles
        }
        const n = nightOf(c, p.role);
        if (!n) continue;
        emit(variants, baseClass, util, oklch(n, alpha), oklch(c, alpha));
        continue;
      }

      if (fam) {
        const orig = pal[`${fam}-${shade}`];
        if (!orig) continue;
        const lch = parseOklch(orig);
        const origA = op < 1 && lch ? oklch(lch, op) : orig;
        // îlots : fonds opaques foncés (ardoise 700+) ou colorés soutenus (500+)
        if ((util === 'bg' || util === 'from') && variants.length === 0 && op >= 0.8) {
          if (shade >= 700) islands.add('.' + esc(baseClass));                                  // fond foncé : toute la zone
          else if (!NEUTRALS.has(fam) && shade >= 400) islands.add(INK + '.' + esc(baseClass)); // fond vif : boutons, pastilles
        }
        // tons clairs utilisés comme TEXTE : ils sont posés sur des fonds sombres -> valeur d'origine
        if (p.role === 'text' && shade <= 300) { emit(variants, baseClass, util, origA, origA); continue; }
        // couleurs vives (500-600) utilisées comme texte : un ton plus clair sur fond nuit
        if (p.role === 'text' && !NEUTRALS.has(fam) && (shade === 500 || shade === 600)) {
          const lighter = pal[`${fam}-${shade === 600 ? 400 : 300}`];
          const ll = lighter && parseOklch(lighter);
          if (ll) emit(variants, baseClass, util, op < 1 ? oklch(ll, op) : lighter, origA);
          continue;
        }
        // tons foncés utilisés comme fond translucide, bordure ou dégradé -> valeur d'origine
        if (p.role !== 'text' && shade >= 700) { emit(variants, baseClass, util, origA, origA); continue; }
        continue; // le reste suit la redéfinition des variables (night.css)
      }

      if (bw === 'white') {
        if (p.role === 'bg' && op >= 0.5) emit(variants, baseClass, util, `oklch(21.5% 0.012 255 / ${op})`, `rgb(255 255 255 / ${op})`);
        else if (p.role === 'line' && op >= 0.5) emit(variants, baseClass, util, `oklch(32% 0.015 255 / ${op})`, `rgb(255 255 255 / ${op})`);
        continue;
      }
      if (bw === 'black') {
        if (p.role === 'text') emit(variants, baseClass, util, `oklch(93% 0.01 255 / ${op})`, `rgb(0 0 0 / ${op})`);
        continue;
      }
    }
  }

  // Îlots : variables d'origine + interrupteur
  const palDecl = Object.entries(pal).map(([k, v]) => `--color-${k}:${v}`).join(';');
  const islandList = [...islands].sort();
  const islandSel = islandList.map(s => `:where(html.dark) ${s}`).join(',\n');
  const out: string[] = [];
  out.push('/* Fichier généré par night-theme.plugin.ts — ne pas modifier à la main */');
  out.push('@media screen {');
  out.push(`:where(html.dark){--nt-d:initial;--nt-l: }`);
  out.push(`${islandSel}{--nt-d: ;--nt-l:initial;${palDecl};--color-nuit:#0f172a;--color-minage:#b8860b;--color-minage-bright:#ffd700;--color-sterile:#00BFFF;--color-sterile-deep:#1a5276;--color-ok:#059669;--color-alerte:#b45309;--color-verrou:#8B0000}`);
  // Ré-entrée : une fenêtre posée par-dessus l'écran ne fait pas partie de la surface où elle est déclarée.
  // Tout calque plein écran (fixed inset-0 : voile + fenêtre) et tout élément « fixed » placé dans un îlot
  // (fenêtre ouverte depuis une bannière photo, panneau de notifications de l'entête) repart en mode nuit.
  const darkDecl = darkPaletteFromNightCss(path.join(root, 'src', 'theme', 'night.css'));
  if (darkDecl) {
    out.push(`:where(html.dark) :is(.fixed.inset-0, :is(${islandList.join(',')}) .fixed){--nt-d:initial;--nt-l: ;color-scheme:dark;${darkDecl}}`);
  }
  out.push(...cssRules);
  out.push(...rules);
  for (const [mq, rs] of Object.entries(mediaRules)) out.push(`@media ${mq}{${rs.join('')}}`);
  out.push('}');
  return out.join('\n');
}

/** Variables de la palette nuit déclarées sur « html.dark » dans src/theme/night.css (source unique). */
function darkPaletteFromNightCss(file: string): string {
  if (!fs.existsSync(file)) return '';
  let postcss: any;
  const req = createRequire(file);
  try { postcss = req('postcss'); }
  catch { try { postcss = createRequire(req.resolve('vite/package.json'))('postcss'); } catch { return ''; } }
  const decls: string[] = [];
  postcss.parse(fs.readFileSync(file, 'utf8')).walkRules((rule: any) => {
    if (rule.selector.trim() !== 'html.dark') return;
    rule.walkDecls((d: any) => { if (d.prop.startsWith('--')) decls.push(`${d.prop}:${d.value}`); });
  });
  return decls.join(';');
}

export default function nightTheme(): Plugin {
  let root = process.cwd();
  return {
    name: 'hydromines-night-theme',
    configResolved(c) { root = c.root; },
    resolveId(id) { return id === VIRTUAL_ID ? RESOLVED_ID : null; },
    load(id) { return id === RESOLVED_ID ? generateNightCss(root) : null; },
    handleHotUpdate(ctx) {
      const isNightCss = ctx.file.endsWith(`theme${path.sep}night.css`);
      if (!isNightCss && (!/\.(tsx?|jsx?)$/.test(ctx.file) || !ctx.file.includes(`${path.sep}src${path.sep}`))) return;
      const mod = ctx.server.moduleGraph.getModuleById(RESOLVED_ID);
      if (mod) ctx.server.moduleGraph.invalidateModule(mod);
    },
  };
}
