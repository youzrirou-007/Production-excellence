import { format } from 'date-fns';
import { Lock, Clock, XCircle, Pencil, LockOpen, Zap, ClipboardList, Archive, CalendarDays } from 'lucide-react';
import { frDate, monthLabelFr } from '../../shared/workbook/dates';
import { serverNow } from '../../../lib/serverClock';
import { formatDateTimeFr } from '../../../lib/approvals';

export interface RenderPlanningStatusBannerDeps {
  currentTime: any;
  isLockedByNiveau2: any;
  isMonthClosedForPlanning: any;
  isPlanningSavedInDb: any;
  modRequests: any;
  monthClosureInfo: any;
  planningMonthKey: any;
  planningProductionDate: any;
  selectedDate: any;
  setIsRequestModalOpen: any;
  setRequestReason: any;
  validationInfo: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const renderPlanningStatusBanner = (deps: RenderPlanningStatusBannerDeps) => {
  const { currentTime, isLockedByNiveau2, isMonthClosedForPlanning, isPlanningSavedInDb, modRequests, monthClosureInfo, planningMonthKey, planningProductionDate, selectedDate, setIsRequestModalOpen, setRequestReason, validationInfo } = deps;
  
    if (isMonthClosedForPlanning) {
      const closedDateFormatted = monthClosureInfo?.closedAt 
        ? format(new Date(monthClosureInfo.closedAt), 'dd/MM/yyyy à HH:mm')
        : '';
      return (
        <div className="p-[1.5px] bg-gradient-to-r from-red-600 via-amber-500 to-red-700 rounded-2xl mb-2.5 shadow-md animate-fade-in">
          <div className="bg-red-50 rounded-2xl p-4 flex items-center gap-3 text-red-900 text-[11px] font-medium select-none w-full">
            <Lock className="w-5 h-5 shrink-0 text-red-700" />
            <div>
              <span className="font-black text-red-800 uppercase text-[9px] tracking-widest block mb-0.5">
                Mois clôturé — Aucune modification possible
              </span>
              Cette fiche prépare le registre du {frDate(planningProductionDate)}, qui appartient au mois de {monthLabelFr(planningMonthKey)}. Ce mois a été clôturé{closedDateFormatted ? ` le ${closedDateFormatted}` : ''} par <strong>{monthClosureInfo?.closedBy || 'Administrateur'}</strong>. Pour le rouvrir, faites une demande depuis le Registre journalier (Clôture mensuelle) : la Direction ou le Superadmin l'approuve.
            </div>
          </div>
        </div>
      );
    }

    if (!isPlanningSavedInDb) return null;
    const todayStr = format(new Date(serverNow()), 'yyyy-MM-dd');
    const formattedDate = frDate(selectedDate);
    const preparedDay = frDate(planningProductionDate);

    // 1. Verrou Niveau 2 : validée depuis plus de 24 h et aucune réouverture approuvée en cours
    if (isLockedByNiveau2) {
      const valDateFormatted = validationInfo?.validatedAt 
        ? format(new Date(validationInfo.validatedAt), 'dd/MM/yyyy à HH:mm') 
        : '';
        
      const pendingReq = modRequests.find(r => r.status === 'pending');
      const rejectedReq = modRequests.find(r => r.status === 'rejected');

      return (
        <div className="p-[1.5px] bg-gradient-to-r from-red-600 via-amber-500 to-red-700 rounded-2xl mb-2.5 shadow-md">
          <div className="bg-red-50 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 text-red-950 text-[11px] font-medium leading-normal select-none">
            <div className="flex items-center gap-3">
              <Lock className="w-5 h-5 shrink-0 text-red-700" />
              <div>
                <span className="font-black text-red-800 uppercase text-[9px] tracking-widest block mb-0.5">Planification verrouillée — Niveau 2</span>
                Fiche validée le <strong>{valDateFormatted}</strong> par <strong>{validationInfo?.validatedBy || 'Administrateur'}</strong>. Toute modification requiert l'approbation de la Direction ou du Superadmin.
              </div>
            </div>
            
            <div className="flex flex-col items-stretch md:items-end gap-1.5 shrink-0">
              {pendingReq ? (
                <span className="text-amber-800 font-extrabold px-3 py-1.5 rounded-lg text-[9px] uppercase tracking-wide border border-amber-200 bg-amber-50 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" /> Demande de modification en attente d'approbation
                </span>
              ) : rejectedReq ? (
                <div className="flex flex-col items-stretch md:items-end gap-1">
                  <span className="text-red-800 font-extrabold px-3 py-1 bg-red-100 border border-red-200 rounded-lg text-[9px] uppercase tracking-wide flex items-center gap-1.5">
                    <XCircle className="w-3.5 h-3.5" /> Demande refusée par la Direction / le Superadmin
                  </span>
                  <span className="text-[9px] text-slate-500 italic max-w-xs truncate" title={rejectedReq.rejectReason}>
                    Motif : {rejectedReq.rejectReason || 'Non spécifié'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setRequestReason('');
                      setIsRequestModalOpen(true);
                    }}
                    className="bg-sky-600 hover:bg-sky-700 text-white font-bold px-2.5 py-1 rounded text-[9.5px] uppercase tracking-wider shadow-xs shrink-0 cursor-pointer mt-1"
                  >
                    Faire une nouvelle demande
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setRequestReason('');
                    setIsRequestModalOpen(true);
                  }}
                  className="bg-red-600 hover:bg-red-700 text-white font-black px-4 py-2 rounded-xl text-[10px] uppercase tracking-wider shadow-sm hover:shadow active:translate-y-px transition-all cursor-pointer flex items-center justify-center gap-2"
                >
                  <Pencil className="w-3.5 h-3.5" /> Demander une modification
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    // 2. Fenêtre de réouverture approuvée en cours
    const activeReopenRequest = modRequests.find(r => {
      if (r.status !== 'approved') return false;
      const reopenUntilTime = r.reopenUntil ? new Date(r.reopenUntil).getTime() : 0;
      return reopenUntilTime > currentTime;
    });

    if (activeReopenRequest) {
      const diffMs = new Date(activeReopenRequest.reopenUntil).getTime() - currentTime;
      const diffMinutes = Math.max(0, Math.ceil(diffMs / 1000 / 60));
      const remainingLabel = diffMinutes >= 60
        ? `${Math.floor(diffMinutes / 60)} h ${String(diffMinutes % 60).padStart(2, '0')} min`
        : `${diffMinutes} min`;
      const expiryLabel = formatDateTimeFr(activeReopenRequest.reopenUntil);
      return (
        <div className="p-[1.5px] bg-gradient-to-r from-sky-400 via-[#ffd700] to-sky-500 rounded-2xl mb-2.5 shadow-md">
          <div className="bg-sky-50 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 text-sky-950 text-[11px] font-medium leading-normal">
            <div className="flex items-center gap-3">
              <LockOpen className="w-5 h-5 shrink-0 text-sky-700" />
              <div>
                <span className="font-black text-sky-700 uppercase text-[9px] tracking-widest block mb-0.5">Fenêtre temporaire de modification active</span>
                Planification réouverte temporairement par <strong>{activeReopenRequest.approvedByName || activeReopenRequest.approvedBy || 'la Direction'}</strong>.<br />
                Toutes les modifications sont autorisées et seront tracées. Cette autorisation expire le <strong>{expiryLabel}</strong> (24 h après l'approbation). Reste : <strong>{remainingLabel}</strong>.
              </div>
            </div>
            <span className="bg-sterile/10 text-sky-800 font-black px-3 py-1.5 rounded-lg text-[9.5px] uppercase border border-sterile/20 animate-pulse self-center flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5" /> Édition ré-autorisée ({remainingLabel})
            </span>
          </div>
        </div>
      );
    }

    // 3. Bandeau normal (fiche non verrouillée). La fiche datée S prépare le registre de production du jour S+1.
    let message = "";
    let StatusIcon = ClipboardList;
    if (selectedDate < todayStr) {
      message = `La fiche du ${formattedDate} (registre du ${preparedDay}) est déjà enregistrée. Toute modification sera tracée.`;
      StatusIcon = Archive;
    } else if (selectedDate === todayStr) {
      message = `Fiche du jour : elle prépare le registre de production du ${preparedDay}.`;
      StatusIcon = Zap;
    } else {
      message = `Fiche programmée à l'avance : elle prépare le registre de production du ${preparedDay}.`;
      StatusIcon = CalendarDays;
    }

    const isPast = selectedDate < todayStr;
    const bannerGradient = isPast ? "from-amber-300 to-amber-300" : "from-sky-300 to-sky-300";
    
    const bannerBgClass = isPast ? "bg-amber-50 text-amber-900" : "bg-sky-50 text-sky-950";
    const headerClass = isPast 
      ? "font-black text-amber-800 uppercase text-[8.5px] tracking-widest block mb-0.5"
      : "font-black text-sky-900 uppercase text-[8.5px] tracking-widest block mb-0.5";

    return (
      <div className={`p-px bg-gradient-to-r ${bannerGradient} rounded-2xl mb-2.5 shadow-sm`}>
        <div className={`${bannerBgClass} rounded-2xl p-3.5 flex items-center gap-3 text-[11px] font-medium leading-normal select-none`}>
          <StatusIcon className="w-4 h-4 shrink-0" />
          <div>
            <span className={headerClass}>Statut de la planification</span>
            {message}
          </div>
        </div>
      </div>
    );
  };
