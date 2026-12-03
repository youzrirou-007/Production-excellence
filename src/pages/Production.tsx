import React, { useState, useEffect, useRef } from 'react';
import { Plus, Hammer, Clock, X, TrendingUp, Sparkles, AlertTriangle, Save, RotateCcw, CheckCircle, Info, Layers, Wrench, Gauge, Trash2, Clock3, UserCheck, User, Lock, Pencil, Sun, CloudSun, Moon, Siren, Calendar, ClipboardList, Archive, Package, BookOpen, Star, HelpCircle } from 'lucide-react';
import { collection, query, onSnapshot, setDoc, doc, where, getDoc, runTransaction, serverTimestamp, deleteField } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { useSite } from '../contexts/SiteContext';
import { getDocId } from '../lib/siteHelpers';
import { barLabelOf, classifyYieldOrNull, countsInYieldAverage } from '../lib/yieldClassification';
import { ADVANCE_TYPES, ALL_BARS, ANNEX_TYPES, addToBarTotals, advanceOf, advanceTypeOfRow, allowedBars, annexTypesOf, barOfRow, barsIn, chantierAdvanceTypes, chantierSection, defaultBar, normalizeAdvanceTypeName, parseBar, parseSection, readAnnexType, sectionOfRow as sectionOfMinageRow, theoreticalExplosives, type AdvanceType, type BarTotalsMap, type BarType, type ChantierSondage, type SectionM2 } from '../lib/operationTypes';
import { YieldByBar } from '../components/YieldByBar';
import { AnnexRealCell } from '../components/registre/AnnexRealCell';
import { annexDetailText, annexFieldsReset, tenth, whole } from '../lib/annexPlanRow';
import { annexRowsMissingDone, finalizeAnnexRowAtSeal, sondageRowsWithoutSondage } from '../lib/annexRegisterRow';
import { sondageStatus } from '../lib/annexReport';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { countPendingMinageGaps, isResolvedStatus } from '../lib/nonRealisation';
import {
  PRESENCE_ACTIVITY, PRESENCE_CAUSES, PRESENCE_CAUSE_AUTRE, PRESENCE_CAUSE_CHANGEMENT_POSTE, PRESENCE_POSTE_LABELS,
  buildPresenceExplanation, detectPresenceGapsForDoc, describeReplacements, isPresenceTracked, presenceCauseById,
  type PresenceGap,
} from '../lib/planPresence';
import { computeChantierRealMeterage } from '../lib/chantierProgress';
import { getWagonsTargetForRegisterDate, normalizeWagonsHistory, readWagonsTarget, WagonsTargetEntry } from '../lib/wagonsTarget';
import { isSealedRegister, effectiveRegisterStatus } from '../lib/registerStatus';
import { monthKeyForDate, ClosuresMap } from '../lib/closurePeriods';
import { buildAlignedDays } from '../lib/alignedDays';
import { buildDaySummaries } from '../lib/daySummaries';
import { toFixedFr } from '../lib/formatNumber';
import { serverNow, serverIso } from '../lib/serverClock';
import { actorFromAuth, buildAuditEntry } from '../lib/auditTrail';
import { submitApprovalRequest, formatDateTimeFr, type ApprovalRequest } from '../lib/approvals';
import { UNSEAL_REASON_MIN, buildUnsealWrite, firstSealedMsOf, isDateInClosedMonth, isUnsealWindowOpen, sealDocRef, unsealWindowEndsAt } from '../lib/registerSeal';
import { format } from 'date-fns';
import bannerExcellenceImg from '../assets/images/Banner excellence.jpg';
import { confirmDialog, infoDialog } from '../components/ConfirmHost';
import { notify } from '../components/ToastHost';
import { KpiCard } from '../components/KpiCard';
import { subscribeShared } from '../lib/sharedData';

// Aucune donnée fictive de secours (secteurs, employés, engins) : si une collection est vide
// ou inaccessible, l'écran reste vide plutôt que d'afficher de faux noms.

// Capacités godets par type d'engin LHD (en m³ foisonné)
const LHD_BUCKET_CAPACITY: Record<string, number> = {
  'ST2D': 1.7,
  'ST2D 1': 1.7,
  'ST2D 3': 1.7,
  'ST2D 4': 1.7,
  'ST2D 5': 1.7,
  'ST2D 6': 1.7,
  'ST2G': 2.0,
};

const DEFAULT_BUCKET_CAPACITY = 1.7; // ST2D (engin dominant Imiter) — plus conservateur

const getBucketCapacity = (engineCode: string, customCapacities?: Record<string, number>): number => {
  if (!engineCode) return DEFAULT_BUCKET_CAPACITY;
  const upperCode = engineCode.toUpperCase().trim();

  if (customCapacities) {
    if (customCapacities[upperCode] !== undefined) return Number(customCapacities[upperCode]);
    const prefix = Object.keys(customCapacities).find(key => upperCode.startsWith(key.toUpperCase().trim()));
    if (prefix && customCapacities[prefix] !== undefined) return Number(customCapacities[prefix]);
  }

  if (LHD_BUCKET_CAPACITY[upperCode] !== undefined) return LHD_BUCKET_CAPACITY[upperCode];
  const staticPrefix = Object.keys(LHD_BUCKET_CAPACITY).find(key => upperCode.startsWith(key.toUpperCase()));
  return staticPrefix ? LHD_BUCKET_CAPACITY[staticPrefix] : DEFAULT_BUCKET_CAPACITY;
};

function calculateDuration(startTime: string, endTime: string): number {
  if (!startTime || !endTime) return 0;
  const s = startTime.trim();
  const e = endTime.trim();
  const timeRegex = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/;
  if (!timeRegex.test(s) || !timeRegex.test(e)) return 0;
  
  const [startH, startM] = s.split(':').map(Number);
  const [endH, endM] = e.split(':').map(Number);
  
  if (isNaN(startH) || isNaN(startM) || isNaN(endH) || isNaN(endM)) return 0;
  
  let startMinutes = startH * 60 + startM;
  let endMinutes = endH * 60 + endM;
  
  if (endMinutes < startMinutes) {
    endMinutes += 24 * 60;
  }
  
  const durationMinutes = endMinutes - startMinutes;
  return durationMinutes / 60;
}

// Dynamic interfaces for Excel Sheets
interface ExcelMinage {
  sector: string; // Imiter 1, Imiter 2, Imiter Est
  chantierId: string; // selected from master chantiers list
  chiefMatricule: string;
  chiefName: string;
  minerMatricule: string;
  minerName: string;
  assistantMatricule: string;
  assistantName: string;
  /** Section de la ligne (4, 9 ou 12 m²) ; null = non saisie (jamais devinée). */
  gallerySize: number | null;
  /** Type d'avancement de la ligne (Avancement, Cheminée, Creusement divers). */
  advanceType?: AdvanceType | '';
  plannedHoles: number;
  realHoles: number; // trous forés
  chargedHoles?: number; // Trous chargés d'explosifs
  emptyHoles?: number; // Trous forés mais non chargés
  plannedRounds: number;
  realRounds: number; // Nombre de volées
  barType?: BarType;
  meterage: number; // volées × avancée de la barre (Administration)
  realMeterage: number; // métrage arraché (new field)
  anfo: number; // ANFO kg
  tovex: number; // tovex kg
  amorces: number;
  volee_ratee?: boolean;
}

interface ExcelDeblayage {
  chantierId: string; // Selected sector (Imiter 1, 2, Est)
  driverMatricule: string;
  driverName: string;
  engineId: string; // Selected engine LHD
  engineCode: string;
  godets: number;
  volumeEstimated: number; // godets * getBucketCapacity(engineCode, customCapacities)
  gasoil: number; // quantité gasoil prise
  lubrifiant1: string; // selected oil type 1
  lubrifiant1Qty: number; // Qty taken
  lubrifiant2: string; // selected oil type 2
  lubrifiant2Qty: number; // Qty taken
  startTime: string; // heure de début
  endTime: string; // heure de finition
  sector?: string; // sector group name
}

interface ExcelExtraction {
  treuilliste: string;
  equipier1: string;
  equipier2: string;
  equipier3: string;
  equipier4: string;
  wagonsActual: number; // wagons chargés
  wagonsTarget: number; // 45
  sterileBureImiterEst: number; // stérile wagons
  startTime: string; // Heure début
  endTime: string; // Heure finit
  chantierName?: string; // Optional site title
}

interface ExcelMaintenance {
  roleLabel: string; // Dropdown role prévu (eg, MECANICIEN, CHAUDRONNIER, etc.)
  agentMatricule: string;
  agentName: string;
  engineId: string;
  engineCode: string;
  hoursSpent: number;
  workDescription: string;
}

interface ExcelBoulonnage {
  sectorGroup?: string;
  chantierId: string;
  minerMatricule: string;
  minerName: string;
  assistantMatricule: string;
  assistantName: string;
  /** Type de travail annexe : 6 types officiels ou type ajouté dans l'Administration. */
  type: string;
  plannedBolts: number;
  realBolts: number;
  /** Trous des boulons (comptés à part, jamais dans les trous de minage). */
  realHoles?: number;
  hasGrillage: boolean;
  grillageQuantity: number;
  /** FAIT / NON FAIT (boulonnage : écrit au scellement ; autres types : choisi). */
  done?: boolean;
  sondageId?: string | null;
  sondageName?: string | null;
  plannedMeters?: number | null;
  realMeters?: number | null;
  sondageEnd?: 'fini' | null;
  volee_ratee?: boolean;
  anchorHoles?: number | null;
  anchorBar?: BarType | null;
  anchorLengthM?: number | null;
  madObject?: string;
  hours?: number | null;
  annexRemark?: string;
  petards?: number | null;
  amorces?: number;
  tovex?: number;
  anfo?: number;
}

interface ExcelRow<T> {
  rowId: string;
  plan: T;
  reel: T;
}

// ----------------------------------------------------
// SMART REUSABLE COMPONENT FOR EMPLOYEE SELECTION & ALERTS
// ----------------------------------------------------
interface EmployeeCellProps {
  matricule: string;
  name?: string;
  onChange: (mat: string, resolvedName: string) => void;
  employees: any[];
  placeholder?: string;
  hideNameLabel?: boolean;
  /** Matricule PLANIFIÉ à cette place : s'il diffère du réalisé, la cellule affiche « Remplace : NOM (matricule) ». */
  plannedMatricule?: string;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  disabled?: boolean;
}

const EmployeeCell: React.FC<EmployeeCellProps> = ({ matricule, name, onChange, employees, placeholder = "Matricule...", onKeyDown, disabled = false, plannedMatricule }) => {
  const [typed, setTyped] = React.useState(matricule || '');
  // Hors saisie, la cellule affiche le NOM de la personne (le matricule reste visible à droite) ; au clic, on tape un nom ou un matricule.
  const [focused, setFocused] = React.useState(false);
  const [isOpen, setIsOpen] = React.useState(false);
  const [highlightIndex, setHighlightIndex] = React.useState(-1); // navigation clavier
  const [direction, setDirection] = React.useState<'up' | 'down'>('down');
  const containerRef = React.useRef<HTMLDivElement>(null);
  const listRef = React.useRef<HTMLDivElement>(null);

  const typedRef = React.useRef(typed);
  React.useEffect(() => {
    typedRef.current = typed;
  }, [typed]);

  const matriculeRef = React.useRef(matricule);
  React.useEffect(() => {
    matriculeRef.current = matricule;
  }, [matricule]);

  // Toujours la DERNIÈRE fonction onChange : le délai de 250 ms du blur ne doit jamais rappeler une version périmée
  // (ligne supprimée ou déplacée entre-temps).
  const onChangeRef = React.useRef(onChange);
  onChangeRef.current = onChange;

  React.useEffect(() => {
    setTyped(matricule || '');
  }, [matricule]);

  React.useEffect(() => {
    if (!isOpen) setHighlightIndex(-1);
  }, [isOpen]);

  // Ouvre le menu vers le HAUT quand l'espace sous le champ est insuffisant (lignes du bas).
  React.useEffect(() => {
    if (!isOpen) return;
    const update = () => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      const MENU_H = 180; // max-h-36 ≈ 144px + marge
      setDirection(spaceBelow < MENU_H && spaceAbove > spaceBelow ? 'up' : 'down');
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [isOpen]);

  // Only consider active employees for the search list!
  const activeEmps = React.useMemo(() => {
    return (employees || []).filter(e => e.status === 'actif');
  }, [employees]);

  // Try to find exact match in active list or by matching the typed value
  const exactEmp = React.useMemo(() => {
    const q = typed.trim().toUpperCase();
    if (!q) return null;
    // Toute la liste (actifs ET anciens) : un ancien registre où figure un salarié parti depuis reste valide.
    return (employees || []).find(
      e => (e.matricule || '').toUpperCase().trim() === q ||
           `${e.nom || ''} ${e.prenom || ''}`.toUpperCase().trim() === q ||
           `${e.prenom || ''} ${e.nom || ''}`.toUpperCase().trim() === q
    );
  }, [typed, employees]);

  const query = typed.trim().toLowerCase();

  // Filter active employees matching query
  const suggestions = React.useMemo(() => {
    if (!query || exactEmp) return [];
    return activeEmps.filter(emp => {
      const m = (emp.matricule || '').toLowerCase();
      const fullName = `${emp.nom || ''} ${emp.prenom || ''}`.toLowerCase();
      const reverseFullName = `${emp.prenom || ''} ${emp.nom || ''}`.toLowerCase();
      return m.includes(query) || fullName.includes(query) || reverseFullName.includes(query);
    });
  }, [query, exactEmp, activeEmps]);

  const [rejectedMsg, setRejectedMsg] = useState<string | null>(null);
  const rejectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (rejectTimerRef.current) clearTimeout(rejectTimerRef.current); }, []);
  const rejectUnknown = (raw: string) => {
    const t = (raw || '').trim().toUpperCase();
    setTyped(matriculeRef.current || '');
    setRejectedMsg(`« ${t} » refusé : matricule inconnu ou inactif`);
    if (rejectTimerRef.current) clearTimeout(rejectTimerRef.current);
    rejectTimerRef.current = setTimeout(() => setRejectedMsg(null), 4000);
  };
  // inconnu de la base RH : signalé en permanence hors saisie (et pendant la saisie quand plus rien ne correspond)
  const isInvalid = typed.trim().length > 0 && !exactEmp && (!focused || suggestions.length === 0);

  const handleSelect = (emp: any) => {
    // refs mises à jour TOUT DE SUITE : Tab/Entrée déplace le focus avant le re-rendu, et le blur doit déjà voir le choix
    typedRef.current = emp.matricule;
    matriculeRef.current = emp.matricule;
    setTyped(emp.matricule);
    onChange(emp.matricule, `${emp.nom} ${emp.prenom}`);
    setIsOpen(false);
    setHighlightIndex(-1);
  };

  const visibleSuggestions = suggestions.slice(0, 10);

  // Fait défiler l'élément surligné dans la vue (navigation clavier).
  React.useEffect(() => {
    if (!isOpen || highlightIndex < 0 || !listRef.current) return;
    const el = listRef.current.querySelector<HTMLElement>(`[data-sugg-index="${highlightIndex}"]`);
    if (el) el.scrollIntoView({ block: 'nearest' });
  }, [highlightIndex, isOpen]);

  return (
    <div ref={containerRef} className="relative w-full min-w-[130px]">
      <div className={`flex items-center transition-all px-1 py-0.5 border rounded ${disabled ? 'bg-slate-50 border-slate-200 opacity-80 cursor-not-allowed' : isInvalid ? 'border-red-500 bg-red-50/70 border-2' : 'border-slate-200 focus-within:border-sky-400 focus-within:ring-1 focus-within:ring-sky-400'} has-[:disabled]:bg-slate-50 has-[:disabled]:border-slate-200 has-[:disabled]:opacity-80 has-[:disabled]:cursor-not-allowed`}>
        <input
          type="text"
          placeholder={placeholder}
          value={!focused && exactEmp ? `${exactEmp.nom || ''} ${exactEmp.prenom || ''}`.trim() || typed : typed}
          title={exactEmp ? `${exactEmp.nom || ''} ${exactEmp.prenom || ''} — ${exactEmp.matricule}${exactEmp.fonction ? ` (${exactEmp.fonction})` : ''}` : undefined}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              if (visibleSuggestions.length > 0) {
                e.preventDefault();
                if (!isOpen) setIsOpen(true);
                setHighlightIndex(prev => (prev + 1) % visibleSuggestions.length);
              } else if (onKeyDown) {
                onKeyDown(e); // aucune suggestion : la flèche déplace vers la ligne suivante
              }
              return;
            }
            if (e.key === 'ArrowUp') {
              if (visibleSuggestions.length > 0) {
                e.preventDefault();
                if (!isOpen) setIsOpen(true);
                setHighlightIndex(prev => (prev <= 0 ? visibleSuggestions.length - 1 : prev - 1));
              } else if (onKeyDown) {
                onKeyDown(e); // aucune suggestion : la flèche déplace vers la ligne précédente
              }
              return;
            }
            if (e.key === 'Escape') {
              setIsOpen(false);
              setHighlightIndex(-1);
              return;
            }
            if (e.key === 'Enter' || e.key === 'Tab') {
              const isTab = e.key === 'Tab';
              // Élément surligné au clavier prioritaire : on le choisit.
              // Tab garde son déplacement natif vers la case suivante (on ne bloque pas, on n'appelle pas la nav Excel).
              if (isOpen && highlightIndex >= 0 && highlightIndex < visibleSuggestions.length) {
                handleSelect(visibleSuggestions[highlightIndex]);
                if (!isTab) { e.preventDefault(); if (onKeyDown) onKeyDown(e); }
                return;
              }
              // inactif (statut ≠ « actif ») : accepté seulement s'il est DÉJÀ la valeur enregistrée de la case
              const exactOk = !!exactEmp && (exactEmp.status === 'actif' || (exactEmp.matricule || '').toUpperCase().trim() === (matriculeRef.current || '').trim().toUpperCase());
              if (exactEmp && exactOk) {
                handleSelect(exactEmp);
              } else if (exactEmp) {
                // inactif saisi : REFUSÉ (Entrée ici ; Tab est refusé par onBlur juste après)
                if (!isTab) rejectUnknown(typed);
                setIsOpen(false);
              } else if (typed.trim() === '') {
                onChange('', '');
                setIsOpen(false);
              } else if (e.key === 'Enter' && visibleSuggestions.length > 0) {
                // Seule la touche Entrée (ou le clic) choisit le 1er nom proposé ; Tab passe à la case suivante sans choisir.
                handleSelect(visibleSuggestions[0]);
              } else if (isTab) {
                setIsOpen(false);
              } else {
                // matricule inconnu : REFUSÉ, la case reprend sa valeur d'avant
                rejectUnknown(typed);
                setIsOpen(false);
              }
              // Tab : laisser le navigateur passer à la case suivante ; ne pas déclencher la nav clavier Excel
              if (isTab) return;
            }
            if (onKeyDown) onKeyDown(e);
          }}
          disabled={disabled}
          onChange={(e) => {
            if (disabled) return;
            const val = e.target.value;
            setTyped(val);
            setIsOpen(true);
            
            const matched = activeEmps.find(
              emp => (emp.matricule || '').toUpperCase().trim() === val.toUpperCase().trim() ||
                     `${emp.nom || ''} ${emp.prenom || ''}`.toUpperCase().trim() === val.toUpperCase().trim() ||
                     `${emp.prenom || ''} ${emp.nom || ''}`.toUpperCase().trim() === val.toUpperCase().trim()
            );
            if (matched) {
              onChange(matched.matricule, `${matched.nom} ${matched.prenom}`);
            }
          }}
          onFocus={(e) => {
            setFocused(true);
            const el = e.currentTarget;
            requestAnimationFrame(() => { try { el.select(); } catch { /* champ retiré */ } });
            if (!disabled) setIsOpen(true);
          }}
          onBlur={() => {
            setFocused(false);
            // traité tout de suite (plus de délai) : les propositions se choisissent au « mousedown » sans quitter la case
            (() => {
              setIsOpen(false);
              const q = typedRef.current.trim().toUpperCase();
              const current = (matriculeRef.current || '').trim().toUpperCase();
              const matched = (employees || []).find(
                emp => (emp.matricule || '').toUpperCase().trim() === q ||
                       `${emp.nom || ''} ${emp.prenom || ''}`.toUpperCase().trim() === q ||
                       `${emp.prenom || ''} ${emp.nom || ''}`.toUpperCase().trim() === q
              );
              // inactif (statut ≠ « actif ») : REFUSÉ à la saisie, comme en Planification. Seule exception : la valeur DÉJÀ enregistrée dans la case (ancien registre) reste telle quelle.
              const matchedOk = !!matched && (matched.status === 'actif' || (matched.matricule || '').toUpperCase().trim() === current);
              if (matched && matchedOk) {
                setTyped(matched.matricule);
                // rien ne change : on ne réécrit pas la ligne
                if ((matched.matricule || '').toUpperCase().trim() !== current) onChangeRef.current(matched.matricule, `${matched.nom} ${matched.prenom}`);
              } else {
                if (q === '') {
                  if (current !== '') onChangeRef.current('', '');
                } else if (q !== current) {
                  // matricule inconnu ou inactif : REFUSÉ, jamais écrit dans le registre
                  rejectUnknown(q);
                }
              }
            })();
          }}
          className={`w-full min-w-0 text-[10px] font-bold text-slate-800 bg-transparent py-0.5 px-1 outline-none placeholder-slate-400 truncate ${!focused && exactEmp ? '' : 'font-mono uppercase'}`}
        />
        {exactEmp && !focused && (
          <span className="text-[8.5px] font-mono font-black bg-slate-100 text-slate-500 px-1 rounded shrink-0">
            {exactEmp.matricule}
          </span>
        )}
      </div>

      {rejectedMsg && (
        <div role="alert" className="text-[8px] text-red-800 bg-red-50 border border-red-200 font-extrabold mt-0.5 truncate px-1 py-0.5 rounded" title={rejectedMsg}>
          {rejectedMsg}
        </div>
      )}
      {isInvalid && !rejectedMsg && (
        <div className="text-[8px] text-red-800 bg-red-50 border border-red-200 font-extrabold mt-0.5 truncate px-1 py-0.5 rounded flex items-center gap-1 select-none">
          <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0 inline-block"></span>
          <span className="truncate">Matricule inconnu</span>
        </div>
      )}
      {exactEmp && exactEmp.status !== 'actif' && !focused && (
        <div className="text-[8px] text-slate-600 bg-slate-100 border border-slate-200 font-bold mt-0.5 truncate px-1 py-0.5 rounded select-none" title="Ce salarié n'est plus dans l'effectif actif">
          Hors effectif actif
        </div>
      )}

      {isOpen && visibleSuggestions.length > 0 && (
        <div ref={listRef} className={`absolute left-0 right-0 max-h-36 overflow-y-auto bg-white border border-slate-200 shadow-xl rounded z-50 divide-y divide-slate-100 ${direction === 'up' ? 'bottom-full mb-1' : 'top-full mt-1'}`}>
          {visibleSuggestions.map((emp, i) => {
            const empName = `${emp.nom} ${emp.prenom}`;
            return (
              <button
                key={emp.id || emp.matricule}
                type="button"
                data-sugg-index={i}
                onMouseEnter={() => setHighlightIndex(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelect(emp);
                }}
                className={`w-full text-left px-2 py-1 transition-colors flex items-center justify-between text-[10px] ${highlightIndex === i ? 'bg-amber-50 ring-2 ring-inset ring-[#b8860b]' : 'hover:bg-sky-50'}`}
              >
                <div className="font-bold flex flex-col truncate pr-1">
                  <span className="text-slate-800 uppercase truncate">{empName}</span>
                  <span className="text-[8px] text-slate-400 uppercase tracking-wider">{emp.fonction}</span>
                </div>
                <span className="font-mono text-[9px] font-black bg-slate-100 px-1 rounded text-slate-500 shrink-0">
                  {emp.matricule}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {(() => {
        const pm = (plannedMatricule || '').trim().toUpperCase();
        const cur = (matricule || '').trim().toUpperCase();
        if (!pm || pm === cur) return null;
        const pe = (employees || []).find(e => (e.matricule || '').trim().toUpperCase() === pm);
        const pName = pe ? `${pe.nom || ''} ${pe.prenom || ''}`.trim() : '';
        return (
          <div className="text-[8.5px] text-amber-800 bg-amber-50 border border-amber-200 font-bold mt-0.5 truncate px-1 py-px rounded" title={`Planifié : ${pName ? `${pName} ` : ''}(${pm})`}>
            {cur ? 'Remplace' : 'Planifié'} : {pName ? `${pName} ` : ''}({pm})
          </div>
        );
      })()}
    </div>
  );
};

// 30-minute interval helper for easy select inputs
const timeOptions = Array.from({ length: 48 }, (_, i) => {
  const h = Math.floor(i / 2);
  const m = (i % 2) * 30;
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
});

const renderTimeSelect = (value: string, onChange: (val: string) => void, onKeyDown?: (e: React.KeyboardEvent<HTMLSelectElement>) => void) => {
  const options = [...timeOptions];
  if (value && !options.includes(value)) {
    options.push(value);
    options.sort();
  }
  return (
    <select
      value={value || ''}
      onChange={e => onChange(e.target.value)}
      onKeyDown={onKeyDown}
      className="w-full font-mono text-center border border-slate-200 p-1 text-[11px] rounded-none outline-none font-bold text-slate-700 bg-white cursor-pointer hover:border-slate-300 focus:border-[#8B0000]"
    >
      <option value="">--:--</option>
      {options.map(t => (
        <option key={t} value={t}>{t}</option>
      ))}
    </select>
  );
};

export const Production: React.FC = () => {
  const { user, profile } = useAuth();
  const { activeSiteId } = useSite();

  // Navigation clavier façon Excel (même comportement que la page Planification) :
  //  - Entrée ou flèche bas : même colonne, ligne suivante ; flèche haut : ligne précédente ;
  //  - flèche droite / gauche : colonne suivante / précédente (quand le curseur est au bout du texte) ;
  //  - dans une case numérique, les flèches haut / bas changent la valeur : Maj + flèche pour se déplacer.
  // Hors tableau (fiches), Entrée passe au champ suivant de la fiche.
  const FOCUSABLE = 'input:not([disabled]):not([readonly]):not([type="hidden"]), select:not([disabled])';
  const focusCell = (el: Element | null | undefined) => {
    const tgt = el?.querySelector(FOCUSABLE) as HTMLInputElement | HTMLSelectElement | null;
    if (!tgt) return false;
    tgt.focus();
    if (tgt instanceof HTMLInputElement) tgt.select();
    return true;
  };
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>) => {
    const isEnter = e.key === 'Enter';
    const isUp = e.key === 'ArrowUp';
    const isDown = e.key === 'ArrowDown';
    const isLeft = e.key === 'ArrowLeft';
    const isRight = e.key === 'ArrowRight';
    if (!isEnter && !isUp && !isDown && !isLeft && !isRight) return;

    const input = e.target as HTMLElement;
    if (!input || input instanceof HTMLTextAreaElement) return; // zone de texte : les flèches restent au texte

    const isNumber = input instanceof HTMLInputElement && input.type === 'number';
    if (isNumber && (isUp || isDown) && !e.shiftKey) return; // la flèche change la valeur du nombre

    const td = input.closest('td');
    const tr = input.closest('tr');
    const table = tr?.closest('table');

    // En-tête de secteur (Chef / Boutefeu / Adjoint) : une seule grande cellule (colSpan) → on passe d'un champ à l'autre
    // à l'intérieur de cette cellule, sinon Entrée et les flèches restaient bloquées.
    if (td && (td as HTMLTableCellElement).colSpan > 1) {
      const fields = Array.from(td.querySelectorAll(FOCUSABLE)) as HTMLElement[];
      const at = fields.indexOf(input);
      if (at === -1) return;
      const forward = isEnter || isDown || isRight;
      if (!forward && !(isUp || isLeft)) return;
      if ((isLeft || isRight) && input instanceof HTMLInputElement && input.value &&
          input.selectionStart !== (isRight ? input.value.length : 0)) return; // curseur encore dans le texte
      const nxt = fields[at + (forward ? 1 : -1)];
      if (nxt) {
        e.preventDefault();
        nxt.focus();
        if (nxt instanceof HTMLInputElement) nxt.select();
      }
      return;
    }

    if (td && tr && table) {
      const rows = Array.from(table.querySelectorAll('tbody tr')) as HTMLTableRowElement[];
      const rowIndex = rows.indexOf(tr as HTMLTableRowElement);
      const cells = Array.from(tr.querySelectorAll('td')) as HTMLTableCellElement[];
      const colIndex = cells.indexOf(td as HTMLTableCellElement);

      if (isDown || isEnter || isUp) {
        e.preventDefault();
        const step = isUp ? -1 : 1;
        for (let r = rowIndex + step; r >= 0 && r < rows.length; r += step) {
          const cell = Array.from(rows[r].querySelectorAll('td'))[colIndex];
          if (focusCell(cell)) break;
        }
        return;
      }

      // Gauche / droite : seulement quand le curseur est au bout du texte (ou dans une liste / un nombre).
      const atEdge = input instanceof HTMLSelectElement || isNumber ||
        (input instanceof HTMLInputElement && (!input.value || input.selectionStart === (isRight ? input.value.length : 0)));
      if (!atEdge) return;
      e.preventDefault();
      const step = isRight ? 1 : -1;
      for (let c = colIndex + step; c >= 0 && c < cells.length; c += step) {
        if (focusCell(cells[c])) break;
      }
      return;
    }

    // Fiches (hors tableau) : Entrée passe au champ suivant.
    if (isEnter) {
      e.preventDefault();
      const cardElement = input.closest('[data-card-container]');
      if (cardElement) {
        const focusables = Array.from(cardElement.querySelectorAll('input, select, button')) as HTMLElement[];
        const currentIndex = focusables.indexOf(input);
        if (currentIndex !== -1) {
          for (let nextIndex = currentIndex + 1; nextIndex < focusables.length; nextIndex++) {
            const nextEl = focusables[nextIndex];
            if ((nextEl.tagName === 'INPUT' || nextEl.tagName === 'SELECT') && !(nextEl as any).disabled && !(nextEl as any).readOnly) {
              nextEl.focus();
              if (nextEl.tagName === 'INPUT') (nextEl as HTMLInputElement).select?.();
              break;
            }
          }
        }
      }
    }
  };
  
  // App views: 'sheet' (Excel Mode) or 'history' (Consolidated list)
  const [viewMode, setViewMode] = useState<'sheet' | 'history'>('sheet');
  const [activeSheetTab, setActiveSheetTab] = useState<'minage' | 'deblayage' | 'extraction' | 'maintenance' | 'boulonnage'>('minage');
  // Types de travaux annexes : 6 types officiels + types ajoutés dans l'Administration
  const { settings: rawPlatformSettingsForAnnex } = usePlatformSettings();
  const annexTypeList = React.useMemo(() => annexTypesOf(rawPlatformSettingsForAnnex), [rawPlatformSettingsForAnnex]);
  
  // Core filters
  const [selectedDate, setSelectedDate] = useState(() => format(new Date(serverNow()), 'yyyy-MM-dd'));

  // Platform Settings State
  const [platformSettings, setPlatformSettings] = useState<{
    sectors: string[];
    engines: string[];
    oils: string[];
    defaultWagonsTarget?: number;
    wagonsTargetHistory?: WagonsTargetEntry[];
    advance_18m?: number;
    advance_24m?: number;
    lhdBucketCapacities?: Record<string, number>;
  }>({
    sectors: ['Imiter 1', 'Imiter 2', 'Imiter Est'],
    engines: ['ST2D 1', 'ST2D 3', 'ST2D 4', 'ST2D 5', 'ST2D 6', 'ST2G'],
    oils: ['Huile Moteur 15W40', 'Huile Hydraulique HV46', 'Huile Hydraulique HV68', 'Huile Transmission SAE30', 'Huile Transmission SAE50', 'Graisse Extrême Pression'],
    defaultWagonsTarget: 45,
    advance_18m: 1.7,
    advance_24m: 2.3
  });

  const [isMonthClosed, setIsMonthClosed] = useState(false);

  // Objectif de wagons par poste de la journée affichée : valeur en vigueur à la date du planning (veille du registre).
  // Les anciennes dates gardent leur objectif d'origine ; une cible déjà enregistrée sur une ligne (même 0) n'est jamais écrasée.
  const wagonsTargetOfRegisterDay = getWagonsTargetForRegisterDate(platformSettings, selectedDate);

  // Premier scellement du registre affiché (document write-once `production_seals`, heure serveur) : point de départ de la
  // fenêtre de descellement libre de 48 h pour le terrain. `null` = inconnu (registre scellé avant cette règle, ou pas encore scellé).
  const [firstSealedMs, setFirstSealedMs] = useState<number | null>(null);
  // Demande de descellement (> 48 h) déjà envoyée par l'utilisateur pour le registre affiché, en attente de la Direction.
  const [pendingUnsealRequest, setPendingUnsealRequest] = useState<ApprovalRequest | null>(null);
  // Dialogue « motif » du descellement (direct) ou de la demande à la Direction.
  const [unsealDialog, setUnsealDialog] = useState<{ mode: 'direct' | 'request'; reason: string; busy: boolean; error: string } | null>(null);
  // Fait avancer l'affichage du compte à rebours de la fenêtre de 48 h (une fois par minute).
  const [, setClockTick] = useState(0);

  // Master lists from Firebase
  // Carte complète des clôtures (Règle B) + mois sélectionné pour filtrer les Archives par mois de clôture.
  const [closuresMap, setClosuresMap] = useState<ClosuresMap>({});
  const [archiveMonth, setArchiveMonth] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [chantiers, setChantiers] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [plannings, setPlannings] = useState<any[]>([]);
  const [allPlanningSheets, setAllPlanningSheets] = useState<any[]>([]);
  const [allProductionDocs, setAllProductionDocs] = useState<any[]>([]);
  // Métrage réel cumulé par chantier, calculé depuis les registres journaliers (jamais depuis le champ manuel `currentMeterage`)
  const chantierRealMeterageMap = React.useMemo(() => {
    const map: Record<string, number> = {};
    chantiers.forEach(c => {
      map[c.id] = computeChantierRealMeterage(allProductionDocs, c, chantiers);
    });
    return map;
  }, [chantiers, allProductionDocs]);
  const [loading, setLoading] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [isTemplateLoaded, setIsTemplateLoaded] = useState(false);
  const [templateDateHint, setTemplateDateHint] = useState('');
  const [noPlanFound, setNoPlanFound] = useState(false);
  const [planFoundType, setPlanFoundType] = useState<'same_date' | 'yesterday' | 'none'>('none');
  const [structureEditMode, setStructureEditMode] = useState<boolean>(false);
  
  // Chef checklist modal states for Module 2
  const [showChefChecklistModal, setShowChefChecklistModal] = useState(false);
  const [checklistAlignment, setChecklistAlignment] = useState<'conforme' | 'non_conforme' | null>(null);
  const [checklistDepth, setChecklistDepth] = useState<'conforme' | 'non_conforme' | null>(null);
  const [checklistTamping, setChecklistTamping] = useState<'conforme' | 'non_conforme' | null>(null);
  const [checklistTovex, setChecklistTovex] = useState<'conforme' | 'non_conforme' | null>(null);
  const [checklistSequence, setChecklistSequence] = useState<'conforme' | 'non_conforme' | null>(null);
  
  // Custom non-blocking popups
  // Explications déjà traitées pour la date affichée (expliquées ou « non justifiées »).
  const [resolvedExplanationIds, setResolvedExplanationIds] = useState<ReadonlySet<string>>(() => new Set<string>());
  // Causes d'absence déjà enregistrées pour la date affichée (personnel planifié absent du réalisé).
  const [presenceExplanations, setPresenceExplanations] = useState<Record<string, any>>({});

  useEffect(() => {
    if (!user || !selectedDate) return;

    const q = query(
      collection(db, 'non_realisation_explanations'),
      where('date', '==', selectedDate)
    );

    const unsub = onSnapshot(q, (snap) => {
      const ids = new Set<string>();
      const presence: Record<string, any> = {};
      snap.docs.forEach(d => {
        const data = d.data();
        if (isResolvedStatus(data.status)) ids.add(d.id);
        if (data.activity === PRESENCE_ACTIVITY) presence[d.id] = data;
      });
      setResolvedExplanationIds(ids);
      setPresenceExplanations(presence);
    }, (err) => {
      handleFirestoreError(err, OperationType.GET, 'non_realisation_explanations');
    });

    return () => unsub();
  }, [user, selectedDate]);

  // Écarts à justifier = volées ratées (V.R) ou à rendement faible du registre scellé, pas encore expliquées.
  const unexplainedGaps = React.useMemo(() => {
    const prodDoc = allProductionDocs.find(d => d.id === selectedDate);
    if (!prodDoc || !isSealedRegister(prodDoc)) return 0;
    return countPendingMinageGaps([{ ...prodDoc, date: prodDoc.date || selectedDate }], resolvedExplanationIds);
  }, [allProductionDocs, selectedDate, resolvedExplanationIds]);

  // Archives (Livre d'Or) : un registre scellé = une ligne, TOUJOURS recalculée depuis les registres `production` avec le même
  // moteur que le Rapport journalier, Analytics et l'Espace DT. Un registre descellé quitte les Archives ; il n'y a plus de copie figée.
  const sealedRegisterCount = React.useMemo(
    () => allProductionDocs.filter(d => isSealedRegister(d)).length,
    [allProductionDocs]
  );
  const archiveRows = React.useMemo(() => {
    const sealedDocs = allProductionDocs.filter(d => isSealedRegister(d));
    const days = buildAlignedDays({
      reportType: 'month',
      filterMonth: archiveMonth,
      closures: closuresMap,
      productionDocs: sealedDocs,
      planningSheets: allPlanningSheets,
      todayStr: format(new Date(serverNow()), 'yyyy-MM-dd')
    }).filter(d => !!d.prodDoc);
    // Attention : `Map` est ici l'icône lucide-react, pas la structure JS : on passe par un simple objet.
    const docByDate: Record<string, any> = {};
    days.forEach(d => { docByDate[d.prodDate] = d.prodDoc; });
    return buildDaySummaries(days, {
      advances: platformSettings,
      wagonsTargetOf: (registerDate: string) => getWagonsTargetForRegisterDate(platformSettings, registerDate)
    })
      .map(sum => {
        const reg = docByDate[sum.date];
        return {
          ...sum,
          secretary: reg?.sealedByName || (reg?.operator ? String(reg.operator).split('@')[0] : ''),
          lastUpdated: reg?.timestamp || ''
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [allProductionDocs, allPlanningSheets, archiveMonth, closuresMap, platformSettings]);

  const safeConfirm = (message: string, onConfirm: () => void, onCancel?: () => void) => {
    void confirmDialog({ title: 'Confirmation SMI', message, tone: /supprim|effac|écras|annul|descell|rouvr|réouv|définitiv|irréversible/i.test(message) ? 'danger' : 'primary' })
      .then((ok) => { if (ok) onConfirm(); else onCancel?.(); });
  };

  const safeAlert = (message: string, title: string = "Signalement du bureau technique", type: 'error' | 'info' | 'success' = 'info') => {
    void infoDialog({ title, message, tone: type === 'error' ? 'danger' : type === 'success' ? 'success' : 'info' });
  };
  
  // Pont d'Exportation de Planification states
  const [syncingBridge, setSyncingBridge] = useState<boolean>(false);
  const [bridgeSuccessDate, setBridgeSuccessDate] = useState<string>('');
  const [bridgeDate, setBridgeDate] = useState<string>('');

  // Excel grids state for Poste 1
  const [p1MinageRows, setP1MinageRows] = useState<ExcelRow<ExcelMinage>[]>([]);
  const [p1DeblayageRows, setP1DeblayageRows] = useState<ExcelRow<ExcelDeblayage>[]>([]);
  const [p1BoulonnageRows, setP1BoulonnageRows] = useState<ExcelRow<ExcelBoulonnage>[]>([]);
  const [p1ExtractionRowsRaw, setP1ExtractionRowsRaw] = useState<ExcelRow<ExcelExtraction>[]>([]);
  const [p1MaintenanceRows, setP1MaintenanceRows] = useState<ExcelRow<ExcelMaintenance>[]>([]);
  const [p1ChiefMatricule, setP1ChiefMatricule] = useState<string>('');
  const [p1ChiefName, setP1ChiefName] = useState<string>('');
  const [p1SecondChiefMatricule, setP1SecondChiefMatricule] = useState<string>('');
  const [p1SecondChiefName, setP1SecondChiefName] = useState<string>('');
  const [p1SectorChefs, setP1SectorChefs] = useState<{ [key: string]: { chiefMatricule: string; chiefName: string; secondChiefMatricule: string; secondChiefName: string; } }>({
    'Imiter 2': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' },
    'Imiter 1': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' },
    'Imiter Est': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' },
    'Autres / Non Classés': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' }
  });

  // Excel grids state for Poste 2
  const [p2MinageRows, setP2MinageRows] = useState<ExcelRow<ExcelMinage>[]>([]);
  const [p2DeblayageRows, setP2DeblayageRows] = useState<ExcelRow<ExcelDeblayage>[]>([]);
  const [p2BoulonnageRows, setP2BoulonnageRows] = useState<ExcelRow<ExcelBoulonnage>[]>([]);
  const [p2ExtractionRowsRaw, setP2ExtractionRowsRaw] = useState<ExcelRow<ExcelExtraction>[]>([]);
  const [p2MaintenanceRows, setP2MaintenanceRows] = useState<ExcelRow<ExcelMaintenance>[]>([]);
  const [p2ChiefMatricule, setP2ChiefMatricule] = useState<string>('');
  const [p2ChiefName, setP2ChiefName] = useState<string>('');
  const [p2SecondChiefMatricule, setP2SecondChiefMatricule] = useState<string>('');
  const [p2SecondChiefName, setP2SecondChiefName] = useState<string>('');
  const [p2SectorChefs, setP2SectorChefs] = useState<{ [key: string]: { chiefMatricule: string; chiefName: string; secondChiefMatricule: string; secondChiefName: string; } }>({
    'Imiter 2': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' },
    'Imiter 1': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' },
    'Imiter Est': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' },
    'Autres / Non Classés': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' }
  });

  // Excel grids state for Poste 3
  const [p3MinageRows, setP3MinageRows] = useState<ExcelRow<ExcelMinage>[]>([]);
  const [p3DeblayageRows, setP3DeblayageRows] = useState<ExcelRow<ExcelDeblayage>[]>([]);
  const [p3BoulonnageRows, setP3BoulonnageRows] = useState<ExcelRow<ExcelBoulonnage>[]>([]);
  const [p3ExtractionRowsRaw, setP3ExtractionRowsRaw] = useState<ExcelRow<ExcelExtraction>[]>([]);
  const [p3MaintenanceRows, setP3MaintenanceRows] = useState<ExcelRow<ExcelMaintenance>[]>([]);
  const [p3ChiefMatricule, setP3ChiefMatricule] = useState<string>('');
  const [p3ChiefName, setP3ChiefName] = useState<string>('');
  const [p3SecondChiefMatricule, setP3SecondChiefMatricule] = useState<string>('');
  const [p3SecondChiefName, setP3SecondChiefName] = useState<string>('');
  const [p3SectorChefs, setP3SectorChefs] = useState<{ [key: string]: { chiefMatricule: string; chiefName: string; secondChiefMatricule: string; secondChiefName: string; } }>({
    'Imiter 2': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' },
    'Imiter 1': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' },
    'Imiter Est': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' },
    'Autres / Non Classés': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' }
  });

  // Valeurs d'une ligne au moment où on la déclare « volée ratée » (rendues si on annule la V.R).
  const voleeRateeBackupRef = React.useRef<Record<string, Partial<ExcelMinage>>>({});

  // Boutefeu RÉEL par secteur et par poste (prérempli depuis la fiche de planification, modifiable comme toute l'équipe).
  type SectorPerson = { matricule: string; name: string };
  type PostEncadrementPlan = { sectorChiefs: Record<string, string>; sectorBoutefeus: Record<string, string> };
  const EMPTY_ENCADREMENT_PLAN: PostEncadrementPlan = { sectorChiefs: {}, sectorBoutefeus: {} };
  const [sectorBoutefeusByPost, setSectorBoutefeusByPost] = useState<Record<string, Record<string, SectorPerson>>>({ 'Poste 1': {}, 'Poste 2': {}, 'Poste 3': {} });
  // Encadrement PLANIFIÉ (chefs et boutefeux de la fiche de la veille) : sert à savoir qui était prévu et n'est pas venu.
  const [planEncadrementByPost, setPlanEncadrementByPost] = useState<Record<string, PostEncadrementPlan>>({ 'Poste 1': EMPTY_ENCADREMENT_PLAN, 'Poste 2': EMPTY_ENCADREMENT_PLAN, 'Poste 3': EMPTY_ENCADREMENT_PLAN });

  /** Chefs et boutefeux planifiés d'un poste, lus dans une fiche `daily_planning_sheets`. */
  const encadrementPlanFromSheet = (sheet: any, pName: string): PostEncadrementPlan => {
    if (!sheet) return EMPTY_ENCADREMENT_PLAN;
    const pk = pName === 'Poste 1' ? 'poste1' : pName === 'Poste 2' ? 'poste2' : 'poste3';
    const chiefsSrc = sheet?.postes?.[pk]?.sectorChiefs || sheet?.sectorChiefs?.[pName] || {};
    const bfSrc = sheet?.postes?.[pk]?.sectorBoutefeus || sheet?.sectorBoutefeus?.[pName] || {};
    const pick = (src: any) => {
      const out: Record<string, string> = {};
      ['Imiter 2', 'Imiter 1', 'Imiter Est'].forEach(sec => {
        const v = typeof src?.[sec] === 'string' ? src[sec].trim().toUpperCase() : '';
        if (v) out[sec] = v;
      });
      return out;
    };
    return { sectorChiefs: pick(chiefsSrc), sectorBoutefeus: pick(bfSrc) };
  };

  const setSectorBoutefeu = (postName: string, sectorName: string, matricule: string, name: string) => {
    setSectorBoutefeusByPost(prev => ({
      ...prev,
      [postName]: { ...(prev[postName] || {}), [sectorName]: { matricule: (matricule || '').trim().toUpperCase(), name: name || '' } }
    }));
  };

  // Helper to build default main sector-level chiefs
  const buildDefaultSectorChefs = (pName: string, yesterdayStr: string, planSheet?: any) => {
    const activeChefs = employees.filter(e => e.fonction === 'CHEF' && e.status === 'actif');
    const shiftPlans = plannings.filter(p => p.date === yesterdayStr && p.post === pName);

    const plannedChiefs = encadrementPlanFromSheet(planSheet, pName).sectorChiefs;
    const getSectorChefDefault = (sec: string) => {
      // 1. Le chef PLANIFIÉ dans la fiche de la veille (Planification).
      if (plannedChiefs[sec]) {
        const emp = employees.find(e => (e.matricule || '').trim().toUpperCase() === plannedChiefs[sec]);
        return { matricule: plannedChiefs[sec], name: emp ? `${emp.nom || ''} ${emp.prenom || ''}`.trim() : '' };
      }
      const planSec = shiftPlans.find(
        p => p.type === 'minage' && 
        (p.sector || '').toLowerCase() === sec.toLowerCase() && 
        p.chiefMatricule
      );
      if (planSec) {
        return {
          matricule: planSec.chiefMatricule,
          name: planSec.chiefName || ''
        };
      }
      const chf = activeChefs.find(e => (e.sector || '').toLowerCase() === sec.toLowerCase());
      return chf ? { matricule: chf.matricule || '', name: `${chf.nom || ''} ${chf.prenom || ''}`.trim() } : { matricule: '', name: '' };
    };

    return {
      'Imiter 2': { chiefMatricule: getSectorChefDefault('Imiter 2').matricule, chiefName: getSectorChefDefault('Imiter 2').name, secondChiefMatricule: '', secondChiefName: '' },
      'Imiter 1': { chiefMatricule: getSectorChefDefault('Imiter 1').matricule, chiefName: getSectorChefDefault('Imiter 1').name, secondChiefMatricule: '', secondChiefName: '' },
      'Imiter Est': { chiefMatricule: getSectorChefDefault('Imiter Est').matricule, chiefName: getSectorChefDefault('Imiter Est').name, secondChiefMatricule: '', secondChiefName: '' },
      'Autres / Non Classés': { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' }
    };
  };

  const createEmptyMinage = (sector: string = ''): ExcelMinage => ({
    sector,
    chantierId: '',
    chiefMatricule: '',
    chiefName: '',
    minerMatricule: '',
    minerName: '',
    assistantMatricule: '',
    assistantName: '',
    gallerySize: null,
    advanceType: '',
    barType: '1.8m',
    plannedHoles: 0,
    realHoles: 0,
    chargedHoles: 0,
    emptyHoles: 0,
    plannedRounds: 1,
    realRounds: 0,
    meterage: 0,
    realMeterage: 0,
    anfo: 0,
    tovex: 0,
    amorces: 0
  });

  const createEmptyDeblayage = (sector: string = '', start: string = '07:00', end: string = '14:00'): ExcelDeblayage => ({
    sector,
    chantierId: '',
    driverMatricule: '',
    driverName: '',
    engineId: '',
    engineCode: '',
    godets: 0,
    volumeEstimated: 0,
    gasoil: 0,
    lubrifiant1: '',
    lubrifiant1Qty: 0,
    lubrifiant2: '',
    lubrifiant2Qty: 0,
    startTime: start,
    endTime: end
  });

  const createEmptyExtraction = (start: string = '08:00', end: string = '13:30'): ExcelExtraction => ({
    treuilliste: '',
    equipier1: '',
    equipier2: '',
    equipier3: '',
    equipier4: '',
    wagonsActual: 0,
    wagonsTarget: wagonsTargetOfRegisterDay,
    sterileBureImiterEst: 0,
    startTime: start,
    endTime: end,
    chantierName: 'Extraction Bure N340 Imiter Est'
  });

  const createEmptyMaintenance = (): ExcelMaintenance => ({
    roleLabel: '',
    agentMatricule: '',
    agentName: '',
    engineId: '',
    engineCode: '',
    hoursSpent: 0,
    workDescription: ''
  });

  const createEmptyBoulonnage = (sector: string = ''): ExcelBoulonnage => ({
    sectorGroup: sector,
    chantierId: '',
    minerMatricule: '',
    minerName: '',
    assistantMatricule: '',
    assistantName: '',
    type: 'Boulonnage',
    plannedBolts: 0,
    realBolts: 0,
    hasGrillage: false,
    grillageQuantity: 0
  });

  const normalizeLoadedExtraction = (rows: ExcelRow<ExcelExtraction>[]): ExcelRow<ExcelExtraction>[] => {
    if (!rows || rows.length === 0) {
      const empty = createEmptyExtraction();
      return [{
        rowId: 'extraction_single_fixed',
        plan: empty,
        reel: empty
      }];
    }
    const first = rows[0];
    const plan = { ...createEmptyExtraction(), ...first.plan };
    const reel = { ...createEmptyExtraction(), ...first.reel };
    
    plan.chantierName = 'Extraction Bure N340 Imiter Est';
    reel.chantierName = 'Extraction Bure N340 Imiter Est';

    const planTreuilliste = plan.treuilliste || (plan as any).treuilliste1 || '';
    const reelTreuilliste = reel.treuilliste || (reel as any).treuilliste1 || '';

    plan.treuilliste = planTreuilliste;
    reel.treuilliste = reelTreuilliste;

    if (plan.wagonsTarget === undefined || plan.wagonsTarget === null) plan.wagonsTarget = wagonsTargetOfRegisterDay;
    if (reel.wagonsTarget === undefined || reel.wagonsTarget === null) reel.wagonsTarget = (plan.wagonsTarget !== undefined && plan.wagonsTarget !== null) ? plan.wagonsTarget : wagonsTargetOfRegisterDay;

    return [{
      rowId: first.rowId || 'extraction_single_fixed',
      plan,
      reel
    }];
  };

  const p1ExtractionRows = normalizeLoadedExtraction(p1ExtractionRowsRaw);
  const p2ExtractionRows = normalizeLoadedExtraction(p2ExtractionRowsRaw);
  const p3ExtractionRows = normalizeLoadedExtraction(p3ExtractionRowsRaw);

  const setP1ExtractionRows = (val: any) => {
    if (typeof val === 'function') {
      setP1ExtractionRowsRaw(prev => val(normalizeLoadedExtraction(prev)));
    } else {
      setP1ExtractionRowsRaw(normalizeLoadedExtraction(val));
    }
  };
  const setP2ExtractionRows = (val: any) => {
    if (typeof val === 'function') {
      setP2ExtractionRowsRaw(prev => val(normalizeLoadedExtraction(prev)));
    } else {
      setP2ExtractionRowsRaw(normalizeLoadedExtraction(val));
    }
  };
  const setP3ExtractionRows = (val: any) => {
    if (typeof val === 'function') {
      setP3ExtractionRowsRaw(prev => val(normalizeLoadedExtraction(prev)));
    } else {
      setP3ExtractionRowsRaw(normalizeLoadedExtraction(val));
    }
  };

  const mapToExcelRowArray = <T,>(arr: any[], defaultCreatorWithSector: (sec: string) => T): ExcelRow<T>[] => {
    if (!Array.isArray(arr)) return [];
    return arr.map((item, idx) => {
      let planObj = item?.plan || item;
      let reelObj = item?.reel || item;

      // Ensure plan explosives are flattened
      if (planObj && typeof planObj === 'object') {
        const explosives = planObj.explosives || {};
        const anfo = explosives.anfo !== undefined ? explosives.anfo : (planObj.anfo !== undefined ? planObj.anfo : 0);
        const tovex = explosives.tovex !== undefined ? explosives.tovex : (planObj.tovex !== undefined ? planObj.tovex : 0);
        const amorces = explosives.amorces !== undefined ? explosives.amorces : (explosives.ammorces !== undefined ? explosives.ammorces : (planObj.amorces !== undefined ? planObj.amorces : (planObj.ammorces !== undefined ? planObj.ammorces : 0)));
        planObj = { ...planObj, anfo, tovex, amorces };
      }

      // Rétro-compatibilité : anciens enregistrements « réel » sauvegardés sous le nom ammorces
      if (reelObj && typeof reelObj === 'object' && reelObj.amorces === undefined && reelObj.ammorces !== undefined) {
        reelObj = { ...reelObj, amorces: reelObj.ammorces };
      }

      // Toute ligne appartient à un secteur : celui de la planification (sectorGroup), sinon celui du chantier.
      // (Un stock de stérile planifié sous Imiter 1 reste à Imiter 1, même s'il n'est pas un chantier connu.)
      const knownSectors = ['Imiter 2', 'Imiter 1', 'Imiter Est'];
      const matchSector = (v: unknown): string => {
        const t = typeof v === 'string' ? v.trim().toLowerCase() : '';
        return knownSectors.find(k => k.toLowerCase() === t) || '';
      };
      const resolvedSector =
        matchSector(reelObj?.sector) || matchSector(planObj?.sector) ||
        matchSector(planObj?.sectorGroup) || matchSector(reelObj?.sectorGroup) || matchSector(item?.sector) ||
        matchSector(chantiers.find((c: any) => c.id === (planObj?.chantierId || reelObj?.chantierId))?.sector) ||
        matchSector(planObj?.chantierId) || matchSector(reelObj?.chantierId);
      if (resolvedSector) {
        if (planObj && typeof planObj === 'object' && !matchSector(planObj.sector)) planObj = { ...planObj, sector: resolvedSector };
        if (reelObj && typeof reelObj === 'object' && !matchSector(reelObj.sector)) reelObj = { ...reelObj, sector: resolvedSector };
      }

      if (item && 'rowId' in item && 'plan' in item && 'reel' in item) {
        return {
          ...item,
          plan: planObj,
          reel: reelObj
        } as ExcelRow<T>;
      }
      const sector = item?.sector || item?.reel?.sector || item?.plan?.sector || '';
      return {
        rowId: item?.rowId || `row_${idx}_${Math.random().toString(36).substr(2, 9)}`,
        plan: planObj || defaultCreatorWithSector(sector),
        reel: reelObj || defaultCreatorWithSector(sector),
      };
    });
  };

  const generateFromPlan = <T,>(plannedList: T[], defaultCreatorWithSector: (sec: string) => T, postName: string, typeName: string): ExcelRow<T>[] => {
    if (!plannedList || plannedList.length === 0) {
      return [];
    }
    return plannedList.map((plannedItem: any, idx) => {
      // Decode sector supporting both 'sector' & 'sectorGroup'
      let sector = plannedItem?.sector || plannedItem?.sectorGroup || '';
      if (!sector && plannedItem?.chantierId) {
        const foundChan = chantiers.find((c: any) => c.id === plannedItem.chantierId);
        if (foundChan) {
          sector = foundChan.sector || '';
        }
      }

      const explosives = plannedItem?.explosives || {};
      const planValue = { 
        ...plannedItem, 
        sector,
        ...(typeName === 'minage' ? {
          plannedRounds: 1,
          anfo: explosives.anfo !== undefined ? explosives.anfo : (plannedItem?.anfo || 0),
          tovex: explosives.tovex !== undefined ? explosives.tovex : (plannedItem?.tovex || 0),
          amorces: explosives.amorces !== undefined ? explosives.amorces : (explosives.ammorces !== undefined ? explosives.ammorces : (plannedItem?.amorces || plannedItem?.ammorces || 0)),
        } : {})
      };
      
      const reelValue: any = {
        ...defaultCreatorWithSector(sector),
        chantierId: plannedItem?.chantierId || '',
        sector: sector,
      };
      
      if (typeName === 'minage') {
        // Type, section et barre du plan ; sinon ceux du chantier ; jamais devinés.
        const chanOfPlan = chantiers.find((c: any) => c.id === plannedItem?.chantierId);
        const chanTypes = chanOfPlan ? chantierAdvanceTypes(chanOfPlan) : [];
        const planType: AdvanceType | '' = normalizeAdvanceTypeName(plannedItem?.advanceType)
          ?? (chanTypes.length === 1 ? chanTypes[0] : '');
        const gSize: SectionM2 | null = parseSection(plannedItem?.gallerySize) ?? parseSection(plannedItem?.galleryType) ?? (chanOfPlan ? chantierSection(chanOfPlan) : null);
        reelValue.advanceType = planType;
        reelValue.gallerySize = gSize;
        reelValue.barType = parseBar(plannedItem?.barType) || (planType ? defaultBar(planType) : '1.8m');
        reelValue.minerMatricule = plannedItem?.minerMatricule || '';
        reelValue.minerName = plannedItem?.minerName || '';
        reelValue.assistantMatricule = plannedItem?.assistantMatricule || '';
        reelValue.assistantName = plannedItem?.assistantName || '';
        
        // Ensure each separated card represents exactly 1 volée
        reelValue.plannedRounds = 1;
        reelValue.realRounds = 1;
        reelValue.meterage = advanceOf(reelValue.barType);
        // realMeterage (métrage RÉEL) reste à 0 par défaut : 100% manuel, dès la première saisie.
        reelValue.realMeterage = 0;

        // Pré-remplissage automatique du réel avec les valeurs planifiées (trous + explosifs) —
        // le secrétaire ajuste ensuite ce qui diffère vraiment du terrain. Théorique : réglage de
        // l'Administration (type × section × barre), le même que la Planification.
        const tPrefill = planType && gSize ? theoreticalExplosives(planType, gSize, reelValue.barType) : null;
        reelValue.realHoles = plannedItem?.plannedHoles || tPrefill?.trous || 0;
        reelValue.chargedHoles = tPrefill ? tPrefill.amorces : 0; // un trou chargé = une amorce
        reelValue.anfo = planValue.anfo ?? 0;
        reelValue.tovex = planValue.tovex || 0;
        reelValue.amorces = planValue.amorces || 0;
      } else if (typeName === 'deblayage') {
        reelValue.driverMatricule = plannedItem?.driverMatricule || '';
        reelValue.driverName = plannedItem?.driverName || '';
        reelValue.engineId = plannedItem?.engineId || '';
        reelValue.engineCode = plannedItem?.engineCode || '';
        reelValue.godets = plannedItem?.godets || 0;
        reelValue.volumeEstimated = plannedItem?.volumeEstimated || 0;
      } else if (typeName === 'maintenance') {
        reelValue.agentMatricule = plannedItem?.agentMatricule || '';
        reelValue.agentName = plannedItem?.agentName || '';
        reelValue.roleLabel = plannedItem?.roleLabel || '';
        reelValue.engineId = plannedItem?.engineId || '';
        reelValue.engineCode = plannedItem?.engineCode || '';
      } else if (typeName === 'extraction') {
        reelValue.treuilliste = plannedItem?.treuilliste || '';
        reelValue.equipier1 = plannedItem?.equipier1 || '';
        reelValue.equipier2 = plannedItem?.equipier2 || '';
        reelValue.equipier3 = plannedItem?.equipier3 || '';
        reelValue.equipier4 = plannedItem?.equipier4 || '';
        reelValue.wagonsTarget = plannedItem?.wagonsTarget !== undefined && plannedItem?.wagonsTarget !== null ? Number(plannedItem.wagonsTarget) : wagonsTargetOfRegisterDay;
        reelValue.wagonsActual = plannedItem?.wagonsActual !== undefined && plannedItem?.wagonsActual !== null ? Number(plannedItem.wagonsActual) : 0;
        reelValue.sterileBureImiterEst = 0; // plus de saisie « stérile » séparée : une seule valeur, « Wagons Réels »
        reelValue.installationName = plannedItem?.installationName || plannedItem?.chantierName || 'Bure';
      } else if (typeName === 'boulonnage') {
        reelValue.minerMatricule = plannedItem?.minerMatricule || '';
        reelValue.minerName = plannedItem?.minerName || '';
        reelValue.assistantMatricule = plannedItem?.assistantMatricule || '';
        reelValue.assistantName = plannedItem?.assistantName || '';
        // Travail annexe : type et détail du plan ; le réalisé reste à saisir (rien n'est supposé fait).
        const annexType = readAnnexType(plannedItem, [...ANNEX_TYPES, String(plannedItem?.type || '')]);
        reelValue.type = annexType;
        reelValue.realBolts = 0;
        reelValue.grillageQuantity = 0;
        reelValue.hasGrillage = annexType === 'Soutènement' || !!plannedItem?.hasGrillage;
        if (annexType === 'Sondage T28') {
          reelValue.sondageId = plannedItem?.sondageId ?? null;
          reelValue.sondageName = plannedItem?.sondageName ?? null;
          reelValue.realMeters = null;
          reelValue.sondageEnd = null;
          reelValue.volee_ratee = false;
        } else if (annexType === "Trou d'ancrage") {
          reelValue.anchorHoles = plannedItem?.anchorHoles ?? null;
          reelValue.anchorBar = parseBar(plannedItem?.anchorBar) || '1.2m';
          reelValue.anchorLengthM = plannedItem?.anchorLengthM ?? null;
        } else if (annexType === 'Mise à disposition') {
          reelValue.madObject = plannedItem?.madObject || '';
          reelValue.hours = plannedItem?.hours ?? null;
        } else if (annexType === 'Relevage et rectification') {
          reelValue.petards = plannedItem?.petards ?? null;
        } else if (annexType !== 'Boulonnage' && annexType !== 'Soutènement') {
          reelValue.hours = plannedItem?.hours ?? null;
          reelValue.annexRemark = plannedItem?.annexRemark || '';
        }
      }
      
      return {
        rowId: `${typeName}_${idx}_${Math.random().toString(36).substr(2, 9)}`,
        plan: planValue,
        reel: reelValue as unknown as T
      };
    });
  };

  const preprocessPlannedRows = (pPlan: any) => {
    if (!pPlan) return { minage: [], boulonnage: [], deblayage: [], extraction: [], maintenance: [] };

    const rawMinage = pPlan.minage || [];
    const rawBoulonnage = pPlan.boulonnage || [];

    // 1. Minage rows are those that do NOT have isBoulonnage set to true
    const filteredMinage = rawMinage.filter((row: any) => !row.isBoulonnage);

    // 2. Bolting rows are the existing ones PLUS the ones from minage that have isBoulonnage === true
    const boltingFromMinage = rawMinage
      .filter((row: any) => row.isBoulonnage)
      .map((row: any) => {
        const isGrillage = row.boulonnageType === 'Soutènement SPLIT 1.7m & Grillage';
        return {
          sectorGroup: row.sectorGroup || row.sector || 'Autres / Non classés',
          chantierId: row.chantierId,
          minerMatricule: row.minerMatricule || '',
          minerName: row.minerName || '',
          assistantMatricule: row.assistantMatricule || '',
          assistantName: row.assistantName || '',
          type: isGrillage ? 'Soutènement' : 'Boulonnage',
          plannedBolts: row.plannedBolts !== undefined ? row.plannedBolts : 20,
          realBolts: 0,
          hasGrillage: isGrillage,
          grillageQuantity: 0
        };
      });

    const combinedBoulonnage = [...rawBoulonnage, ...boltingFromMinage];

    return {
      minage: filteredMinage,
      boulonnage: combinedBoulonnage,
      deblayage: pPlan.deblayage || [],
      extraction: pPlan.extraction || [],
      maintenance: pPlan.maintenance || []
    };
  };

  const filterRealPlannedRows = <T,>(arr: T[], type: string): T[] => {
    if (!Array.isArray(arr)) return [];
    return arr.filter((item: any) => {
      if (!item) return false;
      if (type === 'minage') {
        const hasPersonnelOrWork = !!(item.minerMatricule || item.assistantMatricule || item.minerName);
        const hasChantier = !!(item.chantierId || item.chantierName);
        return hasChantier && hasPersonnelOrWork;
      }
      if (type === 'deblayage') {
        const hasChantier = !!(item.chantierId || item.chantierName);
        const hasDriverOrWork = !!(item.driverMatricule || item.driverName || item.engineId || (Number(item.godets) > 0));
        return hasChantier && hasDriverOrWork;
      }
      if (type === 'extraction') {
        // Safe check for planning fields (flexible for all posts including poste 3)
        return !!(item.treuilliste1 || item.treuilliste || item.equipier1 || item.equipier2 || item.chantierName || (item.wagonsTarget && item.wagonsTarget > 0));
      }
      if (type === 'maintenance') {
        return !!(item.agentMatricule || item.roleLabel);
      }
      if (type === 'boulonnage') {
        return !!(item.chantierId && (item.minerMatricule || item.assistantMatricule || (Number(item.plannedBolts) > 0 && item.minerName)));
      }
      return true;
    });
  };

  const generateSaisieLibreDefaults = (postName: string) => {
    let start = '07:00';
    let end = '14:00';
    if (postName === 'Poste 1') { start = '07:00'; end = '14:00'; }
    else if (postName === 'Poste 2') { start = '15:00'; end = '22:00'; }
    else if (postName === 'Poste 3') { start = '23:00'; end = '06:00'; }

    const minageSectors = ['Imiter 2', 'Imiter 1', 'Imiter Est'];
    const minage: ExcelRow<ExcelMinage>[] = [];
    minageSectors.forEach(sec => {
      const count = (postName === 'Poste 1' && sec !== 'Imiter Est') ? 1 : 2;
      for (let i = 0; i < count; i++) {
        minage.push({
          rowId: `minage_saisie_${sec}_${i}_${Math.random().toString(36).substr(2, 9)}`,
          plan: createEmptyMinage(sec),
          reel: createEmptyMinage(sec)
        });
      }
    });

    const deblayageSectors = ['Imiter 2', 'Imiter 1', 'Imiter Est'];
    const deblayage: ExcelRow<ExcelDeblayage>[] = [];
    deblayageSectors.forEach(sec => {
      const count = sec === 'Imiter Est' ? 3 : 1;
      for (let i = 0; i < count; i++) {
        deblayage.push({
          rowId: `deblayage_saisie_${sec}_${i}_${Math.random().toString(36).substr(2, 9)}`,
          plan: createEmptyDeblayage(sec, start, end),
          reel: createEmptyDeblayage(sec, start, end)
        });
      }
    });

    const extraction: ExcelRow<ExcelExtraction>[] = Array.from({ length: 1 }, (_, i) => ({
      rowId: `extraction_saisie_${i}_${Math.random().toString(36).substr(2, 9)}`,
      plan: createEmptyExtraction(start, end),
      reel: createEmptyExtraction(start, end)
    }));

    const maintenance: ExcelRow<ExcelMaintenance>[] = Array.from({ length: 4 }, (_, i) => ({
      rowId: `maintenance_saisie_${i}_${Math.random().toString(36).substr(2, 9)}`,
      plan: createEmptyMaintenance(),
      reel: createEmptyMaintenance()
    }));

    const boulonnage: ExcelRow<ExcelBoulonnage>[] = [];

    return { minage, deblayage, extraction, maintenance, boulonnage };
  };

  // Local draft state to prevent losing inputted data
  const [draftAvailable, setDraftAvailable] = useState<boolean>(false);
  /** Contenu tel que chargé (référence pour savoir s'il y a de vraies modifications) ; null = à reprendre après le prochain chargement. */
  const draftBaselineRef = useRef<{ date: string; json: string } | null>(null);
  const liveDraftJsonRef = useRef<string | null>(null);
  const draftPendingRef = useRef(false); // bannière « Brouillon détecté » affichée : le brouillon ne doit JAMAIS être effacé tant qu'on n'a pas choisi
  /** Registre en lecture seule (mois clôturé ou scellé), lu par la sauvegarde automatique déclarée plus haut. */
  const readOnlyRef = useRef(false);
  const loadSeqRef = useRef(0);
  /** Date dont les lignes sont réellement affichées (fin du dernier chargement réussi). */
  const loadedDateRef = useRef<string | null>(null);
  const [exactPlanMissing, setExactPlanMissing] = useState<boolean>(false);
  const [forceFreeEntryApproved, setForceFreeEntryApproved] = useState<boolean>(false);

  // Listes issues de Firestore uniquement (aucune donnée fictive de secours)
  const activeEmployees = employees;


  /** Premières réponses reçues pour chaque liste / réglage. */
  const [catalogsLoaded, setCatalogsLoaded] = useState({ chantiers: false, rh: false, plannings: false, settings: false, opSettings: false });
  const markLoaded = (k: 'chantiers' | 'rh' | 'plannings' | 'settings' | 'opSettings') => setCatalogsLoaded(prev => prev[k] ? prev : { ...prev, [k]: true });

  // Real-time listeners
  useEffect(() => {
    // 1. Chantiers (les Archives se calculent depuis les registres `production`, il n'y a plus de copie figée à lire)
    const unsubChan = subscribeShared('chantiers', {}, (docs) => {
      setChantiers(docs); markLoaded('chantiers');
    }, (err) => {
      console.warn("Permission logs on Snapshot chantiers:", err.message); markLoaded('chantiers');
    });

    // 3. Personnel
    const unsubRH = subscribeShared('personnel', {}, (docs) => {
      setEmployees(docs); markLoaded('rh');
    }, (err) => {
      console.warn("Permission logs on Snapshot personnel:", err.message); markLoaded('rh');
    });

    // 4. Plans
    const qPlan = query(collection(db, 'planning'));
    const unsubPlan = onSnapshot(qPlan, (snapshot) => {
      setPlannings(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }))); markLoaded('plannings');
    }, (err) => {
      console.warn("Permission logs on Snapshot planning:", err.message); markLoaded('plannings');
    });

    // 6. Platform Settings Restrictive lists
    const unsubSettings = onSnapshot(doc(db, 'settings', 'platform'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setPlatformSettings(prev => ({
          ...prev,
          sectors: data.sectors || ['Imiter 1', 'Imiter 2', 'Imiter Est'],
          engines: data.engines || ['ST2D 1', 'ST2D 3', 'ST2D 4', 'ST2D 5', 'ST2D 6', 'ST2G'],
          oils: data.oils || ['Huile Moteur 15W40', 'Huile Hydraulique HV46', 'Huile Hydraulique HV68', 'Huile Transmission SAE30', 'Huile Transmission SAE50', 'Graisse Extrême Pression'],
          defaultWagonsTarget: data.defaultWagonsTarget !== undefined ? data.defaultWagonsTarget : 45,
          wagonsTargetHistory: normalizeWagonsHistory(data.wagonsTargetHistory),
          // capacités réelles des godets LHD (sinon les volumes Déblayage restent figés sur 1.7 / 2.0 en dur)
          lhdBucketCapacities: data.lhdBucketCapacities || {
            'ST2D': 1.7, 'ST2D 1': 1.7, 'ST2D 3': 1.7, 'ST2D 4': 1.7,
            'ST2D 5': 1.7, 'ST2D 6': 1.7, 'ST2G': 2.0,
          }
        }));
      }
      markLoaded('settings');
    }, (err) => {
      console.warn("Permission logs on Snapshot setting platform:", err.message); markLoaded('settings');
    });

    // 6b. Operational Settings Configuration
    const unsubOpSettings = onSnapshot(doc(db, 'platform_settings', 'config'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setPlatformSettings(prev => ({
          ...prev,
          advance_18m: data.advance_18m ?? 1.7,
          advance_24m: data.advance_24m ?? 2.3
        }));
      }
      markLoaded('opSettings');
    }, (err) => {
      console.warn("Permission logs on Snapshot setting platform config:", err.message); markLoaded('opSettings');
    });

    // 7. Daily Planning Sheets (for notifications of unfilled plannings)
    // Abonnements partagés (lib/sharedData.ts). Le métrage cumulé par chantier (barres de progression) lit tout l'historique
    // des registres : pas de fenêtre ici tant que ce cumul n'est pas pré-calculé.
    const unsubDailyPlannings = subscribeShared('daily_planning_sheets', {}, (sheets) => {
      setAllPlanningSheets(sheets);
    }, (err) => {
      console.warn("Permission logs on Snapshot daily_planning_sheets:", err.message);
    });

    // 8. Production (for checking unfilled plannings)
    const unsubProduction = subscribeShared('production', {}, (docs) => {
      setAllProductionDocs(docs);
    }, (err) => {
      console.warn("Permission logs on Snapshot production:", err.message);
    });

    return () => {
      unsubChan();
      unsubRH(); 
      unsubPlan(); 
      unsubSettings(); 
      unsubOpSettings();
      unsubDailyPlannings();
      unsubProduction();
    };
  }, []);

  // Détecteur de clôture en temps réel. Règle B : le mois d'un registre est celui dont la période le contient
  // (clôture de septembre le 26/09 → le registre du 28/09 appartient à octobre), pas son mois calendaire.
  useEffect(() => {
    if (!selectedDate) return;
    const unsubClosure = onSnapshot(doc(db, 'settings', 'closures'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setIsMonthClosed(isDateInClosedMonth(selectedDate, data));
        setClosuresMap(data as ClosuresMap); // pour le filtre mensuel des Archives (Règle B)
      } else {
        setIsMonthClosed(false);
        setClosuresMap({});
      }
    }, (err) => {
      console.warn("Error reading closures settings:", err);
    });
    return () => unsubClosure();
  }, [selectedDate]);

  // Premier scellement du registre affiché (heure serveur) → fenêtre de descellement libre de 48 h.
  useEffect(() => {
    if (!selectedDate || !user) { setFirstSealedMs(null); return; }
    setFirstSealedMs(null);
    const unsub = onSnapshot(sealDocRef(getDocId(activeSiteId, selectedDate)), (snap) => {
      setFirstSealedMs(snap.exists() ? firstSealedMsOf(snap.data()) : null);
    }, (err) => {
      console.warn("Lecture du premier scellement impossible :", err.message);
      setFirstSealedMs(null);
    });
    return () => unsub();
  }, [selectedDate, activeSiteId, user]);

  // Demande de descellement déjà envoyée à la Direction pour ce registre (terrain : ses propres demandes seulement).
  useEffect(() => {
    if (!selectedDate || !user?.uid) { setPendingUnsealRequest(null); return; }
    const q = query(collection(db, 'approval_requests'), where('requestedByUid', '==', user.uid));
    const unsub = onSnapshot(q, (snap) => {
      const targetId = getDocId(activeSiteId, selectedDate);
      const found = snap.docs
        .map(d => ({ id: d.id, ...(d.data() as any) } as ApprovalRequest))
        .find(r => r.type === 'unseal_register' && r.targetId === targetId && r.status === 'pending');
      setPendingUnsealRequest(found || null);
    }, (err) => {
      console.warn("Lecture des demandes de descellement impossible :", err.message);
      setPendingUnsealRequest(null);
    });
    return () => unsub();
  }, [selectedDate, activeSiteId, user?.uid]);

  // Rafraîchit l'affichage du délai restant sans rechargement.
  useEffect(() => {
    const t = setInterval(() => setClockTick(n => n + 1), 60000);
    return () => clearInterval(t);
  }, []);

  // Check if draft exists when date changes & initialize bridge date
  useEffect(() => {
    if (!selectedDate) return;
    const draft = localStorage.getItem(`draft_production_${selectedDate}`);
    setDraftAvailable(!!draft);

    const parts = selectedDate.split('-');
    if (parts.length === 3) {
      const yDateObj = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0);
      const yesterdayDateObj = new Date(yDateObj);
      yesterdayDateObj.setDate(yDateObj.getDate() - 1);
      setBridgeDate(format(yesterdayDateObj, 'yyyy-MM-dd'));
    }
  }, [selectedDate]);

  // Save drafts to localStorage to prevent data loss on accidental reload (debounced to avoid UI lag on fast typing)
  useEffect(() => {
    if (!selectedDate || loading) return;
    
    const draftPayload = {
      p1MinageRows, p1DeblayageRows, p1BoulonnageRows, p1ExtractionRows, p1MaintenanceRows,
      p1ChiefMatricule, p1ChiefName, p1SecondChiefMatricule, p1SecondChiefName,
      p1SectorChefs,
      p2MinageRows, p2DeblayageRows, p2BoulonnageRows, p2ExtractionRows, p2MaintenanceRows,
      p2ChiefMatricule, p2ChiefName, p2SecondChiefMatricule, p2SecondChiefName,
      p2SectorChefs,
      p3MinageRows, p3DeblayageRows, p3BoulonnageRows, p3ExtractionRows, p3MaintenanceRows,
      p3ChiefMatricule, p3ChiefName, p3SecondChiefMatricule, p3SecondChiefName,
      p3SectorChefs,
      sectorBoutefeusByPost, planEncadrementByPost,
    };
    // photo immédiate (sans attendre l'anti-rebond) pour l'alerte de fermeture d'onglet
    liveDraftJsonRef.current = loadedDateRef.current === selectedDate ? JSON.stringify(draftPayload) : null;
    // Référence « non modifié » posée IMMÉDIATEMENT à la 1re photo après le chargement (et non après 1 s de calme) :
    // une modification faite dans la 1re seconde est ainsi bien vue comme telle (brouillon + alerte de fermeture).
    if (liveDraftJsonRef.current !== null && (draftBaselineRef.current === null || draftBaselineRef.current.date !== selectedDate)) {
      draftBaselineRef.current = { date: selectedDate, json: liveDraftJsonRef.current };
      // ancien brouillon identique à ce qui est enregistré (créé par l'ancienne version) : ce n'en est pas un
      try {
        const k0 = `draft_production_${selectedDate}`;
        if (localStorage.getItem(k0) === liveDraftJsonRef.current) { localStorage.removeItem(k0); setDraftAvailable(false); }
      } catch (e) {}
    }
    const handler = setTimeout(() => {
      
      // Check if there is some modified rows to justify saving a draft
      const hasData = [
        p1MinageRows, p1DeblayageRows, p1BoulonnageRows, p1ExtractionRows, p1MaintenanceRows,
        p2MinageRows, p2DeblayageRows, p2BoulonnageRows, p2ExtractionRows, p2MaintenanceRows,
        p3MinageRows, p3DeblayageRows, p3BoulonnageRows, p3ExtractionRows, p3MaintenanceRows
      ].some(arr => arr && arr.length > 0);
      
      if (!hasData) return;
      // Brouillon seulement s'il y a une VRAIE modification : la 1re photo stable après le chargement sert de référence.
      // Ouvrir un registre pour le lire ne crée donc plus de brouillon, et un registre scellé n'en crée jamais.
      const json = JSON.stringify(draftPayload);
      const key = `draft_production_${selectedDate}`;
      // les lignes affichées doivent être celles de CETTE date (chargement terminé), jamais celles de la date précédente
      if (loadedDateRef.current !== selectedDate) return;
      if (draftBaselineRef.current === null || draftBaselineRef.current.date !== selectedDate) {
        draftBaselineRef.current = { date: selectedDate, json };
        // ancien brouillon identique à ce qui est enregistré (créé par l'ancienne version) : ce n'en est pas un
        try { if (localStorage.getItem(key) === json) { localStorage.removeItem(key); setDraftAvailable(false); } } catch (e) {}
        return;
      }
      if (readOnlyRef.current) {
        // registre en lecture seule : un brouillon n'a plus de sens
        try { localStorage.removeItem(key); } catch (e) {}
        setDraftAvailable(false);
        return;
      }
      if (json === draftBaselineRef.current.json) {
        // identique à l'enregistré : on nettoie, SAUF si un brouillon attend la décision (Restaurer / Ignorer)
        if (!draftPendingRef.current) { try { localStorage.removeItem(key); } catch (e) {} }
        return;
      }
      localStorage.setItem(key, json);
    }, 1000); // 1-second debounce
    
    return () => clearTimeout(handler);
  }, [
    selectedDate, loading,
    p1MinageRows, p1DeblayageRows, p1BoulonnageRows, p1ExtractionRows, p1MaintenanceRows,
    p1ChiefMatricule, p1ChiefName, p1SecondChiefMatricule, p1SecondChiefName,
    p1SectorChefs,
    p2MinageRows, p2DeblayageRows, p2BoulonnageRows, p2ExtractionRows, p2MaintenanceRows,
    p2ChiefMatricule, p2ChiefName, p2SecondChiefMatricule, p2SecondChiefName,
    p2SectorChefs,
    p3MinageRows, p3DeblayageRows, p3BoulonnageRows, p3ExtractionRows, p3MaintenanceRows,
    p3ChiefMatricule, p3ChiefName, p3SecondChiefMatricule, p3SecondChiefName,
    p3SectorChefs,
    sectorBoutefeusByPost, planEncadrementByPost,
  ]);

  // Prevent closing the tab with unsaved modifications
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const draft = localStorage.getItem(`draft_production_${selectedDate}`);
      const base = draftBaselineRef.current;
      const live = liveDraftJsonRef.current;
      // modification faite il y a moins d'1 s (pas encore dans le brouillon) : comptée aussi
      const unsavedInMemory = !readOnlyRef.current && !!base && base.date === selectedDate && !!live && live !== base.json;
      if ((draft && !readOnlyRef.current) || unsavedInMemory) {
        e.preventDefault();
        e.returnValue = "Vous avez des modifications non enregistrées sur ce Registre Journalier. Souhaitez-vous vraiment quitter ?";
        return e.returnValue;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [selectedDate]);

  const restoreDraft = () => {
    const savedDraft = localStorage.getItem(`draft_production_${selectedDate}`);
    if (savedDraft) {
      try {
        const d = JSON.parse(savedDraft);
        if (Array.isArray(d.p1MinageRows)) setP1MinageRows(d.p1MinageRows);
        if (Array.isArray(d.p1DeblayageRows)) setP1DeblayageRows(d.p1DeblayageRows);
        if (Array.isArray(d.p1BoulonnageRows)) setP1BoulonnageRows(d.p1BoulonnageRows);
        if (Array.isArray(d.p1ExtractionRows)) setP1ExtractionRows(d.p1ExtractionRows);
        if (Array.isArray(d.p1MaintenanceRows)) setP1MaintenanceRows(d.p1MaintenanceRows);
        if (d.p1ChiefMatricule !== undefined) setP1ChiefMatricule(d.p1ChiefMatricule);
        if (d.p1ChiefName !== undefined) setP1ChiefName(d.p1ChiefName);
        if (d.p1SecondChiefMatricule !== undefined) setP1SecondChiefMatricule(d.p1SecondChiefMatricule);
        if (d.p1SecondChiefName !== undefined) setP1SecondChiefName(d.p1SecondChiefName);
        if (d.p1SectorChefs) setP1SectorChefs(d.p1SectorChefs);

        if (Array.isArray(d.p2MinageRows)) setP2MinageRows(d.p2MinageRows);
        if (Array.isArray(d.p2DeblayageRows)) setP2DeblayageRows(d.p2DeblayageRows);
        if (Array.isArray(d.p2BoulonnageRows)) setP2BoulonnageRows(d.p2BoulonnageRows);
        if (Array.isArray(d.p2ExtractionRows)) setP2ExtractionRows(d.p2ExtractionRows);
        if (Array.isArray(d.p2MaintenanceRows)) setP2MaintenanceRows(d.p2MaintenanceRows);
        if (d.p2ChiefMatricule !== undefined) setP2ChiefMatricule(d.p2ChiefMatricule);
        if (d.p2ChiefName !== undefined) setP2ChiefName(d.p2ChiefName);
        if (d.p2SecondChiefMatricule !== undefined) setP2SecondChiefMatricule(d.p2SecondChiefMatricule);
        if (d.p2SecondChiefName !== undefined) setP2SecondChiefName(d.p2SecondChiefName);
        if (d.p2SectorChefs) setP2SectorChefs(d.p2SectorChefs);

        if (Array.isArray(d.p3MinageRows)) setP3MinageRows(d.p3MinageRows);
        if (Array.isArray(d.p3DeblayageRows)) setP3DeblayageRows(d.p3DeblayageRows);
        if (Array.isArray(d.p3BoulonnageRows)) setP3BoulonnageRows(d.p3BoulonnageRows);
        if (Array.isArray(d.p3ExtractionRows)) setP3ExtractionRows(d.p3ExtractionRows);
        if (Array.isArray(d.p3MaintenanceRows)) setP3MaintenanceRows(d.p3MaintenanceRows);
        if (d.p3ChiefMatricule !== undefined) setP3ChiefMatricule(d.p3ChiefMatricule);
        if (d.p3ChiefName !== undefined) setP3ChiefName(d.p3ChiefName);
        if (d.p3SecondChiefMatricule !== undefined) setP3SecondChiefMatricule(d.p3SecondChiefMatricule);
        if (d.p3SecondChiefName !== undefined) setP3SecondChiefName(d.p3SecondChiefName);
        if (d.p3SectorChefs) setP3SectorChefs(d.p3SectorChefs);
        if (d.sectorBoutefeusByPost) setSectorBoutefeusByPost(d.sectorBoutefeusByPost);
        if (d.planEncadrementByPost) setPlanEncadrementByPost(d.planEncadrementByPost);

        setDraftAvailable(false);
        // Rien n'est écrit en base : on ne dit surtout pas « gravé ». Rappel clair à la place.
        safeAlert("Le brouillon local a été restauré. N'oubliez pas de cliquer sur « Graver » pour l'enregistrer durablement.", "Registre Journalier", "success");
      } catch (e) {
        console.error("Error parsing draft", e);
        safeAlert("Impossible de restaurer ce brouillon. Les données sauvegardées semblent corrompues.", "Brouillon corrompu", "error");
      }
    }
  };

  const discardDraft = () => {
    safeConfirm("Voulez-vous vraiment écraser votre travail en cours et supprimer définitivement ce brouillon local ?", () => {
      localStorage.removeItem(`draft_production_${selectedDate}`);
      setDraftAvailable(false);
      // on recharge la version enregistrée : le travail en cours est réellement écarté (sinon l'autosave recréait un brouillon)
      loadGlobalWorkbook(true);
    });
  };

  // Initialize/Load workbook from firestore whenever Date changes
  useEffect(() => {
    const handleDateChange = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail?.date) {
        setSelectedDate(customEvent.detail.date);
      }
    };
    window.addEventListener('production-date-changed', handleDateChange);

    const pendingDate = window.sessionStorage.getItem('goto-production-date');
    if (pendingDate) {
      setSelectedDate(pendingDate);
      window.sessionStorage.removeItem('goto-production-date');
    }

    return () => window.removeEventListener('production-date-changed', handleDateChange);
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  // employees/chantiers/engines volontairement exclus : non utilisés dans loadGlobalWorkbook, leur présence causait un écrasement de saisie en cours à chaque mise à jour de ces collections.
  // Le 1er chargement attend les listes et les réglages (objectif wagons, avancement, chefs planifiés) : une nouvelle
  // journée ne démarre plus sur les valeurs de secours. `catalogsReady` ne passe à vrai qu'une fois : les mises à jour
  // ultérieures des listes ne rechargent jamais le registre (pas d'écrasement d'une saisie en cours).
  const catalogsReady = catalogsLoaded.chantiers && catalogsLoaded.rh && catalogsLoaded.plannings && catalogsLoaded.settings && catalogsLoaded.opSettings;
  useEffect(() => {
    if (!catalogsReady) return;
    loadGlobalWorkbook();
  }, [selectedDate, activeSiteId, catalogsReady]);

  const loadGlobalWorkbook = async (force: boolean = false, isManualClick: boolean = false) => {
    // Numéro de chargement : si l'utilisateur change de date pendant qu'un ancien chargement attend le serveur,
    // la réponse de l'ancienne date est ignorée (elle ne recouvre jamais l'écran de la nouvelle date).
    const seq = ++loadSeqRef.current;
    const stale = () => seq !== loadSeqRef.current;
    let localTemplateLoaded = false;
    let localPlanFoundType: 'exact' | 'yesterday' | 'none' = 'none';
    // Fiche de planification de la veille (D-1) : encadrement planifié (chefs, boutefeux).
    let planSheetForD: any = null;

    // 1. Check if an exploitable exact plan exists for YESTERDAY (D-1) as today's (selectedDate) production is based on yesterday's plan
    try {
      const parts = selectedDate.split('-');
      const yDateObj = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0);
      const yesterdayDateObj = new Date(yDateObj);
      yesterdayDateObj.setDate(yDateObj.getDate() - 1);
      const yesterdayDateStr = format(yesterdayDateObj, 'yyyy-MM-dd');

      const planRefForD = doc(db, 'daily_planning_sheets', getDocId(activeSiteId, yesterdayDateStr));
      const planSnapForD = await getDoc(planRefForD);
      if (stale()) return;
      let exactPlanExistsAndExploitable = false;
      if (planSnapForD.exists()) {
        const pd = planSnapForD.data();
        planSheetForD = pd;
        const hasMinage = !!(pd?.postes?.poste1?.minage?.length || pd?.postes?.poste2?.minage?.length || pd?.postes?.poste3?.minage?.length);
        const hasDeblayage = !!(pd?.postes?.poste1?.deblayage?.length || pd?.postes?.poste2?.deblayage?.length || pd?.postes?.poste3?.deblayage?.length);
        const hasExtraction = !!(pd?.postes?.poste1?.extraction?.length || pd?.postes?.poste2?.extraction?.length || pd?.postes?.poste3?.extraction?.length);
        const hasMaintenance = !!(pd?.postes?.poste1?.maintenance?.length || pd?.postes?.poste2?.maintenance?.length || pd?.postes?.poste3?.maintenance?.length);
        
        if (hasMinage || hasDeblayage || hasExtraction || hasMaintenance) {
          exactPlanExistsAndExploitable = true;
        }
      }
      setExactPlanMissing(!exactPlanExistsAndExploitable);
      setForceFreeEntryApproved(false);
    } catch (e) {
      console.warn("Error checking exact plan existence: ", e);
    }

    const savedDraft = localStorage.getItem(`draft_production_${selectedDate}`);
    if (isManualClick && !force && savedDraft) {
      safeConfirm("Attention : Vous avez des saisies de brouillon locales non enregistrées. Recharger les données depuis le serveur principal écrasera vos modifications actuelles si vous ne les restaurez pas via la barre d'alerte. Voulez-vous vraiment continuer ?", async () => {
        await loadGlobalWorkbook(true, isManualClick);
      });
      return;
    }
    setLoading(true);
    loadedDateRef.current = null;
    draftBaselineRef.current = null;   // la référence « non modifié » sera reprise sur ce qui va être chargé
    setNoPlanFound(false);
    try {
      const parts = selectedDate.split('-');
      const yDateObj = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0);
      const yesterdayDateObj = new Date(yDateObj);
      yesterdayDateObj.setDate(yDateObj.getDate() - 1);
      const yesterdayDateStr = format(yesterdayDateObj, 'yyyy-MM-dd');

      // Fetch consolidated production document for the selected date
      const docRef = doc(db, 'production', getDocId(activeSiteId, selectedDate));
      const snap = await getDoc(docRef);
      if (stale()) return;

      let loadedRegisterData: any = null;
      let loadedPlanSheet: any = null;
      if (snap.exists()) {
        const docData = snap.data();
        loadedRegisterData = docData;
        setIsTemplateLoaded(false);
        localTemplateLoaded = false;

        // Load chef checklist for Module 2
        const checklistData = docData?.chefChecklist || null;
        if (checklistData) {
          setChecklistAlignment(checklistData.alignment || null);
          setChecklistDepth(checklistData.depth || null);
          setChecklistTamping(checklistData.tamping || null);
          setChecklistTovex(checklistData.tovex || null);
          setChecklistSequence(checklistData.sequence || null);
        } else {
          setChecklistAlignment(null);
          setChecklistDepth(null);
          setChecklistTamping(null);
          setChecklistTovex(null);
          setChecklistSequence(null);
        }

        // Poste absent du registre déjà enregistré : on le reprend de la planification de la veille (s'il y en a une),
        // au lieu de le vider en « saisie libre ».
        const fillPostFromPlan = (postName: string, postKey: 'poste1' | 'poste2' | 'poste3'): boolean => {
          const raw = planSheetForD?.postes?.[postKey];
          if (!raw) return false;
          const pl = preprocessPlannedRows(raw);
          const st = getPostState(postName);
          st.setMinageRows(generateFromPlan(filterRealPlannedRows(pl.minage || [], 'minage'), createEmptyMinage, postName, 'minage'));
          st.setDeblayageRows(generateFromPlan(filterRealPlannedRows(pl.deblayage || [], 'deblayage'), createEmptyDeblayage, postName, 'deblayage'));
          st.setBoulonnageRows(generateFromPlan(filterRealPlannedRows(pl.boulonnage || [], 'boulonnage'), createEmptyBoulonnage, postName, 'boulonnage'));
          st.setExtractionRows(generateFromPlan(filterRealPlannedRows(pl.extraction || [], 'extraction'), createEmptyExtraction, postName, 'extraction'));
          st.setMaintenanceRows(generateFromPlan(filterRealPlannedRows(pl.maintenance || [], 'maintenance'), createEmptyMaintenance, postName, 'maintenance'));
          st.setChiefMatricule(raw.chiefMatricule || ''); st.setChiefName(raw.chiefName || '');
          st.setSecondChiefMatricule(raw.secondChiefMatricule || ''); st.setSecondChiefName(raw.secondChiefName || '');
          st.setSectorChefs(buildDefaultSectorChefs(postName, yesterdayDateStr, planSheetForD));
          return true;
        };

        // Post 1
        const p1Data = docData?.postes?.poste1;
        if (p1Data) {
          setP1MinageRows(mapToExcelRowArray(p1Data.minage || [], createEmptyMinage));
          setP1DeblayageRows(mapToExcelRowArray(p1Data.deblayage || [], createEmptyDeblayage));
          setP1BoulonnageRows(mapToExcelRowArray(p1Data.boulonnage || [], createEmptyBoulonnage));
          setP1ExtractionRows(mapToExcelRowArray(p1Data.extraction || [], createEmptyExtraction));
          setP1MaintenanceRows(mapToExcelRowArray(p1Data.maintenance || [], createEmptyMaintenance));
          setP1ChiefMatricule(p1Data.chiefMatricule || '');
          setP1ChiefName(p1Data.chiefName || '');
          setP1SecondChiefMatricule(p1Data.secondChiefMatricule || '');
          setP1SecondChiefName(p1Data.secondChiefName || '');
          setP1SectorChefs(p1Data.sectorChefs || buildDefaultSectorChefs('Poste 1', yesterdayDateStr, planSheetForD));
        } else if (!fillPostFromPlan('Poste 1', 'poste1')) {
          const defaults = generateSaisieLibreDefaults('Poste 1');
          setP1MinageRows(defaults.minage);
          setP1DeblayageRows(defaults.deblayage);
          setP1BoulonnageRows(defaults.boulonnage);
          setP1ExtractionRows(defaults.extraction);
          setP1MaintenanceRows(defaults.maintenance);
          setP1ChiefMatricule(''); setP1ChiefName('');
          setP1SecondChiefMatricule(''); setP1SecondChiefName('');
          setP1SectorChefs(buildDefaultSectorChefs('Poste 1', yesterdayDateStr, planSheetForD));
        }

        // Post 2
        const p2Data = docData?.postes?.poste2;
        if (p2Data) {
          setP2MinageRows(mapToExcelRowArray(p2Data.minage || [], createEmptyMinage));
          setP2DeblayageRows(mapToExcelRowArray(p2Data.deblayage || [], createEmptyDeblayage));
          setP2BoulonnageRows(mapToExcelRowArray(p2Data.boulonnage || [], createEmptyBoulonnage));
          setP2ExtractionRows(mapToExcelRowArray(p2Data.extraction || [], createEmptyExtraction));
          setP2MaintenanceRows(mapToExcelRowArray(p2Data.maintenance || [], createEmptyMaintenance));
          setP2ChiefMatricule(p2Data.chiefMatricule || '');
          setP2ChiefName(p2Data.chiefName || '');
          setP2SecondChiefMatricule(p2Data.secondChiefMatricule || '');
          setP2SecondChiefName(p2Data.secondChiefName || '');
          setP2SectorChefs(p2Data.sectorChefs || buildDefaultSectorChefs('Poste 2', yesterdayDateStr, planSheetForD));
        } else if (!fillPostFromPlan('Poste 2', 'poste2')) {
          const defaults = generateSaisieLibreDefaults('Poste 2');
          setP2MinageRows(defaults.minage);
          setP2DeblayageRows(defaults.deblayage);
          setP2BoulonnageRows(defaults.boulonnage);
          setP2ExtractionRows(defaults.extraction);
          setP2MaintenanceRows(defaults.maintenance);
          setP2ChiefMatricule(''); setP2ChiefName('');
          setP2SecondChiefMatricule(''); setP2SecondChiefName('');
          setP2SectorChefs(buildDefaultSectorChefs('Poste 2', yesterdayDateStr, planSheetForD));
        }

        // Post 3
        const p3Data = docData?.postes?.poste3;
        if (p3Data) {
          setP3MinageRows(mapToExcelRowArray(p3Data.minage || [], createEmptyMinage));
          setP3DeblayageRows(mapToExcelRowArray(p3Data.deblayage || [], createEmptyDeblayage));
          setP3BoulonnageRows(mapToExcelRowArray(p3Data.boulonnage || [], createEmptyBoulonnage));
          setP3ExtractionRows(mapToExcelRowArray(p3Data.extraction || [], createEmptyExtraction));
          setP3MaintenanceRows(mapToExcelRowArray(p3Data.maintenance || [], createEmptyMaintenance));
          setP3ChiefMatricule(p3Data.chiefMatricule || '');
          setP3ChiefName(p3Data.chiefName || '');
          setP3SecondChiefMatricule(p3Data.secondChiefMatricule || '');
          setP3SecondChiefName(p3Data.secondChiefName || '');
          setP3SectorChefs(p3Data.sectorChefs || buildDefaultSectorChefs('Poste 3', yesterdayDateStr, planSheetForD));
        } else if (!fillPostFromPlan('Poste 3', 'poste3')) {
          const defaults = generateSaisieLibreDefaults('Poste 3');
          setP3MinageRows(defaults.minage);
          setP3DeblayageRows(defaults.deblayage);
          setP3BoulonnageRows(defaults.boulonnage);
          setP3ExtractionRows(defaults.extraction);
          setP3MaintenanceRows(defaults.maintenance);
          setP3ChiefMatricule(''); setP3ChiefName('');
          setP3SecondChiefMatricule(''); setP3SecondChiefName('');
          setP3SectorChefs(buildDefaultSectorChefs('Poste 3', yesterdayDateStr, planSheetForD));
        }

      } else {
        // No production, try loaded daily_planning_sheets
        setChecklistAlignment(null);
        setChecklistDepth(null);
        setChecklistTamping(null);
        setChecklistTovex(null);
        setChecklistSequence(null);
        
        // Force loading only from yesterday's planning (D-1) as today's production is linked to yesterday's plan
        const planSnap = await getDoc(doc(db, 'daily_planning_sheets', getDocId(activeSiteId, yesterdayDateStr)));
        if (stale()) return;
        const activePlanDateStr = yesterdayDateStr;

        if (planSnap.exists()) {
          const planData = planSnap.data();
          loadedPlanSheet = planData;
          setIsTemplateLoaded(true);
          localTemplateLoaded = true;
          setPlanFoundType('yesterday');
          localPlanFoundType = 'yesterday';
          setTemplateDateHint(format(new Date(activePlanDateStr + "T12:00:00"), 'dd/MM/yyyy'));

          // Post 1
          const p1PlanRaw = planData?.postes?.poste1;
          if (p1PlanRaw) {
            const p1Plan = preprocessPlannedRows(p1PlanRaw);
            const p1Min = generateFromPlan(filterRealPlannedRows(p1Plan.minage || [], 'minage'), createEmptyMinage, 'Poste 1', 'minage');
            setP1MinageRows(p1Min);
            const p1Deb = generateFromPlan(filterRealPlannedRows(p1Plan.deblayage || [], 'deblayage'), createEmptyDeblayage, 'Poste 1', 'deblayage');
            setP1DeblayageRows(p1Deb);
            const p1Bou = generateFromPlan(filterRealPlannedRows(p1Plan.boulonnage || [], 'boulonnage'), createEmptyBoulonnage, 'Poste 1', 'boulonnage');
            setP1BoulonnageRows(p1Bou);
            const p1Ext = generateFromPlan(filterRealPlannedRows(p1Plan.extraction || [], 'extraction'), createEmptyExtraction, 'Poste 1', 'extraction');
            setP1ExtractionRows(p1Ext);
            const p1Maint = generateFromPlan(filterRealPlannedRows(p1Plan.maintenance || [], 'maintenance'), createEmptyMaintenance, 'Poste 1', 'maintenance');
            setP1MaintenanceRows(p1Maint);
            setP1ChiefMatricule(p1PlanRaw.chiefMatricule || '');
            setP1ChiefName(p1PlanRaw.chiefName || '');
            setP1SecondChiefMatricule(p1PlanRaw.secondChiefMatricule || '');
            setP1SecondChiefName(p1PlanRaw.secondChiefName || '');
            setP1SectorChefs(buildDefaultSectorChefs('Poste 1', activePlanDateStr, planData));
          } else {
            setP1MinageRows([]);
            setP1DeblayageRows([]);
            setP1BoulonnageRows([]);
            setP1ExtractionRows([]);
            setP1MaintenanceRows([]);
            setP1ChiefMatricule(''); setP1ChiefName('');
            setP1SecondChiefMatricule(''); setP1SecondChiefName('');
            setP1SectorChefs(buildDefaultSectorChefs('Poste 1', activePlanDateStr));
          }

          // Post 2
          const p2PlanRaw = planData?.postes?.poste2;
          if (p2PlanRaw) {
            const p2Plan = preprocessPlannedRows(p2PlanRaw);
            const p2Min = generateFromPlan(filterRealPlannedRows(p2Plan.minage || [], 'minage'), createEmptyMinage, 'Poste 2', 'minage');
            setP2MinageRows(p2Min);
            const p2Deb = generateFromPlan(filterRealPlannedRows(p2Plan.deblayage || [], 'deblayage'), createEmptyDeblayage, 'Poste 2', 'deblayage');
            setP2DeblayageRows(p2Deb);
            const p2Bou = generateFromPlan(filterRealPlannedRows(p2Plan.boulonnage || [], 'boulonnage'), createEmptyBoulonnage, 'Poste 2', 'boulonnage');
            setP2BoulonnageRows(p2Bou);
            const p2Ext = generateFromPlan(filterRealPlannedRows(p2Plan.extraction || [], 'extraction'), createEmptyExtraction, 'Poste 2', 'extraction');
            setP2ExtractionRows(p2Ext);
            const p2Maint = generateFromPlan(filterRealPlannedRows(p2Plan.maintenance || [], 'maintenance'), createEmptyMaintenance, 'Poste 2', 'maintenance');
            setP2MaintenanceRows(p2Maint);
            setP2ChiefMatricule(p2PlanRaw.chiefMatricule || '');
            setP2ChiefName(p2PlanRaw.chiefName || '');
            setP2SecondChiefMatricule(p2PlanRaw.secondChiefMatricule || '');
            setP2SecondChiefName(p2PlanRaw.secondChiefName || '');
            setP2SectorChefs(buildDefaultSectorChefs('Poste 2', activePlanDateStr, planData));
          } else {
            setP2MinageRows([]);
            setP2DeblayageRows([]);
            setP2BoulonnageRows([]);
            setP2ExtractionRows([]);
            setP2MaintenanceRows([]);
            setP2ChiefMatricule(''); setP2ChiefName('');
            setP2SecondChiefMatricule(''); setP2SecondChiefName('');
            setP2SectorChefs(buildDefaultSectorChefs('Poste 2', activePlanDateStr));
          }

          // Post 3
          const p3PlanRaw = planData?.postes?.poste3;
          if (p3PlanRaw) {
            const p3Plan = preprocessPlannedRows(p3PlanRaw);
            const p3Min = generateFromPlan(filterRealPlannedRows(p3Plan.minage || [], 'minage'), createEmptyMinage, 'Poste 3', 'minage');
            setP3MinageRows(p3Min);
            const p3Deb = generateFromPlan(filterRealPlannedRows(p3Plan.deblayage || [], 'deblayage'), createEmptyDeblayage, 'Poste 3', 'deblayage');
            setP3DeblayageRows(p3Deb);
            const p3Bou = generateFromPlan(filterRealPlannedRows(p3Plan.boulonnage || [], 'boulonnage'), createEmptyBoulonnage, 'Poste 3', 'boulonnage');
            setP3BoulonnageRows(p3Bou);
            const p3Ext = generateFromPlan(filterRealPlannedRows(p3Plan.extraction || [], 'extraction'), createEmptyExtraction, 'Poste 3', 'extraction');
            setP3ExtractionRows(p3Ext);
            const p3Maint = generateFromPlan(filterRealPlannedRows(p3Plan.maintenance || [], 'maintenance'), createEmptyMaintenance, 'Poste 3', 'maintenance');
            setP3MaintenanceRows(p3Maint);
            setP3ChiefMatricule(p3PlanRaw.chiefMatricule || '');
            setP3ChiefName(p3PlanRaw.chiefName || '');
            setP3SecondChiefMatricule(p3PlanRaw.secondChiefMatricule || '');
            setP3SecondChiefName(p3PlanRaw.secondChiefName || '');
            setP3SectorChefs(buildDefaultSectorChefs('Poste 3', activePlanDateStr, planData));
          } else {
            setP3MinageRows([]);
            setP3DeblayageRows([]);
            setP3BoulonnageRows([]);
            setP3ExtractionRows([]);
            setP3MaintenanceRows([]);
            setP3ChiefMatricule(''); setP3ChiefName('');
            setP3SecondChiefMatricule(''); setP3SecondChiefName('');
            setP3SectorChefs(buildDefaultSectorChefs('Poste 3', activePlanDateStr));
          }

        } else {
          // Both do not exist -> Free Entry
          setNoPlanFound(true);
          setIsTemplateLoaded(false);
          localTemplateLoaded = false;
          setPlanFoundType('none');
          localPlanFoundType = 'none';

          const default1 = generateSaisieLibreDefaults('Poste 1');
          setP1MinageRows(default1.minage);
          setP1DeblayageRows(default1.deblayage);
          setP1BoulonnageRows(default1.boulonnage);
          setP1ExtractionRows(default1.extraction);
          setP1MaintenanceRows(default1.maintenance);
          setP1ChiefMatricule(''); setP1ChiefName('');
          setP1SecondChiefMatricule(''); setP1SecondChiefName('');
          setP1SectorChefs(buildDefaultSectorChefs('Poste 1', selectedDate));

          const default2 = generateSaisieLibreDefaults('Poste 2');
          setP2MinageRows(default2.minage);
          setP2DeblayageRows(default2.deblayage);
          setP2BoulonnageRows(default2.boulonnage);
          setP2ExtractionRows(default2.extraction);
          setP2MaintenanceRows(default2.maintenance);
          setP2ChiefMatricule(''); setP2ChiefName('');
          setP2SecondChiefMatricule(''); setP2SecondChiefName('');
          setP2SectorChefs(buildDefaultSectorChefs('Poste 2', selectedDate));

          const default3 = generateSaisieLibreDefaults('Poste 3');
          setP3MinageRows(default3.minage);
          setP3DeblayageRows(default3.deblayage);
          setP3BoulonnageRows(default3.boulonnage);
          setP3ExtractionRows(default3.extraction);
          setP3MaintenanceRows(default3.maintenance);
          setP3ChiefMatricule(''); setP3ChiefName('');
          setP3SecondChiefMatricule(''); setP3SecondChiefName('');
          setP3SectorChefs(buildDefaultSectorChefs('Poste 3', selectedDate));
        }
      }
      // Encadrement planifié (chefs, boutefeux) et boutefeux réels de chaque poste.
      {
        const sheet = loadedRegisterData ? planSheetForD : loadedPlanSheet;
        const encByPost: Record<string, PostEncadrementPlan> = {};
        const bfByPost: Record<string, Record<string, SectorPerson>> = {};
        (['Poste 1', 'Poste 2', 'Poste 3'] as const).forEach(pName => {
          const pk = pName === 'Poste 1' ? 'poste1' : pName === 'Poste 2' ? 'poste2' : 'poste3';
          const savedPost = loadedRegisterData?.postes?.[pk];
          const enc: PostEncadrementPlan = savedPost?.planEncadrement
            ? { sectorChiefs: savedPost.planEncadrement.sectorChiefs || {}, sectorBoutefeus: savedPost.planEncadrement.sectorBoutefeus || {} }
            : encadrementPlanFromSheet(sheet, pName);
          encByPost[pName] = enc;
          const bf: Record<string, SectorPerson> = {};
          if (savedPost?.sectorBoutefeus) {
            Object.keys(savedPost.sectorBoutefeus).forEach(sec => {
              const v = savedPost.sectorBoutefeus[sec];
              const m = (typeof v === 'string' ? v : v?.matricule || '').trim().toUpperCase();
              if (m) bf[sec] = { matricule: m, name: typeof v === 'string' ? '' : (v?.name || '') };
            });
          } else {
            // Prérempli avec le boutefeu planifié, comme le reste de l'équipe.
            Object.keys(enc.sectorBoutefeus).forEach(sec => { bf[sec] = { matricule: enc.sectorBoutefeus[sec], name: '' }; });
          }
          bfByPost[pName] = bf;
        });
        setPlanEncadrementByPost(encByPost);
        setSectorBoutefeusByPost(bfByPost);
      }

      // Keep old setTemplateDateHint for backward compatibility state trackers if any
      if (!localTemplateLoaded && localPlanFoundType === 'none') {
        setTemplateDateHint(format(yesterdayDateObj, 'dd/MM/yyyy'));
      }
    } catch (err) {
      console.error("Erreur de chargement du classeur : ", err);
    } finally {
      if (!stale()) { loadedDateRef.current = selectedDate; setLoading(false); }
    }
  };

  // Live lookup helpers
  const getEmployeeName = (matricule: string) => {
    const emp = activeEmployees.find(e => (e.matricule || '').trim().toUpperCase() === (matricule || '').trim().toUpperCase());
    return emp ? `${emp.nom} ${emp.prenom} (${emp.fonction})` : '';
  };

  const getPostState = (post: string) => {
    if (post === 'Poste 1') {
      return {
        minageRows: p1MinageRows, setMinageRows: setP1MinageRows,
        deblayageRows: p1DeblayageRows, setDeblayageRows: setP1DeblayageRows,
        boulonnageRows: p1BoulonnageRows, setBoulonnageRows: setP1BoulonnageRows,
        extractionRows: p1ExtractionRows, setExtractionRows: setP1ExtractionRows,
        maintenanceRows: p1MaintenanceRows, setMaintenanceRows: setP1MaintenanceRows,
        chiefMatricule: p1ChiefMatricule, setChiefMatricule: setP1ChiefMatricule,
        chiefName: p1ChiefName, setChiefName: setP1ChiefName,
        secondChiefMatricule: p1SecondChiefMatricule, setSecondChiefMatricule: setP1SecondChiefMatricule,
        secondChiefName: p1SecondChiefName, setSecondChiefName: setP1SecondChiefName,
        sectorChefs: p1SectorChefs, setSectorChefs: setP1SectorChefs
      };
    } else if (post === 'Poste 2') {
      return {
        minageRows: p2MinageRows, setMinageRows: setP2MinageRows,
        deblayageRows: p2DeblayageRows, setDeblayageRows: setP2DeblayageRows,
        boulonnageRows: p2BoulonnageRows, setBoulonnageRows: setP2BoulonnageRows,
        extractionRows: p2ExtractionRows, setExtractionRows: setP2ExtractionRows,
        maintenanceRows: p2MaintenanceRows, setMaintenanceRows: setP2MaintenanceRows,
        chiefMatricule: p2ChiefMatricule, setChiefMatricule: setP2ChiefMatricule,
        chiefName: p2ChiefName, setChiefName: setP2ChiefName,
        secondChiefMatricule: p2SecondChiefMatricule, setSecondChiefMatricule: setP2SecondChiefMatricule,
        secondChiefName: p2SecondChiefName, setSecondChiefName: setP2SecondChiefName,
        sectorChefs: p2SectorChefs, setSectorChefs: setP2SectorChefs
      };
    } else {
      return {
        minageRows: p3MinageRows, setMinageRows: setP3MinageRows,
        deblayageRows: p3DeblayageRows, setDeblayageRows: setP3DeblayageRows,
        boulonnageRows: p3BoulonnageRows, setBoulonnageRows: setP3BoulonnageRows,
        extractionRows: p3ExtractionRows, setExtractionRows: setP3ExtractionRows,
        maintenanceRows: p3MaintenanceRows, setMaintenanceRows: setP3MaintenanceRows,
        chiefMatricule: p3ChiefMatricule, setChiefMatricule: setP3ChiefMatricule,
        chiefName: p3ChiefName, setChiefName: setP3ChiefName,
        secondChiefMatricule: p3SecondChiefMatricule, setSecondChiefMatricule: setP3SecondChiefMatricule,
        secondChiefName: p3SecondChiefName, setSecondChiefName: setP3SecondChiefName,
        sectorChefs: p3SectorChefs, setSectorChefs: setP3SectorChefs
      };
    }
  };



  // Row Manipulation Tools (Add/Delete/Modify)
  const addMinageRowForSector = (postName: string, sector: string) => {
    const { setMinageRows, minageRows } = getPostState(postName);
    setMinageRows([
      ...minageRows,
      {
        rowId: `minage_add_${Math.random().toString(36).substr(2, 9)}`,
        plan: createEmptyMinage(sector),
        reel: createEmptyMinage(sector)
      }
    ]);
  };

  const updateSectorChief = (
    postName: string,
    sectorName: string,
    type: 'chief' | 'second',
    matricule: string,
    name: string
  ) => {
    const state = getPostState(postName);
    const sectorChefs = state.sectorChefs || {};
    
    const updated = {
      ...sectorChefs,
      [sectorName]: {
        ...(sectorChefs[sectorName] || { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' }),
        ...(type === 'chief'
          ? { chiefMatricule: matricule, chiefName: name }
          : { secondChiefMatricule: matricule, secondChiefName: name })
      }
    };
    
    state.setSectorChefs(updated);

    // Sync overall post chief details for backwards compatibility / overall report view.
    const activeSectorsWithChefs = Object.keys(updated)
      .map(s => updated[s])
      .filter(sc => sc.chiefMatricule);
      
    if (activeSectorsWithChefs.length > 0) {
      const primary = activeSectorsWithChefs[0];
      state.setChiefMatricule(primary.chiefMatricule);
      state.setChiefName(primary.chiefName);
      
      const seconds = activeSectorsWithChefs
        .filter(sc => sc.secondChiefMatricule);
      if (seconds.length > 0) {
        state.setSecondChiefMatricule(seconds[0].secondChiefMatricule || '');
        state.setSecondChiefName(seconds[0].secondChiefName || '');
      } else {
        state.setSecondChiefMatricule('');
        state.setSecondChiefName('');
      }
    } else {
      state.setChiefMatricule('');
      state.setChiefName('');
      state.setSecondChiefMatricule('');
      state.setSecondChiefName('');
    }
  };

  const deleteMinageRow = (postName: string, index: number) => {
    const { setMinageRows } = getPostState(postName);
    setMinageRows(prev => prev.filter((_, i) => i !== index));
  };

  /** Quantités saisies : jamais de nombre négatif (wagons, godets, mètres, explosifs, heures…). */
  const noNegative = (v: any) => {
    if (typeof v === 'number') return v < 0 ? 0 : v;
    if (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v.replace(',', '.'))) && Number(v.replace(',', '.')) < 0) return '0';
    return v;
  };
  const updateMinageCell = (postName: string, index: number, field: keyof ExcelMinage, value: any) => {
    value = noNegative(value);
    const { setMinageRows, minageRows } = getPostState(postName);
    const clone = [...minageRows];
    const rowWrapper = clone[index];
    const updatedReel = { ...rowWrapper.reel, [field]: value };
    
    // If volée is marked as failed/ratée, force quantities to zero for production metrics
    const VR_ZERO = ['anfo', 'tovex', 'amorces', 'realHoles', 'chargedHoles', 'realRounds', 'realMeterage', 'meterage'];
    if (updatedReel.volee_ratee && VR_ZERO.includes(field as string)) {
      (updatedReel as any)[field] = 0;
    }

    if (field === 'minerMatricule') {
      const emp = employees.find(e => (e.matricule || '').trim().toUpperCase() === String(value).trim().toUpperCase());
      updatedReel.minerName = emp ? `${emp.nom} ${emp.prenom}` : '';
    }
    if (field === 'assistantMatricule') {
      const emp = employees.find(e => (e.matricule || '').trim().toUpperCase() === String(value).trim().toUpperCase());
      updatedReel.assistantName = emp ? `${emp.nom} ${emp.prenom}` : '';
    }
    if (field === 'advanceType') {
      // La barre par défaut du type (cheminée : 1,2 m) remplace une barre que ce type ne propose pas.
      const t = value as AdvanceType | '';
      if (t && !allowedBars(t).includes(updatedReel.barType as BarType)) updatedReel.barType = defaultBar(t);
      field = 'barType';
    }
    if (field === 'gallerySize') {
      updatedReel.gallerySize = value === '' || value === null ? null : parseSection(value);
    }
    if (field === 'realRounds' || field === 'barType') {
      // la barre RÉELLE (modifiable dans le registre) prime sur celle du planning
      const bar = parseBar(updatedReel.barType) || parseBar(rowWrapper.plan?.barType);
      if (field === 'barType') value = updatedReel.realRounds ?? 1;
      const advanceFactor = bar ? advanceOf(bar) : 0;
      const computed = updatedReel.volee_ratee ? 0 : (Number(value) || 0) * advanceFactor;
      // Seul le métrage théorique est recalculé automatiquement. realMeterage (métrage RÉEL mesuré
      // sur le terrain) est 100% manuel, dès la première saisie — on ne le touche jamais ici, pour
      // ne jamais écraser silencieusement une vraie mesure déjà mesurée par l'équipe au sol.
      updatedReel.meterage = computed;
    }
    if (field === 'realHoles' || field === 'chargedHoles') {
      const realH = field === 'realHoles' ? Number(value) : (Number(updatedReel.realHoles) || 0);
      const chargedH = field === 'chargedHoles' ? Number(value) : (Number(updatedReel.chargedHoles) || 0);
      updatedReel.emptyHoles = Math.max(0, realH - chargedH);
    }
    if (field === 'chantierId') {
      const foundChan = chantiers.find(c => c.id === value);
      if (foundChan) {
        // Type, section et barre du chantier quand la ligne n'en a pas encore
        const types = chantierAdvanceTypes(foundChan);
        if (!updatedReel.advanceType || !types.includes(updatedReel.advanceType as AdvanceType)) {
          updatedReel.advanceType = types.length === 1 ? types[0] : '';
        }
        if (updatedReel.gallerySize === null || updatedReel.gallerySize === undefined) updatedReel.gallerySize = chantierSection(foundChan);
        if (updatedReel.advanceType && !allowedBars(updatedReel.advanceType as AdvanceType).includes(updatedReel.barType as BarType)) {
          updatedReel.barType = defaultBar(updatedReel.advanceType as AdvanceType);
          // Métrage théorique de la nouvelle barre (le métrage réel reste 100 % saisi à la main)
          const nb = parseBar(updatedReel.barType);
          updatedReel.meterage = updatedReel.volee_ratee || !nb ? 0 : (Number(updatedReel.realRounds) || 0) * advanceOf(nb);
        }
      }
      if (foundChan && foundChan.sector) {
        updatedReel.sector = foundChan.sector;
        // Le chef de chaque secteur est déjà proposé dans l'en-tête « chefs de secteur » (planning de la veille,
        // sinon le chef du secteur) : plus d'écriture dans l'ancien champ global « chef de poste », qui n'est plus affiché.
      } else if (!value) {
        updatedReel.sector = rowWrapper.plan?.sector || updatedReel.sector; // « Choisir le chantier » : retour au secteur prévu
      }
    }
    clone[index] = { ...rowWrapper, reel: updatedReel };
    setMinageRows(clone);
  };

  const handleToggleVoleeRatee = (postName: string, rowIndex: number) => {
    const { minageRows, setMinageRows } = getPostState(postName);
    const clone = [...minageRows];
    const rowWrapper = clone[rowIndex];
    if (!rowWrapper) return;

    const updatedReel = { ...rowWrapper.reel };
    const isCurrentlyRatee = updatedReel.volee_ratee === true;
    const backupKey = `${selectedDate}|${postName}|${rowWrapper.rowId}`;

    if (!isCurrentlyRatee) {
      // Valeurs saisies gardées en mémoire : annuler la V.R les remet telles quelles (rien à ressaisir).
      voleeRateeBackupRef.current[backupKey] = {
        meterage: updatedReel.meterage, realMeterage: updatedReel.realMeterage, realRounds: updatedReel.realRounds,
        realHoles: updatedReel.realHoles, chargedHoles: updatedReel.chargedHoles, emptyHoles: updatedReel.emptyHoles,
        anfo: updatedReel.anfo, tovex: updatedReel.tovex, amorces: updatedReel.amorces,
      };
      updatedReel.volee_ratee = true;
      updatedReel.meterage = 0;
      updatedReel.realMeterage = 0;
      updatedReel.realRounds = 0;
      updatedReel.realHoles = 0;
      updatedReel.chargedHoles = 0;
      updatedReel.emptyHoles = 0;
      updatedReel.anfo = 0;
      updatedReel.tovex = 0;
      updatedReel.amorces = 0;
    } else {
      updatedReel.volee_ratee = false;
      const saved = voleeRateeBackupRef.current[backupKey];
      if (saved) {
        Object.assign(updatedReel, saved);
        delete voleeRateeBackupRef.current[backupKey];
      }
    }

    clone[rowIndex] = { ...rowWrapper, reel: updatedReel };
    setMinageRows(clone);
  };

  const addDeblayageRow = (postName: string) => {
    const { setDeblayageRows, deblayageRows } = getPostState(postName);
    let start = '07:00';
    let end = '14:00';
    if (postName === 'Poste 1') { start = '07:00'; end = '14:00'; }
    else if (postName === 'Poste 2') { start = '15:00'; end = '22:00'; }
    else if (postName === 'Poste 3') { start = '23:00'; end = '06:00'; }

    setDeblayageRows([
      ...deblayageRows,
      {
        rowId: `deblayage_add_${Math.random().toString(36).substr(2, 9)}`,
        plan: createEmptyDeblayage('Imiter 1', start, end),
        reel: createEmptyDeblayage('Imiter 1', start, end)
      }
    ]);
  };

  const deleteDeblayageRow = (postName: string, index: number) => {
    const { setDeblayageRows } = getPostState(postName);
    setDeblayageRows(prev => prev.filter((_, i) => i !== index));
  };

  const updateDeblayageCell = (postName: string, index: number, field: keyof ExcelDeblayage, value: any) => {
    value = noNegative(value);
    const { setDeblayageRows, deblayageRows } = getPostState(postName);
    const clone = [...deblayageRows];
    const rowWrapper = clone[index];
    const updatedReel = { ...rowWrapper.reel, [field]: value };

    if (field === 'driverMatricule') {
      const emp = activeEmployees.find(e => (e.matricule || '').trim().toUpperCase() === String(value).trim().toUpperCase());
      updatedReel.driverName = emp ? `${emp.nom} ${emp.prenom}` : '';
    }
    if (field === 'chantierId') {
      // comme en Minage : rattacher la ligne au secteur du chantier choisi (le badge secteur suit)
      const foundChan = chantiers.find(c => c.id === value);
      if (foundChan && foundChan.sector) updatedReel.sector = foundChan.sector;
      else if (!value) updatedReel.sector = rowWrapper.plan?.sector || updatedReel.sector; // « Choisir le chantier » : retour au secteur prévu
    }
    if (field === 'engineId' || field === 'engineCode') {
      const code = String(value);
      updatedReel.engineCode = code;
      updatedReel.engineId = code;
      const cap = getBucketCapacity(code, platformSettings?.lhdBucketCapacities);
      updatedReel.volumeEstimated = (Number(updatedReel.godets) || 0) * cap;
    }
    if (field === 'godets') {
      const gCount = Number(value) || 0;
      const engCode = updatedReel.engineCode || updatedReel.engineId || rowWrapper.plan.engineCode || '';
      const cap = getBucketCapacity(engCode, platformSettings?.lhdBucketCapacities);
      updatedReel.volumeEstimated = gCount * cap;
    }
    clone[index] = { ...rowWrapper, reel: updatedReel };
    setDeblayageRows(clone);
  };



  const updateExtractionCell = (postName: string, index: number, field: keyof ExcelExtraction, value: any) => {
    value = noNegative(value);
    const { setExtractionRows, extractionRows } = getPostState(postName);
    const clone = [...extractionRows];
    const rowWrapper = clone[index];
    const updatedReel = { ...rowWrapper.reel, [field]: value };
    clone[index] = { ...rowWrapper, reel: updatedReel };
    setExtractionRows(clone);
  };

  const addMaintenanceRow = (postName: string) => {
    const { setMaintenanceRows, maintenanceRows } = getPostState(postName);
    setMaintenanceRows([
      ...maintenanceRows,
      {
        rowId: `maintenance_add_${Math.random().toString(36).substr(2, 9)}`,
        plan: createEmptyMaintenance(),
        reel: createEmptyMaintenance()
      }
    ]);
  };

  const deleteMaintenanceRow = (postName: string, index: number) => {
    const { setMaintenanceRows } = getPostState(postName);
    setMaintenanceRows(prev => prev.filter((_, i) => i !== index));
  };

  const updateMaintenanceCell = (postName: string, index: number, field: keyof ExcelMaintenance, value: any) => {
    value = noNegative(value);
    const { setMaintenanceRows, maintenanceRows } = getPostState(postName);
    const clone = [...maintenanceRows];
    const rowWrapper = clone[index];
    const updatedReel = { ...rowWrapper.reel, [field]: value };

    if (field === 'agentMatricule') {
      const emp = activeEmployees.find(e => (e.matricule || '').trim().toUpperCase() === String(value).trim().toUpperCase());
      updatedReel.agentName = emp ? `${emp.nom} ${emp.prenom}` : '';
    }
    if (field === 'engineId') {
      updatedReel.engineCode = String(value);
    }
    clone[index] = { ...rowWrapper, reel: updatedReel };
    setMaintenanceRows(clone);
  };

  const addBoulonnageRow = (postName: string) => {
    const { setBoulonnageRows, boulonnageRows } = getPostState(postName);
    setBoulonnageRows([
      ...boulonnageRows,
      {
        rowId: `boulonnage_add_${Math.random().toString(36).substr(2, 9)}`,
        plan: createEmptyBoulonnage(),
        reel: createEmptyBoulonnage()
      }
    ]);
  };

  const deleteBoulonnageRow = (postName: string, index: number) => {
    const { setBoulonnageRows } = getPostState(postName);
    setBoulonnageRows(prev => prev.filter((_, i) => i !== index));
  };

  const updateBoulonnageCell = (postName: string, index: number, field: keyof ExcelBoulonnage, value: any) => {
    const { setBoulonnageRows, boulonnageRows } = getPostState(postName);
    const clone = [...boulonnageRows];
    const rowWrapper = clone[index];
    // Entiers ≥ 0 : boulons, trous, pétards, amorces. Au dixième ≥ 0 : grillage (m²), mètres, longueur, heures, explosifs.
    let safeValue = value;
    if (['realBolts', 'realHoles', 'anchorHoles', 'petards', 'amorces'].includes(field as string)) safeValue = whole(value) ?? 0;
    else if (['grillageQuantity', 'realMeters', 'anchorLengthM', 'hours', 'tovex', 'anfo'].includes(field as string)) safeValue = tenth(value) ?? 0;
    else if (field === 'anchorBar') safeValue = parseBar(value) || '1.2m';
    let updatedReel: any = { ...rowWrapper.reel, [field]: safeValue };

    if (field === 'minerMatricule') {
      const emp = employees.find(e => (e.matricule || '').trim().toUpperCase() === String(value).trim().toUpperCase());
      updatedReel.minerName = emp ? `${emp.nom} ${emp.prenom}` : '';
    }
    if (field === 'assistantMatricule') {
      const emp = employees.find(e => (e.matricule || '').trim().toUpperCase() === String(value).trim().toUpperCase());
      updatedReel.assistantName = emp ? `${emp.nom} ${emp.prenom}` : '';
    }
    if (field === 'chantierId') {
      const foundChan = chantiers.find(c => c.id === value);
      if (foundChan && foundChan.sector) {
        updatedReel.sectorGroup = foundChan.sector;
      }
      // Le sondage choisi appartenait à l'ancien chantier
      updatedReel.sondageId = null; updatedReel.sondageName = null;
    }
    if (field === 'type') {
      // Nouveau type : ses champs repartent à vide ; grillage prévu au planning repris pour un soutènement.
      updatedReel = { ...updatedReel, ...annexFieldsReset(String(value)), plannedBolts: rowWrapper.reel.plannedBolts, done: undefined, realMeters: null, sondageEnd: null, volee_ratee: false };
      if (value === 'Soutènement') updatedReel.grillageQuantity = Number(rowWrapper.plan?.grillageQuantity) || 0;
    }
    if (field === 'sondageId') {
      const ch = chantiers.find(c => c.id === updatedReel.chantierId);
      const sd = (ch?.sondages || []).find((x: ChantierSondage) => x.id === value) || null;
      updatedReel.sondageId = sd ? sd.id : null;
      updatedReel.sondageName = sd ? sd.name : null;
    }
    if (field === 'volee_ratee' && value === true) updatedReel.realMeters = 0; // sondage raté : 0 m
    clone[index] = { ...rowWrapper, reel: updatedReel };
    setBoulonnageRows(clone);
  };

  // Helper to calculate daily totals of planned vs realized meterage for checklist validation
  const calculateTotalsForChecklist = () => {
    let totalMeteragePlanned = 0;
    let totalMeterageRealised = 0;
    const postsListCheck = ['Poste 1', 'Poste 2', 'Poste 3'];
    
    for (const pName of postsListCheck) {
      const { minageRows } = getPostState(pName);
      if (Array.isArray(minageRows)) {
        for (const row of minageRows) {
          // Planned meterage
          const planMet = Number(row.plan?.meterage) || 0;
          totalMeteragePlanned += planMet;

          // Realised meterage
          const rMet = row.reel?.realMeterage !== undefined && row.reel?.realMeterage !== null
            ? row.reel.realMeterage
            : (row.reel?.meterage !== undefined ? row.reel?.meterage : 0);
          totalMeterageRealised += (Number(rMet) || 0);
        }
      }
    }
    return { totalPlanned: totalMeteragePlanned, totalRealised: totalMeterageRealised };
  };

  const validateEnteredMatricules = (): boolean => {
    if (!employees || employees.length === 0) {
      // liste RH pas encore chargée : on ne laisse rien passer sans contrôle
      safeAlert("La liste du personnel n'est pas encore chargée. Patientez quelques secondes puis réessayez.", "Contrôle des matricules", "info");
      return false;
    }
    const activeAndRhMats = new Set(employees.map(e => (e.matricule || '').toUpperCase().trim()).filter(Boolean));
    const invalidSet = new Set<string>();

    const checkMat = (mat?: string) => {
      if (!mat) return;
      const clean = mat.toUpperCase().trim();
      if (clean && !activeAndRhMats.has(clean)) {
        invalidSet.add(clean);
      }
    };

    const postsListCheck = ['Poste 1', 'Poste 2', 'Poste 3'];
    for (const pName of postsListCheck) {
      const {
        minageRows, deblayageRows, boulonnageRows, extractionRows, maintenanceRows,
        chiefMatricule, secondChiefMatricule, sectorChefs
      } = getPostState(pName);

      checkMat(chiefMatricule);
      checkMat(secondChiefMatricule);

      if (sectorChefs) {
        Object.values(sectorChefs).forEach((sc: any) => {
          checkMat(sc?.chiefMatricule);
          checkMat(sc?.secondChiefMatricule);
        });
      }

      if (Array.isArray(minageRows)) {
        minageRows.forEach(r => {
          if (r.reel?.chantierId || r.reel?.minerMatricule || r.reel?.assistantMatricule) {
            checkMat(r.reel?.minerMatricule);
            checkMat(r.reel?.assistantMatricule);
          }
        });
      }

      if (Array.isArray(deblayageRows)) {
        deblayageRows.forEach(r => {
          if (r.reel?.engineId || r.reel?.driverMatricule || r.reel?.godets) {
            checkMat(r.reel?.driverMatricule);
          }
        });
      }

      if (Array.isArray(boulonnageRows)) {
        boulonnageRows.forEach(r => {
          if (r.reel?.chantierId || r.reel?.minerMatricule || r.reel?.assistantMatricule) {
            checkMat(r.reel?.minerMatricule);
            checkMat(r.reel?.assistantMatricule);
          }
        });
      }

      if (Array.isArray(extractionRows)) {
        // chaque case remplie est contrôlée, même si le treuilliste et l'équipier 1 sont vides
        extractionRows.forEach(r => {
          checkMat(r.reel?.treuilliste);
          checkMat(r.reel?.equipier1);
          checkMat(r.reel?.equipier2);
          checkMat(r.reel?.equipier3);
          checkMat(r.reel?.equipier4);
        });
      }

      // boutefeux de chaque secteur
      Object.values((sectorBoutefeusByPost || {})[pName] || {}).forEach((bf: any) => checkMat(typeof bf === 'string' ? bf : bf?.matricule));

      if (Array.isArray(maintenanceRows)) {
        maintenanceRows.forEach(r => {
          if (r.reel?.agentMatricule || r.reel?.engineId) {
            checkMat(r.reel?.agentMatricule);
          }
        });
      }
    }

    if (invalidSet.size > 0) {
      const listStr = Array.from(invalidSet).join(', ');
      safeAlert(
        `Validation RH Impossible :\nLe(s) matricule(s) suivant(s) ne correspondent à aucun employé enregistré dans la base RH :\n- ${listStr}\n\nVeuillez vérifier la saisie ou sélectionner un employé valide avant de sceller le registre.`,
        "Matricule Inconnu",
        "error"
      );
      return false;
    }
    return true;
  };

  // Save Workbook (Opens Checklist Modal first for Module 2)
  const saveWorkbook = async () => {
    if (isMonthClosed) {
      safeAlert("ERREUR : Ce mois est clôturé et verrouillé. Aucune modification n'est permise.", "Mois Clôturé", "error");
      return;
    }

    if (readOnlyRef.current) {
      safeAlert("Ce registre est scellé. Pour le modifier, il faut d'abord le desceller.", "Registre scellé", "info");
      return;
    }
    if (!validateEnteredMatricules()) {
      return;
    }

    // Minage : type d'avancement ; travaux annexes : Fait ou Non fait, et le sondage
    const annexIssues: string[] = [];
    ['Poste 1', 'Poste 2', 'Poste 3'].forEach(pName => {
      const { boulonnageRows, minageRows } = getPostState(pName);
      // Minage : type d'avancement obligatoire sur chaque ligne avec un chantier (comme à la Planification)
      (minageRows || []).forEach((r, i) => {
        if ((r.reel?.chantierId) && !r.reel?.advanceType) {
          annexIssues.push(`${pName}, minage ligne ${i + 1} (${chantiers.find(c => c.id === r.reel.chantierId)?.name || 'chantier'}) : choisissez le type d'avancement`);
        }
      });
      const chName = (i: number) => chantiers.find(c => c.id === (boulonnageRows[i]?.reel?.chantierId || boulonnageRows[i]?.plan?.chantierId))?.name || 'chantier';
      annexRowsMissingDone(boulonnageRows).forEach(i => annexIssues.push(`${pName}, ligne ${i + 1} (${chName(i)}, ${boulonnageRows[i]?.reel?.type}) : indiquez Fait ou Non fait`));
      sondageRowsWithoutSondage(boulonnageRows).forEach(i => annexIssues.push(`${pName}, ligne ${i + 1} (${chName(i)}) : choisissez le sondage`));
    });
    if (annexIssues.length > 0) {
      safeAlert(`Registre incomplet :\n- ${annexIssues.join('\n- ')}`, 'Registre', 'error');
      return;
    }

    // Open the checklist modal first
    setShowChefChecklistModal(true);
  };

  // Final Sealing and Database Commit
  const commitSealAndSave = async () => {
    // Confirmation professionnelle : volée sans aucun explosif, et compteur de lignes dont le
    // réel n'a subi AUCUN ajustement par rapport au plan pré-rempli (trous + explosifs).
    let unadjustedRowsCount = 0;
    let anyBlastWithoutExplosives = false;
    const postsListCheck = ['Poste 1', 'Poste 2', 'Poste 3'];
    
    for (const pName of postsListCheck) {
      const { minageRows } = getPostState(pName);
      if (Array.isArray(minageRows)) {
        for (const row of minageRows) {
          const isFilled = !!(row.reel?.chantierId || row.reel?.minerMatricule || row.reel?.assistantMatricule);
          if (isFilled) {
            const planAnfo = Number(row.plan?.anfo) || 0;
            const planTovex = Number(row.plan?.tovex) || 0;
            const planAmmorces = Number(row.plan?.amorces) || 0;

            const reelAnfo = Number(row.reel?.anfo) || 0;
            const reelTovex = Number(row.reel?.tovex) || 0;
            const reelAmmorces = Number(row.reel?.amorces) || 0;
            // un 0 saisi est un vrai 0 (pas d'avancement) : on ne retombe sur le prévu que si le réel n'est pas saisi
            const rRaw = row.reel?.realMeterage;
            const rMeterage = Number(rRaw !== undefined && rRaw !== null && (rRaw as any) !== '' ? rRaw : row.reel?.meterage) || 0;
            
            if (rMeterage > 0 && !row.reel?.volee_ratee && (reelAnfo === 0 && reelTovex === 0)) {
              anyBlastWithoutExplosives = true;
            }

            const typeCheck = advanceTypeOfRow(row);
            const secCheck = sectionOfMinageRow(row);
            const barCheck = barOfRow(row);
            const expectedCheck = secCheck && barCheck ? theoreticalExplosives(typeCheck, secCheck, barCheck) : null;
            const planHolesCheck = Number(row.plan?.plannedHoles) || expectedCheck?.trous || 0;
            const reelHoles = Number(row.reel?.realHoles) || 0;
            const reelChargedHoles = Number(row.reel?.chargedHoles) || 0;

            const isRowUnadjusted =
              !!expectedCheck &&
              reelHoles === planHolesCheck &&
              reelChargedHoles === expectedCheck.amorces &&
              reelAnfo === planAnfo &&
              reelTovex === planTovex &&
              reelAmmorces === planAmmorces;

            if (isRowUnadjusted) {
              unadjustedRowsCount++;
            }
          }
        }
      }
    }

    // Même principe pour Déblayage : godets/volumeEstimated pré-remplis depuis le plan,
    // on compte les lignes laissées exactement identiques, sans aucun ajustement.
    let anyActiveDeblayage = false;
    let deblayageUnadjustedCount = 0;

    for (const pName of postsListCheck) {
      const { deblayageRows } = getPostState(pName);
      if (Array.isArray(deblayageRows)) {
        for (const row of deblayageRows) {
          const isFilled = !!(row.reel?.chantierId || row.reel?.driverMatricule);
          if (isFilled) {
            anyActiveDeblayage = true;
            const planGodets = Number(row.plan?.godets) || 0;
            const planVolume = Number(row.plan?.volumeEstimated) || 0;
            const reelGodets = Number(row.reel?.godets) || 0;
            const reelVolume = Number(row.reel?.volumeEstimated) || 0;

            if (reelGodets === planGodets && reelVolume === planVolume) {
              deblayageUnadjustedCount++;
            }
          }
        }
      }
    }

    const allIdentical = unadjustedRowsCount >= 5;
    const deblayageIdentical = anyActiveDeblayage && deblayageUnadjustedCount >= 5;

    const proceedSave = async () => {
      setSaveStatus('saving');
      try {
        const postsList = ['Poste 1', 'Poste 2', 'Poste 3'];
        const postesObj: any = {};

        for (const pName of postsList) {
          const pKey = pName === 'Poste 1' ? 'poste1' : pName === 'Poste 2' ? 'poste2' : 'poste3';
          const {
            minageRows, deblayageRows, boulonnageRows, extractionRows, maintenanceRows,
            chiefMatricule, chiefName, secondChiefMatricule, secondChiefName,
            sectorChefs
          } = getPostState(pName);

          // Inject the sector-specific chef(s) into each individual minage row for compatibility
          const finalMinageRows = minageRows.map(row => {
            const rowSecName = row.reel.sector || sectorOfRow(row) || 'Autres / Non Classés';
            const secChief = sectorChefs[rowSecName] || { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' };
            const finalChiefMatricule = secChief.chiefMatricule;
            const clean = (m: string) => (m ? getEmployeeName(m).replace(/\s*\(([^()]*)\)\s*$/, '') : '');
            const chiefNm = secChief.chiefName || clean(secChief.chiefMatricule);
            const secondNm = secChief.secondChiefName || clean(secChief.secondChiefMatricule);
            const finalChiefName = secondNm ? `${chiefNm} / ${secondNm}` : chiefNm;
            return {
              ...row,
              reel: {
                ...row.reel,
                chiefMatricule: finalChiefMatricule,
                chiefName: finalChiefName,
                volee_ratee: row.reel?.volee_ratee ?? false
              }
            };
          });

          postesObj[pKey] = {
            chiefMatricule: chiefMatricule || '',
            chiefName: chiefName || '',
            secondChiefMatricule: secondChiefMatricule || '',
            secondChiefName: secondChiefName || '',
            status: 'scelle',
            minage: finalMinageRows,
            // Secteur toujours renseigné sur chaque ligne de déblayage (planification ou chantier).
            deblayage: deblayageRows.map(r => {
              const sec = sectorOfRow(r);
              return sec && !r.reel?.sector ? { ...r, reel: { ...r.reel, sector: sec } } : r;
            }),
            // FAIT / NON FAIT des travaux annexes écrit au scellement (boulonnage : au moins un boulon ou du grillage)
            boulonnage: (boulonnageRows || []).map(r => finalizeAnnexRowAtSeal(r)),
            extraction: extractionRows,
            maintenance: maintenanceRows,
            sectorChefs: Object.fromEntries(Object.entries(sectorChefs || {}).map(([sec, c]: [string, any]) => [sec, {
              ...c,
              // Nom complété depuis le personnel quand il manque (chef prérempli avant le chargement de l'effectif).
              chiefName: c?.chiefName || (c?.chiefMatricule ? getEmployeeName(c.chiefMatricule).replace(/\s*\(([^()]*)\)\s*$/, '') : ''),
              secondChiefName: c?.secondChiefName || (c?.secondChiefMatricule ? getEmployeeName(c.secondChiefMatricule).replace(/\s*\(([^()]*)\)\s*$/, '') : ''),
            }])),
            // Boutefeu réel par secteur, et encadrement planifié (pour le suivi des absences).
            sectorBoutefeus: Object.fromEntries(Object.entries((sectorBoutefeusByPost[pName] || {}) as Record<string, SectorPerson>)
              .filter(([, v]) => !!v?.matricule)
              .map(([sec, v]) => [sec, { matricule: v.matricule, name: v.name || getEmployeeName(v.matricule).replace(/\s*\(([^()]*)\)\s*$/, '') }])),
            planEncadrement: planEncadrementByPost[pName] || EMPTY_ENCADREMENT_PLAN
          };
        }

        // Métrage planifié / réalisé de la journée (3 postes) : sert uniquement à l'alerte d'incohérence anti-fraude.
        // Les autres totaux (déblayage, wagons, explosifs…) ne sont plus copiés : les pages d'analyse les recalculent
        // toujours depuis les registres, ils ne peuvent donc jamais diverger.
        let totalMeteragePlanned = 0;
        let totalMeterageRealised = 0;
        for (const pName of postsList) {
          const pKey = pName === 'Poste 1' ? 'poste1' : pName === 'Poste 2' ? 'poste2' : 'poste3';
          (postesObj[pKey]?.minage || []).forEach((r: any) => {
            totalMeteragePlanned += Number(r.plan?.meterage) || 0;
            const rMet = r.reel?.realMeterage !== undefined && r.reel?.realMeterage !== null
              ? r.reel.realMeterage
              : (r.reel?.meterage !== undefined ? r.reel?.meterage : 0);
            totalMeterageRealised += (Number(rMet) || 0);
          });
        }

        const isAllConforme = checklistAlignment === 'conforme' &&
                              checklistDepth === 'conforme' &&
                              checklistTamping === 'conforme' &&
                              checklistTovex === 'conforme' &&
                              checklistSequence === 'conforme';
        const isLieDetected = totalMeteragePlanned > 0 && totalMeterageRealised < 0.8 * totalMeteragePlanned && isAllConforme;

        // Heure SERVEUR (jamais l'horloge du PC) pour tout ce qui date le scellement.
        const actor = actorFromAuth(user, profile);
        const nowIso = serverIso();
        const payload = {
          date: selectedDate,
          siteId: activeSiteId,
          status: 'scelle',
          operator: user?.email || 'Secrétaire de Direction SMI',
          sealedByName: actor.name,
          timestamp: nowIso,
          postes: postesObj,
          chefChecklist: {
            alignment: checklistAlignment,
            depth: checklistDepth,
            tamping: checklistTamping,
            tovex: checklistTovex,
            sequence: checklistSequence,
            filledBy: user?.email || 'Secrétaire de Direction SMI',
            filledAt: nowIso,
            alertTriggered: isLieDetected
          },
          // Re-scellement après un descellement : les traces du descellement précédent quittent le registre
          // (elles restent, avec le motif, dans le journal d'audit).
          unsealedAt: deleteField(),
          unsealedBy: deleteField(),
          unsealedByName: deleteField(),
          unsealReason: deleteField()
        };

        const prodDocId = getDocId(activeSiteId, selectedDate);
        const prodDocRef = doc(db, 'production', prodDocId);
        const closuresDocRef = doc(db, 'settings', 'closures');
        const sealRef = sealDocRef(prodDocId);

        await runTransaction(db, async (transaction) => {
          const closureSnap = await transaction.get(closuresDocRef);
          if (closureSnap.exists() && isDateInClosedMonth(selectedDate, closureSnap.data())) {
            throw new Error("CE_MOIS_EST_CLOTURE");
          }
          // Un registre déjà scellé (par un collègue ou dans un autre onglet) ne se re-scelle pas par-dessus.
          const existingSnap = await transaction.get(prodDocRef);
          if (existingSnap.exists() && isSealedRegister(existingSnap.data())) {
            throw new Error("REGISTRE_DEJA_SCELLE");
          }
          const sealSnap = await transaction.get(sealRef);
          const isFirstSeal = !sealSnap.exists();

          transaction.set(prodDocRef, payload, { merge: true });

          // Premier scellement : date SERVEUR figée (création seule) = début de la fenêtre de descellement libre de 48 h.
          if (isFirstSeal) {
            transaction.set(sealRef, {
              date: selectedDate,
              siteId: activeSiteId,
              firstSealedAtTs: serverTimestamp(),
              firstSealedBy: actor.email,
              firstSealedByName: actor.name
            });
          }

          transaction.set(
            doc(collection(db, 'audit_logs')),
            buildAuditEntry(
              actor,
              isFirstSeal ? 'SCELLEMENT' : 'RESCELLEMENT',
              `Registre du ${formatFrenchDate(selectedDate)} ${isFirstSeal ? 'scellé' : 're-scellé'} par ${actor.name}.`,
              { targetDate: selectedDate, alertTriggered: isLieDetected }
            )
          );
        });

        // Clear draft on successful save
        localStorage.removeItem(`draft_production_${selectedDate}`);
        draftBaselineRef.current = null;   // la version gravée devient la nouvelle référence
        setDraftAvailable(false);

        setIsTemplateLoaded(false);
        setTemplateDateHint('');
        setSaveStatus('saved');
        setShowChefChecklistModal(false);
        
        // Show the beautiful Hydromines success toast
        notify({ type: 'success', title: 'Enregistrement confirmé', message: `Le registre journalier du ${formatFrenchDate(selectedDate)} a été enregistré avec succès et gravé au Registre SMI.` });

        setTimeout(() => setSaveStatus('idle'), 2500);
      } catch (err: any) {
        console.error("Error saving workbook: ", err);
        setSaveStatus('error');
        if (err?.message === "CE_MOIS_EST_CLOTURE") {
          safeAlert("Ce mois est actuellement clôturé. Les modifications ne peuvent pas être enregistrées.", "Mois Clôturé", "error");
        } else if (err?.message === "REGISTRE_DEJA_SCELLE") {
          safeAlert("Ce registre vient d'être scellé (par un collègue ou dans un autre onglet). Rien n'a été écrasé. Rechargez la page avant toute nouvelle saisie.", "Registre déjà scellé", "error");
        } else if (err?.code === 'permission-denied') {
          safeAlert("Enregistrement refusé par les règles de sécurité. Rien n'a été modifié. Si les règles viennent d'être mises à jour, rechargez la page ; sinon prévenez l'administrateur.", "Accès Refusé", "error");
        } else {
          safeAlert("Une erreur est survenue lors de l'enregistrement. Veuillez réessayer.", "Erreur d'enregistrement", "error");
        }
      }
    };

    const minageMsgPart = allIdentical
      ? `${unadjustedRowsCount} lignes de minage (trous réels, trous chargés, ANFO, Tovex, amorces exactement identiques au plan)`
      : '';
    const deblayageMsgPart = deblayageIdentical
      ? `${deblayageUnadjustedCount} lignes de déblayage (godets et volume exactement identiques au plan)`
      : '';
    const combinedUnadjustedMsg = [minageMsgPart, deblayageMsgPart].filter(Boolean).join(' ET ');
    const unadjustedWarningMsg = `${combinedUnadjustedMsg} n'ont reçu AUCUN ajustement par rapport à ce qui était planifié. Êtes-vous sûr que le résultat réel correspond vraiment, chiffre par chiffre, à ce qui était prévu ? Si non, veuillez corriger avant d'enregistrer.`;
    const anyUnadjustedAlert = allIdentical || deblayageIdentical;

    if (anyBlastWithoutExplosives) {
      safeConfirm(
        "Attention : Au moins une volée réelle présente un métrage creusé sans aucune consommation d'explosifs (0 kg ANFO et 0 kg Tovex). Souhaitez-vous quand même sceller ce registre ?",
        async () => {
          if (anyUnadjustedAlert) {
            safeConfirm(
              unadjustedWarningMsg,
              async () => {
                await proceedSave();
              }
            );
          } else {
            await proceedSave();
          }
        }
      );
    } else if (anyUnadjustedAlert) {
      safeConfirm(
        unadjustedWarningMsg,
        async () => {
          await proceedSave();
        }
      );
    } else {
      await proceedSave();
    }
  };

  // Qui peut quoi (voir lib/registerSeal.ts) : Direction/Superadmin descellent à tout moment ; Secrétaire et Responsable
  // pendant les 48 h qui suivent le premier scellement (heure serveur), ensuite ils envoient une demande à la Direction.
  const isDecider = !!profile && ['admin', 'direction'].includes(profile.role);
  const isFieldRole = !!profile && ['secretary', 'responsible'].includes(profile.role);
  const unsealWindowOpen = isUnsealWindowOpen(firstSealedMs, serverNow());
  const unsealWindowEnd = unsealWindowEndsAt(firstSealedMs);
  const canUnsealDirectly = isDecider || (isFieldRole && unsealWindowOpen);
  const openUnsealDialog = () => {
    if (isMonthClosed) {
      safeAlert("Ce mois est clôturé. Aucun descellement n'est autorisé.", "Mois Clôturé", "error");
      return;
    }
    if (!isDecider && !isFieldRole) {
      safeAlert("Vous n'avez pas l'autorisation de desceller ce registre.", "Accès Refusé", "error");
      return;
    }
    // Le délai se recalcule à l'instant du clic (heure serveur), pas sur l'affichage qui date de la dernière minute.
    const directNow = isDecider || isUnsealWindowOpen(firstSealedMs, serverNow());
    setUnsealDialog({ mode: directNow ? 'direct' : 'request', reason: '', busy: false, error: '' });
  };

  const submitUnsealDialog = async () => {
    if (!unsealDialog) return;
    const motif = unsealDialog.reason.trim();
    if (motif.length < UNSEAL_REASON_MIN) {
      setUnsealDialog({ ...unsealDialog, error: `Le motif est obligatoire (au moins ${UNSEAL_REASON_MIN} caractères).` });
      return;
    }
    setUnsealDialog({ ...unsealDialog, busy: true, error: '' });
    const actor = actorFromAuth(user, profile);
    const prodDocId = getDocId(activeSiteId, selectedDate);

    if (unsealDialog.mode === 'request') {
      try {
        await submitApprovalRequest({
          type: 'unseal_register',
          targetId: prodDocId,
          targetLabel: `Registre du ${formatFrenchDate(selectedDate)}`,
          reason: motif,
          actor
        });
        setUnsealDialog(null);
        notify({ type: 'success', title: 'Enregistrement confirmé', message: `Demande de descellement du registre du ${formatFrenchDate(selectedDate)} envoyée à la Direction. Vous serez prévenu(e) de sa décision dans les notifications.` });
      } catch (err: any) {
        console.error("Error sending unseal request: ", err);
        setUnsealDialog({ mode: 'request', reason: motif, busy: false, error: err?.message || "La demande n'a pas pu être envoyée. Rien n'a été modifié." });
      }
      return;
    }

    setSaveStatus('saving');
    try {
      const docRef = doc(db, 'production', prodDocId);
      const closuresDocRef = doc(db, 'settings', 'closures');

      await runTransaction(db, async (transaction) => {
        const closureSnap = await transaction.get(closuresDocRef);
        if (closureSnap.exists() && isDateInClosedMonth(selectedDate, closureSnap.data())) {
          throw new Error("CE_MOIS_EST_CLOTURE");
        }

        const docSnap = await transaction.get(docRef);
        if (!docSnap.exists()) {
          throw new Error("REGISTRE_INTROUVABLE");
        }
        if (!isSealedRegister(docSnap.data())) {
          throw new Error("DEJA_DESCELLE");
        }

        const { payload, audit } = buildUnsealWrite({
          currentData: docSnap.data(),
          date: selectedDate,
          siteId: activeSiteId,
          actor,
          reason: motif
        });
        transaction.set(docRef, payload);
        transaction.set(doc(collection(db, 'audit_logs')), audit);
      });

      setUnsealDialog(null);
      // « idle » et non « saved » : le bouton du bas afficherait « GRAVÉ AVEC SUCCÈS » alors que le registre vient d'être rouvert.
      setSaveStatus('idle');
      notify({ type: 'success', title: 'Enregistrement confirmé', message: `Le registre journalier du ${formatFrenchDate(selectedDate)} a été descellé avec succès. Vous pouvez maintenant le modifier.` });
    } catch (err: any) {
      console.error("Error unsealing workbook: ", err);
      setSaveStatus('error');
      let message = "Erreur lors du descellement du registre. Rien n'a été modifié.";
      let nextMode: 'direct' | 'request' = 'direct';
      if (err?.message === "CE_MOIS_EST_CLOTURE") message = "Ce mois est clôturé. Aucun descellement n'est autorisé.";
      else if (err?.message === "REGISTRE_INTROUVABLE") message = "Aucun document enregistré trouvé pour cette date.";
      else if (err?.message === "DEJA_DESCELLE") message = "Ce registre n'est plus scellé (déjà descellé). Rechargez la page.";
      else if (err?.code === 'permission-denied' && !isDecider) {
        // Délai de 48 h dépassé côté serveur : on bascule le dialogue sur la demande à la Direction (motif conservé).
        message = "Le délai de 48 h est dépassé : le descellement direct est refusé. Envoyez votre demande à la Direction.";
        nextMode = 'request';
      }
      setUnsealDialog({ mode: nextMode, reason: motif, busy: false, error: message });
    }
  };

  const exportPlanningToProduction = async (targetDate: string) => {
    if (!targetDate) return;
    if (isMonthClosed) {
      safeAlert("Ce mois est clôturé. Aucune modification de production ou ré-exportation n'est autorisée.", "Mois Clôturé", "error");
      return;
    }
    // Un registre SCELLÉ ne se remplace jamais par un modèle de planning : il faut d'abord le desceller (motif tracé).
    const sealedMessage = `Le registre du ${formatFrenchDate(selectedDate)} est SCELLÉ : importer le planning l'écraserait. Si vous devez vraiment repartir du planning, descellez d'abord le registre (le motif est tracé dans le journal).`;
    if (isSealedRegister(allProductionDocs.find(d => d.id === getDocId(activeSiteId, selectedDate)))) {
      safeAlert(sealedMessage, "Registre Scellé", "error");
      return;
    }

    safeConfirm(
      `Attention : Cette action va écraser les données du réalisé de production actuel pour la date du ${formatFrenchDate(selectedDate)} avec les planifications du ${formatFrenchDate(targetDate)}. Vos éventuelles saisies de réalisé en cours pour cette journée seront remplacées. Voulez-vous vraiment continuer ?`,
      async () => {
        setSyncingBridge(true);
        setBridgeSuccessDate('');
        try {
          // Relecture serveur juste avant d'écrire : un collègue a pu sceller ce registre entre-temps.
          const liveSnap = await getDoc(doc(db, 'production', getDocId(activeSiteId, selectedDate)));
          if (liveSnap.exists() && isSealedRegister(liveSnap.data())) {
            safeAlert(sealedMessage, "Registre Scellé", "error");
            setSyncingBridge(false);
            return;
          }

          // 1. Fetch the daily planning sheet for targetDate
          const planSnap = await getDoc(doc(db, 'daily_planning_sheets', getDocId(activeSiteId, targetDate)));
          if (!planSnap.exists()) {
            safeAlert(`Aucune planification trouvée pour le ${formatFrenchDate(targetDate)}. Veuillez d'avance enregistrer une planification pour ce jour.`, "Saisie SMI requise", "error");
            setSyncingBridge(false);
            return;
          }

          const planData = planSnap.data();
          const postesObj: any = {};
          const postsList = ['Poste 1', 'Poste 2', 'Poste 3'];

          postsList.forEach(pName => {
            const pKey = pName === 'Poste 1' ? 'poste1' : pName === 'Poste 2' ? 'poste2' : 'poste3';
            const pPlanRaw = planData?.postes?.[pKey];
            const pPlan = pPlanRaw ? preprocessPlannedRows(pPlanRaw) : null;

            const minageRows = pPlan ? generateFromPlan(filterRealPlannedRows(pPlan.minage || [], 'minage'), createEmptyMinage, pName, 'minage') : [];
            const deblayageRows = pPlan ? generateFromPlan(filterRealPlannedRows(pPlan.deblayage || [], 'deblayage'), createEmptyDeblayage, pName, 'deblayage') : [];
            const boulonnageRows = pPlan ? generateFromPlan(filterRealPlannedRows(pPlan.boulonnage || [], 'boulonnage'), createEmptyBoulonnage, pName, 'boulonnage') : [];
            const extractionRows = pPlan ? generateFromPlan(filterRealPlannedRows(pPlan.extraction || [], 'extraction'), createEmptyExtraction, pName, 'extraction') : [];
            const maintenanceRows = pPlan ? generateFromPlan(filterRealPlannedRows(pPlan.maintenance || [], 'maintenance'), createEmptyMaintenance, pName, 'maintenance') : [];

            // Active planned rows
            const finalMinage = minageRows;
            const finalDeblayage = deblayageRows;
            const finalExtraction = extractionRows;
            const finalMaintenance = maintenanceRows;

            // Inject sector chiefs
            // 3e argument planData : repli sur les chefs stockés à la racine de la fiche de plan
            const sectorChefs = pPlanRaw?.sectorChefs || buildDefaultSectorChefs(pName, targetDate, planData);
            // encadrement planifié (chefs + boutefeus par secteur) recopié depuis la fiche de plan
            const encadrement = encadrementPlanFromSheet(planData, pName);

            // Map and format for production compatibility - with fallback chain for sector matching
            const mappedMinage = finalMinage.map((row: any) => {
              const rowSecName = row.reel?.sector || row.plan?.sector || row.sector || 'Autres / Non Classés';
              const secChief = sectorChefs[rowSecName] || { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' };
              return {
                ...row,
                reel: {
                  ...(row.reel || {}),
                  chiefMatricule: secChief.chiefMatricule || '',
                  chiefName: secChief.secondChiefName ? `${secChief.chiefName} / ${secChief.secondChiefName}` : secChief.chiefName || ''
                }
              };
            });

            postesObj[pKey] = {
              chiefMatricule: pPlanRaw?.chiefMatricule || '',
              chiefName: pPlanRaw?.chiefName || '',
              secondChiefMatricule: pPlanRaw?.secondChiefMatricule || '',
              secondChiefName: pPlanRaw?.secondChiefName || '',
              status: 'planifie',
              minage: mappedMinage,
              deblayage: finalDeblayage,
              boulonnage: boulonnageRows || [],
              extraction: finalExtraction,
              maintenance: finalMaintenance,
              sectorChefs: sectorChefs,
              // boutefeus par secteur + encadrement planifié, comme une sauvegarde normale (sinon perdus à l'export)
              sectorBoutefeus: encadrement.sectorBoutefeus || {},
              planEncadrement: encadrement
            };
          });

          const payload = {
            date: selectedDate,
            siteId: activeSiteId,
            status: 'scelle', // Treat as initialized/sealed template ready for editing
            operator: user?.email || 'Pont d\'Export SMI',
            timestamp: serverIso(),
            postes: postesObj
          };

          // Save to production without merge to prevent ghost fields from previous states
          await setDoc(doc(db, 'production', getDocId(activeSiteId, selectedDate)), payload);

          // le modèle importé remplace les saisies en cours : l'ancien brouillon local n'a plus de sens
          try { localStorage.removeItem(`draft_production_${selectedDate}`); } catch (e) {}
          setDraftAvailable(false);

          setBridgeSuccessDate(targetDate);
          
          // Since it is saved under selectedDate, we can reload of the workbook directly
          await loadGlobalWorkbook(true);
          
          setTimeout(() => {
            setBridgeSuccessDate('');
          }, 5000);

        } catch (err) {
          console.error("Error running SMI Data sync-bridge: ", err);
          safeAlert("Une erreur est survenue lors de l'exportation de la planification.", "Erreur d'exploitation", "error");
        } finally {
          setSyncingBridge(false);
        }
      }
    );
  };

  const standardizeHours = (postName: string) => {
    let start = '07:00';
    let end = '14:00';
    if (postName === 'Poste 1') { start = '07:00'; end = '14:00'; }
    else if (postName === 'Poste 2') { start = '15:00'; end = '22:00'; }
    else if (postName === 'Poste 3') { start = '23:00'; end = '06:00'; }

    const { setMinageRows, setDeblayageRows, setExtractionRows } = getPostState(postName);

    // Ne remplit QUE les heures vides : on ne doit jamais écraser des heures réelles déjà saisies
    // (en Déblayage ou Extraction notamment), même si le bouton n'est visible que dans l'onglet Minage.
    const fill = (row: any) => {
      const hasStart = String(row?.reel?.startTime || '').trim();
      const hasEnd = String(row?.reel?.endTime || '').trim();
      return { ...row, reel: { ...row.reel, startTime: hasStart ? row.reel.startTime : start, endTime: hasEnd ? row.reel.endTime : end } };
    };
    setMinageRows(prev => prev.map(fill));
    setDeblayageRows(prev => prev.map(fill));
    setExtractionRows(prev => prev.map(fill));
  };

  // Coherence / Operational Anomalies calculations for decision makers
  const calculateAnomalies = () => {
    const logs: { level: 'warning' | 'info' | 'danger'; msg: string }[] = [];
    const shifts = ['Poste 1', 'Poste 2', 'Poste 3'];
    
    // Track chef assignments to find repetitions across posts
    const chefShifts: { [matricule: string]: { name: string; shifts: string[] } } = {};

    shifts.forEach(shiftName => {
      const state = getPostState(shiftName);
      const { minageRows: minageWrappers, deblayageRows: deblayageWrappers, sectorChefs } = state;
      const minageRows = minageWrappers.map(w => w.reel);
      const deblayageRows = deblayageWrappers.map(w => w.reel);

      // Check missing chief / double chief within each sector
      const sectors = ['Imiter 2', 'Imiter 1', 'Imiter Est', 'Autres / Non Classés'];
      sectors.forEach(secName => {
        const sectorRows = minageRows.filter(r => (r.sector || '').trim().toLowerCase() === secName.trim().toLowerCase() && r.chantierId);
        const secChief = (sectorChefs || {})[secName] || { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' };
        
        // Missing sector chief when active (Shift 3 is optional as per user criteria: "parfois comme la 3eme poste on a pas un chef et c'est pas grave")
        if (sectorRows.length > 0 && !secChief.chiefMatricule && shiftName !== 'Poste 3') {
          logs.push({
            level: 'danger',
            msg: `Encadrement requis pour ${secName} (${shiftName}) : Des activités de minage sont saisies mais aucun Chef de Poste n'est spécifié pour ce secteur.`
          });
        }

        // Double chief within same sector
        if (secChief.chiefMatricule && secChief.secondChiefMatricule && secChief.chiefMatricule.trim().toUpperCase() === secChief.secondChiefMatricule.trim().toUpperCase()) {
          logs.push({
            level: 'danger',
            msg: `Doublon d'encadrement sur le secteur ${secName} du ${shiftName} : Le chef principal et le deuxième chef possèdent le même matricule (${secChief.chiefMatricule}).`
          });
        }

        // Track chef assignments across shifts ONLY if there is actual activity in this sector for this shift!
        if (sectorRows.length > 0) {
          if (secChief.chiefMatricule) {
            const key = secChief.chiefMatricule.trim().toUpperCase();
            if (!chefShifts[key]) {
              chefShifts[key] = { name: secChief.chiefName || secChief.chiefMatricule, shifts: [] };
            }
            if (!chefShifts[key].shifts.includes(shiftName)) {
              chefShifts[key].shifts.push(shiftName);
            }
          }
          if (secChief.secondChiefMatricule) {
            const key = secChief.secondChiefMatricule.trim().toUpperCase();
            if (!chefShifts[key]) {
              chefShifts[key] = { name: secChief.secondChiefName || secChief.secondChiefMatricule, shifts: [] };
            }
            if (!chefShifts[key].shifts.includes(shiftName)) {
              chefShifts[key].shifts.push(shiftName);
            }
          }
        }
      });

      // 4. Mismatch in scoop vs blast volume
      deblayageRows.forEach(row => {
        if (row.chantierId && row.godets > 0) {
          // toutes les lignes de Minage du chantier (pas seulement la 1re) : volées additionnées, ratées exclues
          const blasts = minageRows.filter(b => b.chantierId === row.chantierId);
          const blast = blasts.length ? { ...blasts.find(b => !b.volee_ratee) ?? blasts[0], realRounds: blasts.reduce((a, b) => a + (b.volee_ratee ? 0 : Number(b.realRounds) || 0), 0) } : undefined;
          const chantierObj = chantiers.find(c => c.id === row.chantierId);
          const cName = chantierObj ? chantierObj.name : 'Chantier';
          
          if (blast) {
            const blastBar = parseBar(blast.barType);
            const advanceFactor = blastBar ? advanceOf(blastBar) : 0;
            const bucketCap = getBucketCapacity(row.engineId || row.engineCode || '', platformSettings?.lhdBucketCapacities) || DEFAULT_BUCKET_CAPACITY;
            // Section inconnue ou barre inconnue : pas de volume théorique (aucune section inventée)
            const inSituVol = blast.realRounds * advanceFactor * (parseSection(blast.gallerySize) || 0);
            const looseVol = inSituVol * 1.5;
            const expectedBuckets = Math.ceil(looseVol / bucketCap);
            // Aucune volée tirée aujourd'hui sur ce chantier (0 volée ou toutes ratées) : le déblayage
            // correspond à du stérile d'un poste précédent. Pas de volume théorique → pas d'alerte « ~0 godets ».
            const noBlastToday = blast.realRounds <= 0;

            if (!noBlastToday && row.godets > expectedBuckets * 1.4) {
              logs.push({
                level: 'danger',
                msg: `Décalage de Déblayage (${shiftName}) sur ${cName} : Le conducteur déclare ${row.godets} godets. Maximum théorique attendu : ~${expectedBuckets} godets.`
              });
            }
          }
        }
      });
    });

    // 5. Chef repetitions across different shifts
    Object.keys(chefShifts).forEach(mat => {
      const assignment = chefShifts[mat];
      if (assignment.shifts.length > 1) {
        logs.push({
          level: 'warning',
          msg: `Rotation de personnel suspecte : Le chef de poste de fond ${assignment.name} (${mat}) est affecté simultanément sur plusieurs postes distincts : ${assignment.shifts.join(', ')}.`
        });
      }
    });

    return logs;
  };

  const renderMinageUnifiedTable = (postName: string) => {
    const { minageRows, sectorChefs } = getPostState(postName);
    const SECTORS = ['Imiter 2', 'Imiter 1', 'Imiter Est', 'Autres / Non Classés'];

    // Verify if there are any rows at all
    if (minageRows.length === 0) {
      return (
        <div className="bg-amber-50/50 border border-amber-200 rounded-xl p-6 text-center max-w-xl mx-auto my-4 shadow-xs" id={`empty_minage_plan_${postName.replace(/\s+/g, '_')}`}>
          <div className="w-12 h-12 rounded-full bg-amber-100 flex items-center justify-center mx-auto mb-3">
            <AlertTriangle className="w-6 h-6 text-amber-600" />
          </div>
          <h4 className="text-xs font-black uppercase text-amber-900 tracking-wider mb-2">
            Planification Non Saisie — {postName}
          </h4>
          <p className="text-[11px] text-amber-800 font-bold leading-relaxed">
            Aucune planification de forage ou de minage s'y rapportant n'a été enregistrée pour le <span className="underline">{postName}</span> à cette date.
            Veuillez d'abord saisir le chantier et l'équipe dans la <span className="underline">Planification</span> pour pouvoir ajouter le réalisé.
          </p>
        </div>
      );
    }

    return (
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
        <table className="w-full text-left border-collapse text-[11px]">
          <thead>
            <tr className="bg-slate-900 text-white select-none text-[9.5px] font-black tracking-wider uppercase sticky top-0 z-10">
              <th className="p-2 border-r border-slate-700/50 text-center w-8 sticky top-0 left-0 z-30 bg-slate-900">#</th>
              <th className="p-2 border-r border-slate-700/50 text-center w-10 sticky top-0 left-8 z-30 bg-slate-900">Act.</th>
              <th className="p-2 border-r border-[#ffd700]/30 min-w-[130px] bg-slate-800 text-sky-200 sticky top-0 left-[72px] z-30 shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">Chantier</th>
              <th className="p-2 border-r border-slate-700/50 w-14 text-center">Type</th>
              <th className="p-2 border-r border-slate-700/50 min-w-[155px] text-[#ffd700]">Mineur (nom / matricule)</th>
              <th className="p-2 border-r border-slate-700/50 min-w-[155px] text-sky-200">Aide-mineur</th>
              <th className="p-2 border-r border-slate-700/50 w-16 text-center text-rose-200">Section</th>
              <th className="p-2 border-r border-slate-700/50 w-16 text-center">Trous (u)</th>
              <th className="p-2 border-r border-slate-700/50 w-20 text-center text-[#ffd700]">Trous chargés</th>
              <th className="p-2 border-r border-slate-700/50 w-24 text-center">Trous vides</th>
              <th className="p-2 border-r border-slate-700/50 w-16 text-center">Volées (u)</th>
              <th className="p-2 border-r border-slate-700/50 w-20 text-center text-amber-200">Métrage (m)</th>
              <th className="p-2 border-r border-slate-700/50 w-16 text-center">ANFO (kg)</th>
              <th className="p-2 border-r border-slate-700/50 w-16 text-center">Tovex (kg)</th>
              <th className="p-2 w-16 text-center text-rose-200">Amorces</th>
            </tr>
          </thead>
          <tbody>
            {SECTORS.map(secName => {
              const rows = minageRows
                .map((row, idx) => ({ row, idx }))
                .filter(item => {
                  const rowSec = sectorOfRow(item.row).toLowerCase();
                  const targetSec = secName.trim().toLowerCase();
                  if (targetSec === 'autres / non classés') {
                    return !['imiter 2', 'imiter 1', 'imiter est'].includes(rowSec);
                  }
                  return rowSec === targetSec;
                });

              if (rows.length === 0) return null;

              // Color styles for beautiful sector group header
              let headerStyle = {
                bg: 'bg-neutral-100 border-l-4 border-neutral-400',
                text: 'text-neutral-900',
                bullet: 'bg-neutral-500'
              };
              if (secName.toLowerCase() === 'imiter 2') {
                headerStyle = {
                  bg: 'bg-red-50/70 border-l-4 border-[#8B0000]',
                  text: 'text-[#8B0000]',
                  bullet: 'bg-[#8B0000]'
                };
              } else if (secName.toLowerCase() === 'imiter 1') {
                headerStyle = {
                  bg: 'bg-sky-50/70 border-l-4 border-[#00BFFF]',
                  text: 'text-sky-950',
                  bullet: 'bg-[#00BFFF]'
                };
              } else if (secName.toLowerCase() === 'imiter est') {
                headerStyle = {
                  bg: 'bg-teal-50/70 border-l-4 border-teal-600',
                  text: 'text-teal-950',
                  bullet: 'bg-teal-600'
                };
              }

              return (
                <React.Fragment key={secName}>
                  {/* Sector Header Row spanning all 15 columns */}
                  <tr className="bg-slate-100/90 border-y border-slate-200 select-none font-bold">
                    <td colSpan={15} className="py-2.5 px-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <span className={`w-3 h-3 ${headerStyle.bullet} rounded-sm shrink-0`}></span>
                          <span className={`${headerStyle.text} text-xs font-black uppercase tracking-wider`}>
                            Secteur : <strong>{secName}</strong>
                          </span>
                          {structureEditMode && (
                            <button
                              type="button"
                              onClick={() => addMinageRowForSector(postName, secName === 'Autres / Non Classés' ? '' : secName)}
                              className="bg-slate-800 hover:bg-slate-900 text-white font-extrabold text-[9px] uppercase px-2.5 py-1.5 flex items-center gap-1 transition-all rounded shadow-sm cursor-pointer shrink-0"
                            >
                              <Plus className="w-3 h-3 text-[#00BFFF]" /> Ajouter une ligne
                            </button>
                          )}
                        </div>

                        {/* Supervisor / Assistant inputs inline */}
                        {secName !== 'Autres / Non Classés' && (
                          <div className="flex flex-wrap items-center gap-3 bg-white/95 p-1 rounded border border-slate-200">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] text-slate-800 font-extrabold uppercase shrink-0">{postName === 'Poste 1' ? 'Responsable de secteur' : 'Chef de poste'} :</span>
                              <div className="w-40 shrink-0">
                                <EmployeeCell
                                  disabled={isReadOnly}
                                  matricule={(sectorChefs || {})[secName]?.chiefMatricule || ''}
                                  name={(sectorChefs || {})[secName]?.chiefName || ''}
                                  onKeyDown={handleKeyDown}
                                  onChange={(mat, resName) => updateSectorChief(postName, secName, 'chief', mat, resName)}
                                  employees={employees}
                                  placeholder="Chef..."
                                  plannedMatricule={planEncadrementByPost[postName]?.sectorChiefs?.[secName] || ''}
                                />
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] text-amber-800 font-extrabold uppercase shrink-0">Boutefeu :</span>
                              <div className="w-40 shrink-0">
                                <EmployeeCell
                                  matricule={sectorBoutefeusByPost[postName]?.[secName]?.matricule || ''}
                                  name={sectorBoutefeusByPost[postName]?.[secName]?.name || ''}
                                  onKeyDown={handleKeyDown}
                                  onChange={(mat, resName) => setSectorBoutefeu(postName, secName, mat, resName)}
                                  employees={employees}
                                  placeholder="Boutefeu..."
                                  disabled={isReadOnly}
                                  plannedMatricule={planEncadrementByPost[postName]?.sectorBoutefeus?.[secName] || ''}
                                />
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] text-slate-500 font-bold uppercase shrink-0">Adjoint :</span>
                              <div className="w-40 shrink-0">
                                <EmployeeCell
                                  disabled={isReadOnly}
                                  matricule={(sectorChefs || {})[secName]?.secondChiefMatricule || ''}
                                  name={(sectorChefs || {})[secName]?.secondChiefName || ''}
                                  onKeyDown={handleKeyDown}
                                  onChange={(mat, resName) => updateSectorChief(postName, secName, 'second', mat, resName)}
                                  employees={employees}
                                  placeholder="Adjoint..."
                                />
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>

                  {/* Sector Rows */}
                  {rows.map(({ row: rowWrapper, idx }) => {
                    const row = rowWrapper.reel;
                    const plan = rowWrapper.plan || {} as ExcelMinage;


                    const realMeterageVal = (row.realMeterage === undefined || row.realMeterage === null) ? row.meterage : row.realMeterage;

                    const chantierObj = chantiers.find(c => c.id === row.chantierId);
                    const plannedTotalMeterage = Number(chantierObj?.plannedTotalMeterage) || 0;   // pas d'objectif inventé (avant : 100 m par défaut)
                    const currentMeterage = (chantierObj ? chantierRealMeterageMap[chantierObj.id] : 0) || 0;
                    const progressPct = plannedTotalMeterage > 0 ? Math.min(100, (currentMeterage / plannedTotalMeterage) * 100) : 0;

                    const isVoleeRatee = row.volee_ratee === true;

                    // Compute Performance Color based directly on the cell's real meterage
                    // rendement PAR VOLÉE (comme les explications de non-réalisation) : 2 volées de 1,2 m restent « faible »
                    const colorMeterage = (Number(realMeterageVal) || 0) / Math.max(1, Number(row.realRounds) || 1);

                    let valBg = "bg-teal-50/20";
                    let valText = "text-teal-950";
                    if (colorMeterage !== undefined && colorMeterage !== null && colorMeterage !== 0) {
                      const rowBar = parseBar(row.barType);
                      // Barre sans seuil (cheminée sans seuil réglé) ou inconnue : couleur neutre, jamais rouge
                      const yieldLevel = rowBar ? classifyYieldOrNull(colorMeterage, rowBar) : null;
                      if (yieldLevel === null) {
                        valBg = "bg-slate-50";
                        valText = "text-slate-800";
                      } else if (yieldLevel === 'performant') {
                        valBg = "bg-emerald-100/50";
                        valText = "text-emerald-900";
                      } else if (yieldLevel === 'acceptable') {
                        valBg = "bg-amber-100/50";
                        valText = "text-amber-900";
                      } else {
                        valBg = "bg-rose-100/50";
                        valText = "text-rose-900";
                      }
                    }

                    const dataFadeClass = isVoleeRatee ? 'opacity-40 transition-opacity duration-300 select-none pointer-events-none' : '';

                    return (
                      <React.Fragment key={rowWrapper.rowId || idx}>
                        {/* FIRST ROW: Plan Values + spanned columns */}
                        <tr className={`border-t border-slate-200 transition-colors duration-200 ${isVoleeRatee ? 'bg-rose-50 border-l-4 border-l-rose-500 font-bold' : 'bg-slate-50/55 text-slate-500 font-bold'}`}>
                          {/* # (Spanned over 2 rows: Plan + Real) */}
                          <td rowSpan={2} className={`p-1 border-r border-slate-200 text-center font-black uppercase select-none align-middle w-8 sticky left-0 z-20 ${isVoleeRatee ? 'bg-rose-50 text-rose-700' : 'bg-slate-50 text-slate-700'}`}>
                            #{idx + 1}
                          </td>

                          {/* Actions (Spanned over 2 rows: Plan + Real) */}
                          <td rowSpan={2} className={`p-1 border-r border-slate-200 text-center align-middle w-10 sticky left-8 z-20 ${isVoleeRatee ? 'bg-rose-50' : 'bg-slate-50'}`}>
                            <div className="flex flex-col gap-1 items-center justify-center">
                              {row.chantierId && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleVoleeRatee(postName, idx)}
                                  className={`min-w-[38px] h-8 px-1.5 text-[11px] font-black uppercase rounded-md flex items-center justify-center cursor-pointer transition-all shadow-xs select-none ${
                                    isVoleeRatee
                                      ? 'bg-rose-600 hover:bg-rose-700 text-white border border-rose-700 ring-2 ring-rose-300'
                                      : 'bg-white hover:bg-rose-50 text-rose-700 border-2 border-rose-300 hover:border-rose-500'
                                  }`}
                                  title={isVoleeRatee ? "Volée ratée : cliquer pour annuler (les valeurs saisies reviennent)" : "Déclarer une volée ratée (métrage, volées, trous et explosifs à 0)"}
                                  aria-label="Volée Ratée"
                                >
                                  V.R
                                </button>
                              )}
                              {structureEditMode && (
                                <button
                                  type="button"
                                  onClick={() => deleteMinageRow(postName, idx)}
                                  className="p-1 text-slate-400 hover:text-red-600 transition-colors cursor-pointer select-none"
                                  title="Supprimer ce chantier"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>

                          {/* Chantier (Spanned over 2 rows: Plan + Real) */}
                          <td rowSpan={2} className={`p-2 border-r border-slate-300 min-w-[130px] align-middle font-bold sticky left-[72px] z-20 shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none ${isVoleeRatee ? 'bg-rose-50' : 'bg-white'}`}>
                            <div className="space-y-1.5">
                              <select
                                value={row.chantierId}
                                disabled={isVoleeRatee}
                                onChange={e => updateMinageCell(postName, idx, 'chantierId', e.target.value)}
                                className="w-full text-xs font-black uppercase text-slate-800 border border-slate-200 rounded p-1 bg-transparent cursor-pointer focus:border-[#8B0000] focus:ring-0 outline-none disabled:cursor-not-allowed"
                              >
                                <option value="">(Choisir le chantier)</option>
                                {(() => {
                                  const rowSec = (row.sector || 'Imiter 1').trim().toLowerCase();
                                  const filteredChan = chantiers.filter(c => {
                                    const cSec = (c.sector || '').trim().toLowerCase();
                                    return cSec === rowSec || cSec.includes(rowSec) || rowSec.includes(cSec);
                                  });
                                  const displayedList = filteredChan.length > 0 ? filteredChan : chantiers;
                                  const missing = row.chantierId && !displayedList.some(c => c.id === row.chantierId)
                                    ? chantiers.find(c => c.id === row.chantierId) : null;
                                  return (<>
                                    {displayedList.map(c => (
                                      <option key={c.id} value={c.id}>{c.name || c.id}</option>
                                    ))}
                                    {/* chantier enregistré mais hors liste (autre secteur / archivé) : on le montre au lieu de « Choisir » */}
                                    {row.chantierId && !displayedList.some(c => c.id === row.chantierId) && (
                                      <option value={row.chantierId}>{missing?.name || row.chantierId}</option>
                                    )}
                                  </>);
                                })()}
                              </select>
                              
                              {/* Inline mini progress bar */}
                              {row.chantierId && (
                                <div className="space-y-0.5 select-none">
                                  <div className="flex justify-between text-[7px] font-black uppercase text-slate-500">
                                    <span>Progression</span>
                                    <span className="font-mono">{plannedTotalMeterage > 0 ? `${toFixedFr(currentMeterage, 1)}/${toFixedFr(plannedTotalMeterage, 1)}m` : `${toFixedFr(currentMeterage, 1)} m`}</span>
                                  </div>
                                  <div className="w-full bg-slate-100 h-1 rounded-full overflow-hidden">
                                    <div className="bg-[#00BFFF] h-full transition-all duration-300" style={{ width: `${progressPct}%` }}></div>
                                  </div>
                                </div>
                              )}

                              {isVoleeRatee && (
                                <div className="mt-1 flex items-center gap-1.5 px-2 py-0.5 bg-rose-100 border border-rose-300 rounded text-rose-800 select-none">
                                  <span className="w-2 h-2 rounded-full bg-rose-600 shrink-0" />
                                  <span className="text-[10px] font-black">Volée ratée</span>
                                </div>
                              )}
                            </div>
                          </td>

                          {/* Type (Plan) */}
                          <td className={`p-1 px-1.5 border-r border-slate-200 text-[8px] font-black uppercase text-center bg-slate-100 select-none border-b border-slate-100 ${dataFadeClass}`}>
                            <div className="flex items-center justify-center min-h-[28px]">
                              <Lock className="w-2.5 h-2.5 text-slate-400" /> Plan
                            </div>
                          </td>

                          {/* Plan Mineur */}
                          <td className={`p-1 px-2 border-r border-slate-200 font-mono text-[9.5px] text-slate-500 italic ${dataFadeClass}`}>
                            {plan.minerMatricule ? `${plan.minerName || nameOfMatricule(plan.minerMatricule) || '—'} (${plan.minerMatricule})` : '(Aucun)'}
                          </td>

                          {/* Plan Assistant */}
                          <td className={`p-1 px-2 border-r border-slate-200 font-mono text-[9.5px] text-slate-500 italic ${dataFadeClass}`}>
                            {plan.assistantMatricule ? `${plan.assistantName || nameOfMatricule(plan.assistantMatricule) || '—'} (${plan.assistantMatricule})` : '(Aucun)'}
                          </td>

                          {/* Plan : type d'avancement, section, barre */}
                          <td className={`p-1 text-center border-r border-slate-200 font-mono text-slate-500 select-none ${dataFadeClass}`}>
                            <div className="text-[8.5px] font-sans font-black leading-tight">{plan.advanceType || '—'}</div>
                            <div>{parseSection(plan.gallerySize) ? `${parseSection(plan.gallerySize)} m²` : '—'}</div>
                            <div className="text-[9px]">{parseBar(plan.barType) ? barLabelOf(parseBar(plan.barType)!) : '—'}</div>
                          </td>

                          {/* Plan Trous */}
                          <td className={`p-1 text-center border-r border-slate-200 font-mono text-slate-500 select-none ${dataFadeClass}`}>
                            {plan.plannedHoles || '—'}
                          </td>

                          {/* Plan Trous chargés */}
                          <td className={`p-1 text-center border-r border-slate-200 font-mono text-slate-400 select-none bg-slate-100/30 ${dataFadeClass}`}>
                            -
                          </td>

                          {/* Plan Trous vides */}
                          <td className={`p-1 text-center border-r border-slate-200 font-mono text-slate-400 select-none bg-slate-100/30 ${dataFadeClass}`}>
                            -
                          </td>

                          {/* Plan Volées */}
                          <td className={`p-1 text-center border-r border-slate-200 font-mono text-slate-500 select-none ${dataFadeClass}`}>
                            {plan.plannedRounds || 1}
                          </td>

                          {/* Plan Métrage */}
                          <td className={`p-1 text-center border-r border-slate-200 font-mono text-slate-500 font-bold select-none text-[10px] ${dataFadeClass}`}>
                            {toFixedFr(plan.meterage, 1)} m
                          </td>

                          {/* Plan ANFO */}
                          <td className={`p-1 text-center border-r border-slate-200 font-mono text-slate-400 select-none bg-slate-50/30 ${dataFadeClass}`}>
                            {plan.anfo || 0}
                          </td>

                          {/* Plan Tovex */}
                          <td className={`p-1 text-center border-r border-slate-200 font-mono text-slate-400 select-none bg-slate-50/30 ${dataFadeClass}`}>
                            {plan.tovex || 0}
                          </td>

                          {/* Plan Amorces */}
                          <td className={`p-1 text-center border-r border-slate-300 font-mono text-slate-400 select-none bg-slate-50/30 ${dataFadeClass}`}>
                            {plan.amorces || 0}
                          </td>

                                                  </tr>

                        {/* SECOND ROW: Editable Real Values */}
                        <tr className={`border-b border-slate-200 transition-colors duration-200 ${isVoleeRatee ? 'bg-rose-50 border-l-4 border-l-rose-500 font-bold' : 'bg-white'}`}>
                          {/* Type (Réel) */}
                          <td className={`p-1 px-1.5 border-r border-slate-200 text-[8px] font-black uppercase text-center bg-slate-50 select-none ${dataFadeClass}`}>
                            <div className="flex items-center justify-center min-h-[28px]">
                              <Pencil className="w-2.5 h-2.5 text-red-700" /> Réel
                            </div>
                          </td>

                          {/* Real Mineur EmployeeCell */}
                          <td className={`p-1 border-r border-slate-200 ${dataFadeClass}`}>
                            <EmployeeCell disabled={isVoleeRatee}
                              matricule={row.minerMatricule}
                              name={row.minerName}
                              onChange={(mat) => updateMinageCell(postName, idx, 'minerMatricule', mat)}
                              employees={employees}
                              placeholder="Mineur..."
                              plannedMatricule={plan.minerMatricule}
                              onKeyDown={handleKeyDown}
                            />
                          </td>

                          {/* Real Assistant EmployeeCell */}
                          <td className={`p-1 border-r border-slate-200 ${dataFadeClass}`}>
                            <EmployeeCell disabled={isVoleeRatee}
                              matricule={row.assistantMatricule}
                              name={row.assistantName}
                              onChange={(mat) => updateMinageCell(postName, idx, 'assistantMatricule', mat)}
                              employees={employees}
                              placeholder="Aide-mineur..."
                              plannedMatricule={plan.assistantMatricule}
                              onKeyDown={handleKeyDown}
                            />
                          </td>

                          {/* Réel : type d'avancement, section, barre réellement utilisés */}
                          <td className={`p-1 border-r border-slate-200 text-center ${dataFadeClass}`}>
                            {(() => {
                              const ch = chantiers.find(c => c.id === row.chantierId);
                              const types = ch ? chantierAdvanceTypes(ch) : [];
                              const typeList = row.advanceType && !types.includes(row.advanceType as AdvanceType) ? [row.advanceType as AdvanceType, ...types] : types;
                              const cur = parseBar(row.barType);
                              const bars: BarType[] = row.advanceType ? [...allowedBars(row.advanceType as AdvanceType)] : [...ALL_BARS];
                              if (cur && !bars.includes(cur)) bars.push(cur);
                              const sec = parseSection(row.gallerySize);
                              return (<>
                                <select disabled={isVoleeRatee}
                                  value={row.advanceType || ''}
                                  onChange={e => updateMinageCell(postName, idx, 'advanceType', e.target.value)}
                                  onKeyDown={handleKeyDown}
                                  title="Type d'avancement"
                                  className={`block mx-auto max-w-[92px] border p-0.5 text-center font-black bg-transparent rounded focus:ring-1 focus:ring-[#8B0000] text-[8.5px] ${row.chantierId && !row.advanceType ? 'border-red-400 text-red-700 bg-red-50' : 'border-slate-200'}`}
                                >
                                  <option value="">{row.chantierId ? 'Type ?' : '—'}</option>
                                  {typeList.map(t => <option key={t} value={t}>{t}</option>)}
                                </select>
                                <select disabled={isVoleeRatee}
                                  value={sec === null ? '' : String(sec)}
                                  onChange={e => updateMinageCell(postName, idx, 'gallerySize', e.target.value === '' ? null : Number(e.target.value))}
                                  onKeyDown={handleKeyDown}
                                  title="Section (m²)"
                                  className="mt-0.5 border border-slate-200 p-1 text-center font-bold font-mono bg-transparent rounded focus:ring-1 focus:ring-[#8B0000] focus:border-[#8B0000] text-[10px]"
                                >
                                  <option value="">—</option>
                                  <option value="4">4</option>
                                  <option value="9">9</option>
                                  <option value="12">12</option>
                                </select>
                                {/* barre réellement utilisée (le planning peut dire 1,8 m et le poste forer en 2,4 m) */}
                                <select disabled={isVoleeRatee}
                                  value={cur || ''}
                                  onChange={e => updateMinageCell(postName, idx, 'barType', e.target.value)}
                                  onKeyDown={handleKeyDown}
                                  title="Barre utilisée"
                                  className="mt-0.5 block mx-auto border border-slate-200 p-0.5 text-center font-bold font-mono bg-transparent rounded focus:ring-1 focus:ring-[#8B0000] focus:border-[#8B0000] text-[9px]"
                                >
                                  {!cur && <option value="">—</option>}
                                  {bars.map(b => <option key={b} value={b}>{barLabelOf(b)}</option>)}
                                </select>
                              </>);
                            })()}
                          </td>

                          {/* Real Trous input */}
                          <td className={`p-1 border-r border-slate-200 text-center w-14 ${dataFadeClass}`}>
                            <input disabled={isVoleeRatee}
                              type="number"
                              min={0}
                              value={row.realHoles}
                              onChange={e => updateMinageCell(postName, idx, 'realHoles', Number(e.target.value))}
                              onKeyDown={handleKeyDown}
                              className="w-full font-mono text-center border border-slate-200 p-1 text-[10px] rounded focus:ring-1 focus:ring-[#8B0000] focus:border-[#8B0000]"
                            />
                          </td>

                          {/* Real Trous chargés input */}
                          <td className={`p-1 border-r border-slate-200 text-center w-20 ${dataFadeClass}`}>
                            <input disabled={isVoleeRatee}
                              type="number"
                              min={0}
                              value={row.chargedHoles === undefined ? '' : row.chargedHoles}
                              onChange={e => updateMinageCell(postName, idx, 'chargedHoles', Number(e.target.value))}
                              onKeyDown={handleKeyDown}
                              placeholder="0"
                              className="w-full font-mono text-center border border-slate-200 p-1 text-[10px] rounded focus:ring-1 focus:ring-[#8B0000] focus:border-[#8B0000] font-bold"
                            />
                          </td>

                          {/* Real Trous vides display */}
                          <td className={`p-1 border-r border-slate-200 text-center w-24 bg-slate-50/10 text-[10px] font-bold ${dataFadeClass}`}>
                            {(() => {
                              const realH = Number(row.realHoles) || 0;
                              const chargedH = Number(row.chargedHoles) || 0;
                              const emptyH = Math.max(0, realH - chargedH);
                              if (realH === 0) {
                                return <span className="text-slate-400 font-medium">-</span>;
                              }
                              if (emptyH > 0) {
                                return (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase bg-amber-50 text-amber-800 border border-amber-200">
                                    <AlertTriangle className="w-3 h-3 inline-block mr-0.5 align-[-2px]" /> {emptyH} vides
                                  </span>
                                );
                              }
                              return (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase bg-emerald-50 text-emerald-800 border border-emerald-200">
                                  Tous chargés
                                </span>
                              );
                            })()}
                          </td>

                          {/* Real Volées input */}
                          <td className={`p-1 border-r border-slate-200 text-center w-14 ${dataFadeClass}`}>
                            <input disabled={isVoleeRatee}
                              type="number"
                              min={0}
                              value={row.realRounds}
                              onChange={e => updateMinageCell(postName, idx, 'realRounds', Number(e.target.value))}
                              onKeyDown={handleKeyDown}
                              className="w-full font-mono text-center border border-slate-200 p-1 font-bold text-[10px] rounded focus:ring-1 focus:ring-[#8B0000] focus:border-[#8B0000]"
                            />
                          </td>

                          {/* Real Meterage input with color based on performance */}
                          <td className={`p-1 border-r border-slate-200 text-center w-18 transition-colors duration-200 ${valBg} ${dataFadeClass}`}>
                            <input disabled={isVoleeRatee}
                              type="number"
                              min={0}
                              step="0.1"
                              value={row.realMeterage == null ? row.meterage : row.realMeterage}
                              onChange={e => updateMinageCell(postName, idx, 'realMeterage', Number(e.target.value))}
                              onKeyDown={handleKeyDown}
                              className={`w-full font-mono text-center font-black select-all bg-transparent focus:outline-none focus:ring-0 ${valText} text-[10px]`}
                            />
                          </td>

                          {/* Real ANFO input */}
                          <td className={`p-1 border-r border-slate-200 text-center w-14 bg-slate-50/10 ${dataFadeClass}`}>
                            <input disabled={isVoleeRatee}
                              type="number"
                              min={0}
                              value={row.anfo === 0 || row.anfo === undefined ? '' : row.anfo}
                              placeholder="AN"
                              onChange={e => updateMinageCell(postName, idx, 'anfo', Number(e.target.value))}
                              onKeyDown={handleKeyDown}
                              className="w-full text-center font-mono border border-slate-200 p-1 text-[10px] rounded select-all font-bold focus:ring-1 focus:ring-[#8B0000]"
                              title="ANFO (kg)"
                            />
                          </td>

                          {/* Real TOVEX input */}
                          <td className={`p-1 border-r border-slate-200 text-center w-14 bg-slate-50/10 ${dataFadeClass}`}>
                            <input disabled={isVoleeRatee}
                              type="number"
                              min={0}
                              value={row.tovex === 0 || row.tovex === undefined ? '' : row.tovex}
                              placeholder="TV"
                              onChange={e => updateMinageCell(postName, idx, 'tovex', Number(e.target.value))}
                              onKeyDown={handleKeyDown}
                              className="w-full text-center font-mono border border-slate-200 p-1 text-[10px] rounded select-all font-bold focus:ring-1 focus:ring-[#8B0000]"
                              title="Tovex (kg)"
                            />
                          </td>

                          {/* Real AMORCES input */}
                          <td className={`p-1 border-r border-slate-300 text-center w-14 bg-slate-50/10 ${dataFadeClass}`}>
                            <input disabled={isVoleeRatee}
                              type="number"
                              min={0}
                              value={row.amorces === 0 || row.amorces === undefined ? '' : row.amorces}
                              placeholder="AM"
                              onChange={e => updateMinageCell(postName, idx, 'amorces', Number(e.target.value))}
                              onKeyDown={handleKeyDown}
                              className="w-full text-center font-mono border border-slate-200 p-1 text-[10px] rounded select-all font-bold focus:ring-1 focus:ring-[#8B0000]"
                              title="Amorces"
                            />
                          </td>
                        </tr>
                      </React.Fragment>
                    );
                  })}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  /**
   * Secteur d'une ligne (minage, déblayage…) : celui enregistré, sinon celui de la planification (sectorGroup),
   * sinon celui du chantier. Calculé à l'affichage, donc juste même si les chantiers arrivent après le registre.
   */
  const sectorOfRow = (rw: any): string => {
    const known = ['Imiter 2', 'Imiter 1', 'Imiter Est'];
    const m = (v: unknown) => { const t = typeof v === 'string' ? v.trim().toLowerCase() : ''; return known.find(k => k.toLowerCase() === t) || ''; };
    const chId = rw?.plan?.chantierId || rw?.reel?.chantierId;
    return m(rw?.reel?.sector) || m(rw?.plan?.sector) || m(rw?.plan?.sectorGroup) || m(rw?.reel?.sectorGroup)
      || m(chantiers.find((c: any) => c.id === chId)?.sector) || m(rw?.plan?.chantierId) || m(rw?.reel?.chantierId) || '';
  };

  /**
   * Volume PLANIFIÉ d'une ligne de déblayage : celui de la fiche ; à défaut, godets planifiés × capacité du godet de
   * l'engin planifié. `null` quand on ne peut pas le calculer (pas d'engin planifié) : jamais de valeur inventée.
   */
  const plannedDeblayageVolume = (plan: any): number | null => {
    const v = Number(plan?.volumeEstimated);
    if (v > 0) return v;
    const g = Number(plan?.godets) || 0;
    if (g <= 0) return 0;
    const eng = String(plan?.engineId || plan?.engineCode || '').trim();
    if (!eng) return null;
    return g * getBucketCapacity(eng, platformSettings?.lhdBucketCapacities);
  };

  const addDeblayageRowForSector = (postName: string, sector: string) => {
    const { setDeblayageRows, deblayageRows } = getPostState(postName);
    let start = '07:00';
    let end = '14:00';
    if (postName === 'Poste 1') { start = '07:00'; end = '14:00'; }
    else if (postName === 'Poste 2') { start = '15:00'; end = '22:00'; }
    else if (postName === 'Poste 3') { start = '23:00'; end = '06:00'; }

    setDeblayageRows([
      ...deblayageRows,
      {
        rowId: `deblayage_add_${Math.random().toString(36).substr(2, 9)}`,
        plan: createEmptyDeblayage(sector, start, end),
        reel: createEmptyDeblayage(sector, start, end)
      }
    ]);
  };

  const renderDeblayageSectorCards = (postName: string, sectorName: string, borderColorAccent: string, textColorAccent: string, stripBgAccent: string) => {
    const { deblayageRows } = getPostState(postName);
    
    // Filter rows belonging to the sectorName
    const rows = deblayageRows
      .map((row, idx) => ({ row, idx }))
      .filter(item => {
        const rowSec = sectorOfRow(item.row).toLowerCase();
        const targetSec = sectorName.trim().toLowerCase();
        // « Autres / Non classés » = toute ligne sans secteur reconnu : elle ne doit jamais disparaître de l'écran.
        if (targetSec === 'autres / non classés') return !['imiter 2', 'imiter 1', 'imiter est'].includes(rowSec);
        return rowSec === targetSec;
      });

    return (
      <div className="space-y-3">
        {/* Sector Control Band */}
        <div className={`p-3 bg-slate-100 rounded-lg border-l-4 ${borderColorAccent} flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs`}>
          <div className="flex items-center gap-3">
            <span className={`w-3 h-3 ${stripBgAccent} rounded-sm shrink-0`}></span>
            <span className={`${textColorAccent} text-sm font-black uppercase tracking-wider`}>
              Secteur : <strong>{sectorName}</strong>
            </span>
            {structureEditMode && (
              <button
                type="button"
                onClick={() => addDeblayageRowForSector(postName, sectorName)}
                className="bg-slate-800 hover:bg-slate-900 text-white font-extrabold text-[9px] uppercase px-3 py-1 flex items-center gap-1 transition-all rounded shadow-sm cursor-pointer shrink-0"
              >
                <Plus className="w-3 h-3 text-[#00BFFF]" /> Ajouter une ligne
              </button>
            )}
          </div>
        </div>

        {/* Card Grid */}
        {rows.length > 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {rows.map(({ row: rowWrapper, idx }) => {
              const row = rowWrapper.reel;
              const plan = rowWrapper.plan || {} as ExcelDeblayage;

              const driverMismatch = !!(row.driverMatricule && plan.driverMatricule && row.driverMatricule.trim().toUpperCase() !== plan.driverMatricule.trim().toUpperCase());
              const realEngine = (row.engineId || row.engineCode || '').trim().toUpperCase();
              const planEngine = (plan.engineId || plan.engineCode || '').trim().toUpperCase();
              const engineMismatch = !!(realEngine && planEngine && realEngine !== planEngine);
              const hasMismatch = driverMismatch || engineMismatch;

              const targetVolOrNull = plannedDeblayageVolume(plan);
              const targetVol = targetVolOrNull ?? 0;
              const realVol = row.volumeEstimated || 0;
              const diffVolAbs = realVol - targetVol;
              const diffVolPct = targetVol > 0 ? (diffVolAbs / targetVol) * 100 : 0;

              const chantierObj = chantiers.find(c => c.id === row.chantierId);
              const plannedTotalMeterage = Number(chantierObj?.plannedTotalMeterage) || 0;   // pas d'objectif inventé (avant : 100 m par défaut)
              const currentMeterage = (chantierObj ? chantierRealMeterageMap[chantierObj.id] : 0) || 0;
              const progressPct = plannedTotalMeterage > 0 ? Math.min(100, (currentMeterage / plannedTotalMeterage) * 100) : 0;

              return (
                <div 
                  key={rowWrapper.rowId || idx} 
                  data-card-container="true"
                  className="bg-white border border-slate-300 rounded-lg p-4 shadow-sm hover:shadow-md transition-shadow relative space-y-3 flex flex-col justify-between"
                >
                  <div>
                    {/* Header: Nom Chantier, Badge Secteur, Gallery size badge, Progress Bar */}
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 border-b border-slate-100 pb-2">
                      <div className="space-y-1 select-none">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] uppercase font-black px-1.5 py-0.5 bg-slate-100 text-slate-700 border border-slate-200 rounded">
                            #{idx + 1}
                          </span>
                          {row.chantierId === 'goulotte_BURE' ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => updateDeblayageCell(postName, idx, 'chantierId', '')}
                                className="text-[8.5px] bg-sky-100 hover:bg-sky-200 border border-sky-300 text-sky-900 font-extrabold px-1.5 py-0.5 rounded uppercase shrink-0 transition-all cursor-pointer select-none"
                                title="Revenir à un chantier standard"
                              >
                                Retirer goulotte
                              </button>
                              <span className="text-xs font-black uppercase text-sky-900">Remplissage de la goulotte</span>
                            </div>
                          ) : row.chantierId === 'fosse_BURE' ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => updateDeblayageCell(postName, idx, 'chantierId', '')}
                                className="text-[8.5px] bg-purple-100 hover:bg-purple-200 border border-purple-300 text-purple-900 font-extrabold px-1.5 py-0.5 rounded uppercase shrink-0 transition-all cursor-pointer select-none"
                                title="Revenir à un chantier standard"
                              >
                                Retirer fosse
                              </button>
                              <span className="text-xs font-black uppercase text-purple-900">Déblayage de la fosse</span>
                            </div>
                          ) : (row.chantierId || '').startsWith('stock_') ? (
                            // Déblayage de STOCK planifié : on reprend le nom du stock saisi au planning
                            // (ce n'est pas un chantier de la liste, donc le select ne pouvait pas l'afficher).
                            <div className="flex items-center gap-1.5">
                              <span className="text-[8.5px] bg-amber-100 border border-amber-300 text-amber-900 font-extrabold px-1.5 py-0.5 rounded uppercase shrink-0 select-none">
                                <Package className="w-3 h-3 inline-block mr-1 align-[-2px]" />STOCK
                              </span>
                              <span className="text-xs font-black uppercase text-amber-900">
                                {row.chantierId.replace('stock_', '') || 'Stock'}
                              </span>
                            </div>
                          ) : (
                          <select
                            value={row.chantierId}
                            onChange={e => updateDeblayageCell(postName, idx, 'chantierId', e.target.value)}
                            className="text-xs font-black uppercase text-slate-800 border-b border-dashed border-slate-300 focus:border-[#8B0000] focus:ring-0 outline-none pr-6 bg-transparent cursor-pointer"
                          >
                            <option value="">(Choisir le chantier)</option>
                            {(() => {
                              const rowSec = (row.sector || 'Imiter 1').trim().toLowerCase();
                              const filteredChan = chantiers.filter(c => {
                                const cSec = (c.sector || '').trim().toLowerCase();
                                return cSec === rowSec || cSec.includes(rowSec) || rowSec.includes(cSec);
                              });
                              const displayedList = filteredChan.length > 0 ? filteredChan : chantiers;
                              const missing = row.chantierId && !displayedList.some(c => c.id === row.chantierId)
                                ? chantiers.find(c => c.id === row.chantierId) : null;
                              return (<>
                                {displayedList.map(c => (
                                  <option key={c.id} value={c.id}>{c.name || c.id}</option>
                                ))}
                                {row.chantierId && !displayedList.some(c => c.id === row.chantierId) && (
                                  <option value={row.chantierId}>{missing?.name || row.chantierId}</option>
                                )}
                              </>);
                            })()}
                          </select>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          <span className="inline-block text-[8px] font-black uppercase tracking-wider text-[#00BFFF] bg-sky-50 border border-sky-200 px-1.5 py-0.5 rounded">
                            {sectorName}
                          </span>
                          {chantierSection(chantierObj) && (
                            <span className="inline-block text-[8px] font-black uppercase tracking-wider text-teal-800 bg-teal-50 border border-teal-200/50 px-1.5 py-0.5 rounded">
                              Section : {chantierSection(chantierObj)} m²
                            </span>
                          )}
                          {hasMismatch && (
                            <span className="inline-block text-[8px] font-black uppercase tracking-wider text-amber-900 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded animate-pulse" title="Conducteur ou engin différent du plan">
                              <AlertTriangle className="w-3 h-3 inline-block mr-0.5 align-[-2px]" /> Équipe/Engin ≠ Plan
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Header Actions */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        {structureEditMode && (
                          <button
                            type="button"
                            onClick={() => deleteDeblayageRow(postName, idx)}
                            className="p-1 text-slate-400 hover:text-red-600 transition-colors cursor-pointer select-none"
                            title="Supprimer ce chantier"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Progress gauge */}
                    <div className="w-full space-y-1 py-1 border-b border-slate-100">
                      <div className="flex justify-between items-center text-[9px] font-black uppercase text-slate-500">
                        <span>Progression du chantier</span>
                        <span className="font-mono">{plannedTotalMeterage > 0 ? <>{toFixedFr(currentMeterage, 1)} / {toFixedFr(plannedTotalMeterage, 1)} m ({toFixedFr(progressPct, 0)}%)</> : <>{toFixedFr(currentMeterage, 1)} m (objectif du chantier non défini)</>}</span>
                      </div>
                      <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                        <div className="bg-[#00BFFF] h-full transition-all duration-300" style={{ width: `${progressPct}%` }}></div>
                      </div>
                    </div>

                    {/* Mini-table content wrapper */}
                    <div className="overflow-x-auto mt-2">
                      <table className="w-full text-left border-collapse border border-slate-200 text-[10px]">
                        <thead>
                          <tr className="bg-slate-50 text-[8px] font-black uppercase tracking-wider text-slate-500 border-b border-slate-200">
                            <th className="p-1 px-1.5 border-r border-slate-200 w-14 text-center">Type</th>
                            <th className="p-1 px-1.5 border-r border-slate-200">Conducteur</th>
                            <th className="p-1 px-1.5 border-r border-slate-200">Engin affecté</th>
                            <th className="p-1 px-1.5 border-r border-slate-200 text-center w-12 font-black">Godets</th>
                            <th className="p-1 px-1.5 border-r border-slate-200 text-center w-14">Volume (m³)</th>
                            <th className="p-1 px-1.5 border-r border-slate-200 text-center w-24">Heures / Horaires</th>
                            <th className="p-1 px-1.5 border-r border-slate-200 text-center w-14">Durée</th>
                            <th className="p-1 px-1.5 border-r border-slate-200 text-center w-12">Norme</th>
                            <th className="p-1 px-1.5 border-r border-slate-200 text-center w-24">Écart</th>
                          </tr>
                        </thead>
                        <tbody>
                          {/* Plan Row */}
                          <tr className="bg-slate-100 text-slate-500 font-bold border-b border-slate-200">
                            <td className="p-1.5 border-r border-slate-200 text-[8px] font-black uppercase text-center bg-slate-100 select-none">
                              <div className="flex items-center justify-center gap-1">
                                <Lock className="w-2.5 h-2.5 text-slate-400" /> Plan
                              </div>
                            </td>
                            <td className="p-1 px-1.5 border-r border-slate-200 font-mono text-[9px]" colSpan={2}>
                              {plan.driverMatricule ? `${plan.driverName || nameOfMatricule(plan.driverMatricule) || '—'} (${plan.driverMatricule})` : '(Aucun)'} 
                              {plan.engineId || plan.engineCode ? ` [${plan.engineId || plan.engineCode}]` : ''}
                            </td>
                            <td className="p-1 border-r border-slate-200 text-center font-mono">{plan.godets || 0}</td>
                            <td className="p-1 border-r border-slate-200 text-center font-mono font-bold">{targetVolOrNull === null ? '—' : `${toFixedFr(targetVolOrNull, 1)} m³`}</td>
                            <td className="p-1 border-r border-slate-200 text-center font-mono">{Number(plan.hoursWorked) > 0 ? `${toFixedFr(Number(plan.hoursWorked), 1)} h prévues` : '—'}</td>
                            <td className="p-1 border-r border-slate-200 text-center font-mono text-slate-400 select-none bg-slate-100/30">-</td>
                            <td className="p-1 border-r border-slate-200 text-center font-mono text-slate-400 select-none bg-slate-100/30">-</td>
                            <td className="p-1 border-r border-slate-200 text-center font-mono text-slate-400 select-none bg-slate-100/30">-</td>
                          </tr>
                          {/* Real Row */}
                          <tr className="bg-white text-slate-900 font-bold">
                            <td className="p-1 border-r border-slate-200 text-[8px] font-black uppercase text-center bg-slate-50/50 select-none">
                              <div className="flex items-center justify-center gap-1">
                                <Pencil className="w-2.5 h-2.5 text-red-700" /> Réel
                              </div>
                            </td>
                            <td className="p-1 border-r border-slate-200">
                              <EmployeeCell
                                matricule={row.driverMatricule}
                                name={row.driverName}
                                onChange={(mat) => updateDeblayageCell(postName, idx, 'driverMatricule', mat)}
                                employees={employees}
                                placeholder="Conducteur..."
                                plannedMatricule={plan.driverMatricule}
                                onKeyDown={handleKeyDown}
                              />
                            </td>
                            <td className="p-1 border-r border-slate-200">
                              <select
                                value={row.engineId || row.engineCode || ''}
                                onChange={e => updateDeblayageCell(postName, idx, 'engineId', e.target.value)}
                                onKeyDown={handleKeyDown}
                                className="w-full border border-slate-200 p-0.5 font-mono text-[10px] font-bold"
                              >
                                <option value="">-- LHD --</option>
                                {platformSettings.engines.map(eng => <option key={eng} value={eng}>{eng}</option>)}
                              </select>
                              {engineMismatch && (
                                <div className="text-[7.5px] font-black uppercase text-amber-700 leading-none mt-0.5 select-none">
                                  <AlertTriangle className="w-3 h-3 inline-block mr-0.5 align-[-2px]" /> ≠ Plan ({plan.engineId || plan.engineCode || ''})
                                </div>
                              )}
                            </td>
                            <td className="p-1 border-r border-slate-200 text-center">
                              <input
                                type="number"
                                min={0}
                                value={row.godets === 0 || row.godets === undefined ? '' : row.godets}
                                placeholder="0"
                                onChange={e => updateDeblayageCell(postName, idx, 'godets', Number(e.target.value))}
                                onKeyDown={handleKeyDown}
                                className="w-full text-center bg-transparent border border-dashed border-slate-300 outline-none select-all font-black text-[11px]"
                              />
                            </td>
                            <td className="p-1 border-r border-slate-200 text-center font-bold font-mono text-emerald-800 bg-slate-50/10">
                              {toFixedFr((row.volumeEstimated ?? 0), 1)}
                            </td>
                            <td className="p-1 border-r border-slate-200 text-center">
                              <div className="flex items-center gap-0.5 justify-center">
                                {renderTimeSelect(row.startTime || '', (val) => updateDeblayageCell(postName, idx, 'startTime', val), handleKeyDown)}
                                <span className="text-[9px] text-slate-400 font-bold select-none">→</span>
                                {renderTimeSelect(row.endTime || '', (val) => updateDeblayageCell(postName, idx, 'endTime', val), handleKeyDown)}
                              </div>
                            </td>
                            {/* Real Durée display (non-editable, calculated) */}
                            <td className="p-1 border-r border-slate-200 text-center font-mono text-[10px] bg-slate-50/50">
                              {(() => {
                                const dur = calculateDuration(row.startTime || '', row.endTime || '');
                                return dur > 0 ? `${toFixedFr(dur, 1)}h` : '-';
                              })()}
                            </td>

                            {/* Real Norme display (non-editable, fixed) */}
                            <td className="p-1 border-r border-slate-200 text-center font-mono text-[10px] text-slate-400 bg-slate-50/50">
                              6,0 h
                            </td>

                            {/* Real Écart display (non-editable, calculated badge) */}
                            <td className="p-1 border-r border-slate-200 text-center font-mono text-[10px] bg-slate-50/50 min-w-[120px]">
                              {(() => {
                                const dur = calculateDuration(row.startTime || '', row.endTime || '');
                                if (dur <= 0) return <span className="text-slate-400 font-medium">-</span>;
                                const gap = dur - 6.0;
                                
                                if (gap > 0) {
                                  return (
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase bg-rose-50 text-rose-800 border border-rose-200">
                                      <AlertTriangle className="w-3 h-3 inline-block mr-0.5 align-[-2px]" /> +{toFixedFr(gap, 1)}h dépassement
                                    </span>
                                  );
                                } else if (gap === 0) {
                                  return (
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase bg-emerald-50 text-emerald-800 border border-emerald-200">
                                      Conforme
                                    </span>
                                  );
                                } else {
                                  return (
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase bg-sky-50 text-sky-800 border border-sky-200">
                                      {toFixedFr(gap, 1)} h
                                    </span>
                                  );
                                }
                              })()}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>


                  </div>

                  {/* Calculations and Deviations */}
                  <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-[10px] text-slate-600">
                    <div className="flex items-center gap-1.5">
                      <TrendingUp className="w-3.5 h-3.5 text-blue-500" />
                      {targetVolOrNull === null ? (
                        <span>Écart de volume / objectif : <strong className="text-slate-500">— (aucun engin planifié)</strong></span>
                      ) : (
                      <span>Écart de volume / objectif : <strong className={diffVolAbs === 0 ? "text-slate-600" : diffVolAbs > 0 ? "text-emerald-700 bg-emerald-50 px-1 rounded font-bold" : "text-rose-700 bg-rose-50 px-1 rounded font-bold"}>
                        {diffVolAbs > 0 ? '+' : ''}{toFixedFr(diffVolAbs, 1)} m³ ({diffVolPct > 0 ? '+' : ''}{toFixedFr(diffVolPct, 1)} %)
                      </strong></span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-[10px] text-slate-400 font-bold italic p-3 bg-slate-50 rounded border border-dashed border-slate-200/60 font-black uppercase tracking-wider text-center">
            Aucun engin de déblayage pour ce secteur.
          </div>
        )}
      </div>
    );
  };

  const unfilledPlannings = allPlanningSheets
    .map(plan => {
      const rawId = plan.id;
      const underscoreIdx = rawId.lastIndexOf('_');
      const planDate = underscoreIdx !== -1 ? rawId.slice(underscoreIdx + 1) : rawId;
      const parts = planDate.split('-');
      if (parts.length !== 3) return null;
      const pDateObj = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0);
      const expectedProdDateObj = new Date(pDateObj);
      expectedProdDateObj.setDate(pDateObj.getDate() + 1);
      const expectedProdDate = format(expectedProdDateObj, 'yyyy-MM-dd');
      
      // la journée reste « en attente de réalisé » tant que son registre n'est pas SCELLÉ (un brouillon ne suffit pas)
      const prodExists = allProductionDocs.some(prod => prod.id === expectedProdDate && effectiveRegisterStatus(prod) === 'scelle');
      return {
        id: planDate,
        planDate,
        expectedProdDate,
        exists: prodExists,
        planData: plan
      };
    })
    .filter((item): item is { id: string; planDate: string; expectedProdDate: string; exists: boolean; planData: any } => item !== null && !item.exists)
    .sort((a, b) => b.expectedProdDate.localeCompare(a.expectedProdDate));

  const formatFrenchDate = (dateStr: string) => {
    if (!dateStr || typeof dateStr !== 'string') return '';
    try {
      const parts = dateStr.split('-');
      if (parts.length !== 3) return dateStr;
      const [, month, day] = parts;
      const months = [
        'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
        'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
      ];
      const mIdx = parseInt(month, 10) - 1;
      const dNum = parseInt(day, 10);
      if (isNaN(mIdx) || isNaN(dNum) || mIdx < 0 || mIdx > 11) return dateStr;
      return `${dNum} ${months[mIdx]}`;
    } catch (e) {
      return dateStr;
    }
  };

  const anomalies = calculateAnomalies();

  // ---- Respect de la planification : personnel planifié absent du réalisé (calcul en direct sur la saisie) ----
  const nameOfMatricule = (m: string) => getEmployeeName(m).replace(/\s*\(([^()]*)\)\s*$/, '');
  const presenceGaps: PresenceGap[] = React.useMemo(() => {
    if (!isPresenceTracked(selectedDate) || noPlanFound) return [];
    const postOf = (pName: string) => {
      const st = getPostState(pName);
      return {
        minage: st.minageRows, deblayage: st.deblayageRows, boulonnage: st.boulonnageRows,
        extraction: st.extractionRows, maintenance: st.maintenanceRows,
        sectorChefs: st.sectorChefs, chiefMatricule: st.chiefMatricule, secondChiefMatricule: st.secondChiefMatricule,
        sectorBoutefeus: sectorBoutefeusByPost[pName] || {},
        planEncadrement: planEncadrementByPost[pName] || EMPTY_ENCADREMENT_PLAN,
      };
    };
    return detectPresenceGapsForDoc(
      { date: selectedDate, postes: { poste1: postOf('Poste 1'), poste2: postOf('Poste 2'), poste3: postOf('Poste 3') } },
      { nameOf: nameOfMatricule, chantierName: (id) => chantiers.find(c => c.id === id)?.name || '' },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    selectedDate, noPlanFound, employees, chantiers, sectorBoutefeusByPost, planEncadrementByPost,
    p1MinageRows, p1DeblayageRows, p1BoulonnageRows, p1ExtractionRows, p1MaintenanceRows, p1SectorChefs, p1ChiefMatricule, p1SecondChiefMatricule,
    p2MinageRows, p2DeblayageRows, p2BoulonnageRows, p2ExtractionRows, p2MaintenanceRows, p2SectorChefs, p2ChiefMatricule, p2SecondChiefMatricule,
    p3MinageRows, p3DeblayageRows, p3BoulonnageRows, p3ExtractionRows, p3MaintenanceRows, p3SectorChefs, p3ChiefMatricule, p3SecondChiefMatricule,
  ]);
  const presencePendingCount = presenceGaps.filter(g => !g.seenInPoste && !presenceExplanations[g.id]).length;
  const [presenceOtherDrafts, setPresenceOtherDrafts] = useState<Record<string, string>>({});
  const [presenceSavingId, setPresenceSavingId] = useState<string | null>(null);
  const [presenceOtherOpen, setPresenceOtherOpen] = useState<Record<string, boolean>>({});

  // Les explications d'absence sont saisies par le secrétariat, les responsables et le super-admin ; la Direction consulte.
  const canExplainPresence = !!profile && ['admin', 'responsible', 'secretary'].includes(profile.role);
  const savePresenceCause = async (gap: PresenceGap, causeId: string, remarks: string | null) => {
    const cause = presenceCauseById(causeId);
    if (!cause || !user || !canExplainPresence) return;
    if (cause.id === PRESENCE_CAUSE_AUTRE && !(remarks && remarks.trim())) {
      notify({ type: 'error', title: 'Cause « Autre »', message: 'Précisez la cause avant d\'enregistrer.' });
      return;
    }
    setPresenceSavingId(gap.id);
    try {
      await setDoc(doc(db, 'non_realisation_explanations', gap.id),
        buildPresenceExplanation(gap, cause, remarks, { email: user.email, uid: user.uid }, serverIso()));
      setPresenceOtherOpen(prev => ({ ...prev, [gap.id]: false }));
      notify({ type: 'success', title: 'Cause enregistrée', message: `${gap.name || gap.matricule} : ${cause.label}.` });
    } catch (err: any) {
      notify({ type: 'error', title: 'Cause non enregistrée', message: err?.message || String(err) });
    } finally {
      setPresenceSavingId(null);
    }
  };

  draftPendingRef.current = draftAvailable;
  const currentDocStatus = effectiveRegisterStatus(allProductionDocs.find(doc => doc.id === selectedDate));
  const isReadOnly = isMonthClosed || currentDocStatus === 'scelle';
  readOnlyRef.current = isReadOnly;
  // « Aucun plan de référence » ne concerne que la SAISIE : un registre déjà scellé se consulte sans confirmation.
  // Elle ne s'applique pas non plus quand le registre existe déjà en base (modèle importé par le Pont SMI, saisie libre déjà
  // enregistrée, registre descellé) : la saisie a déjà été confirmée ou importée.
  const currentDocExists = allProductionDocs.some(doc => doc.id === selectedDate);
  const planGateActive = exactPlanMissing && currentDocStatus !== 'scelle' && !currentDocExists && !isMonthClosed;

  return (
    <div className="space-y-4 font-sans select-none pb-12">
      {/* Custom Non-blocking Dialog Overlays */}
      <>


        {unsealDialog && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50" id="unseal-dialog">
            <div className="bg-white border-t-4 border-amber-600 rounded-2xl max-w-md w-full p-6 shadow-2xl relative">
              <button
                type="button"
                disabled={unsealDialog.busy}
                onClick={() => setUnsealDialog(null)}
                className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer disabled:opacity-40"
                aria-label="Fermer"
              >
                <X className="w-5 h-5" />
              </button>
              <h3 className="text-sm font-black uppercase text-slate-900 tracking-wider mb-2">
                {unsealDialog.mode === 'direct'
                  ? `Desceller le registre du ${formatFrenchDate(selectedDate)}`
                  : `Demander le descellement du ${formatFrenchDate(selectedDate)}`}
              </h3>
              <p className="text-[11px] text-slate-700 font-bold leading-relaxed">
                {unsealDialog.mode === 'direct'
                  ? "Le registre redevient modifiable. Le motif et l'ancien état sont enregistrés dans le journal d'audit."
                  : "Ce registre est scellé depuis plus de 48 h : la Direction doit approuver. Dès son approbation, le registre est descellé et vous pouvez le corriger. Le motif est transmis avec la demande."}
              </p>
              {unsealDialog.mode === 'direct' && isFieldRole && unsealWindowEnd !== null && (
                <p className="text-[10px] text-amber-800 font-bold mt-2">
                  Descellement libre jusqu'au {formatDateTimeFr(unsealWindowEnd)}. Passé ce délai, il faudra l'accord de la Direction.
                </p>
              )}
              <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mt-4 mb-1" htmlFor="unseal-reason">
                Motif (obligatoire)
              </label>
              <textarea
                id="unseal-reason"
                value={unsealDialog.reason}
                onChange={(e) => setUnsealDialog({ ...unsealDialog, reason: e.target.value, error: '' })}
                rows={3}
                disabled={unsealDialog.busy}
                placeholder="Ex. : erreur de saisie sur le métrage du Poste 2"
                className="w-full text-[12px] font-semibold border border-slate-300 rounded-lg p-2 outline-none focus:border-amber-600 select-text"
              />
              {unsealDialog.error && (
                <p className="mt-2 text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">{unsealDialog.error}</p>
              )}
              <div className="mt-5 flex justify-end gap-2.5">
                <button
                  type="button"
                  disabled={unsealDialog.busy}
                  onClick={() => setUnsealDialog(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-black uppercase text-[10px] tracking-wider rounded-lg transition-all cursor-pointer border border-slate-200 disabled:opacity-50"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  disabled={unsealDialog.busy || unsealDialog.reason.trim().length < UNSEAL_REASON_MIN}
                  onClick={submitUnsealDialog}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white font-black uppercase text-[10px] tracking-wider rounded-lg transition-all cursor-pointer shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {unsealDialog.busy ? 'En cours...' : unsealDialog.mode === 'direct' ? 'Desceller' : 'Envoyer la demande'}
                </button>
              </div>
            </div>
          </div>
        )}

        {showChefChecklistModal && (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 z-50 overflow-y-auto" id="chef-checklist-modal">
            <div className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full p-4 sm:p-6 text-slate-800 shadow-2xl relative flex flex-col my-auto max-h-[92vh]">
              {/* Close Button */}
              <button 
                type="button"
                onClick={() => setShowChefChecklistModal(false)}
                className="absolute top-4 right-4 text-slate-400 hover:text-slate-700 cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" />
              </button>

              {/* Title Section */}
              <div className="mb-4">
                <div className="flex items-center gap-2 mb-1.5">
                  <UserCheck className="w-5 h-5 text-amber-600" />
                  <h3 className="text-sm md:text-base font-black uppercase text-slate-900 tracking-wider">
                    Check-list de validation — chef de poste
                  </h3>
                </div>
                <p className="text-[10.5px] text-slate-500 font-bold leading-relaxed">
                  Le secrétaire reporte ici les vérifications physiques effectuées et certifiées verbalement par le chef de poste sur le terrain avant le scellement définitif du registre d'exploitation.
                </p>
              </div>

              {/* Progress Bar */}
              {(() => {
                const filledCount = [checklistAlignment, checklistDepth, checklistTamping, checklistTovex, checklistSequence].filter(v => v !== null).length;
                const progressPercent = (filledCount / 5) * 100;
                return (
                  <div className="mb-5 bg-slate-50 border border-slate-200 p-3 rounded-xl">
                    <div className="flex justify-between items-center text-[9px] text-slate-500 font-black uppercase tracking-wider mb-1.5">
                      <span>Progression des vérifications du chef</span>
                      <span className="font-mono text-amber-700">{filledCount}/5 critères renseignés</span>
                    </div>
                    <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden border border-slate-200">
                      <div 
                        className="bg-gradient-to-r from-[#b8860b] to-[#ffd700] h-full transition-all duration-300" 
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>
                  </div>
                );
              })()}

              {/* Criteria List */}
              <div className="space-y-3 mb-5 overflow-y-auto max-h-[380px] pr-1">
                {[
                  {
                    id: 'alignment',
                    label: "1. Alignement et parallélisme des trous",
                    desc: "Les lignes de forage sont droites et alignées parallèlement, minimisant tout risque de déviation.",
                    value: checklistAlignment,
                    setter: setChecklistAlignment
                  },
                  {
                    id: 'depth',
                    label: "2. Profondeur de forage conforme",
                    desc: "La profondeur des trous est uniforme selon le type de barre planifié (1,8 m ou 2,4 m).",
                    value: checklistDepth,
                    setter: setChecklistDepth
                  },
                  {
                    id: 'tamping',
                    label: "3. Bourrage correct (≥ 76 cm)",
                    desc: "Le bourrage est suffisant (≥ 76 cm de matériau inerte) pour contenir la force de détonation.",
                    value: checklistTamping,
                    setter: setChecklistTamping
                  },
                  {
                    id: 'tovex',
                    label: "4. Tovex au fond des trous",
                    desc: "La cartouche de Tovex d'amorçage est insérée correctement au fond de chaque trou chargé.",
                    value: checklistTovex,
                    setter: setChecklistTovex
                  },
                  {
                    id: 'sequence',
                    label: "5. Séquence d'amorçage stricte",
                    desc: "La séquence de micro-retards de tir est conforme au plan (0 → 25 → 50 → 75 → 100 → 125 ms).",
                    value: checklistSequence,
                    setter: setChecklistSequence
                  }
                ].map((crit) => {
                  return (
                    <div key={crit.id} className="p-3 bg-white border border-slate-200 rounded-xl flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
                      <div className="flex-1 pr-2">
                        <span className="text-[11px] font-black text-slate-900 uppercase tracking-wide block">
                          {crit.label}
                        </span>
                        <span className="text-[9.5px] text-slate-500 font-bold block mt-0.5 leading-normal">
                          {crit.desc}
                        </span>
                      </div>
                      
                      {/* Radio button options */}
                      <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => crit.setter('conforme')}
                          className={`px-3 py-1.5 border rounded-lg text-[9px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                            crit.value === 'conforme'
                              ? 'bg-emerald-50 border-emerald-500 text-emerald-800 font-extrabold shadow-sm'
                              : isReadOnly
                                ? 'border-slate-200 text-slate-400 opacity-60 cursor-not-allowed'
                                : 'bg-white border-slate-300 text-slate-600 hover:border-slate-400 hover:text-slate-900'
                          }`}
                        >
                          Conforme
                        </button>
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => crit.setter('non_conforme')}
                          className={`px-3 py-1.5 border rounded-lg text-[9px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                            crit.value === 'non_conforme'
                              ? 'bg-rose-50 border-rose-500 text-rose-800 font-extrabold shadow-sm'
                              : isReadOnly
                                ? 'border-slate-200 text-slate-400 opacity-60 cursor-not-allowed'
                                : 'bg-white border-slate-300 text-slate-600 hover:border-slate-400 hover:text-slate-900'
                          }`}
                        >
                          Non conforme
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Lie Detection Red Alert */}
              {(() => {
                const { totalPlanned, totalRealised } = calculateTotalsForChecklist();
                const isAllConforme = checklistAlignment === 'conforme' &&
                                      checklistDepth === 'conforme' &&
                                      checklistTamping === 'conforme' &&
                                      checklistTovex === 'conforme' &&
                                      checklistSequence === 'conforme';
                const isLieDetected = totalPlanned > 0 && totalRealised < 0.8 * totalPlanned && isAllConforme;

                if (!isLieDetected) return null;

                return (
                  <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex gap-3 text-rose-900 mb-5">
                    <AlertTriangle className="w-5 h-5 shrink-0 text-rose-600" />
                    <div className="text-[10px] leading-relaxed font-bold">
                      <p className="font-black uppercase text-rose-700 mb-1 text-[11px] tracking-wide">
                        <Siren className="w-4 h-4 inline-block mr-1 align-[-2px]" />INCOHÉRENCE PHYSIQUE CRITIQUE (Alerte Anti-Fraude)
                      </p>
                      Le chef de poste certifie que tous les paramètres opérationnels sont à 100 % conformes, mais le métrage d'avancement réel journalier cumulé ({toFixedFr(totalRealised, 1)} m) est inférieur à 80 % de l'avancement planifié ({toFixedFr(totalPlanned, 1)} m, soit seulement {toFixedFr((totalPlanned > 0 ? (totalRealised / totalPlanned * 100) : 0), 1)} % d'avancement).
                      <p className="mt-1">
                        Physiquement impossible sans un dysfonctionnement dissimulé (ex. : culots résiduels, déviation de forage non signalée, ou tirs ratés). Le scellement est verrouillé.
                      </p>
                      <p className="mt-2 font-black text-rose-700 uppercase text-[9px]">
                        Veuillez corriger le métrage réel, déclarer un critère « Non conforme » ou annuler.
                      </p>
                    </div>
                  </div>
                );
              })()}

              {/* Footer Buttons */}
              <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-200">
                {isReadOnly ? (
                  <button
                    type="button"
                    onClick={() => setShowChefChecklistModal(false)}
                    className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white font-black uppercase text-[10px] tracking-wider rounded-lg transition-all cursor-pointer shadow-md"
                  >
                    Fermer (lecture seule)
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowChefChecklistModal(false)}
                      className="px-4 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-black uppercase text-[10px] tracking-wider rounded-lg transition-all cursor-pointer"
                    >
                      Annuler
                    </button>
                    {(() => {
                      const filledCount = [checklistAlignment, checklistDepth, checklistTamping, checklistTovex, checklistSequence].filter(v => v !== null).length;
                      const { totalPlanned, totalRealised } = calculateTotalsForChecklist();
                      const isAllConforme = checklistAlignment === 'conforme' &&
                                            checklistDepth === 'conforme' &&
                                            checklistTamping === 'conforme' &&
                                            checklistTovex === 'conforme' &&
                                            checklistSequence === 'conforme';
                      const isLieDetected = totalPlanned > 0 && totalRealised < 0.8 * totalPlanned && isAllConforme;
                      const isComplete = filledCount === 5;

                      let btnStyle = "bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed";
                      let actionFn = undefined;
                      let labelText = "Renseignez les 5 critères";

                      if (isComplete) {
                        if (isLieDetected) {
                          btnStyle = "bg-rose-50 text-rose-700 border border-rose-300 cursor-not-allowed";
                          labelText = "Scellement bloqué (incohérence)";
                        } else {
                          btnStyle = "bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 font-black hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer";
                          // On ferme la check-list DÈS le clic, avant le scellage, pour qu'elle ne reste
                          // pas affichée par-dessus la confirmation / le toast de succès.
                          actionFn = () => { setShowChefChecklistModal(false); commitSealAndSave(); };
                          labelText = "Confirmer et sceller le registre";
                        }
                      }

                      return (
                        <button
                          type="button"
                          disabled={!isComplete || isLieDetected}
                          onClick={actionFn}
                          className={`px-5 py-2 uppercase text-[10px] tracking-wider rounded-lg font-black ${btnStyle}`}
                        >
                          {labelText}
                        </button>
                      );
                    })()}
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </>

      {isMonthClosed && (
        <div className="font-sans py-2.5 px-4 bg-red-600 text-white font-extrabold uppercase rounded-xl text-center text-xs tracking-wider flex items-center justify-center gap-2 shadow-md animate-pulse">
          <Lock className="w-4 h-4 inline-block mr-1 align-[-2px]" />Mois de {(() => { const k = monthKeyForDate(selectedDate, closuresMap); const [y, m] = (k || '').split('-'); const M = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'][Number(m) - 1]; return M ? `${M} ${y}` : k; })()} clôturé — modification impossible
        </div>
      )}
      
      {/* Unified Header Banner with Banner excellence image */}
      <div 
        id="unified-production-banner" 
        className="p-6 md:p-8 rounded-3xl shadow-xl border border-amber-500/30 relative overflow-hidden flex flex-col items-center justify-center text-center gap-6"
      >
        {/* Banner Image Background (100% original, untouched) */}
        <div 
          className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none"
          style={{ backgroundImage: `url(${bannerExcellenceImg})` }}
        />

        <div className="relative z-10 w-full flex flex-col items-center justify-center text-center gap-6">
          {/* Centered Column: Header Title on One Line, Subtitle, Date selectors */}
          <div className="flex flex-col justify-center items-center text-center space-y-3.5 max-w-3xl px-2 mx-auto w-full">
            {/* Upper Decorative Gold Line */}
            <div className="subtle-glow-line w-full opacity-80" />
            
            {/* Premium Gold Shimmer Title */}
            <h1 className="gold-title my-1 select-none text-[15px] sm:text-lg md:text-[20px] lg:text-[22px] tracking-[0.06em] whitespace-normal sm:whitespace-nowrap leading-none text-center">
              REGISTRE JOURNALIER
            </h1>
            
            {/* Lower Decorative Gold Line */}
            <div className="subtle-glow-line w-full opacity-80" />

            {/* Subtitle directly on banner */}
            <p className="uppercase tracking-[0.2em] my-1.5 block text-[9px] md:text-[10px] font-extrabold text-slate-700 text-center">
              HYDROMINES • Saisie et scellement du réalisé du jour
            </p>

            <button
              type="button"
              onClick={() => {
                try { sessionStorage.setItem('guide-open', 'rg-ouvrir'); } catch { /* sans stockage : le guide s'ouvre à la première leçon */ }
                window.dispatchEvent(new CustomEvent('navigate-to-tab', { detail: { tab: '/tutoriel' } }));
              }}
              className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 hover:text-[#b8860b] hover:underline underline-offset-2 cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" /> Aide : saisir et sceller ce registre
            </button>

            {/* Date selection and state badges */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1.5 w-full">
              <div className="inline-flex items-center gap-2 bg-amber-50/60 border border-amber-100/80 px-3 py-1.5 rounded-xl shadow-xs">
                <span className="text-[10px] font-black uppercase text-[#b8860b] tracking-wider">
                  <Calendar className="w-3.5 h-3.5 inline-block mr-1 align-[-2px]" />Registre du :
                </span>
                {/* Date toujours affichée en jj/mm/aaaa, quelle que soit la langue du navigateur ; le calendrier natif s'ouvre au clic. */}
                <label className="relative inline-flex items-center gap-1.5 bg-white hover:bg-amber-50/30 text-slate-950 font-extrabold text-[12px] border border-amber-200 rounded-lg px-2.5 py-1 focus-within:ring-1 focus-within:ring-[#b8860b]/30 cursor-pointer transition-colors">
                  <span className="font-mono">{selectedDate ? selectedDate.split('-').reverse().join('/') : 'jj/mm/aaaa'}</span>
                  <Calendar className="w-3.5 h-3.5 text-[#b8860b]" />
                  <input
                    type="date"
                    aria-label="Date du registre"
                    value={selectedDate}
                    onChange={e => { if (e.target.value) setSelectedDate(e.target.value); }}
                    onClick={e => { try { (e.currentTarget as any).showPicker?.(); } catch { /* navigateur sans showPicker */ } }}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </label>
              </div>

              {noPlanFound ? (
                <div id="no-plan-found-badge" className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-amber-800 bg-amber-50 border border-amber-200 rounded-xl shadow-xs">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse shrink-0"></span>
                  Saisie Libre (Aucun Plan Théorique)
                </div>
              ) : (
                <div className="inline-flex items-center gap-2 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl shadow-xs">
                  <span className="text-[10px] font-black uppercase text-amber-800 tracking-wider">
                    {planFoundType === 'same_date' ? `Lié au Plan du Jour (${templateDateHint})` : `Lié au Plan d'Hier (${templateDateHint})`}
                  </span>
                </div>
              )}

              {(() => {
                const docStatus = effectiveRegisterStatus(allProductionDocs.find(doc => doc.id === selectedDate));
                const isSealed = docStatus === 'scelle';
                return isSealed ? (
                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl shadow-xs">
                      <Lock className="w-3.5 h-3.5 inline-block mr-1 align-[-2px]" />Scellé & Gravé
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowChefChecklistModal(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-slate-100 bg-slate-900 border border-slate-800 hover:bg-slate-800 hover:border-slate-700 rounded-xl shadow-xs transition-all cursor-pointer"
                    >
                      <UserCheck className="w-3.5 h-3.5 text-amber-500" /> Check-list Chef
                    </button>
                  </div>
                ) : (
                  <span className="inline-flex items-center gap-1 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-amber-800 bg-amber-50 border border-amber-200 rounded-xl shadow-xs">
                    <Pencil className="w-3.5 h-3.5 inline-block mr-1 align-[-2px]" />Brouillon
                  </span>
                );
              })()}
            </div>
          </div>

          {/* Centered Controls Row: Real-time Status counters and view toggle pills */}
          <div className="flex flex-wrap items-center justify-center gap-4 w-full mx-auto">
            {/* S Mode vs Archive Mode tabs as PILLED selectors */}
            <div className="flex gap-1 p-1 bg-slate-100 rounded-xl w-full max-w-xs border border-slate-200 shadow-xs justify-center">
              <button 
                onClick={() => setViewMode('sheet')}
                className={`flex-1 px-4 py-1.5 rounded-lg font-black text-[10px] uppercase tracking-wider transition-all text-center cursor-pointer ${
                  viewMode === 'sheet' 
                    ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-sm' 
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                }`}
              >
                <ClipboardList className="w-3.5 h-3.5 inline-block mr-1 align-[-2px]" />Saisie Réel
              </button>
              <button 
                onClick={() => setViewMode('history')}
                className={`flex-1 px-4 py-1.5 rounded-lg font-black text-[10px] uppercase tracking-wider transition-all text-center cursor-pointer ${
                  viewMode === 'history' 
                    ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-sm' 
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                }`}
              >
                <Archive className="w-3.5 h-3.5 inline-block mr-1 align-[-2px]" />Archives ({sealedRegisterCount})
              </button>
            </div>

            {/* Quick Action indicators aligned at bottom */}
            <div className="flex items-center gap-2 mt-auto">
              <div className="bg-amber-50/50 px-3.5 py-1.5 border border-amber-200/50 text-right shadow-xs rounded-xl">
                <span className="text-[8px] font-black text-amber-800 uppercase block tracking-wider">Métrage arraché</span>
                <span className="text-sm font-black text-slate-800 mt-0.5 block font-mono">
                  {toFixedFr((
                    p1MinageRows.reduce((acc, r) => acc + (r.reel?.chantierId ? (r.reel.realMeterage == null ? r.reel.meterage : r.reel.realMeterage) : 0), 0) +
                    p2MinageRows.reduce((acc, r) => acc + (r.reel?.chantierId ? (r.reel.realMeterage == null ? r.reel.meterage : r.reel.realMeterage) : 0), 0) +
                    p3MinageRows.reduce((acc, r) => acc + (r.reel?.chantierId ? (r.reel.realMeterage == null ? r.reel.meterage : r.reel.realMeterage) : 0), 0)
                  ), 1)} m
                </span>
              </div>
              <div className="bg-amber-50/50 px-3.5 py-1.5 border border-amber-200/50 text-right shadow-xs rounded-xl">
                <span className="text-[8px] font-black text-amber-800 uppercase block tracking-wider">Total wagons</span>
                <span className="text-sm font-black text-slate-800 mt-0.5 block font-mono">
                  {p1ExtractionRows.reduce((acc, r) => acc + (r.reel?.wagonsActual || 0), 0) +
                   p2ExtractionRows.reduce((acc, r) => acc + (r.reel?.wagonsActual || 0), 0) +
                   p3ExtractionRows.reduce((acc, r) => acc + (r.reel?.wagonsActual || 0), 0)} u
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* RE-LOADING AND SAVING FLOATING STRIP */}
        <div className="border-t border-slate-100 pt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[10px] text-amber-800 bg-amber-50 border border-amber-100 px-2 py-1 rounded-lg font-black uppercase">
              <span className="w-1.5 h-1.5 bg-amber-500 rounded-full animate-pulse"></span> Actif en Ligne
            </span>
            <span className="text-[10px] font-bold text-slate-400 block uppercase tracking-wider">
              Enregistrements d'avancement SMI • Sécurisés par Firestore
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => loadGlobalWorkbook(false, true)}
              className="bg-slate-50 hover:bg-amber-50/50 text-slate-700 hover:text-[#b8860b] border border-slate-200 hover:border-amber-200 px-4 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-wider transition-all flex items-center gap-1.5 shadow-sm cursor-pointer"
              title="Rafraîchir les données du serveur"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#b8860b]" /> Recharger
            </button>
            
            <button
              onClick={saveWorkbook}
              disabled={saveStatus === 'saving' || isMonthClosed || currentDocStatus === 'scelle'}
              className={`font-black px-5 py-1.5 rounded-lg text-[9.5px] uppercase tracking-wider flex items-center gap-2 transition-all shadow-md cursor-pointer hover:scale-[1.02] active:scale-[0.98] hover:shadow-lg active:translate-y-px ${
                isMonthClosed 
                  ? 'bg-red-700 text-white cursor-not-allowed opacity-50 border border-red-800' 
                  : 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] hover:from-[#a07409] hover:to-[#e5bf4e] text-slate-950 border border-[#b8860b]/30'
              }`}
            >
              <Save className="w-4 h-4 text-slate-950" /> 
              {isMonthClosed ? 'Mois clôturé (lecture seule)' : currentDocStatus === 'scelle' ? 'Registre scellé' : saveStatus === 'saving' ? 'Gravure en cours…' : saveStatus === 'saved' ? 'Enregistré' : 'Graver au registre SMI'}
            </button>
          </div>
        </div>
      </div>

      {(() => {
        const status = effectiveRegisterStatus(allProductionDocs.find(doc => doc.id === selectedDate));
        return status === 'scelle' && (unexplainedGaps > 0 || presencePendingCount > 0) ? (
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 mb-4 flex items-center gap-3">
            <AlertTriangle className="text-amber-600 w-5 h-5 flex-shrink-0" />
            <div className="flex-1">
              <span className="text-amber-800 text-sm">
                Ce registre comporte {[
                  unexplainedGaps > 0 ? `${unexplainedGaps} écart${unexplainedGaps > 1 ? 's' : ''} de minage à expliquer` : '',
                  presencePendingCount > 0 ? `${presencePendingCount} absence${presencePendingCount > 1 ? 's' : ''} sans cause` : '',
                ].filter(Boolean).join(' et ')}.
              </span>
            </div>
            <button 
              onClick={() => {
                window.sessionStorage.setItem('goto-explications-date', selectedDate);
                window.dispatchEvent(new CustomEvent('navigate-to-tab', { detail: { tab: 'explications' } }));
              }}
              className="text-amber-700 underline text-sm font-semibold hover:text-amber-900 whitespace-nowrap"
            >
              Voir les explications →
            </button>
          </div>
        ) : null;
      })()}

      {loading ? (
        <div className="py-24 text-center text-xs font-bold text-slate-500 uppercase tracking-widest animate-pulse flex flex-col items-center justify-center gap-3">
          <Clock className="w-8 h-8 text-[#00BFFF] animate-spin" />
          Synchronisation du registre journalier avec la base de données...
        </div>
      ) : viewMode === 'sheet' ? (
        <div className="space-y-6">
          
          {unfilledPlannings.length > 0 && (
            <div className="bg-amber-50/60 border border-amber-200/80 rounded-2xl p-3 flex flex-col md:flex-row gap-3 items-center justify-between shadow-xs">
              <div className="flex gap-2.5 items-center">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span className="text-[11px] text-amber-900 font-bold">
                  En attente de réalisé ({unfilledPlannings.length}) :
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 text-xs font-black shrink-0">
                {unfilledPlannings.map(plan => (
                  <button
                    key={plan.expectedProdDate}
                    type="button"
                    onClick={() => setSelectedDate(plan.expectedProdDate)}
                    className="px-2 py-1 bg-white hover:bg-amber-100 text-amber-800 border border-amber-200 hover:border-amber-300 rounded-lg font-extrabold uppercase text-[9px] tracking-wider transition-all cursor-pointer shadow-2xs"
                    title={`Basé sur la planification du ${formatFrenchDate(plan.planDate)}`}
                  >
                    <Calendar className="w-3 h-3 inline-block mr-1 align-[-2px]" />{formatFrenchDate(plan.expectedProdDate)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* RESPECT DE LA PLANIFICATION : personnel planifié qui n'apparaît nulle part dans le réalisé de son poste */}
          {isPresenceTracked(selectedDate) && !noPlanFound && (
            <section id="presence-panel" className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-100 bg-slate-50/60">
                <div className="flex items-center gap-2">
                  <UserCheck className={`w-4 h-4 ${presencePendingCount > 0 ? 'text-amber-600' : 'text-emerald-600'}`} />
                  <h3 className="text-[12px] font-black text-slate-900">Personnel planifié absent du réalisé</h3>
                  {presenceGaps.length > 0 && (
                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${presencePendingCount > 0 ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-emerald-50 text-emerald-800 border-emerald-200'}`}>
                      {presencePendingCount > 0
                        ? `${presencePendingCount} cause${presencePendingCount > 1 ? 's' : ''} à indiquer`
                        : 'Toutes les causes sont indiquées'}
                    </span>
                  )}
                </div>
                <p className="text-[10.5px] text-slate-500 font-semibold">
                  Changez les noms directement dans les tableaux : la personne planifiée qui n'est inscrite nulle part dans son poste apparaît ici.
                </p>
              </div>
              {presenceGaps.length === 0 ? (
                <p className="px-4 py-3 text-[11px] font-bold text-emerald-700">
                  Toute l'équipe planifiée est inscrite au réalisé.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {presenceGaps.map(g => {
                    const saved = presenceExplanations[g.id];
                    const replacements = describeReplacements(g.roles);
                    const otherOpen = !!presenceOtherOpen[g.id];
                    return (
                      <li key={g.id} className="px-4 py-2.5 grid grid-cols-1 lg:grid-cols-[88px_minmax(0,1.1fr)_minmax(0,1.4fr)_minmax(0,1fr)_minmax(250px,auto)] gap-x-4 gap-y-1.5 items-center">
                        <span className="text-[10px] font-black text-slate-600 bg-slate-100 border border-slate-200 rounded-md px-2 py-0.5 w-fit">{PRESENCE_POSTE_LABELS[g.poste]}</span>
                        <div className="min-w-0">
                          <p className="text-[12px] font-black text-slate-900 truncate">{g.name || 'Nom inconnu'}</p>
                          <p className="text-[10px] font-mono font-bold text-slate-500">{g.matricule}</p>
                        </div>
                        <p className="text-[11px] font-semibold text-slate-700 leading-snug">
                          {g.roles.map((r, i) => (
                            <span key={i} className="block">{r.roleLabel} · <span className="text-slate-500">{r.place}</span></span>
                          ))}
                        </p>
                        <p className="text-[11px] font-semibold text-slate-600 leading-snug">
                          {replacements ? <>Remplacé par <strong className="text-slate-900">{replacements}</strong></> : <span className="text-slate-400">Pas de remplaçant inscrit</span>}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 lg:justify-end">
                          {g.seenInPoste ? (
                            <span className="text-[10.5px] font-bold text-sky-800 bg-sky-50 border border-sky-200 rounded-lg px-2 py-1">
                              Changement de poste : inscrit au {PRESENCE_POSTE_LABELS[g.seenInPoste]}
                            </span>
                          ) : (
                            <>
                              <select
                                aria-label={`Cause pour ${g.name || g.matricule}`}
                                value={otherOpen ? PRESENCE_CAUSE_AUTRE : (saved?.cause || '')}
                                disabled={presenceSavingId === g.id || !canExplainPresence}
                                onChange={e => {
                                  const v = e.target.value;
                                  if (!v) return;
                                  if (v === PRESENCE_CAUSE_AUTRE) {
                                    setPresenceOtherOpen(prev => ({ ...prev, [g.id]: true }));
                                    setPresenceOtherDrafts(prev => ({ ...prev, [g.id]: prev[g.id] ?? (saved?.remarks || '') }));
                                    return;
                                  }
                                  setPresenceOtherOpen(prev => ({ ...prev, [g.id]: false }));
                                  void savePresenceCause(g, v, null);
                                }}
                                className={`text-[11px] font-bold rounded-lg border px-2 py-1 bg-white cursor-pointer ${saved ? 'border-emerald-300 text-emerald-900' : 'border-amber-300 text-amber-900'}`}
                              >
                                <option value="">Cause à indiquer…</option>
                                {PRESENCE_CAUSES.filter(c => c.id !== PRESENCE_CAUSE_CHANGEMENT_POSTE || saved?.cause === PRESENCE_CAUSE_CHANGEMENT_POSTE).map(c => (
                                  <option key={c.id} value={c.id}>{c.label}</option>
                                ))}
                              </select>
                              {otherOpen && (
                                <>
                                  <input
                                    type="text"
                                    value={presenceOtherDrafts[g.id] ?? ''}
                                    onChange={e => setPresenceOtherDrafts(prev => ({ ...prev, [g.id]: e.target.value }))}
                                    placeholder="Préciser la cause"
                                    className="text-[11px] font-semibold rounded-lg border border-slate-300 px-2 py-1 w-44"
                                  />
                                  <button
                                    type="button"
                                    disabled={presenceSavingId === g.id || !canExplainPresence}
                                    onClick={() => void savePresenceCause(g, PRESENCE_CAUSE_AUTRE, presenceOtherDrafts[g.id] || '')}
                                    className="text-[10.5px] font-black text-white bg-slate-800 hover:bg-slate-900 rounded-lg px-2.5 py-1 cursor-pointer"
                                  >
                                    Enregistrer
                                  </button>
                                </>
                              )}
                              {saved && !otherOpen && saved.cause === PRESENCE_CAUSE_AUTRE && saved.remarks && (
                                <span className="text-[10px] font-semibold text-slate-500 truncate max-w-[180px]" title={saved.remarks}>{saved.remarks}</span>
                              )}
                            </>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          {/* PASSERELLE SMI DETACHEE - visible seulement si le chargement automatique du plan a échoué ET que le registre n'est pas scellé (un registre scellé ne se remplace pas) */}
          {planGateActive && (
            <div className="bg-white text-slate-800 border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3 relative overflow-hidden">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-1 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#00BFFF]" />
                  <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-900">
                    <span className="text-[#00BFFF]">Passerelle SMI</span> : Synchronisation Pont de Données
                  </h4>
                </div>
                <div className="inline-flex items-center px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-emerald-600 bg-emerald-50 border border-emerald-200 rounded-md">
                  Pont d'Échange Actif
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-[11px] text-slate-600 font-bold">
                  Chargement automatique impossible. Sélectionnez la date de la planification à importer (généralement la veille) :
                </p>

                <div className="flex flex-wrap items-center gap-2 bg-slate-50 border border-slate-200/60 p-2 rounded-xl shrink-0">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[8px] font-black uppercase tracking-wider text-[#00BFFF]">Date du plan :</span>
                    <label className="relative inline-flex items-center bg-white text-slate-900 font-extrabold text-[10px] border border-slate-200 rounded-md px-1.5 py-0.5 focus-within:ring-1 focus-within:ring-[#00BFFF]/50 cursor-pointer">
                      <span className="font-mono">{bridgeDate ? bridgeDate.split('-').reverse().join('/') : 'jj/mm/aaaa'}</span>
                      <input
                        type="date"
                        aria-label="Date de la planification à importer"
                        value={bridgeDate}
                        onChange={(e) => setBridgeDate(e.target.value)}
                        onClick={e => { try { (e.currentTarget as any).showPicker?.(); } catch { /* navigateur sans showPicker */ } }}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      />
                    </label>
                  </div>

                  <div className="flex flex-col gap-0.5">
                    <span className="text-[8px] font-black uppercase tracking-wider text-slate-400">Action :</span>
                    <button
                      type="button"
                      onClick={() => exportPlanningToProduction(bridgeDate)}
                      disabled={syncingBridge}
                      className="bg-[#00BFFF] hover:bg-sky-500 disabled:bg-slate-300 disabled:text-slate-400 text-white font-black px-3 py-1 cursor-pointer rounded-lg text-[9px] uppercase tracking-wider transition-all shadow-xs flex items-center gap-1 disabled:cursor-not-allowed"
                    >
                      {syncingBridge ? <Clock className="w-3 animate-spin"/> : <RotateCcw className="w-3"/>}
                      Force-Exporter
                    </button>
                  </div>
                </div>
              </div>

              {bridgeSuccessDate && (
                <div className="p-2 bg-emerald-50 border border-emerald-100 rounded-xl flex items-center gap-2 text-emerald-700 text-[9px] font-extrabold uppercase">
                  <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Succès : Planification du {formatFrenchDate(bridgeSuccessDate)} synchronisée !</span>
                </div>
              )}
            </div>
          )}
          
          {draftAvailable && !isReadOnly && (
            <div className="bg-amber-50/60 border-l-4 border-amber-500 p-3 flex flex-col sm:flex-row gap-3 items-center justify-between shadow-xs rounded-xl border border-amber-200">
              <div className="flex gap-2.5 items-center">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <div>
                  <h4 className="text-[11px] font-black uppercase text-amber-950 tracking-wider"><Pencil className="w-3.5 h-3.5 inline-block mr-1 align-[-2px]" />Brouillon détecté</h4>
                  <p className="text-[10px] text-amber-800 font-bold mt-0.5">
                    Des modifications locales non sauvegardées existent pour le {selectedDate}.
                  </p>
                </div>
              </div>
              <div className="flex gap-1.5 text-xs font-black shrink-0">
                <button
                  type="button"
                  onClick={restoreDraft}
                  className="bg-amber-600 hover:bg-amber-700 text-white px-3 py-1 rounded-lg font-bold uppercase text-[9px] tracking-wider transition-colors cursor-pointer"
                >
                  Restaurer
                </button>
                <button
                  type="button"
                  onClick={discardDraft}
                  className="bg-transparent hover:bg-slate-200 text-slate-500 px-2 py-1 rounded-lg font-bold uppercase text-[9px] tracking-wider transition-colors cursor-pointer"
                >
                  Ignorer
                </button>
              </div>
            </div>
          )}

          {isTemplateLoaded && (
            <div className="bg-sky-50/50 border border-sky-200/40 rounded-2xl p-3 flex gap-2.5 items-center shadow-xs mb-4">
              <Info className="w-4 h-4 text-[#00BFFF] shrink-0" />
              <div>
                <h4 className="text-[11px] font-black uppercase text-sky-900 tracking-wider">
                  Plan de référence pré-chargé ({templateDateHint})
                </h4>
                <p className="text-[10px] text-sky-800/80 font-bold mt-0.5">
                  Lignes pré-remplies automatiquement à partir de la planification du {templateDateHint}.
                </p>
              </div>
            </div>
          )}

          {planGateActive && (
            <div className="bg-red-50/60 border-l-4 border-red-500 p-3 flex flex-col sm:flex-row gap-3 items-center justify-between shadow-xs rounded-xl border border-red-200 mb-4" id="exact_plan_missing_alert">
              <div className="flex gap-2.5 items-center">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 animate-pulse" />
                <div>
                  <h4 className="text-[11px] font-black uppercase text-red-950 tracking-wider"><AlertTriangle className="w-3.5 h-3.5 inline-block mr-1 align-[-2px]" />Aucun plan de référence</h4>
                  <p className="text-[10px] text-red-900 font-bold mt-0.5">
                    Aucune planification pour le {formatFrenchDate(selectedDate)}.
                  </p>
                </div>
              </div>
              {!forceFreeEntryApproved && (
                <div className="shrink-0">
                  <button
                    type="button"
                    onClick={() => setForceFreeEntryApproved(true)}
                    className="bg-red-600 hover:bg-red-700 text-white font-extrabold uppercase text-[9px] tracking-wider px-3 py-1 rounded-lg transition-colors cursor-pointer shadow-xs"
                    id="btn_confirm_free_entry"
                  >
                    Saisie libre sans plan
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="relative">
            {planGateActive && !forceFreeEntryApproved && (
              <div className="absolute inset-x-0 top-0 bottom-0 bg-slate-900/30 backdrop-blur-xs rounded-2xl z-40 flex flex-col items-center justify-center p-4 text-center" id="free_entry_blocker_overlay" style={{ minHeight: '260px' }}>
                <div className="bg-white p-5 rounded-2xl shadow-xl max-w-sm w-full border border-slate-100 flex flex-col items-center">
                  <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center mb-3">
                    <AlertTriangle className="w-5 h-5 text-red-600" />
                  </div>
                  <h3 className="text-xs font-black text-slate-950 uppercase tracking-wider mb-1.5">Aucun plan de référence</h3>
                  <p className="text-[11px] text-slate-600 font-bold mb-4 leading-relaxed">
                    Saisie libre sans planification pour la journée du {formatFrenchDate(selectedDate)}.
                  </p>
                  <button
                    type="button"
                    onClick={() => setForceFreeEntryApproved(true)}
                    className="w-full bg-red-600 hover:bg-red-700 text-white font-extrabold uppercase text-[10px] tracking-wider py-2 px-4 rounded-xl transition-colors cursor-pointer shadow-md"
                    id="btn_confirm_free_entry_overlay"
                  >
                    Confirmer la saisie libre
                  </button>
                </div>
              </div>
            )}

            {/* SPREADSHEET TABS - Redesigned matching Planning.tsx rounded-2xl style */}
            <div className={`bg-white border border-slate-200 rounded-2xl p-5 md:p-6 shadow-sm space-y-5 transition-all duration-300 ${planGateActive && !forceFreeEntryApproved ? 'pointer-events-none select-none blur-[1px]' : ''}`}>
            <div className="flex flex-col lg:flex-row lg:items-center justify-between border-b border-slate-100 pb-3 gap-4">
              <div className="flex flex-wrap gap-1.5 p-1 bg-slate-100 rounded-xl">
                {[
                  { id: 'minage', label: '1 · Forage et minage' },
                  { id: 'deblayage', label: '2 · Déblayage LHD' },
                  { id: 'boulonnage', label: '3 · Travaux annexes' },
                  { id: 'extraction', label: '4 · Extraction' },
                  { id: 'maintenance', label: '5 · Maintenance' },
                ].map(sheet => (
                  <button
                    key={sheet.id}
                    onClick={() => setActiveSheetTab(sheet.id as any)}
                    className={`px-3.5 py-1.5 rounded-lg font-extrabold text-[10px] uppercase tracking-wider transition-all text-center cursor-pointer ${
                      activeSheetTab === sheet.id 
                        ? 'bg-white text-slate-950 shadow-xs border border-slate-200/60' 
                        : 'text-slate-500 hover:text-slate-900 hover:bg-slate-50/50'
                    }`}
                  >
                    {sheet.label}
                  </button>
                ))}
              </div>

              {/* Mode d'Ajustement Structurel Optionnel */}
              <div className={`flex items-center gap-2 bg-slate-50 px-3.5 py-1.5 border border-slate-100 rounded-xl shadow-xs self-start lg:self-auto ${isReadOnly ? 'opacity-50' : ''}`}>
                <span className="text-[10px] font-black uppercase text-slate-600 tracking-wider">Ajustements exceptionnels :</span>
                <label className={`relative inline-flex items-center select-none ${isReadOnly ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
                  <input 
                    type="checkbox" 
                    checked={structureEditMode} 
                    disabled={isReadOnly}
                    onChange={e => setStructureEditMode(e.target.checked)}
                    className="sr-only peer" 
                  />
                  <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#00BFFF]"></div>
                  <span className="ml-2 text-[10px] font-black text-slate-700 uppercase tracking-wide">
                    {structureEditMode ? 'Actif' : 'Inactif'}
                  </span>
                </label>
              </div>
            </div>

            <fieldset disabled={isReadOnly} className="contents">

            {/* TAB CONTENT: MINAGE */}
            {activeSheetTab === 'minage' && (
              <div className="space-y-8">
                <div className="bg-red-50/50 p-4 border border-[#8B0000]/20 rounded mb-1">
                  <h3 className="text-xs font-black uppercase text-[#8B0000] tracking-wider flex items-center gap-2">
                    <Hammer className="w-4 h-4 text-[#00BFFF]" /> Forage et tir des volées — les trois postes
                  </h3>
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mt-1">
                    Réalisé et encadrement des trois postes (Poste 1, Poste 2, Poste 3) pour la date du registre.
                  </p>
                </div>

                {['Poste 1', 'Poste 2', 'Poste 3'].map((shiftName) => {
                  return (
                    <div key={shiftName} className="border border-slate-200 bg-white p-5 rounded-lg shadow-sm space-y-4">
                      {/* Shift title and Hours bar with beautiful styling */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b pb-3 gap-3">
                        <div className="flex items-center gap-2">
                          <span className="text-lg">
                            {shiftName === 'Poste 1' ? <Sun className="w-5 h-5 text-amber-500" /> : shiftName === 'Poste 2' ? <CloudSun className="w-5 h-5 text-orange-500" /> : <Moon className="w-5 h-5 text-indigo-500" />}
                          </span>
                          <h4 className="text-sm font-black uppercase text-slate-800 tracking-wider">
                            {shiftName === 'Poste 1' ? 'POSTE 1 : MATIN' : shiftName === 'Poste 2' ? 'POSTE 2 : APRÈS-MIDI' : 'POSTE 3 : NUIT'}
                          </h4>
                          <span className="font-mono text-xs font-bold text-slate-400 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded">
                            {shiftName === 'Poste 1' ? '07h00 – 14h00' : shiftName === 'Poste 2' ? '15h00 – 22h00' : '23h00 – 06h00'}
                          </span>
                        </div>

                        {/* Assistants row specifically for this shift */}
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => standardizeHours(shiftName)}
                            className="px-3 py-1 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-black uppercase tracking-wider rounded flex items-center gap-1.5 transition-all"
                          >
                            <Clock3 className="w-3.5 h-3.5 text-[#00BFFF]" /> Remplir Heures Standard
                          </button>
                        </div>
                      </div>

                      {/* Forage & Minage unified grand table */}
                      <div className="space-y-6">
                        {renderMinageUnifiedTable(shiftName)}
                      </div>
                    </div>
                  );
                })}

                {/* DAILY CONSOLIDATED SUMMARY TABLE FOR ALL SHIFTS */}
                <div className="mt-8 border border-slate-300 rounded overflow-hidden shadow-sm bg-white p-6 space-y-4">
                  <div className="flex items-center gap-2 border-b pb-3">
                    <TrendingUp className="w-5 h-5 text-[#8B0000]" />
                    <h3 className="text-sm font-black uppercase text-slate-800 tracking-wider">
                      Récapitulatif du minage de la journée — tous postes confondus
                    </h3>
                  </div>
                  
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse border border-slate-200">
                      <thead>
                        <tr className="bg-slate-800 text-white text-[10px] font-black uppercase tracking-wider">
                          <th className="p-3 border border-slate-300">Poste</th>
                          <th className="p-3 text-center border border-slate-300">Trous forés</th>
                          <th className="p-3 text-center border border-slate-300">Volées réalisées</th>
                          <th className="p-3 text-center border border-slate-300 text-red-100 bg-red-900/30">Métrage planifié</th>
                          <th className="p-3 text-center border border-slate-300 text-emerald-100 bg-emerald-950/30">Métrage arraché</th>
                          <th className="p-3 text-center border border-slate-300 bg-sky-950/40 text-sky-100" title="Métrage réel ÷ volées réelles, calculé séparément pour chaque type de barre (1,8 m et 2,4 m ne sont jamais mélangés)">Rendement moyen (m/volée)</th>
                          <th className="p-3 text-center border border-slate-300 bg-slate-700">ANFO (kg)</th>
                          <th className="p-3 text-center border border-slate-300 bg-slate-700">Tovex (kg)</th>
                          <th className="p-3 text-center border border-slate-300 bg-slate-700">Amorces (u)</th>
                          <th className="p-3 text-center border border-slate-300 bg-amber-950/40">Arrachement (%)</th>
                        </tr>
                      </thead>
                      <tbody className="text-xs font-bold text-slate-700 divide-y divide-slate-200">
                        {(() => {
                          const shiftsList = [
                            { name: 'Poste 1 (Matin)', rows: p1MinageRows },
                            { name: 'Poste 2 (Après-midi)', rows: p2MinageRows },
                            { name: 'Poste 3 (Nuit)', rows: p3MinageRows },
                          ];

                          const stats = shiftsList.map(s => {
                            // Only count rows that have an active chantierId to avoid summing blank preset rows
                            const activeRows = s.rows.filter(r => r.reel?.chantierId);
                            const holes = activeRows.reduce((sum, r) => sum + (Number(r.reel?.realHoles) || 0), 0);
                            const rounds = activeRows.reduce((sum, r) => sum + (Number(r.reel?.realRounds) || 0), 0);
                            const planned = activeRows.reduce((sum, r) => sum + (Number(r.plan?.meterage) || 0), 0);
                            const real = activeRows.reduce((sum, r) => {
                              const rMet = r.reel?.realMeterage !== undefined && r.reel?.realMeterage !== null
                                ? r.reel.realMeterage
                                : (r.reel?.meterage !== undefined ? r.reel?.meterage : 0);
                              return sum + (Number(rMet) || 0);
                            }, 0);
                            // Rendement par type de barre — les barres 1.8m et 2.4m ne sont JAMAIS mélangées.
                            // Seules les volées réalisées comptent (ni ratées ni à 0 m).
                            const byBar: BarTotalsMap = {};
                            activeRows.forEach(r => {
                              const vRounds = Number(r.reel?.realRounds) || 0;
                              const vMet = Number(r.reel?.realMeterage !== undefined && r.reel?.realMeterage !== null
                                ? r.reel.realMeterage
                                : (r.reel?.meterage !== undefined ? r.reel?.meterage : 0)) || 0;
                              if (!countsInYieldAverage(vMet, vRounds, r.reel?.volee_ratee)) return;
                              addToBarTotals(byBar, barOfRow(r), vMet, vRounds); // barre inconnue : jamais rangée dans une autre
                            });
                            const anfo = activeRows.reduce((sum, r) => sum + (Number(r.reel?.anfo) || 0), 0);
                            const tovex = activeRows.reduce((sum, r) => sum + (Number(r.reel?.tovex) || 0), 0);
                            const amorces = activeRows.reduce((sum, r) => sum + (Number(r.reel?.amorces) || 0), 0);
                            
                            // Let's compute a PERFECT rate of blast pull (taux d'arrachement):
                            // Arrachement % = (Real meterage / Theoretical length of drilled holes) * 100
                            const totalExpectedAdvanceForRealRounds = activeRows.reduce((sum, r) => {
                              if (r.reel?.volee_ratee) return sum;
                              const bar = barOfRow(r);
                              return sum + (bar ? (Number(r.reel?.realRounds) || 0) * advanceOf(bar) : 0);
                            }, 0);
                            
                            const rawEff = totalExpectedAdvanceForRealRounds > 0 
                              ? (real / totalExpectedAdvanceForRealRounds) * 100
                              : (planned > 0 ? (real / planned) * 100 : 0);
                            const eff = isFinite(rawEff) ? toFixedFr(rawEff, 1) : '0,0';

                            return { name: s.name, holes, rounds, planned, real, anfo, tovex, amorces, eff, byBar };
                          });

                          const totalHoles = stats.reduce((sum, s) => sum + s.holes, 0);
                          const totalRounds = stats.reduce((sum, s) => sum + s.rounds, 0);
                          const totalPlanned = stats.reduce((sum, s) => sum + s.planned, 0);
                          const totalReal = stats.reduce((sum, s) => sum + s.real, 0);
                          const totalAnfo = stats.reduce((sum, s) => sum + s.anfo, 0);
                          const totalTovex = stats.reduce((sum, s) => sum + s.tovex, 0);
                          const totalAmorces = stats.reduce((sum, s) => sum + s.amorces, 0);
                          const totalByBar: BarTotalsMap = {};
                          stats.forEach(st => barsIn(st.byBar).forEach(b => addToBarTotals(totalByBar, b, st.byBar[b]!.meters, st.byBar[b]!.rounds)));

                          // Une moyenne par barre (jamais mélangée), colorée avec les seuils de CHAQUE barre (neutre sans seuil).
                          const renderYieldByBar = (byBar: BarTotalsMap) => <YieldByBar byBar={byBar} size="sm" />;

                          // To get the average total arrachement % perfectly:
                          const totalTheoreticalExpectedAdvance = shiftsList.reduce((sumSh, s) => {
                            const activeRows = s.rows.filter(r => r.reel?.chantierId && !r.reel?.volee_ratee);
                            return sumSh + activeRows.reduce((sumR, r) => {
                              const bar = barOfRow(r);
                              return sumR + (bar ? (Number(r.reel?.realRounds) || 0) * advanceOf(bar) : 0);
                            }, 0);
                          }, 0);

                          const rawTotalEff = totalTheoreticalExpectedAdvance > 0
                            ? (totalReal / totalTheoreticalExpectedAdvance) * 100
                            : (totalPlanned > 0 ? (totalReal / totalPlanned) * 100 : 0);
                          const totalEff = isFinite(rawTotalEff) ? toFixedFr(rawTotalEff, 1) : '0,0';

                          return (
                            <>
                              {stats.map(s => (
                                <tr key={s.name} className="hover:bg-slate-50 transition-colors">
                                  <td className="p-3 font-black text-slate-800 border border-slate-200">{s.name}</td>
                                  <td className="p-3 text-center border border-slate-200 font-mono text-slate-600">{s.holes}</td>
                                  <td className="p-3 text-center border border-slate-200 font-mono text-slate-600">{s.rounds}</td>
                                  <td className="p-3 text-center border border-slate-200 font-mono text-red-800 bg-red-50/20">{toFixedFr(s.planned, 1)} m</td>
                                  <td className="p-3 text-center border border-slate-200 font-mono text-emerald-800 bg-emerald-50">{toFixedFr(s.real, 1)} m</td>
                                  <td className="p-3 text-center border border-slate-200 bg-sky-50/40">{renderYieldByBar(s.byBar)}</td>
                                  <td className="p-3 text-center border border-slate-200 font-mono">{toFixedFr(s.anfo, 1)} kg</td>
                                  <td className="p-3 text-center border border-slate-200 font-mono">{toFixedFr(s.tovex, 1)} kg</td>
                                  <td className="p-3 text-center border border-slate-200 font-mono">{s.amorces}</td>
                                  <td className="p-3 text-center border border-slate-200 font-mono text-amber-700 bg-amber-50/40">{s.eff}%</td>
                                </tr>
                              ))}
                              
                              {/* Total row */}
                              <tr className="bg-slate-100 text-[#8B0000] font-black border-t-2 border-slate-300">
                                <td className="p-3 border border-slate-200 uppercase tracking-widest text-xs">Total de la journée</td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-black text-xs">{totalHoles} u.</td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-black text-xs">{totalRounds} v.</td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-red-900 bg-red-100/30 text-xs">{toFixedFr(totalPlanned, 1)} m</td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-emerald-950 bg-emerald-100/30 text-xs">{toFixedFr(totalReal, 1)} m</td>
                                <td className="p-3 text-center border border-slate-200 bg-sky-100/30">{renderYieldByBar(totalByBar)}</td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-black text-xs">{toFixedFr(totalAnfo, 1)} kg</td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-black text-xs">{toFixedFr(totalTovex, 1)} kg</td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-black text-xs">{totalAmorces}</td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-amber-950 bg-amber-100/30 text-xs">{totalEff}%</td>
                              </tr>
                            </>
                          );
                        })()}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB CONTENT: DEBLAYAGE */}
            {activeSheetTab === 'deblayage' && (
              <div className="space-y-8">
                <div className="bg-sky-50/50 p-4 border border-[#00BFFF]/20 rounded mb-1">
                  <h3 className="text-xs font-black uppercase text-[#00BFFF] tracking-wider flex items-center gap-2">
                    <Layers className="w-4 h-4 text-[#8B0000]" /> Déblayage mécanique LHD (Secteurs de Fond)
                  </h3>
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mt-1">
                    Saisie globale des volumes et fluides consommés par les chargeuses souterraines sur les 3 postes de rotation.
                  </p>
                </div>

                {['Poste 1', 'Poste 2', 'Poste 3'].map((shiftName) => {
                  const { deblayageRows } = getPostState(shiftName);

                  return (
                    <div key={shiftName} className="border border-slate-200 bg-white p-5 rounded-lg shadow-sm space-y-4">
                      {/* Shift title and Hours bar */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b pb-3 gap-3">
                        <div className="flex items-center gap-2">
                          <span className="text-lg">
                            {shiftName === 'Poste 1' ? <Sun className="w-5 h-5 text-amber-500" /> : shiftName === 'Poste 2' ? <CloudSun className="w-5 h-5 text-orange-500" /> : <Moon className="w-5 h-5 text-indigo-500" />}
                          </span>
                          <h4 className="text-sm font-black uppercase text-slate-800 tracking-wider">
                            {shiftName === 'Poste 1' ? 'POSTE 1 : MATIN' : shiftName === 'Poste 2' ? 'POSTE 2 : APRÈS-MIDI' : 'POSTE 3 : NUIT'}
                          </h4>
                          <span className="font-mono text-xs font-bold text-slate-400 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded">
                            {shiftName === 'Poste 1' ? '07h00 – 14h00' : shiftName === 'Poste 2' ? '15h00 – 22h00' : '23h00 – 06h00'}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          {structureEditMode && (
                            <button
                              type="button"
                              onClick={() => addDeblayageRow(shiftName)}
                              className="bg-[#00BFFF] hover:bg-[#00BFFF]/95 text-white font-black text-[10px] uppercase px-3 py-1.5 flex items-center gap-1.5 transition-all shadow-sm rounded cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" /> Ajouter une ligne ({shiftName})
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Deblayage details cards */}
                      <div className="space-y-6">
                        {renderDeblayageSectorCards(shiftName, 'Imiter 2', 'border-neutral-300', 'text-neutral-900', 'bg-[#8B0000]')}
                        {renderDeblayageSectorCards(shiftName, 'Imiter 1', 'border-sky-300', 'text-sky-950', 'bg-[#00BFFF]')}
                        {renderDeblayageSectorCards(shiftName, 'Imiter Est', 'border-teal-300', 'text-teal-950', 'bg-teal-600')}
                        
                        {(() => {
                          const otherRows = deblayageRows.filter(r => !sectorOfRow(r));
                          if (otherRows.length === 0) return null;
                          return renderDeblayageSectorCards(shiftName, 'Autres / Non Classés', 'border-slate-300', 'text-slate-900', 'bg-slate-400');
                        })()}

                         {deblayageRows.length === 0 && (
                          <div className="bg-amber-50/50 border border-amber-200 rounded-xl p-6 text-center max-w-xl mx-auto my-4 shadow-xs" id={`empty_deblayage_plan_${shiftName.replace(/\s+/g, '_')}`}>
                            <div className="w-12 h-12 rounded-full bg-amber-100 flex items-center justify-center mx-auto mb-3">
                              <AlertTriangle className="w-6 h-6 text-amber-600" />
                            </div>
                            <h4 className="text-xs font-black uppercase text-amber-900 tracking-wider mb-2">
                              Planification Non Saisie — {shiftName}
                            </h4>
                            <p className="text-[11px] text-amber-800 font-bold leading-relaxed">
                              Aucune planification de déblayage ou de conduite d'engins n'a été enregistrée pour le <span className="underline">{shiftName}</span> à cette date.
                              Veuillez d'abord saisir le chantier, l'engin et le conducteur dans la <span className="underline">Planification</span> pour pouvoir ajouter le réalisé.
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* DAILY CONSOLIDATED SUMMARY TABLE FOR DEBLAYAGE */}
                <div className="mt-8 border border-slate-300 rounded overflow-hidden shadow-sm bg-white p-6 space-y-4">
                  <div className="flex items-center gap-2 border-b pb-3">
                    <TrendingUp className="w-5 h-5 text-[#00BFFF]" />
                    <h3 className="text-sm font-black uppercase text-slate-800 tracking-wider">
                      Récapitulatif du déblayage de la journée — tous postes confondus
                    </h3>
                  </div>
                  
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse border border-slate-200">
                      <thead>
                        <tr className="bg-slate-800 text-white text-[10px] font-black uppercase tracking-wider">
                          <th className="p-3 border border-slate-300 bg-slate-900">Poste</th>
                          <th className="p-3 text-center border border-slate-300 bg-slate-900">Nombre de godets</th>
                          <th className="p-3 text-center border border-slate-300 text-emerald-100 bg-emerald-950/30">Volume estimé</th>
                          <th className="p-3 text-center border border-slate-300 bg-teal-950/40 text-teal-100">Facteur de remplissage (m³/godet)</th>
                        </tr>
                      </thead>
                      <tbody className="text-xs font-bold text-slate-700 divide-y divide-slate-200">
                        {(() => {
                          const shiftsList = [
                            { name: 'Poste 1 (Matin)', rows: p1DeblayageRows },
                            { name: 'Poste 2 (Après-midi)', rows: p2DeblayageRows },
                            { name: 'Poste 3 (Nuit)', rows: p3DeblayageRows },
                          ];

                          const stats = shiftsList.map(s => {
                            const godets = s.rows.reduce((sum, r) => sum + (Number(r.reel?.godets ?? 0)), 0);
                            const godetsPlan = s.rows.reduce((sum, r) => sum + (Number(r.plan?.godets ?? 0)), 0);
                            const volume = s.rows.reduce((sum, r) => sum + (Number(r.reel?.volumeEstimated ?? 0)), 0);
                            const planVols = s.rows.map(r => plannedDeblayageVolume(r.plan));
                            const volumePlanUnknown = planVols.some(v => v === null);
                            const volumePlan = planVols.reduce((sum: number, v) => sum + (v ?? 0), 0);
                            const rawFillFactor = godets > 0 ? (volume / godets) : 0;
                            const fillFactor = godets > 0 && isFinite(rawFillFactor) ? toFixedFr(rawFillFactor, 2) : '—';
                            return { name: s.name, godets, godetsPlan, volume, volumePlan, volumePlanUnknown, fillFactor };
                          });

                          const totalGodets = stats.reduce((sum, d) => sum + d.godets, 0);
                          const totalGodetsPlan = stats.reduce((sum, d) => sum + d.godetsPlan, 0);
                          const totalVolume = stats.reduce((sum, d) => sum + d.volume, 0);
                          const totalVolumePlan = stats.reduce((sum, d) => sum + d.volumePlan, 0);
                          const totalVolumePlanUnknown = stats.some(d => d.volumePlanUnknown);
                          const rawTotalFillFactor = totalGodets > 0 ? (totalVolume / totalGodets) : 0;
                          const totalFillFactor = totalGodets > 0 && isFinite(rawTotalFillFactor) ? toFixedFr(rawTotalFillFactor, 2) : '—';

                          return (
                            <>
                              {stats.map(s => (
                                <tr key={s.name} className="hover:bg-slate-50 transition-colors">
                                  <td className="p-3 font-black text-slate-800 border border-slate-200">{s.name}</td>
                                  <td className="p-3 text-center border border-slate-200 font-mono text-slate-600">
                                    <div className="text-[10px] text-slate-400 font-bold">Planifié : {s.godetsPlan}</div>
                                    <div className="font-extrabold text-slate-900">Réalisé : {s.godets}</div>
                                  </td>
                                  <td className="p-3 text-center border border-slate-200 font-mono text-emerald-800 bg-emerald-50">
                                    <div className="text-[10px] text-emerald-600/70 font-bold">Planifié : {s.volumePlanUnknown ? '—' : `${toFixedFr(s.volumePlan, 1)} m³`}</div>
                                    <div className="font-extrabold text-emerald-950">Réalisé : {toFixedFr(s.volume, 1)} m³</div>
                                  </td>
                                  <td className="p-3 text-center border border-slate-200 font-mono text-teal-800 bg-teal-50/20">{s.fillFactor}</td>
                                </tr>
                              ))}
                              
                              {/* Total row */}
                              <tr className="bg-slate-100 text-[#00BFFF] font-black border-t-2 border-slate-300">
                                <td className="p-3 border border-slate-200 uppercase tracking-widest text-[#00BFFF] text-xs font-black">Total de la journée</td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-black text-xs">
                                  <div className="text-[10px] text-slate-500 font-bold">Planifié : {totalGodetsPlan}</div>
                                  <div className="font-extrabold text-slate-900">Réalisé : {totalGodets}</div>
                                </td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-emerald-950 bg-emerald-100/30 text-xs">
                                  <div className="text-[10px] text-emerald-700 font-bold">Planifié : {totalVolumePlanUnknown ? '—' : `${toFixedFr(totalVolumePlan, 1)} m³`}</div>
                                  <div className="font-extrabold text-emerald-950">Réalisé : {toFixedFr(totalVolume, 1)} m³</div>
                                </td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-teal-950 bg-teal-100/30 text-xs font-black">{totalFillFactor}</td>
                              </tr>
                            </>
                          );
                        })()}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB CONTENT: BOULONNAGE */}
            {activeSheetTab === 'boulonnage' && (
              <div className="space-y-8">
                <div className="bg-amber-50/50 p-4 border border-amber-500/20 rounded mb-1">
                  <h3 className="text-xs font-black uppercase text-amber-700 tracking-wider flex items-center gap-2">
                    <Layers className="w-4 h-4 text-amber-600" /> Travaux annexes
                  </h3>
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mt-1">
                    Boulonnage, soutènement, sondages T28, trous d'ancrage, mises à disposition, relevage et rectification : ce qui a été réellement fait sur les 3 postes.
                  </p>
                </div>

                {['Poste 1', 'Poste 2', 'Poste 3'].map((shiftName) => {
                  const { boulonnageRows } = getPostState(shiftName);

                  return (
                    <div key={shiftName} className="border border-slate-200 bg-white p-5 rounded-lg shadow-sm space-y-4">
                      {/* Shift Title and Hours */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b pb-3 gap-3">
                        <div className="flex items-center gap-2">
                          <span className="text-lg">
                            {shiftName === 'Poste 1' ? <Sun className="w-5 h-5 text-amber-500" /> : shiftName === 'Poste 2' ? <CloudSun className="w-5 h-5 text-orange-500" /> : <Moon className="w-5 h-5 text-indigo-500" />}
                          </span>
                          <h4 className="text-sm font-black uppercase text-slate-800 tracking-wider">
                            {shiftName === 'Poste 1' ? 'POSTE 1 : MATIN' : shiftName === 'Poste 2' ? 'POSTE 2 : APRÈS-MIDI' : 'POSTE 3 : NUIT'}
                          </h4>
                          <span className="font-mono text-xs font-bold text-slate-400 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded">
                            {shiftName === 'Poste 1' ? '07h00 – 14h00' : shiftName === 'Poste 2' ? '15h00 – 22h00' : '23h00 – 06h00'}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          {structureEditMode && (
                            <button
                              type="button"
                              onClick={() => addBoulonnageRow(shiftName)}
                              className="bg-[#00BFFF] hover:bg-[#00BFFF]/95 text-white font-black text-[10px] uppercase px-3 py-1.5 flex items-center gap-1.5 transition-all shadow-sm rounded cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" /> Ajouter une ligne ({shiftName})
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Boulonnage details table */}
                      <div className="overflow-x-auto rounded border border-slate-200 bg-white">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-slate-100 border-b border-slate-300 text-slate-700 font-extrabold uppercase text-[10px] tracking-wider">
                              <th className="p-2 text-[10px] font-black uppercase text-center w-12 border-r border-slate-200 text-slate-500 bg-slate-50 sticky top-0 left-0 z-30">#</th>
                              <th className="p-2 text-[10px] font-black uppercase w-48 border-r border-slate-200 text-slate-700 bg-slate-100 sticky top-0 left-12 z-30 shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">Chantier</th>
                              <th className="p-2 text-[10px] font-black uppercase w-44 border-r border-slate-200 text-slate-700">Type de travail</th>
                              <th className="p-2 text-[10px] font-black uppercase w-48 border-r border-slate-200 text-slate-700">Mineur (Perforateur)</th>
                              <th className="p-2 text-[10px] font-black uppercase w-48 border-r border-slate-200 text-slate-700">Aide-mineur</th>
                              <th className="p-2 text-[10px] font-black uppercase w-40 border-r border-slate-200 text-slate-700">Planifié</th>
                              <th className="p-2 text-[10px] font-black uppercase min-w-[320px] border-r border-slate-200 text-slate-700 bg-emerald-50 text-emerald-950">Réalisé</th>
                              {structureEditMode && <th className="p-2 text-[10px] font-black uppercase text-center w-14 text-slate-700">Action</th>}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-[11px]">
                            {boulonnageRows.map((rowWrapper, idx) => {
                              const row = rowWrapper.reel;
                              const plan = rowWrapper.plan || {} as ExcelBoulonnage;
                              const annexTypeOfRow = readAnnexType(row, [...ANNEX_TYPES, String(row.type || '')]);

                              return (
                                <tr key={rowWrapper.rowId || idx} className="hover:bg-slate-50 transition-colors">
                                  <td className="p-2 font-mono text-slate-400 bg-slate-50 text-center font-bold border-r border-slate-200 sticky left-0 z-20">{idx + 1}</td>
                                  
                                  {/* Chantier */}
                                  <td className="p-2 border-r border-slate-200 sticky left-12 z-20 bg-white shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">
                                    <select onKeyDown={handleKeyDown}
                                      value={row.chantierId || ''}
                                      onChange={e => updateBoulonnageCell(shiftName, idx, 'chantierId', e.target.value)}
                                      className="w-full border border-slate-200 p-1 font-mono text-xs uppercase bg-white text-slate-800"
                                    >
                                      <option value="">-- Choisir le chantier --</option>
                                      {chantiers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                                    </select>
                                  </td>

                                  {/* Type : 6 types officiels + types ajoutés dans l'Administration */}
                                  <td className="p-2 border-r border-slate-200 bg-amber-50/10">
                                    <select onKeyDown={handleKeyDown}
                                      value={annexTypeOfRow}
                                      onChange={e => updateBoulonnageCell(shiftName, idx, 'type', e.target.value)}
                                      className="w-full font-black text-amber-900 border border-slate-200 bg-white p-1 rounded-none text-xs"
                                    >
                                      {(annexTypeList.includes(annexTypeOfRow) ? annexTypeList : [annexTypeOfRow, ...annexTypeList]).map(t => (
                                        <option key={t} value={t}>{t}</option>
                                      ))}
                                    </select>
                                  </td>

                                  {/* Mineur */}
                                  <td className="p-2 border-r border-slate-200">
                                    <EmployeeCell
                                      matricule={row.minerMatricule}
                                      name={row.minerName}
                                      onKeyDown={handleKeyDown}
                                      onChange={(mat) => updateBoulonnageCell(shiftName, idx, 'minerMatricule', mat)}
                                      employees={employees}
                                      placeholder="Mineur..."
                                      plannedMatricule={plan.minerMatricule}
                                    />
                                  </td>

                                  {/* Aide-Mineur */}
                                  <td className="p-2 border-r border-slate-200">
                                    <EmployeeCell
                                      matricule={row.assistantMatricule}
                                      name={row.assistantName}
                                      onKeyDown={handleKeyDown}
                                      onChange={(mat) => updateBoulonnageCell(shiftName, idx, 'assistantMatricule', mat)}
                                      employees={employees}
                                      placeholder="Aide-mineur..."
                                      plannedMatricule={plan.assistantMatricule}
                                    />
                                  </td>

                                  {/* Planifié : détail du plan, en lecture seule */}
                                  <td className="p-2 border-r border-slate-200 text-[10.5px] font-semibold text-slate-500 bg-slate-50/30">
                                    {plan.chantierId ? annexDetailText(plan) : '—'}
                                  </td>

                                  {/* Réalisé : champs propres au type */}
                                  <td className="p-2 border-r border-slate-200 bg-emerald-50/40">
                                    <AnnexRealCell
                                      type={annexTypeOfRow}
                                      row={row}
                                      sondages={(chantiers.find(c => c.id === row.chantierId)?.sondages || []) as ChantierSondage[]}
                                      sondageStatusOf={(sd) => sondageStatus(sd, allProductionDocs.filter(d => isSealedRegister(d) && String(d.date || d.id) !== selectedDate))}
                                      onField={(f, val) => updateBoulonnageCell(shiftName, idx, f as keyof ExcelBoulonnage, val)}
                                      onKeyDown={handleKeyDown}
                                    />
                                  </td>

                                  {/* Action */}
                                  {structureEditMode && (
                                    <td className="p-1 text-center">
                                      <button
                                        type="button"
                                        onClick={() => deleteBoulonnageRow(shiftName, idx)}
                                        className="p-1 text-slate-400 hover:text-red-600 transition-colors"
                                        title="Supprimer la ligne"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </td>
                                  )}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      {boulonnageRows.length === 0 && (
                        <div className="bg-amber-50/50 border border-amber-200 rounded-xl p-6 text-center max-w-xl mx-auto my-4 shadow-xs" id={`empty_boulonnage_plan_${shiftName.replace(/\s+/g, '_')}`}>
                          <div className="w-12 h-12 rounded-full bg-amber-100 flex items-center justify-center mx-auto mb-3">
                            <AlertTriangle className="w-6 h-6 text-amber-600" />
                          </div>
                          <h4 className="text-xs font-black uppercase text-amber-900 tracking-wider mb-2">
                            Planification Non Saisie — {shiftName}
                          </h4>
                          <p className="text-[11px] text-amber-800 font-bold leading-relaxed">
                            Aucun travail annexe n'a été planifié pour le <span className="underline">{shiftName}</span> à cette date.
                            Veuillez d'abord saisir le chantier et l'équipe dans la <span className="underline">Planification</span> pour pouvoir ajouter le réalisé.
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* TAB CONTENT: EXTRACTION */}
            {activeSheetTab === 'extraction' && (
              <div className="space-y-8">
                <div className="bg-amber-50/50 p-4 border border-amber-500/20 rounded mb-1">
                  <h3 className="text-xs font-black uppercase text-[#8B0000] tracking-wider flex items-center gap-2">
                    <Layers className="w-4 h-4 text-[#00BFFF]" /> Extraction - Bure igoudrane N340 imiter est
                  </h3>
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mt-1">
                    Saisie et suivi des wagons de minerai et de stérile extraits par les treuils d'extraction sur chacun des trois postes.
                  </p>
                </div>

                {['Poste 1', 'Poste 2', 'Poste 3'].map((shiftName) => {
                  const { extractionRows } = getPostState(shiftName);

                  return (
                    <div key={shiftName} className="border border-slate-200 bg-white p-5 rounded-lg shadow-sm space-y-4">
                      {/* Shift Title with beautiful styling */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b pb-3 gap-3">
                        <div className="flex items-center gap-2">
                          <span className="text-lg">
                            {shiftName === 'Poste 1' ? <Sun className="w-5 h-5 text-amber-500" /> : shiftName === 'Poste 2' ? <CloudSun className="w-5 h-5 text-orange-500" /> : <Moon className="w-5 h-5 text-indigo-500" />}
                          </span>
                          <h4 className="text-sm font-black uppercase text-slate-800 tracking-wider">
                            {shiftName === 'Poste 1' ? 'POSTE 1 : MATIN' : shiftName === 'Poste 2' ? 'POSTE 2 : APRÈS-MIDI' : 'POSTE 3 : NUIT'}
                          </h4>
                          <span className="font-mono text-xs font-bold text-slate-400 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded">
                            {shiftName === 'Poste 1' ? '07h00 – 14h00' : shiftName === 'Poste 2' ? '15h00 – 22h00' : '23h00 – 06h00'}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          {/* L'extraction n'a qu'une seule ligne par poste : pas de bouton « Ajouter une ligne ». */}
                        </div>
                      </div>

                      {/* Chef de poste read-only pulling from Minage */}
                      {(() => {
                        const { chiefName } = getPostState(shiftName);
                        return (
                          <div className="bg-slate-50 px-4 py-2 border border-slate-200 rounded flex items-center gap-3">
                            <span className="text-[10px] bg-[#8B0000] text-white px-2 py-1 font-black uppercase">
                              Chef de poste — Imiter Est
                            </span>
                            <span className="text-xs font-bold text-slate-800">
                              {chiefName || "(Aucun affecté)"}
                            </span>
                          </div>
                        );
                      })()}

                      {/* Extraction single details card */}
                      <div className="max-w-4xl mx-auto">
                         {(() => {
                          const rowWrapper = extractionRows[0];
                          if (!rowWrapper) {
                            return (
                              <div className="bg-amber-50/50 border border-amber-200 rounded-xl p-6 text-center max-w-xl mx-auto my-4 shadow-xs" id={`empty_extraction_plan_${shiftName.replace(/\s+/g, '_')}`}>
                                <div className="w-12 h-12 rounded-full bg-amber-100 flex items-center justify-center mx-auto mb-3">
                                  <AlertTriangle className="w-6 h-6 text-amber-600" />
                                </div>
                                <h4 className="text-xs font-black uppercase text-amber-900 tracking-wider mb-2">
                                  Planification Non Saisie — {shiftName}
                                </h4>
                                <p className="text-[11px] text-amber-800 font-bold leading-relaxed">
                                  Aucune planification d'extraction (treuil, wagonnage) n'a été enregistrée pour le <span className="underline">{shiftName}</span> à cette date.
                                  Veuillez d'abord planifier l'extraction dans la <span className="underline">Planification</span> pour pouvoir ajouter le réalisé.
                                </p>
                              </div>
                            );
                          }
                          const row = rowWrapper.reel;
                          const plan = rowWrapper.plan || {} as ExcelExtraction;
                          const idx = 0;
                          
                          const freqMin = row.wagonsActual > 0 ? toFixedFr((360 / row.wagonsActual), 1) + ' min' : '—';

                          const pTreuillisteName = getEmployeeName(plan.treuilliste);
                          const rTreuillisteName = getEmployeeName(row.treuilliste);

                          const pEq1Name = getEmployeeName(plan.equipier1);
                          const rEq1Name = getEmployeeName(row.equipier1);

                          const pEq2Name = getEmployeeName(plan.equipier2);
                          const rEq2Name = getEmployeeName(row.equipier2);

                          const pEq3Name = getEmployeeName(plan.equipier3);
                          const rEq3Name = getEmployeeName(row.equipier3);

                          const pEq4Name = getEmployeeName(plan.equipier4);
                          const rEq4Name = getEmployeeName(row.equipier4);

                          const treuillisteMismatch = !!(row.treuilliste && plan.treuilliste && row.treuilliste.trim().toUpperCase() !== plan.treuilliste.trim().toUpperCase());
                          const eq1Mismatch = !!(row.equipier1 && plan.equipier1 && row.equipier1.trim().toUpperCase() !== plan.equipier1.trim().toUpperCase());
                          const eq2Mismatch = !!(row.equipier2 && plan.equipier2 && row.equipier2.trim().toUpperCase() !== plan.equipier2.trim().toUpperCase());
                          const eq3Mismatch = !!(row.equipier3 && plan.equipier3 && row.equipier3.trim().toUpperCase() !== plan.equipier3.trim().toUpperCase());
                          const eq4Mismatch = !!(row.equipier4 && plan.equipier4 && row.equipier4.trim().toUpperCase() !== plan.equipier4.trim().toUpperCase());
                          const hasMismatch = treuillisteMismatch || eq1Mismatch || eq2Mismatch || eq3Mismatch || eq4Mismatch;

                          const wagonsTarget = readWagonsTarget(row.wagonsTarget) ?? wagonsTargetOfRegisterDay;   // case vidée = cible du jour, pas 0
                          const realWagons = row.wagonsActual || 0;
                          const realPct = wagonsTarget > 0 ? (realWagons / wagonsTarget) * 100 : 0;
                          const diffWagonsPct = wagonsTarget > 0 ? ((realWagons - wagonsTarget) / wagonsTarget) * 100 : 0;

                          let speedLabel = "Sous l'objectif";
                          let speedColor = 'bg-rose-50 text-rose-800 border-rose-200';
                          if (wagonsTarget === 0) {
                            if (realWagons === 0) {
                              speedLabel = "Pas d'extraction prévue";
                              speedColor = 'bg-slate-50 text-slate-600 border-slate-200';
                            } else {
                              speedLabel = 'Extraction non planifiée';
                              speedColor = 'bg-emerald-50 text-emerald-800 border-emerald-200';
                            }
                          } else if (diffWagonsPct >= 0) {
                            speedLabel = 'Objectif atteint';
                            speedColor = 'bg-emerald-50 text-emerald-800 border-emerald-200';
                          } else if (diffWagonsPct >= -15) {
                            speedLabel = "Proche de l'objectif";
                            speedColor = 'bg-sky-50 text-sky-800 border-sky-200';
                          }

                          // Cadence et Fréquence sur la même base de 6 h effectives (360 min), donc cadence = 60 / fréquence
                          const cadence = realWagons / 6;

                          return (
                            <div 
                              data-card-container="true"
                              className="bg-[#F5F5F0] border-2 border-[#141414] p-6 shadow-[4px_4px_0px_0px_#141414] hover:shadow-[6px_6px_0px_0px_#141414] transition-all duration-150 flex flex-col space-y-6"
                            >
                              {/* Header */}
                              <div className="border-b-2 border-[#141414] pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div>
                                  <span className="text-[10px] font-black uppercase bg-[#8B0000] text-white px-2 py-1 font-mono tracking-wider">
                                    Poste Unique Consolidé
                                  </span>
                                  <h3 className="text-lg font-black uppercase text-slate-900 mt-1">
                                    Extraction Bure N340 Imiter Est
                                  </h3>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  {hasMismatch && (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-black uppercase bg-amber-100 text-amber-900 border border-amber-300 rounded leading-none select-none animate-pulse" title="La composition réelle diffère de la planification">
                                      <AlertTriangle className="w-3 h-3 inline-block mr-0.5 align-[-2px]" /> Équipe ≠ Plan
                                    </span>
                                  )}
                                  <span className="inline-flex items-center gap-1 text-[10px] font-black bg-emerald-600 text-white px-3 py-1 uppercase border border-[#141414]">
                                    <Layers className="w-3.5 h-3.5 text-white" /> Treuils
                                  </span>
                                </div>
                              </div>

                              {/* Three column Swiss architecture: Plan, Real, Deviations */}
                              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

                                {/* Section 1: PLAN */}
                                <div className="space-y-4 bg-slate-200/50 p-4 border border-[#141414]/30 rounded">
                                  <div className="flex items-center gap-1.5 border-b border-[#141414]/25 pb-1">
                                    <Lock className="w-4 h-4 text-slate-500" />
                                    <h4 className="text-xs font-black uppercase text-slate-700 tracking-wider">
                                      1. Planification
                                    </h4>
                                  </div>

                                  <div className="space-y-3 text-[11px] font-bold text-slate-600">
                                    <div>
                                      <span className="block text-[8px] font-black text-slate-500 uppercase leading-none">Treuilliste prévu</span>
                                      <span className="font-mono text-slate-800 text-xs block truncate mt-0.5" title={pTreuillisteName}>
                                        {plan.treuilliste ? `${pTreuillisteName.split(' (')[0] || '—'} (${plan.treuilliste})` : '(Aucun)'}
                                      </span>
                                    </div>

                                    <div>
                                      <span className="block text-[8px] font-black text-slate-500 uppercase leading-none">Équipe prévue</span>
                                      <ul className="space-y-1 mt-1 font-mono text-slate-800">
                                        <li className="truncate" title={pEq1Name}>{plan.equipier1 ? `• ${pEq1Name.split(' (')[0] || '—'} (${plan.equipier1})` : '• Équipier 1 : (aucun)'}</li>
                                        <li className="truncate" title={pEq2Name}>{plan.equipier2 ? `• ${pEq2Name.split(' (')[0] || '—'} (${plan.equipier2})` : '• Équipier 2 : (aucun)'}</li>
                                        <li className="truncate" title={pEq3Name}>{plan.equipier3 ? `• ${pEq3Name.split(' (')[0] || '—'} (${plan.equipier3})` : '• Équipier 3 : (aucun)'}</li>
                                        <li className="truncate" title={pEq4Name}>{plan.equipier4 ? `• ${pEq4Name.split(' (')[0] || '—'} (${plan.equipier4})` : '• Équipier 4 : (aucun)'}</li>
                                      </ul>
                                    </div>

                                    <div className="pt-2 border-t border-[#141414]/10 grid grid-cols-2 gap-2">
                                      <div>
                                        <span className="block text-[8px] font-black text-slate-500 uppercase leading-none">Objectif wagons</span>
                                        <span className="font-mono text-slate-900 text-xs font-black">{readWagonsTarget(plan.wagonsTarget) ?? wagonsTargetOfRegisterDay} wagons</span>
                                      </div>
                                      <div>
                                        <span className="block text-[8px] font-black text-slate-500 uppercase leading-none">Horaire prévu</span>
                                        <span className="font-mono text-slate-900 text-xs font-black">{plan.startTime || '08:00'} - {plan.endTime || '13:30'}</span>
                                      </div>
                                    </div>
                                  </div>
                                </div>

                                {/* Section 2: REEL */}
                                <div className="space-y-4 bg-white p-4 border-2 border-[#141414] rounded shadow-sm">
                                  <div className="flex items-center gap-1.5 border-b border-[#141414]/25 pb-1">
                                    <Pencil className="w-4 h-4 text-[#00BFFF]" />
                                    <h4 className="text-xs font-black uppercase text-slate-800 tracking-wider">
                                      2. Réalisé (Saisie)
                                    </h4>
                                  </div>

                                  <div className="space-y-3 text-[11px]">
                                    {/* Treuilliste */}
                                    <div>
                                      <label className="block text-[8px] font-black text-slate-500 uppercase leading-none mb-1">
                                        Treuilliste réel
                                      </label>
                                      <EmployeeCell
                                        matricule={row.treuilliste || ''}
                                        name={rTreuillisteName}
                                        onChange={(mat) => updateExtractionCell(shiftName, idx, 'treuilliste', mat)}
                                        employees={employees}
                                        onKeyDown={handleKeyDown}
                                        placeholder="Treuilliste..."
                                        plannedMatricule={plan.treuilliste || (plan as any).treuilliste1 || ''}
                                      />
                                    </div>

                                    {/* Equipiers */}
                                    <div>
                                      <label className="block text-[8px] font-black text-slate-500 uppercase leading-none mb-1">
                                        Équipiers réels (4 personnes)
                                      </label>
                                      <div className="grid grid-cols-1 gap-1.5">
                                        <div>
                                          <EmployeeCell
                                            matricule={row.equipier1 || ''}
                                            name={rEq1Name}
                                            onChange={(mat) => updateExtractionCell(shiftName, idx, 'equipier1', mat)}
                                            onKeyDown={handleKeyDown}
                                            employees={employees}
                                            placeholder="Équipier 1..."
                                            plannedMatricule={plan.equipier1 || ''}
                                          />
                                        </div>

                                        <div>
                                          <EmployeeCell
                                            matricule={row.equipier2 || ''}
                                            name={rEq2Name}
                                            onChange={(mat) => updateExtractionCell(shiftName, idx, 'equipier2', mat)}
                                            onKeyDown={handleKeyDown}
                                            employees={employees}
                                            placeholder="Équipier 2..."
                                            plannedMatricule={plan.equipier2 || ''}
                                          />
                                        </div>

                                        <div>
                                          <EmployeeCell
                                            matricule={row.equipier3 || ''}
                                            name={rEq3Name}
                                            onChange={(mat) => updateExtractionCell(shiftName, idx, 'equipier3', mat)}
                                            onKeyDown={handleKeyDown}
                                            employees={employees}
                                            placeholder="Équipier 3..."
                                            plannedMatricule={plan.equipier3 || ''}
                                          />
                                        </div>

                                        <div>
                                          <EmployeeCell
                                            matricule={row.equipier4 || ''}
                                            name={rEq4Name}
                                            onChange={(mat) => updateExtractionCell(shiftName, idx, 'equipier4', mat)}
                                            onKeyDown={handleKeyDown}
                                            employees={employees}
                                            placeholder="Équipier 4..."
                                            plannedMatricule={plan.equipier4 || ''}
                                          />
                                        </div>
                                      </div>
                                    </div>

                                    {/* Wagons réels (une seule valeur : plus de champ « stérile » séparé) */}
                                    <div className="grid grid-cols-1 gap-2 pt-2 border-t border-[#141414]/10">
                                      <div className="bg-slate-50 border border-slate-200 p-1.5 rounded">
                                        <span className="block text-[8px] font-black text-slate-500 uppercase leading-none">Wagons réels</span>
                                        <input
                                          type="number"
                                          min="0"
                                          value={row.wagonsActual === 0 ? '' : row.wagonsActual}
                                          placeholder="0"
                                          onKeyDown={handleKeyDown}
                                          onChange={e => updateExtractionCell(shiftName, idx, 'wagonsActual', Number(e.target.value))}
                                          className="w-full text-xs font-black text-center text-emerald-950 font-mono outline-none bg-transparent"
                                        />
                                      </div>
                                    </div>

                                    {/* Hours real */}
                                    <div className="grid grid-cols-2 gap-2">
                                      <div className="bg-slate-50 border border-slate-200 p-1.5 rounded">
                                        <span className="block text-[8px] font-black text-slate-500 uppercase leading-none">Début réel</span>
                                        {renderTimeSelect(row.startTime || '', (val) => updateExtractionCell(shiftName, idx, 'startTime', val), handleKeyDown)}
                                      </div>
                                      <div className="bg-slate-50 border border-slate-200 p-1.5 rounded">
                                        <span className="block text-[8px] font-black text-slate-500 uppercase leading-none">Fin réelle</span>
                                        {renderTimeSelect(row.endTime || '', (val) => updateExtractionCell(shiftName, idx, 'endTime', val), handleKeyDown)}
                                      </div>
                                    </div>
                                  </div>
                                </div>

                                {/* Section 3: ECARTS / GAUGES */}
                                <div className="space-y-4 bg-white text-slate-800 p-4 border border-slate-200 rounded shadow-sm flex flex-col justify-between">
                                  <div>
                                    <div className="flex items-center gap-1.5 border-b border-slate-200 pb-1 mb-3">
                                      <Gauge className="w-4 h-4 text-[#00BFFF]" />
                                      <h4 className="text-xs font-black uppercase text-slate-800 tracking-wider">
                                        3. Écarts et cadence
                                      </h4>
                                    </div>

                                    <div className="space-y-4 text-[11px] select-none">
                                      {/* Taux de réalisation gauge */}
                                      <div className="space-y-1.5 font-bold">
                                        <div className="flex justify-between text-slate-500">
                                          <span className="text-[8.5px] font-black uppercase">Réalisation de l'objectif</span>
                                          <span className="font-mono text-slate-900 font-extrabold">{realWagons} / {wagonsTarget} wagons</span>
                                        </div>
                                        <div className="flex items-center justify-between gap-1 mt-1">
                                          <span className="text-[8.5px] text-slate-500 font-black uppercase">Écart / objectif</span>
                                          <span className={`inline-flex px-2 py-0.5 border text-[9.5px] font-black rounded ${speedColor}`}>
                                            {wagonsTarget === 0 ? (realWagons === 0 ? "Pas d'extraction prévue" : `+${realWagons} wagons — ${speedLabel}`) : `${diffWagonsPct > 0 ? '+' : ''}${toFixedFr(diffWagonsPct, 1)} % — ${speedLabel}`}
                                          </span>
                                        </div>
                                        <div className="w-full bg-slate-100 h-2 border border-slate-200 rounded overflow-hidden mt-1">
                                          <div 
                                            className={`h-full transition-all duration-300 ${wagonsTarget === 0 ? (realWagons === 0 ? 'bg-slate-300' : 'bg-emerald-500') : (diffWagonsPct >= 0 ? 'bg-emerald-500' : diffWagonsPct >= -15 ? 'bg-[#00BFFF]' : 'bg-[#8B0000]')}`} 
                                            style={{ width: `${wagonsTarget === 0 ? (realWagons === 0 ? 0 : 100) : Math.min(100, Math.max(0, realPct))}%` }}
                                          ></div>
                                        </div>
                                      </div>

                                      {/* Cadence / Fréquence metrics */}
                                      <div className="grid grid-cols-2 gap-3 pt-2 font-bold">
                                        <div className="bg-slate-50 p-2 rounded border border-slate-200">
                                          <span className="block text-[8.5px] font-black text-slate-500 uppercase">Cadence</span>
                                          <strong className="text-slate-900 text-xs font-black font-mono block mt-0.5">{toFixedFr(cadence, 2)} wagons/h</strong>
                                        </div>
                                        <div className="bg-slate-50 p-2 rounded border border-slate-200">
                                          <span className="block text-[8.5px] font-black text-slate-500 uppercase">Fréquence</span>
                                          <strong className="text-slate-900 text-xs font-black font-mono block mt-0.5">{freqMin}</strong>
                                        </div>
                                      </div>

                                      {/* Warning indicators for mismatch */}
                                      {hasMismatch && (
                                        <div className="bg-amber-50 border border-amber-200 text-amber-900 p-2 rounded text-[10px] leading-relaxed">
                                          L'équipe réelle n'est pas celle de la planification : les absents apparaissent dans « Personnel planifié absent du réalisé », en haut du registre.
                                        </div>
                                      )}
                                    </div>
                                  </div>


                                </div>

                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  );
                })}

                {/* DAILY CONSOLIDATED SUMMARY TABLE FOR EXTRACTION */}
                <div className="mt-8 border border-slate-300 rounded overflow-hidden shadow-sm bg-white p-6 space-y-4">
                  <div className="flex items-center gap-2 border-b pb-3">
                    <TrendingUp className="w-5 h-5 text-[#8B0000]" />
                    <h3 className="text-sm font-black uppercase text-slate-800 tracking-wider">
                      Récapitulatif de l'extraction de la journée — tous postes confondus
                    </h3>
                  </div>
                  
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse border border-slate-200">
                      <thead>
                        <tr className="bg-slate-800 text-white text-[10px] font-black uppercase tracking-wider">
                          <th className="p-3 border border-slate-300 bg-slate-900">Poste</th>
                          <th className="p-3 text-center border border-slate-300 text-emerald-100 bg-emerald-950/30">Wagons chargés</th>
                          <th className="p-3 text-center border border-slate-300 bg-slate-700 font-bold">Objectif du poste</th>
                          <th className="p-3 text-center border border-slate-300 bg-blue-950/30 text-blue-100">Écart / objectif (%)</th>
                        </tr>
                      </thead>
                      <tbody className="text-xs font-bold text-slate-700 divide-y divide-slate-200">
                        {(() => {
                          const shiftsList = [
                            { name: 'Poste 1 (Matin)', rows: p1ExtractionRows },
                            { name: 'Poste 2 (Après-midi)', rows: p2ExtractionRows },
                            { name: 'Poste 3 (Nuit)', rows: p3ExtractionRows },
                          ];

                          const stats = shiftsList.map(s => {
                            const wagons = s.rows.reduce((sum, r) => sum + (Number(r.reel.wagonsActual) || 0), 0);
                            const target = s.rows.reduce((sum, r) => sum + (readWagonsTarget(r.reel.wagonsTarget) ?? wagonsTargetOfRegisterDay), 0);
                            const sterile = s.rows.reduce((sum, r) => sum + (Number(r.reel.sterileBureImiterEst) || 0), 0);
                            const totalWag = wagons + sterile;
                            const rawDiffWagonsPct = target > 0 ? ((wagons - target) / target) * 100 : 0;
                            const diffWagonsPct = isFinite(rawDiffWagonsPct) ? rawDiffWagonsPct : 0;
                            const rawSterilePct = totalWag > 0 ? ((sterile / totalWag) * 100) : 0;
                            const sterilePct = isFinite(rawSterilePct) ? toFixedFr(rawSterilePct, 1) : '0,0';
                            return { name: s.name, wagons, target, sterile, totalWag, diffWagonsPct, sterilePct };
                          });

                          const totalWagons = stats.reduce((sum, e) => sum + e.wagons, 0);
                          const totalTarget = stats.reduce((sum, e) => sum + e.target, 0);
                          const rawTotalDiffWagonsPct = totalTarget > 0 ? ((totalWagons - totalTarget) / totalTarget) * 100 : 0;
                          const totalDiffWagonsPct = isFinite(rawTotalDiffWagonsPct) ? rawTotalDiffWagonsPct : 0;

                          return (
                            <>
                              {stats.map(s => (
                                <tr key={s.name} className="hover:bg-slate-50 transition-colors">
                                  <td className="p-3 font-black text-slate-800 border border-slate-200">{s.name}</td>
                                  <td className="p-3 text-center border border-slate-200 font-mono text-emerald-800 bg-emerald-50">{s.wagons} Wagons</td>
                                  <td className="p-3 text-center border border-slate-200 font-mono">{s.target}</td>
                                  <td className="p-3 text-center border border-slate-200 font-mono">
                                    {s.target === 0 ? (
                                      s.wagons === 0 ? (
                                        <span className="inline-flex px-1.5 py-0.5 border text-[10px] font-bold rounded bg-slate-50 text-slate-500 border-slate-200">
                                          PAS D'EXTRACTION PRÉVUE
                                        </span>
                                      ) : (
                                        <span className="inline-flex px-1.5 py-0.5 border text-[10px] font-bold rounded bg-emerald-50 text-emerald-800 border-emerald-200">
                                          +{s.wagons} Wg (EXTRACTION NON PLANIFIÉE)
                                        </span>
                                      )
                                    ) : (
                                      <span className={`inline-flex px-1.5 py-0.5 border text-[10px] font-bold rounded ${
                                        s.diffWagonsPct >= 0 
                                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200' 
                                          : (s.diffWagonsPct >= -15 ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-rose-50 text-rose-700 border-rose-200')
                                      }`}>
                                        {s.diffWagonsPct > 0 ? '+' : ''}{toFixedFr(s.diffWagonsPct, 1)}%
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              ))}
                              
                              {/* Total row */}
                              <tr className="bg-slate-100 text-[#8B0000] font-black border-t-2 border-slate-300">
                                <td className="p-3 border border-slate-200 uppercase tracking-widest text-[#8B0000] text-xs font-black">Total de la journée</td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-emerald-950 bg-emerald-100/30 text-xs">{totalWagons} Wagons</td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-black text-xs">{totalTarget}</td>
                                <td className="p-3 text-center border border-slate-200 font-mono text-xs font-black">
                                  {totalTarget === 0 ? (
                                    totalWagons === 0 ? (
                                      <span className="inline-flex px-1.5 py-0.5 border text-[10px] font-black rounded bg-slate-50 text-slate-500 border-slate-200">
                                        PAS D'EXTRACTION PRÉVUE
                                      </span>
                                    ) : (
                                      <span className="inline-flex px-1.5 py-0.5 border text-[10px] font-black rounded bg-emerald-50 text-emerald-800 border-emerald-200">
                                        +{totalWagons} Wg (EXTRACTION NON PLANIFIÉE)
                                      </span>
                                    )
                                  ) : (
                                    <span className={`inline-flex px-1.5 py-0.5 border text-[10px] font-black rounded ${
                                      totalDiffWagonsPct >= 0 
                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200' 
                                        : (totalDiffWagonsPct >= -15 ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-rose-50 text-rose-700 border-rose-200')
                                    }`}>
                                      {totalDiffWagonsPct > 0 ? '+' : ''}{toFixedFr(totalDiffWagonsPct, 1)}%
                                    </span>
                                  )}
                                </td>
                              </tr>
                            </>
                          );
                        })()}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB CONTENT: MAINTENANCE */}
            {activeSheetTab === 'maintenance' && (
              <div className="space-y-8">
                <div className="bg-purple-50/50 p-4 border border-purple-500/20 rounded mb-1">
                  <h3 className="text-xs font-black uppercase text-slate-800 tracking-wider flex items-center gap-2">
                    <Wrench className="w-4 h-4 text-[#8B0000]" /> Brigade Mobile de diagnostic/mécanique souterraine
                  </h3>
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mt-1">
                    Saisie des interventions de maintenance préventive et curative effectuées par la brigade mobile souterraine sur l'ensemble des postes.
                  </p>
                </div>

                {/* Synthèse Consolidée Journée — 3 Postes */}
                {(() => {
                  const p1Rows = getPostState('Poste 1').maintenanceRows || [];
                  const p2Rows = getPostState('Poste 2').maintenanceRows || [];
                  const p3Rows = getPostState('Poste 3').maintenanceRows || [];

                  const getHours = (rows: any[]) =>
                    rows.reduce((sum, r) => sum + (Number(r.reel?.hoursSpent) || 0), 0);

                  const getInterventions = (rows: any[]) =>
                    rows.filter(r => (r.reel?.workDescription || r.reel?.agentMatricule || r.workDescription || r.agentMatricule)).length;

                  const formatHours = (val: number) => {
                    const rounded = Math.round(val * 10) / 10;
                    return Number.isInteger(rounded) ? rounded : toFixedFr(rounded, 1);
                  };

                  const p1Hours = getHours(p1Rows);
                  const p2Hours = getHours(p2Rows);
                  const p3Hours = getHours(p3Rows);
                  const totalDayHours = p1Hours + p2Hours + p3Hours;

                  const p1Count = getInterventions(p1Rows);
                  const p2Count = getInterventions(p2Rows);
                  const p3Count = getInterventions(p3Rows);
                  const totalDayInterventions = p1Count + p2Count + p3Count;

                  const allRows = [...p1Rows, ...p2Rows, ...p3Rows];
                  const machineSet = new Set<string>();
                  allRows.forEach(r => {
                    const eng = r.reel?.engineId || r.reel?.engineCode;
                    if (eng && String(eng).trim()) machineSet.add(String(eng).trim());
                  });
                  const machinesList = Array.from(machineSet);

                  return (
                    <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-sm">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 mb-3 border-b border-slate-200 gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700">
                            <Wrench className="w-4 h-4" />
                          </span>
                          <div>
                            <h4 className="text-xs font-black uppercase tracking-wider text-slate-800">
                              Synthèse consolidée de la journée — Brigade technique souterraine
                            </h4>
                            <p className="text-[10px] text-slate-500 font-medium">
                              Cumul des interventions mécaniques, électriques et de chaudronnerie sur les 3 postes
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-mono font-bold bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-1 rounded-md">
                            {formatHours(totalDayHours)} h cumulées / {totalDayInterventions} intervention{totalDayInterventions > 1 ? 's' : ''}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <KpiCard layout="stack" label="Poste 1 (matin)" icon={<Sun className="w-5 h-5" />}
                          value={formatHours(p1Hours)} unit="h" note={`${p1Count} interv.`} />
                        <KpiCard layout="stack" label="Poste 2 (après-midi)" icon={<CloudSun className="w-5 h-5" />}
                          value={formatHours(p2Hours)} unit="h" note={`${p2Count} interv.`} />
                        <KpiCard layout="stack" label="Poste 3 (nuit)" icon={<Moon className="w-5 h-5" />}
                          value={formatHours(p3Hours)} unit="h" note={`${p3Count} interv.`} />
                        <KpiCard layout="stack" label="Total journée" icon={<Star className="w-5 h-5" />}
                          value={formatHours(totalDayHours)} unit="h" note={`${totalDayInterventions} interv.`} />
                      </div>

                      {machinesList.length > 0 && (
                        <div className="mt-3 pt-2.5 border-t border-slate-200 flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="font-bold text-slate-500 uppercase text-[9px] tracking-wider mr-1">
                            Engins entretenus ({machinesList.length}) :
                          </span>
                          {machinesList.map((m, i) => (
                            <span
                              key={i}
                              className="px-2 py-0.5 rounded bg-slate-50 border border-slate-200 text-slate-700 font-mono text-[9.5px] font-bold"
                            >
                              {m}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {['Poste 1', 'Poste 2', 'Poste 3'].map((shiftName) => {
                  const { maintenanceRows } = getPostState(shiftName);

                  return (
                    <div key={shiftName} className="border border-slate-200 bg-white p-5 rounded-lg shadow-sm space-y-4">
                      {/* Shift Title and Hours */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b pb-3 gap-3">
                        <div className="flex items-center gap-2">
                          <span className="text-lg">
                            {shiftName === 'Poste 1' ? <Sun className="w-5 h-5 text-amber-500" /> : shiftName === 'Poste 2' ? <CloudSun className="w-5 h-5 text-orange-500" /> : <Moon className="w-5 h-5 text-indigo-500" />}
                          </span>
                          <h4 className="text-sm font-black uppercase text-slate-800 tracking-wider">
                            {shiftName === 'Poste 1' ? 'POSTE 1 : MATIN' : shiftName === 'Poste 2' ? 'POSTE 2 : APRÈS-MIDI' : 'POSTE 3 : NUIT'}
                          </h4>
                          <span className="font-mono text-xs font-bold text-slate-400 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded">
                            {shiftName === 'Poste 1' ? '07h00 – 14h00' : shiftName === 'Poste 2' ? '15h00 – 22h00' : '23h00 – 06h00'}
                          </span>
                        </div>

                        {structureEditMode && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => addMaintenanceRow(shiftName)}
                              className="bg-[#00BFFF] hover:bg-[#00BFFF]/95 text-white font-black text-[10px] uppercase px-3 py-1.5 flex items-center gap-1.5 transition-all shadow-sm rounded cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" /> Ajouter une ligne ({shiftName})
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Maintenance details table */}
                      <div className="overflow-x-auto rounded border border-slate-200 bg-white">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-slate-100 border-b border-slate-300 text-slate-700 font-extrabold uppercase text-[10px] tracking-wider">
                              <th className="p-2 text-[10px] font-black uppercase text-center w-12 border-r border-slate-200 text-slate-500 bg-slate-50 sticky top-0 left-0 z-30">#</th>
                              <th className="p-2 text-[10px] font-black uppercase w-48 border-r border-slate-200 text-slate-700 bg-slate-100 sticky top-0 left-12 z-30 shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">Rôle prévu</th>
                              <th className="p-2 text-[10px] font-black uppercase w-32 border-r border-slate-200 text-slate-700">Spécialiste (nom / matricule)</th>
                              <th className="p-2 text-[10px] font-black uppercase w-44 border-r border-slate-200 text-slate-700">Nom du spécialiste</th>
                              <th className="p-2 text-[10px] font-black uppercase w-48 border-r border-slate-200 text-slate-700">Engin concerné</th>
                              <th className="p-2 text-[10px] font-black uppercase w-20 border-r border-slate-200 text-center text-slate-700">Durée (h)</th>
                              <th className="p-2 text-[10px] font-black uppercase border-r border-slate-200 text-slate-700">Description : diagnostic / remise en route</th>
                              {structureEditMode && <th className="p-2 text-[10px] font-black uppercase text-center w-14 text-slate-700">Action</th>}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-[11px]">
                            {maintenanceRows.map((rowWrapper, idx) => {
                              const row = rowWrapper.reel;
                              const agentValName = getEmployeeName(row.agentMatricule);

                              return (
                                <tr key={rowWrapper.rowId || idx} className="hover:bg-slate-50 transition-colors">
                                  <td className="p-2 font-mono text-slate-400 bg-slate-50 text-center font-bold border-r border-slate-200 sticky left-0 z-20">{idx + 1}</td>
                                  <td className="p-2 border-r border-slate-200 bg-[#faf5ff] sticky left-12 z-20 shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">
                                    {(() => {
                                      // Le rôle vient de la planification (ex. « MÉCANICIEN 1 », « ÉLECTRICIEN »).
                                      // On garde TOUJOURS la valeur planifiée sélectionnée : on l'ajoute comme
                                      // option si elle ne fait pas déjà partie des rôles standard, pour qu'elle
                                      // s'affiche au lieu de retomber sur « Choisir Rôle ».
                                      const current = row.roleLabel || '';
                                      const baseOptions = ['MÉCANICIEN', 'CHAUDRONNIER', 'ÉLECTRICIEN'];
                                      const options = current && !baseOptions.includes(current)
                                        ? [current, ...baseOptions]
                                        : baseOptions;
                                      return (
                                        <select onKeyDown={handleKeyDown}
                                          value={current}
                                          onChange={e => updateMaintenanceCell(shiftName, idx, 'roleLabel', e.target.value)}
                                          className="w-full font-black text-purple-900 border border-slate-200 bg-white p-1 rounded-none text-xs text-slate-700"
                                        >
                                          {!current && <option value="">-- Choisir le rôle --</option>}
                                          {options.map(opt => (
                                            <option key={opt} value={opt}>{opt}</option>
                                          ))}
                                        </select>
                                      );
                                    })()}
                                  </td>
                                  <td className="p-2 border-r border-slate-200">
                                    <EmployeeCell
                                      matricule={row.agentMatricule}
                                      name={row.agentName}
                                      onKeyDown={handleKeyDown}
                                      onChange={(mat) => updateMaintenanceCell(shiftName, idx, 'agentMatricule', mat)}
                                      employees={employees}
                                      placeholder="Spécialiste..."
                                      plannedMatricule={rowWrapper.plan?.agentMatricule || ''}
                                    />
                                  </td>
                                  <td className="p-2 border-r border-slate-200 text-xs text-slate-500 font-bold bg-slate-50/30">
                                    {agentValName ? agentValName.replace(/\s*\(([^()]*)\)\s*$/, '') : '—'}
                                  </td>
                                  <td className="p-2 border-r border-slate-200">
                                    <select onKeyDown={handleKeyDown}
                                      value={row.engineId || row.engineCode || ''}
                                      onChange={e => updateMaintenanceCell(shiftName, idx, 'engineId', e.target.value)}
                                      className="w-full border border-slate-200 p-1 font-mono text-xs"
                                    >
                                      <option value="">(Aucun engin repéré)</option>
                                      {platformSettings.engines.map(eng => <option key={eng} value={eng}>{eng}</option>)}
                                    </select>
                                  </td>
                                  <td className="p-2 border-r border-slate-200 text-center font-mono">
                                    <input onKeyDown={handleKeyDown}
                                      type="number"
                                      step="any"
                                      min="0"
                                      value={row.hoursSpent === 0 ? '' : row.hoursSpent}
                                      placeholder="0"
                                      onChange={e => updateMaintenanceCell(shiftName, idx, 'hoursSpent', Number(e.target.value))}
                                      className="w-14 text-center p-1 border border-slate-200 select-all"
                                    />
                                  </td>
                                  <td className="p-2 border-r border-slate-200">
                                    <input onKeyDown={handleKeyDown}
                                      type="text"
                                      placeholder="Vidange de carter moteur, changement tuyauterie hydraulique..."
                                      value={row.workDescription}
                                      onChange={e => updateMaintenanceCell(shiftName, idx, 'workDescription', e.target.value)}
                                      className="w-full border-0 outline-none uppercase bg-transparent text-slate-700"
                                    />
                                  </td>
                                  {structureEditMode && (
                                    <td className="p-1 text-center">
                                      <button
                                        type="button"
                                        onClick={() => deleteMaintenanceRow(shiftName, idx)}
                                        className="p-1 text-slate-400 hover:text-red-600 transition-colors"
                                        title="Supprimer la ligne"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </td>
                                  )}
                                </tr>
                              );
                            })}
                            {maintenanceRows.length === 0 ? (
                              <tr>
                                <td colSpan={structureEditMode ? 8 : 7} className="text-center p-8 bg-amber-50/20 text-amber-900 border border-amber-200">
                                  <div className="flex flex-col items-center justify-center py-4 space-y-2 max-w-md mx-auto">
                                    <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                                    <p className="font-bold text-xs uppercase tracking-wider text-amber-950">Planification Non Saisie — {shiftName}</p>
                                    <p className="text-[10px] text-amber-800 font-bold leading-relaxed">
                                      Aucune planification de brigade de maintenance souterraine n'a été enregistrée pour le <span className="underline">{shiftName}</span> à cette date.
                                      Veuillez d'abord planifier l'équipe de maintenance dans la <span className="underline">Planification</span> pour pouvoir enregistrer son réalisé.
                                    </p>
                                  </div>
                                </td>
                              </tr>
                            ) : (
                              <>
                                {/* Totals Row */}
                                {(() => {
                                  const totalHours = maintenanceRows.reduce(
                                    (sum, r) => sum + (Number(r.reel?.hoursSpent) || 0),
                                    0
                                  );
                                  const interventionsCount = maintenanceRows.filter(
                                    r => (r.reel?.workDescription || r.reel?.agentMatricule)
                                  ).length;
                                  const roundedTotal = Math.round(totalHours * 10) / 10;
                                  const formattedTotal = Number.isInteger(roundedTotal) ? roundedTotal : toFixedFr(roundedTotal, 1);

                                  return (
                                    <>
                                      <tr className="bg-slate-50 text-slate-800 font-extrabold text-[11px] border-t-2 border-slate-300">
                                        <td colSpan={5} className="p-3 uppercase text-right tracking-wider text-slate-600 font-black">Totaux de Poste (Maintenance - {shiftName})</td>
                                        
                                        {/* Durée (h) */}
                                        <td className="p-3 text-center bg-purple-50 text-purple-900 font-mono font-black border-r border-slate-200">
                                          {formattedTotal} h
                                        </td>
                                        
                                        {/* Description & Action */}
                                        <td colSpan={structureEditMode ? 2 : 1} className="p-3"></td>
                                      </tr>

                                      <tr className="bg-slate-100 text-slate-800 font-black text-[11px] border-t border-slate-300">
                                        <td colSpan={5} className="p-3 text-right text-slate-500 uppercase font-black">Analyse SMI :</td>
                                        <td colSpan={structureEditMode ? 3 : 2} className="p-3 text-center bg-purple-500/10 text-purple-900 tracking-wide uppercase font-black">
                                          <Wrench className="w-4 h-4 inline-block mr-1 align-[-2px]" />Indisponibilité de l'engin : <span className="text-xs font-black font-mono ml-1.5">{formattedTotal} h d'arrêt / {interventionsCount} interventions</span>
                                        </td>
                                      </tr>
                                    </>
                                  );
                                })()}
                              </>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            </fieldset>
          </div>
        </div>

          {/* REALTIME SYSTEM ANOMALIES & AUDITS FOR THE RESPONSIBLES (RED AND AMBER WARNINGS) */}
          {anomalies.length > 0 && (
            <div className="bg-rose-50/40 border border-rose-200/60 p-5 rounded-2xl space-y-3 shadow-xs">
              <h4 className="text-xs font-black text-rose-950 uppercase tracking-widest flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-700 animate-pulse" /> Détecteur d'Incohérences & Anomalies de production en temps réel :
              </h4>
              <ul className="space-y-1.5 text-[11px] font-bold text-slate-700 list-disc list-inside">
                {anomalies.map((an, ind) => (
                  <li key={ind} className={an.level === 'danger' ? 'text-red-700 font-extrabold' : 'text-amber-700'}>
                    {an.msg}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* LOWER FOOTER COMMAND TRAY AND PERSISTENCE CONTROL */}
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
                          ? 'Scellé avant la règle des 48 h : accord de la Direction requis'
                          : unsealWindowOpen
                            ? `Descellement libre jusqu'au ${formatDateTimeFr(unsealWindowEnd)}`
                            : 'Délai de 48 h dépassé : accord de la Direction requis'}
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
        </div>
      ) : (
        /* SOUCHIER / CONSOLIDATED HISTORIC LIST */
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black uppercase text-slate-900 tracking-wider">
                <BookOpen className="w-4 h-4 inline-block mr-1 align-[-2px]" />Archives des registres scellés
              </h3>
              <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider mt-1">
                Registres scellés du mois, selon la période de clôture
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider">Mois :</label>
              <input onKeyDown={handleKeyDown}
                type="month"
                value={archiveMonth}
                onChange={e => setArchiveMonth(e.target.value)}
                className="bg-white border border-slate-200 text-[#8B0000] text-[11px] font-black rounded-xl px-3 py-2 outline-none shadow-sm"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse bg-white">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-slate-700 text-[10px] uppercase font-black">
                  <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 text-left align-middle font-black">Date du cahier</th>
                  <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 text-center align-middle font-black">Métrage planifié</th>
                  <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 text-center align-middle font-black">Métrage arraché</th>
                  <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 text-center align-middle font-black">Déblayage planifié</th>
                  <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 text-center align-middle font-black">Déblayage réalisé</th>
                  <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 text-center align-middle font-black">Wagons planifiés</th>
                  <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 text-center align-middle font-black">Wagons extraits</th>
                  <th colSpan={3} className="px-4 py-2 border-r border-slate-200 text-center bg-amber-50/50 text-amber-900 border-b border-slate-200 font-black">Consommation d'explosifs</th>
                  <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 text-left align-middle font-black">Secrétaire</th>
                  <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 text-left align-middle font-black">Dernier enregistrement</th>
                  <th rowSpan={2} className="px-4 py-3 text-center align-middle font-black">Statut</th>
                </tr>
                <tr className="bg-slate-50 border-b border-slate-100 text-slate-700 text-[9px] uppercase font-black">
                  <th className="px-2 py-1.5 border-r border-slate-200 text-center bg-amber-50/25 text-amber-800 font-black">ANFO</th>
                  <th className="px-2 py-1.5 border-r border-slate-200 text-center bg-amber-50/25 text-amber-800 font-black">Tovex</th>
                  <th className="px-2 py-1.5 border-r border-slate-200 text-center bg-amber-50/25 text-amber-800 font-black">AMORCES</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs font-semibold text-slate-700">
                {archiveRows.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3 font-mono font-black text-slate-900 border-r border-slate-100">{rec.date.split('-').reverse().join('/')}</td>
                    <td className="px-4 py-3 text-center font-mono text-slate-600 border-r border-slate-100">
                      {toFixedFr(rec.totalMeteragePlanned, 1)} m
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-black text-emerald-800 bg-emerald-50/15 border-r border-slate-100">
                      {toFixedFr(rec.totalMeterageRealised, 1)} m
                    </td>
                    <td className="px-4 py-3 text-center font-mono text-slate-600 border-r border-slate-100">
                      {toFixedFr(rec.totalDeblayagePlanned, 1)} m³
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-black text-blue-800 bg-blue-50/15 border-r border-slate-100">
                      {toFixedFr(rec.totalDeblayageRealised, 1)} m³
                    </td>
                    <td className="px-4 py-3 text-center font-mono text-slate-600 border-r border-slate-100">
                      {toFixedFr(rec.totalWagonsPlanned, 0)} u
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-black text-sky-800 bg-sky-50/15 border-r border-slate-100">
                      {toFixedFr(rec.totalWagonsRealised, 0)} u
                    </td>
                    <td className="px-3 py-3 text-center font-mono text-amber-800 bg-amber-50/5 border-r border-slate-100">
                      {toFixedFr(rec.totalAnfo, 1)} kg
                    </td>
                    <td className="px-3 py-3 text-center font-mono text-amber-800 bg-amber-50/5 border-r border-slate-100">
                      {toFixedFr(rec.totalTovex, 1)} kg
                    </td>
                    <td className="px-3 py-3 text-center font-mono text-amber-800 bg-amber-50/5 border-r border-slate-100">
                      {toFixedFr(rec.totalAmorces, 0)} u
                    </td>
                    <td className="px-4 py-3 text-slate-800 font-bold border-r border-slate-100">
                      <span className="inline-flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-slate-400" />
                        {rec.secretary || '—'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-500 border-r border-slate-100">
                      {rec.lastUpdated && !isNaN(new Date(rec.lastUpdated).getTime()) ? format(new Date(rec.lastUpdated), 'dd/MM/yyyy HH:mm') : '--'}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-50 border border-emerald-500/20 text-emerald-800 rounded-lg font-extrabold text-[9px] uppercase tracking-wider">
                        <CheckCircle className="w-3.5 h-3.5 text-emerald-600" /> Scellé
                      </span>
                    </td>
                  </tr>
                ))}
                {archiveRows.length === 0 && (
                  <tr>
                    <td colSpan={13} className="text-center py-20 italic text-slate-400 font-bold uppercase tracking-widest font-mono text-[10px]">
                      {sealedRegisterCount === 0
                        ? 'Aucune fiche scellée trouvée dans les registres.'
                        : `Aucune fiche scellée pour le mois ${archiveMonth}.`}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Custom Keyframes Style */}
      <style>{`
        @keyframes shrinkWidth {
          from { transform: scaleX(1); }
          to { transform: scaleX(0); }
        }
      `}</style>
    </div>
  );
};