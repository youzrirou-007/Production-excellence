import { Hammer, Tractor, Train, Wrench, Save, Check } from 'lucide-react';
import { toFixedFr } from '../../../lib/formatNumber';

export interface RenderSummaryBarDeps {
  completenessStats: any;
  isLockedByNiveau2: any;
  isMonthClosedForPlanning: any;
  isPlanningSavedInDb: any;
  loadError: any;
  loading: any;
  profile: any;
  savePlanningWorkbook: any;
  saveStatus: any;
  totalMeterageEstime: any;
  user: any;
  validatePlanningWorkbook: any;
  validationInfo: any;
}

/** Bloc JSX déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 1359 à l'extraction) : texte identique mot pour mot ; les variables lues sont passées dans `deps`, sous le même nom. */
export const renderSummaryBar = (deps: RenderSummaryBarDeps) => {
  const { completenessStats, isLockedByNiveau2, isMonthClosedForPlanning, isPlanningSavedInDb, loadError, loading, profile, savePlanningWorkbook, saveStatus, totalMeterageEstime, user, validatePlanningWorkbook, validationInfo } = deps;
  return (
          <div className="p-[1.5px] bg-gradient-to-r from-[#ffd700] via-[#f59e0b] to-[#b8860b] rounded-2xl shadow-lg mt-6">
            <div className="bg-white p-4 flex flex-col md:flex-row items-center justify-between gap-4 rounded-2xl">
              <div className="flex flex-wrap items-center gap-6">
                <div className="border-r border-slate-300 pr-6">
                  <span className="text-slate-500 uppercase text-[8px] font-black tracking-wider block">Activités planifiées</span>
                  <span className="text-[11px] font-medium text-slate-700 mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 select-none">
                    <span className="flex items-center gap-1.5">
                      <Hammer className="w-3.5 h-3.5 text-red-500" />
                      <span>Minage : <strong className="font-extrabold text-slate-900">{completenessStats.minage}</strong> {completenessStats.minage > 1 ? 'chantiers' : 'chantier'}</span>
                    </span>
                    <span className="text-slate-500">|</span>
                    <span className="flex items-center gap-1.5">
                      <Tractor className="w-3.5 h-3.5 text-sterile" />
                      <span>Déblayage : <strong className="font-extrabold text-slate-900">{completenessStats.deblayage}</strong> {completenessStats.deblayage > 1 ? 'équipes' : 'équipe'}</span>
                    </span>
                    <span className="text-slate-500">|</span>
                    <span className="flex items-center gap-1.5">
                      <Train className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Extraction : <strong className="font-extrabold text-slate-900">{completenessStats.extraction}</strong> {completenessStats.extraction > 1 ? 'postes' : 'poste'}</span>
                    </span>
                    <span className="text-slate-500">|</span>
                    <span className="flex items-center gap-1.5">
                      <Wrench className="w-3.5 h-3.5 text-purple-500" />
                      <span>Maintenance : <strong className="font-extrabold text-slate-900">{completenessStats.maintenance}</strong> {completenessStats.maintenance > 1 ? 'agents' : 'agent'}</span>
                    </span>
                  </span>
                </div>
                <div className="border-r border-slate-300 pr-6">
                  <span className="text-slate-500 uppercase text-[8px] font-black tracking-wider block">Objectif d'avancement</span>
                  <span className="text-base font-black text-sky-700 mt-0.5 block">
                    {toFixedFr(totalMeterageEstime, 1)} m
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 uppercase text-[8px] font-black tracking-wider block">Coordinateur</span>
                  <span className="text-[10px] font-extrabold text-slate-600 mt-0.5 block">
                    {profile?.name || user?.email || 'Secrétaire de Planification SMI'}
                  </span>
                </div>
              </div>

              <div className="flex flex-col md:flex-row gap-2 w-full md:w-auto">
                <button 
                  onClick={savePlanningWorkbook}
                  disabled={saveStatus === 'saving' || isLockedByNiveau2 || isMonthClosedForPlanning || loading || !!loadError}
                  className={`w-full md:w-auto py-2.5 px-6 font-extrabold uppercase tracking-widest text-[10px] rounded-xl transition-all shadow-md active:translate-y-px flex items-center justify-center gap-1.5 ${
                    isLockedByNiveau2 || isMonthClosedForPlanning
                      ? 'bg-slate-200 text-slate-400 cursor-not-allowed opacity-60 border border-slate-200 shadow-none' 
                      : 'bg-sterile hover:bg-sky-500 text-[#03202b] cursor-pointer hover:shadow-lg'
                  }`}
                >
                  <Save className="w-4 h-4" />
                  {saveStatus === 'saving' ? 'Enregistrement…' : saveStatus === 'saved' ? 'Enregistré' : 'Graver le planning'}
                </button>
                {isPlanningSavedInDb && (!validationInfo || validationInfo.status !== 'valide') && !isMonthClosedForPlanning && (
                  <button
                    onClick={validatePlanningWorkbook}
                    disabled={saveStatus === 'saving' || loading || !!loadError}
                    className="w-full md:w-auto bg-emerald-700 hover:bg-emerald-800 text-white py-2.5 px-6 font-extrabold uppercase tracking-widest text-[10px] rounded-xl transition-all shadow-md hover:shadow-lg active:translate-y-px cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Check className="w-4 h-4" />
                    Valider la planification
                  </button>
                )}
              </div>
            </div>
          </div>
  );
};
