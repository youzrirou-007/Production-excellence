import React from 'react';
import { 
  X, 
  Calendar, 
  Clock, 
  Target, 
  Flame, 
  TrendingUp, 
  CheckCircle, 
  AlertTriangle,
  Layers, 
  User, 
  ShieldCheck,
  Zap
} from 'lucide-react';
import { YieldByBar } from '../../components/YieldByBar';

export interface VoleeRecord {
  id: string;
  date: string;
  shift: string;
  barType: '1.8m' | '2.4m';
  realMeterage: number;
  realRounds: number;
  minerName: string;
  chiefName: string;
  anfo: number;
  tovex: number;
  ammorces: number;
  remarks?: string;
  status?: string;
  plannedMeterage?: number;
  /** Volée marquée « ratée » dans Production : ce n'est PAS une volée réalisée (0 volée, 0 m). */
  isRatee?: boolean;
}

interface ChantierVoleeStats {
  totalRounds: number;
  rounds18m: number;
  rounds24m: number;
  meterage18m: number;
  meterage24m: number;
  totalMeterage: number;
  totalAnfo: number;
  totalTovex: number;
  totalAmorces: number;
  estimatedRoundsLeft: number;
}

interface ChantierVoleeModalProps {
  isOpen: boolean;
  onClose: () => void;
  chantier: {
    id: string;
    name: string;
    sector: string;
    galleryType: '9m2' | '12m2';
    plannedTotalMeterage: number;
    status: string;
  };
  stats: ChantierVoleeStats;
  records: VoleeRecord[];
}

export const ChantierVoleeModal: React.FC<ChantierVoleeModalProps> = ({
  isOpen,
  onClose,
  chantier,
  stats,
  records
}) => {
  if (!isOpen) return null;

  const progressPercent = Math.min((stats.totalMeterage / chantier.plannedTotalMeterage) * 100, 100) || 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-md overflow-y-auto">
      <div 
        className="bg-white border border-slate-200 rounded-3xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200"
        role="dialog"
        aria-modal="true"
      >
        {/* Modal Header */}
        <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-950 p-6 text-white flex items-start justify-between relative border-b border-amber-500/30">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="bg-amber-500 text-slate-950 text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full tracking-wider">
                Registre Fond SMI
              </span>
              <span className="text-slate-300 text-xs font-semibold uppercase">
                {chantier.sector} • Section {chantier.galleryType === '9m2' ? '9 m²' : '12 m²'}
              </span>
            </div>
            <h3 className="text-2xl font-black uppercase tracking-tight text-white flex items-center gap-3">
              📍 {chantier.name}
            </h3>
            <p className="text-xs text-slate-300">
              Historique complet des volées de tir issues directement du registre journalier.
            </p>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition-all cursor-pointer"
            title="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 bg-slate-50/50">
          
          {/* Top Progress & Metrics Grid */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
            
            {/* Total Volées Card */}
            <div className="bg-white p-4 rounded-2xl border-2 border-amber-500/30 shadow-sm space-y-1 relative overflow-hidden">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Total Volées</span>
                <Flame className="w-4 h-4 text-amber-500" />
              </div>
              <div className="text-2xl font-black text-slate-900 font-mono">
                {stats.totalRounds} <span className="text-xs font-bold text-slate-400">tirs</span>
              </div>
              <div className="flex gap-2 text-[10px] font-bold text-slate-500 pt-1 border-t border-slate-100">
                <span className="text-blue-600 font-black">{stats.rounds18m} × 1.8m</span>
                <span>•</span>
                <span className="text-emerald-600 font-black">{stats.rounds24m} × 2.4m</span>
              </div>
            </div>

            {/* Rendement Moyen Card */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-1">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Rendement Moyen</span>
                <TrendingUp className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="text-2xl font-black text-emerald-600 font-mono">
                <YieldByBar meterage18={stats.meterage18m} rounds18={stats.rounds18m} meterage24={stats.meterage24m} rounds24={stats.rounds24m} size="lg" layout="row" />
              </div>
              <p className="text-[10px] text-slate-400 font-semibold pt-1 border-t border-slate-100">
                Moyenne réelle constatée
              </p>
            </div>

            {/* Métrage Réalisé vs Prévu */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-1">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Métrage Avancé</span>
                <Target className="w-4 h-4 text-sky-500" />
              </div>
              <div className="text-2xl font-black text-slate-900 font-mono">
                {Number(stats.totalMeterage.toFixed(1))} <span className="text-xs font-bold text-slate-400">/ {chantier.plannedTotalMeterage}m</span>
              </div>
              <p className="text-[10px] text-sky-600 font-bold pt-1 border-t border-slate-100">
                {progressPercent.toFixed(1)}% Réalisé
              </p>
            </div>

            {/* Volées Restantes Intelligentes */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-1">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Volées Restantes</span>
                <Clock className="w-4 h-4 text-amber-500" />
              </div>
              <div className="text-2xl font-black text-amber-600 font-mono">
                ~{stats.estimatedRoundsLeft} <span className="text-xs font-bold text-slate-400">volées</span>
              </div>
              <p className="text-[10px] text-slate-400 font-semibold pt-1 border-t border-slate-100">
                Reste {Math.max(0, chantier.plannedTotalMeterage - stats.totalMeterage).toFixed(1)}m
              </p>
            </div>

          </div>

          {/* Explosives Consumption Summary */}
          <div className="bg-gradient-to-r from-amber-500/10 via-yellow-500/10 to-amber-600/10 p-4 rounded-2xl border border-amber-200 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center font-bold shadow-sm">
                <Zap className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-xs font-black uppercase text-slate-900 tracking-wider">Consommation Totale Explosifs</h4>
                <p className="text-[11px] text-slate-600">Cumul des explosifs tirés sur ce chantier d'après le registre journalier</p>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="bg-white px-3 py-1.5 rounded-xl border border-amber-200 text-center">
                <span className="text-[9px] font-bold text-slate-400 uppercase block">ANFO (Nylate)</span>
                <span className="text-sm font-black text-amber-700 font-mono">{stats.totalAnfo.toFixed(1)} kg</span>
              </div>
              <div className="bg-white px-3 py-1.5 rounded-xl border border-amber-200 text-center">
                <span className="text-[9px] font-bold text-slate-400 uppercase block">TOVEX</span>
                <span className="text-sm font-black text-rose-600 font-mono">{stats.totalTovex} cart.</span>
              </div>
              <div className="bg-white px-3 py-1.5 rounded-xl border border-amber-200 text-center">
                <span className="text-[9px] font-bold text-slate-400 uppercase block">Détonateurs</span>
                <span className="text-sm font-black text-slate-800 font-mono">{stats.totalAmorces} u</span>
              </div>
            </div>
          </div>

          {/* Table of Records */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm space-y-3">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h4 className="text-sm font-black uppercase text-slate-900 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-slate-500" />
                Journal Chronologique des Tirs ({records.length})
              </h4>
              <span className="text-[10px] text-slate-400 font-bold uppercase">
                Trié du plus récent au plus ancien
              </span>
            </div>

            {records.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <ShieldCheck className="w-10 h-10 text-slate-300 mx-auto" />
                <p className="text-xs font-bold text-slate-600 uppercase">Aucun tir enregistré pour ce chantier</p>
                <p className="text-[11px] text-slate-400 max-w-sm mx-auto">
                  Les tirs apparaîtront automatiquement dès qu'ils seront validés dans le registre journalier / production.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[360px]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-100/80 text-[10px] font-black uppercase text-slate-600 tracking-wider sticky top-0 border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Date & Poste</th>
                      <th className="py-2.5 px-3">Équipe / Boutefeu</th>
                      <th className="py-2.5 px-3 text-center">Type Barre</th>
                      <th className="py-2.5 px-3 text-center">Volées</th>
                      <th className="py-2.5 px-3 text-right">Avancement</th>
                      <th className="py-2.5 px-3 text-center">Explosifs (ANFO / TOVEX)</th>
                      <th className="py-2.5 px-3 text-center">Statut</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {records.map((r, i) => (
                      <tr key={r.id || i} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-2.5 px-3 font-semibold text-slate-900">
                          <div>{r.date}</div>
                          <span className="text-[10px] text-slate-500 font-bold uppercase">{r.shift}</span>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-slate-800">{r.minerName || 'Non assigné'}</div>
                          {r.chiefName && (
                            <span className="text-[10px] text-slate-400">Chef : {r.chiefName}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase border ${
                            r.barType === '2.4m' 
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                              : 'bg-blue-50 text-blue-700 border-blue-200'
                          }`}>
                            Barre {r.barType}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center font-bold font-mono">
                          {r.realRounds}
                        </td>
                        <td className="py-2.5 px-3 text-right font-black font-mono text-emerald-700">
                          +{r.realMeterage.toFixed(2)} m
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono text-slate-600">
                          <span className="font-bold text-amber-700">{r.anfo || 0} kg</span>
                          <span className="text-slate-300 mx-1.5">/</span>
                          <span className="font-bold text-rose-600">{r.tovex || 0} cart.</span>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {r.isRatee ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-md">
                              Volée ratée
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                              <CheckCircle className="w-3 h-3 text-emerald-600" />
                              {r.status || 'Conforme'}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

        </div>

        {/* Modal Footer */}
        <div className="p-4 bg-white border-t border-slate-200 flex items-center justify-between">
          <div className="text-xs text-slate-500 font-medium">
            Données synchronisées en temps réel avec le Registre Journalier SMI.
          </div>
          <button
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-slate-900 text-white font-bold text-xs uppercase hover:bg-slate-800 transition-all cursor-pointer shadow-md"
          >
            Fermer
          </button>
        </div>

      </div>
    </div>
  );
};
