import { HardDrive, Hammer, Tractor, ShieldCheck, Train, Wrench, Info, Bomb, BarChart3, CheckCircle } from 'lucide-react';
import { frDate } from '../../shared/workbook/dates';
import { format } from 'date-fns';
import { SheetTabs, SHEET_ACCENTS } from '../../../components/SheetTabs';
import { renderMinageSheet as renderMinageSheetImpl } from '../sheets/MinageSheet';
import { renderDeblayageSheet as renderDeblayageSheetImpl } from '../sheets/DeblayageSheet';
import { renderExtractionSheet as renderExtractionSheetImpl } from '../sheets/ExtractionSheet';
import { renderMaintenanceSheet as renderMaintenanceSheetImpl } from '../sheets/MaintenanceSheet';
import { renderBoulonnageSheet as renderBoulonnageSheetImpl } from '../sheets/BoulonnageSheet';
import React from 'react';

export interface RenderWorkbookDeps {
  activeSheetTab: any;
  addBoltingForSector: any;
  addFosseRowToDeblayageSector: any;
  addGoulouteRowToDeblayageSector: any;
  addRowToBoulonnageSector: any;
  addRowToDeblayageSector: any;
  addRowToMaintenance: any;
  addRowToMinageSector: any;
  addStockRowToDeblayageSector: any;
  annexTypeList: any;
  boulonnageRowsByPost: any;
  chantiers: any;
  chantiersById: any;
  deblayageRowsByPost: any;
  deleteBoulonnageRowAt: any;
  deleteDeblayageRowAt: any;
  deleteMaintenanceRowAt: any;
  deleteMinageRowAt: any;
  discardLocalDraft: any;
  draftAvailable: any;
  duplicatedFromDayData: any;
  employees: any;
  explosifsTotauxParPoste: any;
  extractionRowsByPost: any;
  getEmployeeName: any;
  getMobilisedMatricules: any;
  getPlanningDifferences: any;
  handleToggleManualOverride: any;
  isBoulonnageRowRemovable: any;
  isDeblayageRowRemovable: any;
  isEcartAccepted: any;
  isLockedByNiveau2: any;
  isMinageRowRemovable: any;
  isMonthClosedForPlanning: any;
  maintenanceRowsByPost: any;
  minageRowsByPost: any;
  platformSettings: any;
  renderPlanningStatusBanner: any;
  restoreLocalDraft: any;
  safeConfirm: any;
  sectorBoutefeus: any;
  sectorChiefs: any;
  selectedDate: any;
  setActiveSheetTab: any;
  setIsEcartAccepted: any;
  setSectorBoutefeus: any;
  setSectorChiefs: any;
  setShowDuplicateDetails: any;
  showDuplicateDetails: any;
  sondageStatusOf: any;
  updateBoulonnageCell: any;
  updateDeblayageCell: any;
  updateExtractionCell: any;
  updateMaintenanceCell: any;
  updateMinageCell: any;
  yesterdayDateStr: any;
}

/** Bloc JSX déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 1001 à l'extraction) : texte identique mot pour mot ; les variables lues sont passées dans `deps`, sous le même nom. */
export const renderWorkbook = (deps: RenderWorkbookDeps) => {
  const { activeSheetTab, addBoltingForSector, addFosseRowToDeblayageSector, addGoulouteRowToDeblayageSector, addRowToBoulonnageSector, addRowToDeblayageSector, addRowToMaintenance, addRowToMinageSector, addStockRowToDeblayageSector, annexTypeList, boulonnageRowsByPost, chantiers, chantiersById, deblayageRowsByPost, deleteBoulonnageRowAt, deleteDeblayageRowAt, deleteMaintenanceRowAt, deleteMinageRowAt, discardLocalDraft, draftAvailable, duplicatedFromDayData, employees, explosifsTotauxParPoste, extractionRowsByPost, getEmployeeName, getMobilisedMatricules, getPlanningDifferences, handleToggleManualOverride, isBoulonnageRowRemovable, isDeblayageRowRemovable, isEcartAccepted, isLockedByNiveau2, isMinageRowRemovable, isMonthClosedForPlanning, maintenanceRowsByPost, minageRowsByPost, platformSettings, renderPlanningStatusBanner, restoreLocalDraft, safeConfirm, sectorBoutefeus, sectorChiefs, selectedDate, setActiveSheetTab, setIsEcartAccepted, setSectorBoutefeus, setSectorChiefs, setShowDuplicateDetails, showDuplicateDetails, sondageStatusOf, updateBoulonnageCell, updateDeblayageCell, updateExtractionCell, updateMaintenanceCell, updateMinageCell, yesterdayDateStr } = deps;
  return (
          <div className="w-full space-y-4 bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
            
            {draftAvailable && !isMonthClosedForPlanning && !isLockedByNiveau2 && (
              <div className="bg-amber-50 border-2 border-amber-300 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4 text-amber-900 text-[11px] font-medium select-none w-full shadow-sm animate-fade-in mb-3">
                <div className="flex items-center gap-3">
                  <HardDrive className="w-5 h-5 shrink-0 text-amber-700" />
                  <div>
                    <span className="font-black text-amber-800 uppercase text-[9px] tracking-widest block mb-0.5">
                      Brouillon local non enregistré disponible
                    </span>
                    Un brouillon non enregistré existe pour le {frDate(selectedDate)} (sauvegardé le {format(new Date(draftAvailable.savedAt), 'dd/MM/yyyy à HH:mm')}). Voulez-vous le restaurer ?
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={restoreLocalDraft}
                    className="bg-amber-600 hover:bg-amber-700 text-white font-extrabold px-3 py-1.5 rounded-lg text-[9.5px] uppercase tracking-wider transition-all shadow-xs cursor-pointer"
                  >
                    Restaurer le brouillon
                  </button>
                  <button
                    onClick={discardLocalDraft}
                    className="bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-extrabold px-3 py-1.5 rounded-lg text-[9.5px] uppercase tracking-wider transition-all shadow-xs cursor-pointer"
                  >
                    Ignorer
                  </button>
                </div>
              </div>
            )}

            {renderPlanningStatusBanner()}

            {/* Onglets des feuilles — style « Plaque or » (composant partagé avec le Registre journalier) */}
            <SheetTabs
              className="pb-6"
              active={activeSheetTab}
              onChange={id => setActiveSheetTab(id as any)}
              items={[
                { id: 'minage', label: '1 · Forage et minage', icon: Hammer, accent: SHEET_ACCENTS.minage },
                { id: 'deblayage', label: '2 · Déblayage', icon: Tractor, accent: SHEET_ACCENTS.deblayage },
                { id: 'boulonnage', label: '3 · Travaux annexes', icon: ShieldCheck, accent: SHEET_ACCENTS.boulonnage },
                { id: 'extraction', label: '4 · Extraction', icon: Train, accent: SHEET_ACCENTS.extraction },
                { id: 'maintenance', label: '5 · Maintenance', icon: Wrench, accent: SHEET_ACCENTS.maintenance },
              ]}
            />

            <fieldset key={`${selectedDate}-${isLockedByNiveau2}-${isMonthClosedForPlanning}`} disabled={isLockedByNiveau2 || isMonthClosedForPlanning} className={(isLockedByNiveau2 || isMonthClosedForPlanning) ? "pointer-events-none opacity-90 select-none cursor-not-allowed" : ""}>
            {/* SHEET 1: BLASTING & MINAGE INTERACTIVE EXCEL GRID (3 SHIFTS VERTICALLY STACKED) */}
            {activeSheetTab === 'minage' && (
              renderMinageSheetImpl({ addBoltingForSector, addRowToMinageSector, chantiers, chantiersById, deleteMinageRowAt, employees, explosifsTotauxParPoste, handleToggleManualOverride, isMinageRowRemovable, minageRowsByPost, sectorBoutefeus, sectorChiefs, setSectorBoutefeus, setSectorChiefs, updateMinageCell })
            )}

            {/* SHEET 2: LOADER DEBLAYAGE INTERACTIVE EXCEL GRID (3 SHIFTS VERTICALLY STACKED) */}
            {activeSheetTab === 'deblayage' && (
              renderDeblayageSheetImpl({ addFosseRowToDeblayageSector, addGoulouteRowToDeblayageSector, addRowToDeblayageSector, addStockRowToDeblayageSector, chantiers, chantiersById, deblayageRowsByPost, deleteDeblayageRowAt, employees, isDeblayageRowRemovable, platformSettings, updateDeblayageCell })
            )}

            {/* SHEET 3: 3 SHIFTS VERTICALLY STACKED FOR EXTRACTION */}
            {activeSheetTab === 'extraction' && (() => {
              const posts: ('Poste 1' | 'Poste 2' | 'Poste 3')[] = ['Poste 1', 'Poste 2', 'Poste 3'];
              const postHoursLabels: Record<string, string> = {
                'Poste 1': '07h - 14h',
                'Poste 2': '15h - 22h',
                'Poste 3': '23h - 06h'
              };

              return (
                renderExtractionSheetImpl({ employees, extractionRowsByPost, getEmployeeName, platformSettings, postHoursLabels, posts, selectedDate, updateExtractionCell })
              );
            })()}

            {/* SHEET 4: BRIGADE MAINTENANCE SUPPORT (3 SHIFTS VERTICALLY STACKED) */}
            {activeSheetTab === 'maintenance' && (
              renderMaintenanceSheetImpl({ addRowToMaintenance, deleteMaintenanceRowAt, employees, getEmployeeName, maintenanceRowsByPost, platformSettings, updateMaintenanceCell })
            )}

            {/* SHEET 5: BOULONNAGE & SOUTENEMENT INTERACTIVE EXCEL GRID */}
            {activeSheetTab === 'boulonnage' && (
              renderBoulonnageSheetImpl({ addRowToBoulonnageSector, annexTypeList, boulonnageRowsByPost, chantiers, chantiersById, deleteBoulonnageRowAt, employees, isBoulonnageRowRemovable, sondageStatusOf, updateBoulonnageCell })
            )}
            </fieldset>

            {/* REAL-TIME WORKER DUPLICATE WARNING SYSTEM */}
            {(() => {
              const mobilised = getMobilisedMatricules();
              const counts: Record<string, typeof mobilised> = {};
              mobilised.forEach(m => {
                const key = m.matricule.trim().toUpperCase();
                if (!key || key === 'M-' || key === 'INCONNU') return;
                if (!counts[key]) counts[key] = [];
                counts[key].push(m);
              });
              const duplicates = Object.entries(counts).filter(([_, list]) => list.length > 1);

              if (duplicates.length === 0) return null;

              return (
                <div id="duplicate-warnings-banner" className="my-3 border border-amber-200 bg-amber-50/60 text-amber-950 px-4 py-2.5 rounded-xl shadow-none">
                  <div className={`flex flex-wrap items-center gap-2 ${showDuplicateDetails ? 'pb-1.5 border-b border-amber-200 mb-2' : ''}`}>
                    <span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-500 animate-none"></span>
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-800">
                      <span className="inline-flex items-center gap-1.5"><Info className="w-3.5 h-3.5" /> {duplicates.length} agent{duplicates.length > 1 ? 's' : ''} affecté{duplicates.length > 1 ? 's' : ''} plusieurs fois</span>
                    </span>
                    <span className="text-[10px] font-semibold text-amber-800/80">(souvent normal : chantiers voisins)</span>
                    <button
                      type="button"
                      onClick={() => setShowDuplicateDetails(v => !v)}
                      aria-expanded={showDuplicateDetails}
                      className="ml-auto text-[10px] font-black uppercase tracking-wider text-amber-900 bg-white border border-amber-300 hover:border-amber-500 px-2.5 py-1 rounded-lg cursor-pointer"
                    >
                      {showDuplicateDetails ? 'Masquer' : 'Afficher'}
                    </button>
                  </div>
                  {showDuplicateDetails && (
                  <div className="max-h-32 overflow-y-auto pr-1 divide-y divide-amber-200/40">
                    {duplicates.map(([mat, occurrences]) => {
                      const firstOcc = occurrences[0];
                      return (
                        <div key={mat} className="py-1.5 text-[9.5px] font-medium text-amber-900 leading-relaxed">
                          Le matricule <strong className="font-mono bg-amber-100 px-1 text-amber-950 border border-amber-200 rounded font-black">{mat}</strong> {(() => { const nm = String(firstOcc.name || getEmployeeName(mat) || '').replace(/\s*\(([^()]+)\)\s*$/, (_m: string, f: string) => `, ${f.toLowerCase().replace(/_/g, ' ')}`).trim(); return nm ? `(${nm})` : ''; })()} est affecté plusieurs fois : {occurrences.map((occ, oIdx) => (
                            <React.Fragment key={oIdx}>
                              {oIdx > 0 ? (oIdx === occurrences.length - 1 ? ' et ' : ', ') : ''}
                              <strong className="text-amber-950">{occ.sheet} — {occ.location}</strong>
                            </React.Fragment>
                          ))}. Vérifiez si c'est voulu.
                        </div>
                      );
                    })}
                  </div>
                  )}
                </div>
              );
            })()}

            {/* BOUTEFEU COMPLIANCE WARNINGS */}
            {(() => {
              const alerts: { level: 'info' | 'warning' | 'danger'; msg: string }[] = [];

              // Helper to check if a sector has active minage rows in a post
              const isSectorActiveForMinage = (post: 'Poste 1' | 'Poste 2' | 'Poste 3', sector: string) => {
                const rows = minageRowsByPost[post] || [];
                const isEst = (s: string) => {
                  const low = (s || '').toLowerCase().trim();
                  return low.includes('imiter est') || low.includes('bure');
                };
                return rows.some(r => {
                  if (!r.chantierId) return false;
                  if (isEst(sector) && isEst(r.sectorGroup || '')) return true;
                  const chantier = chantiers.find((c: any) => c.id === r.chantierId);
                  if (isEst(sector) && isEst(chantier?.sector || '')) return true;
                  return (r.sectorGroup || '') === sector;
                });
              };

              const sectorsList = ['Imiter 2', 'Imiter 1', 'Imiter Est'] as const;

              // --- Poste 1 ---
              const p1Bfts = sectorsList
                .map(sec => sectorBoutefeus['Poste 1']?.[sec as 'Imiter 2' | 'Imiter 1' | 'Imiter Est'] || '')
                .filter(Boolean);
              const uniqueP1Bfts = Array.from(new Set(p1Bfts));

              // Check active sectors missing blasters
              sectorsList.forEach(sec => {
                if (isSectorActiveForMinage('Poste 1', sec) && !sectorBoutefeus['Poste 1']?.[sec as 'Imiter 2' | 'Imiter 1' | 'Imiter Est']) {
                  alerts.push({
                    level: 'danger',
                    msg: `Sécurité explosive (P1) : Le secteur actif "${sec}" n'a pas de Boutefeu affecté pour le transport des explosifs.`
                  });
                }
              });

              // Norm warning
              const hasActiveP1Minage = sectorsList.some(sec => isSectorActiveForMinage('Poste 1', sec));
              if (hasActiveP1Minage) {
                if (uniqueP1Bfts.length < 2) {
                  alerts.push({
                    level: 'warning',
                    msg: `Effectif boutefeu (P1) : moins de 2 boutefeus distincts sont planifiés au Poste 1 (${uniqueP1Bfts.length} trouvé${uniqueP1Bfts.length > 1 ? 's' : ''}). La norme est de 2.`
                  });
                } else if (uniqueP1Bfts.length > 2) {
                  alerts.push({
                    level: 'info',
                    msg: `Répartition boutefeu (P1) : ${uniqueP1Bfts.length} boutefeus différents sont programmés au Poste 1 (la norme habituelle est de 2).`
                  });
                }
              }

              // --- Poste 2 ---
              const p2Bfts = sectorsList
                .map(sec => sectorBoutefeus['Poste 2']?.[sec as 'Imiter 2' | 'Imiter 1' | 'Imiter Est'] || '')
                .filter(Boolean);
              const uniqueP2Bfts = Array.from(new Set(p2Bfts));

              sectorsList.forEach(sec => {
                if (isSectorActiveForMinage('Poste 2', sec) && !sectorBoutefeus['Poste 2']?.[sec as 'Imiter 2' | 'Imiter 1' | 'Imiter Est']) {
                  alerts.push({
                    level: 'danger',
                    msg: `Sécurité explosive (P2) : Le secteur actif "${sec}" n'a pas de Boutefeu affecté pour le transport des explosifs.`
                  });
                }
              });

              const hasActiveP2Minage = sectorsList.some(sec => isSectorActiveForMinage('Poste 2', sec));
              if (hasActiveP2Minage) {
                if (uniqueP2Bfts.length < 1) {
                  alerts.push({
                    level: 'danger',
                    msg: `Effectif boutefeu (P2) : aucun boutefeu n'est planifié au Poste 2 alors que des tirs sont actifs.`
                  });
                } else if (uniqueP2Bfts.length > 1) {
                  alerts.push({
                    level: 'warning',
                    msg: `Effectif boutefeu (P2) : plus d'un boutefeu est planifié au Poste 2 (la norme habituelle est de 1 seul).`
                  });
                }
              }

              // --- Poste 3 ---
              const p3Bfts = sectorsList
                .map(sec => sectorBoutefeus['Poste 3']?.[sec as 'Imiter 2' | 'Imiter 1' | 'Imiter Est'] || '')
                .filter(Boolean);
              if (p3Bfts.length > 0) {
                alerts.push({
                  level: 'warning',
                  msg: `Logistique (P3) : des boutefeus sont planifiés au Poste 3, qui n'en a normalement pas. Vérifiez que c'est voulu.`
                });
              }

              if (alerts.length === 0) return null;

              return (
                <div id="boutefeu-warnings-banner" className="my-3 border border-amber-200 bg-amber-50/50 p-4 rounded-xl">
                  <div className="flex items-center gap-2 pb-1.5 border-b border-amber-200 mb-2">
                    <span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse"></span>
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 flex items-center gap-1">
                      <Bomb className="w-3.5 h-3.5" /> Conformité logistique des boutefeus
                    </span>
                  </div>
                  <div className="max-h-36 overflow-y-auto pr-1 space-y-1">
                    {alerts.map((al, idx) => {
                      const colorClass = al.level === 'danger' ? 'text-red-700 bg-red-50 border border-red-200 font-bold' : al.level === 'warning' ? 'text-amber-800 bg-amber-100/40 border border-amber-200 font-bold' : 'text-slate-800 bg-sky-50 border border-sky-100';
                      return (
                        <div key={idx} className={`p-2 rounded text-[10px] leading-relaxed ${colorClass}`}>
                          {al.msg}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* ANALYSIS OF J-1 DUPLICATION DEVIATIONS (ÉCARTS) */}
            {duplicatedFromDayData && (
              <div className="my-5 border border-sky-200 bg-sky-50/20 text-slate-900 p-5 rounded-2xl shadow-xs font-sans animate-fade-in">
                <div className="flex items-center justify-between flex-wrap gap-3 pb-3 border-b border-sky-100 mb-4">
                  <div className="flex items-center gap-2">
                    <span className="flex h-2 w-2 relative">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-sky-500"></span>
                    </span>
                    <span className="text-[11px] font-black uppercase tracking-wider text-sky-950 flex items-center gap-1.5">
                      <BarChart3 className="w-4 h-4" /> Analyse comparative des écarts avec la veille (J-1 : {frDate(yesterdayDateStr)})
                    </span>
                  </div>
                  <span className="text-[9.5px] px-2.5 py-1 bg-sky-100 text-sky-900 font-extrabold uppercase rounded-full">
                    Origine : importation du {frDate(yesterdayDateStr)}
                  </span>
                </div>

                {(() => {
                  const differencesList = getPlanningDifferences();
                  if (differencesList.length === 0) {
                    return (
                      <div className="bg-emerald-50/50 border border-emerald-100 p-4 rounded-xl text-center text-emerald-950 text-[10.5px]">
                        <p className="font-extrabold text-[11px] mb-1 flex items-center justify-center gap-1.5"><CheckCircle className="w-4 h-4" /> Planification identique à la veille</p>
                        <p className="font-medium text-emerald-800">
                          Tous les effectifs, postes, et affectations de chantiers sont strictement identiques à J-1.
                          Ajustez au besoin ou validez les écarts (identiques) pour autoriser l'enregistrement.
                        </p>
                      </div>
                    );
                  }

                  return (
                    <div className="space-y-3">
                      <div className="text-[10px] text-slate-500 font-bold mb-1">
                        Le secrétaire a adapté la planification de J-1. Voici le résumé des {differencesList.length} écart(s) détecté(s) avant validation finale :
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-48 overflow-y-auto pr-1">
                        {differencesList.map((diff, index) => (
                          <div key={index} className="bg-white border border-slate-200 p-2.5 rounded-lg flex gap-2 items-start text-[9.5px]">
                            <span className="px-1.5 py-0.5 bg-slate-100 text-slate-700 font-black uppercase text-[7.5px] rounded select-none border border-slate-200 mt-0.5 shrink-0">
                              {diff.post}
                            </span>
                            <div className="flex-1 min-w-0">
                              <span className="font-black text-sky-800 block text-[8px] uppercase tracking-wider mb-0.5">
                                {diff.type}
                              </span>
                              <p className="text-slate-700 font-medium leading-relaxed" title={diff.desc}>
                                {diff.desc}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {/* Validation status bar for J-1 Duplication deviations */}
                <div className="mt-4 pt-3 border-t border-sky-100 flex flex-col sm:flex-row items-center justify-between gap-3.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-sky-700 font-black uppercase">Statut réglementaire SMI :</span>
                    <span className={`px-2 py-0.5 text-[8.5px] font-black uppercase rounded-full border ${
                      isEcartAccepted 
                        ? 'bg-emerald-100 border-emerald-200 text-emerald-950' 
                        : 'bg-amber-100 border-amber-200 text-amber-950 animate-pulse'
                    }`}>
                      {isEcartAccepted ? 'Écarts validés par le secrétaire de permanence' : 'Validation des écarts requise'}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      // Annuler une validation déjà faite : aucune friction nécessaire.
                      if (isEcartAccepted) {
                        setIsEcartAccepted(false);
                        return;
                      }
                      const differencesNow = getPlanningDifferences();
                      if (differencesNow.length === 0) {
                        // Cas suspect : planification strictement identique à J-1. Il est presque
                        // impossible d'avoir exactement les mêmes chantiers pour les mêmes équipes
                        // deux jours de suite — on exige une confirmation explicite et stricte.
                        safeConfirm(
                          "Attention : cette planification est STRICTEMENT IDENTIQUE à celle d'hier (aucun chantier, aucune équipe, aucun effectif modifié).\n\nCeci est très inhabituel en conditions réelles d'exploitation — vérifiez que vous n'avez pas simplement dupliqué J-1 sans l'adapter à la réalité du terrain d'aujourd'hui.\n\nConfirmez-vous que cette planification identique est réellement intentionnelle ?",
                          () => setIsEcartAccepted(true)
                        );
                      } else {
                        setIsEcartAccepted(true);
                      }
                    }}
                    className={`w-full sm:w-auto px-4 py-2 rounded-xl text-[9px] font-black uppercase tracking-wider shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer border ${
                      isEcartAccepted 
                        ? 'bg-emerald-700 hover:bg-emerald-800 border-emerald-700 text-white' 
                        : 'bg-amber-600 hover:bg-amber-700 border-amber-500 text-white'
                    }`}
                  >
                    {isEcartAccepted ? 'Écarts validés (annuler)' : 'Valider les écarts de planification J-1'}
                  </button>
                </div>
              </div>
            )}
          </div>
  );
};
