import { PhotoBannerBg } from '../../../components/PhotoBanner';
import { HelpCircle, Calendar, Lock, Pencil, ClipboardList, Archive, RotateCcw, Save } from 'lucide-react';
import { effectiveRegisterStatus } from '../../../lib/registerStatus';
import { toFixedFr } from '../../../lib/formatNumber';
import { liveRegisterMeters } from '../../../lib/meterageGate';

export interface RenderRegistreHeaderDeps {
  loadError: any;
  allProductionDocs: any;
  currentDocStatus: any;
  isMonthClosed: any;
  loadGlobalWorkbook: any;
  noPlanFound: any;
  p1ExtractionRows: any;
  p1MinageRows: any;
  p2ExtractionRows: any;
  p2MinageRows: any;
  p3ExtractionRows: any;
  p3MinageRows: any;
  planFoundType: any;
  saveStatus: any;
  saveWorkbook: any;
  sealedRegisterCount: any;
  selectedDate: any;
  setSelectedDate: any;
  setViewMode: any;
  templateDateHint: any;
  viewMode: any;
}

/** Bloc JSX déplacé tel quel depuis src/pages/Production.tsx (composant Production, ligne 979 à l'extraction) : texte identique mot pour mot ; les variables lues sont passées dans `deps`, sous le même nom. */
export const renderRegistreHeader = (deps: RenderRegistreHeaderDeps) => {
  const { allProductionDocs, currentDocStatus, isMonthClosed, loadError, loadGlobalWorkbook, noPlanFound, p1ExtractionRows, p1MinageRows, p2ExtractionRows, p2MinageRows, p3ExtractionRows, p3MinageRows, planFoundType, saveStatus, saveWorkbook, sealedRegisterCount, selectedDate, setSelectedDate, setViewMode, templateDateHint, viewMode } = deps;
  return (
      <div 
        id="unified-production-banner" 
        className="photo-banner p-6 md:pt-11 md:pb-6 md:pl-14 md:pr-10 rounded-3xl shadow-xl border border-amber-500/30 relative overflow-hidden flex flex-col items-center justify-center text-center gap-6 md:items-stretch md:text-left"
      >
        {/* Photo de la bannière (registre journalier : T23 Montabert) + voile sombre */}
        <PhotoBannerBg name="registre" pos="80% 30%" />

        <div className="relative z-10 w-full flex flex-col items-center justify-center text-center gap-6 md:items-stretch md:text-left md:justify-between md:min-h-[364px]">
          {/* Centered Column: Header Title on One Line, Subtitle, Date selectors */}
          <div className="flex flex-col justify-center items-center text-center space-y-3.5 max-w-3xl px-2 mx-auto w-full md:items-start md:text-left md:mx-0 md:max-w-[620px] md:px-0">
            {/* Upper Decorative Gold Line */}
            <div className="subtle-glow-line w-full opacity-80 md:w-[230px]" />
            
            {/* Premium Gold Shimmer Title */}
            <h1 className="gold-title my-1 select-none text-[15px] sm:text-lg md:text-[20px] lg:text-[22px] tracking-[0.06em] whitespace-normal sm:whitespace-nowrap leading-none text-center md:text-left md:text-[30px] md:leading-[1.05] md:whitespace-normal">
              REGISTRE<br className="hidden md:block" /> JOURNALIER
            </h1>
            
            {/* Lower Decorative Gold Line */}
            <div className="subtle-glow-line w-full opacity-80 md:w-[230px]" />

            {/* Subtitle directly on banner */}
            <p className="uppercase tracking-[0.2em] my-1.5 block text-[9px] md:text-[10px] font-extrabold text-slate-700 text-center md:text-left">
              HYDROMINES • Saisie et scellement du réalisé du jour
            </p>

            <button
              type="button"
              onClick={() => {
                try { sessionStorage.setItem('guide-open', 'rg-ouvrir'); } catch { /* sans stockage : le guide s'ouvre à la première leçon */ }
                window.dispatchEvent(new CustomEvent('navigate-to-tab', { detail: { tab: '/tutoriel' } }));
              }}
              className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 hover:text-[#b8860b] hover:underline underline-offset-2 cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" /> Aide : saisir et sceller ce registre
            </button>

            {/* Date selection and state badges */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1.5 w-full md:justify-start">
              <div className="inline-flex items-center gap-2 bg-amber-50/60 border border-amber-100/80 px-3 py-1.5 rounded-xl shadow-xs">
                <span className="text-[10px] font-black uppercase text-[#b8860b] tracking-wider">
                  <Calendar className="w-3.5 h-3.5 inline-block mr-1 align-[-2px]" />Registre du :
                </span>
                {/* Date toujours affichée en jj/mm/aaaa, quelle que soit la langue du navigateur ; le calendrier natif s'ouvre au clic. */}
                <label className="pb-keep relative inline-flex items-center gap-1.5 bg-white hover:bg-amber-50/30 text-slate-950 font-extrabold text-[12px] border border-amber-200 rounded-lg px-2.5 py-1 focus-within:ring-1 focus-within:ring-[#b8860b]/30 cursor-pointer transition-colors">
                  <span className="font-mono">{selectedDate ? selectedDate.split('-').reverse().join('/') : 'jj/mm/aaaa'}</span>
                  <Calendar className="w-3.5 h-3.5 text-[#b8860b]" />
                  <input
                    type="date"
                    aria-label="Date du registre"
                    value={selectedDate}
                    onChange={e => { if (e.target.value) setSelectedDate(e.target.value); }}
                    onClick={e => { try { (e.currentTarget as any).showPicker?.(); } catch { /* navigateur sans showPicker */ } }}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </label>
              </div>

              {noPlanFound ? (
                <div id="no-plan-found-badge" className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-amber-800 bg-amber-50 border border-amber-200 rounded-xl shadow-xs">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse shrink-0"></span>
                  Saisie Libre (Aucun Plan Théorique)
                </div>
              ) : (
                <div className="inline-flex items-center gap-2 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl shadow-xs">
                  <span className="text-[10px] font-black uppercase text-amber-800 tracking-wider">
                    {planFoundType === 'same_date' ? `Lié au Plan du Jour (${templateDateHint})` : `Lié au Plan d'Hier (${templateDateHint})`}
                  </span>
                </div>
              )}

              {(() => {
                const docStatus = effectiveRegisterStatus(allProductionDocs.find(doc => doc.id === selectedDate));
                const isSealed = docStatus === 'scelle';
                return isSealed ? (
                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl shadow-xs">
                      <Lock className="w-3.5 h-3.5 inline-block mr-1 align-[-2px]" />Scellé & Gravé
                    </span>
                  </div>
                ) : (
                  <span className="inline-flex items-center gap-1 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-amber-800 bg-amber-50 border border-amber-200 rounded-xl shadow-xs">
                    <Pencil className="w-3.5 h-3.5 inline-block mr-1 align-[-2px]" />Brouillon
                  </span>
                );
              })()}
            </div>
          </div>

          {/* Centered Controls Row: Real-time Status counters and view toggle pills */}
          <div className="flex flex-wrap items-center justify-center gap-4 w-full mx-auto md:justify-between md:items-end">
            {/* S Mode vs Archive Mode tabs as PILLED selectors */}
            <div className="flex gap-1 p-1 bg-slate-100 rounded-xl w-full max-w-xs border border-slate-200 shadow-xs justify-center md:w-[320px]">
              <button 
                onClick={() => setViewMode('sheet')}
                className={`flex-1 px-4 py-1.5 rounded-lg font-black text-[10px] uppercase tracking-wider transition-all text-center cursor-pointer ${
                  viewMode === 'sheet' 
                    ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-sm' 
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                }`}
              >
                <ClipboardList className="w-3.5 h-3.5 inline-block mr-1 align-[-2px]" />Saisie Réel
              </button>
              <button 
                onClick={() => setViewMode('history')}
                className={`flex-1 px-4 py-1.5 rounded-lg font-black text-[10px] uppercase tracking-wider transition-all text-center cursor-pointer ${
                  viewMode === 'history' 
                    ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-sm' 
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                }`}
              >
                <Archive className="w-3.5 h-3.5 inline-block mr-1 align-[-2px]" />Archives ({sealedRegisterCount})
              </button>
            </div>

            {/* Quick Action indicators aligned at bottom */}
            <div className="flex items-center gap-2 mt-auto">
              <div className="bg-amber-50/50 px-3.5 py-1.5 border border-amber-200/50 text-right shadow-xs rounded-xl md:min-w-[130px]">
                <span className="text-[8px] font-black text-amber-800 uppercase block tracking-wider">Métrage arraché</span>
                <span className="text-sm font-black text-slate-800 mt-0.5 block font-mono">
                  {toFixedFr((
                    // Porte du métrage : un creusement divers est payé au devis (0 m)
                    p1MinageRows.reduce((acc, r) => acc + (r.reel?.chantierId ? liveRegisterMeters(r) : 0), 0) +
                    p2MinageRows.reduce((acc, r) => acc + (r.reel?.chantierId ? liveRegisterMeters(r) : 0), 0) +
                    p3MinageRows.reduce((acc, r) => acc + (r.reel?.chantierId ? liveRegisterMeters(r) : 0), 0)
                  ), 1)} m
                </span>
              </div>
              <div className="bg-amber-50/50 px-3.5 py-1.5 border border-amber-200/50 text-right shadow-xs rounded-xl md:min-w-[130px]">
                <span className="text-[8px] font-black text-amber-800 uppercase block tracking-wider">Total wagons</span>
                <span className="text-sm font-black text-slate-800 mt-0.5 block font-mono">
                  {p1ExtractionRows.reduce((acc, r) => acc + (r.reel?.wagonsActual || 0), 0) +
                   p2ExtractionRows.reduce((acc, r) => acc + (r.reel?.wagonsActual || 0), 0) +
                   p3ExtractionRows.reduce((acc, r) => acc + (r.reel?.wagonsActual || 0), 0)} u
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* RE-LOADING AND SAVING FLOATING STRIP — au-dessus de la photo (avant : caché derrière le fond) */}
        <div className="relative z-10 w-full border-t border-white/15 pt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[10px] text-amber-800 bg-amber-50 border border-amber-100 px-2 py-1 rounded-lg font-black uppercase">
              <span className="w-1.5 h-1.5 bg-amber-500 rounded-full animate-pulse"></span> Actif en Ligne
            </span>
            <span className="text-[10px] font-bold text-slate-400 block uppercase tracking-wider">
              Enregistrements d'avancement SMI • Sécurisés par Firestore
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => loadGlobalWorkbook(false, true)}
              className="bg-slate-50 hover:bg-amber-50/50 text-slate-700 hover:text-[#b8860b] border border-slate-200 hover:border-amber-200 px-4 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-wider transition-all flex items-center gap-1.5 shadow-sm cursor-pointer"
              title="Rafraîchir les données du serveur"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#b8860b]" /> Recharger
            </button>
            
            <button
              onClick={saveWorkbook}
              disabled={saveStatus === 'saving' || isMonthClosed || currentDocStatus === 'scelle' || !!loadError}
              className={`font-black px-5 py-1.5 rounded-lg text-[9.5px] uppercase tracking-wider flex items-center gap-2 transition-all shadow-md cursor-pointer hover:scale-[1.02] active:scale-[0.98] hover:shadow-lg active:translate-y-px ${
                isMonthClosed 
                  ? 'bg-red-700 text-white cursor-not-allowed opacity-50 border border-red-800' 
                  : 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] hover:from-[#a07409] hover:to-[#e5bf4e] text-slate-950 border border-[#b8860b]/30'
              }`}
            >
              <Save className="w-4 h-4 text-slate-950" /> 
              {isMonthClosed ? 'Mois clôturé (lecture seule)' : currentDocStatus === 'scelle' ? 'Registre scellé' : saveStatus === 'saving' ? 'Gravure en cours…' : saveStatus === 'saved' ? 'Enregistré' : 'Graver au registre SMI'}
            </button>
          </div>
        </div>
      </div>
  );
};
