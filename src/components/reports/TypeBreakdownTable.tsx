/**
 * Détail du mois par type d'avancement et par barre (planifié / réalisé), puis le sondage T28 et le total.
 * Une ligne par barre ; un sous-total seulement quand un type a plusieurs barres (sinon il répéterait la ligne) ;
 * « Total minage », la ligne « Sondage T28 » (non planifié en mètres), puis le total du mois (minage + sondage),
 * le même que le suivi SMI.
 */
import React from 'react';
import type { BarType } from '../../lib/operationTypes';
import { SMI_CREUSEMENT_NOTE, showSmiCreusementNote, type BreakdownCell, type TypeBreakdown } from '../../lib/typeBreakdown';
import { fmtNum } from '../../lib/formatNumber';

const barText = (b: BarType | null) => (b ? `${b.replace('m', '').replace('.', ',')} m` : 'non renseignée');
const TD = 'p-2 border-r border-slate-100 text-center font-mono';

const Cells: React.FC<{ c: BreakdownCell; strong?: boolean }> = ({ c, strong }) => (
  <>
    <td className={TD}>{c.plannedRounds}</td>
    <td className={TD}>{fmtNum(c.plannedMeters, 2)}</td>
    <td className={TD}>{c.realRounds}</td>
    <td className={TD}>{c.ratees}</td>
    <td className={`${TD} ${strong ? 'font-black' : 'font-bold'} text-slate-900`}>{fmtNum(c.realMeters, 2)}</td>
  </>
);

export const TypeBreakdownTable: React.FC<{ tb: TypeBreakdown; totalLabel?: string }> = ({ tb, totalLabel = 'Total du mois' }) => (
  <div className="space-y-2">
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse text-[11px]">
        <thead>
          <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 text-[10px] font-extrabold uppercase tracking-wider">
            <th className="p-2">Type d'avancement</th><th className="p-2">Barre</th>
            <th className="p-2 text-center">Volées prévues</th><th className="p-2 text-center">Planifié (m)</th>
            <th className="p-2 text-center">Volées réalisées</th><th className="p-2 text-center">Volées ratées</th><th className="p-2 text-center">Réalisé (m)</th>
          </tr>
        </thead>
        <tbody>
          {tb.types.map(t => (
            <React.Fragment key={t.type}>
              {t.bars.map(b => (
                <tr key={`${t.type}|${b.bar}`} className="border-b border-slate-100">
                  <td className="p-2 font-bold text-slate-800">{t.type}</td>
                  <td className="p-2 text-slate-600">{barText(b.bar)}{b.advance !== null && <span className="text-slate-400"> · avancée {fmtNum(b.advance, 2)} m</span>}</td>
                  <Cells c={b} />
                </tr>
              ))}
              {t.bars.length > 1 && (
                <tr className="bg-slate-50 border-b border-slate-200 font-black">
                  <td className="p-2" colSpan={2}>{t.type} (toutes barres)</td>
                  <Cells c={t} strong />
                </tr>
              )}
            </React.Fragment>
          ))}
          <tr className="bg-amber-50 font-black border-t-2 border-amber-200">
            <td className="p-2" colSpan={2}>Total minage</td>
            <Cells c={tb.total} strong />
          </tr>
          <tr className="border-b border-slate-100">
            <td className="p-2 font-bold text-violet-900">Sondage T28</td>
            <td className="p-2 text-slate-600">{tb.sondage.sondages} sondage{tb.sondage.sondages > 1 ? 's' : ''} · {tb.sondage.lines} ligne{tb.sondage.lines > 1 ? 's' : ''}</td>
            <td className={TD}>—</td>
            <td className={TD}>—</td>
            <td className={TD}>—</td>
            <td className={TD}>{tb.sondage.ratees > 0 ? `${tb.sondage.ratees} raté${tb.sondage.ratees > 1 ? 's' : ''}` : '—'}</td>
            <td className={`${TD} font-bold text-slate-900`}>{fmtNum(tb.sondage.meters, 2)}</td>
          </tr>
          <tr className="bg-emerald-50 font-black border-t-2 border-emerald-200 text-emerald-950">
            <td className="p-2" colSpan={2}>{totalLabel}</td>
            <td className={TD}>{tb.total.plannedRounds}</td>
            <td className={TD}>{fmtNum(tb.total.plannedMeters, 2)}</td>
            <td className={TD}>{tb.total.realRounds}</td>
            <td className={TD}>{tb.total.ratees + tb.sondage.ratees}</td>
            <td className={`${TD} font-black`}>{fmtNum(tb.total.realMeters + tb.sondage.meters, 2)}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p className="text-[10px] font-semibold text-slate-500">Planifié = volées prévues × avancée de la barre (réglage de l'Administration). Réalisé = mètres réellement avancés ; une volée ratée vaut 0 m. Le sondage T28 n'est pas planifié en mètres : le total du mois additionne ses mètres et ses ratés à ceux du minage.</p>
    {showSmiCreusementNote(tb) && <p className="text-[10px] font-semibold text-[#7C6A3E]">{SMI_CREUSEMENT_NOTE}</p>}
  </div>
);
