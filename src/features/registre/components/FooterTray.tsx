import { formatDateTimeFr } from '../../../lib/approvals';
import { getFreeWindowHours } from '../../../lib/operationalDelays';
import { Save } from 'lucide-react';

export interface RenderFooterTrayDeps {
  canUnsealDirectly: any;
  currentDocStatus: any;
  isDecider: any;
  isFieldRole: any;
  isMonthClosed: any;
  openUnsealDialog: any;
  pendingUnsealRequest: any;
  saveStatus: any;
  saveWorkbook: any;
  unsealWindowEnd: any;
  unsealWindowOpen: any;
  user: any;
}

/** Bloc JSX déplacé tel quel depuis src/pages/Production.tsx (composant Production, ligne 2852 à l'extraction) : texte identique mot pour mot ; les variables lues sont passées dans `deps`, sous le même nom. */
export const renderFooterTray = (deps: RenderFooterTrayDeps) => {
  const { canUnsealDirectly, currentDocStatus, isDecider, isFieldRole, isMonthClosed, openUnsealDialog, pendingUnsealRequest, saveStatus, saveWorkbook, unsealWindowEnd, unsealWindowOpen, user } = deps;
  return (
          <div className="bg-slate-950 border border-slate-900/60 text-white p-5 md:p-6 rounded-2xl flex flex-col md:flex-row items-center justify-between gap-6 shadow-sm">
            <div>
              <p className="text-[9px] font-black text-[#00BFFF] uppercase tracking-widest">Compte de session SMI</p>
              <h4 className="text-xs font-black text-white mt-1.5 uppercase tracking-wider flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full"></span> Authentifié : {user?.email || 'Secrétaire du bureau technique'}
              </h4>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto">
              {currentDocStatus === 'scelle' && !isMonthClosed && (isDecider || isFieldRole) && (
                pendingUnsealRequest && !isDecider ? (
                  <div className="w-full sm:w-auto py-3 px-6 text-[10px] font-black uppercase tracking-wider rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-300 text-center">
                    Demande de descellement envoyée à la Direction — en attente de décision
                  </div>
                ) : (
                  <div className="flex flex-col items-stretch sm:items-end gap-1.5 w-full sm:w-auto">
                    <button
                      onClick={openUnsealDialog}
                      disabled={saveStatus === 'saving'}
                      className="w-full sm:w-auto font-black py-3 px-8 text-[10px] uppercase tracking-widest rounded-xl transition-all shadow-md hover:scale-[1.01] active:scale-95 cursor-pointer bg-amber-600 hover:bg-amber-500 text-white flex items-center justify-center gap-2"
                    >
                      {canUnsealDirectly ? 'Desceller le registre' : 'Demander le descellement à la Direction'}
                    </button>
                    {isFieldRole && (
                      <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 text-center sm:text-right">
                        {unsealWindowEnd === null
                          ? 'Scellé avant la règle du délai libre : accord de la Direction requis'
                          : unsealWindowOpen
                            ? `Descellement libre jusqu'au ${formatDateTimeFr(unsealWindowEnd)}`
                            : `Délai libre de ${getFreeWindowHours()} h dépassé : accord de la Direction requis`}
                      </span>
                    )}
                  </div>
                )
              )}
              
              <button
                onClick={saveWorkbook}
                disabled={saveStatus === 'saving' || isMonthClosed || currentDocStatus === 'scelle'}
                className={`w-full sm:w-auto font-black py-3 px-8 text-[10px] uppercase tracking-widest rounded-xl transition-all shadow-md hover:scale-[1.01] active:scale-95 cursor-pointer flex items-center justify-center gap-2 ${
                  isMonthClosed 
                    ? 'bg-red-700 text-white cursor-not-allowed opacity-50 border border-red-800' 
                    : currentDocStatus === 'scelle'
                      ? 'bg-emerald-700 text-white cursor-not-allowed opacity-85 border border-emerald-800'
                      : 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] hover:from-[#a07409] hover:to-[#e5bf4e] text-slate-950 border border-[#b8860b]/30 shadow-lg'
                }`}
              >
                <Save className="w-4 h-4" />
                {isMonthClosed 
                  ? 'Mois clôturé (lecture seule)' 
                  : currentDocStatus === 'scelle'
                    ? 'REGISTRE SCELLÉ (SMI)'
                    : saveStatus === 'saving' 
                      ? 'Gravure en cours…' 
                      : saveStatus === 'saved' 
                        ? 'GRAVÉ AVEC SUCCÈS' 
                        : 'Graver au registre SMI'}
              </button>
            </div>
          </div>
  );
};
