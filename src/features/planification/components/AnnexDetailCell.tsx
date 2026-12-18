/**
 * Cellule « Détail » d'une ligne de travaux annexes de la Planification : les champs dépendent du type.
 *  - Boulonnage : boulons ; Soutènement : boulons + grillage (m², nombre entier — Soutènement seulement) ;
 *  - Sondage T28 : sondage du chantier (liste de la page Chantiers) + mètres prévus (facultatif) ;
 *  - Trou d'ancrage : trous, barre (1,2 m par défaut), longueur ;
 *  - Mise à disposition : objet + heures ; Relevage et rectification : pétards ;
 *  - type ajouté dans l'Administration : heures + remarque.
 */
import React from 'react';
import { ALL_BARS, parseBar, type ChantierSondage } from '../../../lib/operationTypes';
import { annexFieldsOf } from '../../../lib/annexPlanRow';
import { barLabelOf } from '../../../lib/yieldClassification';

const INPUT = 'text-center text-[11px] font-bold bg-white border border-slate-200 rounded outline-none text-slate-800 font-mono px-1 py-0.5 focus:border-amber-400';
const LBL = 'text-[9.5px] font-semibold text-slate-500';

interface Props {
  row: Record<string, any>;
  /** Sondages T28 du chantier de la ligne. */
  sondages: ChantierSondage[];
  /** Statut calculé d'un sondage (null = statut non encore connu). */
  sondageStatusOf: (s: ChantierSondage) => 'en_cours' | 'termine' | null;
  onField: (field: string, value: any) => void;
  onKeyDown?: (e: React.KeyboardEvent<any>) => void;
}

const numOrEmpty = (v: any) => (v === null || v === undefined || v === '' ? '' : v);

export const AnnexDetailCell: React.FC<Props> = ({ row, sondages, sondageStatusOf, onField, onKeyDown }) => {
  const fields = annexFieldsOf(String(row.type || ''));
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
      {fields.includes('bolts') && (
        <label className="inline-flex items-center gap-1">
          <span className={LBL}>Boulons</span>
          <input type="number" min={0} step={1} inputMode="numeric" onKeyDown={onKeyDown}
            value={numOrEmpty(row.plannedBolts)} onChange={e => onField('plannedBolts', e.target.value)} className={`${INPUT} w-14`} />
        </label>
      )}
      {fields.includes('grillage') && (
        <label className="inline-flex items-center gap-1">
          <span className={LBL}>Grillage</span>
          <input type="number" min={0} step={1} inputMode="numeric" onKeyDown={onKeyDown} placeholder="0"
            value={row.grillageQuantity ? row.grillageQuantity : ''} onChange={e => onField('grillageQuantity', e.target.value)} className={`${INPUT} w-16`} />
          <span className={LBL}>m²</span>
        </label>
      )}
      {fields.includes('sondage') && (
        sondages.length === 0 ? (
          <span className="text-[10px] font-semibold text-red-600">Aucun sondage déclaré pour ce chantier (page Chantiers)</span>
        ) : (
          <label className="inline-flex items-center gap-1">
            <span className={LBL}>Sondage</span>
            <select onKeyDown={onKeyDown} value={row.sondageId || ''} onChange={e => onField('sondageId', e.target.value)}
              className={`${INPUT} w-36 text-left font-sans ${!row.sondageId ? 'border-red-300 text-red-700' : ''}`}>
              <option value="">À choisir</option>
              {sondages.map(s => {
                const st = sondageStatusOf(s);
                return <option key={s.id} value={s.id}>{s.name}{st === 'termine' ? ' (terminé)' : ''}</option>;
              })}
            </select>
          </label>
        )
      )}
      {fields.includes('plannedMeters') && (
        <label className="inline-flex items-center gap-1">
          <span className={LBL}>Mètres prévus</span>
          <input type="number" min={0} step={0.1} inputMode="decimal" onKeyDown={onKeyDown} placeholder="—"
            value={numOrEmpty(row.plannedMeters)} onChange={e => onField('plannedMeters', e.target.value)} className={`${INPUT} w-14`} />
        </label>
      )}
      {fields.includes('anchorHoles') && (
        <label className="inline-flex items-center gap-1">
          <span className={LBL}>Trous</span>
          <input type="number" min={0} step={1} inputMode="numeric" onKeyDown={onKeyDown}
            value={numOrEmpty(row.anchorHoles)} onChange={e => onField('anchorHoles', e.target.value)} className={`${INPUT} w-14`} />
        </label>
      )}
      {fields.includes('anchorBar') && (
        <label className="inline-flex items-center gap-1">
          <span className={LBL}>Barre</span>
          <select onKeyDown={onKeyDown} value={parseBar(row.anchorBar) || '1.2m'} onChange={e => onField('anchorBar', e.target.value)} className={`${INPUT} w-16 font-sans`}>
            {ALL_BARS.map(b => <option key={b} value={b}>{barLabelOf(b)}</option>)}
          </select>
        </label>
      )}
      {fields.includes('anchorLength') && (
        <label className="inline-flex items-center gap-1">
          <span className={LBL}>Longueur</span>
          <input type="number" min={0} step={0.1} inputMode="decimal" onKeyDown={onKeyDown} placeholder="—"
            value={numOrEmpty(row.anchorLengthM)} onChange={e => onField('anchorLengthM', e.target.value)} className={`${INPUT} w-14`} />
          <span className={LBL}>m</span>
        </label>
      )}
      {fields.includes('madObject') && (
        <label className="inline-flex items-center gap-1">
          <span className={LBL}>Objet</span>
          <input type="text" onKeyDown={onKeyDown} value={row.madObject || ''} onChange={e => onField('madObject', e.target.value)}
            placeholder="Ex. : aide au déblayage" className={`${INPUT} w-40 text-left font-sans`} />
        </label>
      )}
      {fields.includes('hours') && (
        <label className="inline-flex items-center gap-1">
          <span className={LBL}>Heures</span>
          <input type="number" min={0} step={0.1} inputMode="decimal" onKeyDown={onKeyDown} placeholder="—"
            value={numOrEmpty(row.hours)} onChange={e => onField('hours', e.target.value)} className={`${INPUT} w-14`} />
        </label>
      )}
      {fields.includes('petards') && (
        <label className="inline-flex items-center gap-1">
          <span className={LBL}>Pétards</span>
          <input type="number" min={0} step={1} inputMode="numeric" onKeyDown={onKeyDown} placeholder="—"
            value={numOrEmpty(row.petards)} onChange={e => onField('petards', e.target.value)} className={`${INPUT} w-14`} />
        </label>
      )}
      {fields.includes('remarks') && (
        <label className="inline-flex items-center gap-1">
          <span className={LBL}>Remarque</span>
          <input type="text" onKeyDown={onKeyDown} value={row.annexRemark || ''} onChange={e => onField('annexRemark', e.target.value)}
            className={`${INPUT} w-40 text-left font-sans`} />
        </label>
      )}
    </div>
  );
};
