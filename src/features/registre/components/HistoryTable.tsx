import { BookOpen, User, CheckCircle } from 'lucide-react';
import { toFixedFr } from '../../../lib/formatNumber';
import { format } from 'date-fns';

export interface RenderHistoryTableDeps {
  archiveMonth: any;
  archiveRows: any;
  handleKeyDown: any;
  sealedRegisterCount: any;
  setArchiveMonth: any;
}

/** Bloc JSX déplacé tel quel depuis src/pages/Production.tsx (composant Production, ligne 2914 à l'extraction) : texte identique mot pour mot ; les variables lues sont passées dans `deps`, sous le même nom. */
export const renderHistoryTable = (deps: RenderHistoryTableDeps) => {
  const { archiveMonth, archiveRows, handleKeyDown, sealedRegisterCount, setArchiveMonth } = deps;
  return (
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black uppercase text-slate-900 tracking-wider">
                <BookOpen className="w-4 h-4 inline-block mr-1 align-[-2px]" />Archives des registres scellés
              </h3>
              <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider mt-1">
                Registres scellés du mois, selon la période de clôture
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider">Mois :</label>
              <input onKeyDown={handleKeyDown}
                type="month"
                value={archiveMonth}
                onChange={e => setArchiveMonth(e.target.value)}
                className="bg-white border border-slate-200 text-[#8B0000] text-[11px] font-black rounded-xl px-3 py-2 outline-none shadow-sm"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse bg-white">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-slate-700 text-[10px] uppercase font-black">
                  <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 text-left align-middle font-black">Date du cahier</th>
                  <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 text-center align-middle font-black">Métrage planifié</th>
                  <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 text-center align-middle font-black">Métrage arraché</th>
                  <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 text-center align-middle font-black">Déblayage planifié</th>
                  <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 text-center align-middle font-black">Déblayage réalisé</th>
                  <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 text-center align-middle font-black">Wagons planifiés</th>
                  <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 text-center align-middle font-black">Wagons extraits</th>
                  <th colSpan={3} className="px-4 py-2 border-r border-slate-200 text-center bg-amber-50/50 text-amber-900 border-b border-slate-200 font-black">Consommation d'explosifs</th>
                  <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 text-left align-middle font-black">Secrétaire</th>
                  <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 text-left align-middle font-black">Dernier enregistrement</th>
                  <th rowSpan={2} className="px-4 py-3 text-center align-middle font-black">Statut</th>
                </tr>
                <tr className="bg-slate-50 border-b border-slate-100 text-slate-700 text-[9px] uppercase font-black">
                  <th className="px-2 py-1.5 border-r border-slate-200 text-center bg-amber-50/25 text-amber-800 font-black">ANFO</th>
                  <th className="px-2 py-1.5 border-r border-slate-200 text-center bg-amber-50/25 text-amber-800 font-black">Tovex</th>
                  <th className="px-2 py-1.5 border-r border-slate-200 text-center bg-amber-50/25 text-amber-800 font-black">AMORCES</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs font-semibold text-slate-700">
                {archiveRows.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3 font-mono font-black text-slate-900 border-r border-slate-100">{rec.date.split('-').reverse().join('/')}</td>
                    <td className="px-4 py-3 text-center font-mono text-slate-600 border-r border-slate-100">
                      {toFixedFr(rec.totalMeteragePlanned, 1)} m
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-black text-emerald-800 bg-emerald-50/15 border-r border-slate-100">
                      {toFixedFr(rec.totalMeterageRealised, 1)} m
                    </td>
                    <td className="px-4 py-3 text-center font-mono text-slate-600 border-r border-slate-100">
                      {toFixedFr(rec.totalDeblayagePlanned, 1)} m³
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-black text-blue-800 bg-blue-50/15 border-r border-slate-100">
                      {toFixedFr(rec.totalDeblayageRealised, 1)} m³
                    </td>
                    <td className="px-4 py-3 text-center font-mono text-slate-600 border-r border-slate-100">
                      {toFixedFr(rec.totalWagonsPlanned, 0)} u
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-black text-sky-800 bg-sky-50/15 border-r border-slate-100">
                      {toFixedFr(rec.totalWagonsRealised, 0)} u
                    </td>
                    <td className="px-3 py-3 text-center font-mono text-amber-800 bg-amber-50/5 border-r border-slate-100">
                      {toFixedFr(rec.totalAnfo, 1)} kg
                    </td>
                    <td className="px-3 py-3 text-center font-mono text-amber-800 bg-amber-50/5 border-r border-slate-100">
                      {toFixedFr(rec.totalTovex, 1)} kg
                    </td>
                    <td className="px-3 py-3 text-center font-mono text-amber-800 bg-amber-50/5 border-r border-slate-100">
                      {toFixedFr(rec.totalAmorces, 0)} u
                    </td>
                    <td className="px-4 py-3 text-slate-800 font-bold border-r border-slate-100">
                      <span className="inline-flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-slate-400" />
                        {rec.secretary || '—'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-500 border-r border-slate-100">
                      {rec.lastUpdated && !isNaN(new Date(rec.lastUpdated).getTime()) ? format(new Date(rec.lastUpdated), 'dd/MM/yyyy HH:mm') : '--'}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-50 border border-emerald-500/20 text-emerald-800 rounded-lg font-extrabold text-[9px] uppercase tracking-wider">
                        <CheckCircle className="w-3.5 h-3.5 text-emerald-600" /> Scellé
                      </span>
                    </td>
                  </tr>
                ))}
                {archiveRows.length === 0 && (
                  <tr>
                    <td colSpan={13} className="text-center py-20 italic text-slate-400 font-bold uppercase tracking-widest font-mono text-[10px]">
                      {sealedRegisterCount === 0
                        ? 'Aucune fiche scellée trouvée dans les registres.'
                        : `Aucune fiche scellée pour le mois ${archiveMonth}.`}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
  );
};
