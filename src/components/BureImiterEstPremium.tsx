import React, { useMemo } from 'react';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { docDateOf } from '../lib/wagonsTarget';
import { plannedWagonsOfRow } from '../lib/daySummaries';
import { countsInYieldAverage } from '../lib/yieldClassification';
import { addToBarTotals, barOfRow, type BarTotalsMap } from '../lib/operationTypes';
import { YieldByBar } from './YieldByBar';
import { 
  ArrowRight, 
  Layers, 
  Zap,
  Bomb,
  Train
} from 'lucide-react';
import { toFixedFr } from '../lib/formatNumber';
import { plannedLinesOfPoste, plannedMetersOfLine, plannedDeblayageLinesOfPoste } from '../lib/plannedReassignment';
import { plannedMeterageOf, type AdvanceSettings } from '../lib/plannedMeterage';
import { countedRealMeters } from '../lib/meterageGate';
import { recordSectorOf, normalizeSectorName } from '../lib/sectorAggregates';
import { buildAlignedDays, type AlignedDay } from '../lib/alignedDays';
import { serverNow } from '../lib/serverClock';
import { format } from 'date-fns';

interface BureImiterEstPremiumProps {
  allProductionDocs: any[];
  allPlanningSheets: any[];
  chantiers?: any[];
  /** Jours d'analyse calculés par le tableau de bord (même règle partout : période de clôture, passé seulement). */
  alignedDays?: AlignedDay[];
  /** Avancées 1,8 m / 2,4 m de l'Administration (pour recalculer un prévu absent). */
  advances?: AdvanceSettings | null;
  reportType?: 'day' | 'month';
  filterDate?: string;
  filterMonth?: string;
}

type ShiftKey = 'p1' | 'p2' | 'p3';
const SHIFTS: { key: ShiftKey; poste: 'poste1' | 'poste2' | 'poste3'; label: string }[] = [
  { key: 'p1', poste: 'poste1', label: 'Poste 1 (Matin)' },
  { key: 'p2', poste: 'poste2', label: 'Poste 2 (Après-midi)' },
  { key: 'p3', poste: 'poste3', label: 'Poste 3 (Nuit)' }
];

interface ShiftAgg {
  forageReal: number; foragePlan: number;
  deblayageReal: number; deblayagePlan: number;
  extractionReal: number; extractionPlan: number;
  rounds: number; godets: number;
  m18: number; r18: number; m24: number; r24: number;
  byBar: BarTotalsMap;
}
const emptyShift = (): ShiftAgg => ({ forageReal: 0, foragePlan: 0, deblayageReal: 0, deblayagePlan: 0, extractionReal: 0, extractionPlan: 0, rounds: 0, godets: 0, m18: 0, r18: 0, m24: 0, r24: 0, byBar: {} });

/** Taux de réalisation en % — `null` quand rien n'était planifié (jamais un faux 100 %). */
const rateOf = (real: number, plan: number): number | null => (plan > 0 ? (real / plan) * 100 : null);
const rateText = (rate: number | null): string => (rate === null ? 'sans prévu' : `${rate.toFixed(0)}%`);
// Couleur d'un taux : mêmes seuils partout (vert ≥ 100 %, orange 80–99 %, rouge < 80 %)
const rateBar = (rate: number | null, _base?: string): string =>
  rate === null ? 'bg-slate-300' : rate >= 100 ? 'bg-emerald-500' : rate >= 80 ? 'bg-amber-500' : 'bg-rose-500';
const rateBadge = (rate: number | null): string =>
  rate === null ? 'bg-slate-100 text-slate-500 border-slate-200'
    : rate >= 100 ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
    : rate >= 80 ? 'bg-amber-50 text-amber-700 border-amber-200'
    : 'bg-rose-50 text-rose-700 border-rose-200';

export const BureImiterEstPremium: React.FC<BureImiterEstPremiumProps> = ({
  allProductionDocs,
  allPlanningSheets,
  chantiers = [],
  alignedDays: alignedDaysProp,
  advances,
  reportType = 'month' as 'day' | 'month',
  filterDate = '',
  filterMonth = ''
}) => {
  const { wagonsTargetForRegister } = usePlatformSettings();

  // Jours d'analyse : fournis par le tableau de bord, sinon calculés avec la même règle
  const alignedDays: AlignedDay[] = useMemo(
    () => alignedDaysProp ?? buildAlignedDays({
      reportType, filterDate, filterMonth,
      productionDocs: allProductionDocs, planningSheets: allPlanningSheets,
      todayStr: format(new Date(serverNow()), 'yyyy-MM-dd')
    }),
    [alignedDaysProp, reportType, filterDate, filterMonth, allProductionDocs, allPlanningSheets]
  );

  // Une ligne appartient au Bure Imiter Est si son chantier est classé « Bure Imiter Est »
  // (le secteur de la ligne ne connaît que les trois cases génériques Imiter 1 / 2 / Est).
  const isBureRow = (row: any) => normalizeSectorName(recordSectorOf(row, chantiers)) === 'Bure';

  const stats = useMemo(() => {
    const shiftDetails: Record<ShiftKey, ShiftAgg> = { p1: emptyShift(), p2: emptyShift(), p3: emptyShift() };

    alignedDays.forEach(({ prodDoc, planDoc, prodDate }) => {
      const planSource = planDoc?.postes ? planDoc : prodDoc;
      const date = (prodDoc && docDateOf(prodDoc)) || prodDate;

      SHIFTS.forEach(({ key, poste }) => {
        const d = shiftDetails[key];

        // Réel (registre scellé)
        const real = prodDoc?.postes?.[poste] || {};
        (real.minage || []).forEach((row: any) => {
          if (!isBureRow(row)) return;
          const r = row.reel || row || {};
          // Porte du métrage : un creusement divers (payé au devis) vaut 0 m et reste hors des moyennes
          const meters = countedRealMeters(row);
          const rnds = Number(r.realRounds || 0);
          d.forageReal += meters;
          d.rounds += rnds;
          // Cumul par barre : 1,8 m et 2,4 m ne sont jamais mélangées dans une moyenne
          if (countsInYieldAverage(meters, rnds, r.volee_ratee)) {
            const bar = barOfRow(row);
            if (bar === '2.4m') { d.m24 += meters; d.r24 += rnds; }
            else if (bar === '1.8m') { d.m18 += meters; d.r18 += rnds; }
            addToBarTotals(d.byBar, bar, meters, rnds);
          }
        });
        (real.deblayage || []).forEach((row: any) => {
          if (!isBureRow(row)) return;
          const r = row.reel || row || {};
          d.deblayageReal += Number(r.volumeEstimated || 0);
          d.godets += Number(r.godets || 0);
        });
        (real.extraction || []).forEach((row: any) => {
          const r = row.reel || row || {};
          d.extractionReal += Number(r.wagonsActual || 0);
        });

        // Prévu : fiche de planning de la veille ; à défaut, plan recopié dans le registre
        const planned = planSource?.postes?.[poste] || {};
        const fromSheet = !!planDoc?.postes;
        // Prévu du forage : règles n°14, n°16 et porte du métrage — registre scellé d'abord, ligne par ligne ; sinon la fiche
        plannedLinesOfPoste(prodDoc, planDoc, poste).forEach(line => {
          if (!isBureRow(line.sectorRow)) return;
          d.foragePlan += plannedMetersOfLine(line, advances);
        });
        // Déblayage prévu : registre scellé d'abord, ligne vidée retirée (décision de Yahya)
        plannedDeblayageLinesOfPoste(prodDoc, planDoc, poste).forEach((p: any) => {
          if (!isBureRow({ plan: p, reel: p })) return;
          d.deblayagePlan += Number(p.volumeEstimated || 0);
        });
        // Wagons prévus : seulement pour une vraie équipe d'extraction (même règle que le tableau de bord)
        (planned.extraction || []).forEach((row: any) => {
          d.extractionPlan += plannedWagonsOfRow(fromSheet ? row : (row.plan || {}), wagonsTargetForRegister(date));
        });
      });
    });

    const total = emptyShift();
    SHIFTS.forEach(({ key }) => {
      const d = shiftDetails[key];
      (Object.keys(total) as (keyof ShiftAgg)[]).forEach(k => { if (k !== 'byBar') (total as any)[k] += d[k] as number; });
      Object.entries(d.byBar).forEach(([bar, v]) => addToBarTotals(total.byBar, bar as any, (v as any).meters, (v as any).rounds));
    });

    const withRates = (d: ShiftAgg) => ({
      ...d,
      forageRate: rateOf(d.forageReal, d.foragePlan),
      deblayageRate: rateOf(d.deblayageReal, d.deblayagePlan),
      extractionRate: rateOf(d.extractionReal, d.extractionPlan),
      deblayageYield: d.godets > 0 ? d.deblayageReal / d.godets : 0,
      tonnage: d.extractionReal * 1 // 1 wagon = 1 tonne
    });

    const totals = withRates(total);

    // Lecture de la chaîne : on liste les maillons sous le prévu (mêmes seuils que partout)
    const pillars = [
      { name: 'FORAGE', rate: totals.forageRate },
      { name: 'DÉBLAYAGE', rate: totals.deblayageRate },
      { name: 'EXTRACTION', rate: totals.extractionRate }
    ];
    const planned = pillars.filter(p => p.rate !== null);
    const below = planned.filter(p => (p.rate as number) < 80);
    const mid = planned.filter(p => (p.rate as number) >= 80 && (p.rate as number) < 100);
    const fmtList = (l: typeof pillars) => l.map(p => `${p.name} (${(p.rate as number).toFixed(0)}%)`).join(', ');

    let level: 'success' | 'warning' | 'danger' | 'neutral' = 'success';
    let message = '';
    let detail = '';
    if (planned.length === 0) {
      level = 'neutral';
      message = 'Aucun prévu enregistré pour le Bure Imiter Est sur la période';
      detail = 'Les taux de réalisation ne peuvent pas être calculés sans planning.';
    } else if (below.length > 0) {
      level = 'danger';
      message = `Sous 80 % du prévu : ${fmtList(below)}`;
      detail = mid.length > 0 ? `Entre 80 % et 100 % : ${fmtList(mid)}.` : 'Les autres maillons de la chaîne planifiés sont à 80 % ou plus.';
    } else if (mid.length > 0) {
      level = 'warning';
      message = `Entre 80 % et 100 % du prévu : ${fmtList(mid)}`;
      detail = 'Aucun maillon planifié n\'est sous 80 % du prévu.';
    } else {
      level = 'success';
      message = 'Tous les maillons planifiés atteignent le prévu';
      detail = 'Forage, déblayage et extraction sont à 100 % du prévu ou plus.';
    }

    const hasActivity = total.forageReal > 0 || total.deblayageReal > 0 || total.extractionReal > 0 || total.foragePlan > 0 || total.deblayagePlan > 0 || total.extractionPlan > 0;

    return {
      totals,
      shifts: SHIFTS.map(s => ({ ...s, ...withRates(shiftDetails[s.key]) })),
      level, message, detail, hasActivity
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alignedDays, chantiers, advances, wagonsTargetForRegister]);

  const t = stats.totals;

  const getAlertBg = (level: 'success' | 'warning' | 'danger' | 'neutral') => {
    // Carte ivoire de l'Espace DT ; la couleur du statut est portée par le titre et le pictogramme.
    if (level === 'danger') return 'kpi-card--bad text-rose-900';
    if (level === 'warning') return 'kpi-card--warn text-amber-900';
    if (level === 'neutral') return 'text-slate-800';
    return 'kpi-card--ok text-emerald-900';
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Lecture de la chaîne */}
      <div className={`kpi-card !p-5 flex-col md:flex-row gap-5 ${getAlertBg(stats.level)}`}>
        <div className="flex items-center gap-4">
          <div className="kpi-card__icon !w-14 !h-14">
            <Zap className={`w-8 h-8 ${
              stats.level === 'danger' ? 'text-rose-600' : stats.level === 'warning' ? 'text-amber-600' : stats.level === 'neutral' ? 'text-slate-500' : 'text-emerald-600'
            }`} />
          </div>
          <div>
            <h4 className="text-xs font-black uppercase tracking-wider block">Bure Imiter Est — chaîne forage, déblayage, extraction</h4>
            <span className="text-sm font-black uppercase block mt-1">{stats.message}</span>
            <p className="text-[10px] text-slate-500 font-medium leading-relaxed max-w-xl mt-1.5">{stats.detail}</p>
          </div>
        </div>
        <p className="text-[9.5px] text-slate-500 font-medium leading-relaxed max-w-xs">
          Le Bure Imiter Est est situé dans le secteur Imiter Est : ses chiffres de forage et de déblayage sont aussi comptés dans Imiter Est. L'extraction est celle du treuillage de la période.
        </p>
      </div>

      {!stats.hasActivity ? (
        <div className="bg-white border border-[#d4af37]/35 rounded-2xl p-10 text-center text-slate-400 font-bold uppercase text-[10px]">
          Aucune activité enregistrée sur le Bure Imiter Est pour cette période.
        </div>
      ) : (
      <>
      {/* Les trois maillons */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 relative">
        
        {/* FORAGE */}
        <div className="kpi-card kpi-card--stack !p-5 !overflow-visible">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
          <div className="absolute -right-3 top-1/2 transform -translate-y-1/2 hidden md:block z-10">
            <ArrowRight className="w-5 h-5 text-slate-300 bg-white border border-[#d4af37]/35 rounded-full p-0.5" />
          </div>
          <div className="mt-1">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2.5 mb-4">
              <span className="text-xs font-black uppercase text-slate-800 flex items-center gap-1.5">
                <Bomb className="w-4 h-4 text-[#b8860b]" /> 1. Forage
              </span>
              <span className={`text-[9px] font-black px-2 py-0.5 rounded border ${rateBadge(t.forageRate)}`}>{rateText(t.forageRate)}</span>
            </div>

            <div className="space-y-4">
              <div className="flex justify-between items-baseline">
                <div>
                  <span className="text-xl font-mono font-black text-slate-800">{toFixedFr(t.forageReal, 1)} m</span>
                  <span className="text-[8.5px] text-slate-400 font-bold uppercase block mt-0.5">Forage réalisé</span>
                </div>
                <div className="text-right">
                  <span className="text-sm font-mono font-bold text-slate-500 block">{toFixedFr(t.foragePlan, 1)} m</span>
                  <span className="text-[8.5px] text-slate-400 font-bold uppercase">Forage prévu</span>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[8px] font-black text-slate-400 uppercase">
                  <span>Réalisation du prévu</span>
                  <span>{rateText(t.forageRate)}</span>
                </div>
                <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                  <div className={`h-full ${rateBar(t.forageRate, 'bg-[#b8860b]')}`} style={{ width: `${Math.min(100, t.forageRate ?? 0)}%` }} />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 font-bold">
                <span className="text-slate-400 text-[8px] uppercase block font-black mb-0.5">Rendement (m / volée)</span>
                <YieldByBar byBar={t.byBar} meterage18={t.m18} rounds18={t.r18} meterage24={t.m24} rounds24={t.r24} size="sm" emptyLabel="—" />
              </div>
            </div>
          </div>
        </div>

        {/* DÉBLAYAGE */}
        <div className="kpi-card kpi-card--stack !p-5 !overflow-visible">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
          <div className="absolute -right-3 top-1/2 transform -translate-y-1/2 hidden md:block z-10">
            <ArrowRight className="w-5 h-5 text-slate-300 bg-white border border-[#d4af37]/35 rounded-full p-0.5" />
          </div>
          <div className="mt-1">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2.5 mb-4">
              <span className="text-xs font-black uppercase text-slate-800 flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-sky-600" /> 2. Déblayage
              </span>
              <span className={`text-[9px] font-black px-2 py-0.5 rounded border ${rateBadge(t.deblayageRate)}`}>{rateText(t.deblayageRate)}</span>
            </div>

            <div className="space-y-4">
              <div className="flex justify-between items-baseline">
                <div>
                  <span className="text-xl font-mono font-black text-slate-800">{toFixedFr(t.deblayageReal, 1)} m³</span>
                  <span className="text-[8.5px] text-slate-400 font-bold uppercase block mt-0.5">Déblayé (estimé)</span>
                </div>
                <div className="text-right">
                  <span className="text-sm font-mono font-bold text-slate-500 block">{toFixedFr(t.deblayagePlan, 1)} m³</span>
                  <span className="text-[8.5px] text-slate-400 font-bold uppercase">Volume prévu</span>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[8px] font-black text-slate-400 uppercase">
                  <span>Réalisation du prévu</span>
                  <span>{rateText(t.deblayageRate)}</span>
                </div>
                <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                  <div className={`h-full ${rateBar(t.deblayageRate, 'bg-sky-500')}`} style={{ width: `${Math.min(100, t.deblayageRate ?? 0)}%` }} />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 font-bold">
                <span className="text-slate-400 text-[8px] uppercase block font-black mb-0.5">Volume moyen par godet</span>
                <span className="text-slate-800 text-[10px]">{t.deblayageYield > 0 ? `${toFixedFr(t.deblayageYield, 2)} m³/godet` : '—'}</span>
              </div>
            </div>
          </div>
        </div>

        {/* EXTRACTION */}
        <div className="kpi-card kpi-card--stack !p-5 !overflow-visible">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
          <div className="mt-1">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2.5 mb-4">
              <span className="text-xs font-black uppercase text-slate-800 flex items-center gap-1.5">
                <Train className="w-4 h-4 text-indigo-600" /> 3. Extraction
              </span>
              <span className={`text-[9px] font-black px-2 py-0.5 rounded border ${rateBadge(t.extractionRate)}`}>{rateText(t.extractionRate)}</span>
            </div>

            <div className="space-y-4">
              <div className="flex justify-between items-baseline">
                <div>
                  <span className="text-xl font-mono font-black text-slate-800">{t.extractionReal} wagons</span>
                  <span className="text-[8.5px] text-slate-400 font-bold uppercase block mt-0.5">Wagons extraits</span>
                </div>
                <div className="text-right">
                  <span className="text-sm font-mono font-bold text-slate-500 block">{t.extractionPlan} wagons</span>
                  <span className="text-[8.5px] text-slate-400 font-bold uppercase">Wagons prévus</span>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[8px] font-black text-slate-400 uppercase">
                  <span>Réalisation du prévu</span>
                  <span>{rateText(t.extractionRate)}</span>
                </div>
                <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                  <div className={`h-full ${rateBar(t.extractionRate, 'bg-indigo-500')}`} style={{ width: `${Math.min(100, t.extractionRate ?? 0)}%` }} />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 font-bold">
                <span className="text-slate-400 text-[8px] uppercase block font-black mb-0.5">Tonnage extrait (1 wagon = 1 t)</span>
                <span className="text-slate-800 text-[10px]">{toFixedFr(t.tonnage, 0)} t</span>
              </div>
            </div>
          </div>
        </div>

      </div>

      {/* Détail par poste */}
      <div className="bg-[#FFFEFA] border border-[#E8E4DA] p-5 rounded-2xl space-y-6 relative overflow-hidden shadow-2xs">
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
        <div className="border-b border-slate-200 pb-3 mt-1">
          <h4 className="text-[11.5px] font-black uppercase text-slate-800">Détail par poste</h4>
          <p className="text-[10px] text-slate-500 font-medium">Forage, déblayage et extraction du Bure Imiter Est pour chaque poste de travail</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {stats.shifts.map(sh => (
            <div key={sh.key} className="bg-white border border-[#d4af37]/35 p-5 rounded-xl space-y-4 shadow-3xs flex flex-col justify-between relative overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
              <div className="mt-1">
                <div className="flex justify-between items-center border-b border-slate-100 pb-2 mb-3">
                  <span className="text-[10px] font-black uppercase text-slate-800 block">{sh.label}</span>
                </div>

                <div className="space-y-3.5 border-b border-slate-100 pb-3.5 mb-3.5">
                  <div className="space-y-1">
                    <div className="flex justify-between text-[8px] font-black text-slate-400 uppercase">
                      <span>Forage : {toFixedFr(sh.forageReal, 1)} m / {toFixedFr(sh.foragePlan, 1)} m</span>
                      <span>{rateText(sh.forageRate)}</span>
                    </div>
                    <div className="w-full bg-slate-100 h-1 rounded-full overflow-hidden">
                      <div className={`h-full ${rateBar(sh.forageRate, 'bg-[#b8860b]')}`} style={{ width: `${Math.min(100, sh.forageRate ?? 0)}%` }} />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[8px] font-black text-slate-400 uppercase">
                      <span>Déblayage : {toFixedFr(sh.deblayageReal, 0)} m³ / {toFixedFr(sh.deblayagePlan, 0)} m³</span>
                      <span>{rateText(sh.deblayageRate)}</span>
                    </div>
                    <div className="w-full bg-slate-100 h-1 rounded-full overflow-hidden">
                      <div className={`h-full ${rateBar(sh.deblayageRate, 'bg-sky-500')}`} style={{ width: `${Math.min(100, sh.deblayageRate ?? 0)}%` }} />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[8px] font-black text-slate-400 uppercase">
                      <span>Extraction : {sh.extractionReal} / {sh.extractionPlan} wagons</span>
                      <span>{rateText(sh.extractionRate)}</span>
                    </div>
                    <div className="w-full bg-slate-100 h-1 rounded-full overflow-hidden">
                      <div className={`h-full ${rateBar(sh.extractionRate, 'bg-indigo-500')}`} style={{ width: `${Math.min(100, sh.extractionRate ?? 0)}%` }} />
                    </div>
                  </div>
                </div>

                <div className="space-y-2 text-[10px] font-semibold text-slate-700">
                  <div className="flex justify-between items-center">
                    <span className="text-slate-400 font-bold text-[8.5px] uppercase">Rendement forage :</span>
                    <span className="font-mono text-slate-800 font-black">
                      <YieldByBar byBar={sh.byBar} meterage18={sh.m18} rounds18={sh.r18} meterage24={sh.m24} rounds24={sh.r24} size="sm" layout="row" showCount={false} emptyLabel="—" />
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-400 font-bold text-[8.5px] uppercase">Volume par godet :</span>
                    <span className="font-mono text-slate-800 font-black">
                      {sh.deblayageYield > 0 ? `${toFixedFr(sh.deblayageYield, 2)} m³/godet` : '—'}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-400 font-bold text-[8.5px] uppercase">Tonnage extrait :</span>
                    <span className="font-mono text-slate-800 font-black">
                      {toFixedFr(sh.tonnage, 0)} t
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
      </>
      )}
    </div>
  );
};
