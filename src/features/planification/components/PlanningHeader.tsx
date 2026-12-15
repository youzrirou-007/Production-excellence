import { PhotoBannerBg } from '../../../components/PhotoBanner';
import { HelpCircle, CalendarDays, Grid3X3, BookOpen, HardDrive, ScrollText, Printer, Copy, RotateCcw, Save, Check } from 'lucide-react';
import { frDate } from '../../shared/workbook/dates';
import { format } from 'date-fns';
import { ExcelExportButton } from '../../../components/ExcelExportButton';

export interface RenderPlanningHeaderDeps {
  boulonnageRowsByPost: any;
  chantiers: any;
  deblayageRowsByPost: any;
  employees: any;
  extractionRowsByPost: any;
  generatePrintSheet: any;
  generatingPrint: any;
  historyWanted: any;
  isLockedByNiveau2: any;
  isMonthClosedForPlanning: any;
  isPlanningSavedInDb: any;
  lastAutosaveTime: any;
  loadError: any;
  loading: any;
  maintenanceRowsByPost: any;
  minageRowsByPost: any;
  planningProductionDate: any;
  planningsHistory: any;
  requestDateChange: any;
  requestReload: any;
  savePlanningWorkbook: any;
  saveStatus: any;
  sectorBoutefeus: any;
  sectorChiefs: any;
  selectedDate: any;
  setIsAuditDrawerOpen: any;
  setViewMode: any;
  triggerDuplicatePreviousDay: any;
  validatePlanningWorkbook: any;
  validationInfo: any;
  viewMode: any;
}

/** Bloc JSX déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 938 à l'extraction) : texte identique mot pour mot ; les variables lues sont passées dans `deps`, sous le même nom. */
export const renderPlanningHeader = (deps: RenderPlanningHeaderDeps) => {
  const { boulonnageRowsByPost, chantiers, deblayageRowsByPost, employees, extractionRowsByPost, generatePrintSheet, generatingPrint, historyWanted, isLockedByNiveau2, isMonthClosedForPlanning, isPlanningSavedInDb, lastAutosaveTime, loadError, loading, maintenanceRowsByPost, minageRowsByPost, planningProductionDate, planningsHistory, requestDateChange, requestReload, savePlanningWorkbook, saveStatus, sectorBoutefeus, sectorChiefs, selectedDate, setIsAuditDrawerOpen, setViewMode, triggerDuplicatePreviousDay, validatePlanningWorkbook, validationInfo, viewMode } = deps;
  return (
      <div 
        id="unified-planning-banner" 
        className="photo-banner p-3 sm:p-6 md:pt-11 md:pb-6 md:pl-14 md:pr-10 rounded-2xl sm:rounded-3xl shadow-xl border border-amber-500/30 relative overflow-hidden flex flex-col items-center justify-center text-center gap-6 md:items-stretch md:text-left"
      >
        {/* Photo de la bannière (planification) + voile sombre */}
        <PhotoBannerBg name="planification" pos="78% 34%" />

        <div className="relative z-10 w-full flex flex-col items-center justify-center text-center gap-6 md:items-stretch md:text-left md:justify-between md:min-h-[364px]">
          {/* Centered Column: Header Title on One Line, Subtitle, Date & Shift controls */}
          <div className="flex flex-col justify-center items-center text-center space-y-3.5 max-w-3xl px-2 pl-6 sm:pl-12 lg:pl-16 mx-auto w-full md:items-start md:text-left md:mx-0 md:max-w-[620px] md:px-0 md:pl-0 lg:pl-0">
            {/* Upper Decorative Gold Line */}
            <div className="subtle-glow-line w-full opacity-80 md:w-[230px]" />
            
            {/* Premium Gold Shimmer Title - Pushed slightly right to avoid hiding the raw gold in the banner image */}
            <h1 className="gold-title my-1 select-none text-[15px] sm:text-lg md:text-xl lg:text-[23px] tracking-[0.06em] whitespace-normal sm:whitespace-nowrap leading-none text-center md:text-left md:text-[30px] md:leading-[1.05] md:whitespace-normal">
              PLANIFICATION<br className="hidden md:block" /> JOURNALIÈRE
            </h1>
            
            {/* Lower Decorative Gold Line */}
            <div className="subtle-glow-line w-full opacity-80 md:w-[230px]" />

            <button
              type="button"
              onClick={() => {
                try { sessionStorage.setItem('guide-open', 'pl-ouvrir'); } catch { /* sans stockage : le guide s'ouvre à la première leçon */ }
                window.dispatchEvent(new CustomEvent('navigate-to-tab', { detail: { tab: '/tutoriel' } }));
              }}
              className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 hover:text-[#b8860b] hover:underline underline-offset-2 cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" /> Aide : préparer et valider la planification
            </button>

            {/* Centered shift and date options paired inside harmonized Amber/Gold capsules */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1.5 w-full md:justify-start">
              <div className="inline-flex items-center gap-2 bg-amber-50/60 border border-amber-100/80 px-3 py-1.5 rounded-xl shadow-xs">
                <span className="text-[10px] font-black uppercase text-minage tracking-wider flex items-center gap-1">
                  <CalendarDays className="w-3.5 h-3.5" /> Plan théorique du :
                </span>
                {/* Date toujours affichée en jj/mm/aaaa (le champ natif suivrait la langue du navigateur) ;
                    le sélecteur natif reste dessous, invisible, pour choisir la date. */}
                <label className="pb-keep relative inline-flex items-center gap-1.5 bg-white hover:bg-amber-50/30 text-slate-950 font-extrabold text-[12px] border border-amber-200 rounded-lg px-2.5 py-1 cursor-pointer transition-colors focus-within:ring-1 focus-within:ring-[#b8860b]/30">
                  <span className="font-mono">{frDate(selectedDate)}</span>
                  <CalendarDays className="w-3.5 h-3.5 text-minage" />
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={e => { if (e.target.value) requestDateChange(e.target.value); }}
                    onClick={e => { try { (e.currentTarget as any).showPicker?.(); } catch { /* navigateur sans showPicker */ } }}
                    aria-label="Date du planning"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </label>
                <span className="text-[10px] font-bold text-amber-900/80 tracking-normal">
                  prépare le registre du <strong className="font-black text-amber-950">{frDate(planningProductionDate)}</strong>
                </span>
              </div>
            </div>
          </div>

          {/* Centered Controls Row: View toggles & Quick action items */}
          <div className="flex flex-wrap items-center justify-center gap-4 w-full mx-auto md:justify-between md:flex-nowrap md:items-end">
            {/* Top view switcher buttons - Premium Amber styling */}
            <div className="flex gap-1 p-1 bg-slate-100 rounded-xl w-full max-w-xs border border-slate-200 shadow-xs justify-center md:shrink-0 md:w-[320px]">
                <button 
                  onClick={() => setViewMode('sheet')}
                  className={`flex-1 px-4 py-1.5 rounded-lg font-black text-[10px] uppercase tracking-wider transition-all text-center cursor-pointer ${
                    viewMode === 'sheet' 
                      ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-sm' 
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                  }`}
                >
                  <span className="inline-flex items-center justify-center gap-1.5"><Grid3X3 className="w-3.5 h-3.5" /> Planification</span>
                </button>
                <button 
                  onClick={() => setViewMode('history')}
                  className={`flex-1 px-4 py-1.5 rounded-lg font-black text-[10px] uppercase tracking-wider transition-all text-center cursor-pointer ${
                    viewMode === 'history' 
                      ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-sm' 
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                  }`}
                >
                  <span className="inline-flex items-center justify-center gap-1.5"><BookOpen className="w-3.5 h-3.5" /> Cahiers{historyWanted ? ` (${planningsHistory.length})` : ''}</span>
                </button>
              </div>

              {/* Bottom action buttons aligned perfectly at the bottom */}
              {viewMode === 'sheet' && (
                <div className="flex flex-wrap justify-center lg:justify-end gap-1.5 w-full items-center mt-auto md:w-auto md:flex-1 md:justify-end">
                  {lastAutosaveTime && (
                    <span className="text-[8.5px] text-slate-400 font-medium select-none mr-2 inline-flex items-center gap-1">
                      <HardDrive className="w-3 h-3" /> Brouillon local sauvé à {format(lastAutosaveTime, 'HH:mm')}
                    </span>
                  )}
                  <button
                    onClick={() => setIsAuditDrawerOpen(true)}
                    className="bg-slate-50 hover:bg-amber-50/50 text-slate-800 hover:text-minage border border-slate-200 hover:border-amber-200 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
                    title="Consulter le registre d'audit et historique des événements"
                  >
                    <ScrollText className="w-3.5 h-3.5" /> Traces d'audit
                  </button>
                  <ExcelExportButton
                    selectedDate={selectedDate}
                    minageRowsByPost={minageRowsByPost}
                    deblayageRowsByPost={deblayageRowsByPost}
                    extractionRowsByPost={extractionRowsByPost}
                    maintenanceRowsByPost={maintenanceRowsByPost}
                    boulonnageRowsByPost={boulonnageRowsByPost}
                    sectorChiefs={sectorChiefs}
                    sectorBoutefeus={sectorBoutefeus}
                    chantiers={chantiers}
                    employees={employees}
                  />
                  <button
                    type="button"
                    onClick={generatePrintSheet}
                    disabled={generatingPrint || loading}
                    className="bg-white hover:bg-amber-50/50 text-slate-800 hover:text-minage border border-slate-200 hover:border-amber-200 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase transition-all flex items-center gap-1 shadow-xs font-sans cursor-pointer disabled:opacity-50"
                    title="Fiche A4 des 3 postes, prête à imprimer (PDF)"
                  >
                    <Printer className="w-3.5 h-3.5 text-minage" /> {generatingPrint ? 'Préparation…' : 'Fiche A4 (PDF)'}
                  </button>
                  <button
                    onClick={triggerDuplicatePreviousDay}
                    disabled={isLockedByNiveau2 || isMonthClosedForPlanning || loading || !!loadError}
                    className={`border px-3 py-1.5 rounded-lg text-[9px] font-black uppercase transition-all flex items-center gap-1 shadow-xs font-sans ${isLockedByNiveau2 || isMonthClosedForPlanning ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-60' : 'bg-amber-50 hover:bg-amber-100/70 text-amber-800 border-amber-200/80 cursor-pointer'}`}
                    title="Dupliquer la planification complète du jour précédent J-1"
                  >
                    <Copy className="w-3 h-3 text-amber-600" /> Dupliquer J-1
                  </button>

                  <button
                    onClick={requestReload}
                    className="bg-slate-50 hover:bg-amber-50/50 text-slate-800 hover:text-minage border border-slate-200 hover:border-amber-200 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase transition-all flex items-center gap-1 cursor-pointer"
                    title="Réinitialiser ou recharger depuis le cloud"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-minage" /> Recharger
                  </button>
                  <button
                    onClick={savePlanningWorkbook}
                    disabled={saveStatus === 'saving' || isLockedByNiveau2 || isMonthClosedForPlanning || loading || !!loadError}
                    className={`font-black px-4 py-1.5 rounded-lg text-[9.5px] uppercase tracking-wider flex items-center gap-2 transition-all shadow-md active:translate-y-px hover:scale-[1.02] active:scale-[0.98] ${
                      isLockedByNiveau2 || isMonthClosedForPlanning
                        ? 'bg-slate-200 text-slate-400 border border-slate-200 cursor-not-allowed opacity-60' 
                        : 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] hover:from-[#a07409] hover:to-[#e5bf4e] text-slate-950 cursor-pointer border border-minage/30'
                    }`}
                    title="Graver le planning : enregistrement officiel de la fiche"
                  >
                    <Save className="w-3.5 h-3.5" /> 
                    {saveStatus === 'saving' ? '...' : saveStatus === 'saved' ? 'Enregistré !' : 'Graver le planning'}
                  </button>
                  {isPlanningSavedInDb && (!validationInfo || validationInfo.status !== 'valide') && !isMonthClosedForPlanning && (
                    <button
                      onClick={validatePlanningWorkbook}
                      disabled={saveStatus === 'saving' || loading || !!loadError}
                      className="bg-emerald-700 hover:bg-emerald-800 text-white font-black px-3.5 py-1.5 rounded-lg text-[9px] uppercase tracking-wider flex items-center gap-1.5 transition-all shadow-sm active:translate-y-px cursor-pointer"
                      title="Valider officiellement cette planification"
                    >
                      <Check className="w-3.5 h-3.5" /> Valider
                    </button>
                  )}
                  {validationInfo?.status === 'valide' && (
                    <div className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase flex items-center gap-1.5 shadow-sm select-none">
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>
                        Validée {validationInfo.validatedAt ? (() => {
                          try {
                            return `le ${format(new Date(validationInfo.validatedAt), 'dd/MM/yyyy à HH:mm')}`;
                          } catch {
                            return '';
                          }
                        })() : ''} par {validationInfo.validatedBy}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
  );
};
