import { Layers, Sun, CloudSun, Moon, Plus, Trash2, AlertTriangle } from 'lucide-react';
import type { ExcelBoulonnage } from '../types';
import { readAnnexType, ANNEX_TYPES, type ChantierSondage } from '../../../lib/operationTypes';
import { EmployeeCell } from '../components/EmployeeCell';
import { notify } from '../../../components/ToastHost';
import { annexDetailText } from '../../../lib/annexPlanRow';
import { AnnexRealCell } from '../components/AnnexRealCell';
import { sondageStatus } from '../../../lib/annexReport';
import { isSealedRegister } from '../../../lib/registerStatus';

export interface RenderBoulonnageTabDeps {
  addBoulonnageRow: any;
  allProductionDocs: any;
  annexTypeList: any;
  chantiers: any;
  deleteBoulonnageRow: any;
  employees: any;
  getPostState: any;
  handleKeyDown: any;
  selectedDate: any;
  structureEditMode: any;
  updateBoulonnageCell: any;
}

/** Bloc JSX déplacé tel quel depuis src/pages/Production.tsx (composant Production, ligne 1861 à l'extraction) : texte identique mot pour mot ; les variables lues sont passées dans `deps`, sous le même nom. */
export const renderBoulonnageTab = (deps: RenderBoulonnageTabDeps) => {
  const { addBoulonnageRow, allProductionDocs, annexTypeList, chantiers, deleteBoulonnageRow, employees, getPostState, handleKeyDown, selectedDate, structureEditMode, updateBoulonnageCell } = deps;
  return (
              <div className="space-y-8">
                <div className="bg-amber-50/50 p-4 border border-amber-500/20 rounded mb-1">
                  <h3 className="text-xs font-black uppercase text-amber-700 tracking-wider flex items-center gap-2">
                    <Layers className="w-4 h-4 text-amber-600" /> Travaux annexes
                  </h3>
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mt-1">
                    Boulonnage, soutènement, sondages T28, trous d'ancrage, mises à disposition, relevage et rectification : ce qui a été réellement fait sur les 3 postes.
                  </p>
                </div>

                {['Poste 1', 'Poste 2', 'Poste 3'].map((shiftName) => {
                  const { boulonnageRows } = getPostState(shiftName);

                  return (
                    <div key={shiftName} className="border border-slate-200 bg-white p-5 rounded-lg shadow-sm space-y-4">
                      {/* Shift Title and Hours */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b pb-3 gap-3">
                        <div className="flex items-center gap-2">
                          <span className="text-lg">
                            {shiftName === 'Poste 1' ? <Sun className="w-5 h-5 text-amber-500" /> : shiftName === 'Poste 2' ? <CloudSun className="w-5 h-5 text-orange-500" /> : <Moon className="w-5 h-5 text-indigo-500" />}
                          </span>
                          <h4 className="text-sm font-black uppercase text-slate-800 tracking-wider">
                            {shiftName === 'Poste 1' ? 'POSTE 1 : MATIN' : shiftName === 'Poste 2' ? 'POSTE 2 : APRÈS-MIDI' : 'POSTE 3 : NUIT'}
                          </h4>
                          <span className="font-mono text-xs font-bold text-slate-500 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded">
                            {shiftName === 'Poste 1' ? '07h00 – 14h00' : shiftName === 'Poste 2' ? '15h00 – 22h00' : '23h00 – 06h00'}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          {structureEditMode && (
                            <button
                              type="button"
                              onClick={() => addBoulonnageRow(shiftName)}
                              className="bg-[#00BFFF] hover:bg-[#00BFFF]/95 text-white font-black text-[10px] uppercase px-3 py-1.5 flex items-center gap-1.5 transition-all shadow-sm rounded cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" /> Ajouter une ligne ({shiftName})
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Boulonnage details table */}
                      <div className="overflow-x-auto rounded border border-slate-200 bg-white">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-slate-100 border-b border-slate-300 text-slate-700 font-extrabold uppercase text-[10px] tracking-wider">
                              <th className="p-2 text-[10px] font-black uppercase text-center w-12 border-r border-slate-200 text-slate-500 bg-slate-50 sticky top-0 left-0 z-30">#</th>
                              <th className="p-2 text-[10px] font-black uppercase w-48 border-r border-slate-200 text-slate-700 bg-slate-100 sticky top-0 left-12 z-30 shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">Chantier</th>
                              <th className="p-2 text-[10px] font-black uppercase w-44 border-r border-slate-200 text-slate-700">Type de travail</th>
                              <th className="p-2 text-[10px] font-black uppercase w-48 border-r border-slate-200 text-slate-700">Mineur (Perforateur)</th>
                              <th className="p-2 text-[10px] font-black uppercase w-48 border-r border-slate-200 text-slate-700">Aide-mineur</th>
                              <th className="p-2 text-[10px] font-black uppercase w-40 border-r border-slate-200 text-slate-700">Planifié</th>
                              <th className="p-2 text-[10px] font-black uppercase min-w-[320px] border-r border-slate-200 text-slate-700 bg-emerald-50 text-emerald-950">Réalisé</th>
                              {structureEditMode && <th className="p-2 text-[10px] font-black uppercase text-center w-14 text-slate-700">Action</th>}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-[11px]">
                            {boulonnageRows.map((rowWrapper, idx) => {
                              const row = rowWrapper.reel;
                              const plan = rowWrapper.plan || {} as ExcelBoulonnage;
                              const annexTypeOfRow = readAnnexType(row, [...ANNEX_TYPES, String(row.type || '')]);

                              return (
                                <tr key={rowWrapper.rowId || idx} className="hover:bg-slate-50 transition-colors">
                                  <td className="p-2 font-mono text-slate-500 bg-slate-50 text-center font-bold border-r border-slate-200 sticky left-0 z-20">{idx + 1}</td>
                                  
                                  {/* Chantier */}
                                  <td className="p-2 border-r border-slate-200 sticky left-12 z-20 bg-white shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">
                                    <select onKeyDown={handleKeyDown}
                                      value={row.chantierId || ''}
                                      onChange={e => updateBoulonnageCell(shiftName, idx, 'chantierId', e.target.value)}
                                      className="w-full border border-slate-200 p-1 font-mono text-xs uppercase bg-white text-slate-800"
                                    >
                                      <option value="">-- Choisir le chantier --</option>
                                      {chantiers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                                    </select>
                                  </td>

                                  {/* Type : 6 types officiels + types ajoutés dans l'Administration */}
                                  <td className="p-2 border-r border-slate-200 bg-amber-50/10">
                                    <select onKeyDown={handleKeyDown}
                                      value={annexTypeOfRow}
                                      onChange={e => updateBoulonnageCell(shiftName, idx, 'type', e.target.value)}
                                      className="w-full font-black text-amber-900 border border-slate-200 bg-white p-1 rounded-none text-xs"
                                    >
                                      {(annexTypeList.includes(annexTypeOfRow) ? annexTypeList : [annexTypeOfRow, ...annexTypeList]).map(t => (
                                        <option key={t} value={t}>{t}</option>
                                      ))}
                                    </select>
                                  </td>

                                  {/* Mineur */}
                                  <td className="p-2 border-r border-slate-200">
                                    <EmployeeCell
                                      matricule={row.minerMatricule}
                                      name={row.minerName}
                                      onKeyDown={handleKeyDown}
                                      onChange={(mat) => updateBoulonnageCell(shiftName, idx, 'minerMatricule', mat)}
                                      employees={employees}
                                      placeholder="Mineur..."
                                      plannedMatricule={plan.minerMatricule}
                                    />
                                  </td>

                                  {/* Aide-Mineur */}
                                  <td className="p-2 border-r border-slate-200">
                                    <EmployeeCell
                                      matricule={row.assistantMatricule}
                                      name={row.assistantName}
                                      onKeyDown={handleKeyDown}
                                      onChange={(mat) => updateBoulonnageCell(shiftName, idx, 'assistantMatricule', mat)}
                                      employees={employees}
                                      placeholder="Aide-mineur..."
                                      plannedMatricule={plan.assistantMatricule}
                                    />
                                  </td>

                                  {/* Planifié : détail du plan, en lecture seule */}
                                  <td className="p-2 border-r border-slate-200 text-[10.5px] font-semibold text-slate-500 bg-slate-50/30">
                                    {plan.chantierId ? annexDetailText(plan) : '—'}
                                  </td>

                                  {/* Réalisé : champs propres au type */}
                                  <td className="p-2 border-r border-slate-200 bg-emerald-50/40">
                                    <AnnexRealCell
                                      type={annexTypeOfRow}
                                      row={row}
                                      sondages={(chantiers.find(c => c.id === row.chantierId)?.sondages || []) as ChantierSondage[]}
                                      sondageStatusOf={(sd) => sondageStatus(sd, allProductionDocs.filter(d => isSealedRegister(d) && String(d.date || d.id) !== selectedDate))}
                                      onField={(f, val) => updateBoulonnageCell(shiftName, idx, f as keyof ExcelBoulonnage, val)}
                                      onKeyDown={handleKeyDown}
                                    />
                                  </td>

                                  {/* Action */}
                                  {structureEditMode && (
                                    <td className="p-1 text-center">
                                      <button
                                        type="button"
                                        onClick={() => { const vide = !!(rowWrapper?.plan?.chantierId); deleteBoulonnageRow(shiftName, idx); if (vide) notify({ type: 'info', title: 'Ligne prévue vidée', message: 'Cette ligne vient du planning : elle reste « prévue, non réalisée » et une explication sera demandée.' }); }}
                                        className="p-1 text-slate-400 hover:text-red-600 transition-colors"
                                        title="Vider / supprimer la ligne"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </td>
                                  )}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      {boulonnageRows.length === 0 && (
                        <div className="bg-amber-50/50 border border-amber-200 rounded-xl p-6 text-center max-w-xl mx-auto my-4 shadow-xs" id={`empty_boulonnage_plan_${shiftName.replace(/\s+/g, '_')}`}>
                          <div className="w-12 h-12 rounded-full bg-amber-100 flex items-center justify-center mx-auto mb-3">
                            <AlertTriangle className="w-6 h-6 text-amber-600" />
                          </div>
                          <h4 className="text-xs font-black uppercase text-amber-900 tracking-wider mb-2">
                            Planification Non Saisie — {shiftName}
                          </h4>
                          <p className="text-[11px] text-amber-800 font-bold leading-relaxed">
                            Aucun travail annexe n'a été planifié pour le <span className="underline">{shiftName}</span> à cette date.
                            Veuillez d'abord saisir le chantier et l'équipe dans la <span className="underline">Planification</span> pour pouvoir ajouter le réalisé.
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
  );
};
