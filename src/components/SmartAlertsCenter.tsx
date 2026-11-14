import React, { useState, useMemo } from 'react';
import { format } from 'date-fns';
import { generateOperationalAlerts, type AlertItem } from '../lib/operationalAlerts';
import { serverNow } from '../lib/serverClock';
import { isSealedRegister } from '../lib/registerStatus';
import {
  ShieldAlert,
  AlertOctagon,
  AlertTriangle,
  Info,
  CheckCircle2
} from 'lucide-react';

interface SmartAlertsCenterProps {
  allProductionDocs: any[];
  allPlanningSheets: any[];
  chantiers?: any[];
  /** Conservés pour les anciens appels (Espace DT) : le moteur d'alertes n'en a plus besoin. */
  employees?: any[];
  engines?: any[];
  /** Alertes déjà calculées par l'Analyse (sur la période choisie ou tout l'historique). Sans elles, calcul sur tous les registres scellés. */
  smartExecutiveAlerts?: AlertItem[];
  /** Texte du périmètre affiché sous le titre, ex. « Octobre 2026 ». */
  scopeLabel?: string;
  /** Sélecteur de périmètre fourni par l'Analyse (période choisie / tout l'historique). */
  scopeControl?: React.ReactNode;
}

export const SmartAlertsCenter: React.FC<SmartAlertsCenterProps> = ({
  allProductionDocs,
  allPlanningSheets,
  chantiers = [],
  smartExecutiveAlerts,
  scopeLabel,
  scopeControl
}) => {
  const [severityFilter, setSeverityFilter] = useState<'all' | 'red' | 'amber' | 'blue'>('all');

  // Alertes : celles du tableau de bord quand il les fournit (périmètre choisi), sinon calcul sur tous les registres scellés
  const generatedAlerts = useMemo(() => {
    if (smartExecutiveAlerts) return smartExecutiveAlerts;
    // Alertes = registres SCELLÉS uniquement (jamais un brouillon)
    return generateOperationalAlerts({
      sealedDocs: allProductionDocs.filter(isSealedRegister),
      planningSheets: allPlanningSheets,
      chantiers,
      todayStr: format(new Date(serverNow()), 'yyyy-MM-dd')
    });
  }, [allProductionDocs, allPlanningSheets, chantiers, smartExecutiveAlerts]);

  const filteredAlerts = useMemo(() => {
    if (severityFilter === 'all') return generatedAlerts;
    return generatedAlerts.filter(a => a.type === severityFilter);
  }, [generatedAlerts, severityFilter]);

  const statsCount = useMemo(() => {
    return {
      total: generatedAlerts.length,
      red: generatedAlerts.filter(a => a.type === 'red').length,
      amber: generatedAlerts.filter(a => a.type === 'amber').length,
      blue: generatedAlerts.filter(a => a.type === 'blue').length
    };
  }, [generatedAlerts]);

  return (
    <div className="space-y-6 animate-fade-in text-slate-800">
      {/* Filters bar */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-slate-900 text-white p-5 rounded-2xl border border-[#d4af37]/35 relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
        <div className="flex items-center gap-3 mt-1">
          <ShieldAlert className="w-8 h-8 text-rose-500 animate-pulse shrink-0" />
          <div>
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-300">Centre d'Alertes</h3>
            <span className="text-sm font-black text-white block mt-0.5">{statsCount.total} alerte{statsCount.total > 1 ? 's' : ''} détectée{statsCount.total > 1 ? 's' : ''}</span>
            {scopeLabel && <span className="text-[9px] font-bold uppercase text-slate-400 block mt-0.5">{scopeLabel}</span>}
          </div>
        </div>

        {scopeControl && <div className="mt-1">{scopeControl}</div>}

        {/* Severity toggles */}
        <div className="flex gap-1.5 flex-wrap mt-1">
          <button
            onClick={() => setSeverityFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-[9.5px] font-black uppercase transition-all cursor-pointer ${
              severityFilter === 'all' ? 'bg-white text-slate-900 font-extrabold' : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            Tous ({statsCount.total})
          </button>
          <button
            onClick={() => setSeverityFilter('red')}
            className={`px-3 py-1.5 rounded-lg text-[9.5px] font-black uppercase transition-all cursor-pointer flex items-center gap-1.5 ${
              severityFilter === 'red' ? 'bg-rose-600 text-white' : 'bg-slate-800 text-rose-400 hover:bg-slate-700/60'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-ping" />
            Critique ({statsCount.red})
          </button>
          <button
            onClick={() => setSeverityFilter('amber')}
            className={`px-3 py-1.5 rounded-lg text-[9.5px] font-black uppercase transition-all cursor-pointer flex items-center gap-1.5 ${
              severityFilter === 'amber' ? 'bg-amber-500 text-slate-900' : 'bg-slate-800 text-amber-400 hover:bg-slate-700/60'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
            Attention ({statsCount.amber})
          </button>
          <button
            onClick={() => setSeverityFilter('blue')}
            className={`px-3 py-1.5 rounded-lg text-[9.5px] font-black uppercase transition-all cursor-pointer flex items-center gap-1.5 ${
              severityFilter === 'blue' ? 'bg-sky-600 text-white' : 'bg-slate-800 text-sky-400 hover:bg-slate-700/60'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
            Info ({statsCount.blue})
          </button>
        </div>
      </div>

      {/* Grid of active alerts */}
      <div className="grid grid-cols-1 gap-4">
        {filteredAlerts.map(alert => {
          const typeStyle = 
            alert.type === 'red' ? { bg: 'bg-rose-50/50 border-rose-200/60', text: 'text-rose-900', icon: <AlertOctagon className="w-5 h-5 text-rose-600" /> } :
            alert.type === 'amber' ? { bg: 'bg-amber-50/50 border-amber-200/60', text: 'text-amber-950', icon: <AlertTriangle className="w-5 h-5 text-amber-600" /> } :
            { bg: 'bg-sky-50/50 border-sky-200/60', text: 'text-sky-950', icon: <Info className="w-5 h-5 text-sky-600" /> };

          return (
            <div 
              key={alert.id} 
              className={`flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border border-[#d4af37]/35 p-4.5 rounded-xl transition-all hover:translate-x-1 relative overflow-hidden ${typeStyle.bg} ${typeStyle.text}`}
            >
              <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
              <div className="flex items-start gap-3 mt-1">
                <div className="mt-0.5 shrink-0">{typeStyle.icon}</div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10.5px] font-black uppercase tracking-wider">{alert.title}</span>
                    <span className="text-[7.5px] font-bold uppercase bg-white/75 px-1.5 py-0.2 border rounded-md">{alert.category}</span>
                  </div>
                  <p className="text-[10px] text-slate-600 font-medium leading-relaxed max-w-3xl mt-1.5">{alert.message}</p>
                </div>
              </div>

              {/* Statistics deviations block */}
              <div className="flex sm:flex-col gap-4 sm:gap-1 text-right items-end justify-between w-full sm:w-auto border-t sm:border-t-0 border-slate-200/60 pt-2 sm:pt-0 shrink-0 font-mono mt-1">
                <div>
                  <span className="text-[8px] text-slate-400 font-bold uppercase block">Mesure de l'écart</span>
                  <span className="text-xs font-black text-slate-800">{alert.metric}</span>
                </div>
                {alert.deviation && (
                  <div>
                    <span className="text-[8.5px] font-black bg-slate-900 text-white px-2 py-0.5 rounded-md">
                      {alert.deviation}
                    </span>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {filteredAlerts.length === 0 && (
          <div className="text-center py-12 border border-slate-100 bg-slate-50/50 rounded-2xl">
            <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-3" />
            <h4 className="text-xs font-black uppercase text-slate-700">Aucune alerte</h4>
            <p className="text-[10px] text-slate-400 uppercase font-bold mt-1">Aucun écart détecté dans les registres scellés.</p>
          </div>
        )}
      </div>
    </div>
  );
};
