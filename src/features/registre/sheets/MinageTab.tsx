import { Hammer, Sun, CloudSun, Moon, Clock3, TrendingUp } from 'lucide-react';
import { type BarTotalsMap, addToBarTotals, barOfRow, advanceOf, barsIn } from '../../../lib/operationTypes';
import { countsInYieldAverage } from '../../../lib/yieldClassification';
import { toFixedFr } from '../../../lib/formatNumber';
import { isCreusementDivers, liveRegisterMeters } from '../../../lib/meterageGate';
import { plannedMetersOfRegisterRow } from '../../../lib/plannedReassignment';
import { YieldByBar } from '../../../components/YieldByBar';

export interface RenderMinageTabDeps {
  p1MinageRows: any;
  p2MinageRows: any;
  p3MinageRows: any;
  renderMinageUnifiedTable: any;
  standardizeHours: any;
}

/** Bloc JSX déplacé tel quel depuis src/pages/Production.tsx (composant Production, ligne 1509 à l'extraction) : texte identique mot pour mot ; les variables lues sont passées dans `deps`, sous le même nom. */
export const renderMinageTab = (deps: RenderMinageTabDeps) => {
  const { p1MinageRows, p2MinageRows, p3MinageRows, renderMinageUnifiedTable, standardizeHours } = deps;
  return (
              <div className="space-y-8">
                <div className="bg-red-50/50 p-4 border border-[#8B0000]/20 rounded mb-1">
                  <h3 className="text-xs font-black uppercase text-[#8B0000] tracking-wider flex items-center gap-2">
                    <Hammer className="w-4 h-4 text-[#00BFFF]" /> Forage et tir des volées — les trois postes
                  </h3>
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mt-1">
                    Réalisé et encadrement des trois postes (Poste 1, Poste 2, Poste 3) pour la date du registre.
                  </p>
                </div>

                {['Poste 1', 'Poste 2', 'Poste 3'].map((shiftName) => {
                  return (
                    <div key={shiftName} className="border border-slate-200 bg-white p-5 rounded-lg shadow-sm space-y-4">
                      {/* Shift title and Hours bar with beautiful styling */}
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

                        {/* Assistants row specifically for this shift */}
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => standardizeHours(shiftName)}
                            className="px-3 py-1 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-black uppercase tracking-wider rounded flex items-center gap-1.5 transition-all"
                          >
                            <Clock3 className="w-3.5 h-3.5 text-[#00BFFF]" /> Remplir Heures Standard
                          </button>
                        </div>
                      </div>

                      {/* Forage & Minage unified grand table */}
                      <div className="space-y-6">
                        {renderMinageUnifiedTable(shiftName)}
                      </div>
                    </div>
                  );
                })}

                {/* DAILY CONSOLIDATED SUMMARY TABLE FOR ALL SHIFTS */}
                <div className="mt-8 border border-slate-300 rounded overflow-hidden shadow-sm bg-white p-6 space-y-4">
                  <div className="flex items-center gap-2 border-b pb-3">
                    <TrendingUp className="w-5 h-5 text-[#8B0000]" />
                    <h3 className="text-sm font-black uppercase text-slate-800 tracking-wider">
                      Récapitulatif du minage de la journée — tous postes confondus
                    </h3>
                  </div>
                  
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse border border-slate-200">
                      <thead>
                        <tr className="bg-slate-800 text-white text-[10px] font-black uppercase tracking-wider">
                          <th className="p-3 border border-slate-300">Poste</th>
                          <th className="p-3 text-center border border-slate-300">Trous forés</th>
                          <th className="p-3 text-center border border-slate-300">Volées réalisées</th>
                          <th className="p-3 text-center border border-slate-300 text-red-100 bg-red-900/30">Métrage planifié</th>
                          <th className="p-3 text-center border border-slate-300 text-emerald-100 bg-emerald-950/30">Métrage arraché</th>
                          <th className="p-3 text-center border border-slate-300 bg-sky-950/40 text-sky-100" title="Métrage réel ÷ volées réelles, calculé séparément pour chaque type de barre (1,8 m et 2,4 m ne sont jamais mélangés)">Rendement moyen (m/volée)</th>
                          <th className="p-3 text-center border border-slate-300 bg-slate-700">ANFO (kg)</th>
                          <th className="p-3 text-center border border-slate-300 bg-slate-700">Tovex (kg)</th>
                          <th className="p-3 text-center border border-slate-300 bg-slate-700">Amorces (u)</th>
                          <th className="p-3 text-center border border-slate-300 bg-amber-950/40">Arrachement (%)</th>
                        </tr>
                      </thead>
                      <tbody className="text-xs font-bold text-slate-700 divide-y divide-slate-200">
                        {(() => {
                          const shiftsList = [
                            { name: 'Poste 1 (Matin)', rows: p1MinageRows },
                            { name: 'Poste 2 (Après-midi)', rows: p2MinageRows },
                            { name: 'Poste 3 (Nuit)', rows: p3MinageRows },
                          ];

                          const stats = shiftsList.map(s => {
                            // Only count rows that have an active chantierId to avoid summing blank preset rows
                            const activeRows = s.rows.filter(r => r.reel?.chantierId);
                            const holes = activeRows.reduce((sum, r) => sum + (Number(r.reel?.realHoles) || 0), 0);
                            const rounds = activeRows.reduce((sum, r) => sum + (Number(r.reel?.realRounds) || 0), 0);
                            // Porte du métrage : un creusement divers est payé au devis (jamais de mètres, ni prévus ni réalisés)
                            // et une ligne RÉALISÉE en creusement divers n'a pas de mètres prévus (même règle que toutes les pages)
                            const planned = activeRows.reduce((sum, r) => sum + plannedMetersOfRegisterRow(r), 0);
                            const real = activeRows.reduce((sum, r) => sum + liveRegisterMeters(r), 0);
                            // Rendement par type de barre — les barres 1.8m et 2.4m ne sont JAMAIS mélangées.
                            // Seules les volées réalisées comptent (ni ratées ni à 0 m).
                            const byBar: BarTotalsMap = {};
                            activeRows.forEach(r => {
                              const vRounds = Number(r.reel?.realRounds) || 0;
                              const vMet = liveRegisterMeters(r);
                              if (!countsInYieldAverage(vMet, vRounds, r.reel?.volee_ratee)) return;
                              addToBarTotals(byBar, barOfRow(r), vMet, vRounds); // barre inconnue : jamais rangée dans une autre
                            });
                            const anfo = activeRows.reduce((sum, r) => sum + (Number(r.reel?.anfo) || 0), 0);
                            const tovex = activeRows.reduce((sum, r) => sum + (Number(r.reel?.tovex) || 0), 0);
                            const amorces = activeRows.reduce((sum, r) => sum + (Number(r.reel?.amorces) || 0), 0);
                            
                            // Let's compute a PERFECT rate of blast pull (taux d'arrachement):
                            // Arrachement % = (Real meterage / Theoretical length of drilled holes) * 100
                            const totalExpectedAdvanceForRealRounds = activeRows.reduce((sum, r) => {
                              if (r.reel?.volee_ratee || isCreusementDivers(r)) return sum; // un DF n'a pas d'avancement attendu
                              const bar = barOfRow(r);
                              return sum + (bar ? (Number(r.reel?.realRounds) || 0) * advanceOf(bar) : 0);
                            }, 0);
                            
                            const rawEff = totalExpectedAdvanceForRealRounds > 0 
                              ? (real / totalExpectedAdvanceForRealRounds) * 100
                              : (planned > 0 ? (real / planned) * 100 : 0);
                            const eff = isFinite(rawEff) ? toFixedFr(rawEff, 1) : '0,0';

                            return { name: s.name, holes, rounds, planned, real, anfo, tovex, amorces, eff, byBar };
                          });

                          const totalHoles = stats.reduce((sum, s) => sum + s.holes, 0);
                          const totalRounds = stats.reduce((sum, s) => sum + s.rounds, 0);
                          const totalPlanned = stats.reduce((sum, s) => sum + s.planned, 0);
                          const totalReal = stats.reduce((sum, s) => sum + s.real, 0);
                          const totalAnfo = stats.reduce((sum, s) => sum + s.anfo, 0);
                          const totalTovex = stats.reduce((sum, s) => sum + s.tovex, 0);
                          const totalAmorces = stats.reduce((sum, s) => sum + s.amorces, 0);
                          const totalByBar: BarTotalsMap = {};
                          stats.forEach(st => barsIn(st.byBar).forEach(b => addToBarTotals(totalByBar, b, st.byBar[b]!.meters, st.byBar[b]!.rounds)));

                          // Une moyenne par barre (jamais mélangée), colorée avec les seuils de CHAQUE barre (neutre sans seuil).
                          const renderYieldByBar = (byBar: BarTotalsMap) => <YieldByBar byBar={byBar} size="sm" />;

                          // To get the average total arrachement % perfectly:
                          const totalTheoreticalExpectedAdvance = shiftsList.reduce((sumSh, s) => {
                            // un creusement divers n'a pas d'avancement attendu (porte du métrage), comme dans le calcul par poste
                            const activeRows = s.rows.filter(r => r.reel?.chantierId && !r.reel?.volee_ratee && !isCreusementDivers(r));
                            return sumSh + activeRows.reduce((sumR, r) => {
                              const bar = barOfRow(r);
                              return sumR + (bar ? (Number(r.reel?.realRounds) || 0) * advanceOf(bar) : 0);
                            }, 0);
                          }, 0);

                          const rawTotalEff = totalTheoreticalExpectedAdvance > 0
                            ? (totalReal / totalTheoreticalExpectedAdvance) * 100
                            : (totalPlanned > 0 ? (totalReal / totalPlanned) * 100 : 0);
                          const totalEff = isFinite(rawTotalEff) ? toFixedFr(rawTotalEff, 1) : '0,0';

                          return (
                            <>
                              {stats.map(s => (
                                <tr key={s.name} className="hover:bg-slate-50 transition-colors">
                                  <td className="p-3 font-black text-slate-800 border border-slate-200">{s.name}</td>
                                  <td className="p-3 text-center border border-slate-200 font-mono text-slate-600">{s.holes}</td>
                                  <td className="p-3 text-center border border-slate-200 font-mono text-slate-600">{s.rounds}</td>
                                  <td className="p-3 text-center border border-slate-200 font-mono text-red-800 bg-red-50/20">{toFixedFr(s.planned, 1)} m</td>
                                  <td className="p-3 text-center border border-slate-200 font-mono text-emerald-800 bg-emerald-50">{toFixedFr(s.real, 1)} m</td>
                                  <td className="p-3 text-center border border-slate-200 bg-sky-50/40">{renderYieldByBar(s.byBar)}</td>
                                  <td className="p-3 text-center border border-slate-200 font-mono">{toFixedFr(s.anfo, 1)} kg</td>
                                  <td className="p-3 text-center border border-slate-200 font-mono">{toFixedFr(s.tovex, 1)} kg</td>
                                  <td className="p-3 text-center border border-slate-200 font-mono">{s.amorces}</td>
                                  <td className="p-3 text-center border border-slate-200 font-mono text-amber-700 bg-amber-50/40">{s.eff}%</td>
                                </tr>
                              ))}
                              
                              {/* Total row */}
                              <tr className="bg-slate-100 text-[#8B0000] font-black border-t-2 border-slate-300">
                                <td className="p-3 border border-slate-200 uppercase tracking-widest text-xs">Total de la journée</td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-black text-xs">{totalHoles} u.</td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-black text-xs">{totalRounds} v.</td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-red-900 bg-red-100/30 text-xs">{toFixedFr(totalPlanned, 1)} m</td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-emerald-950 bg-emerald-100/30 text-xs">{toFixedFr(totalReal, 1)} m</td>
                                <td className="p-3 text-center border border-slate-200 bg-sky-100/30">{renderYieldByBar(totalByBar)}</td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-black text-xs">{toFixedFr(totalAnfo, 1)} kg</td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-black text-xs">{toFixedFr(totalTovex, 1)} kg</td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-black text-xs">{totalAmorces}</td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-amber-950 bg-amber-100/30 text-xs">{totalEff}%</td>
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
