import { extractionMinutes, maxWagonsOf } from '../../../lib/extractionInterposte';
import { Layers, Sun, CloudSun, Moon, AlertTriangle, Lock, Pencil, Gauge, TrendingUp } from 'lucide-react';
import type { ExcelExtraction } from '../types';
import { toFixedFr } from '../../../lib/formatNumber';
import { readWagonsTarget } from '../../../lib/wagonsTarget';
import { EmployeeCell } from '../components/EmployeeCell';
import { renderTimeSelect } from '../components/TimeSelect';

export interface RenderExtractionTabDeps {
  employees: any;
  getEmployeeName: any;
  getPostState: any;
  handleKeyDown: any;
  p1ExtractionRows: any;
  p2ExtractionRows: any;
  p3ExtractionRows: any;
  updateExtractionCell: any;
  wagonsTargetOfRegisterDay: any;
}

/** Bloc JSX déplacé tel quel depuis src/pages/Production.tsx (composant Production, ligne 2036 à l'extraction) : texte identique mot pour mot ; les variables lues sont passées dans `deps`, sous le même nom. */
export const renderExtractionTab = (deps: RenderExtractionTabDeps) => {
  const { employees, getEmployeeName, getPostState, handleKeyDown, p1ExtractionRows, p2ExtractionRows, p3ExtractionRows, updateExtractionCell, wagonsTargetOfRegisterDay } = deps;
  return (
              <div className="space-y-8">
                <div className="bg-amber-50/50 p-4 border border-amber-500/20 rounded mb-1">
                  <h3 className="text-xs font-black uppercase text-[#8B0000] tracking-wider flex items-center gap-2">
                    <Layers className="w-4 h-4 text-[#00BFFF]" /> Extraction - Bure igoudrane N340 imiter est
                  </h3>
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mt-1">
                    Saisie et suivi des wagons de minerai et de stérile extraits par les treuils d'extraction sur chacun des trois postes.
                  </p>
                </div>

                {['Poste 1', 'Poste 2', 'Poste 3'].map((shiftName) => {
                  const { extractionRows } = getPostState(shiftName);

                  return (
                    <div key={shiftName} className="border border-slate-200 bg-white p-5 rounded-lg shadow-sm space-y-4">
                      {/* Shift Title with beautiful styling */}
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
                          {/* L'extraction n'a qu'une seule ligne par poste : pas de bouton « Ajouter une ligne ». */}
                        </div>
                      </div>

                      {/* Chef de poste read-only pulling from Minage */}
                      {(() => {
                        const { chiefName } = getPostState(shiftName);
                        return (
                          <div className="bg-slate-50 px-4 py-2 border border-slate-200 rounded flex items-center gap-3">
                            <span className="text-[10px] bg-[#8B0000] text-white px-2 py-1 font-black uppercase">
                              Chef de poste — Imiter Est
                            </span>
                            <span className="text-xs font-bold text-slate-800">
                              {chiefName || "(Aucun affecté)"}
                            </span>
                          </div>
                        );
                      })()}

                      {/* Extraction single details card */}
                      <div className="max-w-4xl mx-auto">
                         {(() => {
                          const rowWrapper = extractionRows[0];
                          if (!rowWrapper) {
                            return (
                              <div className="bg-amber-50/50 border border-amber-200 rounded-xl p-6 text-center max-w-xl mx-auto my-4 shadow-xs" id={`empty_extraction_plan_${shiftName.replace(/\s+/g, '_')}`}>
                                <div className="w-12 h-12 rounded-full bg-amber-100 flex items-center justify-center mx-auto mb-3">
                                  <AlertTriangle className="w-6 h-6 text-amber-600" />
                                </div>
                                <h4 className="text-xs font-black uppercase text-amber-900 tracking-wider mb-2">
                                  Planification Non Saisie — {shiftName}
                                </h4>
                                <p className="text-[11px] text-amber-800 font-bold leading-relaxed">
                                  Aucune planification d'extraction (treuil, wagonnage) n'a été enregistrée pour le <span className="underline">{shiftName}</span> à cette date.
                                  Veuillez d'abord planifier l'extraction dans la <span className="underline">Planification</span> pour pouvoir ajouter le réalisé.
                                </p>
                              </div>
                            );
                          }
                          const row = rowWrapper.reel;
                          const plan = rowWrapper.plan || {} as ExcelExtraction;
                          const idx = 0;
                          
                          // 6 h effectives (360 min), ou 8 h avec l'inter-poste (+2 h, décision de Yahya)
                          const workMin = extractionMinutes(row);
                          const maxWagons = maxWagonsOf(row);
                          const freqMin = row.wagonsActual > 0 ? toFixedFr((workMin / row.wagonsActual), 1) + ' min' : '—';

                          const pTreuillisteName = getEmployeeName(plan.treuilliste);
                          const rTreuillisteName = getEmployeeName(row.treuilliste);

                          const pEq1Name = getEmployeeName(plan.equipier1);
                          const rEq1Name = getEmployeeName(row.equipier1);

                          const pEq2Name = getEmployeeName(plan.equipier2);
                          const rEq2Name = getEmployeeName(row.equipier2);

                          const pEq3Name = getEmployeeName(plan.equipier3);
                          const rEq3Name = getEmployeeName(row.equipier3);

                          const pEq4Name = getEmployeeName(plan.equipier4);
                          const rEq4Name = getEmployeeName(row.equipier4);

                          const treuillisteMismatch = !!(row.treuilliste && plan.treuilliste && row.treuilliste.trim().toUpperCase() !== plan.treuilliste.trim().toUpperCase());
                          const eq1Mismatch = !!(row.equipier1 && plan.equipier1 && row.equipier1.trim().toUpperCase() !== plan.equipier1.trim().toUpperCase());
                          const eq2Mismatch = !!(row.equipier2 && plan.equipier2 && row.equipier2.trim().toUpperCase() !== plan.equipier2.trim().toUpperCase());
                          const eq3Mismatch = !!(row.equipier3 && plan.equipier3 && row.equipier3.trim().toUpperCase() !== plan.equipier3.trim().toUpperCase());
                          const eq4Mismatch = !!(row.equipier4 && plan.equipier4 && row.equipier4.trim().toUpperCase() !== plan.equipier4.trim().toUpperCase());
                          const hasMismatch = treuillisteMismatch || eq1Mismatch || eq2Mismatch || eq3Mismatch || eq4Mismatch;

                          const wagonsTarget = readWagonsTarget(row.wagonsTarget) ?? wagonsTargetOfRegisterDay;   // case vidée = cible du jour, pas 0
                          const realWagons = row.wagonsActual || 0;
                          const realPct = wagonsTarget > 0 ? (realWagons / wagonsTarget) * 100 : 0;
                          const diffWagonsPct = wagonsTarget > 0 ? ((realWagons - wagonsTarget) / wagonsTarget) * 100 : 0;

                          let speedLabel = "Sous l'objectif";
                          let speedColor = 'bg-rose-50 text-rose-800 border-rose-200';
                          if (wagonsTarget === 0) {
                            if (realWagons === 0) {
                              speedLabel = "Pas d'extraction prévue";
                              speedColor = 'bg-slate-50 text-slate-600 border-slate-200';
                            } else {
                              speedLabel = 'Extraction non planifiée';
                              speedColor = 'bg-emerald-50 text-emerald-800 border-emerald-200';
                            }
                          } else if (diffWagonsPct >= 0) {
                            speedLabel = 'Objectif atteint';
                            speedColor = 'bg-emerald-50 text-emerald-800 border-emerald-200';
                          } else if (diffWagonsPct >= -15) {
                            speedLabel = "Proche de l'objectif";
                            speedColor = 'bg-sky-50 text-sky-800 border-sky-200';
                          }

                          // Cadence et Fréquence sur la même base (6 h, ou 8 h avec l'inter-poste), donc cadence = 60 / fréquence
                          const cadence = realWagons / (workMin / 60);
                          const overMax = realWagons > maxWagons; // plus vite que 8 min par wagon : impossible (avertissement, pas un blocage)

                          return (
                            <div 
                              data-card-container="true"
                              className="bg-[#F5F5F0] border-2 border-[#141414] p-6 shadow-[4px_4px_0px_0px_#141414] hover:shadow-[6px_6px_0px_0px_#141414] transition-all duration-150 flex flex-col space-y-6"
                            >
                              {/* Header */}
                              <div className="border-b-2 border-[#141414] pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div>
                                  <span className="text-[10px] font-black uppercase bg-[#8B0000] text-white px-2 py-1 font-mono tracking-wider">
                                    Poste Unique Consolidé
                                  </span>
                                  <h3 className="text-lg font-black uppercase text-slate-900 mt-1">
                                    Extraction Bure N340 Imiter Est
                                  </h3>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  {hasMismatch && (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-black uppercase bg-amber-100 text-amber-900 border border-amber-300 rounded leading-none select-none animate-pulse" title="La composition réelle diffère de la planification">
                                      <AlertTriangle className="w-3 h-3 inline-block mr-0.5 align-[-2px]" /> Équipe ≠ Plan
                                    </span>
                                  )}
                                  <span className="inline-flex items-center gap-1 text-[10px] font-black bg-emerald-700 text-white px-3 py-1 uppercase border border-[#141414]">
                                    <Layers className="w-3.5 h-3.5 text-white" /> Treuils
                                  </span>
                                </div>
                              </div>

                              {/* Three column Swiss architecture: Plan, Real, Deviations */}
                              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

                                {/* Section 1: PLAN */}
                                <div className="space-y-4 bg-slate-200/50 p-4 border border-[#141414]/30 rounded">
                                  <div className="flex items-center gap-1.5 border-b border-[#141414]/25 pb-1">
                                    <Lock className="w-4 h-4 text-slate-500" />
                                    <h4 className="text-xs font-black uppercase text-slate-700 tracking-wider">
                                      1. Planification
                                    </h4>
                                  </div>

                                  <div className="space-y-3 text-[11px] font-bold text-slate-600">
                                    <div>
                                      <span className="block text-[8px] font-black text-slate-600 uppercase leading-none">Treuilliste prévu</span>
                                      <span className="font-mono text-slate-800 text-xs block truncate mt-0.5" title={pTreuillisteName}>
                                        {plan.treuilliste ? `${pTreuillisteName.split(' (')[0] || '—'} (${plan.treuilliste})` : '(Aucun)'}
                                      </span>
                                    </div>

                                    <div>
                                      <span className="block text-[8px] font-black text-slate-600 uppercase leading-none">Équipe prévue</span>
                                      <ul className="space-y-1 mt-1 font-mono text-slate-800">
                                        <li className="truncate" title={pEq1Name}>{plan.equipier1 ? `• ${pEq1Name.split(' (')[0] || '—'} (${plan.equipier1})` : '• Équipier 1 : (aucun)'}</li>
                                        <li className="truncate" title={pEq2Name}>{plan.equipier2 ? `• ${pEq2Name.split(' (')[0] || '—'} (${plan.equipier2})` : '• Équipier 2 : (aucun)'}</li>
                                        <li className="truncate" title={pEq3Name}>{plan.equipier3 ? `• ${pEq3Name.split(' (')[0] || '—'} (${plan.equipier3})` : '• Équipier 3 : (aucun)'}</li>
                                        <li className="truncate" title={pEq4Name}>{plan.equipier4 ? `• ${pEq4Name.split(' (')[0] || '—'} (${plan.equipier4})` : '• Équipier 4 : (aucun)'}</li>
                                      </ul>
                                    </div>

                                    <div className="pt-2 border-t border-[#141414]/10 grid grid-cols-2 gap-2">
                                      <div>
                                        <span className="block text-[8px] font-black text-slate-600 uppercase leading-none">Objectif wagons</span>
                                        <span className="font-mono text-slate-900 text-xs font-black">{readWagonsTarget(plan.wagonsTarget) ?? wagonsTargetOfRegisterDay} wagons</span>
                                      </div>
                                      <div>
                                        <span className="block text-[8px] font-black text-slate-600 uppercase leading-none">Horaire prévu</span>
                                        <span className="font-mono text-slate-900 text-xs font-black">{plan.startTime || '08:00'} - {plan.endTime || '13:30'}</span>
                                      </div>
                                    </div>
                                  </div>
                                </div>

                                {/* Section 2: REEL */}
                                <div className="space-y-4 bg-white p-4 border-2 border-[#141414] rounded shadow-sm">
                                  <div className="flex items-center gap-1.5 border-b border-[#141414]/25 pb-1">
                                    <Pencil className="w-4 h-4 text-[#00BFFF]" />
                                    <h4 className="text-xs font-black uppercase text-slate-800 tracking-wider">
                                      2. Réalisé (Saisie)
                                    </h4>
                                  </div>

                                  <div className="space-y-3 text-[11px]">
                                    {/* Treuilliste */}
                                    <div>
                                      <label className="block text-[8px] font-black text-slate-600 uppercase leading-none mb-1">
                                        Treuilliste réel
                                      </label>
                                      <EmployeeCell
                                        matricule={row.treuilliste || ''}
                                        name={rTreuillisteName}
                                        onChange={(mat) => updateExtractionCell(shiftName, idx, 'treuilliste', mat)}
                                        employees={employees}
                                        onKeyDown={handleKeyDown}
                                        placeholder="Treuilliste..."
                                        plannedMatricule={plan.treuilliste || (plan as any).treuilliste1 || ''}
                                      />
                                    </div>

                                    {/* Equipiers */}
                                    <div>
                                      <label className="block text-[8px] font-black text-slate-600 uppercase leading-none mb-1">
                                        Équipiers réels (4 personnes)
                                      </label>
                                      <div className="grid grid-cols-1 gap-1.5">
                                        <div>
                                          <EmployeeCell
                                            matricule={row.equipier1 || ''}
                                            name={rEq1Name}
                                            onChange={(mat) => updateExtractionCell(shiftName, idx, 'equipier1', mat)}
                                            onKeyDown={handleKeyDown}
                                            employees={employees}
                                            placeholder="Équipier 1..."
                                            plannedMatricule={plan.equipier1 || ''}
                                          />
                                        </div>

                                        <div>
                                          <EmployeeCell
                                            matricule={row.equipier2 || ''}
                                            name={rEq2Name}
                                            onChange={(mat) => updateExtractionCell(shiftName, idx, 'equipier2', mat)}
                                            onKeyDown={handleKeyDown}
                                            employees={employees}
                                            placeholder="Équipier 2..."
                                            plannedMatricule={plan.equipier2 || ''}
                                          />
                                        </div>

                                        <div>
                                          <EmployeeCell
                                            matricule={row.equipier3 || ''}
                                            name={rEq3Name}
                                            onChange={(mat) => updateExtractionCell(shiftName, idx, 'equipier3', mat)}
                                            onKeyDown={handleKeyDown}
                                            employees={employees}
                                            placeholder="Équipier 3..."
                                            plannedMatricule={plan.equipier3 || ''}
                                          />
                                        </div>

                                        <div>
                                          <EmployeeCell
                                            matricule={row.equipier4 || ''}
                                            name={rEq4Name}
                                            onChange={(mat) => updateExtractionCell(shiftName, idx, 'equipier4', mat)}
                                            onKeyDown={handleKeyDown}
                                            employees={employees}
                                            placeholder="Équipier 4..."
                                            plannedMatricule={plan.equipier4 || ''}
                                          />
                                        </div>
                                      </div>
                                      {/* Inter-poste : l'équipe reste 2 h de plus après son poste (décision de Yahya) */}
                                      <div className="mt-2 rounded border border-amber-200 bg-amber-50/60 p-2">
                                        <label className="flex items-center gap-2 text-[10px] font-black uppercase text-amber-900 cursor-pointer">
                                          <input type="checkbox" checked={row.interposte === true}
                                            onChange={e => updateExtractionCell(shiftName, idx, 'interposte' as any, e.target.checked)} />
                                          Poste avec inter-poste (+2 h)
                                        </label>
                                        {row.interposte === true && (
                                          <div className="mt-1.5">
                                            <EmployeeCell
                                              matricule={(row as any).interposteChef || ''}
                                              name={getEmployeeName((row as any).interposteChef)}
                                              onChange={(mat) => updateExtractionCell(shiftName, idx, 'interposteChef' as any, mat)}
                                              onKeyDown={handleKeyDown}
                                              employees={employees}
                                              placeholder="Chef resté pour l'inter-poste (facultatif)..."
                                              plannedMatricule=""
                                            />
                                          </div>
                                        )}
                                      </div>
                                    </div>

                                    {/* Wagons réels (une seule valeur : plus de champ « stérile » séparé) */}
                                    <div className="grid grid-cols-1 gap-2 pt-2 border-t border-[#141414]/10">
                                      <div className="bg-slate-50 border border-slate-200 p-1.5 rounded">
                                        <span className="block text-[8px] font-black text-slate-500 uppercase leading-none">Wagons réels</span>
                                        <input
                                          type="number"
                                          min="0"
                                          value={row.wagonsActual === 0 ? '' : row.wagonsActual}
                                          placeholder="0"
                                          onKeyDown={handleKeyDown}
                                          onChange={e => updateExtractionCell(shiftName, idx, 'wagonsActual', Number(e.target.value))}
                                          className="w-full text-xs font-black text-center text-emerald-950 font-mono outline-none bg-transparent"
                                        />
                                      </div>
                                    </div>

                                    {/* Hours real */}
                                    <div className="grid grid-cols-2 gap-2">
                                      <div className="bg-slate-50 border border-slate-200 p-1.5 rounded">
                                        <span className="block text-[8px] font-black text-slate-500 uppercase leading-none">Début réel</span>
                                        {renderTimeSelect(row.startTime || '', (val) => updateExtractionCell(shiftName, idx, 'startTime', val), handleKeyDown)}
                                      </div>
                                      <div className="bg-slate-50 border border-slate-200 p-1.5 rounded">
                                        <span className="block text-[8px] font-black text-slate-500 uppercase leading-none">Fin réelle</span>
                                        {renderTimeSelect(row.endTime || '', (val) => updateExtractionCell(shiftName, idx, 'endTime', val), handleKeyDown)}
                                      </div>
                                    </div>
                                  </div>
                                </div>

                                {/* Section 3: ECARTS / GAUGES */}
                                <div className="space-y-4 bg-white text-slate-800 p-4 border border-slate-200 rounded shadow-sm flex flex-col justify-between">
                                  <div>
                                    <div className="flex items-center gap-1.5 border-b border-slate-200 pb-1 mb-3">
                                      <Gauge className="w-4 h-4 text-[#00BFFF]" />
                                      <h4 className="text-xs font-black uppercase text-slate-800 tracking-wider">
                                        3. Écarts et cadence
                                      </h4>
                                    </div>

                                    <div className="space-y-4 text-[11px] select-none">
                                      {/* Taux de réalisation gauge */}
                                      <div className="space-y-1.5 font-bold">
                                        <div className="flex justify-between text-slate-500">
                                          <span className="text-[8.5px] font-black uppercase">Réalisation de l'objectif</span>
                                          <span className="font-mono text-slate-900 font-extrabold">{realWagons} / {wagonsTarget} wagons</span>
                                        </div>
                                        <div className="flex items-center justify-between gap-1 mt-1">
                                          <span className="text-[8.5px] text-slate-500 font-black uppercase">Écart / objectif</span>
                                          <span className={`inline-flex px-2 py-0.5 border text-[9.5px] font-black rounded ${speedColor}`}>
                                            {wagonsTarget === 0 ? (realWagons === 0 ? "Pas d'extraction prévue" : `+${realWagons} wagons — ${speedLabel}`) : `${diffWagonsPct > 0 ? '+' : ''}${toFixedFr(diffWagonsPct, 1)} % — ${speedLabel}`}
                                          </span>
                                        </div>
                                        <div className="w-full bg-slate-100 h-2 border border-slate-200 rounded overflow-hidden mt-1">
                                          <div 
                                            className={`h-full transition-all duration-300 ${wagonsTarget === 0 ? (realWagons === 0 ? 'bg-slate-300' : 'bg-emerald-500') : (diffWagonsPct >= 0 ? 'bg-emerald-500' : diffWagonsPct >= -15 ? 'bg-[#00BFFF]' : 'bg-[#8B0000]')}`} 
                                            style={{ width: `${wagonsTarget === 0 ? (realWagons === 0 ? 0 : 100) : Math.min(100, Math.max(0, realPct))}%` }}
                                          ></div>
                                        </div>
                                      </div>

                                      {overMax && (
                                        <div className="rounded border border-red-300 bg-red-50 p-2 text-[10.5px] font-bold text-red-800">
                                          {realWagons} wagons : plus rapide que 8 min par wagon. Un poste ne peut pas dépasser {maxWagons} wagons{row.interposte === true ? ' (inter-poste compris)' : ''} — vérifiez la saisie.
                                        </div>
                                      )}
                                      {/* Cadence / Fréquence metrics */}
                                      <div className="grid grid-cols-2 gap-3 pt-2 font-bold">
                                        <div className="bg-slate-50 p-2 rounded border border-slate-200">
                                          <span className="block text-[8.5px] font-black text-slate-500 uppercase">Cadence</span>
                                          <strong className="text-slate-900 text-xs font-black font-mono block mt-0.5">{toFixedFr(cadence, 2)} wagons/h</strong>
                                        </div>
                                        <div className="bg-slate-50 p-2 rounded border border-slate-200">
                                          <span className="block text-[8.5px] font-black text-slate-500 uppercase">Fréquence</span>
                                          <strong className="text-slate-900 text-xs font-black font-mono block mt-0.5">{freqMin}</strong>
                                        </div>
                                      </div>

                                      {/* Warning indicators for mismatch */}
                                      {hasMismatch && (
                                        <div className="bg-amber-50 border border-amber-200 text-amber-900 p-2 rounded text-[10px] leading-relaxed">
                                          L'équipe réelle n'est pas celle de la planification : les absents apparaissent dans « Personnel planifié absent du réalisé », en haut du registre.
                                        </div>
                                      )}
                                    </div>
                                  </div>


                                </div>

                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  );
                })}

                {/* DAILY CONSOLIDATED SUMMARY TABLE FOR EXTRACTION */}
                <div className="mt-8 border border-slate-300 rounded overflow-hidden shadow-sm bg-white p-6 space-y-4">
                  <div className="flex items-center gap-2 border-b pb-3">
                    <TrendingUp className="w-5 h-5 text-[#8B0000]" />
                    <h3 className="text-sm font-black uppercase text-slate-800 tracking-wider">
                      Récapitulatif de l'extraction de la journée — tous postes confondus
                    </h3>
                  </div>
                  
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse border border-slate-200">
                      <thead>
                        <tr className="bg-slate-800 text-white text-[10px] font-black uppercase tracking-wider">
                          <th className="p-3 border border-slate-300 bg-slate-900">Poste</th>
                          <th className="p-3 text-center border border-slate-300 text-emerald-100 bg-emerald-950/30">Wagons chargés</th>
                          <th className="p-3 text-center border border-slate-300 bg-slate-700 font-bold">Objectif du poste</th>
                          <th className="p-3 text-center border border-slate-300 bg-blue-950/30 text-blue-100">Écart / objectif (%)</th>
                        </tr>
                      </thead>
                      <tbody className="text-xs font-bold text-slate-700 divide-y divide-slate-200">
                        {(() => {
                          const shiftsList = [
                            { name: 'Poste 1 (Matin)', rows: p1ExtractionRows },
                            { name: 'Poste 2 (Après-midi)', rows: p2ExtractionRows },
                            { name: 'Poste 3 (Nuit)', rows: p3ExtractionRows },
                          ];

                          const stats = shiftsList.map(s => {
                            const wagons = s.rows.reduce((sum, r) => sum + (Number(r.reel.wagonsActual) || 0), 0);
                            const target = s.rows.reduce((sum, r) => sum + (readWagonsTarget(r.reel.wagonsTarget) ?? wagonsTargetOfRegisterDay), 0);
                            const sterile = s.rows.reduce((sum, r) => sum + (Number(r.reel.sterileBureImiterEst) || 0), 0);
                            const totalWag = wagons + sterile;
                            const rawDiffWagonsPct = target > 0 ? ((wagons - target) / target) * 100 : 0;
                            const diffWagonsPct = isFinite(rawDiffWagonsPct) ? rawDiffWagonsPct : 0;
                            const rawSterilePct = totalWag > 0 ? ((sterile / totalWag) * 100) : 0;
                            const sterilePct = isFinite(rawSterilePct) ? toFixedFr(rawSterilePct, 1) : '0,0';
                            return { name: s.name, wagons, target, sterile, totalWag, diffWagonsPct, sterilePct };
                          });

                          const totalWagons = stats.reduce((sum, e) => sum + e.wagons, 0);
                          const totalTarget = stats.reduce((sum, e) => sum + e.target, 0);
                          const rawTotalDiffWagonsPct = totalTarget > 0 ? ((totalWagons - totalTarget) / totalTarget) * 100 : 0;
                          const totalDiffWagonsPct = isFinite(rawTotalDiffWagonsPct) ? rawTotalDiffWagonsPct : 0;

                          return (
                            <>
                              {stats.map(s => (
                                <tr key={s.name} className="hover:bg-slate-50 transition-colors">
                                  <td className="p-3 font-black text-slate-800 border border-slate-200">{s.name}</td>
                                  <td className="p-3 text-center border border-slate-200 font-mono text-emerald-800 bg-emerald-50">{s.wagons} Wagons</td>
                                  <td className="p-3 text-center border border-slate-200 font-mono">{s.target}</td>
                                  <td className="p-3 text-center border border-slate-200 font-mono">
                                    {s.target === 0 ? (
                                      s.wagons === 0 ? (
                                        <span className="inline-flex px-1.5 py-0.5 border text-[10px] font-bold rounded bg-slate-50 text-slate-500 border-slate-200">
                                          PAS D'EXTRACTION PRÉVUE
                                        </span>
                                      ) : (
                                        <span className="inline-flex px-1.5 py-0.5 border text-[10px] font-bold rounded bg-emerald-50 text-emerald-800 border-emerald-200">
                                          +{s.wagons} Wg (EXTRACTION NON PLANIFIÉE)
                                        </span>
                                      )
                                    ) : (
                                      <span className={`inline-flex px-1.5 py-0.5 border text-[10px] font-bold rounded ${
                                        s.diffWagonsPct >= 0 
                                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200' 
                                          : (s.diffWagonsPct >= -15 ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-rose-50 text-rose-700 border-rose-200')
                                      }`}>
                                        {s.diffWagonsPct > 0 ? '+' : ''}{toFixedFr(s.diffWagonsPct, 1)}%
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              ))}
                              
                              {/* Total row */}
                              <tr className="bg-slate-100 text-[#8B0000] font-black border-t-2 border-slate-300">
                                <td className="p-3 border border-slate-200 uppercase tracking-widest text-[#8B0000] text-xs font-black">Total de la journée</td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-emerald-950 bg-emerald-100/30 text-xs">{totalWagons} Wagons</td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-black text-xs">{totalTarget}</td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-xs font-black">
                                  {totalTarget === 0 ? (
                                    totalWagons === 0 ? (
                                      <span className="inline-flex px-1.5 py-0.5 border text-[10px] font-black rounded bg-slate-50 text-slate-500 border-slate-200">
                                        PAS D'EXTRACTION PRÉVUE
                                      </span>
                                    ) : (
                                      <span className="inline-flex px-1.5 py-0.5 border text-[10px] font-black rounded bg-emerald-50 text-emerald-800 border-emerald-200">
                                        +{totalWagons} Wg (EXTRACTION NON PLANIFIÉE)
                                      </span>
                                    )
                                  ) : (
                                    <span className={`inline-flex px-1.5 py-0.5 border text-[10px] font-black rounded ${
                                      totalDiffWagonsPct >= 0 
                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200' 
                                        : (totalDiffWagonsPct >= -15 ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-rose-50 text-rose-700 border-rose-200')
                                    }`}>
                                      {totalDiffWagonsPct > 0 ? '+' : ''}{toFixedFr(totalDiffWagonsPct, 1)}%
                                    </span>
                                  )}
                                </td>
                              </tr>
                            </>
                          );
                        })()}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
  );
};
