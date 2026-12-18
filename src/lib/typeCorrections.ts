/**
 * CORRECTION DES TYPES D'AVANCEMENT — fautes de saisie du suivi Excel SMI, ma décision (Yahya) :
 *  - « 1143 Recoupe Niche 1 » et « 1143 Recoupe Niche 2 » sont des ACCÈS vers les niches : Avancement partout ;
 *  - « Niche 570 » est un CREUSEMENT DIVERS partout (une ligne en Avancement était une faute de saisie).
 *
 * Ce fichier ne fait que PRÉPARER la correction (aucune écriture) : chaque ligne de minage de ces chantiers qui n'a pas
 * le bon type reçoit le bon type (plan et réel), et chaque chantier ne garde que son type. Les mètres ne sont pas
 * touchés ici : une ligne qui devient « Creusement divers » avec des mètres les voit reportés ensuite par
 * `planDfMeterTransfer` (même règle que le premier report), sans changer les totaux.
 * L'écriture est faite une seule fois par `typeCorrectionMigration.ts`.
 */
import type { AdvanceType } from './operationTypes';
import { advanceTypeOfRow, readAdvanceType } from './operationTypes';
import { DF_TRANSFER_POSTES, type DfPosteKey } from './smiImport/dfMeterTransfer';

export interface TypeCorrectionRule { chantierId: string; name: string; type: AdvanceType }

export const TYPE_CORRECTIONS: readonly TypeCorrectionRule[] = [
  { chantierId: 'smi-1143-recoupe-niche-1', name: '1143 Recoupe Niche 1', type: 'Avancement' },
  { chantierId: 'smi-1143-recoupe-niche-2', name: '1143 Recoupe Niche 2', type: 'Avancement' },
  { chantierId: 'smi-niche-570', name: 'Niche 570', type: 'Creusement divers' },
];

export interface TypeCorrectionLine {
  docId: string; date: string; poste: DfPosteKey; index: number; chantier: string; from: AdvanceType; to: AdvanceType;
}

export interface TypeCorrectionPlan {
  lines: TypeCorrectionLine[];
  /** Copie des registres avec les types corrigés (les registres reçus ne sont jamais modifiés). */
  docsAfter: any[];
  chantierUpdates: { id: string; advanceTypes: AdvanceType[] }[];
}

/** Règle d'un chantier : par identifiant, sinon par nom exact (base où l'identifiant serait différent). */
function ruleIndex(chantiers: any[]): Map<string, TypeCorrectionRule> {
  const byId = new Map<string, TypeCorrectionRule>();
  TYPE_CORRECTIONS.forEach((rule) => {
    byId.set(rule.chantierId, rule);
    (chantiers || []).filter(c => c && String(c.name || '').trim() === rule.name).forEach(c => byId.set(String(c.id), rule));
  });
  return byId;
}

export function planTypeCorrections(docs: any[], chantiers: any[]): TypeCorrectionPlan {
  const rules = ruleIndex(chantiers);
  const lines: TypeCorrectionLine[] = [];

  const docsAfter = (docs || []).map((d: any) => {
    if (!d?.postes) return d;
    let copy: any = null;
    DF_TRANSFER_POSTES.forEach((pk) => {
      const minage: any[] = d.postes?.[pk]?.minage;
      if (!Array.isArray(minage)) return;
      minage.forEach((r: any, index: number) => {
        if (!r) return;
        const cid = String(r.reel?.chantierId || r.plan?.chantierId || r.chantierId || '');
        const rule = rules.get(cid);
        if (!rule) return;
        // Le réel ET le plan doivent porter le bon type (une ligne à moitié corrigée à la main est reprise)
        const from = advanceTypeOfRow(r);
        const planType: AdvanceType | null = r.plan?.advanceType ? readAdvanceType({ advanceType: r.plan.advanceType }) : null;
        const planWrong = planType !== null && (planType !== rule.type || r.plan.advanceType !== rule.type);
        if (from === rule.type && !planWrong) return;
        if (!copy) copy = JSON.parse(JSON.stringify(d));
        const target = copy.postes[pk].minage[index];
        if (target.reel) target.reel.advanceType = rule.type;
        if (target.plan) target.plan.advanceType = rule.type;
        if (!target.reel && !target.plan) target.advanceType = rule.type;
        lines.push({ docId: String(d.id), date: String(d.date || d.id || '').substring(0, 10), poste: pk, index, chantier: rule.name, from: from === rule.type && planWrong && planType ? planType : from, to: rule.type });
      });
    });
    return copy || d;
  });

  const chantierUpdates: { id: string; advanceTypes: AdvanceType[] }[] = [];
  (chantiers || []).forEach((c: any) => {
    const rule = rules.get(String(c?.id));
    if (!rule) return;
    const now = Array.isArray(c.advanceTypes) ? c.advanceTypes : null;
    if (now && now.length === 1 && now[0] === rule.type) return;
    chantierUpdates.push({ id: String(c.id), advanceTypes: [rule.type] });
  });
  chantierUpdates.sort((a, b) => TYPE_CORRECTIONS.findIndex(r => r.chantierId === a.id) - TYPE_CORRECTIONS.findIndex(r => r.chantierId === b.id));

  lines.sort((a, b) => a.docId.localeCompare(b.docId) || a.poste.localeCompare(b.poste) || a.index - b.index);
  return { lines, docsAfter, chantierUpdates };
}
