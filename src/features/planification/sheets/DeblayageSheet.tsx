import { displayLineNumbers } from '../lib/rows';
import { Tractor, Package, Waves, ArrowDownToLine, Trash2 } from 'lucide-react';
import React from 'react';
import { getSectorBadgeStyles, isSectorMatching } from '../lib/sectors';
import { handleKeyDown } from '../editing/keyboard';
import { MatriculeAutocomplete } from '../../../components/MatriculeAutocomplete';
import { getBucketCapacity } from '../../shared/workbook/buckets';
import { toFixedFr } from '../../../lib/formatNumber';

export interface RenderDeblayageSheetDeps {
  addFosseRowToDeblayageSector: any;
  addGoulouteRowToDeblayageSector: any;
  addRowToDeblayageSector: any;
  addStockRowToDeblayageSector: any;
  chantiers: any;
  chantiersById: any;
  deblayageRowsByPost: any;
  deleteDeblayageRowAt: any;
  employees: any;
  isDeblayageRowRemovable: any;
  platformSettings: any;
  updateDeblayageCell: any;
}

/** Bloc JSX déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 1770 à l'extraction) : texte identique mot pour mot ; les variables lues sont passées dans `deps`, sous le même nom. */
export const renderDeblayageSheet = (deps: RenderDeblayageSheetDeps) => {
  const { addFosseRowToDeblayageSector, addGoulouteRowToDeblayageSector, addRowToDeblayageSector, addStockRowToDeblayageSector, chantiers, chantiersById, deblayageRowsByPost, deleteDeblayageRowAt, employees, isDeblayageRowRemovable, platformSettings, updateDeblayageCell } = deps;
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
                    const rowsForPost = deblayageRowsByPost[p] || [];
                    const lineNo = displayLineNumbers(rowsForPost);
                    const SECTOR_ORDER = ['Imiter 1', 'Imiter 2', 'Imiter Est', 'Autres / Non classés'];

                    return (
                      <div key={p} className="p-[1.5px] bg-gradient-to-r from-[#ffd700] via-[#f59e0b] to-[#b8860b] rounded-2xl shadow-sm">
                        <div className="bg-white p-4 rounded-2xl h-full">
                        {/* Shifty/Post block banner */}
                        <div className="flex flex-col items-center justify-center mb-5 mt-1 select-none">
                          <h4 className="text-[13px] font-black uppercase tracking-[0.25em] flex items-center gap-2">
                            <Tractor className="w-4 h-4 text-minage" />
                            <span className="bg-gradient-to-r from-[#8a660d] via-[#b8860b] to-[#8a660d] bg-clip-text text-transparent">
                              {p}
                            </span>
                            <span className="font-extrabold tracking-normal text-[11px] bg-gradient-to-r from-[#8a660d] via-[#b8860b] to-[#8a660d] bg-clip-text text-transparent">
                              ({postHoursLabels[p]})
                            </span>
                          </h4>
                          <div className="w-16 h-[1.5px] bg-gradient-to-r from-transparent via-[#b8860b]/35 to-transparent mt-1.5" />
                        </div>

                        <div className="overflow-x-auto scrollbar-thin overscroll-x-contain rounded-lg border border-slate-200">
                          <table className="w-full text-left border-collapse text-[11px] min-w-[720px]">
                            <thead>
                              <tr className="bg-[#0f172a] text-white border-b-2 border-minage select-none text-[9.5px] font-extrabold tracking-[0.08em] uppercase sticky top-0 z-10">
                                <th className="p-3 border-r border-slate-700/40 text-center w-8 select-none bg-slate-900 text-minage-bright font-black sticky top-0 left-0 z-30">#</th>
                                <th className="p-3 min-w-[124px] border-r border-slate-700/40 bg-slate-900 text-minage-bright font-black tracking-[0.08em] sticky top-0 left-8 z-30 border-l-2 border-l-[#b8860b] shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">Chantier de nettoyage</th>
                                <th className="p-3 min-w-[160px] border-r border-slate-700/40 text-slate-300 font-semibold tracking-[0.08em]">Conducteur d'engin (matricule / nom)</th>
                                <th className="p-3 border-r border-slate-700/40 min-w-[140px] text-slate-300 font-semibold tracking-[0.08em]">Machine / Engin</th>
                                <th className="p-3 border-r border-slate-700/40 w-20 text-center text-slate-300 font-semibold">Godets planifiés</th>
                                <th className="p-3 border-r border-slate-700/40 w-24 text-center text-amber-200 font-black">Volume estimé <span className="normal-case">(m³)</span></th>
                                <th className="p-3 text-center w-24 text-slate-300 font-semibold">Heures de travail</th>
                              </tr>
                            </thead>
                            <tbody>
                              {SECTOR_ORDER.map(sec => {
                                const sectorRowsWithIdx = rowsForPost
                                  .map((row, idx) => ({ row, idx }))
                                  .filter(item => (item.row.sectorGroup || 'Autres / Non classés') === sec);

                                if (sectorRowsWithIdx.length === 0) return null;

                                return (
                                  <React.Fragment key={sec}>
                                    {/* Group Sector Header */}
                                    <tr className="bg-[#FFF8E1] border-t-[3px] border-b border-t-[#D9B45A] border-b-[#E8D9A8] select-none">
                                      <td colSpan={7} className="py-2 px-3">
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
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
                                          
                                          <div className="flex items-center gap-2 shadow-sm rounded-md bg-white p-0.5">
                                            {/* Button inline in header for high compactness */}
                                            <button
                                              type="button"
                                              onClick={() => addRowToDeblayageSector(p, sec)}
                                              className="text-[9px] font-black text-[#03202b] hover:bg-sky-400 bg-sterile border border-transparent px-2.5 py-1.5 rounded transition-all cursor-pointer flex items-center gap-1 uppercase tracking-wider"
                                              title={`Ajouter un chantier de nettoyage à ${sec}`}
                                            >
                                              + Ajouter une ligne
                                            </button>

                                            <button
                                              type="button"
                                              onClick={() => addStockRowToDeblayageSector(p, sec)}
                                              className="text-[9px] font-black text-amber-950 hover:bg-amber-200 bg-amber-100 border border-amber-200 px-2.5 py-1.5 rounded transition-all cursor-pointer flex items-center gap-1 uppercase tracking-wider"
                                              title={`Ajouter un déblayage de stock à ${sec}`}
                                            >
                                              <Package className="w-3 h-3" /> + Stock manuel
                                            </button>
                                            {sec === 'Imiter Est' && (
                                              <>
                                                <button
                                                  type="button"
                                                  onClick={() => addGoulouteRowToDeblayageSector(p)}
                                                  className="text-[9px] font-black text-sky-950 hover:bg-sky-200 bg-sky-100 border border-sky-200 px-2.5 py-1.5 rounded transition-all cursor-pointer flex items-center gap-1 uppercase tracking-wider"
                                                  title="Ajouter une ligne Remplissage de la goulotte (Imiter Est Bure)"
                                                >
                                                  <Waves className="w-3 h-3" /> + Goulotte
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => addFosseRowToDeblayageSector(p)}
                                                  className="text-[9px] font-black text-purple-950 hover:bg-purple-200 bg-purple-100 border border-purple-200 px-2.5 py-1.5 rounded transition-all cursor-pointer flex items-center gap-1 uppercase tracking-wider"
                                                  title="Ajouter une ligne Déblayage de la fosse (Imiter Est Bure)"
                                                >
                                                  <ArrowDownToLine className="w-3 h-3" /> + Fosse
                                                </button>
                                              </>
                                            )}
                                          </div>
                                        </div>
                                      </td>
                                    </tr>

                                    {/* Sector matching rows */}
                                    {sectorRowsWithIdx.map(({ row, idx: flatIdx }) => {
                                      const options = chantiers.filter(c => sec === 'Autres / Non classés' || isSectorMatching(c.sector, sec));
                                      const hasChantier = options.some(o => o.id === row.chantierId);
                                      const fallbackChantier = row.chantierId && !hasChantier ? (chantiersById.get(row.chantierId) || null) : null;

                                      return (
                                        <tr 
                                          key={(row as any)._rk || flatIdx}
                                          className="border-b border-slate-300 even:bg-slate-50/70 hover:bg-amber-50/50 focus-within:bg-amber-50/70"
                                        >
                                          {/* Line Index & Trash */}
                                          <td className="p-1 px-1.5 border-r border-slate-300 text-center text-[10.5px] text-slate-500 font-mono w-8 select-none relative group bg-slate-50 sticky left-0 z-20">
                                            <span className="group-hover:opacity-0 transition-opacity">{lineNo.get(flatIdx) ?? flatIdx + 1}</span>
                                            {isDeblayageRowRemovable(p, flatIdx) && (
                                              <button
                                                type="button"
                                                onClick={() => deleteDeblayageRowAt(p, flatIdx)}
                                                className="absolute inset-x-0.5 top-0.5 bottom-0.5 bg-red-100 hover:bg-red-200 text-red-600 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity rounded cursor-pointer text-[10.5px] font-black border-none outline-none"
                                                title="Retirer cette ligne"
                                              ><Trash2 className="w-3 h-3" /></button>
                                            )}
                                          </td>

                                          {/* Chantier dropdown selection */}
                                          <td className="p-1 border-r border-slate-300 min-w-[124px] focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40 sticky left-8 z-20 bg-white shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">
                                            {row.chantierId?.startsWith('stock_') ? (
                                              <div className="flex items-center gap-1.5 w-full">
                                                <button
                                                  type="button"
                                                  onClick={() => updateDeblayageCell(p, flatIdx, 'chantierId', '')}
                                                  className="text-[8.5px] bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-900 font-extrabold px-1.5 py-0.5 rounded uppercase shrink-0 transition-all cursor-pointer select-none"
                                                  title="Revenir à un chantier standard"
                                                >
                                                  Retirer stock
                                                </button>
                                                <input
                                                  type="text"
                                                  value={row.chantierId.replace('stock_', '')}
                                                  onChange={e => updateDeblayageCell(p, flatIdx, 'chantierId', 'stock_' + e.target.value)}
                                                  onKeyDown={handleKeyDown}
                                                  className="w-full bg-transparent font-extrabold p-0.5 text-[11px] uppercase outline-none text-amber-900 border-none"
                                                  placeholder="Nom du stock..."
                                                />
                                              </div>
                                            ) : row.chantierId === 'goulotte_BURE' ? (
                                              <div className="flex items-center gap-1.5 w-full">
                                                <button
                                                  type="button"
                                                  onClick={() => updateDeblayageCell(p, flatIdx, 'chantierId', '')}
                                                  className="text-[8.5px] bg-sky-100 hover:bg-sky-200 border border-sky-300 text-sky-900 font-extrabold px-1.5 py-0.5 rounded uppercase shrink-0 transition-all cursor-pointer select-none"
                                                  title="Revenir à un chantier standard"
                                                >
                                                  Retirer goulotte
                                                </button>
                                                <span className="text-[11px] font-extrabold uppercase text-sky-900">Remplissage de la goulotte</span>
                                              </div>
                                            ) : row.chantierId === 'fosse_BURE' ? (
                                              <div className="flex items-center gap-1.5 w-full">
                                                <button
                                                  type="button"
                                                  onClick={() => updateDeblayageCell(p, flatIdx, 'chantierId', '')}
                                                  className="text-[8.5px] bg-purple-100 hover:bg-purple-200 border border-purple-300 text-purple-900 font-extrabold px-1.5 py-0.5 rounded uppercase shrink-0 transition-all cursor-pointer select-none"
                                                  title="Revenir à un chantier standard"
                                                >
                                                  Retirer fosse
                                                </button>
                                                <span className="text-[11px] font-extrabold uppercase text-purple-900">Déblayage de la fosse</span>
                                              </div>
                                            ) : (
                                              <select
                                                value={row.chantierId}
                                                onChange={e => updateDeblayageCell(p, flatIdx, 'chantierId', e.target.value)}
                                                onKeyDown={handleKeyDown}
                                                className="w-full bg-transparent border-0 font-extrabold p-0.5 text-[11px] uppercase outline-none text-slate-800"
                                              >
                                                <option value="">(Vide)</option>
                                                <option value="stock_NOUVEAU STOCK" className="text-amber-800 font-bold bg-amber-50">+ Nouveau stock</option>
                                                {fallbackChantier && (
                                                  <option value={fallbackChantier.id}>
                                                    {fallbackChantier.name || fallbackChantier.id} (Hors-sec)
                                                  </option>
                                                )}
                                                {options.map(c => (
                                                  <option key={c.id} value={c.id}>{c.name || c.id}</option>
                                                ))}
                                              </select>
                                            )}
                                          </td>

                                          {/* Driver */}
                                          <td className="p-0.5 border-r border-slate-300 min-w-[160px] focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
                                            <MatriculeAutocomplete
                                              value={row.driverMatricule}
                                              onChange={(matricule) => updateDeblayageCell(p, flatIdx, 'driverMatricule', matricule)}
                                              employees={employees}
                                              sector={sec !== 'Autres / Non classés' ? sec : undefined}
                                              fonctions={['CONDUCTEUR_ENGIN']}
                                              post={p}
                                              placeholder="M-..."
                                              onKeyDown={handleKeyDown}
                                            />
                                          </td>

                                          {/* Engine */}
                                          <td className="p-1 border-r border-slate-300 min-w-[140px] focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
                                            <select
                                              value={row.engineId}
                                              onChange={e => updateDeblayageCell(p, flatIdx, 'engineId', e.target.value)}
                                              onKeyDown={handleKeyDown}
                                              className="w-full bg-transparent border-0 font-bold text-[11px] uppercase outline-none text-slate-800"
                                            >
                                              <option value="">(Machine LHD)</option>
                                              {(platformSettings?.engines || []).map(eng => (
                                                <option key={eng} value={eng}>
                                                  {eng}
                                                </option>
                                              ))}
                                            </select>
                                          </td>

                                          {/* Godets */}
                                          <td className="p-1 border-r border-slate-300 w-20 text-center focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
                                            <input
                                              type="number"
                                              min={0}
                                              step={1}
                                              value={row.godets === 0 ? '' : row.godets}
                                              placeholder="0"
                                              onChange={e => updateDeblayageCell(p, flatIdx, 'godets', Number(e.target.value))}
                                              onKeyDown={handleKeyDown}
                                              className="w-full bg-transparent text-center font-bold text-[11px] outline-none border-0 text-slate-800"
                                            />
                                            <div className="text-[8px] text-slate-500 mt-0.5 text-center select-none font-bold">
                                              {getBucketCapacity(row.engineId || '', platformSettings?.lhdBucketCapacities).toFixed(1).replace('.', ',')} m³/godet
                                            </div>
                                          </td>

                                          {/* Volume estimated */}
                                          <td className="p-1 border-r border-slate-300 w-24 text-center font-mono font-extrabold text-blue-600 bg-slate-50/80 select-none">
                                            {toFixedFr(row.volumeEstimated, 1)} m³
                                          </td>

                                          {/* Hours worked */}
                                          <td className="p-1 border-r border-slate-300 w-24 text-center focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
                                            <input
                                              type="number"
                                              min={0}
                                              step="0.5"
                                              value={row.hoursWorked}
                                              onChange={e => updateDeblayageCell(p, flatIdx, 'hoursWorked', Number(e.target.value))}
                                              onKeyDown={handleKeyDown}
                                              className="w-full bg-transparent text-center font-bold text-[11px] outline-none border-0 text-slate-800"
                                            />
                                          </td>

                                          
                                        </tr>
                                      );
                                    })}

                                    {/* Sector addition row removed - moved inline in header */}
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
