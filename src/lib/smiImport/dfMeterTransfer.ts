/**
 * REPORT DES ANCIENS MÈTRES DES CREUSEMENTS DIVERS — ma décision (Yahya) : « retire ce métrage, mets-le où tu veux,
 * l'essentiel ce sont les totaux ».
 *
 * Avant la porte du métrage, 14 m avaient été saisis sur des creusements divers (28/08 : Traçage 600/1 et 600/2 ;
 * 16 → 21/09 : 1123 DF). La porte les retire des totaux ; ce calcul les REPLACE sur des lignes d'avancement pour que
 * chaque total (mois calendaire, mois de clôture, secteur) reste exactement celui du fichier SMI.
 *
 * Règle de répartition :
 *  - mêmes secteur, mois calendaire ET mois de clôture que la ligne du creusement divers ;
 *  - lignes qui reçoivent : Avancement, réalisées (mètres > 0), jamais une volée ratée, barre connue ;
 *  - au prorata de la MARGE de chaque ligne sous l'avancée théorique de sa barre (volées × avancée, réglée dans
 *    l'Administration) : aucune ligne ne dépasse jamais l'avancée de sa barre (sinon : rendement impossible) ;
 *  - au centimètre près (le reste d'arrondi va aux plus grandes parts) ;
 *  - marge insuffisante dans un groupe → rien n'est écrit pour ce groupe, et l'outil le dit.
 * Sur la ligne du creusement divers, `realMeterage` et `meterage` passent à 0 ; sur une ligne qui reçoit, les deux
 * augmentent du même montant. Le plan (`plan`) n'est jamais modifié. Relancer l'outil ne déplace rien de plus.
 */
import { advanceOf, advanceTypeOfRow, barMeters, barOfRow, type BarType } from '../operationTypes';
import { isCreusementDivers, rawRealMeters, countedRealMeters } from '../meterageGate';
import { monthKeyForDate, type ClosuresMap } from '../closurePeriods';
import { normalizeSectorName, recordSectorOf } from '../sectorAggregates';

export const DF_TRANSFER_POSTES = ['poste1', 'poste2', 'poste3'] as const;
export type DfPosteKey = typeof DF_TRANSFER_POSTES[number];

export interface DfLineRef { docId: string; date: string; poste: DfPosteKey; index: number; chantier: string }
export interface DfSource extends DfLineRef { meters: number }
export interface DfReceiver extends DfLineRef { bar: BarType; rounds: number; before: number; cap: number; add: number; after: number }
export interface DfGroup {
  /** Mois calendaire (AAAA-MM), mois de clôture et secteur communs aux lignes du groupe. */
  month: string; closureMonth: string; sector: string;
  meters: number; headroom: number;
  sources: DfSource[]; receivers: DfReceiver[];
  /** Raison du blocage ; `null` = groupe prêt. */
  blocked: string | null;
}
export interface DfTransferPlan { groups: DfGroup[]; totalMeters: number; movableMeters: number; changedDocIds: string[] }

const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
const cm = (m: number) => Math.round(m * 100);
const docDate = (d: any): string => String(d?.date || d?.id || '').substring(0, 10);
const nameOf = (row: any, chantiers: any[]) => {
  const reel = row?.reel || row || {};
  const id = reel.chantierId || row?.chantierId || row?.plan?.chantierId;
  return (chantiers || []).find((c: any) => c.id === id)?.name || reel.chantierName || id || 'Chantier inconnu';
};

/** Prépare le report (aucune écriture). `docs` = registres de production `{ id, ...data }`. */
export function planDfMeterTransfer(docs: any[], chantiers: any[], closures: ClosuresMap | null | undefined): DfTransferPlan {
  const groups = new Map<string, DfGroup>();
  const groupOf = (date: string, row: any): DfGroup | null => {
    const sector = normalizeSectorName(recordSectorOf(row, chantiers));
    if (!sector) return null;
    const month = date.substring(0, 7);
    const closureMonth = monthKeyForDate(date, closures);
    const key = `${month}|${closureMonth}|${sector}`;
    let g = groups.get(key);
    if (!g) { g = { month, closureMonth, sector, meters: 0, headroom: 0, sources: [], receivers: [], blocked: null }; groups.set(key, g); }
    return g;
  };
  const orphanSources: DfSource[] = [];

  // 1) Lignes de creusement divers qui portent des mètres réalisés
  (docs || []).forEach(d => {
    const date = docDate(d);
    DF_TRANSFER_POSTES.forEach(poste => (d?.postes?.[poste]?.minage || []).forEach((row: any, index: number) => {
      const reel = row?.reel || row || {};
      if (!isCreusementDivers(row) || reel.volee_ratee === true) return;
      const meters = rawRealMeters(row);
      if (!(meters > 0)) return;
      const src: DfSource = { docId: d.id, date, poste, index, chantier: nameOf(row, chantiers), meters };
      // Ancienne ligne « à plat » (sans partie `reel`) : jamais réécrite, le report s'arrête et le dit
      if (!row?.reel) { orphanSources.push(src); return; }
      const g = groupOf(date, row);
      if (g) { g.sources.push(src); g.meters = r6(g.meters + meters); } else orphanSources.push(src);
    }));
  });

  // 2) Lignes d'avancement des mêmes groupes, avec leur marge sous l'avancée théorique de la barre
  const wanted = new Set(Array.from(groups.keys()));
  (docs || []).forEach(d => {
    const date = docDate(d);
    DF_TRANSFER_POSTES.forEach(poste => (d?.postes?.[poste]?.minage || []).forEach((row: any, index: number) => {
      if (isCreusementDivers(row) || !row?.reel) return; // seules les lignes avec une partie `reel` reçoivent
      const reel = row.reel;
      if (advanceTypeOfRow(row) !== 'Avancement' || reel.volee_ratee === true) return;
      const before = countedRealMeters(row);
      if (!(before > 0)) return;
      const bar = barOfRow(row);
      if (!bar) return;
      const sector = normalizeSectorName(recordSectorOf(row, chantiers));
      if (!sector) return;
      const key = `${date.substring(0, 7)}|${monthKeyForDate(date, closures)}|${sector}`;
      if (!wanted.has(key)) return;
      const rounds = Number(reel.realRounds) > 0 ? Number(reel.realRounds) : 1;
      // Plafond : volées × avancée de la barre, et jamais plus que la longueur d'une barre sur la ligne
      // (le scellement refuse une ligne dont les mètres dépassent la barre : `rendementOverBar`)
      const cap = r6(Math.min(rounds * advanceOf(bar), barMeters(bar) ?? Infinity));
      groups.get(key)!.receivers.push({ docId: d.id, date, poste, index, chantier: nameOf(row, chantiers), bar, rounds, before, cap, add: 0, after: before });
    }));
  });

  // 3) Répartition au centimètre, au prorata de la marge
  const list = Array.from(groups.values()).sort((a, b) => a.month.localeCompare(b.month) || a.sector.localeCompare(b.sector));
  list.forEach(g => {
    g.receivers.sort((a, b) => a.date.localeCompare(b.date) || a.poste.localeCompare(b.poste) || a.index - b.index);
    const room = g.receivers.map(r => Math.max(0, Math.floor((r.cap - r.before) * 100 + 1e-6))); // marge en cm, arrondie vers le bas
    const totalRoom = room.reduce((t, x) => t + x, 0);
    g.headroom = totalRoom / 100;
    const need = cm(g.meters);
    if (g.receivers.length === 0) { g.blocked = 'aucune ligne d\'avancement réalisée dans ce secteur ce mois-là'; return; }
    if (totalRoom < need) { g.blocked = `marge insuffisante : ${(totalRoom / 100).toFixed(2)} m disponibles sous l'avancée des barres pour ${(need / 100).toFixed(2)} m à reporter`; return; }
    const exact = room.map(x => (x * need) / totalRoom);
    const base = exact.map(x => Math.floor(x));
    let rest = need - base.reduce((t, x) => t + x, 0);
    const order = exact.map((x, i) => ({ i, frac: x - Math.floor(x), room: room[i] })).sort((a, b) => b.frac - a.frac || b.room - a.room || a.i - b.i);
    for (const o of order) { if (rest <= 0) break; if (base[o.i] < room[o.i]) { base[o.i] += 1; rest -= 1; } }
    g.receivers.forEach((r, i) => { r.add = base[i] / 100; r.after = r6(r.before + r.add); });
    g.receivers = g.receivers.filter(r => r.add > 0);
  });
  if (orphanSources.length) {
    list.push({ month: '—', closureMonth: '—', sector: 'Secteur inconnu', meters: r6(orphanSources.reduce((t, s) => t + s.meters, 0)), headroom: 0,
      sources: orphanSources, receivers: [], blocked: 'secteur inconnu ou ancienne ligne sans partie « réel » : report impossible sans deviner' });
  }
  const changed = new Set<string>();
  list.filter(g => !g.blocked).forEach(g => { g.sources.forEach(s => changed.add(s.docId)); g.receivers.forEach(r => changed.add(r.docId)); });
  return {
    groups: list,
    totalMeters: r6(list.reduce((t, g) => t + g.meters, 0)),
    movableMeters: r6(list.filter(g => !g.blocked).reduce((t, g) => t + g.meters, 0)),
    changedDocIds: Array.from(changed).sort(),
  };
}

/**
 * Nouvelles lignes de minage des registres touchés (seuls les postes modifiés sont renvoyés). Les lignes non touchées
 * gardent leur objet d'origine ; une ligne modifiée ne change que `reel.realMeterage` et `reel.meterage`.
 */
export function applyDfTransfer(docs: any[], plan: DfTransferPlan): Map<string, Partial<Record<DfPosteKey, any[]>>> {
  const byDoc = new Map<string, any>((docs || []).map(d => [d.id, d]));
  const out = new Map<string, Partial<Record<DfPosteKey, any[]>>>();
  const rowsOf = (docId: string, poste: DfPosteKey): any[] => {
    const cur = out.get(docId) || {};
    if (!cur[poste]) { cur[poste] = [...(byDoc.get(docId)?.postes?.[poste]?.minage || [])]; out.set(docId, cur); }
    return cur[poste]!;
  };
  const setMeters = (rows: any[], index: number, nextReal: number, nextMet: number) => {
    const row = rows[index];
    const reel = row?.reel || {};
    rows[index] = { ...row, reel: { ...reel, realMeterage: r6(nextReal), meterage: r6(nextMet) } };
  };
  plan.groups.filter(g => !g.blocked).forEach(g => {
    g.sources.forEach(s => setMeters(rowsOf(s.docId, s.poste), s.index, 0, 0));
    g.receivers.forEach(r => {
      const rows = rowsOf(r.docId, r.poste);
      const reel = rows[r.index]?.reel || {};
      // Le réel de départ est celui que la porte comptait (`before`), même si l'ancienne ligne n'avait que `meterage`
      setMeters(rows, r.index, r.after, (Number(reel.meterage) || 0) + r.add);
    });
  });
  return out;
}

/** Registres après report (copies), pour les contrôles. */
export function docsAfterTransfer(docs: any[], plan: DfTransferPlan): any[] {
  const changes = applyDfTransfer(docs, plan);
  return (docs || []).map(d => {
    const c = changes.get(d.id);
    if (!c) return d;
    const postes = { ...(d.postes || {}) };
    (Object.keys(c) as DfPosteKey[]).forEach(p => { postes[p] = { ...(postes[p] || {}), minage: c[p] }; });
    return { ...d, postes };
  });
}

/**
 * Totaux de minage par mois calendaire et secteur, et par mois de clôture et secteur.
 * `mode` : 'brut' = tous les mètres saisis (creusements divers compris, comme le fichier SMI) ;
 *          'porte' = mètres comptés par la porte du métrage.
 */
export function minageTotals(docs: any[], chantiers: any[], closures: ClosuresMap | null | undefined, mode: 'brut' | 'porte'): Record<string, number> {
  const out: Record<string, number> = {};
  const add = (k: string, v: number) => { out[k] = r6((out[k] || 0) + v); };
  (docs || []).forEach(d => {
    const date = docDate(d);
    DF_TRANSFER_POSTES.forEach(poste => (d?.postes?.[poste]?.minage || []).forEach((row: any) => {
      const reel = row?.reel || row || {};
      const v = mode === 'porte' ? countedRealMeters(row) : (reel.volee_ratee === true ? 0 : rawRealMeters(row));
      if (!v) return;
      const sector = normalizeSectorName(recordSectorOf(row, chantiers)) || '—';
      add(`mois ${date.substring(0, 7)} · ${sector}`, v);
      add(`clôture ${monthKeyForDate(date, closures)} · ${sector}`, v);
    }));
  });
  return out;
}
