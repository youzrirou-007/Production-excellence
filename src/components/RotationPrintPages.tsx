import React, { useLayoutEffect, useRef } from 'react';
import logoImg from '../assets/images/excellence_logo.png';
import {
  POSTES, POSTE_HOURS, plural, dateLongFr, dateTimeFr, personName, getRoleLabel,
  type Board, type CellData, type ParcCell, type PersonLite, type Poste, type RotationSector,
} from '../lib/rotation';

/**
 * Pages A4 paysage de la rotation (affichage et impression).
 *
 * Chaque page fait EXACTEMENT 1123 × 794 px (A4 paysage à 96 dpi) : le PDF place l'image de chaque page
 * plein cadre, donc ce qui s'affiche ici est ce qui est téléchargé et imprimé.
 * Toutes les couleurs sont en hexadécimal (impression noir et blanc lisible) et toutes les tailles de
 * texte en « em » : si une page déborde, sa police est réduite automatiquement pour tout faire tenir.
 */

export const PAGE_W = 1123;
export const PAGE_H = 794;

const INK = '#0f172a';
const MUTED = '#64748b';
const LINE = '#94a3b8';
const SOFT = '#cbd5e1';
const TEAM = '#0f766e';
const TINT: Record<RotationSector | 'PARC', string> = {
  'Imiter 1': '#e0f2fe',
  'Imiter 2': '#ede9fe',
  'Imiter Est': '#ccfbf1',
  PARC: '#fef3c7',
};

export type PrintScope = 'overview' | 'full';

interface Props {
  board: Board;
  /** Lundi de la semaine (yyyy-MM-dd). */
  monday: string;
  /** ISO de la validation ; absent = projet non validé. */
  validatedAt?: string;
  /** ISO de la génération (heure serveur). */
  generatedAt: string;
  scope: PrintScope;
}

/* ───────── éléments communs ───────── */

/** NOM Prénom (matricule) : le matricule reste collé au prénom (espace insécable), jamais seul sur une ligne. */
const Nm: React.FC<{ p: PersonLite }> = ({ p }) => (
  <>
    <b>{p.nom ? p.nom.toUpperCase() : '—'}</b> {p.prenom}
    {p.matricule ? <span style={{ color: MUTED, fontSize: '0.78em' }}>{' '}({p.matricule})</span> : null}
  </>
);

const Label: React.FC<{ children: React.ReactNode; team?: boolean }> = ({ children, team }) => (
  <div style={{
    color: team ? TEAM : MUTED, fontSize: '0.68em', fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase',
    marginTop: '0.45em', marginBottom: '0.1em', borderTop: `1px dashed ${SOFT}`, paddingTop: '0.3em',
  }}>{children}</div>
);

const SubLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ color: MUTED, fontSize: '0.7em', fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', textAlign: 'center', marginBottom: '0.15em' }}>{children}</div>
);

const Muted: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span style={{ color: MUTED, fontStyle: 'italic' }}>{children}</span>
);

const Dash: React.FC = () => <span style={{ color: LINE, fontWeight: 800 }}>—</span>;

const EngineTag: React.FC<{ engine: string }> = ({ engine }) =>
  engine ? (
    <span style={{ fontWeight: 900, letterSpacing: '0.03em', whiteSpace: 'nowrap', textDecoration: 'underline', textDecorationThickness: '0.09em', textUnderlineOffset: '0.18em' }}>{engine}</span>
  ) : (
    <Muted>engin à préciser</Muted>
  );

/** Une personne par ligne. */
const lines = (list: PersonLite[]) => list.map(p => <div key={p.id}><Nm p={p} /></div>);

/**
 * Liste en 2 colonnes (équipes spéciales), une personne par ligne, lecture de haut en bas puis colonne suivante.
 * Deux colonnes explicites (et non « column-count ») : le navigateur ne peut pas déborder dans les cases voisines.
 */
const TwoColumns: React.FC<{ list: PersonLite[] }> = ({ list }) => {
  const half = Math.ceil(list.length / 2);
  return (
    <div style={{ display: 'flex', gap: '1em' }}>
      <div style={{ flex: 1, minWidth: 0 }}>{lines(list.slice(0, half))}</div>
      <div style={{ flex: 1, minWidth: 0 }}>{lines(list.slice(half))}</div>
    </div>
  );
};

/** « Pompage » seul n'est pas répété devant le nom : on n'affiche l'étiquette que pour « Niveau 300 », etc. */
const showPointLabel = (label: string) => label.trim().toLowerCase() !== 'pompage';

const BURE_TITLE = "Équipe d'extraction — BURE N340 · Imiter Est";
const cpTitle = (site: string) => `Pompage et extraction contre-puits — ${site}`;

/**
 * Choisit la plus grande taille de police (entre base × 0,5 et base × grow) pour laquelle le contenu tient
 * dans la page (hauteur ET largeur) : page chargée = texte réduit ; page peu remplie = texte agrandi.
 */
const FitBox: React.FC<{ maxH: number; base: number; grow: number; children: React.ReactNode }> = ({ maxH, base, grow, children }) => {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const fit = () => {
      const el = ref.current;
      if (!el) return;
      const cells: HTMLElement[] = Array.prototype.slice.call(el.querySelectorAll('td'));
      const tables: HTMLElement[] = Array.prototype.slice.call(el.querySelectorAll('table'));
      const range = document.createRange();
      // Bord droit du texte le plus large d'une cellule (les cadres « block » ne comptent pas : seul le texte déborde).
      const textRight = (td: HTMLElement) => {
        let max = -Infinity;
        const walker = document.createTreeWalker(td, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const n = walker.currentNode;
          if (!n.textContent || !n.textContent.trim()) continue;
          range.selectNodeContents(n);
          const rects = range.getClientRects();
          for (let i = 0; i < rects.length; i++) max = Math.max(max, rects[i].right);
        }
        return max;
      };
      // Tient dans la page en hauteur ET en largeur, et aucun texte ne dépasse de sa cellule (marge intérieure respectée).
      // Le tableau est mesuré 6 px plus étroit que la page : le texte ne touche jamais le bord du cadre, même si le
      // rendu final diffère d'un pixel.
      const fits = (size: number) => {
        el.style.fontSize = `${size}px`;
        tables.forEach(t => { t.style.width = 'calc(100% - 6px)'; });
        let ok = el.scrollHeight <= maxH
          && el.scrollWidth <= el.clientWidth + 1
          && tables.every(t => t.offsetWidth <= el.clientWidth - 5);
        if (ok) {
          ok = cells.every(td => {
            const limit = td.getBoundingClientRect().right - (parseFloat(getComputedStyle(td).paddingRight) || 0) + 1;
            return textRight(td) <= limit;
          });
        }
        tables.forEach(t => { t.style.width = '100%'; });
        return ok;
      };
      let lo = base * 0.5;
      let hi = base * grow;
      if (fits(hi)) return;
      if (!fits(lo)) { el.style.fontSize = `${lo}px`; return; }
      for (let i = 0; i < 9; i++) {
        const mid = (lo + hi) / 2;
        if (fits(mid)) lo = mid; else hi = mid;
      }
      el.style.fontSize = `${lo}px`;
    };
    fit();
    // la police finit parfois de se charger après le premier calcul : on recalcule
    let alive = true;
    try { (document as any).fonts?.ready?.then(() => { if (alive) fit(); }); } catch { /* ignore */ }
    return () => { alive = false; };
  });
  return (
    <div style={{ height: maxH, overflow: 'hidden' }}>
      <div ref={ref} style={{ fontSize: base, color: INK, lineHeight: 1.28, height: maxH, display: 'flex', flexDirection: 'column' }}>{children}</div>
    </div>
  );
};

interface FrameProps {
  title: string;
  page: number;
  total: number;
  monday: string;
  validatedAt?: string;
  generatedAt: string;
  base: number;
  grow: number;
  children: React.ReactNode;
}

const PageFrame: React.FC<FrameProps> = ({ title, page, total, monday, validatedAt, generatedAt, base, grow, children }) => (
  <div
    data-rot-page
    style={{
      width: PAGE_W, height: PAGE_H, background: '#ffffff', position: 'relative', overflow: 'hidden', boxSizing: 'border-box',
      padding: '16px 24px 10px', fontFamily: "Arial, 'Helvetica Neue', Helvetica, 'Liberation Sans', sans-serif", color: INK,
    }}
  >
    {/* En-tête */}
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: `2.5px solid ${INK}`, paddingBottom: 8, height: 74, boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <img src={logoImg} alt="" style={{ height: 40, width: 40, objectFit: 'contain' }} />
        <div>
          <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: '0.06em', lineHeight: 1 }}>HYDROMINES</div>
          <div style={{ fontSize: 10.5, fontWeight: 700, color: MUTED, letterSpacing: '0.1em', textTransform: 'uppercase', marginTop: 3 }}>Secrétariat de planification · Site SMI</div>
        </div>
      </div>
      <div style={{ textAlign: 'right' }}>
        <div style={{ fontSize: 18, fontWeight: 900, letterSpacing: '0.04em', textTransform: 'uppercase', lineHeight: 1.15 }}>{title}</div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 10, marginTop: 6 }}>
          <span style={{ fontSize: 14, fontWeight: 800 }}>Semaine du {dateLongFr(monday)}</span>
          {validatedAt ? (
            <span style={{ fontSize: 10.5, fontWeight: 800, color: '#065f46', background: '#d1fae5', border: '1px solid #34d399', borderRadius: 4, padding: '1px 7px', textTransform: 'uppercase' }}>
              Validée le {dateTimeFr(validatedAt)}
            </span>
          ) : (
            <span style={{ fontSize: 10.5, fontWeight: 800, color: '#991b1b', background: '#fee2e2', border: '1px solid #f87171', borderRadius: 4, padding: '1px 7px', textTransform: 'uppercase' }}>
              Projet — non validé
            </span>
          )}
        </div>
      </div>
    </div>

    {/* Contenu */}
    <div style={{ marginTop: 10 }}>
      <FitBox maxH={PAGE_H - 74 - 26 - 16 - 10 - 10} base={base} grow={grow}>{children}</FitBox>
    </div>

    {/* Pied de page */}
    <div style={{ position: 'absolute', left: 24, right: 24, bottom: 8, borderTop: `1px solid ${LINE}`, paddingTop: 4, display: 'flex', justifyContent: 'space-between', fontSize: 10, color: MUTED, fontWeight: 600 }}>
      <span>{POSTES.map(p => `${p} : ${POSTE_HOURS[p]}`).join('   ·   ')}</span>
      <span>Généré le {dateTimeFr(generatedAt)} (heure serveur)</span>
      <span style={{ fontWeight: 800, color: INK }}>Page {page}/{total}</span>
    </div>
  </div>
);

const cellBase: React.CSSProperties = { border: `1px solid ${LINE}`, padding: '0.45em 0.6em', verticalAlign: 'top' };

const PosteHead: React.FC<{ p: Poste; size?: string }> = ({ p, size = '1.15em' }) => (
  <>
    <div style={{ fontWeight: 900, fontSize: size, letterSpacing: '0.03em', textTransform: 'uppercase', lineHeight: 1.1, whiteSpace: 'nowrap' }}>{p}</div>
    <div style={{ fontSize: '0.85em', fontWeight: 700, color: MUTED, whiteSpace: 'nowrap' }}>{POSTE_HOURS[p]}</div>
  </>
);

const names = (list: PersonLite[]) => list.map((p, i) => (
  <React.Fragment key={p.id}>{i > 0 ? ' · ' : ''}<span style={{ whiteSpace: 'nowrap' }}><Nm p={p} /></span></React.Fragment>
));

/* ───────── Page 1 : vue d'ensemble ───────── */

const OverviewCell: React.FC<{ cell: CellData }> = ({ cell }) => {
  const bure = cell.bure && cell.bure.length > 0 ? cell.bure : null;
  const cp = cell.contrePuits && cell.contrePuits.people.length > 0 ? cell.contrePuits : null;
  if (cell.count === 0 && cell.pompage.every(s => !s.pompiste)) {
    return <Muted>—</Muted>;
  }
  return (
    <div>
      {/* CHEF, centré */}
      <div style={{ textAlign: 'center', paddingBottom: '0.3em', borderBottom: `1px solid ${SOFT}`, marginBottom: '0.3em', fontSize: '1.04em' }}>
        {cell.chefs.length > 0
          ? cell.chefs.map(ch => (
            <div key={ch.id}><span style={{ color: MUTED, fontWeight: 800, fontSize: '0.8em', letterSpacing: '0.05em' }}>CHEF : </span><Nm p={ch} /></div>
          ))
          : <div><span style={{ color: MUTED, fontWeight: 800, fontSize: '0.8em', letterSpacing: '0.05em' }}>CHEF : </span><Muted>à pourvoir</Muted></div>}
      </div>

      {/* Mineurs | Aides mineurs : deux listes indépendantes */}
      {(cell.mineurs.length > 0 || cell.aides.length > 0) && (
        <div style={{ display: 'flex' }}>
          <div style={{ flex: 1, minWidth: 0, padding: '0 0.4em' }}>
            <SubLabel>Mineurs</SubLabel>
            {cell.mineurs.length > 0 ? lines(cell.mineurs) : <div style={{ textAlign: 'center' }}><Dash /></div>}
          </div>
          <div style={{ flex: 1, minWidth: 0, padding: '0 0.4em', borderLeft: `1px solid ${SOFT}` }}>
            <SubLabel>Aides mineurs</SubLabel>
            {cell.aides.length > 0 ? lines(cell.aides) : <div style={{ textAlign: 'center' }}><Dash /></div>}
          </div>
        </div>
      )}

      {cell.conducteurs.length > 0 && (
        <>
          <Label>Conducteurs d'engins</Label>
          {cell.conducteurs.map(c => (
            <div key={c.person.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5em', alignItems: 'baseline' }}>
              <span><Nm p={c.person} /></span>
              <EngineTag engine={c.engine} />
            </div>
          ))}
        </>
      )}

      {bure && (<><Label team>{BURE_TITLE}</Label><TwoColumns list={bure} /></>)}
      {cp && (<><Label team>{cpTitle(cp.site)}</Label><TwoColumns list={cp.people} /></>)}

      {(cell.pompage.length > 0 || cell.pompistesSansPoint.length > 0) && (
        <>
          <Label>Pompage</Label>
          {cell.pompage.map(s => (
            <div key={s.point.id}>
              {showPointLabel(s.point.label) && <span style={{ color: MUTED, fontWeight: 700 }}>{s.point.label} : </span>}
              {s.pompiste ? <Nm p={s.pompiste} /> : <Muted>à pourvoir</Muted>}
            </div>
          ))}
          {cell.pompistesSansPoint.map(p => (
            <div key={p.id}><Muted>pompiste sans point :</Muted> <Nm p={p} /></div>
          ))}
        </>
      )}

      {cell.autres.length > 0 && (
        <>
          <Label>Autres</Label>
          {cell.autres.map(p => (
            <div key={p.id}><Nm p={p} /> <span style={{ color: MUTED, fontSize: '0.85em' }}>· {getRoleLabel(p.fonction)}</span></div>
          ))}
        </>
      )}
    </div>
  );
};

const ParcOverviewCell: React.FC<{ cell: ParcCell }> = ({ cell }) => {
  const rows: [string, PersonLite[]][] = [
    ['Mécaniciens', cell.mecaniciens], ['Électriciens', cell.electriciens], ['Chaudronniers', cell.chaudronniers],
    ['Boutefeux', cell.boutefeux], ['Autres', cell.autres],
  ];
  const filled = rows.filter(([, l]) => l.length > 0);
  if (filled.length === 0) return <Muted>—</Muted>;
  return (
    <div>
      {filled.map(([label, list]) => (
        <div key={label}>
          <span style={{ color: MUTED, fontWeight: 800, fontSize: '0.78em', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{label} : </span>
          {label === 'Autres'
            ? list.map((p, i) => (<React.Fragment key={p.id}>{i > 0 ? ' · ' : ''}<span style={{ whiteSpace: 'nowrap' }}><Nm p={p} /> <span style={{ color: MUTED, fontSize: '0.85em' }}>· {getRoleLabel(p.fonction)}</span></span></React.Fragment>))
            : names(list)}
        </div>
      ))}
    </div>
  );
};

const OverviewPage: React.FC<{ board: Board }> = ({ board }) => (
  <>
    <table style={{ width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse', flex: '1 1 auto' }}>
      <colgroup>
        <col style={{ width: '9%' }} /><col style={{ width: '30.33%' }} /><col style={{ width: '30.33%' }} /><col style={{ width: '30.33%' }} />
      </colgroup>
      <thead>
        <tr>
          <th style={{ ...cellBase, background: '#f1f5f9' }} />
          {POSTES.map(p => (
            <th key={p} style={{ ...cellBase, background: '#f1f5f9', textAlign: 'center' }}><PosteHead p={p} /></th>
          ))}
        </tr>
      </thead>
      <tbody>
        {board.sectors.map(sb => (
          <tr key={sb.sector}>
            <td style={{ ...cellBase, background: TINT[sb.sector], textAlign: 'center', verticalAlign: 'middle', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              {sb.sector}
            </td>
            {POSTES.map(p => (
              <td key={p} style={cellBase}><OverviewCell cell={sb.cells[p]} /></td>
            ))}
          </tr>
        ))}
        <tr>
          <td style={{ ...cellBase, background: TINT.PARC, textAlign: 'center', verticalAlign: 'middle', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Parc<br />Hydromines
          </td>
          {POSTES.map(p => (
            <td key={p} style={cellBase}><ParcOverviewCell cell={board.parc[p]} /></td>
          ))}
        </tr>
      </tbody>
    </table>
    {board.sansPoste.length > 0 && (
      <div style={{ marginTop: '0.6em', fontSize: '0.9em', flex: 'none' }}>
        <b style={{ color: MUTED, textTransform: 'uppercase', fontSize: '0.8em' }}>Sans poste cette semaine : </b>
        {names(board.sansPoste)}
      </div>
    )}
  </>
);

/* ───────── Pages 2 à 4 : un secteur ───────── */

interface Col { key: string; title: string; sub?: string; center?: boolean; render: (c: CellData) => React.ReactNode }

const SectorPage: React.FC<{ board: Board; sector: RotationSector }> = ({ board, sector }) => {
  const sb = board.sectors.find(s => s.sector === sector)!;
  const cells = POSTES.map(p => sb.cells[p]);
  const hasPump = cells.some(c => c.pompage.length > 0 || c.pompistesSansPoint.length > 0);
  const hasBure = cells.some(c => c.bure && c.bure.length > 0);
  const cpCell = cells.find(c => c.contrePuits && c.contrePuits.people.length > 0);
  const hasAutres = cells.some(c => c.autres.length > 0);

  const cols: Col[] = [
    { key: 'chef', title: 'Chef de poste', center: true, render: c => (c.chefs.length > 0 ? c.chefs.map(ch => <div key={ch.id}><Nm p={ch} /></div>) : <Muted>À pourvoir</Muted>) },
    { key: 'min', title: 'Mineurs', render: c => (c.mineurs.length > 0 ? lines(c.mineurs) : <Dash />) },
    { key: 'aid', title: 'Aides mineurs', render: c => (c.aides.length > 0 ? lines(c.aides) : <Dash />) },
    {
      key: 'cond', title: "Conducteurs d'engins", render: c => (c.conducteurs.length > 0
        ? c.conducteurs.map(d => (
          <div key={d.person.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5em', alignItems: 'baseline', marginBottom: '0.25em' }}>
            <span><Nm p={d.person} /></span>
            <EngineTag engine={d.engine} />
          </div>
        ))
        : <Dash />),
    },
  ];
  if (hasPump) {
    cols.push({
      key: 'pump', title: 'Pompage', render: c => (
        <>
          {c.pompage.length === 0 && c.pompistesSansPoint.length === 0 && <Dash />}
          {c.pompage.map(s => (
            <div key={s.point.id} style={{ marginBottom: '0.25em' }}>
              {showPointLabel(s.point.label) && <div style={{ color: MUTED, fontSize: '0.78em', fontWeight: 800, textTransform: 'uppercase' }}>{s.point.label}</div>}
              <div>{s.pompiste ? <Nm p={s.pompiste} /> : <Muted>À pourvoir</Muted>}</div>
            </div>
          ))}
          {c.pompistesSansPoint.map(pp => (<div key={pp.id}><Muted>Sans point : </Muted><Nm p={pp} /></div>))}
        </>
      ),
    });
  }
  if (hasBure) {
    cols.push({ key: 'bure', title: "Équipe d'extraction", sub: 'BURE N340 · Imiter Est', render: c => (c.bure && c.bure.length > 0 ? lines(c.bure) : <Dash />) });
  }
  if (cpCell?.contrePuits) {
    cols.push({ key: 'cp', title: 'Pompage et extraction contre-puits', sub: cpCell.contrePuits.site, render: c => (c.contrePuits && c.contrePuits.people.length > 0 ? lines(c.contrePuits.people) : <Dash />) });
  }
  if (hasAutres) {
    cols.push({
      key: 'autres', title: 'Autres', render: c => (c.autres.length > 0
        ? c.autres.map(o => (
          <div key={o.id} style={{ marginBottom: '0.2em' }}>
            <div><Nm p={o} /></div>
            <div style={{ color: MUTED, fontSize: '0.78em', fontWeight: 700 }}>{getRoleLabel(o.fonction)}</div>
          </div>
        ))
        : <Dash />),
    });
  }

  const th: React.CSSProperties = { ...cellBase, background: TINT[sector], textAlign: 'center', fontSize: '0.78em', letterSpacing: '0.07em', textTransform: 'uppercase', fontWeight: 900 };

  return (
    // Largeurs automatiques : chaque colonne prend la place que demandent ses noms (jamais coupés ni passés à la ligne),
    // et la police est ajustée pour que l'ensemble tienne dans la page.
    <table style={{ width: '100%', borderCollapse: 'collapse', flex: '1 1 auto' }}>
      <thead>
        <tr>
          <th style={{ ...th, width: '1%', whiteSpace: 'nowrap' }}>Poste</th>
          {cols.map(c => (
            <th key={c.key} style={th}>
              {c.title}
              {c.sub && <div style={{ color: c.key === 'bure' || c.key === 'cp' ? TEAM : MUTED, fontWeight: 800, fontSize: '0.95em', letterSpacing: '0.04em', marginTop: '0.15em' }}>{c.sub}</div>}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {POSTES.map(p => {
          const c = sb.cells[p];
          return (
            <tr key={p}>
              <td style={{ ...cellBase, width: '1%', whiteSpace: 'nowrap', textAlign: 'center', verticalAlign: 'middle', background: '#f8fafc' }}>
                <PosteHead p={p} />
                <div style={{ fontSize: '0.72em', color: MUTED, fontWeight: 700, marginTop: '0.3em' }}>{plural(c.count, 'personne')}</div>
              </td>
              {cols.map(col => (
                <td key={col.key} style={{ ...cellBase, whiteSpace: 'nowrap', textAlign: col.center ? 'center' : 'left' }}>{col.render(c)}</td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
};

/* ───────── Page 5 : Parc Hydromines ───────── */

const ParcPage: React.FC<{ board: Board }> = ({ board }) => {
  const th: React.CSSProperties = { ...cellBase, background: TINT.PARC, textAlign: 'left', fontSize: '0.78em', letterSpacing: '0.07em', textTransform: 'uppercase', fontWeight: 900 };
  const list = (l: PersonLite[], withRole = false) =>
    l.length === 0 ? <span style={{ color: LINE, fontWeight: 800 }}>—</span> : l.map(p => (
      <div key={p.id} style={withRole ? { marginBottom: '0.2em' } : undefined}>
        <div><Nm p={p} /></div>
        {withRole && <div style={{ color: MUTED, fontSize: '0.78em', fontWeight: 700 }}>{getRoleLabel(p.fonction)}{p.sector ? ` · ${p.sector}` : ''}</div>}
      </div>
    ));
  const pcell: React.CSSProperties = { ...cellBase, whiteSpace: 'nowrap' };
  return (
    <table style={{ width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse', flex: '1 1 auto' }}>
      <colgroup>
        <col style={{ width: '11%' }} /><col style={{ width: '17%' }} /><col style={{ width: '16%' }} /><col style={{ width: '16%' }} /><col style={{ width: '16%' }} /><col style={{ width: '24%' }} />
      </colgroup>
      <thead>
        <tr>
          <th style={{ ...th, textAlign: 'center' }}>Poste</th>
          <th style={th}>Mécaniciens</th><th style={th}>Électriciens</th><th style={th}>Chaudronniers</th><th style={th}>Boutefeux</th><th style={th}>Autres (hors secteur)</th>
        </tr>
      </thead>
      <tbody>
        {POSTES.map(p => {
          const c = board.parc[p];
          return (
            <tr key={p}>
              <td style={{ ...cellBase, textAlign: 'center', verticalAlign: 'middle', background: '#f8fafc' }}>
                <PosteHead p={p} />
                <div style={{ fontSize: '0.72em', color: MUTED, fontWeight: 700, marginTop: '0.3em' }}>{plural(c.count, 'personne')}</div>
              </td>
              <td style={pcell}>{list(c.mecaniciens)}</td>
              <td style={pcell}>{list(c.electriciens)}</td>
              <td style={pcell}>{list(c.chaudronniers)}</td>
              <td style={pcell}>{list(c.boutefeux)}</td>
              <td style={pcell}>{list(c.autres, true)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
};

/* ───────── Ensemble des pages ───────── */

export const RotationPrintPages: React.FC<Props> = React.memo(({ board, monday, validatedAt, generatedAt, scope }) => {
  const total = scope === 'overview' ? 1 : 5;
  const common = { monday, validatedAt, generatedAt, total };
  return (
    <>
      <PageFrame {...common} page={1} title="Rotation des postes — vue d'ensemble" base={12.5} grow={1.45}>
        <OverviewPage board={board} />
      </PageFrame>
      {scope === 'full' && (
        <>
          <PageFrame {...common} page={2} title="Imiter 1 — rotation des postes" base={13.5} grow={1.3}><SectorPage board={board} sector="Imiter 1" /></PageFrame>
          <PageFrame {...common} page={3} title="Imiter 2 — rotation des postes" base={13.5} grow={1.3}><SectorPage board={board} sector="Imiter 2" /></PageFrame>
          <PageFrame {...common} page={4} title="Imiter Est — rotation des postes" base={13.5} grow={1.3}><SectorPage board={board} sector="Imiter Est" /></PageFrame>
          <PageFrame {...common} page={5} title="Parc Hydromines — rotation des postes" base={15} grow={1.25}><ParcPage board={board} /></PageFrame>
        </>
      )}
    </>
  );
});
RotationPrintPages.displayName = 'RotationPrintPages';

export { personName };
