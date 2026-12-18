import { Layers, Sun, CloudSun, Moon, Plus, AlertTriangle, TrendingUp } from 'lucide-react';
import { toFixedFr } from '../../../lib/formatNumber';

export interface RenderDeblayageTabDeps {
  addDeblayageRow: any;
  getPostState: any;
  p1DeblayageRows: any;
  p2DeblayageRows: any;
  p3DeblayageRows: any;
  plannedDeblayageVolume: any;
  renderDeblayageSectorCards: any;
  sectorOfRow: any;
  structureEditMode: any;
}

/** Bloc JSX déplacé tel quel depuis src/pages/Production.tsx (composant Production, ligne 1700 à l'extraction) : texte identique mot pour mot ; les variables lues sont passées dans `deps`, sous le même nom. */
export const renderDeblayageTab = (deps: RenderDeblayageTabDeps) => {
  const { addDeblayageRow, getPostState, p1DeblayageRows, p2DeblayageRows, p3DeblayageRows, plannedDeblayageVolume, renderDeblayageSectorCards, sectorOfRow, structureEditMode } = deps;
  return (
              <div className="space-y-8">
                <div className="bg-sky-50/50 p-4 border border-[#00BFFF]/20 rounded mb-1">
                  <h3 className="text-xs font-black uppercase text-sky-700 tracking-wider flex items-center gap-2">
                    <Layers className="w-4 h-4 text-[#8B0000]" /> Déblayage mécanique LHD (Secteurs de Fond)
                  </h3>
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mt-1">
                    Saisie globale des volumes et fluides consommés par les chargeuses souterraines sur les 3 postes de rotation.
                  </p>
                </div>

                {['Poste 1', 'Poste 2', 'Poste 3'].map((shiftName) => {
                  const { deblayageRows } = getPostState(shiftName);

                  return (
                    <div key={shiftName} className="border border-slate-200 bg-white p-5 rounded-lg shadow-sm space-y-4">
                      {/* Shift title and Hours bar */}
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
                              onClick={() => addDeblayageRow(shiftName)}
                              className="bg-[#00BFFF] hover:bg-[#00BFFF]/95 text-white font-black text-[10px] uppercase px-3 py-1.5 flex items-center gap-1.5 transition-all shadow-sm rounded cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" /> Ajouter une ligne ({shiftName})
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Deblayage details cards */}
                      <div className="space-y-6">
                        {renderDeblayageSectorCards(shiftName, 'Imiter 2', 'border-neutral-300', 'text-neutral-900', 'bg-[#8B0000]')}
                        {renderDeblayageSectorCards(shiftName, 'Imiter 1', 'border-sky-300', 'text-sky-950', 'bg-[#00BFFF]')}
                        {renderDeblayageSectorCards(shiftName, 'Imiter Est', 'border-teal-300', 'text-teal-950', 'bg-teal-600')}
                        
                        {(() => {
                          const otherRows = deblayageRows.filter(r => !sectorOfRow(r));
                          if (otherRows.length === 0) return null;
                          return renderDeblayageSectorCards(shiftName, 'Autres / Non Classés', 'border-slate-300', 'text-slate-900', 'bg-slate-400');
                        })()}

                         {deblayageRows.length === 0 && (
                          <div className="bg-amber-50/50 border border-amber-200 rounded-xl p-6 text-center max-w-xl mx-auto my-4 shadow-xs" id={`empty_deblayage_plan_${shiftName.replace(/\s+/g, '_')}`}>
                            <div className="w-12 h-12 rounded-full bg-amber-100 flex items-center justify-center mx-auto mb-3">
                              <AlertTriangle className="w-6 h-6 text-amber-600" />
                            </div>
                            <h4 className="text-xs font-black uppercase text-amber-900 tracking-wider mb-2">
                              Planification Non Saisie — {shiftName}
                            </h4>
                            <p className="text-[11px] text-amber-800 font-bold leading-relaxed">
                              Aucune planification de déblayage ou de conduite d'engins n'a été enregistrée pour le <span className="underline">{shiftName}</span> à cette date.
                              Veuillez d'abord saisir le chantier, l'engin et le conducteur dans la <span className="underline">Planification</span> pour pouvoir ajouter le réalisé.
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* DAILY CONSOLIDATED SUMMARY TABLE FOR DEBLAYAGE */}
                <div className="mt-8 border border-slate-300 rounded overflow-hidden shadow-sm bg-white p-6 space-y-4">
                  <div className="flex items-center gap-2 border-b pb-3">
                    <TrendingUp className="w-5 h-5 text-[#00BFFF]" />
                    <h3 className="text-sm font-black uppercase text-slate-800 tracking-wider">
                      Récapitulatif du déblayage de la journée — tous postes confondus
                    </h3>
                  </div>
                  
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse border border-slate-200">
                      <thead>
                        <tr className="bg-slate-800 text-white text-[10px] font-black uppercase tracking-wider">
                          <th className="p-3 border border-slate-300 bg-slate-900">Poste</th>
                          <th className="p-3 text-center border border-slate-300 bg-slate-900">Nombre de godets</th>
                          <th className="p-3 text-center border border-slate-300 text-emerald-100 bg-emerald-950/30">Volume estimé</th>
                          <th className="p-3 text-center border border-slate-300 bg-teal-950/40 text-teal-100">Facteur de remplissage (m³/godet)</th>
                        </tr>
                      </thead>
                      <tbody className="text-xs font-bold text-slate-700 divide-y divide-slate-200">
                        {(() => {
                          const shiftsList = [
                            { name: 'Poste 1 (Matin)', rows: p1DeblayageRows },
                            { name: 'Poste 2 (Après-midi)', rows: p2DeblayageRows },
                            { name: 'Poste 3 (Nuit)', rows: p3DeblayageRows },
                          ];

                          const stats = shiftsList.map(s => {
                            const godets = s.rows.reduce((sum, r) => sum + (Number(r.reel?.godets ?? 0)), 0);
                            // Une ligne prévue vidée (réel sans chantier) ne compte plus son prévu (décision de Yahya)
                            const isVided = (r: any) => !!String(r.plan?.chantierId || '').trim() && !String(r.reel?.chantierId || '').trim()
                              && !(Number(r.reel?.godets) > 0 || Number(r.reel?.volumeEstimated) > 0 || String(r.reel?.driverMatricule || '').trim() || String(r.reel?.engineId || '').trim());
                            const godetsPlan = s.rows.reduce((sum, r) => sum + (isVided(r) ? 0 : Number(r.plan?.godets ?? 0)), 0);
                            const volume = s.rows.reduce((sum, r) => sum + (Number(r.reel?.volumeEstimated ?? 0)), 0);
                            const planVols = s.rows.map(r => isVided(r) ? 0 : plannedDeblayageVolume(r.plan));
                            const volumePlanUnknown = planVols.some(v => v === null);
                            const volumePlan = planVols.reduce((sum: number, v) => sum + (v ?? 0), 0);
                            const rawFillFactor = godets > 0 ? (volume / godets) : 0;
                            const fillFactor = godets > 0 && isFinite(rawFillFactor) ? toFixedFr(rawFillFactor, 2) : '—';
                            return { name: s.name, godets, godetsPlan, volume, volumePlan, volumePlanUnknown, fillFactor };
                          });

                          const totalGodets = stats.reduce((sum, d) => sum + d.godets, 0);
                          const totalGodetsPlan = stats.reduce((sum, d) => sum + d.godetsPlan, 0);
                          const totalVolume = stats.reduce((sum, d) => sum + d.volume, 0);
                          const totalVolumePlan = stats.reduce((sum, d) => sum + d.volumePlan, 0);
                          const totalVolumePlanUnknown = stats.some(d => d.volumePlanUnknown);
                          const rawTotalFillFactor = totalGodets > 0 ? (totalVolume / totalGodets) : 0;
                          const totalFillFactor = totalGodets > 0 && isFinite(rawTotalFillFactor) ? toFixedFr(rawTotalFillFactor, 2) : '—';

                          return (
                            <>
                              {stats.map(s => (
                                <tr key={s.name} className="hover:bg-slate-50 transition-colors">
                                  <td className="p-3 font-black text-slate-800 border border-slate-200">{s.name}</td>
                                  <td className="p-3 text-center border border-slate-200 font-mono text-slate-600">
                                    <div className="text-[10px] text-slate-500 font-bold">Planifié : {s.godetsPlan}</div>
                                    <div className="font-extrabold text-slate-900">Réalisé : {s.godets}</div>
                                  </td>
                                  <td className="p-3 text-center border border-slate-200 font-mono text-emerald-800 bg-emerald-50">
                                    <div className="text-[10px] text-emerald-700 font-bold">Planifié : {s.volumePlanUnknown ? '—' : `${toFixedFr(s.volumePlan, 1)} m³`}</div>
                                    <div className="font-extrabold text-emerald-950">Réalisé : {toFixedFr(s.volume, 1)} m³</div>
                                  </td>
                                  <td className="p-3 text-center border border-slate-200 font-mono text-teal-800 bg-teal-50/20">{s.fillFactor}</td>
                                </tr>
                              ))}
                              
                              {/* Total row */}
                              <tr className="bg-slate-100 text-[#00BFFF] font-black border-t-2 border-slate-300">
                                <td className="p-3 border border-slate-200 uppercase tracking-widest text-sky-700 text-xs font-black">Total de la journée</td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-black text-xs">
                                  <div className="text-[10px] text-slate-600 font-bold">Planifié : {totalGodetsPlan}</div>
                                  <div className="font-extrabold text-slate-900">Réalisé : {totalGodets}</div>
                                </td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-emerald-950 bg-emerald-100/30 text-xs">
                                  <div className="text-[10px] text-emerald-700 font-bold">Planifié : {totalVolumePlanUnknown ? '—' : `${toFixedFr(totalVolumePlan, 1)} m³`}</div>
                                  <div className="font-extrabold text-emerald-950">Réalisé : {toFixedFr(totalVolume, 1)} m³</div>
                                </td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-teal-950 bg-teal-100/30 text-xs font-black">{totalFillFactor}</td>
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
