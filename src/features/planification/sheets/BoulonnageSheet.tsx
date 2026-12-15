import { displayLineNumbers } from '../lib/rows';
import { ShieldCheck, Trash2 } from 'lucide-react';
import React from 'react';
import { getSectorBadgeStyles, isSectorMatching } from '../lib/sectors';
import { handleKeyDown } from '../editing/keyboard';
import { MatriculeAutocomplete } from '../../../components/MatriculeAutocomplete';
import { AnnexDetailCell } from '../components/AnnexDetailCell';
import type { ChantierSondage } from '../../../lib/operationTypes';
import type { ExcelBoulonnage } from '../types';

export interface RenderBoulonnageSheetDeps {
  addRowToBoulonnageSector: any;
  annexTypeList: any;
  boulonnageRowsByPost: any;
  chantiers: any;
  chantiersById: any;
  deleteBoulonnageRowAt: any;
  employees: any;
  isBoulonnageRowRemovable: any;
  sondageStatusOf: any;
  updateBoulonnageCell: any;
}

/** Bloc JSX déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 2458 à l'extraction) : texte identique mot pour mot ; les variables lues sont passées dans `deps`, sous le même nom. */
export const renderBoulonnageSheet = (deps: RenderBoulonnageSheetDeps) => {
  const { addRowToBoulonnageSector, annexTypeList, boulonnageRowsByPost, chantiers, chantiersById, deleteBoulonnageRowAt, employees, isBoulonnageRowRemovable, sondageStatusOf, updateBoulonnageCell } = deps;
  return (
              <div className="space-y-8">
                {(() => {
                  const posts: ('Poste 1' | 'Poste 2' | 'Poste 3')[] = ['Poste 1', 'Poste 2', 'Poste 3'];
                  const postHoursLabels: Record<string, string> = {
                    'Poste 1': '07h - 14h',
                    'Poste 2': '15h - 22h',
                    'Poste 3': '23h - 06h'
                  };

                  return posts.map(p => {
                    const rowsForPost = boulonnageRowsByPost[p] || [];
                    const lineNo = displayLineNumbers(rowsForPost);
                    const SECTOR_ORDER = ['Imiter 1', 'Imiter 2', 'Imiter Est', 'Autres / Non classés'];

                    return (
                      <div key={p} className="p-[1.5px] bg-gradient-to-r from-[#ffd700] via-[#f59e0b] to-[#b8860b] rounded-2xl shadow-sm">
                        <div className="bg-white p-4 rounded-2xl h-full">
                        {/* Shifty/Post block banner */}
                        <div className="flex flex-col items-center justify-center mb-5 mt-1 select-none">
                          <h4 className="text-[13px] font-black uppercase tracking-[0.25em] flex items-center gap-2">
                            <ShieldCheck className="w-4 h-4 text-amber-500" />
                            <span className="bg-gradient-to-r from-amber-600 via-[#b8860b] to-amber-600 bg-clip-text text-transparent">
                              {p}
                            </span>
                            <span className="font-extrabold tracking-normal text-[11px] bg-gradient-to-r from-amber-600 via-[#b8860b] to-amber-600 bg-clip-text text-transparent">
                              ({postHoursLabels[p]})
                            </span>
                          </h4>
                          <div className="w-16 h-[1.5px] bg-gradient-to-r from-transparent via-amber-500/35 to-transparent mt-1.5" />
                        </div>

                        <div className="overflow-x-auto scrollbar-thin overscroll-x-contain text-[11px] border border-slate-200 rounded-xl bg-white shadow-sm">
                          <table className="w-full text-left border-collapse min-w-[720px]">
                            <thead>
                              <tr className="bg-[#0f172a] text-white border-b-2 border-amber-500 select-none text-[9.5px] font-extrabold tracking-wider uppercase">
                                <th className="p-3 text-center w-8 bg-slate-900 border-r border-slate-700/40 text-minage-bright font-black sticky top-0 left-0 z-30">#</th>
                                <th className="p-3 min-w-[140px] border-r border-slate-700/40 bg-slate-900 text-minage-bright font-black tracking-[0.08em] sticky top-0 left-8 z-30 border-l-2 border-l-[#b8860b] shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">Chantier</th>
                                <th className="p-3 min-w-[180px] border-r border-slate-700/40 text-slate-300 font-semibold tracking-[0.08em]">Mineur</th>
                                <th className="p-3 min-w-[180px] border-r border-slate-700/40 text-slate-300 font-semibold tracking-[0.08em]">Aide-mineur</th>
                                <th className="p-3 w-44 border-r border-slate-700/40 text-center text-slate-300 font-semibold">Type</th>
                                <th className="p-3 min-w-[260px] border-r border-slate-700/40 text-center text-amber-200 font-black">Détail planifié</th>
                                <th className="p-3 text-center w-12 border-l border-slate-700/40 text-amber-200 font-black">Actions</th>
                              </tr>
                            </thead>
                            <tbody>
                              {SECTOR_ORDER.map(sec => {
                                const sectorRowsWithIdx = rowsForPost
                                  .map((row, idx) => ({ row, idx }))
                                  .filter(item => (item.row.sectorGroup || 'Autres / Non classés') === sec);

                                const isStandardSector = ['Imiter 1', 'Imiter 2', 'Imiter Est'].includes(sec);
                                if (sectorRowsWithIdx.length === 0 && !isStandardSector) return null;

                                return (
                                  <React.Fragment key={sec}>
                                    {/* Sector Header Badge Row */}
                                    <tr className="bg-[#FFF8E1] border-t-[3px] border-b border-t-[#D9B45A] border-b-[#E8D9A8] select-none">
                                      <td colSpan={7} className="py-2.5 px-3">
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                          <div className="flex flex-wrap items-center gap-2">
                                            {(() => {
                                              const style = getSectorBadgeStyles(sec);
                                              return (
                                                <span className={`inline-flex items-center gap-2 px-3 py-1 text-[10px] font-extrabold uppercase rounded-lg ${style.bg}`}>
                                                  <span className={`w-2 h-2 rounded-full ${style.dot}`} />
                                                  {sec === 'Autres / Non classés' ? 'Autres chantiers non classés' : sec}
                                                </span>
                                              );
                                            })()}
                                          </div>
                                          
                                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                                            <button
                                              type="button"
                                              onClick={() => addRowToBoulonnageSector(p, sec)}
                                              className="text-[9.5px] font-black text-[#2A1F08] hover:bg-amber-400 bg-amber-500 border border-transparent px-2.5 py-1.5 rounded transition-all cursor-pointer flex items-center gap-1 uppercase tracking-wider shadow-xs"
                                              title={`Ajouter un travail annexe à ${sec}`}
                                            >
                                              + Ajouter une ligne
                                            </button>
                                          </div>
                                        </div>
                                      </td>
                                    </tr>

                                    {/* Group matching rows or placeholder */}
                                    {sectorRowsWithIdx.length === 0 ? (
                                      <tr className="border-b border-slate-200 bg-slate-50/20">
                                        <td colSpan={7} className="py-3 px-3 text-center text-slate-500 italic text-[10.5px]">
                                          Aucun travail annexe planifié pour ce secteur.{' '}
                                          <button
                                            type="button"
                                            onClick={() => addRowToBoulonnageSector(p, sec)}
                                            className="text-amber-600 font-bold underline hover:text-amber-700 ml-1 cursor-pointer"
                                          >
                                            + Ajouter une ligne
                                          </button>
                                        </td>
                                      </tr>
                                    ) : (
                                      sectorRowsWithIdx.map(({ row, idx: flatIdx }) => {
                                      const options = chantiers.filter(c => sec === 'Autres / Non classés' || isSectorMatching(c.sector, sec));
                                      const hasChantier = options.some(o => o.id === row.chantierId);
                                      const fallbackChantier = row.chantierId && !hasChantier ? (chantiersById.get(row.chantierId) || null) : null;

                                      return (
                                        <tr 
                                          key={(row as any)._rk || flatIdx}
                                          className="border-b border-slate-300 even:bg-slate-50/70 hover:bg-amber-50/50 focus-within:bg-amber-50/70"
                                        >
                                          {/* Line Index & Delete Action */}
                                          <td className="p-1 px-1.5 border-r border-slate-300 text-center text-[10.5px] text-slate-500 font-mono w-8 select-none relative group bg-slate-50 sticky left-0 z-20">
                                            <span className="group-hover:opacity-0 transition-opacity">{lineNo.get(flatIdx) ?? flatIdx + 1}</span>
                                            {isBoulonnageRowRemovable(p, flatIdx) && (
                                              <button
                                                type="button"
                                                onClick={() => deleteBoulonnageRowAt(p, flatIdx)}
                                                className="absolute inset-x-0.5 top-0.5 bottom-0.5 bg-red-50 hover:bg-red-100 text-red-600 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity rounded cursor-pointer text-[10.5px] font-black border-none outline-none"
                                                title="Retirer cette ligne"
                                              ><Trash2 className="w-3 h-3" /></button>
                                            )}
                                          </td>

                                          {/* Chantier dropdown selection */}
                                          <td className="p-1 border-r border-slate-300 min-w-[124px] focus-within:ring-2 focus-within:ring-amber-300 focus-within:ring-inset focus-within:bg-amber-50/10 sticky left-8 z-20 bg-white shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">
                                            <select onKeyDown={handleKeyDown}
                                              value={row.chantierId}
                                              onChange={e => updateBoulonnageCell(p, flatIdx, 'chantierId', e.target.value)}
                                              className="w-full bg-transparent border-0 font-extrabold p-0.5 text-[11px] uppercase outline-none text-slate-800 font-sans"
                                            >
                                              <option value="">(Vide)</option>
                                              {fallbackChantier && (
                                                <option value={fallbackChantier.id}>
                                                  {fallbackChantier.name || fallbackChantier.id} (Hors-sec)
                                                </option>
                                              )}
                                              {options.map(c => (
                                                <option key={c.id} value={c.id}>{c.name || c.id}</option>
                                              ))}
                                            </select>
                                          </td>

                                          {/* Mineur */}
                                          <td className="p-0.5 border-r border-slate-300 min-w-[180px] focus-within:ring-2 focus-within:ring-amber-300 focus-within:ring-inset focus-within:bg-amber-50/10 align-middle">
                                            <MatriculeAutocomplete onKeyDown={handleKeyDown}
                                              value={row.minerMatricule}
                                              onChange={(matricule) => updateBoulonnageCell(p, flatIdx, 'minerMatricule', matricule)}
                                              employees={employees}
                                              sector={sec !== 'Autres / Non classés' ? sec : undefined}
                                              fonctions={['MINEUR']}
                                              alternativeFonctions={['AIDE_MINEUR']}
                                              post={p}
                                              placeholder="M-..."
                                            />
                                          </td>

                                          {/* Aide-Mineur */}
                                          <td className="p-0.5 border-r border-slate-300 min-w-[180px] focus-within:ring-2 focus-within:ring-amber-300 focus-within:ring-inset focus-within:bg-amber-50/10 align-middle">
                                            <MatriculeAutocomplete onKeyDown={handleKeyDown}
                                              value={row.assistantMatricule}
                                              onChange={(matricule) => updateBoulonnageCell(p, flatIdx, 'assistantMatricule', matricule)}
                                              employees={employees}
                                              sector={sec !== 'Autres / Non classés' ? sec : undefined}
                                              fonctions={['AIDE_MINEUR']}
                                              post={p}
                                              placeholder="M-..."
                                            />
                                          </td>

                                          {/* Type de travail annexe : 6 types officiels + types ajoutés dans l'Administration */}
                                          <td className="p-1 border-r border-slate-300 text-center focus-within:ring-2 focus-within:ring-amber-300">
                                            <select onKeyDown={handleKeyDown}
                                              value={row.type}
                                              onChange={e => updateBoulonnageCell(p, flatIdx, 'type', e.target.value)}
                                              className="w-full text-[11px] font-extrabold border-0 outline-none bg-transparent text-amber-800 text-center font-sans"
                                            >
                                              {(annexTypeList.includes(row.type) ? annexTypeList : [row.type, ...annexTypeList]).map(t => (
                                                <option key={t} value={t} className="text-slate-800">{t}</option>
                                              ))}
                                            </select>
                                          </td>

                                          {/* Détail : champs propres au type */}
                                          <td className="p-1.5 border-r border-slate-300 bg-slate-50/40">
                                            <AnnexDetailCell
                                              row={row}
                                              sondages={(chantiersById.get(row.chantierId)?.sondages || []) as ChantierSondage[]}
                                              sondageStatusOf={sondageStatusOf}
                                              onField={(f, v) => updateBoulonnageCell(p, flatIdx, f as keyof ExcelBoulonnage, v)}
                                              onKeyDown={handleKeyDown}
                                            />
                                          </td>

                                          {/* Actions */}
                                          <td className="p-1 text-center bg-slate-50/30">
                                            {isBoulonnageRowRemovable(p, flatIdx) && (
                                              <button
                                                type="button"
                                                onClick={() => deleteBoulonnageRowAt(p, flatIdx)}
                                                className="p-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded transition-colors"
                                                title="Supprimer cette ligne de travaux annexes"
                                              >
                                                <Trash2 className="w-3.5 h-3.5 mx-auto" />
                                              </button>
                                            )}
                                          </td>
                                        </tr>
                                      );
                                    })
                                  )}
                                </React.Fragment>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                    );
                  });
                })()}
              </div>
  );
};
