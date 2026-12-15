import { Wrench, Trash2 } from 'lucide-react';
import { handleKeyDown } from '../editing/keyboard';
import { MatriculeAutocomplete } from '../../../components/MatriculeAutocomplete';

export interface RenderMaintenanceSheetDeps {
  addRowToMaintenance: any;
  deleteMaintenanceRowAt: any;
  employees: any;
  getEmployeeName: any;
  maintenanceRowsByPost: any;
  platformSettings: any;
  updateMaintenanceCell: any;
}

/** Bloc JSX déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 2304 à l'extraction) : texte identique mot pour mot ; les variables lues sont passées dans `deps`, sous le même nom. */
export const renderMaintenanceSheet = (deps: RenderMaintenanceSheetDeps) => {
  const { addRowToMaintenance, deleteMaintenanceRowAt, employees, getEmployeeName, maintenanceRowsByPost, platformSettings, updateMaintenanceCell } = deps;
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
                    const rowsForPost = maintenanceRowsByPost[p] || [];

                    return (
                      <div key={p} className="p-[1.5px] bg-gradient-to-r from-[#ffd700] via-[#f59e0b] to-[#b8860b] rounded-2xl shadow-sm">
                        <div className="bg-white p-4 rounded-2xl h-full">
                        {/* Shifty/Post block banner */}
                        <div className="flex flex-col items-center justify-center mb-5 mt-1 select-none">
                          <h4 className="text-[13px] font-black uppercase tracking-[0.25em] flex items-center gap-2">
                            <Wrench className="w-3.5 h-3.5 text-minage" />
                            <span className="bg-gradient-to-r from-[#8a660d] via-[#b8860b] to-[#8a660d] bg-clip-text text-transparent">
                              {p}
                            </span>
                            <span className="font-extrabold tracking-normal text-[11px] bg-gradient-to-r from-[#8a660d] via-[#b8860b] to-[#8a660d] bg-clip-text text-transparent">
                              ({postHoursLabels[p]})
                            </span>
                          </h4>
                          <div className="w-16 h-[1.5px] bg-gradient-to-r from-transparent via-[#b8860b]/35 to-transparent mt-1.5" />
                        </div>

                        <div className="overflow-x-auto scrollbar-thin overscroll-x-contain text-[11px] border border-slate-200 rounded-xl bg-white shadow-sm">
                          <table className="w-full text-left border-collapse min-w-[700px]">
                            <thead>
                              <tr className="bg-[#0f172a] text-white border-b-2 border-minage select-none text-[9.5px] font-extrabold tracking-wider uppercase">
                                <th className="p-3 text-center w-8 bg-slate-900 border-r border-slate-700/40 text-minage-bright font-black sticky top-0 left-0 z-30">#</th>
                                <th className="p-3 w-40 border-r border-slate-700/40 bg-slate-900 text-minage-bright font-black tracking-[0.08em] sticky top-0 left-8 z-30 border-l-2 border-l-[#b8860b] shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">Rôle fixe SMI</th>
                                <th className="p-3 w-28 border-r border-slate-700/40 text-slate-300 font-semibold tracking-[0.08em]">Matricule du spécialiste</th>
                                <th className="p-3 w-44 border-r border-slate-700/40 text-slate-300 font-semibold tracking-[0.08em]">Nom du spécialiste</th>
                                <th className="p-3 w-52 border-r border-slate-700/40 text-slate-300 font-semibold tracking-[0.08em]">Engin d'intervention</th>
                                <th className="p-3 w-20 border-r border-slate-700/40 text-center text-slate-300 font-semibold">Heures</th>
                                <th className="p-3 border-r border-slate-700/40 text-slate-300 font-semibold">Opérations de maintenance planifiées</th>
                                <th className="p-3 text-center w-12 border-l border-slate-700/40 text-amber-200 font-black">Actions</th>
                              </tr>
                            </thead>
                            <tbody>
                              {rowsForPost.map((row, idx) => {
                                const expertValidName = getEmployeeName(row.agentMatricule);

                                return (
                                  <tr key={(row as any)._rk || idx} className="border-b border-slate-300 even:bg-slate-50/70 hover:bg-amber-50/50 focus-within:bg-amber-50/70">
                                    <td className="p-2 px-3 text-[10px] font-mono text-slate-500 text-center bg-slate-50 border-r border-slate-300 sticky left-0 z-20">{idx + 1}</td>
                                    <td className="p-2 px-3 border-r border-slate-300 font-extrabold uppercase text-purple-700 bg-purple-50/90 text-[10.5px] sticky left-8 z-20 shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">
                                      {row.custom ? (
                                        <select onKeyDown={handleKeyDown}
                                          value={row.roleLabel}
                                          onChange={e => updateMaintenanceCell(p, idx, 'roleLabel', e.target.value)}
                                          className="w-full bg-transparent border-0 outline-none font-extrabold uppercase text-purple-700 text-[10.5px] cursor-pointer"
                                          title="Choisir le rôle de cette ligne"
                                        >
                                          <option value="MÉCANICIEN">Mécanicien</option>
                                          <option value="CHAUDRONNIER">Chaudronnier</option>
                                          <option value="ÉLECTRICIEN">Électricien</option>
                                        </select>
                                      ) : (
                                        row.roleLabel
                                      )}
                                    </td>
                                    <td className="p-2 px-2.5 border-r border-slate-300 min-w-[110px] focus-within:ring-2 focus-within:ring-purple-200 focus-within:bg-purple-50/10">
                                      <MatriculeAutocomplete onKeyDown={handleKeyDown}
                                        value={row.agentMatricule}
                                        onChange={(matricule) => updateMaintenanceCell(p, idx, 'agentMatricule', matricule)}
                                        employees={employees}
                                        fonctions={(() => {
                                          const norm = (row.roleLabel || '').toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
                                          if (norm.includes('MECANICIEN')) return ['MECANICIEN'];
                                          if (norm.includes('ELECTRICIEN')) return ['ELECTRICIEN'];
                                          if (norm.includes('CHAUDRONNIER')) return ['CHAUDRONNIER'];
                                          return ['MECANICIEN', 'CHAUDRONNIER', 'ELECTRICIEN'];
                                        })()}
                                        placeholder="M-..."
                                        post={p}
                                      />
                                    </td>
                                    <td className="p-2 px-3 border-r border-slate-300 text-[11px] font-extrabold text-slate-700 bg-slate-50/50">
                                      {expertValidName ? expertValidName.split(' (')[0] : (row.agentMatricule ? 'Matricule inconnu' : '—')}
                                    </td>
                                    <td className="p-2 px-2.5 border-r border-slate-300 focus-within:ring-2 focus-within:ring-purple-200">
                                      <select onKeyDown={handleKeyDown}
                                        value={row.engineId}
                                        onChange={e => updateMaintenanceCell(p, idx, 'engineId', e.target.value)}
                                        className="w-full text-[11px] font-semibold border-0 outline-none bg-transparent p-0 text-slate-800"
                                      >
                                        <option value="">(Aucun engin repéré)</option>
                                        {(platformSettings?.engines || []).map(eng => (
                                          <option key={eng} value={eng}>
                                            {eng}
                                          </option>
                                        ))}
                                      </select>
                                    </td>
                                    <td className="p-2 px-2 text-center border-r border-slate-300 focus-within:ring-2 focus-within:ring-purple-200">
                                      <input onKeyDown={handleKeyDown}
                                        type="number"
                                        min={0}
                                        step={0.5}
                                        value={row.hoursSpent}
                                        onChange={e => updateMaintenanceCell(p, idx, 'hoursSpent', Number(e.target.value))}
                                        className="w-full text-[11px] font-mono text-center outline-none bg-transparent p-0 text-slate-800 font-bold"
                                      />
                                    </td>
                                    <td className="p-2 px-3 border-r border-slate-300 focus-within:ring-2 focus-within:ring-purple-200">
                                      <input onKeyDown={handleKeyDown}
                                        type="text"
                                        placeholder="Visite périodique des 250h, graissage, vidange pont..."
                                        value={row.workDescription}
                                        onChange={e => updateMaintenanceCell(p, idx, 'workDescription', e.target.value)}
                                        className="w-full text-[11px] border-0 outline-none bg-transparent p-0 uppercase text-slate-700 font-medium placeholder:text-slate-500"
                                      />
                                    </td>
                                    <td className="p-2 text-center">
                                      <button
                                        type="button"
                                        onClick={() => deleteMaintenanceRowAt(p, idx)}
                                        title="Supprimer cette ligne"
                                        className="text-red-400 hover:text-red-700 p-1.5 rounded transition-colors"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        {/* Button for dynamic row addition */}
                        <div className="flex justify-end mt-3">
                          <button
                            type="button"
                            onClick={() => addRowToMaintenance(p)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[9px] font-black uppercase text-purple-600 bg-purple-50 hover:bg-purple-100/70 border border-purple-200/50 rounded-lg transition-all cursor-pointer shadow-xs"
                          >
                            <span>+ Ajouter une ligne</span>
                          </button>
                        </div>
                      </div>
                    </div>
                    );
                  });
                })()}
              </div>
  );
};
