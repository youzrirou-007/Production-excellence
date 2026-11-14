import React, { useMemo, useState } from 'react';
import { CalendarClock, Target } from 'lucide-react';
import { format } from 'date-fns';
import { toFixedFr } from '../lib/formatNumber';
import { serverNow } from '../lib/serverClock';
import type { AdvanceSettings } from '../lib/plannedMeterage';
import { computeChantierPlanVsReal, findChantierForRow, rowReal } from '../lib/chantierProgress';
import { docDateOf } from '../lib/wagonsTarget';

interface Chantier {
  id: string;
  name: string;
  sector?: string;
  galleryType?: '9m2' | '12m2';
  plannedTotalMeterage?: number;
  status?: 'ouvert' | 'fermé';
  createdAt?: string;
  startDate?: string;
  closedAt?: string | null;
}

interface PredictiveIntelligencePremiumProps {
  chantiers: Chantier[];
  /** Registres SCELLÉS uniquement (filtrés par le tableau de bord). */
  allProductionDocs: any[];
  allPlanningSheets: any[];
  /** Avancées 1,8 m / 2,4 m de l'Administration (pour recalculer un prévu absent). */
  advances?: AdvanceSettings | null;
  /** Conservés pour compatibilité avec l'appelant (la page ne dépend pas de la période choisie). */
  reportType?: 'day' | 'month';
  filterDate?: string;
  filterMonth?: string;
}

/** Fenêtre de la cadence « récente », en jours calendaires. */
const RECENT_DAYS = 30;

const dayShift = (dateStr: string, n: number): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) return dateStr;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().substring(0, 10);
};

const frDate = (iso: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
};

// Couleur du taux de réalisation du prévu : mêmes seuils partout (vert ≥ 100 %, orange 80–99 %, rouge < 80 %)
const rateClasses = (rate: number | null): string =>
  rate === null ? 'bg-slate-100 text-slate-500 border-slate-200'
    : rate >= 100 ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
    : rate >= 80 ? 'bg-amber-50 text-amber-700 border-amber-200'
    : 'bg-rose-50 text-rose-700 border-rose-200';

export const PredictiveIntelligencePremium: React.FC<PredictiveIntelligencePremiumProps> = ({
  chantiers,
  allProductionDocs,
  allPlanningSheets,
  advances
}) => {
  const [selectedChantierId, setSelectedChantierId] = useState<string>('');

  const todayStr = format(new Date(serverNow()), 'yyyy-MM-dd');

  // Échéancier des chantiers ouverts, calculé uniquement sur les registres scellés
  const forecasts = useMemo(() => {
    const open = chantiers.filter(c => c.status !== 'fermé');
    const metersByChantierDate: Record<string, Record<string, number>> = {};

    allProductionDocs.forEach(doc => {
      const date = docDateOf(doc) || String(doc.id);
      ['poste1', 'poste2', 'poste3'].forEach(pKey => {
        (doc.postes?.[pKey]?.minage || []).forEach((row: any) => {
          const r = rowReal(row);
          if (r.meters <= 0) return;
          // Même règle de rattachement que la page Chantiers (identifiant d'abord, puis nom si autorisé)
          const c = findChantierForRow(open, r.chantierId, r.chantierNames, date);
          if (!c) return;
          if (!metersByChantierDate[c.id]) metersByChantierDate[c.id] = {};
          metersByChantierDate[c.id][date] = (metersByChantierDate[c.id][date] || 0) + r.meters;
        });
      });
    });

    const planVsReal = computeChantierPlanVsReal(open, allProductionDocs, allPlanningSheets, advances, todayStr);
    const recentStart = dayShift(todayStr, -(RECENT_DAYS - 1));

    return open.map(c => {
      const byDate = metersByChantierDate[c.id] || {};
      const dates = Object.keys(byDate).filter(d => byDate[d] > 0);
      const done = dates.reduce((acc, d) => acc + byDate[d], 0);
      const activeDays = dates.length;
      const lifetimePace = activeDays > 0 ? done / activeDays : 0;

      const recentDates = dates.filter(d => d >= recentStart && d <= todayStr);
      const recentMeters = recentDates.reduce((acc, d) => acc + byDate[d], 0);
      const recentPace = recentDates.length > 0 ? recentMeters / recentDates.length : 0;

      // La cadence récente prime ; à défaut, la cadence depuis le début du chantier
      const pace = recentPace > 0 ? recentPace : lifetimePace;
      const paceBasis: 'recent' | 'lifetime' | 'none' = recentPace > 0 ? 'recent' : lifetimePace > 0 ? 'lifetime' : 'none';

      const target = Number(c.plannedTotalMeterage || 0);
      const hasTarget = target > 0;
      const remaining = hasTarget ? Math.max(0, target - done) : null;
      const estDays = remaining !== null && remaining > 0 && pace > 0 ? Math.ceil(remaining / pace) : null;
      const estFinish = estDays !== null ? dayShift(todayStr, estDays) : null;

      const pv = planVsReal[c.id];
      const planRate = pv && pv.planned > 0 ? (pv.realOnPlannedDays / pv.planned) * 100 : null;

      return {
        ...c,
        done, activeDays, pace, paceBasis, recentDays: recentDates.length,
        target: hasTarget ? target : null, remaining, estDays, estFinish,
        progress: hasTarget ? Math.min(100, (done / target) * 100) : null,
        planned: pv?.planned ?? 0, realOnPlannedDays: pv?.realOnPlannedDays ?? 0, planRate
      };
    }).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  }, [chantiers, allProductionDocs, allPlanningSheets, advances, todayStr]);

  const selected = forecasts.find(c => c.id === selectedChantierId) || forecasts[0];

  return (
    <div className="space-y-6">
      {/* En-tête */}
      <div className="bg-slate-950 border border-slate-900 rounded-3xl p-6 text-white shadow-xl relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-tr from-slate-950 via-slate-900 to-[#b8860b]/5 opacity-90 z-0" />
        <div className="relative z-10 flex items-center gap-3">
          <span className="p-3 bg-[#b8860b]/20 text-[#ffd700] rounded-2xl border border-[#b8860b]/30 shadow-inner">
            <CalendarClock className="w-6 h-6" />
          </span>
          <div>
            <span className="text-[10px] text-[#ffd700] font-black tracking-widest uppercase block">Chantiers ouverts</span>
            <h2 className="text-lg sm:text-xl font-black uppercase text-slate-100">Échéancier prévisionnel</h2>
            <p className="text-[11px] text-slate-400 font-medium">Date de fin estimée de chaque chantier, d'après le forage réellement enregistré dans les registres scellés</p>
          </div>
        </div>
      </div>

      {forecasts.length === 0 ? (
        <div className="bg-white border border-gray-100 rounded-3xl p-10 text-center text-slate-400 font-bold uppercase text-[10px]">
          Aucun chantier ouvert à projeter.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Liste des chantiers */}
          <div className="bg-white border border-gray-100 rounded-3xl p-6 shadow-xs space-y-4 xl:col-span-1 flex flex-col">
            <div>
              <h3 className="text-xs font-black uppercase text-slate-800">Chantiers ouverts</h3>
              <p className="text-[10px] text-slate-400 font-bold">Choisissez un chantier pour voir son échéance</p>
            </div>

            <div className="space-y-2 overflow-y-auto max-h-96 pr-1 flex-1">
              {forecasts.map(c => {
                const isSelected = c.id === selected?.id;
                return (
                  <button
                    key={c.id}
                    onClick={() => setSelectedChantierId(c.id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-all cursor-pointer relative ${
                      isSelected 
                        ? 'bg-slate-900 border-slate-950 text-white shadow-md' 
                        : 'bg-slate-50 hover:bg-slate-100/70 border-slate-200 text-slate-800'
                    }`}
                  >
                    <div className="flex justify-between items-start gap-2 mb-1.5">
                      <span className="text-[10.5px] font-black uppercase truncate">{c.name}</span>
                      <span className={`text-[8px] font-black uppercase px-2 py-0.5 rounded border shrink-0 ${rateClasses(c.planRate)}`}>
                        {c.planRate === null ? 'Sans prévu' : `${c.planRate.toFixed(0)}% du prévu`}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[9px] text-slate-400 font-bold uppercase mt-2 gap-2">
                      <span>Cadence : <span className={isSelected ? 'text-[#ffd700]' : 'text-slate-800'}>{c.pace > 0 ? `${toFixedFr(c.pace, 1)} m/jour` : '—'}</span></span>
                      <span>Fin estimée : <span className={isSelected ? 'text-[#ffd700]' : 'text-slate-800'}>
                        {c.remaining === 0 ? 'Objectif atteint' : c.estFinish ? frDate(c.estFinish) : '—'}
                      </span></span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Détail du chantier */}
          <div className="bg-white border border-gray-100 rounded-3xl p-6 shadow-xs xl:col-span-2 space-y-6">
            {selected && (
              <>
                <div className="flex flex-col sm:flex-row justify-between sm:items-center border-b border-gray-100 pb-4 gap-2">
                  <div>
                    <span className="text-[9px] font-bold text-[#b8860b] uppercase tracking-wider block">Échéance du chantier</span>
                    <h4 className="text-base font-black uppercase text-slate-800 flex items-center gap-2">
                      <Target className="w-4 h-4 text-[#b8860b]" /> <span className="text-[#b8860b]">{selected.name}</span>
                    </h4>
                  </div>
                  {selected.galleryType && (
                    <span className="text-[9px] font-bold uppercase bg-slate-900 text-white px-2.5 py-1 rounded">
                      Gabarit {selected.galleryType === '12m2' ? '12 m²' : '9 m²'}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="bg-slate-50 border border-slate-100 rounded-xl p-3.5">
                    <span className="text-[8.5px] text-slate-400 uppercase font-bold block mb-1">Objectif total</span>
                    <span className="text-sm font-mono font-black text-slate-800">{selected.target !== null ? `${toFixedFr(selected.target, 1)} m` : 'Non renseigné'}</span>
                  </div>
                  <div className="bg-slate-50 border border-slate-100 rounded-xl p-3.5">
                    <span className="text-[8.5px] text-slate-400 uppercase font-bold block mb-1">Déjà foré</span>
                    <span className="text-sm font-mono font-black text-slate-800">{toFixedFr(selected.done, 1)} m</span>
                  </div>
                  <div className="bg-slate-50 border border-slate-100 rounded-xl p-3.5">
                    <span className="text-[8.5px] text-slate-400 uppercase font-bold block mb-1">Reste à forer</span>
                    <span className="text-sm font-mono font-black text-slate-800">{selected.remaining !== null ? `${toFixedFr(selected.remaining, 1)} m` : '—'}</span>
                  </div>
                  <div className="bg-slate-900 border border-slate-950 rounded-xl p-3.5 text-white">
                    <span className="text-[8.5px] text-slate-400 uppercase font-bold block mb-1">Jours de forage restants</span>
                    <span className="text-sm font-mono font-black text-[#ffd700]">
                      {selected.remaining === 0 ? 'Objectif atteint' : selected.estDays !== null ? `${selected.estDays} jours` : '—'}
                    </span>
                  </div>
                </div>

                {selected.progress !== null && (
                  <div className="space-y-2">
                    <div className="flex justify-between items-center text-[10px] uppercase font-bold text-slate-500">
                      <span>Avancement</span>
                      <span>{selected.progress.toFixed(0)}% réalisé</span>
                    </div>
                    <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
                      <div className="bg-[#b8860b] h-full" style={{ width: `${selected.progress}%` }} />
                    </div>
                  </div>
                )}

                <div className="bg-slate-950 text-white rounded-2xl p-5 space-y-3 border border-slate-800">
                  <h5 className="text-[10px] font-black text-[#ffd700] uppercase tracking-widest border-b border-slate-900 pb-2">Estimation</h5>
                  <div className="space-y-2 text-[10.5px] font-medium">
                    <div className="flex justify-between border-b border-slate-900 pb-1 gap-3">
                      <span className="text-slate-400">Date de fin estimée :</span>
                      <span className="text-white font-mono font-bold">
                        {selected.remaining === 0 ? 'Objectif atteint — à clôturer' : selected.estFinish ? frDate(selected.estFinish) : 'Non calculable'}
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-slate-900 pb-1 gap-3">
                      <span className="text-slate-400">Cadence retenue :</span>
                      <span className="text-white font-mono font-bold">
                        {selected.pace > 0 ? `${toFixedFr(selected.pace, 2)} m par jour de forage` : 'Aucun forage enregistré'}
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-slate-900 pb-1 gap-3">
                      <span className="text-slate-400">Calculée sur :</span>
                      <span className="text-white font-mono font-bold">
                        {selected.paceBasis === 'recent' ? `les ${RECENT_DAYS} derniers jours (${selected.recentDays} jour${selected.recentDays > 1 ? 's' : ''} de forage)`
                          : selected.paceBasis === 'lifetime' ? `tout le chantier (${selected.activeDays} jour${selected.activeDays > 1 ? 's' : ''} de forage)`
                          : '—'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-400">Réalisation du prévu :</span>
                      <span className="text-white font-mono font-bold">
                        {selected.planRate === null ? 'Aucun prévu enregistré' : `${toFixedFr(selected.realOnPlannedDays, 1)} m sur ${toFixedFr(selected.planned, 1)} m prévus (${selected.planRate.toFixed(0)}%)`}
                      </span>
                    </div>
                  </div>
                  <p className="text-[9.5px] text-slate-400 leading-relaxed pt-1">
                    Méthode : mètres restants ÷ cadence. Estimation indicative qui suppose que le rythme actuel se maintient et que le chantier fore chaque jour ; elle ne tient pas compte des arrêts ni des changements de front. Seuls les registres scellés sont comptés.
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
