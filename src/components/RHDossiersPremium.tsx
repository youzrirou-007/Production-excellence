import React, { useState, useMemo } from 'react';
import { classifyYield, barLabel, YIELD_THRESHOLDS } from '../lib/yieldClassification';
import { YieldByBar } from './YieldByBar';
import { 
  HardHat, 
  User, 
  Search
} from 'lucide-react';
import { 
  calculateMinerStats, 
  calculateDriverStats, 
  calculateChiefStats, 
  calculateAssistantMinerStats 
} from '../lib/rhCalculations';

import { toFixedFr, fmtNum } from '../lib/formatNumber';
// Fiche « personnel » telle qu'enregistrée dans Firestore (nom / prénom / fonction)
interface Employee {
  id: string;
  matricule: string;
  nom?: string;
  prenom?: string;
  fonction?: string;
  status?: string;
}

interface RHDossiersPremiumProps {
  employees: Employee[];
  allProductionDocs: any[];
  allPlanningSheets: any[];
}

// Libellés des fonctions (mêmes identifiants que la page Administration)
const FONCTION_LABELS: Record<string, string> = {
  RESPONSABLE_CHANTIER: 'Responsable de chantiers',
  SECRETAIRE_CHANTIER: 'Secrétaire de chantiers',
  MAGASINIER: 'Magasinier',
  CHEF: 'Chef de poste',
  BOUTEFEU: 'Boutefeu',
  MINEUR: 'Mineur',
  TREUILLISTE: 'Treuilliste',
  CONDUCTEUR_ENGIN: "Conducteur d'engins",
  MECANICIEN: 'Mécanicien',
  AIDE_MINEUR: 'Aide-mineur',
  CHAUDRONNIER: 'Chaudronnier',
  ELECTRICIEN: 'Électricien',
  OUVRIER: 'Ouvrier',
  POMPISTE: 'Pompiste'
};

const normMat = (v: unknown): string => (typeof v === 'string' ? v.trim().toUpperCase() : '');

export const RHDossiersPremium: React.FC<RHDossiersPremiumProps> = ({
  employees = [],
  allProductionDocs = [],
  allPlanningSheets = []
}) => {
  const [selectedMatricule, setSelectedMatricule] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Les agents avec leur nom complet et leur fonction lisibles (actifs d'abord, puis par nom)
  const people = useMemo(() => {
    return employees
      .map(emp => ({
        ...emp,
        displayName: `${emp.nom || ''} ${emp.prenom || ''}`.trim() || emp.matricule || emp.id,
        displayRole: FONCTION_LABELS[emp.fonction || ''] || emp.fonction || '—',
        isActive: (emp.status || 'actif') === 'actif'
      }))
      .sort((a, b) => (a.isActive === b.isActive ? a.displayName.localeCompare(b.displayName) : a.isActive ? -1 : 1));
  }, [employees]);

  // Filter employees based on search
  const filteredEmployees = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return people.filter(emp => {
      const nameMatch = emp.displayName.toLowerCase().includes(q);
      const matMatch = (emp.matricule || '').toLowerCase().includes(q);
      const roleMatch = emp.displayRole.toLowerCase().includes(q);
      return nameMatch || matMatch || roleMatch;
    });
  }, [people, searchTerm]);

  // Set default selection on mount if available
  React.useEffect(() => {
    if (people.length > 0 && !selectedMatricule) {
      setSelectedMatricule(people[0].matricule || people[0].id);
    }
  }, [people, selectedMatricule]);

  const selectedEmployee = useMemo(() => {
    return people.find(emp => emp.matricule === selectedMatricule || emp.id === selectedMatricule);
  }, [people, selectedMatricule]);

  // Compile calculations for selected employee (cumul de l'historique des registres scellés)
  const selectedEmployeeStats = useMemo(() => {
    if (!selectedEmployee) return null;
    const mat = normMat(selectedEmployee.matricule);

    // Fetch individual metrics
    const minerStats = calculateMinerStats(mat, allProductionDocs);
    const driverStats = calculateDriverStats(mat, allProductionDocs);
    const chiefStats = calculateChiefStats(mat, allProductionDocs, allPlanningSheets);
    const assistantStats = calculateAssistantMinerStats(mat, allProductionDocs);

    // Activity check
    const hasMiner = minerStats.totalRounds > 0;
    const hasDriver = driverStats.totalVolume > 0;
    const hasChief = chiefStats.shiftsLed > 0;
    const hasAssistant = assistantStats.roundsAssisted > 0;

    // Jours d'activité : un jour compte une fois, quel que soit le nombre de postes (forage, aide, déblayage, extraction)
    let totalActiveDays = 0;
    if (mat) {
      allProductionDocs.forEach(doc => {
        let isPresent = false;
        ['poste1', 'poste2', 'poste3'].forEach(pKey => {
          const p = doc.postes?.[pKey];
          if (!p) return;
          if (Array.isArray(p.minage) && p.minage.some((r: any) => {
            const reel = r.reel || r || {};
            return normMat(reel.minerMatricule) === mat || normMat(reel.assistantMatricule) === mat;
          })) isPresent = true;
          if (Array.isArray(p.deblayage) && p.deblayage.some((r: any) => normMat((r.reel || r || {}).driverMatricule) === mat)) isPresent = true;
          if (Array.isArray(p.extraction) && p.extraction.some((r: any) => {
            const reel = r.reel || r || {};
            return [reel.treuilliste, reel.equipier1, reel.equipier2, reel.equipier3, reel.equipier4].some(m => normMat(m) === mat);
          })) isPresent = true;
        });
        if (isPresent) totalActiveDays++;
      });
    }

    return {
      minerStats,
      driverStats,
      chiefStats,
      assistantStats,
      hasMiner,
      hasDriver,
      hasChief,
      hasAssistant,
      hasAnyActivity: hasMiner || hasDriver || hasChief || hasAssistant || totalActiveDays > 0,
      totalActiveDays
    };
  }, [selectedEmployee, allProductionDocs, allPlanningSheets]);

  // Constats chiffrés, sans appréciation inventée : seuls les seuils validés (rendement par barre) et
  // la comparaison réalisé / planifié servent de critère.
  const profileInsights = useMemo(() => {
    if (!selectedEmployee || !selectedEmployeeStats) return null;
    const stats = selectedEmployeeStats;

    const strengths: string[] = [];
    const weaknesses: string[] = [];
    const neutral: string[] = []; // niveau « acceptable » : ni point fort ni piste d'amélioration
    let hasCriterion = false;

    if (stats.hasMiner) {
      hasCriterion = true;
      // Une moyenne PAR BARRE (1.8m et 2.4m jamais mélangées), classée avec les seuils de sa barre
      const barLevels = ([
        { bar: '1.8m' as const, meters: stats.minerStats.meters18, rounds: stats.minerStats.rounds18 },
        { bar: '2.4m' as const, meters: stats.minerStats.meters24, rounds: stats.minerStats.rounds24 },
      ])
        .filter(b => b.rounds > 0)
        .map(b => {
          const avg = b.meters / b.rounds;
          return { ...b, avg, level: classifyYield(avg, b.bar) };
        });

      barLevels.forEach(b => {
        const thr = YIELD_THRESHOLDS[b.bar];
        if (b.level === 'performant') {
          strengths.push(`Barre ${barLabel(b.bar)} : ${toFixedFr(b.avg, 2)} m/volée, performant (≥ ${fmtNum(thr.performant, 2)} m).`);
        } else if (b.level === 'acceptable') {
          neutral.push(`Barre ${barLabel(b.bar)} : ${toFixedFr(b.avg, 2)} m/volée, acceptable (entre ${fmtNum(thr.faible, 2)} m et ${fmtNum(thr.performant, 2)} m).`);
        } else {
          weaknesses.push(`Barre ${barLabel(b.bar)} : ${toFixedFr(b.avg, 2)} m/volée, faible (≤ ${fmtNum(thr.faible, 2)} m).`);
        }
      });
    }

    if (stats.hasChief && stats.chiefStats.metersAchievementRate !== null) {
      hasCriterion = true;
      const rate = stats.chiefStats.metersAchievementRate;
      if (rate >= 100) {
        strengths.push(`Métrage prévu atteint sur les postes dirigés : ${rate.toFixed(0)} % (${toFixedFr(stats.chiefStats.totalMetersUnderManagement, 1)} m sur ${toFixedFr(stats.chiefStats.totalPlannedMetersUnderManagement, 1)} m prévus).`);
      } else {
        weaknesses.push(`Métrage prévu non atteint sur les postes dirigés : ${rate.toFixed(0)} % (${toFixedFr(stats.chiefStats.totalMetersUnderManagement, 1)} m sur ${toFixedFr(stats.chiefStats.totalPlannedMetersUnderManagement, 1)} m prévus).`);
      }
    }

    return { strengths, weaknesses, neutral, hasCriterion };
  }, [selectedEmployee, selectedEmployeeStats]);

  return (
    <div className="space-y-8">
      <p className="text-[10.5px] leading-relaxed text-slate-600 font-medium px-1">
        Passeport d'activité individuel du personnel de fond (mineurs, aides, conducteurs, chefs de poste), cumulé sur tout l'historique des registres de production <strong>scellés</strong>.
      </p>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        
        {/* LEFT COLUMN: STAFF LIST & SEARCH */}
        <div className="bg-white border border-gray-100 rounded-3xl p-5 shadow-xs space-y-4 xl:col-span-1">
          <div className="space-y-1.5">
            <h4 className="text-xs font-black uppercase text-slate-800">Registre du Personnel Fond</h4>
            <p className="text-[10px] text-slate-400 font-bold">Sélectionner un collaborateur pour compiler son dossier</p>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input 
              type="text" 
              placeholder="Rechercher nom, rôle ou matricule..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-50 border border-slate-100 text-[10.5px] font-black uppercase text-slate-800 rounded-xl pl-9 pr-4 py-2 outline-none focus:bg-white"
            />
          </div>

          <div className="space-y-1.5 overflow-y-auto max-h-96 pr-1">
            {filteredEmployees.map(emp => {
              const isSelected = emp.matricule === selectedMatricule || emp.id === selectedMatricule;
              return (
                <button
                  key={emp.id}
                  onClick={() => setSelectedMatricule(emp.matricule || emp.id)}
                  className={`w-full text-left p-3 rounded-xl border transition-all flex items-center justify-between cursor-pointer ${
                    isSelected 
                      ? 'bg-slate-900 border-slate-950 text-white shadow-md' 
                      : 'bg-slate-50 hover:bg-slate-100 border-slate-100 text-slate-800'
                  }`}
                >
                  <div className="min-w-0">
                    <span className="text-[10.5px] font-black uppercase block truncate">{emp.displayName}</span>
                    <span className={`text-[8.5px] font-bold block ${isSelected ? 'text-slate-400' : 'text-slate-500'}`}>{emp.displayRole}{emp.isActive ? '' : ' • inactif'}</span>
                  </div>
                  <span className={`text-[9px] font-mono font-black border rounded px-1.5 py-0.5 shrink-0 ${
                    isSelected ? 'bg-slate-800 text-[#ffd700] border-slate-700' : 'bg-white text-slate-600 border-slate-200'
                  }`}>
                    {emp.matricule || 'N/A'}
                  </span>
                </button>
              );
            })}
            {filteredEmployees.length === 0 && (
              <div className="text-center py-6 text-slate-400 text-[10px] uppercase font-black">
                Aucun collaborateur trouvé
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: PREMIUM PASSPORT */}
        <div className="xl:col-span-2 space-y-6">
          {selectedEmployee ? (
            <div className="bg-slate-900 border border-slate-950 text-white rounded-3xl p-6 relative overflow-hidden shadow-xl space-y-6">
              {/* Background badge decorations */}
              <div className="absolute top-0 right-0 p-8 opacity-5">
                <HardHat className="w-48 h-48" />
              </div>
              <div className="absolute -bottom-16 -left-16 w-48 h-48 bg-[#b8860b]/10 rounded-full blur-3xl" />

              {/* Header Passport Card */}
              <div className="flex flex-col sm:flex-row justify-between sm:items-start gap-4 border-b border-slate-800 pb-5">
                <div className="flex items-center gap-3.5">
                  <span className="p-3.5 bg-[#b8860b]/15 text-[#ffd700] rounded-2xl border border-[#b8860b]/30">
                    <User className="w-7 h-7" />
                  </span>
                  <div>
                    <span className="text-[9px] text-[#ffd700] font-black tracking-widest uppercase block">SMI Fond - Passeport de Rendement</span>
                    <h3 className="text-base font-black uppercase text-slate-100">{selectedEmployee.displayName}</h3>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[9.5px] text-slate-400 font-bold mt-1.5 uppercase">
                      <span>Fonction : <span className="text-slate-200">{selectedEmployee.displayRole}</span></span>
                      <span>•</span>
                      <span>Matricule : <span className="text-[#ffd700] font-mono">{selectedEmployee.matricule}</span></span>
                    </div>
                  </div>
                </div>

              </div>

              {/* Quantitative Metrics Section */}
              <div className="space-y-3">
                <h5 className="text-[10px] font-black text-[#ffd700] uppercase tracking-wider">INDICATEURS DE PRODUCTION RECONSTITUÉS</h5>
                
                {selectedEmployeeStats ? (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-3.5">
                      <span className="text-[8.5px] text-slate-400 uppercase font-bold block mb-1">Jours d'activité</span>
                      <span className="text-base font-mono font-black text-white">{selectedEmployeeStats.totalActiveDays} jours</span>
                    </div>

                    {/* Mineur details */}
                    {selectedEmployeeStats.hasMiner && (
                      <>
                        <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-3.5">
                          <span className="text-[8.5px] text-slate-400 uppercase font-bold block mb-1">Métrage Cumulé</span>
                          <span className="text-base font-mono font-black text-white">{toFixedFr(selectedEmployeeStats.minerStats.totalMeters, 1)} m</span>
                        </div>
                        <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-3.5">
                          <span className="text-[8.5px] text-slate-400 uppercase font-bold block mb-1">Rendement de Tir</span>
                          <YieldByBar meterage18={selectedEmployeeStats.minerStats.meters18} rounds18={selectedEmployeeStats.minerStats.rounds18} meterage24={selectedEmployeeStats.minerStats.meters24} rounds24={selectedEmployeeStats.minerStats.rounds24} size="sm" />
                        </div>
                        <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-3.5">
                          <span className="text-[8.5px] text-slate-400 uppercase font-bold block mb-1">Explosif spécifique</span>
                          <span className="text-base font-mono font-black text-rose-400">{toFixedFr(selectedEmployeeStats.minerStats.specificExplosiveConsumption, 2)} kg/m</span>
                        </div>
                      </>
                    )}

                    {/* Conducteur details */}
                    {selectedEmployeeStats.hasDriver && (
                      <>
                        <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-3.5">
                          <span className="text-[8.5px] text-slate-400 uppercase font-bold block mb-1">Volume Déblayé</span>
                          <span className="text-base font-mono font-black text-white">{selectedEmployeeStats.driverStats.totalVolume.toFixed(0)} m³</span>
                        </div>
                        <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-3.5">
                          <span className="text-[8.5px] text-slate-400 uppercase font-bold block mb-1">Godets chargés</span>
                          <span className="text-base font-mono font-black text-sky-400">{selectedEmployeeStats.driverStats.totalGodets}</span>
                        </div>
                      </>
                    )}

                    {/* Team chief details */}
                    {selectedEmployeeStats.hasChief && (
                      <>
                        <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-3.5">
                          <span className="text-[8.5px] text-slate-400 uppercase font-bold block mb-1">Postes dirigés</span>
                          <span className="text-base font-mono font-black text-white">{selectedEmployeeStats.chiefStats.shiftsLed} Postes</span>
                        </div>
                        <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-3.5">
                          <span className="text-[8.5px] text-slate-400 uppercase font-bold block mb-1">Réalisation du prévu</span>
                          <span className="text-base font-mono font-black text-purple-400">{selectedEmployeeStats.chiefStats.metersAchievementRate === null ? '—' : `${toFixedFr(selectedEmployeeStats.chiefStats.metersAchievementRate, 1)}%`}</span>
                        </div>
                        <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-3.5">
                          <span className="text-[8.5px] text-slate-400 uppercase font-bold block mb-1">Métrage sous sa direction</span>
                          <span className="text-base font-mono font-black text-white">{selectedEmployeeStats.chiefStats.totalMetersUnderManagement.toFixed(0)} m</span>
                        </div>
                      </>
                    )}

                    {/* Assistant miner details */}
                    {selectedEmployeeStats.hasAssistant && (
                      <>
                        <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-3.5">
                          <span className="text-[8.5px] text-slate-400 uppercase font-bold block mb-1">Volées assistées</span>
                          <span className="text-base font-mono font-black text-white">{selectedEmployeeStats.assistantStats.roundsAssisted} volées</span>
                        </div>
                        <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-3.5">
                          <span className="text-[8.5px] text-slate-400 uppercase font-bold block mb-1">Métrage assisté</span>
                          <span className="text-base font-mono font-black text-teal-400">{toFixedFr(selectedEmployeeStats.assistantStats.totalMetersAssisted, 1)} m</span>
                        </div>
                      </>
                    )}
                  </div>
                ) : null}
              </div>

              {/* Qualitatives / Insights strengths and weaknesses */}
              {profileInsights && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[11px] pt-1">
                  <div className="bg-slate-800/40 border border-slate-800 p-4 rounded-xl space-y-2">
                    <span className="text-[8.5px] font-black text-emerald-400 uppercase tracking-wider block">Points forts observés :</span>
                    <ul className="list-disc pl-4 space-y-1.5 text-slate-300 font-medium">
                      {profileInsights.strengths.length > 0 ? (
                        profileInsights.strengths.map((str, idx) => <li key={idx}>{str}</li>)
                      ) : (
                        <li>{!selectedEmployeeStats?.hasAnyActivity ? 'Aucune activité enregistrée dans les registres scellés.' : profileInsights.hasCriterion ? 'Aucun point fort relevé.' : 'Aucun critère d\'évaluation défini pour ce profil (voir les indicateurs ci-dessus).'}</li>
                      )}
                    </ul>
                  </div>

                  <div className="bg-slate-800/40 border border-slate-800 p-4 rounded-xl space-y-2">
                    <span className="text-[8.5px] font-black text-amber-400 uppercase tracking-wider block">Pistes d'amélioration technique :</span>
                    <ul className="list-disc pl-4 space-y-1.5 text-slate-300 font-medium">
                      {profileInsights.weaknesses.length > 0 ? (
                        profileInsights.weaknesses.map((weak, idx) => <li key={idx}>{weak}</li>)
                      ) : (
                        <li>{!selectedEmployeeStats?.hasAnyActivity ? 'Aucune activité enregistrée dans les registres scellés.' : profileInsights.hasCriterion ? 'Aucun écart relevé sur l\'historique scellé.' : 'Aucun critère d\'évaluation défini pour ce profil.'}</li>
                      )}
                    </ul>
                  </div>

                  {profileInsights.neutral.length > 0 && (
                    <div className="md:col-span-2 bg-slate-800/40 border border-slate-800 p-4 rounded-xl space-y-2">
                      <span className="text-[8.5px] font-black text-slate-400 uppercase tracking-wider block">Niveau acceptable :</span>
                      <ul className="list-disc pl-4 space-y-1.5 text-slate-300 font-medium">
                        {profileInsights.neutral.map((n, idx) => <li key={idx}>{n}</li>)}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="bg-white border border-gray-100 rounded-3xl p-8 text-center text-slate-400 uppercase font-black text-[10px]">
              Aucun collaborateur sélectionné pour l'affichage de son passeport premium
            </div>
          )}
        </div>

      </div>
    </div>
  );
};
