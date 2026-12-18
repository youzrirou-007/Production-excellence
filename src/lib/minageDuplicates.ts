/**
 * UN CHANTIER = UNE SEULE LIGNE DE MINAGE PAR POSTE — ma décision (Yahya) :
 * « on peut avoir du boulonnage avec une opération de minage, mais jamais deux lignes de minage sur un seul chantier
 * (c'est impossible logiquement) ». Une galerie n'a qu'une volée par poste : une 2e ligne de minage sur le même
 * chantier dans le même poste est donc refusée (au choix du chantier, à l'enregistrement du planning, au scellement).
 * Le boulonnage (travaux annexes) n'est pas dans le minage : il n'est pas concerné. Une ligne sans chantier n'est jamais
 * un doublon.
 */
import { rawRealMeters } from './meterageGate';


/**
 * Chantier d'une ligne de minage. Registre : le RÉEL seul (une ligne remise sur « (Choisir le chantier) » est vide, même si
 * le planning prévoyait un chantier — c'est ce que l'écran et les autres contrôles du scellement lisent). Ligne sans
 * partie réel (planning à plat, ancien format) : son chantier, sinon celui du plan.
 */
export function minageChantierOf(row: any): string {
  if (!row) return '';
  if (row.reel) return String(row.reel.chantierId || '').trim();
  return String(row.chantierId || row.plan?.chantierId || '').trim();
}

/** Le chantier est-il déjà pris par une AUTRE ligne de minage de ce poste ? */
export function isChantierTakenInPoste(rows: any[], chantierId: string, exceptIndex: number): boolean {
  const id = String(chantierId || '').trim();
  if (!id) return false;
  return (rows || []).some((r, i) => i !== exceptIndex && minageChantierOf(r) === id);
}

/** Lignes en double d'un poste : la 2e ligne d'un chantier et les suivantes, avec le numéro de la 1re (index 0). */
export function duplicateMinageLines(rows: any[]): { index: number; firstIndex: number; chantierId: string }[] {
  const first = new Map<string, number>();
  const out: { index: number; firstIndex: number; chantierId: string }[] = [];
  (rows || []).forEach((r, index) => {
    const id = minageChantierOf(r);
    if (!id) return;
    const f = first.get(id);
    if (f === undefined) first.set(id, index);
    else out.push({ index, firstIndex: f, chantierId: id });
  });
  return out;
}

/**
 * Règle n°11 — ma décision (Yahya) : « bloque les lignes sans chantier ». Une ligne de minage du REGISTRE sans chantier
 * réel mais avec des chiffres (volées, mètres, explosifs, trous) ou une équipe (mineur, aide), ou cochée volée ratée,
 * est refusée au scellement : il faut choisir le chantier ou vider la ligne. Une ligne vide (ajoutée puis laissée) passe.
 * Une ligne de planning à plat (sans partie réel) n'est pas concernée.
 */
export function isMinageLineWithoutChantier(row: any): boolean {
  const reel = row?.reel;
  if (!reel || String(reel.chantierId || '').trim()) return false;
  const pos = (v: any) => Number(v) > 0;
  return pos(reel.realRounds) || pos(rawRealMeters(row)) || pos(reel.anfo) || pos(reel.tovex)
    || pos(reel.amorces) || pos(reel.ammorces) || pos(reel.realHoles) || pos(reel.chargedHoles)
    || !!String(reel.minerMatricule || '').trim() || !!String(reel.assistantMatricule || '').trim()
    || reel.volee_ratee === true;
}
