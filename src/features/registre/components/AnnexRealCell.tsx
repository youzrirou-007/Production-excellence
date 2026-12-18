/**
 * Cellule « Réalisé » d'une ligne de travaux annexes du Registre : les champs dépendent du type.
 *  - Boulonnage / Soutènement : boulons posés, trous des boulons, grillage (m², nombre entier ; Soutènement) (anc. : m², au dixième) ;
 *    FAIT / NON FAIT est écrit au scellement (au moins un boulon ou du grillage = FAIT) ;
 *  - Sondage T28 : sondage du chantier, mètres réalisés, fin du sondage, sondage raté (0 m) ;
 *  - Trou d'ancrage : trous, barre, longueur + Fait / Non fait ;
 *  - Mise à disposition : objet, heures + Fait / Non fait ;
 *  - Relevage et rectification : pétards, amorces, Tovex, ANFO + Fait / Non fait ;
 *  - type ajouté : heures, remarque + Fait / Non fait.
 */
import React from 'react';
import { ALL_BARS, parseBar, type ChantierSondage } from '../../../lib/operationTypes';
import { isBoltAnnex, needsDoneChoice } from '../../../lib/annexRegisterRow';
import { barLabelOf } from '../../../lib/yieldClassification';

const INPUT = 'text-center text-[11px] font-black bg-white border border-slate-200 rounded outline-none text-emerald-950 font-mono px-1 py-0.5 focus:border-emerald-400 disabled:bg-slate-100 disabled:text-slate-400';
const LBL = 'text-[9.5px] font-semibold text-slate-500';
const v = (x: any) => (x === null || x === undefined || x === 0 || x === '' ? '' : x);

interface Props {
  type: string;
  row: Record<string, any>;
  sondages: ChantierSondage[];
  sondageStatusOf: (s: ChantierSondage) => 'en_cours' | 'termine';
  onField: (field: string, value: any) => void;
  onKeyDown?: (e: React.KeyboardEvent<any>) => void;
}

const Num: React.FC<{ label: string; field: string; value: any; step?: number; unit?: string; width?: string; disabled?: boolean; onField: Props['onField']; onKeyDown?: Props['onKeyDown'] }> =
  ({ label, field, value, step = 1, unit, width = 'w-14', disabled, onField, onKeyDown }) => (
    <label className="inline-flex items-center gap-1">
      <span className={LBL}>{label}</span>
      <input type="number" min={0} step={step} inputMode={step < 1 ? 'decimal' : 'numeric'} placeholder="0" disabled={disabled}
        value={v(value)} onChange={e => onField(field, e.target.value)} onKeyDown={onKeyDown} className={`${INPUT} ${width}`} />
      {unit && <span className={LBL}>{unit}</span>}
    </label>
  );

export const AnnexRealCell: React.FC<Props> = ({ type, row, sondages, sondageStatusOf, onField, onKeyDown }) => {
  const p = { onField, onKeyDown };
  const doneChoice = needsDoneChoice(type) && (
    <span className="inline-flex items-center gap-1">
      {([true, false] as const).map(val => (
        <button key={String(val)} type="button" onClick={() => onField('done', val)}
          className={`px-2 py-0.5 rounded border text-[10px] font-black cursor-pointer ${row.done === val
            ? (val ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-rose-600 text-white border-rose-600')
            : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'}`}>
          {val ? 'Fait' : 'Non fait'}
        </button>
      ))}
      {typeof row.done !== 'boolean' && <span className="text-[9.5px] font-bold text-red-600">à indiquer</span>}
    </span>
  );

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {isBoltAnnex(type) && (<>
        <Num label="Boulons" field="realBolts" value={row.realBolts} {...p} />
        <Num label="Trous" field="realHoles" value={row.realHoles} {...p} />
        {/* Grillage : Soutènement seulement (décision de Yahya) ; une ancienne ligne de boulonnage qui en porte le garde visible */}
        {(type === 'Soutènement' || Number(row.grillageQuantity) > 0) && (
          <Num label="Grillage" field="grillageQuantity" value={row.grillageQuantity} step={1} unit="m²" width="w-16" {...p} />
        )}
        <span className={`text-[9.5px] font-black ${(Number(row.realBolts) > 0 || Number(row.grillageQuantity) > 0) ? 'text-emerald-700' : 'text-rose-700'}`}>
          {(Number(row.realBolts) > 0 || Number(row.grillageQuantity) > 0) ? 'Fait' : 'Non fait'}
        </span>
      </>)}

      {type === 'Sondage T28' && (<>
        {sondages.length === 0 ? (
          <span className="text-[10px] font-semibold text-red-600">Aucun sondage déclaré pour ce chantier (page Chantiers)</span>
        ) : (
          <label className="inline-flex items-center gap-1">
            <span className={LBL}>Sondage</span>
            <select value={row.sondageId || ''} onChange={e => onField('sondageId', e.target.value)} onKeyDown={onKeyDown}
              className={`${INPUT} w-32 text-left font-sans ${!row.sondageId ? 'border-red-300 text-red-700' : ''}`}>
              <option value="">À choisir</option>
              {sondages.map(s => <option key={s.id} value={s.id}>{s.name}{sondageStatusOf(s) === 'termine' ? ' (terminé)' : ''}</option>)}
            </select>
          </label>
        )}
        <Num label="Mètres" field="realMeters" value={row.realMeters} step={0.1} unit="m" disabled={row.volee_ratee === true} {...p} />
        <label className="inline-flex items-center gap-1 cursor-pointer">
          <input type="checkbox" checked={row.sondageEnd === 'fini'} onChange={e => onField('sondageEnd', e.target.checked ? 'fini' : null)} />
          <span className={LBL}>Fin du sondage</span>
        </label>
        <label className="inline-flex items-center gap-1 cursor-pointer">
          <input type="checkbox" checked={row.volee_ratee === true} onChange={e => onField('volee_ratee', e.target.checked)} />
          <span className={`${LBL} ${row.volee_ratee ? 'text-rose-700 font-black' : ''}`}>Sondage raté</span>
        </label>
      </>)}

      {type === "Trou d'ancrage" && (<>
        <Num label="Trous" field="anchorHoles" value={row.anchorHoles} {...p} />
        <label className="inline-flex items-center gap-1">
          <span className={LBL}>Barre</span>
          <select value={parseBar(row.anchorBar) || '1.2m'} onChange={e => onField('anchorBar', e.target.value)} onKeyDown={onKeyDown} className={`${INPUT} w-16 font-sans`}>
            {ALL_BARS.map(b => <option key={b} value={b}>{barLabelOf(b)}</option>)}
          </select>
        </label>
        <Num label="Longueur" field="anchorLengthM" value={row.anchorLengthM} step={0.1} unit="m" {...p} />
      </>)}

      {type === 'Mise à disposition' && (<>
        <label className="inline-flex items-center gap-1">
          <span className={LBL}>Objet</span>
          <input type="text" value={row.madObject || ''} onChange={e => onField('madObject', e.target.value)} onKeyDown={onKeyDown}
            className={`${INPUT} w-36 text-left font-sans`} />
        </label>
        <Num label="Heures" field="hours" value={row.hours} step={0.1} {...p} />
      </>)}

      {type === 'Relevage et rectification' && (<>
        <Num label="Pétards" field="petards" value={row.petards} {...p} />
        <Num label="Amorces" field="amorces" value={row.amorces} {...p} />
        <Num label="Tovex" field="tovex" value={row.tovex} step={0.1} unit="kg" {...p} />
        <Num label="ANFO" field="anfo" value={row.anfo} step={0.1} unit="kg" {...p} />
      </>)}

      {!isBoltAnnex(type) && type !== 'Sondage T28' && type !== "Trou d'ancrage" && type !== 'Mise à disposition' && type !== 'Relevage et rectification' && (<>
        <Num label="Heures" field="hours" value={row.hours} step={0.1} {...p} />
        <label className="inline-flex items-center gap-1">
          <span className={LBL}>Remarque</span>
          <input type="text" value={row.annexRemark || ''} onChange={e => onField('annexRemark', e.target.value)} onKeyDown={onKeyDown}
            className={`${INPUT} w-36 text-left font-sans`} />
        </label>
      </>)}

      {doneChoice}
    </div>
  );
};
