import React, { useEffect, useState } from 'react';
import { YieldByBar } from './YieldByBar';
import { 
  Award, 
  Layers, 
  MapPin, 
  HardHat, 
  Tractor, 
  Train, 
  Search,
  Users
} from 'lucide-react';
import { toFixedFr } from '../lib/formatNumber';
import { RankBadge } from './RankBadge';
import { useLeaderboards } from './useLeaderboards';
import type { AdvanceSettings } from '../lib/plannedMeterage';
import { normalizeSectorName } from '../lib/sectorAggregates';
import type { AlignedDay } from '../lib/alignedDays';

interface GlobalRankingsProps {
  allProductionDocs: any[];
  allPlanningSheets: any[];
  chantiers: any[];
  employees: any[];
  reportType: 'day' | 'month';
  filterDate: string;
  filterMonth: string;
  /** Jours d'analyse calculés par le tableau de bord (même règle partout : période de clôture, passé seulement). */
  alignedDays?: AlignedDay[];
  /** Avancées 1,8 m / 2,4 m de l'Administration (pour recalculer un prévu absent). */
  advances?: AdvanceSettings | null;
  /** Conservé pour compatibilité avec l'appelant (non utilisé ici). */
  engines?: any[];
  /** Masque l'onglet « Secteurs » (Espace DT : la Santé des secteurs le montre déjà). */
  hideSectors?: boolean;
  /** Chiffre clé remonté à l'appelant (Espace DT) : le premier mineur du classement affiché. */
  onSummary?: (summary: { name: string; meters: number } | null) => void;
}

// Couleur d'un taux de réalisation : mêmes seuils partout (vert ≥ 100 %, orange 80–99 %, rouge < 80 %)
const rateBadge = (rate: number | null): string =>
  rate === null ? 'text-slate-500 bg-slate-50 border-slate-200'
    : rate >= 100 ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
    : rate >= 80 ? 'text-amber-700 bg-amber-50 border-amber-200'
    : 'text-rose-700 bg-rose-50 border-rose-200';
const rateText = (rate: number | null): string => (rate === null ? 'sans prévu' : `${rate.toFixed(0)}%`);


export const GlobalRankings: React.FC<GlobalRankingsProps> = ({
  allProductionDocs,
  allPlanningSheets,
  chantiers,
  employees,
  reportType,
  filterDate,
  filterMonth,
  alignedDays: alignedDaysProp,
  advances,
  hideSectors = false,
  onSummary
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'mineurs' | 'conducteurs' | 'chefs' | 'chantiers' | 'secteurs' | 'equipes'>('mineurs');
  const [searchQuery, setSearchQuery] = useState('');

  // Calcul des classements : hook partagé avec le podium de l'Espace DT (mêmes chiffres partout).
  const { leaderboards, getPersonnelName } = useLeaderboards({
    allProductionDocs, allPlanningSheets, chantiers, employees,
    reportType, filterDate, filterMonth, alignedDays: alignedDaysProp, advances
  });

  // Premier mineur du classement (même liste que le tableau) remonté à l'appelant qui le demande.
  const topMiner = leaderboards.miners[0];
  const topMinerName = topMiner && topMiner.meters > 0 ? topMiner.name : null;
  const topMinerMeters = topMiner ? topMiner.meters : 0;
  useEffect(() => {
    if (!onSummary) return;
    onSummary(topMinerName ? { name: topMinerName, meters: topMinerMeters } : null);
  }, [onSummary, topMinerName, topMinerMeters]);

  /* Le rang (médaille) est celui du classement complet, jamais celui de la liste filtrée par la recherche. */
  const filterBySearch = (list: any[], fields: string[]) => {
    if (!searchQuery) return list;
    const q = searchQuery.toLowerCase().trim();
    return list.filter(item => fields.some(f => {
      const val = item[f];
      return val && String(val).toLowerCase().includes(q);
    }));
  };

  const getRankMedal = (index: number) => <RankBadge rank={index + 1} />;

  const sectorLabel = (s: string) => (normalizeSectorName(s) === 'Bure' ? 'Imiter Est (Bure)' : s);

  const Th = ({ children, center = true }: { children: React.ReactNode; center?: boolean }) => (
    <th className={`p-3 ${center ? 'text-center' : ''}`}>{children}</th>
  );

  return (
    <div className="space-y-6 animate-fade-in">
      {/* En-tête avec recherche */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-slate-50 border border-[#d4af37]/35 p-4 rounded-2xl relative overflow-hidden shadow-2xs">
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
        <div className="flex items-center gap-2 mt-1">
          <Award className="w-5 h-5 text-[#b8860b]" />
          <h2 className="text-xs font-black uppercase text-slate-800">Classements de la période</h2>
        </div>
        
        <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto shrink-0">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input 
              type="text"
              placeholder="Rechercher par nom, matricule..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-1.5 border border-slate-200 rounded-xl text-xs bg-white focus:border-[#b8860b] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Sous-onglets */}
      <div className="flex flex-wrap gap-1.5 border-b border-gray-100 pb-px">
        {[
          { id: 'mineurs', label: 'Mineurs', icon: <HardHat className="w-4 h-4" /> },
          { id: 'conducteurs', label: 'Conducteurs LHD', icon: <Tractor className="w-4 h-4" /> },
          { id: 'chefs', label: 'Chefs de poste', icon: <Users className="w-4 h-4" /> },
          { id: 'chantiers', label: 'Chantiers', icon: <MapPin className="w-4 h-4" /> },
          { id: 'equipes', label: 'Équipes d\'extraction', icon: <Train className="w-4 h-4" /> },
          { id: 'secteurs', label: 'Secteurs', icon: <Layers className="w-4 h-4" /> }
        ].filter(tb => !(hideSectors && tb.id === 'secteurs')).map(tb => (
          <button
            key={tb.id}
            onClick={() => { setActiveSubTab(tb.id as any); setSearchQuery(''); }}
            className={`flex items-center gap-2 px-3.5 py-2.5 border-b-2 font-black text-[10px] uppercase tracking-wider transition-all cursor-pointer ${
              activeSubTab === tb.id 
                ? 'border-[#b8860b] text-[#b8860b] bg-amber-50/10' 
                : 'border-transparent text-slate-400 hover:text-slate-600'
            }`}
          >
            {tb.icon}
            {tb.label}
          </button>
        ))}
      </div>

      <div className="bg-white border border-[#d4af37]/35 rounded-2xl p-5 relative overflow-hidden shadow-2xs">
        <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
        
        {/* MINEURS */}
        {activeSubTab === 'mineurs' && (
          <div className="space-y-4">
            <div className="flex justify-between items-center gap-3 flex-wrap">
              <h3 className="text-xs font-black uppercase text-slate-800">Mineurs</h3>
              <span className="text-[8px] font-black uppercase bg-slate-100 px-2 py-0.5 rounded text-slate-600">Classés par mètres forés</span>
            </div>

            <div className="overflow-x-auto border border-slate-100 rounded-xl">
              <table className="w-full text-left border-collapse text-[10.5px]">
                <thead>
                  <tr className="bg-[#FFF8E1] text-[#7C6A3E] border-b border-[#E9D49A] uppercase text-[8.5px] font-bold">
                    <Th>Rang</Th>
                    <Th center={false}>Mineur</Th>
                    <Th>Postes</Th>
                    <Th>Mètres forés</Th>
                    <Th>Volées tirées</Th>
                    <Th>Rendement (m / volée)</Th>
                    <Th>ANFO (kg)</Th>
                    <Th>ANFO (kg/m)</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filterBySearch(leaderboards.miners, ['name', 'matricule']).map((m) => (
                    <tr key={m.matricule} className={`hover:bg-slate-50/50 ${leaderboards.miners.indexOf(m) < 3 ? 'bg-amber-50/5' : ''}`}>
                      <td className="p-3 text-center font-black text-xs">{getRankMedal(leaderboards.miners.indexOf(m))}</td>
                      <td className="p-3">
                        <div className="font-black uppercase text-slate-800">{m.name}</div>
                        <div className="text-[8.5px] font-mono text-slate-400 uppercase">Matricule : {m.matricule}</div>
                      </td>
                      <td className="p-3 text-center font-mono text-slate-600">{m.shiftsCount}</td>
                      <td className="p-3 text-center font-mono font-black text-slate-800">{toFixedFr(m.meters, 1)} m</td>
                      <td className="p-3 text-center font-mono text-slate-600">{m.rounds}</td>
                      <td className="p-3 text-center">
                        <YieldByBar byBar={m.byBar} meterage18={m.m18} rounds18={m.r18} meterage24={m.m24} rounds24={m.r24} size="sm" showCount={false} />
                      </td>
                      <td className="p-3 text-center font-mono text-slate-500">{toFixedFr(m.anfoTotal, 0)} kg</td>
                      <td className="p-3 text-center font-mono font-bold text-orange-600">{m.anfoPerMeter > 0 ? `${toFixedFr(m.anfoPerMeter, 1)} kg/m` : '—'}</td>
                    </tr>
                  ))}
                  {leaderboards.miners.length === 0 && (
                    <tr>
                      <td colSpan={8} className="p-6 text-center text-slate-400 uppercase font-black">Aucune donnée de minage sur cette période</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* CONDUCTEURS */}
        {activeSubTab === 'conducteurs' && (
          <div className="space-y-4">
            <div className="flex justify-between items-center gap-3 flex-wrap">
              <h3 className="text-xs font-black uppercase text-slate-800">Conducteurs d'engins LHD</h3>
              <span className="text-[8px] font-black uppercase bg-slate-100 px-2 py-0.5 rounded text-slate-600">Classés par volume déblayé</span>
            </div>

            <div className="overflow-x-auto border border-slate-100 rounded-xl">
              <table className="w-full text-left border-collapse text-[10.5px]">
                <thead>
                  <tr className="bg-[#FFF8E1] text-[#7C6A3E] border-b border-[#E9D49A] uppercase text-[8.5px] font-bold">
                    <Th>Rang</Th>
                    <Th center={false}>Conducteur</Th>
                    <Th>Postes</Th>
                    <Th>Volume déblayé (m³)</Th>
                    <Th>Godets</Th>
                    <Th>Volume moyen par godet</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filterBySearch(leaderboards.drivers, ['name', 'matricule']).map((d) => (
                    <tr key={d.matricule} className={`hover:bg-slate-50/50 ${leaderboards.drivers.indexOf(d) < 3 ? 'bg-amber-50/5' : ''}`}>
                      <td className="p-3 text-center font-black text-xs">{getRankMedal(leaderboards.drivers.indexOf(d))}</td>
                      <td className="p-3">
                        <div className="font-black uppercase text-slate-800">{d.name}</div>
                        <div className="text-[8.5px] font-mono text-slate-400 uppercase">Matricule : {d.matricule}</div>
                      </td>
                      <td className="p-3 text-center font-mono text-slate-600">{d.shiftsCount}</td>
                      <td className="p-3 text-center font-mono font-black text-slate-800">{toFixedFr(d.volume, 1)} m³</td>
                      <td className="p-3 text-center font-mono text-slate-600">{d.godets}</td>
                      <td className="p-3 text-center font-mono text-slate-500">{d.avgVolumePerGodet > 0 ? `${toFixedFr(d.avgVolumePerGodet, 2)} m³/godet` : '—'}</td>
                    </tr>
                  ))}
                  {leaderboards.drivers.length === 0 && (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-slate-400 uppercase font-black">Aucune donnée de déblayage sur cette période</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* CHEFS DE POSTE */}
        {activeSubTab === 'chefs' && (
          <div className="space-y-4">
            <div className="flex justify-between items-center gap-3 flex-wrap">
              <h3 className="text-xs font-black uppercase text-slate-800">Chefs de poste</h3>
              <span className="text-[8px] font-black uppercase bg-slate-100 px-2 py-0.5 rounded text-slate-600">Classés par réalisation du forage prévu (mêmes calculs que le Dossier RH)</span>
            </div>

            <div className="overflow-x-auto border border-slate-100 rounded-xl">
              <table className="w-full text-left border-collapse text-[10.5px]">
                <thead>
                  <tr className="bg-[#FFF8E1] text-[#7C6A3E] border-b border-[#E9D49A] uppercase text-[8.5px] font-bold">
                    <Th>Rang</Th>
                    <Th center={false}>Chef de poste</Th>
                    <Th>Postes dirigés</Th>
                    <Th>Forage sous sa direction</Th>
                    <Th>Forage prévu</Th>
                    <Th>Réalisation du forage</Th>
                    <Th>Déblayage sous sa direction</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filterBySearch(leaderboards.chiefs, ['name', 'matricule']).map((c) => (
                    <tr key={c.matricule} className="hover:bg-slate-50/50">
                      <td className="p-3 text-center font-black text-xs">{getRankMedal(leaderboards.chiefs.indexOf(c))}</td>
                      <td className="p-3">
                        <div className="font-black uppercase text-slate-800">{c.name}</div>
                        <div className="text-[8.5px] font-mono text-slate-400 uppercase">Matricule : {c.matricule}</div>
                      </td>
                      <td className="p-3 text-center font-mono font-bold text-slate-600">{c.shiftsLed}</td>
                      <td className="p-3 text-center font-mono font-black text-slate-800">{toFixedFr(c.totalMetersUnderManagement, 1)} m</td>
                      <td className="p-3 text-center font-mono text-slate-400">{c.totalPlannedMetersUnderManagement > 0 ? `${toFixedFr(c.totalPlannedMetersUnderManagement, 1)} m` : '—'}</td>
                      <td className="p-3 text-center">
                        <span className={`px-2 py-0.5 border text-[9px] font-black rounded-lg ${rateBadge(c.metersAchievementRate)}`}>
                          {rateText(c.metersAchievementRate)}
                        </span>
                      </td>
                      <td className="p-3 text-center font-mono font-black text-slate-800">{toFixedFr(c.totalVolumeUnderManagement, 1)} m³</td>
                    </tr>
                  ))}
                  {leaderboards.chiefs.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-slate-400 uppercase font-black">Aucun chef de poste enregistré sur cette période</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* CHANTIERS */}
        {activeSubTab === 'chantiers' && (
          <div className="space-y-4">
            <div className="flex justify-between items-center gap-3 flex-wrap">
              <h3 className="text-xs font-black uppercase text-slate-800">Chantiers</h3>
              <span className="text-[8px] font-black uppercase bg-slate-100 px-2 py-0.5 rounded text-slate-600">Classés par mètres forés</span>
            </div>

            <div className="overflow-x-auto border border-slate-100 rounded-xl">
              <table className="w-full text-left border-collapse text-[10.5px]">
                <thead>
                  <tr className="bg-[#FFF8E1] text-[#7C6A3E] border-b border-[#E9D49A] uppercase text-[8.5px] font-bold">
                    <Th>Rang</Th>
                    <Th center={false}>Chantier</Th>
                    <Th center={false}>Secteur</Th>
                    <Th>Mètres forés</Th>
                    <Th>Volume déblayé (m³)</Th>
                    <Th>Volées tirées</Th>
                    <Th>Part du forage</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filterBySearch(leaderboards.chantiersList, ['name', 'sector']).map((ch) => (
                    <tr key={ch.id} className="hover:bg-slate-50/50">
                      <td className="p-3 text-center font-black text-xs">{getRankMedal(leaderboards.chantiersList.indexOf(ch))}</td>
                      <td className="p-3 font-black uppercase text-[#b8860b]">{ch.name}</td>
                      <td className="p-3 uppercase font-bold text-slate-400">{sectorLabel(ch.sector)}</td>
                      <td className="p-3 text-center font-mono font-black text-slate-800">{toFixedFr(ch.meters, 1)} m</td>
                      <td className="p-3 text-center font-mono text-slate-700">{toFixedFr(ch.volume, 1)} m³</td>
                      <td className="p-3 text-center font-mono text-slate-500">{ch.rounds}</td>
                      <td className="p-3 text-center">
                        <div className="w-16 bg-slate-100 h-1 rounded-full mx-auto overflow-hidden">
                          <div className="h-full bg-[#b8860b]" style={{ width: `${Math.min(100, ch.share)}%` }} />
                        </div>
                        <span className="text-[9px] font-mono font-bold text-slate-500">{ch.share.toFixed(0)}%</span>
                      </td>
                    </tr>
                  ))}
                  {leaderboards.chantiersList.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-slate-400 uppercase font-black">Aucun chantier actif sur cette période</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ÉQUIPES D'EXTRACTION */}
        {activeSubTab === 'equipes' && (
          <div className="space-y-4">
            <div className="flex justify-between items-center gap-3 flex-wrap">
              <h3 className="text-xs font-black uppercase text-slate-800">Équipes d'extraction</h3>
              <span className="text-[8px] font-black uppercase bg-slate-100 px-2 py-0.5 rounded text-slate-600">Classées par réalisation du nombre de wagons prévu</span>
            </div>

            <div className="overflow-x-auto border border-slate-100 rounded-xl">
              <table className="w-full text-left border-collapse text-[10.5px]">
                <thead>
                  <tr className="bg-[#FFF8E1] text-[#7C6A3E] border-b border-[#E9D49A] uppercase text-[8.5px] font-bold">
                    <Th>Rang</Th>
                    <Th center={false}>Treuilliste</Th>
                    <Th center={false}>Équipiers</Th>
                    <Th>Postes</Th>
                    <Th>Wagons extraits</Th>
                    <Th>Wagons prévus</Th>
                    <Th>Wagons par poste</Th>
                    <Th>Tonnage (1 wagon = 1 t)</Th>
                    <Th>Réalisation</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filterBySearch(leaderboards.crews, ['treuilliste']).map((cr) => (
                    <tr key={`${cr.treuilliste}-${leaderboards.crews.indexOf(cr)}`} className="hover:bg-slate-50/50">
                      <td className="p-3 text-center font-black text-xs">{getRankMedal(leaderboards.crews.indexOf(cr))}</td>
                      <td className="p-3 font-black uppercase text-indigo-700">
                        {getPersonnelName(cr.treuilliste)}
                      </td>
                      <td className="p-3 leading-tight uppercase font-bold text-slate-400 text-[9px]">
                        {cr.equipiers.map(getPersonnelName).join(' • ')}
                      </td>
                      <td className="p-3 text-center font-mono text-slate-600">{cr.postes}</td>
                      <td className="p-3 text-center font-mono font-black text-slate-800">{cr.wagonsActual}</td>
                      <td className="p-3 text-center font-mono text-slate-400">{cr.wagonsTarget}</td>
                      <td className="p-3 text-center font-mono text-slate-600 font-bold">{toFixedFr(cr.wagonsPerPoste, 1)}</td>
                      <td className="p-3 text-center font-mono text-slate-600">{toFixedFr(cr.wagonsActual, 0)} t</td>
                      <td className="p-3 text-center">
                        <span className={`px-2 py-0.5 border text-[9px] font-black rounded-lg ${rateBadge(cr.rate)}`}>
                          {rateText(cr.rate)}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {leaderboards.crews.length === 0 && (
                    <tr>
                      <td colSpan={9} className="p-6 text-center text-slate-400 uppercase font-black">Aucune équipe d'extraction sur cette période</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* SECTEURS */}
        {activeSubTab === 'secteurs' && (
          <div className="space-y-4">
            <div className="flex justify-between items-center gap-3 flex-wrap">
              <h3 className="text-xs font-black uppercase text-slate-800">Secteurs</h3>
              <span className="text-[8px] font-black uppercase bg-slate-100 px-2 py-0.5 rounded text-slate-600">Réalisation du forage et du déblayage prévus</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {leaderboards.sectors.map(sec => (
                <div key={sec.name} className="border border-[#d4af37]/35 rounded-xl p-4 bg-white flex flex-col justify-between hover:shadow-2xs transition-all relative overflow-hidden">
                  <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0ea5e9] to-[#ef4444]" />
                  <div className="mt-1">
                    <span className="text-[9.5px] font-black text-slate-400 uppercase block">Secteur</span>
                    <span className="text-sm font-black text-slate-800 block uppercase mb-3">{sec.name === 'Imiter Est' ? 'Imiter Est (Bure inclus)' : sec.name}</span>
                    
                    <div className="space-y-2 mb-4 text-[10px]">
                      <div className="flex justify-between items-center">
                        <span className="text-slate-400 font-bold uppercase">Forage :</span>
                        <span className="font-mono font-bold text-slate-800">{toFixedFr(sec.realMet, 1)} m / {toFixedFr(sec.planMet, 1)} m</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-slate-400 font-bold uppercase">Déblayage :</span>
                        <span className="font-mono font-bold text-slate-800">{toFixedFr(sec.realVol, 1)} m³ / {toFixedFr(sec.planVol, 1)} m³</span>
                      </div>
                      {sec.name === 'Imiter Est' && (
                        <div className="text-[9px] font-bold text-slate-500 border-t border-slate-100 pt-2">
                          dont Bure Imiter Est : <span className="font-mono text-slate-800">{toFixedFr(leaderboards.bure.realMet, 1)} m</span> forés, <span className="font-mono text-slate-800">{toFixedFr(leaderboards.bure.realVol, 1)} m³</span> déblayés
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="border-t border-slate-100 pt-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[8.5px] text-slate-400 uppercase font-bold">Réalisation du forage</span>
                      <span className={`px-2 py-0.5 rounded-lg border text-[10px] font-black ${rateBadge(sec.metSuccessRate)}`}>{rateText(sec.metSuccessRate)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[8.5px] text-slate-400 uppercase font-bold">Réalisation du déblayage</span>
                      <span className={`px-2 py-0.5 rounded-lg border text-[10px] font-black ${rateBadge(sec.volSuccessRate)}`}>{rateText(sec.volSuccessRate)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

      </div>
    </div>
  );
};
