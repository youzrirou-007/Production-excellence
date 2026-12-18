/**
 * PAGE « CREUSEMENTS DIVERS » — calcul d'un mois (période de clôture).
 *
 * Ma décision (Yahya) : un creusement divers (DF, niche, recoupe…) est payé AU DEVIS, jamais au mètre. Cette page
 * montre donc ce qu'il coûte en postes, en volées et en explosifs, chantier par chantier, en attendant le devis.
 *
 * Règles :
 *  - seules les lignes de minage de type « Creusement divers » comptent (porte du métrage, `isCreusementDivers`) : le
 *    type est lu sur la ligne, jamais sur le chantier. Un même chantier peut avoir aussi des lignes d'Avancement : elles
 *    restent au mètre, ne sont pas comptées ici, et leur nombre est seulement signalé (`otherTypeRows`) ;
 *  - un POSTE = un couple (jour, poste) sur un chantier : deux lignes du même chantier dans le même poste = 1 poste ;
 *  - une volée ratée (V.R) reste une V.R : 0 volée tirée, explosifs tels que saisis ;
 *  - l'écart ANFO se calcule comme l'Espace DT : ANFO réel et théorique sur les SEULES lignes qui ont un théorique
 *    (`theoOf` renvoie null sinon) ; les volées sans théorique sont comptées à part (`unknownRounds`) ;
 *  - seuls les registres scellés comptent ; la période [start, end] est incluse (dates AAAA-MM-JJ).
 *
 * Aucune lecture de mètres ici.
 */
import { isCreusementDivers } from './meterageGate';
import { isSealedRegister } from './registerStatus';
import { findChantierForRow } from './chantierProgress';
import { recordSectorOf } from './sectorAggregates';
import { barOfRow } from './operationTypes';
import { minageChantierOf } from './minageDuplicates';

export const DF_POSTE_KEYS = ['poste1', 'poste2', 'poste3'] as const;

export interface DfDay { date: string; postes: string[]; rounds: number; failed: number }
export interface DfPerson { matricule: string; name: string; postes: number }

export interface DfTotals {
  postes: number;
  rows: number;
  rounds: number;
  failed: number;
  anfo: number;
  tovex: number;
  amorces: number;
  /** ANFO réel des seules lignes qui ont un théorique. */
  knownAnfo: number;
  theoAnfo: number;
  /** Volées (ou V.R) sans théorique connu : hors de l'écart. */
  unknownRounds: number;
}

export interface DfChantier extends DfTotals {
  key: string;
  chantierId: string;
  name: string;
  sector: string;
  firstDate: string;
  lastDate: string;
  daysWorked: number;
  days: DfDay[];
  miners: DfPerson[];
  chiefs: DfPerson[];
  /** Nombre de lignes par barre. */
  bars: Record<string, number>;
  /** Lignes d'un AUTRE type sur ce chantier dans la période (comptées au mètre ailleurs). */
  otherTypeRows: number;
}

export interface DfMonth { chantiers: DfChantier[]; totals: DfTotals }

export interface BuildDfMonthInput {
  docs: any[];
  chantiers: any[];
  start: string;
  end: string;
  theoOf: (row: any) => number | null;
}

const num = (v: any): number => {
  const n = Number(v);
  return isFinite(n) ? n : 0;
};
const round6 = (v: number): number => Math.round(v * 1e6) / 1e6;

const emptyTotals = (): DfTotals => ({
  postes: 0, rows: 0, rounds: 0, failed: 0, anfo: 0, tovex: 0, amorces: 0, knownAnfo: 0, theoAnfo: 0, unknownRounds: 0,
});

interface Acc extends DfTotals {
  key: string; chantierId: string; name: string; sector: string;
  postesSet: Set<string>;
  daysMap: Map<string, DfDay>;
  miners: Map<string, { name: string; postes: Set<string> }>;
  chiefs: Map<string, { name: string; postes: Set<string> }>;
  bars: Record<string, number>;
  otherTypeRows: number;
}

/** Écart en % du réel sur le théorique ; null sans théorique. */
export function ecartPct(known: number, theo: number): number | null {
  if (!(theo > 0)) return null;
  return round6(((known - theo) / theo) * 100);
}

const addPerson = (map: Acc['miners'], matricule: any, name: any, posteKey: string) => {
  const id = String(matricule ?? '').trim() || String(name ?? '').trim();
  if (!id) return;
  const p = map.get(id) || { name: String(name || '').trim() || id, postes: new Set<string>() };
  p.postes.add(posteKey);
  map.set(id, p);
};

const toPeople = (map: Acc['miners']): DfPerson[] =>
  Array.from(map.entries())
    .map(([matricule, p]) => ({ matricule, name: p.name, postes: p.postes.size }))
    .sort((a, b) => b.postes - a.postes || a.name.localeCompare(b.name, 'fr'));

export function buildDfMonth({ docs, chantiers, start, end, theoOf }: BuildDfMonthInput): DfMonth {
  const accs = new Map<string, Acc>();
  // Lignes d'autre type, par chantier : comptées pour tous les chantiers, gardées seulement pour ceux qui ont des DF.
  const otherByKey = new Map<string, number>();

  const resolve = (row: any, date: string) => {
    const plan = row?.plan || {};
    const reel = row?.reel || {};
    // Chantier RÉEL seul (une ligne vidée au registre n'est jamais donnée au chantier du planning) ; ligne à plat : son chantier
    const rawId: string = minageChantierOf(row);
    const names = row?.reel ? [row?.chantierName, reel.chantierName] : [row?.chantierName, plan.chantierName];
    const c: any = findChantierForRow(chantiers || [], rawId, names, date);
    const name: string = c?.name || reel.chantierName || (row?.reel ? '' : plan.chantierName) || row?.chantierName || 'Chantier inconnu';
    return { key: c?.id || rawId || name, chantierId: c?.id || rawId, name, sector: c?.sector || recordSectorOf(row, chantiers || []) || '—' };
  };

  (docs || []).forEach((d: any) => {
    if (!d || !isSealedRegister(d)) return;
    const date = String(d.date || d.id || '').substring(0, 10);
    if (!date || (start && date < start) || (end && date > end)) return;

    DF_POSTE_KEYS.forEach((pk) => {
      const rows: any[] = d.postes?.[pk]?.minage || [];
      rows.forEach((r: any) => {
        if (!r) return;
        // Ligne sans chantier réel (vidée au registre) : rien à compter, même si le planning prévoyait un chantier (règle n°11)
        if (!minageChantierOf(r) && !String(r.reel?.chantierName || r.chantierName || '').trim()) return;
        const ch = resolve(r, date);
        if (!isCreusementDivers(r)) {
          otherByKey.set(ch.key, (otherByKey.get(ch.key) || 0) + 1);
          return;
        }
        const reel = r.reel || r;
        let a = accs.get(ch.key);
        if (!a) {
          a = { ...emptyTotals(), ...ch, postesSet: new Set(), daysMap: new Map(), miners: new Map(), chiefs: new Map(), bars: {}, otherTypeRows: 0 };
          accs.set(ch.key, a);
        }
        const failed = reel.volee_ratee === true;
        const rounds = num(reel.realRounds ?? reel.rounds);
        const posteKey = `${date}|${pk}`;

        a.rows += 1;
        a.postesSet.add(posteKey);
        a.rounds += rounds;
        if (failed) a.failed += 1;
        a.anfo += num(reel.anfo);
        a.tovex += num(reel.tovex);
        a.amorces += num(reel.amorces ?? reel.ammorces); // ancien nom du champ sur les vieux registres

        const theo = theoOf(r);
        if (theo === null) a.unknownRounds += rounds || (failed ? 1 : 0);
        else { a.theoAnfo += theo; a.knownAnfo += num(reel.anfo); }

        const day = a.daysMap.get(date) || { date, postes: [], rounds: 0, failed: 0 };
        if (!day.postes.includes(pk)) day.postes.push(pk);
        day.rounds += rounds;
        if (failed) day.failed += 1;
        a.daysMap.set(date, day);

        addPerson(a.miners, reel.minerMatricule, reel.minerName, posteKey);
        addPerson(a.chiefs, reel.chiefMatricule, reel.chiefName, posteKey);

        const bar = barOfRow(r);
        if (bar) a.bars[bar] = (a.bars[bar] || 0) + 1;
      });
    });
  });

  const list: DfChantier[] = Array.from(accs.values()).map((a) => {
    const days = Array.from(a.daysMap.values())
      .map(x => ({ ...x, postes: [...x.postes].sort() }))
      .sort((x, y) => x.date.localeCompare(y.date));
    return {
      key: a.key, chantierId: a.chantierId, name: a.name, sector: a.sector,
      postes: a.postesSet.size, rows: a.rows, rounds: round6(a.rounds), failed: a.failed,
      anfo: round6(a.anfo), tovex: round6(a.tovex), amorces: round6(a.amorces),
      knownAnfo: round6(a.knownAnfo), theoAnfo: round6(a.theoAnfo), unknownRounds: round6(a.unknownRounds),
      firstDate: days[0]?.date || '', lastDate: days[days.length - 1]?.date || '',
      daysWorked: days.length, days,
      miners: toPeople(a.miners), chiefs: toPeople(a.chiefs),
      bars: a.bars,
      otherTypeRows: otherByKey.get(a.key) || 0,
    };
  }).sort((x, y) => y.postes - x.postes || x.name.localeCompare(y.name, 'fr'));

  const totals = emptyTotals();
  list.forEach((c) => {
    (Object.keys(totals) as (keyof DfTotals)[]).forEach((k) => { totals[k] = round6(totals[k] + c[k]); });
  });

  return { chantiers: list, totals };
}
