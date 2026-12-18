import { getWagonsTargetForDate } from '../../../lib/wagonsTarget';
import { POST_HOURS } from '../lib/rows';
import { Train, CalendarDays, ClipboardList } from 'lucide-react';
import { MatriculeAutocomplete } from '../../../components/MatriculeAutocomplete';
import { handleKeyDown } from '../editing/keyboard';
import { Time24Input } from '../components/Time24Input';

export interface RenderExtractionSheetDeps {
  employees: any;
  extractionRowsByPost: any;
  getEmployeeName: any;
  platformSettings: any;
  postHoursLabels: any;
  posts: any;
  selectedDate: any;
  updateExtractionCell: any;
}

/** Bloc JSX déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 2069 à l'extraction) : texte identique mot pour mot ; les variables lues sont passées dans `deps`, sous le même nom. */
export const renderExtractionSheet = (deps: RenderExtractionSheetDeps) => {
  const { employees, extractionRowsByPost, getEmployeeName, platformSettings, postHoursLabels, posts, selectedDate, updateExtractionCell } = deps;
  return (
                <div className="space-y-8">
                  {posts.map(p => {
                    const rowsForPost = extractionRowsByPost[p] || [];
                    const row = rowsForPost[0] || {
                      chantierName: 'Extraction Bure N340 Imiter Est',
                      treuilliste: '',
                      equipier1: '',
                      equipier2: '',
                      equipier3: '',
                      equipier4: '',
                      wagonsTarget: getWagonsTargetForDate(platformSettings, selectedDate),
                      sterileBureImiterEst: 0,
                      startTime: POST_HOURS[p].start,
                      endTime: POST_HOURS[p].end
                    };
                    const idx = 0;
                    const tName = getEmployeeName(row.treuilliste);
                    const eq1Name = getEmployeeName(row.equipier1);
                    const eq2Name = getEmployeeName(row.equipier2);
                    const eq3Name = getEmployeeName(row.equipier3);
                    const eq4Name = getEmployeeName(row.equipier4);

                    return (
                      <div key={p} className="p-[1.5px] bg-gradient-to-r from-[#ffd700] via-[#f59e0b] to-[#b8860b] rounded-2xl shadow-sm">
                        <div className="bg-white p-4 rounded-2xl h-full">
                        {/* Shifty/Post block banner */}
                        <div className="flex flex-col items-center justify-center mb-5 mt-1 select-none">
                          <h4 className="text-[13px] font-black uppercase tracking-[0.25em] flex items-center gap-2">
                            <Train className="w-4 h-4 text-minage" />
                            <span className="bg-gradient-to-r from-[#8a660d] via-[#b8860b] to-[#8a660d] bg-clip-text text-transparent">
                              {p}
                            </span>
                            <span className="font-extrabold tracking-normal text-[11px] bg-gradient-to-r from-[#8a660d] via-[#b8860b] to-[#8a660d] bg-clip-text text-transparent">
                              ({postHoursLabels[p]})
                            </span>
                          </h4>
                          <div className="w-16 h-[1.5px] bg-gradient-to-r from-transparent via-[#b8860b]/35 to-transparent mt-1.5" />
                        </div>

                        <div className="max-w-4xl mx-auto">
                          <div 
                            data-card-container="true"
                            className="bg-white border border-slate-200 p-6 shadow-md rounded-2xl space-y-6"
                          >
                            {/* Title Header */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
                              <div>
                                <h3 className="text-lg font-black uppercase text-slate-800 mt-1 tracking-wide">
                                  Extraction Bure N340 Imiter Est
                                </h3>
                              </div>
                              <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase bg-emerald-50/70 text-emerald-700 px-3 py-1 rounded-lg border border-emerald-200/50 shadow-sm">
                                <CalendarDays className="w-3.5 h-3.5" /> Planification du poste
                              </span>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                              {/* Left Block: Personnel Assignations */}
                              <div className="space-y-4">
                                <div className="border-b border-slate-100 pb-1.5">
                                  <h4 className="text-[11px] font-extrabold uppercase text-slate-600 tracking-wider select-none">
                                    Assignations de l'équipe
                                  </h4>
                                </div>

                                {/* Treuilliste */}
                                <div className="bg-slate-50/60 border border-slate-200 p-3 shadow-none rounded-xl">
                                  <label className="block text-[9.5px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                                    Treuilliste Prévu
                                  </label>
                                  <MatriculeAutocomplete onKeyDown={handleKeyDown}
                                    value={row.treuilliste || ''}
                                    onChange={(matricule) => updateExtractionCell(p, idx, 'treuilliste', matricule)}
                                    employees={employees}
                                    fonctions={['TREUILLISTE']}
                                    post={p}
                                    placeholder="Saisir matricule..."
                                  />
                                  <span className="text-[11px] text-sky-700 block truncate max-w-full font-extrabold mt-1.5">
                                    {tName || 'Aucun treuilliste affecté'}
                                  </span>
                                </div>

                                {/* Crew grid */}
                                <div className="grid grid-cols-2 gap-3">
                                  <div className="bg-slate-50/60 border border-slate-200 p-3 shadow-none rounded-xl">
                                    <label className="block text-[9px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                                      Équipier Prévu 1
                                    </label>
                                    <MatriculeAutocomplete onKeyDown={handleKeyDown}
                                      value={row.equipier1 || ''}
                                      onChange={(matricule) => updateExtractionCell(p, idx, 'equipier1', matricule)}
                                      employees={employees}
                                      fonctions={['OUVRIER']}
                                      post={p}
                                      placeholder="Matricule..."
                                    />
                                    <span className="text-[10px] text-slate-600 block truncate max-w-full font-bold mt-1">
                                      {eq1Name || '(Vide)'}
                                    </span>
                                  </div>

                                  <div className="bg-slate-50/60 border border-slate-200 p-3 shadow-none rounded-xl">
                                    <label className="block text-[9px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                                      Équipier Prévu 2
                                    </label>
                                    <MatriculeAutocomplete onKeyDown={handleKeyDown}
                                      value={row.equipier2 || ''}
                                      onChange={(matricule) => updateExtractionCell(p, idx, 'equipier2', matricule)}
                                      employees={employees}
                                      fonctions={['OUVRIER']}
                                      post={p}
                                      placeholder="Matricule..."
                                    />
                                    <span className="text-[10px] text-slate-600 block truncate max-w-full font-bold mt-1">
                                      {eq2Name || '(Vide)'}
                                    </span>
                                  </div>

                                  <div className="bg-slate-50/60 border border-slate-200 p-3 shadow-none rounded-xl">
                                    <label className="block text-[9px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                                      Équipier Prévu 3
                                    </label>
                                    <MatriculeAutocomplete onKeyDown={handleKeyDown}
                                      value={row.equipier3 || ''}
                                      onChange={(matricule) => updateExtractionCell(p, idx, 'equipier3', matricule)}
                                      employees={employees}
                                      fonctions={['OUVRIER']}
                                      post={p}
                                      placeholder="Matricule..."
                                    />
                                    <span className="text-[10px] text-slate-600 block truncate max-w-full font-bold mt-1">
                                      {eq3Name || '(Vide)'}
                                    </span>
                                  </div>

                                  <div className="bg-slate-50/60 border border-slate-200 p-3 shadow-none rounded-xl">
                                    <label className="block text-[9px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                                      Équipier Prévu 4
                                    </label>
                                    <MatriculeAutocomplete onKeyDown={handleKeyDown}
                                      value={row.equipier4 || ''}
                                      onChange={(matricule) => updateExtractionCell(p, idx, 'equipier4', matricule)}
                                      employees={employees}
                                      fonctions={['OUVRIER']}
                                      post={p}
                                      placeholder="Matricule..."
                                    />
                                    <span className="text-[10px] text-slate-600 block truncate max-w-full font-bold mt-1">
                                      {eq4Name || '(Vide)'}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              {/* Right Block: Metrics & Schedule */}
                              <div className="space-y-4">
                                <div className="border-b border-slate-100 pb-1.5">
                                  <h4 className="text-[11px] font-extrabold uppercase text-slate-600 tracking-wider select-none">
                                    Objectifs & Horaires
                                  </h4>
                                </div>

                                {/* Hours */}
                                <div className="grid grid-cols-2 gap-3">
                                  <div className="bg-slate-50/60 border border-slate-200 p-3 shadow-none rounded-xl">
                                    <label className="block text-[9.5px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                                      Heure Début Prévue
                                    </label>
                                    <Time24Input onKeyDown={handleKeyDown}
                                      value={row.startTime || POST_HOURS[p].start}
                                      onChange={v => updateExtractionCell(p, idx, 'startTime', v)}
                                      label="Heure de début prévue"
                                    />
                                  </div>

                                  <div className="bg-slate-50/60 border border-slate-200 p-3 shadow-none rounded-xl">
                                    <label className="block text-[9.5px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                                      Heure Fin Prévue
                                    </label>
                                    <Time24Input onKeyDown={handleKeyDown}
                                      value={row.endTime || POST_HOURS[p].end}
                                      onChange={v => updateExtractionCell(p, idx, 'endTime', v)}
                                      label="Heure de fin prévue"
                                    />
                                  </div>
                                </div>

                                {/* Target numbers */}
                                <div className="grid grid-cols-1 gap-3">
                                  <div className="bg-emerald-50/70 border border-emerald-100 p-3 shadow-none rounded-xl">
                                    <label className="block text-[9.5px] font-black text-emerald-800 uppercase tracking-wider mb-1.5">
                                      Cible Wagons
                                    </label>
                                    <input
                                      type="number"
                                      min="0"
                                      step={1}
                                      value={row.wagonsTarget}
                                      onKeyDown={handleKeyDown}
                                      onChange={e => updateExtractionCell(p, idx, 'wagonsTarget', Number(e.target.value))}
                                      className="w-full text-sm font-extrabold text-emerald-950 font-mono outline-none bg-transparent"
                                    />
                                  </div>

                                  {/* Inter-poste prévu : l'équipe restera 2 h de plus (décision de Yahya) */}
                                  <div className="bg-amber-50/70 border border-amber-200 p-3 rounded-xl sm:col-span-2">
                                    <label className="flex items-center gap-2 text-[10px] font-black uppercase text-amber-900 cursor-pointer">
                                      <input type="checkbox" checked={row.interposte === true}
                                        onChange={e => updateExtractionCell(p, idx, 'interposte', e.target.checked)} />
                                      Poste avec inter-poste prévu (+2 h)
                                    </label>
                                    {row.interposte === true && (
                                      <div className="mt-2">
                                        <label className="block text-[9px] font-black text-amber-700 uppercase tracking-wider mb-1.5">Chef prévu pour l'inter-poste (facultatif)</label>
                                        <MatriculeAutocomplete onKeyDown={handleKeyDown}
                                          value={(row as any).interposteChef || ''}
                                          onChange={(matricule) => updateExtractionCell(p, idx, 'interposteChef', matricule)}
                                          employees={employees}
                                          fonctions={['CHEF']}
                                          post={p}
                                          placeholder="Matricule du chef..."
                                        />
                                      </div>
                                    )}
                                  </div>

                                </div>

                                
                              </div>
                            </div>

                            {/* Footer analysis info */}
                            <div className="border-t border-slate-200 pt-4 flex flex-wrap items-center justify-between gap-4 select-none text-[10px] font-mono font-black uppercase">
                              <div className="flex items-center gap-1.5 text-emerald-700">
                                <ClipboardList className="w-3.5 h-3.5 text-emerald-600" />
                                <span>Intervalle ciblé :</span>
                                <strong className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-100 px-2.5 py-0.5 rounded-md shadow-sm font-sans font-extrabold normal-case">
                                  8 min / wagon
                                </strong>
                              </div>
                              <span className="text-slate-500 text-[9px]">
                                Bure N340 Imiter Est • SMI HYDROMINES
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                    );
                  })}
                </div>
  );
};
