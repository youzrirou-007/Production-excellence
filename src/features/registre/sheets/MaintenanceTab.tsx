import { Wrench, Sun, CloudSun, Moon, Star, Plus, Trash2, AlertTriangle } from 'lucide-react';
import { toFixedFr } from '../../../lib/formatNumber';
import { KpiCard } from '../../../components/KpiCard';
import { EmployeeCell } from '../components/EmployeeCell';

export interface RenderMaintenanceTabDeps {
  addMaintenanceRow: any;
  deleteMaintenanceRow: any;
  employees: any;
  getEmployeeName: any;
  getPostState: any;
  handleKeyDown: any;
  platformSettings: any;
  structureEditMode: any;
  updateMaintenanceCell: any;
}

/** Bloc JSX déplacé tel quel depuis src/pages/Production.tsx (composant Production, ligne 2518 à l'extraction) : texte identique mot pour mot ; les variables lues sont passées dans `deps`, sous le même nom. */
export const renderMaintenanceTab = (deps: RenderMaintenanceTabDeps) => {
  const { addMaintenanceRow, deleteMaintenanceRow, employees, getEmployeeName, getPostState, handleKeyDown, platformSettings, structureEditMode, updateMaintenanceCell } = deps;
  return (
              <div className="space-y-8">
                <div className="bg-purple-50/50 p-4 border border-purple-500/20 rounded mb-1">
                  <h3 className="text-xs font-black uppercase text-slate-800 tracking-wider flex items-center gap-2">
                    <Wrench className="w-4 h-4 text-[#8B0000]" /> Brigade Mobile de diagnostic/mécanique souterraine
                  </h3>
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mt-1">
                    Saisie des interventions de maintenance préventive et curative effectuées par la brigade mobile souterraine sur l'ensemble des postes.
                  </p>
                </div>

                {/* Synthèse Consolidée Journée — 3 Postes */}
                {(() => {
                  const p1Rows = getPostState('Poste 1').maintenanceRows || [];
                  const p2Rows = getPostState('Poste 2').maintenanceRows || [];
                  const p3Rows = getPostState('Poste 3').maintenanceRows || [];

                  const getHours = (rows: any[]) =>
                    rows.reduce((sum, r) => sum + (Number(r.reel?.hoursSpent) || 0), 0);

                  const getInterventions = (rows: any[]) =>
                    rows.filter(r => (r.reel?.workDescription || r.reel?.agentMatricule || r.workDescription || r.agentMatricule)).length;

                  const formatHours = (val: number) => {
                    const rounded = Math.round(val * 10) / 10;
                    return Number.isInteger(rounded) ? rounded : toFixedFr(rounded, 1);
                  };

                  const p1Hours = getHours(p1Rows);
                  const p2Hours = getHours(p2Rows);
                  const p3Hours = getHours(p3Rows);
                  const totalDayHours = p1Hours + p2Hours + p3Hours;

                  const p1Count = getInterventions(p1Rows);
                  const p2Count = getInterventions(p2Rows);
                  const p3Count = getInterventions(p3Rows);
                  const totalDayInterventions = p1Count + p2Count + p3Count;

                  const allRows = [...p1Rows, ...p2Rows, ...p3Rows];
                  const machineSet = new Set<string>();
                  allRows.forEach(r => {
                    const eng = r.reel?.engineId || r.reel?.engineCode;
                    if (eng && String(eng).trim()) machineSet.add(String(eng).trim());
                  });
                  const machinesList = Array.from(machineSet);

                  return (
                    <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-sm">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 mb-3 border-b border-slate-200 gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700">
                            <Wrench className="w-4 h-4" />
                          </span>
                          <div>
                            <h4 className="text-xs font-black uppercase tracking-wider text-slate-800">
                              Synthèse consolidée de la journée — Brigade technique souterraine
                            </h4>
                            <p className="text-[10px] text-slate-500 font-medium">
                              Cumul des interventions mécaniques, électriques et de chaudronnerie sur les 3 postes
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-mono font-bold bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-1 rounded-md">
                            {formatHours(totalDayHours)} h cumulées / {totalDayInterventions} intervention{totalDayInterventions > 1 ? 's' : ''}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <KpiCard layout="stack" label="Poste 1 (matin)" icon={<Sun className="w-5 h-5" />}
                          value={formatHours(p1Hours)} unit="h" note={`${p1Count} interv.`} />
                        <KpiCard layout="stack" label="Poste 2 (après-midi)" icon={<CloudSun className="w-5 h-5" />}
                          value={formatHours(p2Hours)} unit="h" note={`${p2Count} interv.`} />
                        <KpiCard layout="stack" label="Poste 3 (nuit)" icon={<Moon className="w-5 h-5" />}
                          value={formatHours(p3Hours)} unit="h" note={`${p3Count} interv.`} />
                        <KpiCard layout="stack" label="Total journée" icon={<Star className="w-5 h-5" />}
                          value={formatHours(totalDayHours)} unit="h" note={`${totalDayInterventions} interv.`} />
                      </div>

                      {machinesList.length > 0 && (
                        <div className="mt-3 pt-2.5 border-t border-slate-200 flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="font-bold text-slate-500 uppercase text-[9px] tracking-wider mr-1">
                            Engins entretenus ({machinesList.length}) :
                          </span>
                          {machinesList.map((m, i) => (
                            <span
                              key={i}
                              className="px-2 py-0.5 rounded bg-slate-50 border border-slate-200 text-slate-700 font-mono text-[9.5px] font-bold"
                            >
                              {m}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {['Poste 1', 'Poste 2', 'Poste 3'].map((shiftName) => {
                  const { maintenanceRows } = getPostState(shiftName);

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

                        {structureEditMode && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => addMaintenanceRow(shiftName)}
                              className="bg-[#00BFFF] hover:bg-[#00BFFF]/95 text-white font-black text-[10px] uppercase px-3 py-1.5 flex items-center gap-1.5 transition-all shadow-sm rounded cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" /> Ajouter une ligne ({shiftName})
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Maintenance details table */}
                      <div className="overflow-x-auto rounded border border-slate-200 bg-white">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-slate-100 border-b border-slate-300 text-slate-700 font-extrabold uppercase text-[10px] tracking-wider">
                              <th className="p-2 text-[10px] font-black uppercase text-center w-12 border-r border-slate-200 text-slate-500 bg-slate-50 sticky top-0 left-0 z-30">#</th>
                              <th className="p-2 text-[10px] font-black uppercase w-48 border-r border-slate-200 text-slate-700 bg-slate-100 sticky top-0 left-12 z-30 shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">Rôle prévu</th>
                              <th className="p-2 text-[10px] font-black uppercase w-32 border-r border-slate-200 text-slate-700">Spécialiste (nom / matricule)</th>
                              <th className="p-2 text-[10px] font-black uppercase w-44 border-r border-slate-200 text-slate-700">Nom du spécialiste</th>
                              <th className="p-2 text-[10px] font-black uppercase w-48 border-r border-slate-200 text-slate-700">Engin concerné</th>
                              <th className="p-2 text-[10px] font-black uppercase w-20 border-r border-slate-200 text-center text-slate-700">Durée (h)</th>
                              <th className="p-2 text-[10px] font-black uppercase border-r border-slate-200 text-slate-700">Description : diagnostic / remise en route</th>
                              {structureEditMode && <th className="p-2 text-[10px] font-black uppercase text-center w-14 text-slate-700">Action</th>}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-[11px]">
                            {maintenanceRows.map((rowWrapper, idx) => {
                              const row = rowWrapper.reel;
                              const agentValName = getEmployeeName(row.agentMatricule);

                              return (
                                <tr key={rowWrapper.rowId || idx} className="hover:bg-slate-50 transition-colors">
                                  <td className="p-2 font-mono text-slate-500 bg-slate-50 text-center font-bold border-r border-slate-200 sticky left-0 z-20">{idx + 1}</td>
                                  <td className="p-2 border-r border-slate-200 bg-[#faf5ff] sticky left-12 z-20 shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">
                                    {(() => {
                                      // Le rôle vient de la planification (ex. « MÉCANICIEN 1 », « ÉLECTRICIEN »).
                                      // On garde TOUJOURS la valeur planifiée sélectionnée : on l'ajoute comme
                                      // option si elle ne fait pas déjà partie des rôles standard, pour qu'elle
                                      // s'affiche au lieu de retomber sur « Choisir Rôle ».
                                      const current = row.roleLabel || '';
                                      const baseOptions = ['MÉCANICIEN', 'CHAUDRONNIER', 'ÉLECTRICIEN'];
                                      const options = current && !baseOptions.includes(current)
                                        ? [current, ...baseOptions]
                                        : baseOptions;
                                      return (
                                        <select onKeyDown={handleKeyDown}
                                          value={current}
                                          onChange={e => updateMaintenanceCell(shiftName, idx, 'roleLabel', e.target.value)}
                                          className="w-full font-black text-purple-900 border border-slate-200 bg-white p-1 rounded-none text-xs text-slate-700"
                                        >
                                          {!current && <option value="">-- Choisir le rôle --</option>}
                                          {options.map(opt => (
                                            <option key={opt} value={opt}>{opt}</option>
                                          ))}
                                        </select>
                                      );
                                    })()}
                                  </td>
                                  <td className="p-2 border-r border-slate-200">
                                    <EmployeeCell
                                      matricule={row.agentMatricule}
                                      name={row.agentName}
                                      onKeyDown={handleKeyDown}
                                      onChange={(mat) => updateMaintenanceCell(shiftName, idx, 'agentMatricule', mat)}
                                      employees={employees}
                                      placeholder="Spécialiste..."
                                      plannedMatricule={rowWrapper.plan?.agentMatricule || ''}
                                    />
                                  </td>
                                  <td className="p-2 border-r border-slate-200 text-xs text-slate-500 font-bold bg-slate-50/30">
                                    {agentValName ? agentValName.replace(/\s*\(([^()]*)\)\s*$/, '') : '—'}
                                  </td>
                                  <td className="p-2 border-r border-slate-200">
                                    <select onKeyDown={handleKeyDown}
                                      value={row.engineId || row.engineCode || ''}
                                      onChange={e => updateMaintenanceCell(shiftName, idx, 'engineId', e.target.value)}
                                      className="w-full border border-slate-200 p-1 font-mono text-xs"
                                    >
                                      <option value="">(Aucun engin repéré)</option>
                                      {platformSettings.engines.map(eng => <option key={eng} value={eng}>{eng}</option>)}
                                    </select>
                                  </td>
                                  <td className="p-2 border-r border-slate-200 text-center font-mono">
                                    <input onKeyDown={handleKeyDown}
                                      type="number"
                                      step="any"
                                      min="0"
                                      value={row.hoursSpent === 0 ? '' : row.hoursSpent}
                                      placeholder="0"
                                      onChange={e => updateMaintenanceCell(shiftName, idx, 'hoursSpent', Number(e.target.value))}
                                      className="w-14 text-center p-1 border border-slate-200 select-all"
                                    />
                                  </td>
                                  <td className="p-2 border-r border-slate-200">
                                    <input onKeyDown={handleKeyDown}
                                      type="text"
                                      placeholder="Vidange de carter moteur, changement tuyauterie hydraulique..."
                                      value={row.workDescription}
                                      onChange={e => updateMaintenanceCell(shiftName, idx, 'workDescription', e.target.value)}
                                      className="w-full border-0 outline-none uppercase bg-transparent text-slate-700 placeholder:text-slate-500"
                                    />
                                  </td>
                                  {structureEditMode && (
                                    <td className="p-1 text-center">
                                      <button
                                        type="button"
                                        onClick={() => deleteMaintenanceRow(shiftName, idx)}
                                        className="p-1 text-slate-400 hover:text-red-600 transition-colors"
                                        title="Supprimer la ligne"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </td>
                                  )}
                                </tr>
                              );
                            })}
                            {maintenanceRows.length === 0 ? (
                              <tr>
                                <td colSpan={structureEditMode ? 8 : 7} className="text-center p-8 bg-amber-50/20 text-amber-900 border border-amber-200">
                                  <div className="flex flex-col items-center justify-center py-4 space-y-2 max-w-md mx-auto">
                                    <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                                    <p className="font-bold text-xs uppercase tracking-wider text-amber-950">Planification Non Saisie — {shiftName}</p>
                                    <p className="text-[10px] text-amber-800 font-bold leading-relaxed">
                                      Aucune planification de brigade de maintenance souterraine n'a été enregistrée pour le <span className="underline">{shiftName}</span> à cette date.
                                      Veuillez d'abord planifier l'équipe de maintenance dans la <span className="underline">Planification</span> pour pouvoir enregistrer son réalisé.
                                    </p>
                                  </div>
                                </td>
                              </tr>
                            ) : (
                              <>
                                {/* Totals Row */}
                                {(() => {
                                  const totalHours = maintenanceRows.reduce(
                                    (sum, r) => sum + (Number(r.reel?.hoursSpent) || 0),
                                    0
                                  );
                                  const interventionsCount = maintenanceRows.filter(
                                    r => (r.reel?.workDescription || r.reel?.agentMatricule)
                                  ).length;
                                  const roundedTotal = Math.round(totalHours * 10) / 10;
                                  const formattedTotal = Number.isInteger(roundedTotal) ? roundedTotal : toFixedFr(roundedTotal, 1);

                                  return (
                                    <>
                                      <tr className="bg-slate-50 text-slate-800 font-extrabold text-[11px] border-t-2 border-slate-300">
                                        <td colSpan={5} className="p-3 uppercase text-right tracking-wider text-slate-600 font-black">Totaux de Poste (Maintenance - {shiftName})</td>
                                        
                                        {/* Durée (h) */}
                                        <td className="p-3 text-center bg-purple-50 text-purple-900 font-mono font-black border-r border-slate-200">
                                          {formattedTotal} h
                                        </td>
                                        
                                        {/* Description & Action */}
                                        <td colSpan={structureEditMode ? 2 : 1} className="p-3"></td>
                                      </tr>

                                      <tr className="bg-slate-100 text-slate-800 font-black text-[11px] border-t border-slate-300">
                                        <td colSpan={5} className="p-3 text-right text-slate-600 uppercase font-black">Analyse SMI :</td>
                                        <td colSpan={structureEditMode ? 3 : 2} className="p-3 text-center bg-purple-500/10 text-purple-900 tracking-wide uppercase font-black">
                                          <Wrench className="w-4 h-4 inline-block mr-1 align-[-2px]" />Indisponibilité de l'engin : <span className="text-xs font-black font-mono ml-1.5">{formattedTotal} h d'arrêt / {interventionsCount} interventions</span>
                                        </td>
                                      </tr>
                                    </>
                                  );
                                })()}
                              </>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })}
              </div>
  );
};
