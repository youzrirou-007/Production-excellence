/**
 * Champs « types d'avancement, section, sondages T28 » du formulaire de chantier (création et modification).
 * Règles (plan, tâche 5) :
 *  - au moins un type d'avancement pour un chantier de minage ; `[]` seulement pour un chantier de travaux annexes ;
 *  - section par défaut 4, 9 ou 12 m² (préremplit les lignes de minage) ou aucune ;
 *  - sondages T28 : nom proposé 1, 2, 3…, cible facultative, statut CALCULÉ depuis les registres scellés,
 *    bouton « Rouvrir » (la fin de sondage déjà scellée ne compte plus).
 */
import React from 'react';
import { ADVANCE_TYPES, type AdvanceType, type ChantierSondage, type SectionM2, allSections, sectionLabel, NO_SECTION } from '../../lib/operationTypes';
import { sondageMetersOf, sondageStatus } from '../../lib/annexReport';
import { toFixedFr } from '../../lib/formatNumber';

export interface ChantierTypeValue {
  section: SectionM2 | null;
  advanceTypes: AdvanceType[];
  /** Chantier de travaux annexes seulement (aucun type d'avancement). */
  annexOnly: boolean;
}

const LABEL = 'text-[9px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 block';

export const ChantierTypeFields: React.FC<{ value: ChantierTypeValue; onChange: (v: Partial<ChantierTypeValue>) => void }> = ({ value, onChange }) => (
  <div className="space-y-3">
    <div>
      <label className={LABEL}>Section par défaut</label>
      <select
        value={value.section === null ? '' : String(value.section)}
        onChange={e => onChange({ section: e.target.value === '' ? null : (Number(e.target.value) as SectionM2) })}
        className="w-full bg-slate-50 hover:bg-slate-100/50 border border-gray-200 focus:border-[#C9962E] rounded-xl px-3 py-3 text-xs font-extrabold uppercase outline-none cursor-pointer transition-all"
      >
        {[...allSections(), ...(value.section !== null && value.section !== NO_SECTION && !allSections().includes(value.section) ? [value.section] : [])].map(s => <option key={s} value={String(s)}>{sectionLabel(s)}</option>)}
        <option value="">Aucune</option>
      </select>
    </div>
    <div>
      <label className={LABEL}>Types d'avancement</label>
      <div className="flex flex-wrap gap-2">
        {ADVANCE_TYPES.map(t => {
          const on = value.advanceTypes.includes(t);
          return (
            <label key={t} className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${value.annexOnly ? 'opacity-40' : on ? 'bg-[#FCF3E3] border-[#E2C675] text-[#5B4A2A]' : 'bg-slate-50 border-gray-200 text-slate-500'}`}>
              <input type="checkbox" disabled={value.annexOnly} checked={on && !value.annexOnly}
                onChange={() => onChange({ advanceTypes: on ? value.advanceTypes.filter(x => x !== t) : [...value.advanceTypes, t] })} />
              {t}
            </label>
          );
        })}
      </div>
      <label className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 cursor-pointer">
        <input type="checkbox" checked={value.annexOnly} onChange={e => onChange({ annexOnly: e.target.checked })} />
        Chantier de travaux annexes seulement (sans minage)
      </label>
    </div>
  </div>
);

/** Message d'erreur si les types ne sont pas valides, sinon null. */
export const chantierTypeError = (v: ChantierTypeValue): string | null =>
  !v.annexOnly && v.advanceTypes.length === 0 ? "Choisissez au moins un type d'avancement (ou cochez « travaux annexes seulement »)." : null;

export const SondagesEditor: React.FC<{
  sondages: ChantierSondage[];
  onChange: (s: ChantierSondage[]) => void;
  chantierId: string;
  /** Registres scellés (statut et mètres réalisés calculés). */
  sealedRegisters: any[];
  todayStr: string;
}> = ({ sondages, onChange, chantierId, sealedRegisters, todayStr }) => {
  const nextName = String(sondages.reduce((m, s) => Math.max(m, Number(s.name) || 0), 0) + 1);
  return (
    <div className="space-y-2">
      <label className={LABEL}>Sondages T28</label>
      {sondages.length === 0 && <p className="text-[11px] text-slate-500 font-semibold">Aucun sondage.</p>}
      {sondages.map((s, i) => {
        const done = sondageMetersOf(s.id, sealedRegisters);
        const status = sondageStatus(s, sealedRegisters);
        return (
          <div key={s.id} className="grid grid-cols-12 gap-2 items-center bg-slate-50 border border-gray-200 rounded-xl px-3 py-2">
            <input className="col-span-2 bg-white border border-gray-200 rounded-lg px-2 py-1.5 text-xs font-extrabold text-center" value={s.name}
              onChange={e => onChange(sondages.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} aria-label="Nom du sondage" />
            <span className="col-span-7 text-[11px] font-semibold text-slate-600">
              Réalisé {toFixedFr(done, 1)} m
            </span>
            <span className={`col-span-2 text-[10px] font-black uppercase ${status === 'termine' ? 'text-emerald-700' : 'text-amber-700'}`}>{status === 'termine' ? 'Terminé' : 'En cours'}</span>
            {status === 'termine'
              ? <button type="button" className="col-span-1 text-[10px] font-bold text-slate-600 underline" onClick={() => onChange(sondages.map((x, j) => (j === i ? { ...x, reopenedAt: todayStr } : x)))}>Rouvrir</button>
              : <span className="col-span-1" />}
          </div>
        );
      })}
      <button type="button" className="text-[11px] font-black text-[#7C6A3E] underline"
        onClick={() => onChange([...sondages, { id: `${chantierId || 'nouveau'}-sondage-${Date.now().toString(36)}`, name: nextName, target: null, reopenedAt: null }])}>
        + Ajouter le sondage {nextName}
      </button>
    </div>
  );
};
