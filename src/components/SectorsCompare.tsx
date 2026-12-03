import React, { useMemo } from 'react';
import { YieldByBar } from './YieldByBar';
import { 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  Legend
} from 'recharts';
import { 
  TrendingUp, 
  Layers, 
  Flame, 
  Zap
} from 'lucide-react';
import { toFixedFr, axisTickFr, fmtNum } from '../lib/formatNumber';
import type { AdvanceSettings } from '../lib/plannedMeterage';
import { computeSectorAggregates } from '../lib/sectorAggregates';
import { buildAlignedDays, type AlignedDay } from '../lib/alignedDays';
import { serverNow, serverMiningDayStr } from '../lib/serverClock';
import { format } from 'date-fns';

interface SectorsCompareProps {
  allProductionDocs: any[];
  allPlanningSheets: any[];
  chantiers: any[];
  reportType: 'day' | 'month';
  filterDate: string;
  filterMonth: string;
  /** Jours d'analyse calculés par le tableau de bord (même règle partout : période de clôture, passé seulement). */
  alignedDays?: AlignedDay[];
  /** Avancées 1,8 m / 2,4 m de l'Administration (pour recalculer un prévu absent). */
  advances?: AdvanceSettings | null;
  /** Conservé pour compatibilité avec l'appelant (non utilisé ici). */
  employees?: any[];
}

const rateBadge = (rate: number | null): string =>
  rate === null ? 'bg-slate-50 text-slate-500 border-slate-200'
    : rate >= 100 ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
    : rate >= 80 ? 'bg-amber-50 text-amber-800 border-amber-200'
    : 'bg-rose-50 text-rose-800 border-rose-200';
const rateText = (rate: number | null): string => (rate === null ? 'sans prévu' : `${rate.toFixed(0)}%`);

export const SectorsCompare: React.FC<SectorsCompareProps> = ({
  allProductionDocs,
  allPlanningSheets,
  chantiers,
  reportType,
  filterDate,
  filterMonth,
  alignedDays: alignedDaysProp,
  advances
}) => {

  // Jours d'analyse : fournis par le tableau de bord, sinon calculés avec la même règle
  const alignedDays: AlignedDay[] = useMemo(
    () => alignedDaysProp ?? buildAlignedDays({
      reportType, filterDate, filterMonth,
      productionDocs: allProductionDocs, planningSheets: allPlanningSheets,
      todayStr: serverMiningDayStr()
    }),
    [alignedDaysProp, reportType, filterDate, filterMonth, allProductionDocs, allPlanningSheets]
  );

  // Totaux par secteur (Bure Imiter Est compté dans Imiter Est + suivi à part) — règle partagée avec les Classements
  const { sectors: compareData, bure: bureFocus } = useMemo(
    () => computeSectorAggregates(alignedDays, chantiers, advances),
    [alignedDays, chantiers, advances]
  );

  // Couleurs par secteur
  const getSectorStyle = (name: string) => {
    switch(name) {
      case 'Imiter 1': return { color: '#0ea5e9' };
      case 'Imiter 2': return { color: '#ef4444' };
      default: return { color: '#14b8a6' };
    }
  };

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-white border border-slate-200 p-3 rounded-xl shadow-lg text-[10.5px]">
          <p className="font-black uppercase text-slate-800 border-b border-slate-100 pb-1 mb-1.5">{label}</p>
          {payload.map((item: any, i: number) => (
            <div key={i} className="flex items-center justify-between gap-4 py-0.5">
              <span className="text-slate-500 font-bold flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: item.color }} />
                {item.name} :
              </span>
              <span className="font-black font-mono text-slate-900">{toFixedFr(Number(item.value), 1)} {(item.unit || '').trim()}</span>
            </div>
          ))}
        </div>
      );
    }
    return null;
  };

  // Leader du forage / du déblayage / meilleur rendement de tir (parmi les secteurs qui ont produit)
  const topDriller = [...compareData].sort((a, b) => b.realMet - a.realMet)[0];
  const topMover = [...compareData].sort((a, b) => b.realVol - a.realVol)[0];
  const topYield18 = [...compareData].filter(s => s.r18 > 0).sort((a, b) => (b.m18 / b.r18) - (a.m18 / a.r18))[0];
  const topYield24 = [...compareData].filter(s => s.r24 > 0).sort((a, b) => (b.m24 / b.r24) - (a.m24 / a.r24))[0];

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Banner / Explanation */}
      <div className="kpi-card !p-5 flex-col md:flex-row gap-5">
        <div className="flex items-start gap-4 max-w-2xl">
          <span className="kpi-card__icon" aria-hidden="true"><Layers /></span>
          <div className="space-y-1.5">
          <h2 className="kpi-card__label !text-[11px]">
            Comparaison des secteurs
          </h2>
          <p className="text-[11.5px] text-slate-600 leading-relaxed">
            Avancement, déblayage, rendement des tirs et explosifs des trois secteurs : <strong className="text-slate-800">Imiter 1, Imiter 2 et Imiter Est</strong>. Le Bure Imiter Est est compté dans Imiter Est et suivi à part (« dont Bure Imiter Est »).
          </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 justify-center">
          <span className="px-2.5 py-1 text-[8.5px] font-black uppercase rounded-lg border border-sky-200 bg-sky-50 text-sky-700">Imiter 1</span>
          <span className="px-2.5 py-1 text-[8.5px] font-black uppercase rounded-lg border border-rose-200 bg-rose-50 text-rose-700">Imiter 2</span>
          <span className="px-2.5 py-1 text-[8.5px] font-black uppercase rounded-lg border border-teal-200 bg-teal-50 text-teal-700">Imiter Est (Bure inclus)</span>
        </div>
      </div>

      {/* Highlights / Podiums */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Top Forage */}
        <div className="kpi-card !justify-start gap-4 !pr-16">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
          <div className="kpi-card__icon">
            <TrendingUp />
          </div>
          <div>
            <span className="kpi-card__label">Premier au forage</span>
            <span className="text-xs font-black text-slate-800 uppercase block">{topDriller?.realMet > 0 ? topDriller.name : '—'}</span>
            <span className="text-[11px] font-mono font-black text-[#9C7A2B]">{toFixedFr(topDriller?.realMet || 0, 1)} m <span className="text-[8px] text-slate-400 font-bold">({topDriller?.metSuccessRate === null || topDriller?.metSuccessRate === undefined ? 'sans prévu' : `${topDriller.metSuccessRate.toFixed(0)}% de l'objectif`})</span></span>
          </div>
        </div>

        {/* Top Volumétrie */}
        <div className="kpi-card !justify-start gap-4 !pr-16">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
          <div className="kpi-card__icon">
            <Layers />
          </div>
          <div>
            <span className="kpi-card__label">Premier au déblayage</span>
            <span className="text-xs font-black text-slate-800 uppercase block">{topMover?.realVol > 0 ? topMover.name : '—'}</span>
            <span className="text-[11px] font-mono font-black text-[#9C7A2B]">{toFixedFr(topMover?.realVol || 0, 1)} m³ <span className="text-[8px] text-slate-400 font-bold">({topMover?.volSuccessRate === null || topMover?.volSuccessRate === undefined ? 'sans prévu' : `${topMover.volSuccessRate.toFixed(0)}% de l'objectif`})</span></span>
          </div>
        </div>

        {/* Top Blasting Yield */}
        <div className="kpi-card !justify-start gap-4 !pr-16">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
          <div className="kpi-card__icon">
            <Zap />
          </div>
          <div>
            <span className="kpi-card__label">Meilleur rendement de tir</span>
            {!topYield18 && !topYield24 && (
              <span className="text-xs font-black text-slate-800 uppercase block">—</span>
            )}
            {topYield18 && (
              <span className="text-[10.5px] font-black text-slate-800 uppercase block">
                Barre 1,8 m : {topYield18.name} <span className="font-mono text-[#9C7A2B]">{toFixedFr(topYield18.m18 / topYield18.r18, 2)} m/volée</span>
              </span>
            )}
            {topYield24 && (
              <span className="text-[10.5px] font-black text-slate-800 uppercase block">
                Barre 2,4 m : {topYield24.name} <span className="font-mono text-[#9C7A2B]">{toFixedFr(topYield24.m24 / topYield24.r24, 2)} m/volée</span>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Les trois graphiques côte à côte */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Chart 1: Drilling Progress Real vs Target */}
        <div className="bg-white border border-[#d4af37]/35 rounded-2xl p-5 space-y-3 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
          <h3 className="text-xs font-black uppercase text-slate-800 mt-1">Forage : réalisé et prévu (m)</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={compareData} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="name" tick={{ fontSize: 9, fontWeight: 900 }} stroke="#94a3b8" />
                <YAxis tick={{ fontSize: 9, fontFamily: 'monospace' }} stroke="#94a3b8" tickFormatter={axisTickFr} />
                <Tooltip content={<CustomTooltip />} />
                <Legend wrapperStyle={{ fontSize: 9, fontWeight: 'bold', textTransform: 'uppercase' }} />
                <Bar name="Mètres réalisés" dataKey="realMet" fill="#b8860b" radius={[4, 4, 0, 0]} unit=" m" />
                <Bar name="Mètres prévus" dataKey="planMet" fill="#E6DCC0" radius={[4, 4, 0, 0]} unit=" m" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Volumetric Rock Moving */}
        <div className="bg-white border border-[#d4af37]/35 rounded-2xl p-5 space-y-3 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
          <h3 className="text-xs font-black uppercase text-slate-800 mt-1">Déblayage : réalisé et prévu (m³)</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={compareData} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="name" tick={{ fontSize: 9, fontWeight: 900 }} stroke="#94a3b8" />
                <YAxis tick={{ fontSize: 9, fontFamily: 'monospace' }} stroke="#94a3b8" tickFormatter={axisTickFr} />
                <Tooltip content={<CustomTooltip />} />
                <Legend wrapperStyle={{ fontSize: 9, fontWeight: 'bold', textTransform: 'uppercase' }} />
                <Bar name="Volume réalisé" dataKey="realVol" fill="#0E2A38" radius={[4, 4, 0, 0]} unit=" m³" />
                <Bar name="Volume prévu" dataKey="planVol" fill="#E6DCC0" radius={[4, 4, 0, 0]} unit=" m³" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        {/* Specific Explosive consumption per meter */}
        <div className="bg-white border border-[#d4af37]/35 rounded-2xl p-5 space-y-4 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
          <div className="flex justify-between items-center mt-1">
            <h3 className="text-xs font-black uppercase text-slate-800 flex items-center gap-1.5">
              <Flame className="w-4 h-4 text-[#B8860B]" />
              ANFO par mètre foré (kg/m)
            </h3>
          </div>
          <p className="text-[10px] text-slate-500 font-semibold leading-none">
            ANFO seul rapporté aux mètres forés (Tovex et amorces sont comptés à part).
          </p>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={compareData} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="name" tick={{ fontSize: 9, fontWeight: 900 }} stroke="#94a3b8" />
                <YAxis tick={{ fontSize: 9, fontFamily: 'monospace' }} stroke="#94a3b8" tickFormatter={axisTickFr} />
                <Tooltip content={<CustomTooltip />} />
                <Bar name="ANFO" dataKey="specificAnfo" fill="#B8860B" radius={[4, 4, 0, 0]} unit=" kg/m" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Main Comparison Master Matrix Grid */}
      <div className="bg-white border border-[#d4af37]/35 rounded-2xl p-5 space-y-4 relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
        <h3 className="text-xs font-black uppercase text-slate-800 mt-1">Tableau de comparaison des secteurs</h3>
        <div className="overflow-x-auto border border-slate-100 rounded-xl">
          <table className="w-full text-left border-collapse text-[10.5px]">
            <thead>
              <tr className="bg-[#FFF8E1] border-b border-[#E9D49A] text-[#7C6A3E] uppercase text-[9px] font-black tracking-wider">
                <th className="p-3">Secteur</th>
                <th className="p-3 text-center">Avancement réalisé (m)</th>
                <th className="p-3 text-center">Forage prévu (m)</th>
                <th className="p-3 text-center">Réalisation du forage</th>
                <th className="p-3 text-center">Volées tirées</th>
                <th className="p-3 text-center">Rendement (m / volée)</th>
                <th className="p-3 text-center">Déblayage réalisé (m³)</th>
                <th className="p-3 text-center">Déblayage prévu (m³)</th>
                <th className="p-3 text-center">Réalisation du déblayage</th>
                <th className="p-3 text-center">ANFO (kg)</th>
                <th className="p-3 text-center">ANFO (kg/m)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {compareData.map((s) => {
                const style = getSectorStyle(s.name);
                return (
                  <tr key={s.name} className="hover:bg-slate-50/50">
                    <td className="p-3 font-black uppercase text-slate-700">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: style.color }} />
                        {s.name === 'Imiter Est' ? 'Imiter Est (Bure inclus)' : s.name}
                      </div>
                    </td>
                    <td className="p-3 text-center font-mono font-black text-slate-800">{toFixedFr(s.realMet, 1)} m</td>
                    <td className="p-3 text-center font-mono text-slate-400">{toFixedFr(s.planMet, 1)} m</td>
                    <td className="p-3 text-center">
                      <span className={`px-2 py-0.5 text-[8.5px] font-black rounded-lg border ${rateBadge(s.metSuccessRate)}`}>
                        {rateText(s.metSuccessRate)}
                      </span>
                    </td>
                    <td className="p-3 text-center font-mono text-slate-600">{s.realRounds}</td>
                    <td className="p-3 text-center">
                      <YieldByBar byBar={s.byBar} meterage18={s.m18} rounds18={s.r18} meterage24={s.m24} rounds24={s.r24} size="sm" showCount={false} />
                    </td>
                    <td className="p-3 text-center font-mono font-black text-slate-800">{fmtNum(s.realVol, 1)} m³</td>
                    <td className="p-3 text-center font-mono text-slate-400">{toFixedFr(s.planVol, 1)} m³</td>
                    <td className="p-3 text-center">
                      <span className={`px-2 py-0.5 text-[8.5px] font-black rounded-lg border ${rateBadge(s.volSuccessRate)}`}>
                        {rateText(s.volSuccessRate)}
                      </span>
                    </td>
                    <td className="p-3 text-center font-mono text-slate-500">{fmtNum(s.anfoTotal, 0)} kg</td>
                    <td className="p-3 text-center font-mono font-bold text-[#9C7A2B]">{s.specificAnfo > 0 ? `${toFixedFr(s.specificAnfo, 1)} kg/m` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-[9.5px] font-bold text-slate-500">
          dont Bure Imiter Est : <span className="font-mono text-slate-800">{toFixedFr(bureFocus.realMet, 1)} m</span> forés sur <span className="font-mono text-slate-800">{toFixedFr(bureFocus.planMet, 1)} m</span> prévus ({rateText(bureFocus.metSuccessRate)}), <span className="font-mono text-slate-800">{toFixedFr(bureFocus.realVol, 1)} m³</span> déblayés sur <span className="font-mono text-slate-800">{toFixedFr(bureFocus.planVol, 1)} m³</span> prévus ({rateText(bureFocus.volSuccessRate)}).
        </p>
      </div>
    </div>
  );
};
