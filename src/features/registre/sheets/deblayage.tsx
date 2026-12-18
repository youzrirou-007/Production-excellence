import { getBucketCapacity } from '../../shared/workbook/buckets';
import { Plus, Package, AlertTriangle, Trash2, Lock, Pencil, TrendingUp } from 'lucide-react';
import type { ExcelDeblayage } from '../types';
import { chantierSection, NO_SECTION } from '../../../lib/operationTypes';
import { notify } from '../../../components/ToastHost';
import { toFixedFr } from '../../../lib/formatNumber';
import { EmployeeCell } from '../components/EmployeeCell';
import { renderTimeSelect } from '../components/TimeSelect';
import { calculateDuration } from '../lib/time';


export interface SectorOfRowDeps {
  chantiers: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const sectorOfRow = (deps: SectorOfRowDeps, rw: any): string => {
  const { chantiers } = deps;
  
    const known = ['Imiter 2', 'Imiter 1', 'Imiter Est'];
    const m = (v: unknown) => { const t = typeof v === 'string' ? v.trim().toLowerCase() : ''; return known.find(k => k.toLowerCase() === t) || ''; };
    const chId = rw?.plan?.chantierId || rw?.reel?.chantierId;
    return m(rw?.reel?.sector) || m(rw?.plan?.sector) || m(rw?.plan?.sectorGroup) || m(rw?.reel?.sectorGroup)
      || m(chantiers.find((c: any) => c.id === chId)?.sector) || m(rw?.plan?.chantierId) || m(rw?.reel?.chantierId) || '';
  };

export interface PlannedDeblayageVolumeDeps {
  platformSettings: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const plannedDeblayageVolume = (deps: PlannedDeblayageVolumeDeps, plan: any): number | null => {
  const { platformSettings } = deps;
  
    const v = Number(plan?.volumeEstimated);
    if (v > 0) return v;
    const g = Number(plan?.godets) || 0;
    if (g <= 0) return 0;
    const eng = String(plan?.engineId || plan?.engineCode || '').trim();
    if (!eng) return null;
    return g * getBucketCapacity(eng, platformSettings?.lhdBucketCapacities);
  };

export interface RenderDeblayageSectorCardsDeps {
  addDeblayageRowForSector: any;
  chantierRealMeterageMap: any;
  chantiers: any;
  deleteDeblayageRow: any;
  employees: any;
  getPostState: any;
  handleKeyDown: any;
  nameOfMatricule: any;
  plannedDeblayageVolume: any;
  platformSettings: any;
  sectorOfRow: any;
  structureEditMode: any;
  updateDeblayageCell: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const renderDeblayageSectorCards = (deps: RenderDeblayageSectorCardsDeps, postName: string, sectorName: string, borderColorAccent: string, textColorAccent: string, stripBgAccent: string) => {
  const { addDeblayageRowForSector, chantierRealMeterageMap, chantiers, deleteDeblayageRow, employees, getPostState, handleKeyDown, nameOfMatricule, plannedDeblayageVolume, platformSettings, sectorOfRow, structureEditMode, updateDeblayageCell } = deps;
  
    const { deblayageRows } = getPostState(postName);
    
    // Filter rows belonging to the sectorName
    const rows = deblayageRows
      .map((row, idx) => ({ row, idx }))
      .filter(item => {
        const rowSec = sectorOfRow(item.row).toLowerCase();
        const targetSec = sectorName.trim().toLowerCase();
        // « Autres / Non classés » = toute ligne sans secteur reconnu : elle ne doit jamais disparaître de l'écran.
        if (targetSec === 'autres / non classés') return !['imiter 2', 'imiter 1', 'imiter est'].includes(rowSec);
        return rowSec === targetSec;
      });

    return (
      <div className="space-y-3">
        {/* Sector Control Band */}
        <div className={`p-3 bg-slate-100 rounded-lg border-l-4 ${borderColorAccent} flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs`}>
          <div className="flex items-center gap-3">
            <span className={`w-3 h-3 ${stripBgAccent} rounded-sm shrink-0`}></span>
            <span className={`${textColorAccent} text-sm font-black uppercase tracking-wider`}>
              Secteur : <strong>{sectorName}</strong>
            </span>
            {structureEditMode && (
              <button
                type="button"
                onClick={() => addDeblayageRowForSector(postName, sectorName)}
                className="bg-slate-800 hover:bg-slate-900 text-white font-extrabold text-[9px] uppercase px-3 py-1 flex items-center gap-1 transition-all rounded shadow-sm cursor-pointer shrink-0"
              >
                <Plus className="w-3 h-3 text-[#00BFFF]" /> Ajouter une ligne
              </button>
            )}
          </div>
        </div>

        {/* Card Grid */}
        {rows.length > 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {rows.map(({ row: rowWrapper, idx }) => {
              const row = rowWrapper.reel;
              const plan = rowWrapper.plan || {} as ExcelDeblayage;

              const driverMismatch = !!(row.driverMatricule && plan.driverMatricule && row.driverMatricule.trim().toUpperCase() !== plan.driverMatricule.trim().toUpperCase());
              const realEngine = (row.engineId || row.engineCode || '').trim().toUpperCase();
              const planEngine = (plan.engineId || plan.engineCode || '').trim().toUpperCase();
              const engineMismatch = !!(realEngine && planEngine && realEngine !== planEngine);
              const hasMismatch = driverMismatch || engineMismatch;

              const targetVolOrNull = plannedDeblayageVolume(plan);
              const targetVol = targetVolOrNull ?? 0;
              const realVol = row.volumeEstimated || 0;
              const diffVolAbs = realVol - targetVol;
              const diffVolPct = targetVol > 0 ? (diffVolAbs / targetVol) * 100 : 0;

              const chantierObj = chantiers.find(c => c.id === row.chantierId);
              const plannedTotalMeterage = Number(chantierObj?.plannedTotalMeterage) || 0;   // pas d'objectif inventé (avant : 100 m par défaut)
              const currentMeterage = (chantierObj ? chantierRealMeterageMap[chantierObj.id] : 0) || 0;
              const progressPct = plannedTotalMeterage > 0 ? Math.min(100, (currentMeterage / plannedTotalMeterage) * 100) : 0;

              return (
                <div 
                  key={rowWrapper.rowId || idx} 
                  data-card-container="true"
                  className="bg-white border border-slate-300 rounded-lg p-4 shadow-sm hover:shadow-md transition-shadow relative space-y-3 flex flex-col justify-between"
                >
                  <div>
                    {/* Header: Nom Chantier, Badge Secteur, Gallery size badge, Progress Bar */}
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 border-b border-slate-100 pb-2">
                      <div className="space-y-1 select-none">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] uppercase font-black px-1.5 py-0.5 bg-slate-100 text-slate-700 border border-slate-200 rounded">
                            #{idx + 1}
                          </span>
                          {row.chantierId === 'goulotte_BURE' ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => updateDeblayageCell(postName, idx, 'chantierId', '')}
                                className="text-[8.5px] bg-sky-100 hover:bg-sky-200 border border-sky-300 text-sky-900 font-extrabold px-1.5 py-0.5 rounded uppercase shrink-0 transition-all cursor-pointer select-none"
                                title="Revenir à un chantier standard"
                              >
                                Retirer goulotte
                              </button>
                              <span className="text-xs font-black uppercase text-sky-900">Remplissage de la goulotte</span>
                            </div>
                          ) : row.chantierId === 'fosse_BURE' ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => updateDeblayageCell(postName, idx, 'chantierId', '')}
                                className="text-[8.5px] bg-purple-100 hover:bg-purple-200 border border-purple-300 text-purple-900 font-extrabold px-1.5 py-0.5 rounded uppercase shrink-0 transition-all cursor-pointer select-none"
                                title="Revenir à un chantier standard"
                              >
                                Retirer fosse
                              </button>
                              <span className="text-xs font-black uppercase text-purple-900">Déblayage de la fosse</span>
                            </div>
                          ) : (row.chantierId || '').startsWith('stock_') ? (
                            // Déblayage de STOCK planifié : on reprend le nom du stock saisi au planning
                            // (ce n'est pas un chantier de la liste, donc le select ne pouvait pas l'afficher).
                            <div className="flex items-center gap-1.5">
                              <span className="text-[8.5px] bg-amber-100 border border-amber-300 text-amber-900 font-extrabold px-1.5 py-0.5 rounded uppercase shrink-0 select-none">
                                <Package className="w-3 h-3 inline-block mr-1 align-[-2px]" />STOCK
                              </span>
                              <span className="text-xs font-black uppercase text-amber-900">
                                {row.chantierId.replace('stock_', '') || 'Stock'}
                              </span>
                            </div>
                          ) : (
                          <select
                            value={row.chantierId}
                            onChange={e => updateDeblayageCell(postName, idx, 'chantierId', e.target.value)}
                            className="text-xs font-black uppercase text-slate-800 border-b border-dashed border-slate-300 focus:border-[#8B0000] focus:ring-0 outline-none pr-6 bg-transparent cursor-pointer"
                          >
                            <option value="">(Choisir le chantier)</option>
                            {(() => {
                              const rowSec = (row.sector || 'Imiter 1').trim().toLowerCase();
                              const filteredChan = chantiers.filter(c => {
                                const cSec = (c.sector || '').trim().toLowerCase();
                                return cSec === rowSec || cSec.includes(rowSec) || rowSec.includes(cSec);
                              });
                              const displayedList = filteredChan.length > 0 ? filteredChan : chantiers;
                              const missing = row.chantierId && !displayedList.some(c => c.id === row.chantierId)
                                ? chantiers.find(c => c.id === row.chantierId) : null;
                              return (<>
                                {displayedList.map(c => (
                                  <option key={c.id} value={c.id}>{c.name || c.id}</option>
                                ))}
                                {row.chantierId && !displayedList.some(c => c.id === row.chantierId) && (
                                  <option value={row.chantierId}>{missing?.name || row.chantierId}</option>
                                )}
                              </>);
                            })()}
                          </select>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          <span className="inline-block text-[8px] font-black uppercase tracking-wider text-sky-700 bg-sky-50 border border-sky-200 px-1.5 py-0.5 rounded">
                            {sectorName}
                          </span>
                          {chantierSection(chantierObj) !== null && chantierSection(chantierObj) !== NO_SECTION && (
                            <span className="inline-block text-[8px] font-black uppercase tracking-wider text-teal-800 bg-teal-50 border border-teal-200/50 px-1.5 py-0.5 rounded">
                              Section : {chantierSection(chantierObj)} m²
                            </span>
                          )}
                          {hasMismatch && (
                            <span className="inline-block text-[8px] font-black uppercase tracking-wider text-amber-900 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded animate-pulse" title="Conducteur ou engin différent du plan">
                              <AlertTriangle className="w-3 h-3 inline-block mr-0.5 align-[-2px]" /> Équipe/Engin ≠ Plan
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Header Actions */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        {structureEditMode && (
                          <button
                            type="button"
                            onClick={() => { const vide = !!rowWrapper?.plan?.chantierId; deleteDeblayageRow(postName, idx); if (vide) notify({ type: 'info', title: 'Ligne prévue vidée', message: 'Cette ligne vient du planning : elle reste « prévue, non réalisée » et une explication sera demandée.' }); }}
                            className="p-1 text-slate-400 hover:text-red-600 transition-colors cursor-pointer select-none"
                            title="Vider / supprimer la ligne"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Progress gauge */}
                    <div className="w-full space-y-1 py-1 border-b border-slate-100">
                      <div className="flex justify-between items-center text-[9px] font-black uppercase text-slate-500">
                        <span>Progression du chantier</span>
                        <span className="font-mono">{plannedTotalMeterage > 0 ? <>{toFixedFr(currentMeterage, 1)} / {toFixedFr(plannedTotalMeterage, 1)} m ({toFixedFr(progressPct, 0)}%)</> : <>{toFixedFr(currentMeterage, 1)} m (objectif du chantier non défini)</>}</span>
                      </div>
                      <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                        <div className="bg-[#00BFFF] h-full transition-all duration-300" style={{ width: `${progressPct}%` }}></div>
                      </div>
                    </div>

                    {/* Mini-table content wrapper */}
                    <div className="overflow-x-auto mt-2">
                      <table className="w-full text-left border-collapse border border-slate-200 text-[10px]">
                        <thead>
                          <tr className="bg-slate-50 text-[8px] font-black uppercase tracking-wider text-slate-500 border-b border-slate-200">
                            <th className="p-1 px-1.5 border-r border-slate-200 w-14 text-center">Type</th>
                            <th className="p-1 px-1.5 border-r border-slate-200">Conducteur</th>
                            <th className="p-1 px-1.5 border-r border-slate-200">Engin affecté</th>
                            <th className="p-1 px-1.5 border-r border-slate-200 text-center w-12 font-black">Godets</th>
                            <th className="p-1 px-1.5 border-r border-slate-200 text-center w-14">Volume (m³)</th>
                            <th className="p-1 px-1.5 border-r border-slate-200 text-center w-24">Heures / Horaires</th>
                            <th className="p-1 px-1.5 border-r border-slate-200 text-center w-14">Durée</th>
                            <th className="p-1 px-1.5 border-r border-slate-200 text-center w-12">Norme</th>
                            <th className="p-1 px-1.5 border-r border-slate-200 text-center w-24">Écart</th>
                          </tr>
                        </thead>
                        <tbody>
                          {/* Plan Row */}
                          <tr className="bg-slate-100 text-slate-600 font-bold border-b border-slate-200">
                            <td className="p-1.5 border-r border-slate-200 text-[8px] font-black uppercase text-center bg-slate-100 select-none">
                              <div className="flex items-center justify-center gap-1">
                                <Lock className="w-2.5 h-2.5 text-slate-400" /> Plan
                              </div>
                            </td>
                            <td className="p-1 px-1.5 border-r border-slate-200 font-mono text-[9px]" colSpan={2}>
                              {plan.driverMatricule ? `${plan.driverName || nameOfMatricule(plan.driverMatricule) || '—'} (${plan.driverMatricule})` : '(Aucun)'} 
                              {plan.engineId || plan.engineCode ? ` [${plan.engineId || plan.engineCode}]` : ''}
                            </td>
                            <td className="p-1 border-r border-slate-200 text-center font-mono">{plan.godets || 0}</td>
                            <td className="p-1 border-r border-slate-200 text-center font-mono font-bold">{targetVolOrNull === null ? '—' : `${toFixedFr(targetVolOrNull, 1)} m³`}</td>
                            <td className="p-1 border-r border-slate-200 text-center font-mono">{Number(plan.hoursWorked) > 0 ? `${toFixedFr(Number(plan.hoursWorked), 1)} h prévues` : '—'}</td>
                            <td className="p-1 border-r border-slate-200 text-center font-mono text-slate-600 select-none bg-slate-100/30">-</td>
                            <td className="p-1 border-r border-slate-200 text-center font-mono text-slate-600 select-none bg-slate-100/30">-</td>
                            <td className="p-1 border-r border-slate-200 text-center font-mono text-slate-600 select-none bg-slate-100/30">-</td>
                          </tr>
                          {/* Real Row */}
                          <tr className="bg-white text-slate-900 font-bold">
                            <td className="p-1 border-r border-slate-200 text-[8px] font-black uppercase text-center bg-slate-50/50 select-none">
                              <div className="flex items-center justify-center gap-1">
                                <Pencil className="w-2.5 h-2.5 text-red-700" /> Réel
                              </div>
                            </td>
                            <td className="p-1 border-r border-slate-200">
                              <EmployeeCell
                                matricule={row.driverMatricule}
                                name={row.driverName}
                                onChange={(mat) => updateDeblayageCell(postName, idx, 'driverMatricule', mat)}
                                employees={employees}
                                placeholder="Conducteur..."
                                plannedMatricule={plan.driverMatricule}
                                onKeyDown={handleKeyDown}
                              />
                            </td>
                            <td className="p-1 border-r border-slate-200">
                              <select
                                value={row.engineId || row.engineCode || ''}
                                onChange={e => updateDeblayageCell(postName, idx, 'engineId', e.target.value)}
                                onKeyDown={handleKeyDown}
                                className="w-full border border-slate-200 p-0.5 font-mono text-[10px] font-bold"
                              >
                                <option value="">-- LHD --</option>
                                {platformSettings.engines.map(eng => <option key={eng} value={eng}>{eng}</option>)}
                              </select>
                              {engineMismatch && (
                                <div className="text-[7.5px] font-black uppercase text-amber-700 leading-none mt-0.5 select-none">
                                  <AlertTriangle className="w-3 h-3 inline-block mr-0.5 align-[-2px]" /> ≠ Plan ({plan.engineId || plan.engineCode || ''})
                                </div>
                              )}
                            </td>
                            <td className="p-1 border-r border-slate-200 text-center">
                              <input
                                type="number"
                                min={0}
                                value={row.godets === 0 || row.godets === undefined ? '' : row.godets}
                                placeholder="0"
                                onChange={e => updateDeblayageCell(postName, idx, 'godets', Number(e.target.value))}
                                onKeyDown={handleKeyDown}
                                className="w-full text-center bg-transparent border border-dashed border-slate-300 outline-none select-all font-black text-[11px]"
                              />
                            </td>
                            <td className="p-1 border-r border-slate-200 text-center font-bold font-mono text-emerald-800 bg-slate-50/10">
                              {toFixedFr((row.volumeEstimated ?? 0), 1)}
                            </td>
                            <td className="p-1 border-r border-slate-200 text-center">
                              <div className="flex items-center gap-0.5 justify-center">
                                {renderTimeSelect(row.startTime || '', (val) => updateDeblayageCell(postName, idx, 'startTime', val), handleKeyDown)}
                                <span className="text-[9px] text-slate-500 font-bold select-none">→</span>
                                {renderTimeSelect(row.endTime || '', (val) => updateDeblayageCell(postName, idx, 'endTime', val), handleKeyDown)}
                              </div>
                            </td>
                            {/* Real Durée display (non-editable, calculated) */}
                            <td className="p-1 border-r border-slate-200 text-center font-mono text-[10px] bg-slate-50/50">
                              {(() => {
                                const dur = calculateDuration(row.startTime || '', row.endTime || '');
                                return dur > 0 ? `${toFixedFr(dur, 1)}h` : '-';
                              })()}
                            </td>

                            {/* Real Norme display (non-editable, fixed) */}
                            <td className="p-1 border-r border-slate-200 text-center font-mono text-[10px] text-slate-500 bg-slate-50/50">
                              6,0 h
                            </td>

                            {/* Real Écart display (non-editable, calculated badge) */}
                            <td className="p-1 border-r border-slate-200 text-center font-mono text-[10px] bg-slate-50/50 min-w-[120px]">
                              {(() => {
                                const dur = calculateDuration(row.startTime || '', row.endTime || '');
                                if (dur <= 0) return <span className="text-slate-500 font-medium">-</span>;
                                const gap = dur - 6.0;
                                
                                if (gap > 0) {
                                  return (
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase bg-rose-50 text-rose-800 border border-rose-200">
                                      <AlertTriangle className="w-3 h-3 inline-block mr-0.5 align-[-2px]" /> +{toFixedFr(gap, 1)}h dépassement
                                    </span>
                                  );
                                } else if (gap === 0) {
                                  return (
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase bg-emerald-50 text-emerald-800 border border-emerald-200">
                                      Conforme
                                    </span>
                                  );
                                } else {
                                  return (
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase bg-sky-50 text-sky-800 border border-sky-200">
                                      {toFixedFr(gap, 1)} h
                                    </span>
                                  );
                                }
                              })()}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>


                  </div>

                  {/* Calculations and Deviations */}
                  <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-[10px] text-slate-600">
                    <div className="flex items-center gap-1.5">
                      <TrendingUp className="w-3.5 h-3.5 text-blue-500" />
                      {targetVolOrNull === null ? (
                        <span>Écart de volume / objectif : <strong className="text-slate-500">— (aucun engin planifié)</strong></span>
                      ) : (
                      <span>Écart de volume / objectif : <strong className={diffVolAbs === 0 ? "text-slate-600" : diffVolAbs > 0 ? "text-emerald-700 bg-emerald-50 px-1 rounded font-bold" : "text-rose-700 bg-rose-50 px-1 rounded font-bold"}>
                        {diffVolAbs > 0 ? '+' : ''}{toFixedFr(diffVolAbs, 1)} m³ ({diffVolPct > 0 ? '+' : ''}{toFixedFr(diffVolPct, 1)} %)
                      </strong></span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-[10px] text-slate-500 font-bold italic p-3 bg-slate-50 rounded border border-dashed border-slate-200/60 font-black uppercase tracking-wider text-center">
            Aucun engin de déblayage pour ce secteur.
          </div>
        )}
      </div>
    );
  };
