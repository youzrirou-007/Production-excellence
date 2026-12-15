import { displayLineNumbers, isVoleeRow } from '../lib/rows';
import { Hammer, ShieldCheck, UserCheck, Bomb, Trash2, Info } from 'lucide-react';
import { toFixedFr, fmtKg, fmtTovexKg } from '../../../lib/formatNumber';
import { countedStoredMeterage, isCreusementDivers } from '../../../lib/meterageGate';
import React from 'react';
import { getSectorBadgeStyles, isSectorMatching } from '../lib/sectors';
import { MatriculeAutocomplete } from '../../../components/MatriculeAutocomplete';
import { handleKeyDown } from '../editing/keyboard';
import { chantierAdvanceTypes, type AdvanceType, type BarType, allowedBars, ALL_BARS, parseBar, parseSection, theoreticalExplosives } from '../../../lib/operationTypes';
import { barLabelOf } from '../../../lib/yieldClassification';

export interface RenderMinageSheetDeps {
  addBoltingForSector: any;
  addRowToMinageSector: any;
  chantiers: any;
  chantiersById: any;
  deleteMinageRowAt: any;
  employees: any;
  explosifsTotauxParPoste: any;
  handleToggleManualOverride: any;
  isMinageRowRemovable: any;
  minageRowsByPost: any;
  sectorBoutefeus: any;
  sectorChiefs: any;
  setSectorBoutefeus: any;
  setSectorChiefs: any;
  updateMinageCell: any;
}

/** Bloc JSX déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 1225 à l'extraction) : texte identique mot pour mot ; les variables lues sont passées dans `deps`, sous le même nom. */
export const renderMinageSheet = (deps: RenderMinageSheetDeps) => {
  const { addBoltingForSector, addRowToMinageSector, chantiers, chantiersById, deleteMinageRowAt, employees, explosifsTotauxParPoste, handleToggleManualOverride, isMinageRowRemovable, minageRowsByPost, sectorBoutefeus, sectorChiefs, setSectorBoutefeus, setSectorChiefs, updateMinageCell } = deps;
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
                    const rowsForPost = minageRowsByPost[p] || [];
                    const lineNo = displayLineNumbers(rowsForPost);
                    const SECTOR_ORDER = ['Imiter 1', 'Imiter 2', 'Imiter Est', 'Autres / Non classés'];

                    return (
                      <div key={p} className="p-[1.5px] bg-gradient-to-r from-[#ffd700] via-[#f59e0b] to-[#b8860b] rounded-2xl shadow-sm">
                        <div className="bg-white p-4 rounded-2xl h-full">
                        {/* Shifty/Post block banner */}
                        <div className="relative flex flex-col items-center justify-center mb-5 mt-1 select-none">
                          <h4 className="text-[13px] font-black uppercase tracking-[0.25em] flex items-center gap-2">
                            <Hammer className="w-4 h-4 text-minage" />
                            <span className="bg-gradient-to-r from-[#8a660d] via-[#b8860b] to-[#8a660d] bg-clip-text text-transparent">
                              {p}
                            </span>
                            <span className="font-extrabold tracking-normal text-[11px] bg-gradient-to-r from-[#8a660d] via-[#b8860b] to-[#8a660d] bg-clip-text text-transparent">
                              ({postHoursLabels[p]})
                            </span>
                          </h4>
                          <div className="w-16 h-[1.5px] bg-gradient-to-r from-transparent via-[#b8860b]/35 to-transparent mt-1.5" />
                          {/* Total du poste, en un coup d'œil */}
                          {(() => {
                            const t = explosifsTotauxParPoste[p];
                            if (!t || t.chantiers === 0) return <span className="mt-1.5 text-[10.5px] font-bold text-slate-500">Aucun chantier planifié</span>;
                            return (
                              <span className="mt-1.5 inline-flex flex-wrap items-center justify-center gap-x-2 text-[10.5px] font-bold text-slate-600 bg-amber-50/70 border border-amber-200 rounded-full px-3 py-0.5">
                                <span>{t.chantiers} chantier{t.chantiers > 1 ? 's' : ''}</span>
                                <span className="text-amber-300">·</span>
                                <span className="font-mono font-black text-blue-700">{toFixedFr(t.meters, 1)} m</span>
                                <span className="text-amber-300">·</span>
                                <span className="font-mono font-black text-minage">{fmtKg(t.anfo)} kg ANFO</span>
                                <span className="text-amber-300">·</span>
                                <span className="font-mono font-black text-slate-700">{fmtTovexKg(t.tovex)} kg Tovex</span>
                                <span className="text-amber-300">·</span>
                                <span className="font-mono font-black text-slate-700">{t.amorces} amorce{t.amorces > 1 ? 's' : ''}</span>
                              </span>
                            );
                          })()}
                          
                          {/* Option B: Max right Add Bolting Station Dropdown */}
                          <div className="relative sm:absolute right-0 sm:top-1/2 sm:-translate-y-1/2 flex items-center gap-2 mt-2 sm:mt-0">
                            <span className="text-[9.5px] font-black text-slate-500 uppercase tracking-wider hidden md:inline-flex items-center gap-1"><ShieldCheck className="w-3 h-3" /> Ajouter un travail annexe :</span>
                            <select
                              value=""
                              onChange={(e) => {
                                if (e.target.value) {
                                  addBoltingForSector(p, e.target.value);
                                  e.target.value = "";
                                }
                              }}
                              className="bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 text-[10px] font-black uppercase tracking-wider px-3 py-1.5 rounded-lg border border-amber-400/40 outline-none cursor-pointer shadow-sm transition-all"
                            >
                              <option value="" disabled className="text-slate-500 font-extrabold">Choisir le secteur</option>
                              <option value="Imiter 1" className="bg-white text-slate-950 font-semibold">Secteur Imiter 1</option>
                              <option value="Imiter 2" className="bg-white text-slate-950 font-semibold">Secteur Imiter 2</option>
                              <option value="Imiter Est" className="bg-white text-slate-950 font-semibold">Secteur Imiter Est</option>
                            </select>
                          </div>
                        </div>

                        <div className="overflow-x-auto scrollbar-thin overscroll-x-contain rounded-lg border border-slate-200">
                          <table className="w-full text-left border-collapse text-[11px] min-w-[780px]">
                            <thead>
                              <tr className="bg-[#0f172a] text-white border-b-2 border-minage select-none text-[9.5px] font-extrabold tracking-[0.08em] uppercase sticky top-0 z-10">
                                <th className="p-3 border-r border-slate-700/40 text-center w-8 select-none bg-slate-900 text-minage-bright font-black sticky top-0 left-0 z-30">#</th>
                                <th className="p-3 min-w-[124px] border-r border-slate-700/40 bg-slate-900 text-minage-bright font-black tracking-[0.08em] sticky top-0 left-8 z-30 border-l-2 border-l-[#b8860b] shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">Chantier</th>
                                <th className="p-3 min-w-[118px] border-r border-slate-700/40 text-amber-200 font-black tracking-[0.08em]">Type d'avancement</th>
                                <th className="p-3 min-w-[144px] border-r border-slate-700/40 text-slate-300 font-semibold tracking-[0.08em]">Mineur (matricule / nom)</th>
                                <th className="p-3 min-w-[144px] border-r border-slate-700/40 text-slate-300 font-semibold tracking-[0.08em]">Aide-mineur</th>
                                <th className="p-3 border-r border-slate-700/40 w-20 text-center text-slate-300 font-semibold">Section</th>
                                <th className="p-3 border-r border-slate-700/40 w-24 text-center text-slate-300 font-semibold">Type de barre</th>
                                <th className="p-3 border-r border-slate-700/40 w-20 text-center text-amber-200 font-black">Métrage planifié</th>
                                <th className="p-3 border-r border-slate-700/40 w-16 text-center text-slate-300 font-semibold">Trous prévus</th>
                                <th className="p-3 border-r border-slate-700/40 w-16 text-center text-amber-200 font-black">ANFO <span className="normal-case">(kg)</span></th>
                                <th className="p-3 border-r border-slate-700/40 w-16 text-center text-slate-300 font-semibold">Tovex <span className="normal-case">(kg)</span></th>
                                <th className="p-3 text-center w-16 text-amber-200 font-black">Amorces</th>
                                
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
                                    {/* Sector Header Badge Row */}
                                    <tr className="bg-[#FFF8E1] border-t-[3px] border-b border-t-[#D9B45A] border-b-[#E8D9A8] select-none">
                                      <td colSpan={12} className="py-2.5 px-3">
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
                                            {/* Button inline in header for high compactness */}
                                            <button
                                              type="button"
                                              onClick={() => addRowToMinageSector(p, sec)}
                                              className="text-[9.5px] font-black text-[#03202b] hover:bg-sky-400 bg-sterile border border-transparent px-2.5 py-1.5 rounded transition-all cursor-pointer flex items-center gap-1 uppercase tracking-wider shadow-xs"
                                              title={`Ajouter un chantier de production à ${sec}`}
                                            >
                                              + Ajouter une ligne
                                            </button>

                                            {/* Sector Chief Selection */}
                                            {sec !== 'Autres / Non classés' && (
                                              <div className="flex items-center gap-2 bg-white border border-slate-200 px-3 py-1 rounded-lg shadow-sm">
                                                <span className="text-[9px] font-black text-slate-500 uppercase tracking-widest inline-flex items-center gap-1">
                                                  <UserCheck className="w-3 h-3" /> {p === 'Poste 1' ? 'Responsable de secteur' : 'Chef de poste'} :
                                                </span>
                                                <div className="w-56 text-black font-semibold text-[10.5px]">
                                                  <MatriculeAutocomplete
                                                    onKeyDown={handleKeyDown}
                                                    value={sectorChiefs[p]?.[sec as 'Imiter 2' | 'Imiter 1' | 'Imiter Est'] || ''}
                                                    onChange={(matricule) => {
                                                      setSectorChiefs(prev => ({
                                                        ...prev,
                                                        [p]: {
                                                          ...(prev[p] || {}),
                                                          [sec]: matricule
                                                        }
                                                      }));
                                                    }}
                                                    employees={employees}
                                                    sector={sec !== 'Autres / Non classés' ? sec : undefined}
                                                    fonctions={['CHEF']}
                                                    post={p}
                                                    placeholder="Matricule du chef…"
                                                  />
                                                </div>
                                              </div>
                                            )}

                                            {/* Sector Boutefeu Selection — disponible sur tous les postes.
                                                Le Poste 3 n'a normalement pas de boutefeu, mais si le donneur
                                                d'ordre l'exige le champ reste saisissable (et facultatif). */}
                                            {sec !== 'Autres / Non classés' && (
                                              <div className="flex items-center gap-2 bg-amber-50/75 border border-amber-200 px-3 py-1 rounded-lg shadow-sm">
                                                <span className="text-[9px] font-black text-amber-800 uppercase tracking-widest flex items-center gap-1 select-none">
                                                  <Bomb className="w-3 h-3" /> Boutefeu{p === 'Poste 3' ? ' (facultatif)' : ''} :
                                                </span>
                                                <div className="w-56 text-black font-semibold text-[10.5px]">
                                                  <MatriculeAutocomplete
                                                    onKeyDown={handleKeyDown}
                                                    value={sectorBoutefeus[p]?.[sec as 'Imiter 2' | 'Imiter 1' | 'Imiter Est'] || ''}
                                                    onChange={(matricule) => {
                                                      setSectorBoutefeus(prev => ({
                                                        ...prev,
                                                        [p]: {
                                                          ...(prev[p] || {}),
                                                          [sec]: matricule
                                                        }
                                                      }));
                                                    }}
                                                    employees={employees}
                                                    fonctions={['BOUTEFEU']}
                                                    post={p}
                                                    placeholder={p === 'Poste 3' ? 'Boutefeu (si exigé)…' : 'Matricule du boutefeu…'}
                                                  />
                                                </div>
                                              </div>
                                            )}
                                          </div>
                                        </div>
                                      </td>
                                    </tr>

                                    {/* Group matching rows */}
                                    {sectorRowsWithIdx.map(({ row, idx: flatIdx }, sIdx) => {
                                      // Minage : seulement les chantiers qui ont au moins un type d'avancement (pas les chantiers de travaux annexes seuls)
                                      const options = chantiers.filter(c => (sec === 'Autres / Non classés' || isSectorMatching(c.sector, sec)) && chantierAdvanceTypes(c).length > 0);
                                      const hasChantier = options.some(o => o.id === row.chantierId);
                                      const fallbackChantier = row.chantierId && !hasChantier ? (chantiersById.get(row.chantierId) || null) : null;

                                      // Evaluate row span dynamically for miner, assistant, rounds, and meters columns
                                      const isChild = isVoleeRow(row);
                                      let rowSpan = 1;
                                      if (!isChild) {
                                        let nextIdx = sIdx + 1;
                                        while (
                                          nextIdx < sectorRowsWithIdx.length &&
                                          (sectorRowsWithIdx[nextIdx].row as any).remarks &&
                                          (sectorRowsWithIdx[nextIdx].row as any).remarks.includes('(Volée')
                                        ) {
                                          rowSpan++;
                                          nextIdx++;
                                        }
                                      }

                                      return (
                                        <tr 
                                          key={(row as any)._rk || flatIdx}
                                          className="border-b border-slate-300 even:bg-slate-50/70 hover:bg-amber-50/50 focus-within:bg-amber-50/70"
                                        >
                                          {/* Line Index & Delete Action */}
                                          <td className="p-1 px-1.5 border-r border-slate-300 text-center text-[10.5px] text-slate-500 font-mono w-8 select-none relative group bg-slate-50 sticky left-0 z-20">
                                            <span className="group-hover:opacity-0 transition-opacity">{lineNo.get(flatIdx) ?? flatIdx + 1}</span>
                                            {isMinageRowRemovable(p, flatIdx) && (
                                              <button
                                                type="button"
                                                onClick={() => deleteMinageRowAt(p, flatIdx)}
                                                className="absolute inset-x-0.5 top-0.5 bottom-0.5 bg-red-50 hover:bg-red-100 text-red-600 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity rounded cursor-pointer text-[10.5px] font-black border-none outline-none"
                                                title="Retirer cette ligne"
                                              ><Trash2 className="w-3 h-3" /></button>
                                            )}
                                          </td>

                                          {/* Chantier dropdown selection */}
                                          <td className="p-1 border-r border-slate-300 min-w-[124px] focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40 sticky left-8 z-20 bg-white shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">
                                            <select
                                              value={row.chantierId}
                                              onChange={e => updateMinageCell(p, flatIdx, 'chantierId', e.target.value)}
                                              onKeyDown={handleKeyDown}
                                              className="w-full bg-transparent border-0 font-extrabold p-0.5 text-[11px] uppercase outline-none text-slate-800"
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

                                          {/* Type d'avancement : types du chantier ; un seul → rempli automatiquement */}
                                          <td className={`p-1 border-r border-slate-300 min-w-[118px] focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset ${row.chantierId && !row.advanceType ? 'bg-red-50' : ''}`}>
                                            {(() => {
                                              const ch = chantiersById.get(row.chantierId);
                                              const types = ch ? chantierAdvanceTypes(ch) : [];
                                              const list = row.advanceType && !types.includes(row.advanceType as AdvanceType) ? [row.advanceType as AdvanceType, ...types] : types;
                                              return (
                                                <select
                                                  value={row.advanceType || ''}
                                                  disabled={!row.chantierId}
                                                  onChange={e => updateMinageCell(p, flatIdx, 'advanceType', e.target.value)}
                                                  onKeyDown={handleKeyDown}
                                                  className={`w-full bg-transparent border-0 font-bold p-0.5 text-[11px] outline-none ${row.chantierId && !row.advanceType ? 'text-red-700' : 'text-slate-800'}`}
                                                  title={row.chantierId && !row.advanceType ? "Type d'avancement à choisir" : undefined}
                                                >
                                                  <option value="">{row.chantierId ? 'À choisir' : '—'}</option>
                                                  {list.map(t => <option key={t} value={t}>{t}</option>)}
                                                </select>
                                              );
                                            })()}
                                          </td>

                                          {/* Mineur */}
                                          {!isChild && (
                                            <td rowSpan={rowSpan} className="p-0.5 border-r border-slate-300 min-w-[180px] focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40 align-middle">
                                              <MatriculeAutocomplete
                                                value={row.minerMatricule}
                                                onChange={(matricule) => updateMinageCell(p, flatIdx, 'minerMatricule', matricule)}
                                                employees={employees}
                                                sector={sec !== 'Autres / Non classés' ? sec : undefined}
                                                fonctions={['MINEUR']}
                                                alternativeFonctions={['AIDE_MINEUR']}
                                                post={p}
                                                placeholder="M-..."
                                                onKeyDown={handleKeyDown}
                                              />
                                            </td>
                                          )}

                                          {/* Aide-Mineur */}
                                          {!isChild && (
                                            <td rowSpan={rowSpan} className="p-0.5 border-r border-slate-300 min-w-[180px] focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40 align-middle">
                                              <MatriculeAutocomplete
                                                value={row.assistantMatricule}
                                                onChange={(matricule) => updateMinageCell(p, flatIdx, 'assistantMatricule', matricule)}
                                                employees={employees}
                                                sector={sec !== 'Autres / Non classés' ? sec : undefined}
                                                fonctions={['AIDE_MINEUR']}
                                                post={p}
                                                placeholder="M-..."
                                                onKeyDown={handleKeyDown}
                                              />
                                            </td>
                                          )}

                                          {/* Section */}
                                          <td className="p-1 border-r border-slate-300 w-20 text-center focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
                                            <select
                                              value={row.gallerySize === null || row.gallerySize === undefined ? '' : String(row.gallerySize)}
                                              onChange={e => updateMinageCell(p, flatIdx, 'gallerySize', e.target.value === '' ? null : Number(e.target.value))}
                                              onKeyDown={handleKeyDown}
                                              className="w-full bg-transparent border-none text-center outline-none font-bold text-slate-800 text-[11px]"
                                            >
                                              <option value="">—</option>
                                              <option value="4">4 m²</option>
                                              <option value="9">9 m²</option>
                                              <option value="12">12 m²</option>
                                            </select>
                                          </td>

                                          {/* Type Barre */}
                                          {!isChild && (
                                            <td rowSpan={rowSpan} className="p-1 border-r border-slate-300 w-24 text-center focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40 align-middle">
                                              {(() => {
                                                // Barres du type (Administration) ; une barre déjà enregistrée hors liste reste affichée.
                                                const bars: BarType[] = row.advanceType ? [...allowedBars(row.advanceType as AdvanceType)] : [...ALL_BARS];
                                                const cur = parseBar(row.barType);
                                                if (cur && !bars.includes(cur)) bars.push(cur);
                                                return (
                                                  <select onKeyDown={handleKeyDown}
                                                    value={cur || ''}
                                                    onChange={e => updateMinageCell(p, flatIdx, 'barType', e.target.value)}
                                                    className="w-full bg-transparent border-none text-center outline-none font-bold text-slate-800 text-[11px]"
                                                  >
                                                    {!cur && <option value="">—</option>}
                                                    {bars.map(b => <option key={b} value={b}>{barLabelOf(b)}</option>)}
                                                  </select>
                                                );
                                              })()}
                                            </td>
                                          )}

                                          {/* Mètres prévus */}
                                          {!isChild && (
                                            <td rowSpan={rowSpan} className="p-1 border-r border-slate-300 w-20 text-center font-mono font-extrabold text-blue-600 bg-slate-50/80 select-none align-middle animate-fade-in">
                                              {/* Porte du métrage : un creusement divers est payé au devis (jamais de mètres prévus) */}
                                              {!row.chantierId ? <span className="text-slate-500 font-bold">—</span>
                                                : isCreusementDivers(row) ? <span className="text-[10px] font-black text-slate-500 uppercase" title="Creusement divers : payé au devis, jamais de mètres">Au devis</span>
                                                : `${toFixedFr(countedStoredMeterage(row), 1)} m`}
                                            </td>
                                          )}

                                              {/* Trous prévus */}
                                              <td className="p-1 border-r border-slate-300 w-16 text-center relative group/trous focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
                                                {row.explosivesManualOverride ? (
                                                  <div className="flex items-center justify-center gap-1">
                                                    <input
                                                      type="number"
                                                      min={0}
                                                      value={row.plannedHoles ?? ''}
                                                      onChange={e => updateMinageCell(p, flatIdx, 'plannedHoles', Number(e.target.value))}
                                                      onKeyDown={handleKeyDown}
                                                      className="w-full bg-transparent text-center font-mono font-bold text-[11px] outline-none border-none py-0.5 text-red-600"
                                                    />
                                                    <button
                                                      type="button"
                                                      onClick={() => handleToggleManualOverride(p, flatIdx)}
                                                      className="text-red-500 font-extrabold cursor-pointer hover:scale-125 transition-transform"
                                                      title="Clic pour repasser au calcul automatique"
                                                    >
                                                      *
                                                    </button>
                                                  </div>
                                                ) : (
                                                  <div
                                                    onDoubleClick={() => handleToggleManualOverride(p, flatIdx)}
                                                    className="cursor-pointer font-bold text-[11px] text-center select-none py-1 hover:bg-sky-50 w-full text-slate-800"
                                                    title="Double-clic pour modifier manuellement"
                                                  >
                                                    {row.plannedHoles}
                                                  </div>
                                                )}

                                                {/* High-fidelity professional tooltip popover */}
                                                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/trous:block w-72 bg-slate-950 text-slate-100 text-[10.5px] p-3 rounded-xl shadow-2xl z-50 border border-slate-800 pointer-events-none transition-all duration-200 text-left">
                                                  <div className="font-extrabold text-sterile uppercase tracking-wider text-[9px] mb-1">
                                                    <span className="inline-flex items-center gap-1"><Info className="w-3 h-3" /> Spécifications de tir et de forage</span>
                                                  </div>
                                                  <p className="font-semibold leading-relaxed text-slate-200">
                                                    {(() => {
                                                      // Théorique de l'Administration : type d'avancement × section × barre
                                                      const secM2 = parseSection(row.gallerySize);
                                                      const bar = parseBar(row.barType);
                                                      const t = row.advanceType && secM2 && bar ? theoreticalExplosives(row.advanceType as AdvanceType, secM2, bar) : null;
                                                      if (!t) return <>Pas d'explosifs théoriques pour cette ligne (type d'avancement, section ou barre non renseigné, ou combinaison non réglée dans l'Administration).</>;
                                                      return (
                                                        <>Théorique par volée pour <strong className="text-white">{row.advanceType}, {secM2} m², barre {barLabelOf(bar!)}</strong> : <strong className="text-white font-black">{t.trous} trous</strong>, <strong className="text-sterile font-black">{t.amorces} amorces</strong>, {toFixedFr(t.tovexKg, 1)} kg de Tovex et {toFixedFr(t.anfoKg, 1)} kg d'ANFO (réglables dans l'Administration).</>
                                                      );
                                                    })()}
                                                  </p>
                                                  <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-950"></div>
                                                </div>
                                              </td>

                                              {/* ANFO */}
                                              <td className="p-1 border-r border-slate-300 w-16 text-center focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
                                                {row.explosivesManualOverride ? (
                                                  <div className="flex items-center justify-center gap-1">
                                                    <input
                                                      type="number"
                                                      min={0}
                                                      value={row.anfo ?? ''}
                                                      onChange={e => updateMinageCell(p, flatIdx, 'anfo', Number(e.target.value))}
                                                      onKeyDown={handleKeyDown}
                                                      className="w-full bg-transparent text-center font-mono font-bold text-[11px] outline-none border-none py-0.5 text-red-600"
                                                    />
                                                    <button
                                                      type="button"
                                                      onClick={() => handleToggleManualOverride(p, flatIdx)}
                                                      className="text-red-500 font-extrabold cursor-pointer hover:scale-125 transition-transform"
                                                      title="Clic pour repasser au calcul automatique"
                                                    >
                                                      *
                                                    </button>
                                                  </div>
                                                ) : (
                                                  <div
                                                    onDoubleClick={() => handleToggleManualOverride(p, flatIdx)}
                                                    className="cursor-pointer font-bold text-[11px] text-center select-none py-1 hover:bg-sky-50 w-full text-slate-800"
                                                    title="Double-clic pour modifier manuellement"
                                                  >
                                                    {row.anfo === null || row.anfo === undefined ? '' : fmtKg(row.anfo)}
                                                  </div>
                                                )}
                                              </td>

                                              {/* Tovex */}
                                              <td className="p-1 border-r border-slate-300 w-16 text-center focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
                                                {row.explosivesManualOverride ? (
                                                  <div className="flex items-center justify-center gap-1">
                                                    <input
                                                      type="number"
                                                      step="0.1"
                                                      min={0}
                                                      value={row.tovex ?? ''}
                                                      onChange={e => updateMinageCell(p, flatIdx, 'tovex', Number(e.target.value))}
                                                      onKeyDown={handleKeyDown}
                                                      className="w-full bg-transparent text-center font-mono font-bold text-[11px] outline-none border-none py-0.5 text-red-600"
                                                    />
                                                    <button
                                                      type="button"
                                                      onClick={() => handleToggleManualOverride(p, flatIdx)}
                                                      className="text-red-500 font-extrabold cursor-pointer hover:scale-125 transition-transform"
                                                      title="Clic pour repasser au calcul automatique"
                                                    >
                                                      *
                                                    </button>
                                                  </div>
                                                ) : (
                                                  <div
                                                    onDoubleClick={() => handleToggleManualOverride(p, flatIdx)}
                                                    className="cursor-pointer font-bold text-[11px] text-center select-none py-1 hover:bg-sky-50 w-full text-slate-800"
                                                    title="Double-clic pour modifier manuellement"
                                                  >
                                                    {row.tovex === null || row.tovex === undefined ? '' : fmtTovexKg(row.tovex)}
                                                  </div>
                                                )}
                                              </td>

                                              {/* Amorces */}
                                              <td className="p-1 border-r border-slate-300 w-16 text-center focus-within:ring-2 focus-within:ring-sterile/50 focus-within:ring-inset focus-within:bg-sky-50/40">
                                                {row.explosivesManualOverride ? (
                                                  <div className="flex items-center justify-center gap-1">
                                                    <input
                                                      type="number"
                                                      min={0}
                                                      value={row.amorces ?? ''}
                                                      onChange={e => updateMinageCell(p, flatIdx, 'amorces', Number(e.target.value))}
                                                      onKeyDown={handleKeyDown}
                                                      className="w-full bg-transparent text-center font-mono font-bold text-[11px] outline-none border-none py-0.5 text-red-600"
                                                    />
                                                    <button
                                                      type="button"
                                                      onClick={() => handleToggleManualOverride(p, flatIdx)}
                                                      className="text-red-500 font-extrabold cursor-pointer hover:scale-125 transition-transform"
                                                      title="Clic pour repasser au calcul automatique"
                                                    >
                                                      *
                                                    </button>
                                                  </div>
                                                ) : (
                                                  <div
                                                    onDoubleClick={() => handleToggleManualOverride(p, flatIdx)}
                                                    className="cursor-pointer font-bold text-[11px] text-center select-none py-1 hover:bg-sky-50 w-full text-slate-800"
                                                    title="Double-clic pour modifier manuellement"
                                                  >
                                                    {row.amorces}
                                                  </div>
                                                )}
                                              </td>

                                          
                                        </tr>
                                      );
                                    })}

                                    {/* Row additions footer removed - moved inline in header */}
                                  </React.Fragment>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        {/* Dynamic Explosives Summary Bento Cards Per Post */}
                        <div className="mt-4 border-t border-dashed border-slate-200 pt-3 select-none">
                          <div className="flex items-center gap-1.5 mb-2">
                            <span className="text-[10px] font-black uppercase text-slate-500 tracking-[0.08em] inline-flex items-center gap-1.5"><Bomb className="w-3.5 h-3.5" /> Bilan estimé des explosifs — {p}</span>
                          </div>
                          <div className="flex flex-col sm:flex-row items-stretch rounded-xl border border-slate-200 overflow-hidden bg-white">
                            {/* ANFO — dominant */}
                            <div className="flex-[1.4] px-4 py-3 border-b sm:border-b-0 sm:border-r border-slate-300 flex flex-col justify-center bg-amber-50/40">
                              <span className="text-[8.5px] font-black uppercase text-slate-500 tracking-[0.1em]">ANFO</span>
                              <span className="stat-num text-xl font-black text-minage leading-tight mt-0.5">
                                {fmtKg(explosifsTotauxParPoste[p]?.anfo || 0)}<span className="text-xs text-slate-500 font-bold"> kg</span>
                              </span>
                            </div>
                            {/* Tovex & Amorces — secondaires */}
                            <div className="flex-1 px-4 py-3 flex flex-col justify-center gap-2">
                              <div className="flex items-baseline justify-between">
                                <span className="text-[9px] font-bold uppercase text-slate-500 tracking-wider">Tovex</span>
                                <span className="stat-num text-sm font-black text-slate-800">{fmtTovexKg(explosifsTotauxParPoste[p]?.tovex || 0)}<span className="text-[10px] text-slate-500 font-bold"> kg</span></span>
                              </div>
                              <div className="flex items-baseline justify-between border-t border-slate-100 pt-1.5">
                                <span className="text-[9px] font-bold uppercase text-slate-500 tracking-wider">Amorces / Détonateurs</span>
                                <span className="stat-num text-sm font-black text-slate-800">{(explosifsTotauxParPoste[p]?.amorces || 0)}<span className="text-[10px] text-slate-500 font-bold"> u.</span></span>
                              </div>
                            </div>
                          </div>
                        </div>

                      </div>
                    </div>
                    );
                  });
                })()}
              </div>
  );
};
