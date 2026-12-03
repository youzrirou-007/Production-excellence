import React, { useEffect, useRef } from 'react';
import { chantierSection, sectionLabel, type SectionM2 } from '../../lib/operationTypes';
import { X, Calendar, Clock, Target, Flame, TrendingUp, CheckCircle, AlertTriangle, ShieldCheck, Zap, MapPin } from 'lucide-react';
import { YieldByBar } from '../../components/YieldByBar';
import { fmtNum, fmtKg, fmtTovexKg, toFixedFr } from '../../lib/formatNumber';
import { barLabelOf } from '../../lib/yieldClassification';
import type { AdvanceType, BarTotalsMap, BarType, TypeTotals } from '../../lib/operationTypes';
import { barsIn, typesIn } from '../../lib/operationTypes';

export interface VoleeRecord {
  id: string;
  date: string;
  shift: string;
  /** Barre de la volée (`null` si non saisie : jamais devinée). */
  barType: BarType | null;
  /** Type d'avancement de la ligne. */
  advanceType?: AdvanceType;
  realMeterage: number;
  realRounds: number;
  /** Noms tels que saisis dans le registre (vides si non renseignés — jamais de nom inventé). */
  minerName: string;
  minerMatricule?: string;
  assistantName?: string;
  chiefName: string;
  anfo: number;
  /** TOVEX en kg (cartouche = 0,1 kg), comme dans le registre. */
  tovex: number;
  amorces: number;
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
  /** Volées réalisées avec des mètres, par barre (toutes barres) et par type d'avancement. */
  byBar?: BarTotalsMap;
  byType?: TypeTotals;
  totalMeterage: number;
  totalAnfo: number;
  totalTovex: number;
  totalAmorces: number;
  /** null : aucune volée réalisée, donc pas d'estimation possible. */
  estimatedRoundsLeft: number | null;
  failedRounds?: number;
}

interface ChantierVoleeModalProps {
  isOpen: boolean;
  onClose: () => void;
  chantier: {
    id: string;
    name: string;
    sector: string;
    galleryType?: '9m2' | '12m2';
    section?: SectionM2 | null;
    plannedTotalMeterage: number;
    status: string;
  };
  stats: ChantierVoleeStats;
  records: VoleeRecord[];
  /** Libellé affiché (ex. « 1143 (cycle 2) »). */
  label?: string;
  /** Jour à mettre en évidence (clic sur le ruban de galerie) : le journal s'ouvre dessus. */
  focusDate?: string | null;
}

const fmtDate = (d: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || '');
  if (!m) return d;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12)).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
};

export const ChantierVoleeModal: React.FC<ChantierVoleeModalProps> = ({ isOpen, onClose, chantier, stats, records, label, focusDate }) => {
  const tableRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isOpen || !focusDate || !tableRef.current) return;
    const row = tableRef.current.querySelector(`[data-date="${focusDate}"]`) as HTMLElement | null;
    if (row) tableRef.current.scrollTop = Math.max(0, row.offsetTop - 48);
  }, [isOpen, focusDate]);
  if (!isOpen) return null;

  const planned = Number(chantier.plannedTotalMeterage) || 0;
  // Pourcentage réel (jamais plafonné : un dépassement d'objectif doit se voir)
  const progressPercent = planned > 0 ? (stats.totalMeterage / planned) * 100 : null;
  const remaining = Math.max(0, planned - stats.totalMeterage);
  const sector = chantier.sector === 'Bure Imiter Est' ? 'Imiter Est' : chantier.sector;
  const shotLines = records.filter(r => r.realRounds > 0 || r.isRatee).length;

  return (
    // z-[330] : au-dessus de la fiche du chantier (z-[320]) et du mode présentation (z-[300])
    <div className="fixed inset-0 z-[330] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm overflow-y-auto" onClick={onClose}>
      <div
        className="bg-white border border-[#ECE4D3] rounded-3xl shadow-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden"
        role="dialog"
        aria-modal="true"
        onClick={e => e.stopPropagation()}
      >
        {/* En-tête clair */}
        <div className="bg-[#FFF8E1] border-b border-[#E2C675] p-6 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full tracking-wider">
                Journal des tirs
              </span>
              <span className="text-[#7C6A3E] text-xs font-bold">
                {sector} • Section {sectionLabel(chantierSection(chantier))}
              </span>
            </div>
            <h3 className="text-2xl font-black uppercase tracking-tight text-[#1B2A44] flex items-center gap-2">
              <MapPin className="w-6 h-6 text-[#C9962E]" /> {label || chantier.name}
            </h3>
            <p className="text-xs text-[#7C6A3E] font-medium">
              Toutes les lignes de minage des registres scellés pour ce chantier, de la plus récente à la plus ancienne.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-white hover:bg-[#FCF3E3] text-[#7C6A3E] border border-[#E2C675] transition-colors cursor-pointer"
            title="Fermer (Échap)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 flex-1 bg-[#FDFBF6]">
          {/* Indicateurs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white p-4 rounded-2xl border border-[#ECE4D3] space-y-1 min-w-0">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-[#9C8552]">Volées réalisées</span>
                <Flame className="w-4 h-4 text-[#C9962E]" />
              </div>
              <div className="text-2xl font-black text-[#1B2A44] font-mono">{fmtNum(stats.totalRounds)}</div>
              <div className="flex flex-wrap gap-2 text-[10px] font-bold pt-1 border-t border-[#F1EAD6]">
                {stats.byBar
                  ? barsIn(stats.byBar).map(b => <span key={b} className={b === '2.4m' ? 'text-[#3B8F5C]' : b === '1.8m' ? 'text-[#2E6FA8]' : 'text-[#7C6A3E]'}>{stats.byBar![b]!.rounds} × {barLabelOf(b)}</span>)
                  : (<><span className="text-[#2E6FA8]">{stats.rounds18m} × 1,8 m</span><span className="text-[#3B8F5C]">{stats.rounds24m} × 2,4 m</span></>)}
                {(stats.failedRounds || 0) > 0 && <span className="text-[#C1633F]">{stats.failedRounds} ratée{(stats.failedRounds || 0) > 1 ? 's' : ''}</span>}
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-[#ECE4D3] space-y-1 min-w-0">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-[#9C8552]">Rendement moyen</span>
                <TrendingUp className="w-4 h-4 text-[#C9962E]" />
              </div>
              <div className="font-mono overflow-hidden">
                <YieldByBar byBar={stats.byBar} meterage18={stats.meterage18m} rounds18={stats.rounds18m} meterage24={stats.meterage24m} rounds24={stats.rounds24m} size="sm" layout="col" className="!items-start" />
              </div>
              <p className="text-[10px] text-[#9C8552] font-semibold pt-1 border-t border-[#F1EAD6]">Par barre, jamais mélangées</p>
              {stats.byType && typesIn(stats.byType).length > 1 && (
                <div className="text-[10px] text-[#5B4A2A] font-semibold space-y-0.5">
                  {typesIn(stats.byType).map(t => <div key={t}>{t} : {stats.byType![t]!.rounds} v. · {toFixedFr(stats.byType![t]!.meters, 1)} m</div>)}
                </div>
              )}
            </div>

            <div className="bg-white p-4 rounded-2xl border border-[#ECE4D3] space-y-1 min-w-0">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-[#9C8552]">Métrage avancé</span>
                <Target className="w-4 h-4 text-[#C9962E]" />
              </div>
              <div className="text-2xl font-black text-[#1B2A44] font-mono">
                {fmtNum(stats.totalMeterage, 1)} <span className="text-xs font-bold text-[#B3A480]">/ {fmtNum(planned)} m</span>
              </div>
              <p className="text-[10px] text-[#7C6A3E] font-bold pt-1 border-t border-[#F1EAD6]">
                {progressPercent === null ? 'Objectif non renseigné' : `${toFixedFr(progressPercent, 1)} % de l'objectif`}
              </p>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-[#ECE4D3] space-y-1 min-w-0">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-[#9C8552]">Volées restantes</span>
                <Clock className="w-4 h-4 text-[#C9962E]" />
              </div>
              <div className="text-2xl font-black text-[#B7791F] font-mono">
                {remaining <= 0 ? '0' : stats.estimatedRoundsLeft === null ? '—' : `≈ ${fmtNum(stats.estimatedRoundsLeft)}`}
              </div>
              <p className="text-[10px] text-[#9C8552] font-semibold pt-1 border-t border-[#F1EAD6]">
                {remaining <= 0 ? 'Objectif atteint' : stats.estimatedRoundsLeft === null ? 'Pas encore de volée pour estimer' : `Reste ${toFixedFr(remaining, 1)} m, au rendement constaté`}
              </p>
            </div>
          </div>

          {/* Explosifs */}
          <div className="bg-white p-4 rounded-2xl border border-[#ECE4D3] flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#FFF8E1] border border-[#E2C675] text-[#B8860B] flex items-center justify-center">
                <Zap className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-xs font-black uppercase text-[#1B2A44] tracking-wider">Explosifs consommés</h4>
                <p className="text-[11px] text-[#7C6A3E]">Cumul des registres scellés de ce chantier</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              {[
                { l: 'ANFO', v: `${fmtKg(stats.totalAnfo)} kg` },
                { l: 'TOVEX', v: `${fmtTovexKg(stats.totalTovex)} kg` },
                { l: 'Détonateurs', v: `${fmtNum(stats.totalAmorces)}` }
              ].map(x => (
                <div key={x.l} className="bg-[#FDFBF6] px-3 py-1.5 rounded-xl border border-[#ECE4D3] text-center">
                  <span className="text-[9px] font-bold text-[#9C8552] uppercase block">{x.l}</span>
                  <span className="text-sm font-black text-[#1B2A44] font-mono">{x.v}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Journal */}
          <div className="bg-white rounded-2xl border border-[#ECE4D3] overflow-hidden">
            <div className="p-4 border-b border-[#F1EAD6] flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-black uppercase text-[#1B2A44] flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#C9962E]" />
                Lignes du registre ({records.length})
              </h4>
              <span className="text-[10px] text-[#9C8552] font-bold">
                {shotLines} ligne{shotLines > 1 ? 's' : ''} avec tir • une ligne peut compter plusieurs volées
              </span>
            </div>

            {records.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <ShieldCheck className="w-10 h-10 text-[#E4D5A8] mx-auto" />
                <p className="text-xs font-bold text-[#5B4A2A] uppercase">Aucun tir enregistré pour ce chantier</p>
                <p className="text-[11px] text-[#9C8552] max-w-sm mx-auto">Les tirs apparaissent dès que le registre journalier est scellé.</p>
              </div>
            ) : (
              <div ref={tableRef} className="overflow-auto max-h-[380px] relative">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#FCF9F1] text-[10px] font-black uppercase text-[#9C8552] tracking-wider sticky top-0 border-b border-[#ECE4D3]">
                    <tr>
                      <th className="py-2.5 px-3">Date & poste</th>
                      <th className="py-2.5 px-3">Mineur • aide-mineur</th>
                      <th className="py-2.5 px-3 text-center">Barre</th>
                      <th className="py-2.5 px-3 text-center">Volées</th>
                      <th className="py-2.5 px-3 text-right">Avancement</th>
                      <th className="py-2.5 px-3 text-right">ANFO</th>
                      <th className="py-2.5 px-3 text-right">TOVEX</th>
                      <th className="py-2.5 px-3 text-center">Résultat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1EAD6]">
                    {records.map((r, i) => {
                      const team = [r.minerName, r.assistantName].filter(Boolean).join(' • ');
                      return (
                        <tr key={r.id || i} data-date={r.date.substring(0, 10)} className={`transition-colors ${focusDate && r.date.startsWith(focusDate) ? 'bg-[#FFF3C4]' : 'hover:bg-[#FCF3E3]'}`}>
                          <td className="py-2.5 px-3 font-semibold text-[#1B2A44] whitespace-nowrap">
                            <div>{fmtDate(r.date)}</div>
                            <span className="text-[10px] text-[#9C8552] font-bold uppercase">{r.shift}</span>
                          </td>
                          <td className="py-2.5 px-3">
                            {team ? <div className="font-bold text-[#3A3226]">{team}</div> : <div className="text-[#B3A480] italic">Non renseigné</div>}
                            {r.chiefName && <span className="text-[10px] text-[#9C8552]">Chef : {r.chiefName}</span>}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <span className={`px-2.5 py-1 rounded-full text-[10px] font-black border whitespace-nowrap ${r.barType === '2.4m' ? 'bg-[#F1F7F1] text-[#3B8F5C] border-[#DCEBDD]' : r.barType === '1.8m' ? 'bg-[#EAF2FA] text-[#2E6FA8] border-[#C7DCF0]' : 'bg-[#FCF3E3] text-[#7C6A3E] border-[#E2C675]'}`}>
                              {r.barType ? barLabelOf(r.barType) : '—'}
                            </span>
                            {r.advanceType && r.advanceType !== 'Avancement' && <div className="text-[9px] font-bold text-[#9C8552] mt-0.5">{r.advanceType}</div>}
                          </td>
                          <td className="py-2.5 px-3 text-center font-bold font-mono">{r.realRounds}</td>
                          <td className="py-2.5 px-3 text-right font-black font-mono text-[#1B2A44] whitespace-nowrap">
                            {r.realMeterage > 0 ? `+${toFixedFr(r.realMeterage, 2)} m` : '0 m'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-[#5B4A2A] whitespace-nowrap">{fmtKg(r.anfo || 0)} kg</td>
                          <td className="py-2.5 px-3 text-right font-mono text-[#5B4A2A] whitespace-nowrap">{fmtTovexKg(r.tovex || 0)} kg</td>
                          <td className="py-2.5 px-3 text-center">
                            {r.isRatee ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#C1633F] bg-[#FBF1EC] border border-[#F0D9CC] px-2 py-0.5 rounded-md whitespace-nowrap">
                                <AlertTriangle className="w-3 h-3" /> Volée ratée
                              </span>
                            ) : r.realRounds > 0 ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#3B8F5C] bg-[#F1F7F1] border border-[#DCEBDD] px-2 py-0.5 rounded-md whitespace-nowrap">
                                <CheckCircle className="w-3 h-3" /> Tirée
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold text-[#9C8552] bg-[#F4EFE6] px-2 py-0.5 rounded-md whitespace-nowrap">Sans avancement</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <div className="p-4 bg-white border-t border-[#ECE4D3] flex items-center justify-between gap-3">
          <div className="text-[11px] text-[#9C8552] font-medium">Source : registres journaliers scellés. TOVEX en kg (cartouche = 0,1 kg).</div>
          <button
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white font-black text-xs uppercase cursor-pointer shadow-sm"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};
