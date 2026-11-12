import React, { useState, useEffect, useMemo, useRef } from 'react';
import { CountUp } from './Chantiers/CountUp';
import { Plus, MapPin, Layers, Target, X, Upload, ImageIcon, Unlock, Lock, Trash2, AlertCircle, CheckCircle, Search, Edit2, Flame, Clock, TrendingUp, TrendingDown, Calendar, CheckCircle2, AlertTriangle, Maximize2, Printer, ArrowRight, ChevronRight, ChevronLeft, Sparkles, Zap, Download, Copy, ExternalLink, RefreshCw, ArrowUpRight, ArrowDownRight, Lightbulb } from 'lucide-react';
import { collection, query, onSnapshot, addDoc, deleteDoc, doc, updateDoc, deleteField, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useSite } from '../contexts/SiteContext';
import { useAuth } from '../contexts/AuthContext';
import { actorFromAuth, writeAudit } from '../lib/auditTrail';
import { serverIso, serverNow, serverTodayStr } from '../lib/serverClock';
import { ChantierVoleeModal, VoleeRecord } from './TechniqueMiniere/ChantierVoleeModal';
import { ProgressCurve } from './Chantiers/ProgressCurve';
import { SectorDonut } from './Chantiers/SectorDonut';
import bannerExcellenceImg from '../assets/images/Banner excellence.jpg';
import { isNameFallbackAllowed, chantierStartDate, chantierEndDate } from '../lib/chantierProgress';
import { buildFailedBlastRegistry } from '../lib/failedBlasts';
import { fmtNum, fmtKg, fmtTovexKg, toFixedFr } from '../lib/formatNumber';
import { isSealedRegister } from '../lib/registerStatus';
import { isDateInMonthPeriod, getMonthPeriod, previousMonthKey, ClosuresMap } from '../lib/closurePeriods';
import { classifyYield, YIELD_THRESHOLDS, avgPerRound, dominantBar, formatYieldByBarText } from '../lib/yieldClassification';
import { YieldByBar } from '../components/YieldByBar';

interface Chantier {
  id: string;
  name: string;
  sector: string;
  galleryType: '9m2' | '12m2';
  plannedTotalMeterage: number;
  currentMeterage: number;
  durationMonths?: number;
  startDate?: string; // 'YYYY-MM-DD' — début réel des travaux (par défaut : date d'enregistrement)
  monthlyTargets?: Record<string, number>;
  status: 'ouvert' | 'fermé';
  croquisUrl?: string;
  createdAt: string;
  closedAt?: string | null;
}

interface FailedBlast {
  id?: string;
  date: string;
  sector: string;
  post?: string;
  chantierId: string;
  plannedMeterage?: number;
  realMeterage?: number;
  cause?: string;
  subCause?: string;
  correctiveAction?: string;
  comment?: string;
  status?: string;
  siteId?: string;
  chantierName?: string;
}

// Config centralisée des 3 secteurs visuels du site.
// Les valeurs stockées en base ('Bure Imiter Est' / 'Imiter Est' / 'Imiter 2' / 'Imiter 1') ne changent pas —
// on centralise ici uniquement le regroupement et la couleur, pour qu'un secteur ait la même couleur partout.
const SECTOR_CONFIG = [
  { id: 'imiter_est', label: 'Imiter Est', color: '#1E4B76', lightColor: '#3E76A8', matches: (s: string) => s === 'Imiter Est' || s === 'Bure Imiter Est' },
  { id: 'imiter_2', label: 'Imiter 2', color: '#7A2E3E', lightColor: '#A85468', matches: (s: string) => s === 'Imiter 2' },
  { id: 'imiter_1', label: 'Imiter 1', color: '#1F5C48', lightColor: '#4B9179', matches: (s: string) => s === 'Imiter 1' }
] as const;

export const Chantiers: React.FC = () => {
  const { activeSiteId } = useSite();
  const { user: authUser, profile: authProfile } = useAuth();
  const auditActor = () => actorFromAuth(authUser, authProfile);
  const [chantiers, setChantiers] = useState<Chantier[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [loading, setLoading] = useState(false);

  // Production / Registre Journalier integration for Real-Time Rounds Tracking
  const [allProductionDocs, setAllProductionDocs] = useState<any[]>([]);
  const [failedBlasts, setFailedBlasts] = useState<FailedBlast[]>([]);
  const [selectedChantierForVolees, setSelectedChantierForVolees] = useState<Chantier | null>(null);
  const [platformSettings, setPlatformSettings] = useState<any>(null);
  // Règle B : clôtures mensuelles à date variable (settings/closures) — un mois = [clôture(M-1) ; clôture(M) − 1 jour]
  const [closuresMap, setClosuresMap] = useState<ClosuresMap>({});

  // Active Datasets (Données réelles issues de Firestore)
  const activeChantiers = chantiers;
  // Règle de la plateforme : toute analyse ne compte que les registres SCELLÉS (un brouillon ou un modèle d'export du planning
  // n'est pas du réalisé). `allProductionDocs` reste la liste complète, utilisée seulement pour les contrôles de suppression.
  const activeProductionDocs = useMemo(() => allProductionDocs.filter(isSealedRegister), [allProductionDocs]);
  // Volées ratées = celles cochées « V.R » dans les registres scellés de Production
  // + les anciennes déclarations manuelles non doublonnées. Même règle que la page « Volées ratées ».
  const activeFailedBlasts = useMemo<FailedBlast[]>(
    () => buildFailedBlastRegistry({
      productionDocs: allProductionDocs,
      declarations: failedBlasts,
      chantiers,
      advances: platformSettings,
    }).entries.map(e => ({
      id: e.id,
      date: e.date,
      sector: e.sector,
      post: e.post,
      chantierId: e.chantierId,
      chantierName: e.chantierName,
      plannedMeterage: e.plannedMeterage,
      realMeterage: e.realMeterage,
      cause: e.cause,
      comment: e.remarks,
      status: e.status,
    })),
    [allProductionDocs, failedBlasts, chantiers, platformSettings]
  );

  // Cycles : plusieurs chantiers peuvent porter le même nom (travaux successifs). On numérote par ordre de début.
  const cycleInfo = useMemo(() => {
    const groups: Record<string, Chantier[]> = {};
    chantiers.forEach(c => {
      const k = (c.name || '').toUpperCase().trim();
      (groups[k] = groups[k] || []).push(c);
    });
    const info: Record<string, { cycle: number; total: number }> = {};
    Object.values(groups).forEach(list => {
      list.sort((a, b) => (chantierStartDate(a) + (a.createdAt || '')).localeCompare(chantierStartDate(b) + (b.createdAt || '')));
      list.forEach((c, i) => { info[c.id] = { cycle: i + 1, total: list.length }; });
    });
    return info;
  }, [chantiers]);

  // Libellé d'un chantier : « 1143 » ou « 1143 (cycle 2) » quand le nom est partagé
  const chantierLabel = (c: { id: string; name: string }) => {
    const ci = cycleInfo[c.id];
    return ci && ci.total > 1 ? `${c.name} (cycle ${ci.cycle})` : c.name;
  };
  // Période des travaux : « du 12 sept. 2026 au 5 déc. 2026 » / « depuis le … (en cours) »
  const chantierPeriodText = (c: Chantier) => {
    const fmt = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
    const st = chantierStartDate(c);
    if (!st) return '';
    return c.status === 'ouvert' || !c.closedAt ? `Depuis le ${fmt(st)} (en cours)` : `Du ${fmt(st)} au ${fmt(chantierEndDate(c))}`;
  };

  // Time navigation & Month comparison state
  const [selectedMonth, setSelectedMonth] = useState<string>('all'); // 'all' or 'YYYY-MM'
  const [activeTab, setActiveTab] = useState<'dashboard' | 'gestion'>('dashboard');
  const [kpi4Alt, setKpi4Alt] = useState<boolean>(false); // false = Explosif au mètre, true = Taux de réussite
  const [curveYear, setCurveYear] = useState<string>(new Date().getFullYear().toString());
  const [etatChantiersOpen, setEtatChantiersOpen] = useState<'performant' | 'acceptable' | 'faible' | null>(null);
  
  // Executive Drill-Down & Fullscreen State
  const [focusedChantier, setFocusedChantier] = useState<Chantier | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const cockpitRef = useRef<HTMLDivElement>(null);
  
  // Print & PDF Report Modal State
  const [showPrintModal, setShowPrintModal] = useState<boolean>(false);
  
  // Toast Notification state
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Gestion des Chantiers Tab State
  const [previewCroquis, setPreviewCroquis] = useState<{ url: string; name: string; sector: string } | null>(null);
  const [gestionSearch, setGestionSearch] = useState('');
  const [gestionStatus, setGestionStatus] = useState<'all' | 'ouvert' | 'fermé'>('all');
  const [gestionSector, setGestionSector] = useState<string>('all');

  // Form State
  const [formData, setFormData] = useState({
    name: '',
    sector: 'Bure Imiter Est',
    galleryType: '12m2' as '9m2' | '12m2',
    plannedTotalMeterage: 0,
    durationMonths: 0,
    startDate: serverTodayStr(),
    croquisUrl: ''
  });

  // Search & Filtering State
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ouvert' | 'fermé'>('all');
  const [sizeFilter, setSizeFilter] = useState<'all' | '9m2' | '12m2'>('all');
  const [sectorFilter, setSectorFilter] = useState<string>('all');
  const [tableSortBy, setTableSortBy] = useState<'meterage' | 'progress' | 'cadence18' | 'cadence24' | 'name'>('meterage');

  // Edit State
  const [editingChantier, setEditingChantier] = useState<Chantier | null>(null);
  const [editFormData, setEditFormData] = useState({
    name: '',
    sector: 'Bure Imiter Est',
    galleryType: '12m2' as '9m2' | '12m2',
    plannedTotalMeterage: 0,
    durationMonths: 3,
    startDate: '',
    croquisUrl: ''
  });

  // Clôture d'un chantier : on choisit la date effective de clôture (par défaut aujourd'hui)
  const [closingChantier, setClosingChantier] = useState<Chantier | null>(null);
  const [closeDate, setCloseDate] = useState<string>(serverTodayStr());

  const startEditing = (c: Chantier) => {
    setEditingChantier(c);
    setEditFormData({
      name: c.name,
      sector: c.sector,
      galleryType: c.galleryType,
      plannedTotalMeterage: c.plannedTotalMeterage,
      durationMonths: c.durationMonths && c.durationMonths > 0 ? c.durationMonths : 0,
      startDate: chantierStartDate(c),
      croquisUrl: c.croquisUrl || ''
    });
  };

  const handleEditImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      // Stored as base64 inside the chantier document; a Firestore doc is capped at ~1 MB total and
      // base64 inflates size by ~37%, so keep the source file under 700 KB to avoid a failed save.
      if (file.size > 700 * 1024) {
        showToast("Croquis trop lourd. Limite : 700 Ko (pour tenir dans un enregistrement Firestore). Compressez l'image.", "error");
        return;
      }
      
      const reader = new FileReader();
      reader.onloadend = () => {
        setEditFormData(prev => ({ ...prev, croquisUrl: reader.result as string }));
      };
      reader.readAsDataURL(file);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingChantier) return;
    
    if (!editFormData.name.trim()) {
      showToast("Le nom du chantier est requis.", "error");
      return;
    }
    if (!editFormData.plannedTotalMeterage || editFormData.plannedTotalMeterage <= 0) {
      showToast("Veuillez saisir un objectif de métrage valide (supérieur à 0).", "error");
      return;
    }

    const newName = editFormData.name.toUpperCase().trim();
    // Deux chantiers du même site avec le même nom se mélangeraient dans les statistiques (rattachement par nom en secours).
    // Un nom peut être réutilisé (nouveau chantier plus tard, retour sur un ancien chantier) : seul un chantier OUVERT du même nom bloque.
    const nameTaken = editingChantier.status === 'ouvert' &&
      chantiers.some(c => c.id !== editingChantier.id && c.status === 'ouvert' && (c.name || '').toUpperCase().trim() === newName);
    if (nameTaken) {
      showToast(`Un chantier ouvert porte déjà le nom « ${newName} ». Clôturez-le d'abord ou choisissez un autre nom.`, "error");
      return;
    }
    if (!editFormData.startDate) {
      showToast("La date de début des travaux est requise.", "error");
      return;
    }

    // Liste précise des champs réellement modifiés : le message de succès dit ce qui a changé (ou qu'il n'y a rien eu à enregistrer).
    const newPlanned = Number(editFormData.plannedTotalMeterage);
    const newDuration = Number(editFormData.durationMonths) > 0 ? Number(editFormData.durationMonths) : 0;
    const oldDuration = editingChantier.durationMonths && editingChantier.durationMonths > 0 ? editingChantier.durationMonths : 0;
    const changed: string[] = [];
    if (newName !== editingChantier.name) changed.push('nom');
    if (editFormData.sector !== editingChantier.sector) changed.push('secteur');
    if (editFormData.galleryType !== editingChantier.galleryType) changed.push('gabarit');
    if (newPlanned !== Number(editingChantier.plannedTotalMeterage)) changed.push('objectif');
    if (newDuration !== oldDuration) changed.push('durée prévue');
    if (editFormData.startDate !== chantierStartDate(editingChantier)) changed.push('date de début');
    if ((editFormData.croquisUrl || '') !== (editingChantier.croquisUrl || '')) changed.push('croquis');

    if (changed.length === 0) {
      setEditingChantier(null);
      showToast("Aucune modification : les valeurs sont identiques à celles déjà enregistrées.", "error");
      return;
    }

    setLoading(true);
    try {
      await updateDoc(doc(db, 'chantiers', editingChantier.id), {
        name: newName,
        sector: editFormData.sector,
        galleryType: editFormData.galleryType,
        plannedTotalMeterage: newPlanned,
        durationMonths: newDuration > 0 ? newDuration : deleteField(),
        startDate: editFormData.startDate,
        croquisUrl: editFormData.croquisUrl
      });
      setEditingChantier(null);
      showToast(`Chantier mis à jour (${changed.join(', ')}).`, "success");
    } catch (err: any) {
      console.error("Edit chantier error:", err);
      showToast(`Erreur lors de la modification : ${err?.message || err}`, "error");
      handleFirestoreError(err, OperationType.UPDATE, `chantiers/${editingChantier.id}`);
    } finally {
      setLoading(false);
    }
  };

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    // Cancel any pending dismiss so rapid successive toasts don't cut each other short.
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, type });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 4000);
  };

  useEffect(() => {
    const q = query(
      collection(db, 'chantiers'),
      where('siteId', '==', activeSiteId)
    );
    const unsub = onSnapshot(q, (snapshot) => {
      setChantiers(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Chantier)));
    }, (error) => {
      console.error("Firestore loading error:", error);
      showToast("Erreur lors de la synchronisation des données depuis le cloud.", "error");
      handleFirestoreError(error, OperationType.GET, 'chantiers');
    });

    // 2. Subscribe to Production records (from daily reports)
    const qProd = query(collection(db, 'production'));
    const unsubProd = onSnapshot(qProd, (snapshot) => {
      setAllProductionDocs(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    }, (err) => {
      console.warn("Production query warning:", err);
    });

    // 3. Subscribe to Failed Blasts (Tirs ratés / soufflés)
    const qFailed = query(
      collection(db, 'failed_blasts'),
      where('siteId', '==', activeSiteId)
    );
    const unsubFailed = onSnapshot(qFailed, (snapshot) => {
      setFailedBlasts(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as FailedBlast)));
    }, (err) => {
      console.warn("Failed blasts query warning:", err);
    });

    // 4. Subscribe to Platform Settings
    const unsubSettings = onSnapshot(doc(db, 'platform_settings', 'config'), (snap) => {
      if (snap.exists()) {
        setPlatformSettings(snap.data());
      }
    }, (err) => {
      console.warn("Settings query warning:", err);
    });

    // 5. Clôtures mensuelles (Règle B)
    const unsubClosures = onSnapshot(doc(db, 'settings', 'closures'), (snap) => {
      setClosuresMap(snap.exists() ? ((snap.data() || {}) as ClosuresMap) : {});
    }, (err) => {
      console.warn("Closures query warning:", err);
    });

    return () => {
      unsub();
      unsubProd();
      unsubFailed();
      unsubSettings();
      unsubClosures();
    };
  }, [activeSiteId]);

  // Clear the toast timer on unmount to avoid a setState on an unmounted component.
  useEffect(() => {
    return () => { if (toastTimerRef.current) clearTimeout(toastTimerRef.current); };
  }, []);

  // Fullscreen management handler
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      // Toggle fullscreen with 'F' key if not typing in an input
      if ((e.key === 'f' || e.key === 'F') && !['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) {
        e.preventDefault();
        toggleFullscreen();
      }
      // Escape key clears focusedChantier
      if (e.key === 'Escape' && focusedChantier) {
        setFocusedChantier(null);
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [focusedChantier]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        if (cockpitRef.current) {
          await cockpitRef.current.requestFullscreen();
        } else {
          await document.documentElement.requestFullscreen();
        }
      } else {
        await document.exitFullscreen();
      }
    } catch (err) {
      console.warn("Fullscreen toggle failed:", err);
    }
  };

  // Robust print & PDF report generation for the consolidated cockpit
  const buildPrintHTML = () => {
    const periodStr = selectedMonth === 'all' ? 'Historique Global Complet' : formatMonthLabel(selectedMonth);
    const dateStr = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

    return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <title>SMI • Synthèse Exécutive Consolidée des Chantiers Fond - ${periodStr}</title>
  <style>
    @page { size: A4 portrait; margin: 15mm; }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; padding: 24px; color: #0f172a; background: #ffffff; margin: 0; line-height: 1.4; }
    .header { border-bottom: 3px solid #f59e0b; padding-bottom: 12px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: flex-start; }
    .title { font-size: 20px; font-weight: 900; text-transform: uppercase; color: #0f172a; margin: 0; }
    .subtitle { font-size: 11px; color: #64748b; font-weight: 600; margin-top: 4px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 20px; }
    .kpi-card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; background: #f8fafc; }
    .kpi-title { font-size: 9px; font-weight: 800; text-transform: uppercase; color: #64748b; letter-spacing: 0.5px; }
    .kpi-val { font-size: 20px; font-weight: 900; color: #0f172a; margin-top: 3px; }
    .kpi-sub { font-size: 10px; color: #64748b; font-weight: 600; }
    .sector-block { margin-bottom: 22px; page-break-inside: avoid; }
    .sector-header { background: #f8fafc; border: 1px solid #e2e8f0; border-left: 4px solid #f59e0b; border-radius: 6px; padding: 8px 12px; display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 8px; }
    .sector-name { font-size: 13px; font-weight: 900; text-transform: uppercase; color: #0f172a; }
    .sector-stats { font-size: 11px; font-weight: 800; color: #0284c7; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; margin-top: 4px; }
    th { background: #f1f5f9; text-align: left; padding: 7px 8px; font-size: 9px; font-weight: 800; text-transform: uppercase; color: #475569; border-bottom: 2px solid #cbd5e1; }
    td { padding: 7px 8px; border-bottom: 1px solid #e2e8f0; }
    .badge { display: inline-block; padding: 2px 6px; font-size: 8.5px; font-weight: 800; text-transform: uppercase; border-radius: 4px; }
    .badge-active { background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; }
    .badge-closed { background: #fef2f2; color: #b91c1c; border: 1px solid #fecaca; }
    .footer { font-size: 9px; color: #94a3b8; text-align: center; margin-top: 24px; border-top: 1px solid #e2e8f0; padding-top: 10px; }
    @media print {
      body { padding: 0; }
      .no-print { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1 class="title">SMI • Synthèse Exécutive Consolidée — Travaux Fond</h1>
      <div class="subtitle">Période d'analyse : <strong>${periodStr}</strong> • Émis le : ${dateStr}</div>
    </div>
    <div class="no-print" style="display: flex; gap: 8px;">
      <button onclick="window.print()" style="background: #f59e0b; color: #0f172a; border: 1px solid #d97706; padding: 7px 14px; border-radius: 6px; font-weight: 900; cursor: pointer; text-transform: uppercase; font-size: 11px;">Imprimer le Document</button>
    </div>
  </div>

  <div class="kpi-grid">
    <div class="kpi-card">
      <div class="kpi-title">Avancement Global Site</div>
      <div class="kpi-val">${fmtNum(siteMetrics.totalMeterage)} m</div>
      <div class="kpi-sub">sur ${fmtNum(siteMetrics.totalPlanned)} m planifiés (${siteMetrics.progressPercent}%)</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-title">Volées Réalisées</div>
      <div class="kpi-val">${siteMetrics.totalRounds}</div>
      <div class="kpi-sub">${siteMetrics.rounds18m} × 1,8 m &bull; ${siteMetrics.rounds24m} × 2,4 m</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-title">Qualité & Taux de Succès</div>
      <div class="kpi-val" style="color: #047857;">${siteMetrics.successRate}%</div>
      <div class="kpi-sub">${siteMetrics.failedRounds} volée(s) ratée(s)</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-title">Rendement Moyen au Tir</div>
      <div class="kpi-val" style="color: #0284c7; font-size: 15px; line-height: 1.5;">${formatYieldByBarText({ meterage18: siteMetrics.meterage18m, rounds18: siteMetrics.rounds18m, meterage24: siteMetrics.meterage24m, rounds24: siteMetrics.rounds24m }, { sep: '<br>' })}</div>
      <div class="kpi-sub">Ratio ANFO : ${fmtNum(siteMetrics.anfoPerMeter)} kg/m</div>
    </div>
  </div>

  ${['Bure Imiter Est', 'Imiter 2', 'Imiter 1'].map(secName => {
    const secChs = activeChantiers.filter(c => secName === 'Bure Imiter Est' ? (c.sector === 'Bure Imiter Est' || c.sector === 'Imiter Est') : c.sector === secName);
    const secStats = sectorSummaries.find(s => s.key === (secName === 'Bure Imiter Est' ? 'imiter_est' : secName === 'Imiter 2' ? 'imiter_2' : 'imiter_1'));
    return `
      <div class="sector-block">
        <div class="sector-header">
          <span class="sector-name">${secName} (${secChs.length} chantier${secChs.length > 1 ? 's' : ''})</span>
          <span class="sector-stats">${fmtNum(secStats?.totalMeterage || 0)} m / ${fmtNum(secStats?.totalPlanned || 0)} m (${secStats?.progressPercent || 0}%) &bull; ${formatYieldByBarText({ meterage18: secStats?.meterage18m || 0, rounds18: secStats?.rounds18m || 0, meterage24: secStats?.meterage24m || 0, rounds24: secStats?.rounds24m || 0 }, { withCount: false })}</span>
        </div>
        <table>
          <thead>
            <tr>
              <th style="width: 25%;">Chantier</th>
              <th style="width: 10%;">Section</th>
              <th style="width: 12%; text-align: right;">Réalisé</th>
              <th style="width: 12%; text-align: right;">Objectif</th>
              <th style="width: 12%; text-align: right;">% Avancement</th>
              <th style="width: 10%; text-align: center;">Volées</th>
              <th style="width: 10%; text-align: right;">Cadence</th>
              <th style="width: 9%; text-align: center;">Statut</th>
            </tr>
          </thead>
          <tbody>
            ${secChs.map(c => {
              const cs = getChantierMonthBreakdown(c.id, selectedMonth);
              // Métrage réel de la période affichée, même source que les autres colonnes de ce tableau
              const p = c.plannedTotalMeterage > 0 ? Math.round((cs.totalMeterage / c.plannedTotalMeterage) * 100) : 0;
              return `
                <tr>
                  <td><strong>${c.name}</strong></td>
                  <td>${c.galleryType}</td>
                  <td style="text-align: right; font-weight: 800;">${fmtNum(cs.totalMeterage)} m</td>
                  <td style="text-align: right; color: #64748b;">${fmtNum(c.plannedTotalMeterage)} m</td>
                  <td style="text-align: right; font-weight: 900; color: ${p >= 100 ? '#047857' : '#0f172a'};">${p}%</td>
                  <td style="text-align: center;">${cs.totalRounds}</td>
                  <td style="text-align: right; font-weight: 700;">${formatYieldByBarText({ meterage18: cs.meterage18m, rounds18: cs.rounds18m, meterage24: cs.meterage24m, rounds24: cs.rounds24m }, { withCount: false, sep: '<br>' })}</td>
                  <td style="text-align: center;">
                    <span class="badge ${c.status === 'fermé' ? 'badge-closed' : 'badge-active'}">
                      ${c.status === 'fermé' ? 'Clôturé' : 'Actif'}
                    </span>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }).join('')}

  <div class="footer">
    Société Métallurgique d'Imiter • Extraction Fond • Rapport officiel généré automatiquement.
  </div>
</body>
</html>`;
  };

  const handleDownloadReportHtml = () => {
    try {
      const htmlContent = buildPrintHTML();
      const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rapport_chantiers_fond_${selectedMonth === 'all' ? 'global' : selectedMonth}.html`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast("Fichier HTML/PDF téléchargé avec succès !", "success");
    } catch (e) {
      console.error("Download error:", e);
      showToast("Erreur lors de la génération du fichier.", "error");
    }
  };

  const handleOpenReportTab = () => {
    try {
      const htmlContent = buildPrintHTML();
      const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const win = window.open(url, '_blank');
      if (!win) {
        // Popups might be blocked by iframe, fallback to trigger print directly
        window.print();
      } else {
        showToast("Rapport ouvert dans un nouvel onglet.", "success");
      }
    } catch (e) {
      console.error("Open tab error:", e);
      window.print();
    }
  };

  const handleCopySummary = async () => {
    try {
      const periodStr = selectedMonth === 'all' ? 'Historique Global' : formatMonthLabel(selectedMonth);
      let summaryText = `SMI • SYNTHÈSE EXÉCUTIVE FOND (${periodStr})\n`;
      summaryText += `--------------------------------------------------\n`;
      summaryText += `• Avancement Global Site : ${fmtNum(siteMetrics.totalMeterage)} m / ${fmtNum(siteMetrics.totalPlanned)} m (${siteMetrics.progressPercent}%)\n`;
      summaryText += `• Volées Réalisées : ${siteMetrics.totalRounds} (${siteMetrics.rounds18m} × 1,8 m | ${siteMetrics.rounds24m} × 2,4 m)\n`;
      summaryText += `• Taux de Réussite : ${siteMetrics.successRate}% (${siteMetrics.failedRounds} ratées)\n`;
      summaryText += `• Rendement Moyen : ${formatYieldByBarText({ meterage18: siteMetrics.meterage18m, rounds18: siteMetrics.rounds18m, meterage24: siteMetrics.meterage24m, rounds24: siteMetrics.rounds24m })}\n`;
      summaryText += `• Consommation ANFO : ${fmtKg(siteMetrics.totalAnfo)} kg (Ratio : ${fmtNum(siteMetrics.anfoPerMeter)} kg/m)\n\n`;

      sectorSummaries.forEach(s => {
        summaryText += `[${s.label}] : ${fmtNum(s.totalMeterage)} m / ${fmtNum(s.totalPlanned)} m (${s.progressPercent}%) - ${s.totalRounds} volées - ${formatYieldByBarText({ meterage18: s.meterage18m, rounds18: s.rounds18m, meterage24: s.meterage24m, rounds24: s.rounds24m })}\n`;
      });

      await navigator.clipboard.writeText(summaryText);
      showToast("Synthèse copiée dans le presse-papier !", "success");
    } catch (e) {
      showToast("Erreur lors de la copie.", "error");
    }
  };

  // Aggregate volées, mining history and failed blasts per chantier directly from the database
  const getChantierVoleeData = (chantierId: string, plannedTotalMeterage: number) => {
    const records: VoleeRecord[] = [];
    let totalAnfo = 0;
    let totalTovex = 0;
    let totalAmorces = 0;

    const chantierObj = activeChantiers.find(c => c.id === chantierId);
    const cName = chantierObj?.name;

    activeProductionDocs.forEach(prodDoc => {
      const date = prodDoc.date || prodDoc.id?.split('_')?.[1] || '';
      const postes = prodDoc.postes || {};

      ['poste1', 'poste2', 'poste3'].forEach(postKey => {
        const postName = postKey === 'poste1' ? 'Poste 1' : postKey === 'poste2' ? 'Poste 2' : 'Poste 3';
        const minageRows = postes[postKey]?.minage || [];

        minageRows.forEach((row: any, idx: number) => {
          const reel = row.reel || row;
          const plan = row.plan || {};
          const rowChantierId = row.chantierId || reel.chantierId || plan.chantierId;

          const isMatch = rowChantierId === chantierId || (cName && (rowChantierId === cName || row.chantierName === cName || reel.chantierName === cName) && isNameFallbackAllowed(chantierObj, activeChantiers, date, rowChantierId));

          if (isMatch) {
            // Une volée marquée « ratée » dans Production n'est PAS une volée réalisée : 0 volée, 0 m.
            // Elle n'entre ni dans le nombre de volées ni dans les moyennes d'avancement (ses détails/causes sont dans « Explications »).
            const isRatee = reel.volee_ratee === true;
            const rawMeterage = Number(reel.realMeterage !== undefined ? reel.realMeterage : (row.realMeterage || row.meterage || 0)) || 0;
            const rMeterage = isRatee ? 0 : rawMeterage;
            // Une volée n'est « réalisée » que si son métrage réel est > 0 : une ligne planifiée à 0 m n'est pas une volée tirée
            const rRounds = (isRatee || rawMeterage <= 0) ? 0 : (Number(reel.realRounds !== undefined ? reel.realRounds : (row.realRounds || row.plannedRounds || 1)) || 1);
            const bType = (reel.barType || row.barType || plan.barType || (rMeterage >= 2.0 ? '2.4m' : '1.8m')) as '1.8m' | '2.4m';
            
            const anfoVal = Number(reel.anfo !== undefined ? reel.anfo : (row.anfo || 0)) || 0;
            const tovexVal = Number(reel.tovex !== undefined ? reel.tovex : (row.tovex || 0)) || 0;
            const amorcesVal = Number(reel.ammorces !== undefined ? reel.ammorces : (row.ammorces || 0)) || 0;

            const targetAdvance = bType === '2.4m' ? (platformSettings?.advance_24m ?? 2.3) : (platformSettings?.advance_18m ?? 1.7);
            const plannedMeterageVal = Number(plan.meterage) || (Number(plan.plannedRounds) ? Number(plan.plannedRounds) * targetAdvance : 0);

            totalAnfo += anfoVal;
            totalTovex += tovexVal;
            totalAmorces += amorcesVal;

            records.push({
              id: `${prodDoc.id}_${postKey}_${idx}`,
              date,
              shift: postName,
              barType: bType,
              realMeterage: rMeterage,
              realRounds: rRounds,
              plannedMeterage: plannedMeterageVal,
              isRatee,
              minerName: reel.minerName || row.minerName || plan.minerName || 'Mineur Boutefeu',
              chiefName: reel.chiefName || row.chiefName || plan.chiefName || '',
              anfo: anfoVal,
              tovex: tovexVal,
              ammorces: amorcesVal,
              remarks: reel.remarks || row.remarks || plan.remarks || '',
              status: isRatee ? 'Ratée' : (reel.status || row.status || 'Conforme')
            });
          }
        });
      });
    });

    // Sort chronologically newest first
    records.sort((a, b) => b.date.localeCompare(a.date));

    // Déblayage (mucking/loading) — flux séparé du minage, mêmes documents production.
    // Même pattern que ChantierAnalysisPremium.tsx (reel.volumeEstimated / reel.godets).
    const deblayageRecords: { id: string; date: string; volumeEstimated: number; godets: number }[] = [];
    activeProductionDocs.forEach(prodDoc => {
      const date = prodDoc.date || prodDoc.id?.split('_')?.[1] || '';
      const postes = prodDoc.postes || {};
      ['poste1', 'poste2', 'poste3'].forEach(postKey => {
        const deblayageRows = postes[postKey]?.deblayage || [];
        deblayageRows.forEach((row: any, idx: number) => {
          const r = row.reel || row || {};
          const isDebMatch = r.chantierId === chantierId || (cName && (r.chantierId === cName || r.chantierName === cName) && isNameFallbackAllowed(chantierObj, activeChantiers, date, r.chantierId));
          if (isDebMatch) {
            deblayageRecords.push({
              id: `${prodDoc.id}_${postKey}_deb_${idx}`,
              date,
              volumeEstimated: Number(r.volumeEstimated || 0),
              godets: Number(r.godets || 0)
            });
          }
        });
      });
    });

    // Linked Failed Blasts from failed_blasts collection
    const chantierFailedBlasts = activeFailedBlasts.filter(fb => fb.chantierId === chantierId || (cName && (fb.chantierId === cName || (fb as any).chantierName === cName) && isNameFallbackAllowed(chantierObj, activeChantiers, fb.date, fb.chantierId)));
    const failedRounds = chantierFailedBlasts.length;

    const totalRounds = records.reduce((acc, r) => acc + r.realRounds, 0);
    const totalTirsCount = totalRounds + failedRounds;
    const successRate = totalTirsCount > 0 ? Math.round((totalRounds / totalTirsCount) * 100) : 100;

    const records18m = records.filter(r => r.barType === '1.8m');
    const records24m = records.filter(r => r.barType === '2.4m');

    const rounds18m = records18m.reduce((acc, r) => acc + r.realRounds, 0);
    const rounds24m = records24m.reduce((acc, r) => acc + r.realRounds, 0);

    const meterage18m = records18m.reduce((acc, r) => acc + r.realMeterage, 0);
    const meterage24m = records24m.reduce((acc, r) => acc + r.realMeterage, 0);
    const recordedTotalMeterage = meterage18m + meterage24m;

    // Le métrage réalisé est toujours calculé depuis les volées enregistrées, jamais depuis un champ saisi à la main
    const effectiveMeterage = recordedTotalMeterage;

    // Estimation des volées restantes : on s'appuie sur la moyenne de la barre dominante (celle qui a le plus de volées).
    // Les barres 1.8m et 2.4m ne sont JAMAIS mélangées dans une moyenne.
    const dominant = dominantBar(rounds18m, rounds24m);
    const dominantAvg = dominant === '2.4m' ? avgPerRound(meterage24m, rounds24m) : avgPerRound(meterage18m, rounds18m);
    const advanceRateForEstimation = dominantAvg !== null && dominantAvg > 0
      ? dominantAvg
      : (dominant === '2.4m' ? (platformSettings?.advance_24m ?? 2.3) : (platformSettings?.advance_18m ?? 1.7));

    const remainingMeterage = Math.max(0, plannedTotalMeterage - effectiveMeterage);
    const estimatedRoundsLeft = Math.ceil(remainingMeterage / advanceRateForEstimation);

    // Durations and Active Days Calculation
    const uniqueDates = Array.from(new Set(records.map(r => r.date).filter(Boolean)));
    const activeShootingDays = uniqueDates.length;
    const firstBlastDate = records.length > 0 ? records[records.length - 1].date : '';
    const lastBlastDate = records.length > 0 ? records[0].date : '';

    let calendarDaysActive = 0;
    if (firstBlastDate) {
      const startMs = new Date(firstBlastDate).getTime();
      const endMs = lastBlastDate ? new Date(lastBlastDate).getTime() : serverNow();
      calendarDaysActive = Math.max(1, Math.round((endMs - startMs) / (1000 * 60 * 60 * 24)) + 1);
    }

    const dailyAdvance = activeShootingDays > 0 ? (effectiveMeterage / activeShootingDays) : 0;
    const estimatedDaysLeft = dailyAdvance > 0 
      ? Math.ceil(remainingMeterage / dailyAdvance) 
      : Math.ceil(remainingMeterage / 1.7);

    // Estimated completion date (if in progress)
    let estimatedCompletionDate = '';
    if (remainingMeterage > 0 && estimatedDaysLeft > 0) {
      const targetDate = new Date(serverNow());
      targetDate.setDate(targetDate.getDate() + estimatedDaysLeft);
      estimatedCompletionDate = targetDate.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
    }

    return {
      records,
      deblayageRecords,
      failedBlasts: chantierFailedBlasts,
      stats: {
        totalRounds,
        rounds18m,
        rounds24m,
        meterage18m,
        meterage24m,
        totalMeterage: effectiveMeterage,
        totalAnfo,
        totalTovex,
        totalAmorces,
        estimatedRoundsLeft,
        failedRounds,
        totalTirsCount,
        successRate,
        firstBlastDate,
        lastBlastDate,
        activeShootingDays,
        calendarDaysActive,
        dailyAdvance,
        estimatedDaysLeft,
        estimatedCompletionDate
      }
    };
  };

  // Mois (Règle B) auquel appartient une date 'YYYY-MM-DD' : une date de fin de mois calendaire peut
  // appartenir au mois suivant (clôture le 25 → le 25 est le 1er jour du mois suivant).
  const monthKeyOfDate = (date: string): string => {
    const cal = (date || '').substring(0, 7);
    if (cal.length < 7) return cal;
    const [y, m] = cal.split('-').map(Number);
    const nd = new Date(Date.UTC(y, m, 1));
    const next = `${nd.getUTCFullYear()}-${String(nd.getUTCMonth() + 1).padStart(2, '0')}`;
    for (const cand of [cal, previousMonthKey(cal), next]) {
      if (isDateInMonthPeriod(date, cand, closuresMap)) return cand;
    }
    return cal;
  };

  // 1. Extract all distinct months (Règle B) available in production and failed blasts records
  const availableMonths = useMemo(() => {
    const monthSet = new Set<string>();
    activeProductionDocs.forEach(d => {
      const dt = d.date || d.id?.split('_')?.[1] || '';
      if (dt && dt.length >= 7) {
        monthSet.add(monthKeyOfDate(dt)); // format 'YYYY-MM'
      }
    });
    activeFailedBlasts.forEach(fb => {
      if (fb.date && fb.date.length >= 7) {
        monthSet.add(monthKeyOfDate(fb.date));
      }
    });
    const today = serverTodayStr();
    monthSet.add(monthKeyOfDate(today));

    return Array.from(monthSet).sort((a, b) => b.localeCompare(a));
  }, [activeProductionDocs, activeFailedBlasts, closuresMap]);

  const formatMonthLabel = (mKey: string) => {
    if (mKey === 'all') return 'VUE GLOBALE';
    const [year, month] = mKey.split('-');
    if (!year || !month) return mKey;
    const date = new Date(Number(year), Number(month) - 1, 1);
    const label = date.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
    return label.charAt(0).toUpperCase() + label.slice(1);
  };

  // Previous month detection for comparisons
  const previousMonth = useMemo(() => {
    if (selectedMonth === 'all') return null;
    const [yStr, mStr] = selectedMonth.split('-');
    const y = Number(yStr);
    const m = Number(mStr);
    if (!y || !m) return null;
    const prevDate = new Date(y, m - 2, 1);
    const prevYear = prevDate.getFullYear();
    const prevMonthNum = String(prevDate.getMonth() + 1).padStart(2, '0');
    return `${prevYear}-${prevMonthNum}`;
  }, [selectedMonth]);

  // Specific monthly stats helper for a given chantier and selected month
  const getChantierMonthBreakdown = (chantierId: string, monthKey: string) => {
    const fullData = getChantierVoleeData(chantierId, 100);
    
    // Filter records by month if monthKey !== 'all'
    const currentRecords = monthKey === 'all' 
      ? fullData.records 
      : fullData.records.filter(r => isDateInMonthPeriod(r.date, monthKey, closuresMap));

    const currentFailed = monthKey === 'all'
      ? fullData.failedBlasts
      : fullData.failedBlasts.filter(fb => isDateInMonthPeriod(fb.date, monthKey, closuresMap));

    const rounds18m = currentRecords.filter(r => r.barType === '1.8m').reduce((acc, r) => acc + r.realRounds, 0);
    const rounds24m = currentRecords.filter(r => r.barType === '2.4m').reduce((acc, r) => acc + r.realRounds, 0);
    const totalRounds = rounds18m + rounds24m;
    const totalMeterage = currentRecords.reduce((acc, r) => acc + r.realMeterage, 0);
    const failedRounds = currentFailed.length;
    const totalTirs = totalRounds + failedRounds;
    const successRate = totalTirs > 0 ? Math.round((totalRounds / totalTirs) * 100) : 100;
    // Métrage par type de barre : les moyennes se calculent TOUJOURS par barre (1.8m et 2.4m jamais mélangés)
    const meterage18m = currentRecords.filter(r => r.barType === '1.8m').reduce((acc, r) => acc + r.realMeterage, 0);
    const meterage24m = currentRecords.filter(r => r.barType === '2.4m').reduce((acc, r) => acc + r.realMeterage, 0);

    // Explosives totals
    const totalAnfo = currentRecords.reduce((acc, r) => acc + (r.anfo || 0), 0);
    const totalTovex = currentRecords.reduce((acc, r) => acc + (r.tovex || 0), 0);
    const totalAmorces = currentRecords.reduce((acc, r) => acc + (r.ammorces || 0), 0);

    // Métrage planifié pour la période (comparaison intelligente Réalisé vs Planifié)
    const chantierObj = activeChantiers.find(c => c.id === chantierId);
    let plannedMeterage = 0;
    if (monthKey === 'all') {
      plannedMeterage = (chantierObj && Number(chantierObj.plannedTotalMeterage) > 0)
        ? Number(chantierObj.plannedTotalMeterage)
        : currentRecords.reduce((acc, r) => acc + (r.plannedMeterage || 0), 0);
    } else {
      // 1. Somme directe des objectifs journaliers de production sur ce mois
      const sumDailyPlan = currentRecords.reduce((acc, r) => acc + (r.plannedMeterage || 0), 0);
      if (sumDailyPlan > 0) {
        plannedMeterage = sumDailyPlan;
      } else if (chantierObj?.monthlyTargets?.[monthKey] !== undefined) {
        // 2. Objectif mensuel explicite configuré
        plannedMeterage = chantierObj.monthlyTargets[monthKey];
      } else if (chantierObj && Number(chantierObj.plannedTotalMeterage) > 0 && currentRecords.length > 0) {
        // 3. Fallback prorata intelligent basé sur la durée prévisionnelle ou mois actifs
        if (chantierObj.durationMonths && chantierObj.durationMonths > 0) {
          plannedMeterage = Number((chantierObj.plannedTotalMeterage / chantierObj.durationMonths).toFixed(1));
        } else {
          const distinctMonths = new Set(fullData.records.map(r => monthKeyOfDate(r.date))).size;
          plannedMeterage = distinctMonths > 0 
            ? Number((chantierObj.plannedTotalMeterage / distinctMonths).toFixed(1))
            : chantierObj.plannedTotalMeterage;
        }
      } else {
        plannedMeterage = 0;
      }
    }

    // Déblayage — volume en m³ (unité standard de la plateforme, voir EspaceDT.tsx/Analytics.tsx), godets en secondaire
    const currentDeblayage = monthKey === 'all'
      ? fullData.deblayageRecords
      : fullData.deblayageRecords.filter(d => isDateInMonthPeriod(d.date, monthKey, closuresMap));
    const totalVolume = currentDeblayage.reduce((acc, d) => acc + d.volumeEstimated, 0);
    const totalGodets = currentDeblayage.reduce((acc, d) => acc + d.godets, 0);

    return {
      records: currentRecords,
      failedBlasts: currentFailed,
      totalMeterage: Number(totalMeterage.toFixed(1)),
      plannedMeterage: Number(plannedMeterage.toFixed(1)),
      totalRounds,
      rounds18m,
      rounds24m,
      failedRounds,
      totalTirs,
      successRate,
      meterage18m: Number(meterage18m.toFixed(2)),
      meterage24m: Number(meterage24m.toFixed(2)),
      totalAnfo: Number(totalAnfo.toFixed(1)),
      totalTovex,
      totalAmorces,
      totalVolume: Number(totalVolume.toFixed(1)),
      totalGodets
    };
  };

  // Classification forage/minage : la règle vit dans src/lib/yieldClassification.ts (source unique pour toute la plateforme).
  // Ici on garde seulement l'adaptation vers les 3 couleurs utilisées par cette page (vert / orange / rouge).
  const classifyVolee = (realMeterage: number, barType: '1.8m' | '2.4m'): 'green' | 'orange' | 'red' => {
    const level = classifyYield(realMeterage, barType);
    return level === 'performant' ? 'green' : level === 'faible' ? 'red' : 'orange';
  };

  // Couleur de texte d'une moyenne, selon les seuils de SA barre (1.8m et 2.4m ne sont jamais mélangées)
  const yieldColorClass = (avg: number, bar: '1.8m' | '2.4m') => {
    const level = classifyYield(avg, bar);
    return level === 'performant' ? 'text-[#3B8F5C]' : level === 'faible' ? 'text-[#C1633F]' : 'text-[#D97706]';
  };

  // Série pour la future courbe annuelle/journalière : un seul passage sur activeProductionDocs,
  // restreint aux chantiers du site actif (garde anti-fuite inter-site).
  const buildMeterageSeries = (granularity: 'month' | 'day', periodKey: string) => {
    const validChantierIds = new Set(activeChantiers.map(c => c.id));
    const buckets: Record<string, { meterage: number; rounds: number; planned: number; m18: number; r18: number; m24: number; r24: number }> = {};

    activeProductionDocs.forEach(prodDoc => {
      const date: string = prodDoc.date || prodDoc.id?.split('_')?.[1] || '';
      if (!date) return;
      // Règle B : en mode annuel, la date est rangée dans son mois de clôture ; en mode mensuel, on garde les dates de la période du mois.
      const bucketKey = granularity === 'month' ? monthKeyOfDate(date) : date.substring(0, 10);
      if (granularity === 'month' ? !bucketKey.startsWith(periodKey) : !isDateInMonthPeriod(date, periodKey, closuresMap)) return;

      const postes = prodDoc.postes || {};
      ['poste1', 'poste2', 'poste3'].forEach(postKey => {
        const minageRows = postes[postKey]?.minage || [];
        minageRows.forEach((row: any) => {
          const reel = row.reel || row;
          const plan = row.plan || {};
          const rowChantierId = row.chantierId || reel.chantierId || plan.chantierId;
          if (!validChantierIds.has(rowChantierId)) return;

          // Volée marquée « ratée » dans Production : 0 volée, 0 m (mais son métrage planifié reste dans la courbe)
          const isRatee = reel.volee_ratee === true;
          const rawMeterage = Number(reel.realMeterage !== undefined ? reel.realMeterage : (row.realMeterage || row.meterage || 0)) || 0;
          const rMeterage = isRatee ? 0 : rawMeterage;
          const rRounds = (isRatee || rawMeterage <= 0) ? 0 : (Number(reel.realRounds !== undefined ? reel.realRounds : (row.realRounds || row.plannedRounds || 1)) || 1);
          const bType = (reel.barType || row.barType || plan.barType || (rMeterage >= 2.0 ? '2.4m' : '1.8m')) as '1.8m' | '2.4m';
          const targetAdvance = bType === '2.4m' ? (platformSettings?.advance_24m ?? 2.3) : (platformSettings?.advance_18m ?? 1.7);
          const plannedVal = Number(plan.meterage) || (Number(plan.plannedRounds) ? Number(plan.plannedRounds) * targetAdvance : 0);

          if (!buckets[bucketKey]) buckets[bucketKey] = { meterage: 0, rounds: 0, planned: 0, m18: 0, r18: 0, m24: 0, r24: 0 };
          buckets[bucketKey].meterage += rMeterage;
          buckets[bucketKey].rounds += rRounds;
          buckets[bucketKey].planned += plannedVal;
          if (bType === '2.4m') {
            buckets[bucketKey].m24 += rMeterage;
            buckets[bucketKey].r24 += rRounds;
          } else {
            buckets[bucketKey].m18 += rMeterage;
            buckets[bucketKey].r18 += rRounds;
          }
        });
      });
    });

    if (granularity === 'month') {
      return Array.from({ length: 12 }, (_, i) => {
        const key = `${periodKey}-${String(i + 1).padStart(2, '0')}`;
        const b = buckets[key] || { meterage: 0, rounds: 0, planned: 0, m18: 0, r18: 0, m24: 0, r24: 0 };
        const label = new Date(Number(periodKey), i, 1).toLocaleDateString('fr-FR', { month: 'short' });
        return {
          key,
          label: label.charAt(0).toUpperCase() + label.slice(1),
          meterage: Number(b.meterage.toFixed(1)),
          rounds: b.rounds,
          planned: Number(b.planned.toFixed(1)),
          meterage18: Number(b.m18.toFixed(2)),
          rounds18: b.r18,
          meterage24: Number(b.m24.toFixed(2)),
          rounds24: b.r24
        };
      });
    }

    // Mode mensuel : TOUS les jours de la PÉRIODE du mois (Règle B : de la clôture précédente à la veille de la clôture)
    // sont affichés, y compris ceux sans production (0 m) — l'axe du bas est stable et lisible.
    const period = getMonthPeriod(periodKey, closuresMap);
    const days: string[] = [];
    {
      const cur = new Date(period.start + 'T12:00:00Z');
      const endD = new Date(period.end + 'T12:00:00Z');
      while (cur <= endD && days.length < 62) {
        days.push(cur.toISOString().substring(0, 10));
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
    }
    return days.map(key => {
      const b = buckets[key] || { meterage: 0, rounds: 0, planned: 0, m18: 0, r18: 0, m24: 0, r24: 0 };
      return {
        key,
        label: key.substring(8, 10),
        meterage: Number(b.meterage.toFixed(1)),
        rounds: b.rounds,
        planned: Number(b.planned.toFixed(1)),
        meterage18: Number(b.m18.toFixed(2)),
        rounds18: b.r18,
        meterage24: Number(b.m24.toFixed(2)),
        rounds24: b.r24
      };
    });
  };

  // Années disponibles pour la future navigation de la courbe (dérivées des vrais mois avec données)
  const availableYears = useMemo(() => {
    const years = new Set<string>();
    availableMonths.forEach(m => years.add(m.substring(0, 4)));
    years.add(new Date().getFullYear().toString());
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [availableMonths]);

  // Operational health indicator helper for chantiers
  const getChantierHealth = (c: Chantier, stats: any) => {
    if (c.status === 'fermé') {
      return {
        level: 'closed' as const,
        label: 'Clôturé',
        badgeClass: 'bg-slate-100 text-slate-600 border-slate-300',
        dotColor: 'bg-slate-400'
      };
    }
    // Cumul réel de toutes les périodes (jamais le champ manuel, jamais le seul mois sélectionné)
    const currentMeterage = getChantierVoleeData(c.id, c.plannedTotalMeterage).stats.totalMeterage || 0;
    const progress = c.plannedTotalMeterage > 0 ? (currentMeterage / c.plannedTotalMeterage) * 100 : 0;
    if (progress >= 100) {
      return {
        level: 'completed' as const,
        label: 'Achevé 100%',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-300',
        dotColor: 'bg-emerald-500'
      };
    }
    if (stats.failedRounds > 0) {
      return {
        level: 'critical' as const,
        label: `${stats.failedRounds} Tir${stats.failedRounds > 1 ? 's' : ''} Raté${stats.failedRounds > 1 ? 's' : ''}`,
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-300',
        dotColor: 'bg-rose-500 animate-pulse'
      };
    }
    const healthAvg18 = avgPerRound(stats.meterage18m || 0, stats.rounds18m || 0);
    const healthAvg24 = avgPerRound(stats.meterage24m || 0, stats.rounds24m || 0);
    const isSlowCadence =
      (healthAvg18 !== null && classifyYield(healthAvg18, '1.8m') === 'faible') ||
      (healthAvg24 !== null && classifyYield(healthAvg24, '2.4m') === 'faible');
    if (isSlowCadence) {
      return {
        level: 'warning' as const,
        label: 'Cadence Lente',
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-300',
        dotColor: 'bg-amber-500'
      };
    }
    return {
      level: 'optimal' as const,
      label: 'Rythme Optimal',
      badgeClass: 'bg-sky-50 text-sky-700 border-sky-300',
      dotColor: 'bg-sky-500'
    };
  };

  // Global Sector Leaderboards and Summaries for the selected period
  const sectorSummaries = useMemo(() => {
    const sectors = [
      { key: 'imiter_est', label: 'Imiter Est & Bure', color: '#00BFFF', filter: (c: Chantier) => c.sector === 'Imiter Est' || c.sector === 'Bure Imiter Est' },
      { key: 'imiter_2', label: 'Imiter 2', color: '#F59E0B', filter: (c: Chantier) => c.sector === 'Imiter 2' },
      { key: 'imiter_1', label: 'Imiter 1', color: '#4B5563', filter: (c: Chantier) => c.sector === 'Imiter 1' }
    ];

    const results = sectors.map(sec => {
      const secChantiers = activeChantiers.filter(sec.filter);
      const totalPlanned = secChantiers.reduce((acc, c) => acc + (Number(c.plannedTotalMeterage) || 0), 0);
      
      let totalMeterage = 0;
      let totalRounds = 0;
      let rounds18m = 0;
      let rounds24m = 0;
      let meterage18m = 0;
      let meterage24m = 0;
      let failedRounds = 0;
      let prevMonthMeterage = 0;
      let totalAnfo = 0;
      let totalTovex = 0;
      let totalAmorces = 0;
      let totalVolume = 0;
      let totalGodets = 0;
      let plannedMeterageMonth = 0;

      secChantiers.forEach(c => {
        const currentStats = getChantierMonthBreakdown(c.id, selectedMonth);
        totalMeterage += currentStats.totalMeterage;
        totalRounds += currentStats.totalRounds;
        rounds18m += currentStats.rounds18m;
        rounds24m += currentStats.rounds24m;
        meterage18m += currentStats.meterage18m;
        meterage24m += currentStats.meterage24m;
        failedRounds += currentStats.failedRounds;
        totalAnfo += currentStats.totalAnfo;
        totalTovex += currentStats.totalTovex;
        totalAmorces += currentStats.totalAmorces;
        totalVolume += currentStats.totalVolume;
        totalGodets += currentStats.totalGodets;
        plannedMeterageMonth += currentStats.plannedMeterage;

        if (previousMonth) {
          const prevStats = getChantierMonthBreakdown(c.id, previousMonth);
          prevMonthMeterage += prevStats.totalMeterage;
        }
      });

      const totalTirs = totalRounds + failedRounds;
      const successRate = totalTirs > 0 ? Math.round((totalRounds / totalTirs) * 100) : 100;
      const effectiveSecPlanned = selectedMonth === 'all' ? totalPlanned : plannedMeterageMonth;
      const progressPercent = effectiveSecPlanned > 0 ? Math.min(100, Math.round((totalMeterage / effectiveSecPlanned) * 100)) : 0;
      const anfoPerMeter = totalMeterage > 0 ? Number((totalAnfo / totalMeterage).toFixed(1)) : 0;
      
      // Month-over-month delta
      const deltaMeterage = previousMonth ? Number((totalMeterage - prevMonthMeterage).toFixed(1)) : 0;
      const deltaPercent = (previousMonth && prevMonthMeterage > 0) 
        ? Math.round(((totalMeterage - prevMonthMeterage) / prevMonthMeterage) * 100) 
        : 0;

      return {
        ...sec,
        chantiersCount: secChantiers.length,
        activeChantiersCount: secChantiers.filter(c => c.status === 'ouvert').length,
        totalPlanned,
        effectivePlanned: Number(effectiveSecPlanned.toFixed(1)),
        totalMeterage: Number(totalMeterage.toFixed(1)),
        plannedMeterageMonth: Number(plannedMeterageMonth.toFixed(1)),
        prevMonthMeterage: Number(prevMonthMeterage.toFixed(1)),
        deltaMeterage,
        deltaPercent,
        progressPercent,
        totalRounds,
        rounds18m,
        rounds24m,
        failedRounds,
        totalTirs,
        successRate,
        meterage18m: Number(meterage18m.toFixed(2)),
        meterage24m: Number(meterage24m.toFixed(2)),
        totalAnfo: Number(totalAnfo.toFixed(1)),
        totalTovex,
        totalAmorces,
        anfoPerMeter,
        totalVolume: Number(totalVolume.toFixed(1)),
        totalGodets
      };
    });

    // Rank sectors by totalMeterage (descending)
    return results.sort((a, b) => b.totalMeterage - a.totalMeterage);
  }, [activeChantiers, selectedMonth, previousMonth, activeProductionDocs, activeFailedBlasts]);

  // Overall Site Metrics across all sectors for the active time period
  const siteMetrics = useMemo(() => {
    let totalPlanned = 0;
    let totalMeterage = 0;
    let plannedMeterageMonth = 0;
    let prevTotalMeterage = 0;
    let rounds18m = 0;
    let rounds24m = 0;
    let meterage18m = 0;
    let meterage24m = 0;
    let failedRounds = 0;
    let totalAnfo = 0;
    let totalTovex = 0;
    let totalAmorces = 0;
    let totalVolume = 0;
    let totalGodets = 0;

    activeChantiers.forEach(c => {
      totalPlanned += Number(c.plannedTotalMeterage) || 0;
      const stats = getChantierMonthBreakdown(c.id, selectedMonth);
      totalMeterage += stats.totalMeterage;
      plannedMeterageMonth += stats.plannedMeterage;
      rounds18m += stats.rounds18m;
      rounds24m += stats.rounds24m;
      meterage18m += stats.meterage18m;
      meterage24m += stats.meterage24m;
      failedRounds += stats.failedRounds;
      totalAnfo += stats.totalAnfo;
      totalTovex += stats.totalTovex;
      totalAmorces += stats.totalAmorces;
      totalVolume += stats.totalVolume;
      totalGodets += stats.totalGodets;

      if (previousMonth) {
        const prevStats = getChantierMonthBreakdown(c.id, previousMonth);
        prevTotalMeterage += prevStats.totalMeterage;
      }
    });

    const totalRounds = rounds18m + rounds24m;
    const totalTirs = totalRounds + failedRounds;
    const successRate = totalTirs > 0 ? Math.round((totalRounds / totalTirs) * 100) : 100;
    const effectivePlanned = selectedMonth === 'all' ? totalPlanned : plannedMeterageMonth;
    const progressPercent = effectivePlanned > 0 ? Math.min(100, Math.round((totalMeterage / effectivePlanned) * 100)) : 0;
    const anfoPerMeter = totalMeterage > 0 ? Number((totalAnfo / totalMeterage).toFixed(1)) : 0;
    const deltaMeterage = previousMonth ? Number((totalMeterage - prevTotalMeterage).toFixed(1)) : 0;
    const deltaPercent = (previousMonth && prevTotalMeterage > 0)
      ? Math.round(((totalMeterage - prevTotalMeterage) / prevTotalMeterage) * 100)
      : 0;

    const leaderSector = sectorSummaries.length > 0 ? sectorSummaries[0] : null;

    return {
      totalPlanned,
      effectivePlanned: Number(effectivePlanned.toFixed(1)),
      totalMeterage: Number(totalMeterage.toFixed(1)),
      plannedMeterageMonth: Number(plannedMeterageMonth.toFixed(1)),
      prevTotalMeterage: Number(prevTotalMeterage.toFixed(1)),
      deltaMeterage,
      deltaPercent,
      progressPercent,
      rounds18m,
      rounds24m,
      totalRounds,
      failedRounds,
      totalTirs,
      successRate,
      meterage18m: Number(meterage18m.toFixed(2)),
      meterage24m: Number(meterage24m.toFixed(2)),
      totalAnfo: Number(totalAnfo.toFixed(1)),
      totalTovex,
      totalAmorces,
      totalVolume: Number(totalVolume.toFixed(1)),
      totalGodets,
      anfoPerMeter,
      leaderSector
    };
  }, [activeChantiers, selectedMonth, previousMonth, sectorSummaries, activeProductionDocs, activeFailedBlasts]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      // Stored as base64 inside the chantier document; a Firestore doc is capped at ~1 MB total and
      // base64 inflates size by ~37%, so keep the source file under 700 KB to avoid a failed save.
      if (file.size > 700 * 1024) {
        showToast("Croquis trop lourd. Limite : 700 Ko (pour tenir dans un enregistrement Firestore). Compressez l'image.", "error");
        return;
      }
      
      const reader = new FileReader();
      reader.onloadend = () => {
        setFormData(prev => ({ ...prev, croquisUrl: reader.result as string }));
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!formData.name.trim()) {
      showToast("Le nom du chantier est requis.", "error");
      return;
    }
    if (!formData.plannedTotalMeterage || formData.plannedTotalMeterage <= 0) {
      showToast("Veuillez saisir un objectif de métrage valide (supérieur à 0).", "error");
      return;
    }

    const createName = formData.name.toUpperCase().trim();
    // Seul un chantier OUVERT du même nom bloque : un chantier fermé/clôturé ne bloque jamais la réutilisation du nom.
    if (chantiers.some(c => c.status === 'ouvert' && (c.name || '').toUpperCase().trim() === createName)) {
      showToast(`Un chantier « ${createName} » est déjà ouvert. Clôturez-le d'abord pour en ouvrir un nouveau du même nom.`, "error");
      return;
    }
    if (!formData.startDate) {
      showToast("La date de début des travaux est requise.", "error");
      return;
    }

    setLoading(true);
    try {
      await addDoc(collection(db, 'chantiers'), {
        name: createName,
        sector: formData.sector,
        siteId: activeSiteId,
        galleryType: formData.galleryType,
        plannedTotalMeterage: Number(formData.plannedTotalMeterage),
        ...(Number(formData.durationMonths) > 0 ? { durationMonths: Number(formData.durationMonths) } : {}),
        currentMeterage: 0,
        status: 'ouvert',
        startDate: formData.startDate,
        croquisUrl: formData.croquisUrl,
        createdAt: serverIso()
      });
      await writeAudit(auditActor(), 'CREATION_CHANTIER', `Chantier « ${createName} » créé (${formData.sector}, ${formData.galleryType}).`);
      
      // Reset form & states
      setFormData({ 
        name: '', 
        sector: 'Bure Imiter Est', 
        galleryType: '12m2', 
        plannedTotalMeterage: 0, 
        durationMonths: 0,
        startDate: serverTodayStr(),
        croquisUrl: '' 
      });
      setShowAdd(false);
      showToast("Le nouveau chantier a été enregistré et ouvert avec succès !", "success");
    } catch (err: any) {
      console.error("Create chantier error:", err);
      showToast(`Erreur lors de l'enregistrement : ${err?.message || err}`, "error");
      handleFirestoreError(err, OperationType.CREATE, 'chantiers');
    } finally {
      setLoading(false);
    }
  };

  // Clic sur le statut : fermé → réouverture directe (si aucun chantier ouvert du même nom) ; ouvert → fenêtre de clôture (choix de la date).
  const toggleStatus = async (id: string, currentStatus: string) => {
    const target = chantiers.find(c => c.id === id);
    if (!target) return;
    if (currentStatus === 'ouvert') {
      setCloseDate(serverTodayStr());
      setClosingChantier(target);
      return;
    }
    // Réouverture : un seul chantier ouvert par nom
    const nm = (target.name || '').toUpperCase().trim();
    if (chantiers.some(c => c.id !== id && c.status === 'ouvert' && (c.name || '').toUpperCase().trim() === nm)) {
      showToast(`Réouverture impossible : un chantier « ${target.name} » est déjà ouvert. Pour un nouveau cycle, créez un nouveau chantier.`, "error");
      return;
    }
    try {
      await updateDoc(doc(db, 'chantiers', id), { status: 'ouvert', closedAt: null });
      await writeAudit(auditActor(), 'REOUVERTURE_CHANTIER', `Chantier « ${target.name} » rouvert.`);
      showToast('Chantier réouvert.', 'success');
    } catch (err: any) {
      console.error(err);
      showToast("Erreur lors de la réouverture du chantier.", "error");
      handleFirestoreError(err, OperationType.UPDATE, `chantiers/${id}`);
    }
  };

  const confirmClose = async () => {
    if (!closingChantier) return;
    const today = serverTodayStr();
    const start = chantierStartDate(closingChantier);
    if (!closeDate) { showToast("Choisissez la date de clôture.", "error"); return; }
    if (closeDate > today) { showToast("La date de clôture ne peut pas être dans le futur.", "error"); return; }
    if (start && closeDate < start) { showToast("La date de clôture ne peut pas précéder la date de début des travaux.", "error"); return; }
    try {
      await updateDoc(doc(db, 'chantiers', closingChantier.id), {
        status: 'fermé',
        // Midi UTC : la date choisie reste la même quel que soit le fuseau d'affichage
        closedAt: `${closeDate}T12:00:00.000Z`
      });
      await writeAudit(auditActor(), 'CLOTURE_CHANTIER', `Chantier « ${closingChantier.name} » clôturé au ${closeDate}.`);
      setClosingChantier(null);
      showToast('Chantier clôturé.', 'success');
    } catch (err: any) {
      console.error(err);
      showToast("Erreur lors de la clôture du chantier.", "error");
      handleFirestoreError(err, OperationType.UPDATE, `chantiers/${closingChantier.id}`);
    }
  };

  // Does any production record or failed blast reference this chantier (by id or name)?
  // Deleting a chantier that has linked data would leave orphan documents (lost traceability).
  const chantierHasLinkedData = (id: string, name?: string): boolean => {
    // Le nom ne compte que s'il est unique : avec des chantiers de même nom (anciens cycles), seul l'identifiant fait foi.
    const nameShared = chantiers.some(c => c.id !== id && (c.name || '').toUpperCase().trim() === (name || '').toUpperCase().trim());
    const nameNorm = nameShared ? '' : (name || '').toUpperCase().trim();
    const matchesChantier = (val: any, altName?: any) =>
      val === id || (!!nameNorm && (String(val || '').toUpperCase().trim() === nameNorm || String(altName || '').toUpperCase().trim() === nameNorm));

    const inProduction = allProductionDocs.some(prodDoc => {
      const postes = prodDoc.postes || {};
      return ['poste1', 'poste2', 'poste3'].some(pk => {
        const rows = postes[pk]?.minage || [];
        return rows.some((row: any) => {
          const reel = row.reel || row; const plan = row.plan || {};
          return matchesChantier(row.chantierId || reel.chantierId || plan.chantierId, row.chantierName || reel.chantierName);
        });
      });
    });
    if (inProduction) return true;

    // Le déblayage référence aussi le chantier : le supprimer laisserait des lignes orphelines.
    const inDeblayage = allProductionDocs.some(prodDoc => {
      const postes = prodDoc.postes || {};
      return ['poste1', 'poste2', 'poste3'].some(pk => {
        const rows = postes[pk]?.deblayage || [];
        return rows.some((row: any) => {
          const r = row.reel || row; const plan = row.plan || {};
          return matchesChantier(row.chantierId || r.chantierId || plan.chantierId, row.chantierName || r.chantierName);
        });
      });
    });
    if (inDeblayage) return true;

    return failedBlasts.some(fb => matchesChantier(fb.chantierId, (fb as any).chantierName));
  };

  const deleteChantier = async (id: string) => {
    const target = chantiers.find(c => c.id === id);

    // Protect traceability: block hard delete when production / failed blasts reference this chantier.
    if (chantierHasLinkedData(id, target?.name)) {
      showToast(
        "Suppression impossible : ce chantier a des données de production ou des volées ratées liées. Fermez-le plutôt (bouton Clôturer) pour préserver l'historique.",
        "error"
      );
      return;
    }

    if (confirm("Supprimer définitivement ce chantier de la plateforme HYDROMINES ?\n\nL'opération sera tracée dans le journal d'audit.")) {
      try {
        await deleteDoc(doc(db, 'chantiers', id));
        await writeAudit(auditActor(), 'SUPPRESSION_CHANTIER', `Chantier « ${target?.name || id} » supprimé définitivement.`, { targetId: id, deletedSnapshot: target ? JSON.parse(JSON.stringify(target)) : null });
        showToast("Le chantier a été définitivement supprimé.", 'success');
      } catch (err: any) {
        console.error(err);
        showToast("Erreur lors de la suppression.", "error");
        handleFirestoreError(err, OperationType.DELETE, `chantiers/${id}`);
      }
    }
  };

  // Custom hierarchical sorting strategy requested by user:
  // 1. Bure Imiter Est (Bure / N340)
  // 2. Imiter Est
  // 3. Imiter 2
  // 4. Imiter 1
  const getSectorWeight = (sectorStr: string, nameStr: string): number => {
    const s = (sectorStr || '').toLowerCase().trim();
    const n = (nameStr || '').toLowerCase().trim();
    
    if (s.includes('bure') || s.includes('n340') || n.includes('bure')) {
      return 1;
    }
    if (s.includes('est') || n.includes('est')) {
      return 2;
    }
    if (s.includes('2') || s.includes('ii')) {
      return 3;
    }
    if (s.includes('1') || s.includes('i')) {
      return 4;
    }
    return 5;
  };

  const sortedChantiers = [...activeChantiers].sort((a, b) => {
    const wA = getSectorWeight(a.sector, a.name);
    const wB = getSectorWeight(b.sector, b.name);
    
    if (wA !== wB) {
      return wA - wB;
    }
    // Secondary sort: alphabetically by name for consistency
    return a.name.localeCompare(b.name);
  });

  const filteredChantiers = sortedChantiers.filter(c => {
    // Search by name or sector
    const matchesSearch = c.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          c.sector.toLowerCase().includes(searchQuery.toLowerCase());
    
    // Filter by status (ouvert/fermé/all)
    const matchesStatus = statusFilter === 'all' || c.status === statusFilter;
    
    // Filter by size
    const matchesSize = sizeFilter === 'all' || c.galleryType === sizeFilter;

    // Filter by sector — centralisé via SECTOR_CONFIG (même règle que partout ailleurs sur la page)
    const matchesSector = sectorFilter === 'all'
      ? true
      : (SECTOR_CONFIG.find(cfg => cfg.id === sectorFilter)?.matches(c.sector) ?? true);
    
    return matchesSearch && matchesStatus && matchesSize && matchesSector;
  });

  // Slide-Over Executive Drill-Down Inspection Drawer
  const renderChantierSlideOver = () => {
    if (!focusedChantier) return null;

    const fullStats = getChantierVoleeData(
      focusedChantier.id,
      focusedChantier.plannedTotalMeterage
    );
    const monthStats = getChantierMonthBreakdown(focusedChantier.id, selectedMonth);
    const activeStats = selectedMonth === 'all' ? {
      totalMeterage: fullStats.stats.totalMeterage,
      totalRounds: fullStats.stats.totalRounds,
      rounds18m: fullStats.stats.rounds18m,
      rounds24m: fullStats.stats.rounds24m,
      failedRounds: fullStats.stats.failedRounds,
      successRate: fullStats.stats.successRate,
      meterage18m: fullStats.stats.meterage18m,
      meterage24m: fullStats.stats.meterage24m,
      totalAnfo: fullStats.stats.totalAnfo,
      totalTovex: fullStats.stats.totalTovex,
      totalAmorces: fullStats.stats.totalAmorces,
    } : {
      totalMeterage: monthStats.totalMeterage,
      totalRounds: monthStats.totalRounds,
      rounds18m: monthStats.rounds18m,
      rounds24m: monthStats.rounds24m,
      failedRounds: monthStats.failedRounds,
      successRate: monthStats.successRate,
      meterage18m: monthStats.meterage18m,
      meterage24m: monthStats.meterage24m,
      totalAnfo: monthStats.totalAnfo,
      totalTovex: monthStats.totalTovex,
      totalAmorces: monthStats.totalAmorces,
    };

    const health = getChantierHealth(focusedChantier, activeStats);
    // Métrage réel cumulé (toutes périodes), calculé en direct depuis les volées — pas depuis
    // currentMeterage qui n'est mis à jour que manuellement. Même correction que l'onglet Gestion (Phase 9).
    const liveTotalMeterage = fullStats.stats.totalMeterage;
    // Objectif absent ou illisible → 0 (jamais « NaN ») : pas de progression ni de projection calculables.
    const focusedPlanned = Number(focusedChantier.plannedTotalMeterage) || 0;
    const progress = focusedPlanned > 0
      ? Math.min(100, Math.round((liveTotalMeterage / focusedPlanned) * 100))
      : 0;
    const remainingMeterage = Math.max(0, focusedPlanned - liveTotalMeterage);
    const slideDominant = dominantBar(activeStats.rounds18m, activeStats.rounds24m);
    const slideDominantAvg = slideDominant === '2.4m'
      ? avgPerRound(activeStats.meterage24m, activeStats.rounds24m)
      : avgPerRound(activeStats.meterage18m, activeStats.rounds18m);
    const estRoundsLeft = slideDominantAvg !== null && slideDominantAvg > 0 ? Math.ceil(remainingMeterage / slideDominantAvg) : 0;
    const anfoPerMeter = activeStats.totalMeterage > 0 ? Number((activeStats.totalAnfo / activeStats.totalMeterage).toFixed(1)) : 0;

    return (
      <div className="fixed inset-0 z-50 overflow-hidden">
        {/* Backdrop overlay with blur */}
        <div
          onClick={() => setFocusedChantier(null)}
          className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm transition-opacity"
        />

        <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
          <aside
            className="w-screen max-w-lg bg-white border-l border-slate-200 shadow-2xl flex flex-col relative z-10"
          >
            {/* Header with Clean White & Amber Executive Accent */}
            <div className="chantiers-flat-card text-slate-900 p-6 border-b-0 relative rounded-none">
              <div className="flex items-start justify-between gap-4 relative">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="chantiers-gold-band text-[#5B4A2A] text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full tracking-wider">
                      Fiche d'Inspection Fond
                    </span>
                    <span className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border ${health.badgeClass}`}>
                      <span className={`w-1.5 h-1.5 rounded-full inline-block mr-1.5 ${health.dotColor}`} />
                      {health.label}
                    </span>
                    {focusedChantier.status === 'fermé' && focusedChantier.closedAt && (
                      <span className="text-[10px] font-bold text-slate-400 ml-2">
                        le {new Date(focusedChantier.closedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </span>
                    )}
                  </div>
                  <h3 className="text-2xl font-black uppercase tracking-tight text-slate-900 flex items-center gap-2 mt-1">
                    <MapPin className="w-6 h-6 text-amber-600 shrink-0" /> {chantierLabel(focusedChantier)}
                  </h3>
                  <p className="text-xs text-[#5B4A2A] font-medium">
                    Secteur : <span className="text-[#C9962E] font-bold">{focusedChantier.sector}</span> • Section : <span className="text-[#2E6FA8] font-bold">{focusedChantier.galleryType === '9m2' ? '9 m²' : '12 m²'}</span>
                  </p>
                </div>

                <button
                  onClick={() => setFocusedChantier(null)}
                  className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 transition-all cursor-pointer border border-slate-200"
                  title="Fermer (Échap)"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {selectedMonth !== 'all' && (
                <div className="mt-3 text-[10px] font-bold text-slate-700 bg-slate-100 px-3 py-1 rounded-lg border border-slate-200 inline-flex items-center gap-1.5">
                  <Calendar className="w-3 h-3 text-amber-600" />
                  Période filtrée : {formatMonthLabel(selectedMonth)}
                </div>
              )}
            </div>

            {/* Scrollable Content Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-slate-50/50">
              {/* Main Progress Metric Card */}
              <div className="chantiers-flat-card p-5 space-y-1">
                <div className="flex items-center justify-between relative">
                  <span className="text-[11px] font-black uppercase tracking-wider text-[#9C8552]">Avancement Cumulé</span>
                  <span className="text-xs font-black text-[#2E6FA8] bg-[#EAF2FA] px-2 py-0.5 rounded-md border border-[#C7DCF0]">
                    {progress}% Objectif
                  </span>
                </div>

                <div className="flex items-center gap-4 relative pt-1">
                  <svg viewBox="0 0 90 90" style={{ width: 78, height: 78 }} className="flex-shrink-0" role="img" aria-label={`Anneau de progression à ${progress} pourcent`}>
                    <circle cx="45" cy="45" r="38" fill="none" stroke="#F1EEE6" strokeWidth="7" />
                    <circle
                      cx="45" cy="45" r="38" fill="none" stroke="#C9962E" strokeWidth="7" strokeLinecap="round"
                      strokeDasharray="238.76"
                      strokeDashoffset={238.76 * (1 - Math.min(100, progress) / 100)}
                      transform="rotate(-90 45 45)"
                    />
                    <text x="45" y="41" textAnchor="middle" style={{ fontSize: 17, fontWeight: 700, fill: '#1B2A44' }}>{progress}%</text>
                    <text x="45" y="55" textAnchor="middle" style={{ fontSize: 8, fill: '#9C8552' }}>objectif</text>
                  </svg>
                  <div>
                    <div className="text-2xl font-black text-[#1B2A44] font-mono">
                      {toFixedFr(liveTotalMeterage, 1)} m
                      <span className="text-sm font-bold text-[#B3A480] ml-1.5">/ {fmtNum(focusedChantier.plannedTotalMeterage)} m</span>
                    </div>
                    <div className="text-xs font-bold text-[#5B4A2A] mt-1">
                      Reste <span className="font-black text-[#C9962E] font-mono">{toFixedFr(remainingMeterage, 1)} m</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* 4 Performance Indicators Grid */}
              <div className="grid grid-cols-2 gap-3">
                {/* Volées & Longueurs */}
                <div className="chantiers-flat-card p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-slate-400">
                    <span className="text-[10px] font-black uppercase tracking-wider">Volées de Tir</span>
                    <Flame className="w-4 h-4 text-amber-500" />
                  </div>
                  <div className="text-2xl font-black text-slate-900 font-mono">
                    {activeStats.totalRounds}
                    <span className="text-xs font-bold text-slate-400 ml-1">tirs</span>
                  </div>
                  <div className="flex items-center gap-2 pt-1 border-t border-slate-100 text-[9.5px] font-black">
                    <span className="text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
                      {activeStats.rounds18m} × 1,8 m
                    </span>
                    <span className="text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                      {activeStats.rounds24m} × 2,4 m
                    </span>
                  </div>
                </div>

                {/* Qualité & Taux de Succès */}
                <div className="chantiers-flat-card p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-slate-400">
                    <span className="text-[10px] font-black uppercase tracking-wider">Taux de Succès</span>
                    <Target className="w-4 h-4 text-emerald-500" />
                  </div>
                  <div className="text-2xl font-black text-emerald-600 font-mono">
                    {activeStats.successRate}%
                  </div>
                  <div className="pt-1 border-t border-slate-100 text-[9.5px]">
                    {activeStats.failedRounds > 0 ? (
                      <span className="text-rose-600 font-black inline-flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        {activeStats.failedRounds} tir{activeStats.failedRounds > 1 ? 's' : ''} raté{activeStats.failedRounds > 1 ? 's' : ''}
                      </span>
                    ) : (
                      <span className="text-emerald-600 font-bold inline-flex items-center gap-1">
                        <CheckCircle className="w-3 h-3" />
                        Zéro ratée
                      </span>
                    )}
                  </div>
                </div>

                {/* Cadence Moyenne */}
                <div className="chantiers-flat-card p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-slate-400">
                    <span className="text-[10px] font-black uppercase tracking-wider">Cadence Rendement</span>
                    <TrendingUp className="w-4 h-4 text-sky-500" />
                  </div>
                  <div className="font-mono">
                    <YieldByBar meterage18={activeStats.meterage18m} rounds18={activeStats.rounds18m} meterage24={activeStats.meterage24m} rounds24={activeStats.rounds24m} size="lg" layout="row" />
                  </div>
                  <div className="text-[9.5px] text-slate-500 pt-1 border-t border-slate-100 font-medium">
                    Moyenne constatée fond
                  </div>
                </div>

                {/* Estimation d'Achèvement */}
                <div className="chantiers-flat-card p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-slate-400">
                    <span className="text-[10px] font-black uppercase tracking-wider">Projection Fin</span>
                    <Clock className="w-4 h-4 text-amber-500" />
                  </div>
                  <div className="text-2xl font-black text-amber-700 font-mono">
                    {progress >= 100 ? '0' : `~${estRoundsLeft}`}
                    <span className="text-xs font-bold text-slate-400 ml-1">volées</span>
                  </div>
                  <div className="text-[9.5px] text-slate-500 pt-1 border-t border-slate-100 font-medium">
                    {progress >= 100 ? 'Chantier achevé' : `Pour forer les ${toFixedFr(remainingMeterage, 1)} m`}
                  </div>
                </div>
              </div>

              {/* Explosives Consumption Card */}
              <div className="chantiers-flat-card p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-amber-500 text-white flex items-center justify-center font-bold shadow-xs">
                      <Zap className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-black uppercase text-slate-900 tracking-wider">Explosifs Consommés</h4>
                      <p className="text-[10px] text-slate-500 font-medium">Registre des tirs pour ce chantier</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-[9px] font-black uppercase text-slate-400 block">Ratio ANFO</span>
                    <span className="text-xs font-black text-amber-800 font-mono">{fmtNum(anfoPerMeter)} kg/m</span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1">
                  <div className="bg-white/90 backdrop-blur-xs p-2.5 rounded-xl border border-amber-200/70 text-center">
                    <span className="text-[8.5px] font-black text-slate-400 uppercase block">ANFO (Nylate)</span>
                    <span className="text-sm font-black text-amber-800 font-mono">{fmtKg(activeStats.totalAnfo)}</span>
                    <span className="text-[9px] font-bold text-slate-400 ml-0.5">kg</span>
                  </div>
                  <div className="bg-white/90 backdrop-blur-xs p-2.5 rounded-xl border border-amber-200/70 text-center">
                    <span className="text-[8.5px] font-black text-slate-400 uppercase block">TOVEX</span>
                    <span className="text-sm font-black text-rose-700 font-mono">{fmtTovexKg(activeStats.totalTovex)}</span>
                    <span className="text-[9px] font-bold text-slate-400 ml-0.5">cart.</span>
                  </div>
                  <div className="bg-white/90 backdrop-blur-xs p-2.5 rounded-xl border border-amber-200/70 text-center">
                    <span className="text-[8.5px] font-black text-slate-400 uppercase block">Détonateurs</span>
                    <span className="text-sm font-black text-slate-800 font-mono">{fmtNum(activeStats.totalAmorces)}</span>
                    <span className="text-[9px] font-bold text-slate-400 ml-0.5">u</span>
                  </div>
                </div>
              </div>

              {/* Optional Croquis Technique */}
              {focusedChantier.croquisUrl && (
                <div className="chantiers-flat-card p-4 space-y-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-[#9C8552] block relative">
                    Croquis Technique de Coupe
                  </span>
                  <div className="rounded-xl overflow-hidden border border-dashed border-[#E4D5A8] max-h-48 flex items-center justify-center bg-[#FCF9F1] relative">
                    <img
                      src={focusedChantier.croquisUrl}
                      alt={`Croquis ${focusedChantier.name}`}
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Actions Footer */}
            <div className="p-5 bg-white border-t border-slate-200 space-y-2">
              <button
                onClick={() => {
                  setSelectedChantierForVolees(focusedChantier);
                }}
                className="w-full bg-gradient-to-r from-[#C9962E] to-[#E0BC6E] hover:from-[#B9862A] hover:to-[#D0AC5E] text-white py-3 px-4 rounded-xl font-black text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-sm border border-[#B9862A] cursor-pointer"
              >
                <Flame className="w-4 h-4 text-slate-950" />
                <span>Ouvrir le Journal Chronologique des Tirs ({fullStats.records.length})</span>
                <ArrowRight className="w-4 h-4 ml-auto text-slate-950" />
              </button>

              <p className="text-center text-[9.5px] font-bold uppercase tracking-wider text-slate-400 pt-1">
                Fiche en lecture seule — modification depuis l'onglet Gestion des Chantiers
              </p>
            </div>
          </aside>
        </div>
      </div>
    );
  };

  const curveSeries = useMemo(
    () => selectedMonth === 'all' ? buildMeterageSeries('month', curveYear) : buildMeterageSeries('day', selectedMonth),
    [selectedMonth, curveYear, activeProductionDocs, activeChantiers, platformSettings, closuresMap]
  );

  // Segments du donut secteur — calcul indépendant, synchronisé sur le filtre temporel
  const sectorDonutSegments = SECTOR_CONFIG.map(cfg => {
    const secChantiers = activeChantiers.filter(c => cfg.matches(c.sector));
    let meterage = 0;
    let planned = 0;
    secChantiers.forEach(c => {
      const s = getChantierMonthBreakdown(c.id, selectedMonth);
      meterage += s.totalMeterage;
      planned += selectedMonth === 'all' ? (Number(c.plannedTotalMeterage) || 0) : s.plannedMeterage;
    });
    return {
      id: cfg.id,
      label: cfg.label,
      color: cfg.color,
      meterage: Number(meterage.toFixed(1)),
      plannedMeterage: Number(planned.toFixed(1)),
      progressPercent: planned > 0 ? Math.min(100, Math.round((meterage / planned) * 100)) : 0
    };
  });

  // Classement performant / faible — basé sur la dernière volée réelle de chaque chantier ouvert pour la période affichée
  const chantiersWithLastVolee = sortedChantiers
    .filter(c => c.status === 'ouvert')
    .map(c => {
      const data = selectedMonth === 'all'
        ? getChantierVoleeData(c.id, c.plannedTotalMeterage)
        : getChantierMonthBreakdown(c.id, selectedMonth);
      // Trouver la dernière volée réelle avec un métrage minier strictement positif (> 0)
      const validRecords = data.records.filter(r => r.realMeterage > 0);
      const last = validRecords[0];
      return last ? { chantier: c, last, classification: classifyVolee(last.realMeterage, last.barType) } : null;
    })
    .filter((x): x is { chantier: Chantier; last: VoleeRecord; classification: 'green' | 'orange' | 'red' } => x !== null);

  const performantChantiers = chantiersWithLastVolee.filter(x => x.classification === 'green');
  const acceptableChantiers = chantiersWithLastVolee.filter(x => x.classification === 'orange');
  const faibleChantiers = chantiersWithLastVolee.filter(x => x.classification === 'red');

  // Écarts réalisé vs planifié par chantier, pour la période affichée
  const chantierGapList = sortedChantiers
    .filter(c => c.status === 'ouvert')
    .map(c => {
      const stats = getChantierMonthBreakdown(c.id, selectedMonth);
      const deltaPercent = stats.plannedMeterage > 0
        ? Math.round(((stats.totalMeterage - stats.plannedMeterage) / stats.plannedMeterage) * 100)
        : 0;
      return { id: c.id, name: c.name, ...stats, deltaPercent };
    })
    .filter(c => c.plannedMeterage > 0)
    .sort((a, b) => a.deltaPercent - b.deltaPercent);
  const worstGapChantier = chantierGapList.length > 0 ? chantierGapList[0] : null;

  return (
    <div ref={cockpitRef} className={`bg-white border border-gray-200 rounded-2xl p-6 md:p-8 shadow-sm space-y-8 relative ${isFullscreen ? 'fixed inset-0 z-50 overflow-y-auto rounded-none border-none p-4 md:p-6' : ''}`}>
      {/* Toast Notification */}
      <>
        {toast && (
          <div
            className={`fixed top-6 right-6 z-50 flex items-center gap-3 px-5 py-3.5 shadow-xl rounded-xl border font-bold text-xs uppercase tracking-wider ${
              toast.type === 'success' 
                ? 'bg-slate-900 text-white border-emerald-500' 
                : 'bg-white text-rose-700 border-rose-200'
            }`}
          >
            {toast.type === 'success' ? (
              <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{toast.message}</span>
          </div>
        )}
      </>

      {/* Unified Executive Header Banner (Slim & Prestige Design) */}
      <div 
        id="chantiers-header-banner" 
        className="p-5 md:p-6 rounded-3xl shadow-xl border border-amber-500/30 relative overflow-hidden flex flex-col lg:flex-row items-center justify-between gap-5"
      >
        {/* Banner Image Background (100% original, untouched) */}
        <div 
          className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none"
          style={{ backgroundImage: `url(${bannerExcellenceImg})` }}
        />

        <div className="relative z-10 w-full flex flex-col items-center justify-center text-center">
          {/* Centered Title Column: Header Title, Subtitle, Shift Tag & Active Comparison */}
          <div className="flex flex-col justify-center items-center text-center space-y-2 max-w-3xl px-1 w-full mx-auto">
            {/* Upper Decorative Gold Line */}
            <div className="subtle-glow-line w-full max-w-xl mx-auto opacity-70" />
            
            {/* Premium Gold Shimmer Title - Centered */}
            <h1 className="gold-title my-0.5 select-none text-[15px] sm:text-lg md:text-[20px] lg:text-[22px] tracking-[0.05em] whitespace-normal sm:whitespace-nowrap leading-tight text-center">
              RÉPERTOIRE DES CHANTIERS
            </h1>
            
            {/* Subtitle directly on banner */}
            <p className="uppercase tracking-[0.2em] block text-[9px] md:text-[10px] font-extrabold text-slate-700 text-center">
              HYDROMINES • Suivi des chantiers et de leur avancement
            </p>

            {/* Lower Decorative Gold Line */}
            <div className="subtle-glow-line w-full max-w-xl mx-auto opacity-70" />

            {/* Comparaison active (centrée) */}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1.5">
              {selectedMonth !== 'all' && previousMonth && (
                <div className="inline-flex items-center gap-1.5 bg-slate-900/80 backdrop-blur-md border border-emerald-400/40 px-3 py-1.5 rounded-xl text-emerald-400 text-[9.5px] font-black uppercase tracking-wider shadow-md">
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>Comparaison active : {formatMonthLabel(selectedMonth)} vs {formatMonthLabel(previousMonth)}</span>
                </div>
              )}
              {selectedMonth === 'all' && (
                <div className="inline-flex items-center gap-1.5 bg-slate-900/80 backdrop-blur-md border border-amber-400/30 px-3 py-1.5 rounded-xl text-amber-200 text-[9.5px] font-black uppercase tracking-wider shadow-md">
                  <TrendingUp className="w-3.5 h-3.5 text-amber-400" />
                  <span>Vue Globale : Tout l'historique d'exploitation</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Navigation Principale Centrée (Option A - Grille 3 zones équilibrées) */}
      <div className="mb-5 flex flex-col md:flex-row items-center justify-between gap-4">
        {/* Zone Gauche : Rappel contextuel discret pour équilibrer la grille */}
        <div className="hidden md:flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-[#9C8552] flex-1">
          <span className="w-2 h-2 rounded-full bg-[#C9962E]" />
          <span>SMI • Division Fond</span>
        </div>

        {/* Zone Centrale : Segmented Control Haute Finition parfaitement centré */}
        <div className="flex items-center justify-center">
          <div className="inline-flex items-center bg-[#FAF7F0] p-1.5 rounded-2xl border border-[#E4D5A8] shadow-sm">
            <button
              onClick={() => setActiveTab('dashboard')}
              className={`px-5 py-2 rounded-xl font-black text-xs uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'dashboard'
                  ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-md border border-[#b8860b]/30 scale-[1.02]'
                  : 'text-[#5B4A2A] hover:text-[#1B2A44] hover:bg-white/80'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Tableau de Bord</span>
            </button>
            <button
              onClick={() => setActiveTab('gestion')}
              className={`px-5 py-2 rounded-xl font-black text-xs uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'gestion'
                  ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-md border border-[#b8860b]/30 scale-[1.02]'
                  : 'text-[#5B4A2A] hover:text-[#1B2A44] hover:bg-white/80'
              }`}
            >
              <Edit2 className="w-3.5 h-3.5" />
              <span>Gestion des Chantiers</span>
            </button>
          </div>
        </div>

        {/* Zone Droite : Équilibrage visuel de la grille */}
        <div className="hidden md:flex items-center justify-end flex-1" />
      </div>

      {activeTab === 'dashboard' && (
        <>
          {/* Filtre Maître Temporel — Pilier Central de Synchronisation de la Page */}
          <div className="mb-6 p-4 sm:p-5 rounded-2xl bg-[#fdfcfa] border border-[#E4D5A8] shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4 relative overflow-hidden">
            <div className="flex items-center gap-3.5 relative">
              <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-slate-950 shadow-xs shrink-0">
                <Calendar className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black text-[#8B6B23] uppercase tracking-widest">
                    Période d'Analyse Maître
                  </span>
                  <span className="text-[9.5px] font-mono font-black px-2 py-0.5 rounded bg-white text-[#5B4A2A] border border-[#E4D5A8] shadow-2xs">
                    {selectedMonth === 'all' ? 'VUE GLOBALE' : formatMonthLabel(selectedMonth)}
                  </span>
                </div>
                <h3 className="text-sm sm:text-base font-black text-[#1B2A44] tracking-tight mt-0.5">
                  {selectedMonth === 'all' 
                    ? "Statistiques d'Exploitation Cumulées" 
                    : `Statistiques d'Exploitation : ${formatMonthLabel(selectedMonth)}`}
                </h3>
                {selectedMonth !== 'all' && (() => {
                  const per = getMonthPeriod(selectedMonth, closuresMap);
                  const fmt = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
                  return (
                    <p className="text-[10px] font-bold text-[#9C8552] mt-0.5">
                      Période de clôture : du {fmt(per.start)} au {fmt(per.end)}{!per.endIsClosure ? ' (mois en cours, non clôturé)' : ''}
                    </p>
                  );
                })()}
              </div>
            </div>

            {/* Controls: Prev/Next Buttons + Month Dropdown + Global Toggle */}
            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto relative">
              {/* Quick Jump: Prev Month */}
              {selectedMonth !== 'all' && (
                <button
                  type="button"
                  onClick={() => {
                    const idx = availableMonths.indexOf(selectedMonth);
                    if (idx >= 0 && idx < availableMonths.length - 1) {
                      setSelectedMonth(availableMonths[idx + 1]);
                    }
                  }}
                  disabled={availableMonths.indexOf(selectedMonth) >= availableMonths.length - 1}
                  className="px-2.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-[#E4D5A8] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors flex items-center gap-1 shadow-2xs text-xs font-bold"
                  title="Mois précédent"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span className="hidden sm:inline">Mois Préc.</span>
                </button>
              )}

              {/* Month Dropdown */}
              <div className="flex items-center bg-white border border-[#E4D5A8] rounded-xl px-3 py-1.5 shadow-2xs">
                <select
                  value={selectedMonth}
                  onChange={e => setSelectedMonth(e.target.value)}
                  className="text-xs font-black text-[#1B2A44] bg-transparent outline-none cursor-pointer pr-1"
                >
                  <option value="all">VUE GLOBALE</option>
                  {availableMonths.map(mKey => (
                    <option key={mKey} value={mKey}>
                      {formatMonthLabel(mKey)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Quick Jump: Next Month */}
              {selectedMonth !== 'all' && (
                <button
                  type="button"
                  onClick={() => {
                    const idx = availableMonths.indexOf(selectedMonth);
                    if (idx > 0) {
                      setSelectedMonth(availableMonths[idx - 1]);
                    }
                  }}
                  disabled={availableMonths.indexOf(selectedMonth) <= 0}
                  className="px-2.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-[#E4D5A8] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors flex items-center gap-1 shadow-2xs text-xs font-bold"
                  title="Mois suivant"
                >
                  <span className="hidden sm:inline">Mois Suiv.</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}

              {/* All-time toggle button */}
              <button
                type="button"
                onClick={() => setSelectedMonth(selectedMonth === 'all' ? (availableMonths[0] || '2026-07') : 'all')}
                className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer border ${
                  selectedMonth === 'all'
                    ? 'bg-amber-400 text-slate-950 border-amber-500/50 shadow-xs'
                    : 'bg-white hover:bg-slate-50 text-slate-700 border-[#E4D5A8]'
                }`}
              >
                {selectedMonth === 'all' ? 'Vue Globale' : 'Voir Tout l\'Historique'}
              </button>
            </div>
          </div>

          {/* Nouveau bandeau KPI (Phase 4/8) — habillage marbre/or (Phase 2/7 style) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">

            {/* KPI 1: Avancement Métrage */}
            <div className="chantiers-marble-card p-4.5 flex items-center justify-between">
              <div className="space-y-1 relative w-full">
                <span className="text-[10px] font-black text-[#9C8552] uppercase tracking-widest block">
                  Avancement Métrage {selectedMonth !== 'all' && `(${formatMonthLabel(selectedMonth)})`}
                </span>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl font-black text-[#1B2A44] font-mono">
                    <CountUp value={siteMetrics.totalMeterage} decimals={0} suffix=" m" />
                  </span>
                  <span className="text-xs font-bold text-[#2E6FA8]">({siteMetrics.progressPercent}%)</span>
                </div>
                <div className="text-[10px] font-bold text-[#9C8552] uppercase tracking-wide">
                  {selectedMonth === 'all' 
                    ? `Objectif total projet : ${fmtNum(siteMetrics.totalPlanned)} m`
                    : `Objectif du mois : ${fmtNum(siteMetrics.plannedMeterageMonth)} m (Projet : ${fmtNum(siteMetrics.totalPlanned)} m)`}
                </div>
                {selectedMonth !== 'all' && (
                  <span className={`inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-md ${siteMetrics.deltaPercent >= 0 ? 'bg-[#F1F7F1] text-[#3B8F5C]' : 'bg-[#FBF1EC] text-[#C1633F]'}`}>
                    {siteMetrics.deltaPercent >= 0 ? '+' : ''}{siteMetrics.deltaPercent}% vs mois -1
                  </span>
                )}
                {(() => {
                  const vals = curveSeries.map(p => p.meterage);
                  if (vals.length < 2) return null;
                  const max = Math.max(...vals, 1);
                  const min = Math.min(...vals, 0);
                  const range = max - min || 1;
                  const points = vals.map((v, i) => `${(i / (vals.length - 1)) * 90},${20 - ((v - min) / range) * 18}`).join(' ');
                  return (
                    <svg viewBox="0 0 90 22" style={{ width: '100%', height: 20, marginTop: 6 }} aria-hidden="true">
                      <polyline points={points} fill="none" stroke="#C9962E" strokeWidth="1.5" />
                    </svg>
                  );
                })()}
              </div>
              <div className="p-3 bg-[#FCF9F1] rounded-2xl border border-[#E4D5A8] text-[#C9962E] flex-shrink-0">
                <Target className="w-5 h-5" />
              </div>
            </div>

            {/* KPI 2: Moyenne de Rendement */}
            <div className="chantiers-marble-card p-4.5 flex items-center justify-between">
              <div className="space-y-1 relative">
                <span className="text-[10px] font-black text-[#9C8552] uppercase tracking-widest block">Moyenne de Rendement</span>
                {(() => {
                  const kpiAvg18 = avgPerRound(siteMetrics.meterage18m, siteMetrics.rounds18m);
                  const kpiAvg24 = avgPerRound(siteMetrics.meterage24m, siteMetrics.rounds24m);
                  if (kpiAvg18 === null && kpiAvg24 === null) {
                    return <span className="text-2xl font-black text-[#B3A480] font-mono">—</span>;
                  }
                  return (
                    <div className="space-y-1.5">
                      {kpiAvg18 !== null && (
                        <div className="flex items-baseline gap-1.5">
                          <span className={`text-xl font-black font-mono ${yieldColorClass(kpiAvg18, '1.8m')}`}>
                            <CountUp value={kpiAvg18} decimals={2} />
                          </span>
                          <span className="text-xs font-bold text-[#C9962E]">m/volée</span>
                          <span className="text-[#2E6FA8] bg-[#EAF2FA] border border-[#C7DCF0] px-2 py-0.5 rounded-md text-[10px] font-black">{siteMetrics.rounds18m} × 1,8 m</span>
                        </div>
                      )}
                      {kpiAvg24 !== null && (
                        <div className="flex items-baseline gap-1.5">
                          <span className={`text-xl font-black font-mono ${yieldColorClass(kpiAvg24, '2.4m')}`}>
                            <CountUp value={kpiAvg24} decimals={2} />
                          </span>
                          <span className="text-xs font-bold text-[#C9962E]">m/volée</span>
                          <span className="text-[#3B8F5C] bg-[#F1F7F1] border border-[#DCEBDD] px-2 py-0.5 rounded-md text-[10px] font-black">{siteMetrics.rounds24m} × 2,4 m</span>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
              <div className="p-3 bg-[#FCF9F1] rounded-2xl border border-[#E4D5A8] text-[#C9962E] flex-shrink-0">
                <TrendingUp className="w-5 h-5" />
              </div>
            </div>

            {/* KPI 3: Volume Déblayé */}
            <div className="chantiers-marble-card p-4.5 flex items-center justify-between">
              <div className="space-y-1 relative">
                <span className="text-[10px] font-black text-[#9C8552] uppercase tracking-widest block">Volume Déblayé</span>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl font-black text-[#1B2A44] font-mono">
                    <CountUp value={siteMetrics.totalVolume} decimals={0} />
                  </span>
                  <span className="text-xs font-bold text-[#3B8F5C]">m³</span>
                </div>
                <div className="text-[10px] font-bold text-[#9C8552] uppercase tracking-wide">
                  {siteMetrics.totalGodets.toLocaleString('fr-FR')} godets
                </div>
              </div>
              <div className="p-3 bg-[#FCF9F1] rounded-2xl border border-[#E4D5A8] text-[#C9962E] flex-shrink-0">
                <Layers className="w-5 h-5" />
              </div>
            </div>

            {/* KPI 4: bascule Explosif au mètre <-> Taux de réussite */}
            <div className="chantiers-marble-card p-4.5 flex items-center justify-between relative">
              <button
                type="button"
                onClick={() => setKpi4Alt(!kpi4Alt)}
                className="absolute top-2.5 right-2.5 p-1 rounded-lg hover:bg-[#F3E6C4] text-[#B3A480] cursor-pointer transition-colors z-10"
                title="Changer d'indicateur"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              <div className="space-y-1 relative">
                <span className="text-[10px] font-black text-[#9C8552] uppercase tracking-widest block">
                  {kpi4Alt ? 'Taux de Réussite' : 'Explosif au Mètre'}
                </span>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl font-black text-[#1B2A44] font-mono">
                    {kpi4Alt ? <CountUp value={siteMetrics.successRate} decimals={0} suffix="%" /> : <CountUp value={siteMetrics.anfoPerMeter} decimals={1} />}
                  </span>
                  {!kpi4Alt && <span className="text-xs font-bold text-[#C1633F]">kg/m</span>}
                </div>
                <div className="text-[10px] font-bold text-[#9C8552] uppercase tracking-wide">
                  {kpi4Alt ? `${siteMetrics.totalRounds} tirs / ${siteMetrics.totalTirs}` : `${fmtKg(siteMetrics.totalAnfo)} kg ANFO cumulé`}
                </div>
              </div>
              <div className={`p-3 rounded-2xl border flex-shrink-0 ${kpi4Alt ? 'bg-[#F1F7F1] border-[#DCEBDD] text-[#3B8F5C]' : 'bg-[#FBF1EC] border-[#F0D9CC] text-[#C1633F]'}`}>
                {kpi4Alt ? <CheckCircle2 className="w-5 h-5" /> : <Flame className="w-5 h-5" />}
              </div>
            </div>

          </div>

          {/* Courbe d'avancement (Phase 5/8) — habillage marbre/or (Phase 3/7 style) */}
          <div className="chantiers-flat-card p-5 mb-8">
            <svg viewBox="0 0 680 260" className="absolute inset-0 w-full h-full opacity-30 pointer-events-none" aria-hidden="true">
              <path d="M -20 200 Q 150 120 300 180 T 700 90" fill="none" stroke="#D9AE4E" strokeWidth="0.6" />
              <path d="M -20 40 Q 200 90 400 30 T 700 110" fill="none" stroke="#D9AE4E" strokeWidth="0.5" />
            </svg>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4 relative">
              <div>
                <h3 className="text-xs font-black text-[#5B4A2A] uppercase tracking-widest">
                  Courbe d'Avancement {selectedMonth === 'all' ? `— Année ${curveYear}` : `— ${formatMonthLabel(selectedMonth)}`}
                </h3>
                <div className="flex flex-wrap items-center gap-3 mt-1 text-[10px] font-bold text-[#9C8552]">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#C9962E]" />
                    {selectedMonth === 'all' ? 'Métrage mensuel réalisé (m)' : 'Métrage journalier réalisé (m)'}
                  </span>
                  {selectedMonth !== 'all' && (
                    <span className="flex items-center gap-1.5">
                      <span className="w-3.5 h-0.5 border-t-2 border-dashed border-[#B3A480]" />
                      Planifié ({fmtNum(siteMetrics.plannedMeterageMonth)} m)
                    </span>
                  )}
                  <span className="flex items-center gap-1.5">
                    <span className="w-3.5 h-0.5 border-t border-dotted border-[#B3A480]" />
                    {selectedMonth === 'all' 
                      ? `Progression vers objectif annuel (${fmtNum(siteMetrics.totalPlanned)} m)` 
                      : `Progression vers objectif du mois (${fmtNum(siteMetrics.plannedMeterageMonth)} m)`}
                  </span>
                </div>
              </div>
              {selectedMonth !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedMonth('all')}
                  className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[#5B4A2A] chantiers-gold-band px-3 py-1.5 rounded-lg cursor-pointer"
                >
                  <ArrowRight className="w-3 h-3 rotate-180" />
                  Retour à l'année
                </button>
              )}
            </div>
            <div className="flex flex-col lg:flex-row gap-5 relative">
              <div className="flex-1 min-w-0">
                <ProgressCurve
                  series={curveSeries}
                  granularity={selectedMonth === 'all' ? 'month' : 'day'}
                  target={selectedMonth === 'all' ? siteMetrics.totalPlanned : siteMetrics.plannedMeterageMonth}
                  targetLabel={selectedMonth === 'all' ? "Cumul vers l'objectif annuel" : `Cumul vers l'objectif ${formatMonthLabel(selectedMonth)}`}
                  onPointClick={(point) => {
                    if (selectedMonth === 'all') {
                      setSelectedMonth(point.key);
                    }
                  }}
                />
              </div>
              {selectedMonth === 'all' && (
                <div className="w-full lg:w-40 flex-shrink-0">
                  <select
                    value={curveYear}
                    onChange={e => setCurveYear(e.target.value)}
                    className="w-full mb-2 px-2.5 py-1.5 text-xs font-bold border border-slate-200 rounded-lg outline-none cursor-pointer"
                  >
                    {availableYears.map(y => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                  <div className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-x-visible lg:max-h-[210px] lg:overflow-y-auto pb-1 lg:pb-0">
                    {Array.from({ length: 12 }, (_, i) => {
                      const mKey = `${curveYear}-${String(i + 1).padStart(2, '0')}`;
                      const label = new Date(Number(curveYear), i, 1).toLocaleDateString('fr-FR', { month: 'short' });
                      return (
                        <button
                          type="button"
                          key={mKey}
                          onClick={() => setSelectedMonth(mKey)}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-bold text-left whitespace-nowrap transition-colors cursor-pointer ${
                            selectedMonth === mKey
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {label.charAt(0).toUpperCase() + label.slice(1)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

{/* 3 grandes cartes (Phase 6/8) — habillage marbre/or (Phase 4/7 style) */}
<div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-8">

  {/* Carte 1: Réalisé vs Planifié */}
  <div className="chantiers-flat-card p-5">
    <h3 className="text-xs font-black text-[#5B4A2A] uppercase tracking-widest mb-4 relative">Réalisé vs Planifié</h3>
    <div className="flex items-end justify-between mb-3 relative">
      <div>
        <span className="text-[10px] font-black text-[#9C8552] uppercase tracking-wide block mb-0.5">Réalisé</span>
        <span className="text-xl font-black text-[#1B2A44] font-mono">{fmtNum(siteMetrics.totalMeterage)} m</span>
      </div>
      <svg width="18" height="34" viewBox="0 0 18 34" aria-hidden="true">
        <line x1="9" y1="0" x2="9" y2="34" stroke="#D9AE4E" strokeWidth="0.8" strokeDasharray="2,3" />
      </svg>
      <div className="text-right">
        <span className="text-[10px] font-black text-[#9C8552] uppercase tracking-wide block mb-0.5">
          Planifié ({selectedMonth === 'all' ? 'global' : 'période'})
        </span>
        <span className="text-xl font-black text-[#B3A480] font-mono">
          {selectedMonth === 'all' ? fmtNum(siteMetrics.totalPlanned) : toFixedFr(siteMetrics.plannedMeterageMonth, 0)} m
        </span>
      </div>
    </div>
    {(() => {
      const targetPlanned = selectedMonth === 'all' ? siteMetrics.totalPlanned : siteMetrics.plannedMeterageMonth;
      const delta = targetPlanned > 0
        ? Math.round(((siteMetrics.totalMeterage - targetPlanned) / targetPlanned) * 100)
        : 0;
      const positive = delta >= 0;
      return (
        <span className={`relative inline-flex items-center gap-1 text-[11px] font-black px-2.5 py-1 rounded-lg ${positive ? 'bg-[#F1F7F1] text-[#3B8F5C] border border-[#DCEBDD]' : 'bg-[#FBF1EC] text-[#C1633F] border border-[#F0D9CC]'}`}>
          {positive ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
          {positive ? '+' : ''}{delta}% vs cible
        </span>
      );
    })()}
    {worstGapChantier && (
      <div className="mt-4 pt-3 border-t border-dashed border-[#ECE0C4] relative">
        <span className="text-[10px] font-black text-[#B3A480] uppercase tracking-wide block mb-1">Plus gros écart</span>
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-[#3A3226]">{chantierLabel(worstGapChantier)}</span>
          <span className="text-xs font-black text-[#C1633F]">{worstGapChantier.deltaPercent}%</span>
        </div>
      </div>
    )}
  </div>

  {/* Carte 2: Métrage par Secteur */}
  <div className="chantiers-flat-card p-5">
    <h3 className="text-xs font-black text-[#5B4A2A] uppercase tracking-widest mb-2 relative">Métrage par Secteur</h3>
    <div className="relative">
      <SectorDonut segments={sectorDonutSegments} totalMeterage={siteMetrics.totalMeterage} />
    </div>
  </div>

  {/* Carte 3: État des Chantiers */}
  <div className="chantiers-flat-card p-5">
    <div className="flex items-center justify-between mb-3">
      <h3 className="text-xs font-black text-[#5B4A2A] uppercase tracking-widest relative">État des Chantiers</h3>
      <span className="text-[10px] font-bold text-[#8C7A5B] bg-[#F4EFE6] px-2 py-0.5 rounded-full">Dernière volée</span>
    </div>
    {(() => {
      const total = performantChantiers.length + acceptableChantiers.length + faibleChantiers.length;
      const perfPct = total > 0 ? Math.round((performantChantiers.length / total) * 100) : 0;
      const acceptPct = total > 0 ? Math.round((acceptableChantiers.length / total) * 100) : 0;
      const faiblePct = total > 0 ? Math.max(0, 100 - perfPct - acceptPct) : 0;
      return (
        <>
          {/* Ligne 1 : Performants (Vert) */}
          <div className="relative mb-2.5">
            <button
              type="button"
              onClick={() => setEtatChantiersOpen(etatChantiersOpen === 'performant' ? null : 'performant')}
              className={`w-full flex items-center justify-between p-2 rounded-xl transition-colors cursor-pointer mb-1 ${
                etatChantiersOpen === 'performant' ? 'bg-[#E7F3E7] ring-1 ring-[#3B8F5C]' : 'hover:bg-[#F1F7F1]'
              }`}
            >
              <span className="flex items-center gap-2 text-xs font-bold text-[#3A3226]">
                <TrendingUp className="w-4 h-4 text-[#3B8F5C]" />
                Performants <span className="text-[10px] font-medium text-[#8C7A5B] hidden sm:inline">(&ge;{fmtNum(YIELD_THRESHOLDS['1.8m'].performant, 2)} m / &ge;{fmtNum(YIELD_THRESHOLDS['2.4m'].performant, 2)} m)</span>
              </span>
              <span className="text-sm font-black text-[#3B8F5C] font-mono">{performantChantiers.length}</span>
            </button>
            <div className="h-1.5 bg-[#F1EEE6] rounded-full overflow-hidden mx-2">
              <div className="h-full rounded-full transition-all duration-300" style={{ width: `${perfPct}%`, background: 'linear-gradient(90deg,#3B8F5C,#6DBB8A)' }} />
            </div>
          </div>

          {/* Ligne 2 : Conformes / Acceptables (Orange / Ambre) */}
          <div className="relative mb-2.5">
            <button
              type="button"
              onClick={() => setEtatChantiersOpen(etatChantiersOpen === 'acceptable' ? null : 'acceptable')}
              className={`w-full flex items-center justify-between p-2 rounded-xl transition-colors cursor-pointer mb-1 ${
                etatChantiersOpen === 'acceptable' ? 'bg-[#FDF2E2] ring-1 ring-[#D97706]' : 'hover:bg-[#FCF3E3]'
              }`}
            >
              <span className="flex items-center gap-2 text-xs font-bold text-[#3A3226]">
                <span className="w-2 h-2 rounded-full bg-[#D97706] ml-1 mr-1" />
                Acceptables <span className="text-[10px] font-medium text-[#8C7A5B] hidden sm:inline">(&gt;{fmtNum(YIELD_THRESHOLDS['1.8m'].faible, 2)} m et &lt;{fmtNum(YIELD_THRESHOLDS['1.8m'].performant, 2)} m / &gt;{fmtNum(YIELD_THRESHOLDS['2.4m'].faible, 2)} m et &lt;{fmtNum(YIELD_THRESHOLDS['2.4m'].performant, 2)} m)</span>
              </span>
              <span className="text-sm font-black text-[#D97706] font-mono">{acceptableChantiers.length}</span>
            </button>
            <div className="h-1.5 bg-[#F1EEE6] rounded-full overflow-hidden mx-2">
              <div className="h-full rounded-full transition-all duration-300" style={{ width: `${acceptPct}%`, background: 'linear-gradient(90deg,#D97706,#F59E0B)' }} />
            </div>
          </div>

          {/* Ligne 3 : Avancement Faible (Rouge / Corail) */}
          <div className={`relative ${faibleChantiers.length > 0 ? 'chantiers-soft-pulse' : ''}`}>
            <button
              type="button"
              onClick={() => setEtatChantiersOpen(etatChantiersOpen === 'faible' ? null : 'faible')}
              className={`w-full flex items-center justify-between p-2 rounded-xl transition-colors cursor-pointer mb-1 ${
                etatChantiersOpen === 'faible' ? 'bg-[#FDECE7] ring-1 ring-[#C1633F]' : 'hover:bg-[#FBF1EC]'
              }`}
            >
              <span className="flex items-center gap-2 text-xs font-bold text-[#3A3226]">
                <TrendingDown className="w-4 h-4 text-[#C1633F]" />
                Avancement Faible <span className="text-[10px] font-medium text-[#8C7A5B] hidden sm:inline">(&le;{fmtNum(YIELD_THRESHOLDS['1.8m'].faible, 2)} m / &le;{fmtNum(YIELD_THRESHOLDS['2.4m'].faible, 2)} m)</span>
              </span>
              <span className="text-sm font-black text-[#C1633F] font-mono">{faibleChantiers.length}</span>
            </button>
            <div className="h-1.5 bg-[#F1EEE6] rounded-full overflow-hidden mx-2">
              <div className="h-full rounded-full transition-all duration-300" style={{ width: `${faiblePct}%`, background: 'linear-gradient(90deg,#C1633F,#DE9B7C)' }} />
            </div>
          </div>
        </>
      );
    })()}

    {etatChantiersOpen && (
      <div className="mt-3 pt-3 border-t border-dashed border-[#ECE0C4] space-y-1.5 max-h-[220px] overflow-y-auto relative pr-1">
        <div className="text-[10px] font-black uppercase tracking-wider text-[#8C7A5B] px-1 mb-1 flex items-center justify-between">
          <span>
            {etatChantiersOpen === 'performant' ? 'Chantiers Performants' : etatChantiersOpen === 'acceptable' ? 'Chantiers Conformes / Acceptables' : 'Chantiers Avancement Faible'}
          </span>
          <span className="font-mono">
            {etatChantiersOpen === 'performant' ? performantChantiers.length : etatChantiersOpen === 'acceptable' ? acceptableChantiers.length : faibleChantiers.length}
          </span>
        </div>
        {(
          etatChantiersOpen === 'performant'
            ? performantChantiers
            : etatChantiersOpen === 'acceptable'
            ? acceptableChantiers
            : faibleChantiers
        ).map(x => (
          <div key={x.chantier.id} className="flex items-center justify-between text-[11px] px-2 py-1.5 rounded-lg bg-[#FAF8F5] border border-[#EFE8DC]/80 hover:bg-[#F4EFE6] transition-colors">
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-[#1B2A44]">Chantier {chantierLabel(x.chantier)}</span>
              <span className="text-[10px] font-semibold text-[#8C7A5B] bg-[#ECE4D3] px-1.5 py-0.5 rounded">
                (Barre {x.last.barType})
              </span>
            </div>
            <span className={`font-black px-2 py-0.5 rounded-md font-mono text-[11px] ${
              x.classification === 'green' ? 'bg-[#E7F3E7] text-[#2E7D4E] border border-[#C5E3CE]' :
              x.classification === 'orange' ? 'bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A]' :
              'bg-[#FEE2E2] text-[#B91C1C] border border-[#FECACA]'
            }`}>
              {toFixedFr(x.last.realMeterage, 1)} m
            </span>
          </div>
        ))}
        {(
          etatChantiersOpen === 'performant'
            ? performantChantiers
            : etatChantiersOpen === 'acceptable'
            ? acceptableChantiers
            : faibleChantiers
        ).length === 0 && (
          <p className="text-[11px] text-[#B3A480] italic px-1 py-1">Aucun chantier dans cette catégorie</p>
        )}
      </div>
    )}
  </div>

</div>

      {sortedChantiers.length === 0 ? (
        <div className="p-12 text-center text-[11px] font-black uppercase text-slate-400 tracking-widest">
          Aucun chantier enregistré pour ce site
        </div>
      ) : (
        <div className="space-y-8">
          {/* Search, Filtration & Sector Selection Bar */}
          <div className="bg-slate-50 border border-gray-100/80 rounded-2xl p-4 flex flex-col md:flex-row gap-4 items-center justify-between">
            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input 
                type="text"
                placeholder="Rechercher par nom ou secteur..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full bg-white border border-gray-200 focus:border-[#00BFFF] focus:ring-1 focus:ring-[#00BFFF]/30 rounded-xl pl-10 pr-4 py-2.5 text-xs font-semibold outline-none transition-all placeholder:text-slate-400 text-slate-700"
              />
              {searchQuery && (
                <button 
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
              {/* Sector Filter */}
              <div className="flex items-center gap-1.5 bg-white border border-gray-200 rounded-xl px-3 py-2 shadow-2xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Secteur:</span>
                <select
                  value={sectorFilter}
                  onChange={e => setSectorFilter(e.target.value)}
                  className="text-xs font-bold text-slate-700 outline-none bg-transparent cursor-pointer"
                >
                  <option value="all">Tous les secteurs</option>
                  <option value="imiter_est">Imiter Est & Bure</option>
                  <option value="imiter_2">Imiter 2</option>
                  <option value="imiter_1">Imiter 1</option>
                </select>
              </div>

              {/* Status Filter */}
              <div className="flex items-center gap-1.5 bg-white border border-gray-200 rounded-xl px-3 py-2 shadow-2xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Statut:</span>
                <select
                  value={statusFilter}
                  onChange={e => setStatusFilter(e.target.value as any)}
                  className="text-xs font-bold text-slate-700 outline-none bg-transparent cursor-pointer"
                >
                  <option value="all">Tous</option>
                  <option value="ouvert">Actifs</option>
                  <option value="fermé">Clôturés</option>
                </select>
              </div>

              {/* Size Filter */}
              <div className="flex items-center gap-1.5 bg-white border border-gray-200 rounded-xl px-3 py-2 shadow-2xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Gabarit:</span>
                <select
                  value={sizeFilter}
                  onChange={e => setSizeFilter(e.target.value as any)}
                  className="text-xs font-bold text-slate-700 outline-none bg-transparent cursor-pointer"
                >
                  <option value="all">Tous</option>
                  <option value="9m2">9 m²</option>
                  <option value="12m2">12 m²</option>
                </select>
              </div>

              {(searchQuery || statusFilter !== 'all' || sizeFilter !== 'all' || sectorFilter !== 'all') && (
                <button
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('all');
                    setSizeFilter('all');
                    setSectorFilter('all');
                  }}
                  className="text-[10px] text-rose-500 hover:text-rose-700 font-extrabold uppercase tracking-wider py-2 px-3 rounded-xl hover:bg-rose-50 transition-colors cursor-pointer"
                >
                  Réinitialiser
                </button>
              )}

              {/* Tri par indicateurs / mois */}
              <div className="flex items-center gap-1.5 ml-auto flex-wrap">
                <span className="text-[9px] font-black uppercase tracking-wider text-slate-400">
                  Trier par :
                </span>
                <button
                  type="button"
                  onClick={() => setTableSortBy('meterage')}
                  className={`px-2.5 py-1 rounded-lg text-[9.5px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                    tableSortBy === 'meterage'
                      ? 'bg-amber-400 text-slate-950 shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                  }`}
                  title="Trier par métrage réalisé sur la période"
                >
                  {selectedMonth === 'all' ? 'Métrage Cumulé' : 'Métrage Réalisé'}
                </button>
                <button
                  type="button"
                  onClick={() => setTableSortBy('progress')}
                  className={`px-2.5 py-1 rounded-lg text-[9.5px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                    tableSortBy === 'progress'
                      ? 'bg-amber-400 text-slate-950 shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                  }`}
                  title="Trier par pourcentage d'avancement"
                >
                  % Avancement
                </button>
                <button
                  type="button"
                  onClick={() => setTableSortBy('cadence18')}
                  className={`px-2.5 py-1 rounded-lg text-[9.5px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                    tableSortBy === 'cadence18'
                      ? 'bg-amber-400 text-slate-950 shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                  }`}
                  title="Trier par cadence moyenne m/volée en barre 1,8 m"
                >
                  Cadence 1,8 m
                </button>
                <button
                  type="button"
                  onClick={() => setTableSortBy('cadence24')}
                  className={`px-2.5 py-1 rounded-lg text-[9.5px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                    tableSortBy === 'cadence24'
                      ? 'bg-amber-400 text-slate-950 shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                  }`}
                  title="Trier par cadence moyenne m/volée en barre 2,4 m"
                >
                  Cadence 2,4 m
                </button>
                <button
                  type="button"
                  onClick={() => setTableSortBy('name')}
                  className={`px-2.5 py-1 rounded-lg text-[9.5px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                    tableSortBy === 'name'
                      ? 'bg-amber-400 text-slate-950 shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                  }`}
                  title="Trier par identifiant de chantier"
                >
                  Identifiant
                </button>
              </div>

              <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider bg-slate-100 px-3 py-2 rounded-xl">
                {filteredChantiers.length} trouvé{filteredChantiers.length > 1 ? 's' : ''}
              </div>
            </div>
          </div>

          {/* Tableau détaillé groupé par secteur — enrichi (Phase B) */}
          {SECTOR_CONFIG.map(cfg => {
            const secChantiers = filteredChantiers.filter(c => cfg.matches(c.sector));
            if (secChantiers.length === 0) return null;

            // Tri intelligent et réactif des chantiers selon le filtre actif
            const sortedSecChantiers = [...secChantiers].sort((a, b) => {
              const statsA = getChantierMonthBreakdown(a.id, selectedMonth);
              const statsB = getChantierMonthBreakdown(b.id, selectedMonth);

              if (tableSortBy === 'meterage') {
                if (statsB.totalMeterage !== statsA.totalMeterage) {
                  return statsB.totalMeterage - statsA.totalMeterage;
                }
                return (Number(b.plannedTotalMeterage) || 0) - (Number(a.plannedTotalMeterage) || 0);
              }
              if (tableSortBy === 'progress') {
                const planA = selectedMonth === 'all' ? (Number(a.plannedTotalMeterage) || 0) : statsA.plannedMeterage;
                const planB = selectedMonth === 'all' ? (Number(b.plannedTotalMeterage) || 0) : statsB.plannedMeterage;
                const pctA = planA > 0 ? (statsA.totalMeterage / planA) : 0;
                const pctB = planB > 0 ? (statsB.totalMeterage / planB) : 0;
                return pctB - pctA;
              }
              if (tableSortBy === 'cadence18') {
                const avgA = avgPerRound(statsA.meterage18m, statsA.rounds18m);
                const avgB = avgPerRound(statsB.meterage18m, statsB.rounds18m);
                return (avgB ?? -1) - (avgA ?? -1);
              }
              if (tableSortBy === 'cadence24') {
                const avgA = avgPerRound(statsA.meterage24m, statsA.rounds24m);
                const avgB = avgPerRound(statsB.meterage24m, statsB.rounds24m);
                return (avgB ?? -1) - (avgA ?? -1);
              }
              return a.name.localeCompare(b.name);
            });

            return (
              <div key={cfg.id} className="mb-8 rounded-2xl overflow-hidden border border-[#ECE4D3] chantiers-flat-card">
                <div className="chantiers-gold-band px-4 py-2.5 flex items-center gap-2 relative">
                  <span
                    className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                    style={{ backgroundColor: cfg.color, boxShadow: `0 0 0 2px #fdfcfa, 0 0 0 3px ${cfg.color}` }}
                  />
                  <span className="text-[#5B4A2A] font-black text-xs uppercase tracking-widest">{cfg.label}</span>
                  <span className="text-[#B3A480] text-[10px] font-bold ml-auto">
                    {secChantiers.length} chantier{secChantiers.length > 1 ? 's' : ''}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full bg-[#fdfcfa] text-xs relative">
                    <thead>
                      <tr className="bg-[#FCF9F1]">
                        <th className="text-left px-4 py-2 text-[#9C8552] font-bold text-[10px] uppercase tracking-wider whitespace-nowrap">Chantier</th>
                        <th className="text-center px-2.5 py-2 text-[#9C8552] font-bold text-[10px] uppercase tracking-wider whitespace-nowrap">Gabarit</th>
                        <th className="text-right px-2.5 py-2 text-[#9C8552] font-bold text-[10px] uppercase tracking-wider whitespace-nowrap">
                          {selectedMonth === 'all' ? 'Planifié Projet' : 'Planifié Mois'}
                        </th>
                        <th className="text-right px-2.5 py-2 text-[#9C8552] font-bold text-[10px] uppercase tracking-wider whitespace-nowrap">
                          {selectedMonth === 'all' ? 'Réalisé Cumulé' : 'Réalisé Mois'}
                        </th>
                        <th className="text-left px-2.5 py-2 text-[#9C8552] font-bold text-[10px] uppercase tracking-wider whitespace-nowrap w-[16%]">
                          {selectedMonth === 'all' ? 'Avancement Total' : 'Taux Réalisation'}
                        </th>
                        <th className="text-center px-2.5 py-2 text-[#9C8552] font-bold text-[10px] uppercase tracking-wider whitespace-nowrap">1,8 m</th>
                        <th className="text-center px-2.5 py-2 text-[#9C8552] font-bold text-[10px] uppercase tracking-wider whitespace-nowrap">2,4 m</th>
                        <th className="text-center px-2.5 py-2 text-[#9C8552] font-bold text-[10px] uppercase tracking-wider whitespace-nowrap">Ratées</th>
                        <th className="text-center px-2.5 py-2 text-[#9C8552] font-bold text-[10px] uppercase tracking-wider whitespace-nowrap">Succès</th>
                        <th className="text-center px-2.5 py-2 text-[#9C8552] font-bold text-[10px] uppercase tracking-wider whitespace-nowrap">Cad. 1,8 m</th>
                        <th className="text-center px-2.5 py-2 text-[#9C8552] font-bold text-[10px] uppercase tracking-wider whitespace-nowrap">Cad. 2,4 m</th>
                        <th className="text-center px-4 py-2 text-[#9C8552] font-bold text-[10px] uppercase tracking-wider whitespace-nowrap">Activité</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedSecChantiers.map((c, idx) => {
                        const stats = getChantierMonthBreakdown(c.id, selectedMonth);
                        const isMonthView = selectedMonth !== 'all';
                        const hasActivity = stats.totalRounds > 0 || stats.totalMeterage > 0;
                        const plannedValue = isMonthView
                          ? stats.plannedMeterage
                          : (c.plannedTotalMeterage || stats.plannedMeterage);
                        const progressPct = plannedValue > 0
                          ? Math.min(100, Math.round((stats.totalMeterage / plannedValue) * 100))
                          : 0;
                        return (
                          <tr
                            key={c.id}
                            onClick={() => setFocusedChantier(c)}
                            className={`border-t border-[#F1EAD6] hover:bg-[#FCF3E3] cursor-pointer transition-colors ${idx % 2 === 1 ? 'bg-[#FEFCF7]' : ''}`}
                          >
                            <td className="px-4 py-2.5 font-bold text-[#3A3226] whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <span>{chantierLabel(c)}</span>
                                {isMonthView && hasActivity && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" title="Actif sur ce mois" />
                                )}
                              </div>
                            </td>
                            <td className="px-2.5 py-2.5 text-center text-[#9C8552] whitespace-nowrap">{c.galleryType}</td>
                            <td className="px-2.5 py-2.5 text-right text-[#9C8552] font-mono whitespace-nowrap">
                              {plannedValue > 0 ? `${fmtNum(plannedValue)} m` : (isMonthView ? '-' : '0 m')}
                            </td>
                            <td className="px-2.5 py-2.5 text-right text-[#3A3226] font-mono font-semibold whitespace-nowrap">
                              {stats.totalMeterage > 0 ? `${fmtNum(stats.totalMeterage)} m` : '0 m'}
                            </td>
                            <td className="px-2.5 py-2.5">
                              {hasActivity || !isMonthView ? (
                                <div className="flex items-center gap-2">
                                  <div className="flex-1 h-1.5 bg-[#F1EEE6] rounded-full overflow-hidden min-w-[50px]">
                                    <div className="h-full rounded-full transition-all" style={{ width: `${progressPct}%`, background: `linear-gradient(90deg, ${cfg.color}, ${cfg.lightColor})` }} />
                                  </div>
                                  <span className="text-[10px] font-black text-[#5B4A2A] w-8 text-right font-mono">{progressPct}%</span>
                                </div>
                              ) : (
                                <span className="text-[9.5px] font-bold text-slate-400 italic">
                                  Inactif ce mois
                                </span>
                              )}
                            </td>
                            <td className="px-2.5 py-2.5 text-center font-semibold text-[#5B4A2A]">{hasActivity || !isMonthView ? stats.rounds18m : '-'}</td>
                            <td className="px-2.5 py-2.5 text-center font-semibold text-[#5B4A2A]">{hasActivity || !isMonthView ? stats.rounds24m : '-'}</td>
                            <td className="px-2.5 py-2.5 text-center font-semibold text-[#C1633F]">{hasActivity || stats.failedRounds > 0 || !isMonthView ? stats.failedRounds : '-'}</td>
                            <td className="px-2.5 py-2.5 text-center font-bold text-[#3B8F5C]">{hasActivity || stats.failedRounds > 0 || !isMonthView ? `${stats.successRate}%` : '-'}</td>
                            <td className="px-2.5 py-2.5 text-center font-mono">
                              {(() => {
                                const cellAvg = avgPerRound(stats.meterage18m, stats.rounds18m);
                                return hasActivity && cellAvg !== null
                                  ? <span className={`font-bold ${yieldColorClass(cellAvg, '1.8m')}`}>{toFixedFr(cellAvg, 2)}</span>
                                  : <span className="text-[#5B4A2A]">-</span>;
                              })()}
                            </td>
                            <td className="px-2.5 py-2.5 text-center font-mono">
                              {(() => {
                                const cellAvg = avgPerRound(stats.meterage24m, stats.rounds24m);
                                return hasActivity && cellAvg !== null
                                  ? <span className={`font-bold ${yieldColorClass(cellAvg, '2.4m')}`}>{toFixedFr(cellAvg, 2)}</span>
                                  : <span className="text-[#5B4A2A]">-</span>;
                              })()}
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              {isMonthView ? (
                                <span className={`text-[9.5px] font-black px-2 py-0.5 rounded-md whitespace-nowrap ${
                                  hasActivity ? 'bg-[#F1F7F1] text-[#3B8F5C] border border-[#DCEBDD]' : 'bg-slate-100 text-slate-400 border border-slate-200'
                                }`}>
                                  {hasActivity ? 'Actif ce mois' : 'Inactif'}
                                </span>
                              ) : (
                                <span className={`text-[10px] font-black px-2 py-0.5 rounded-md whitespace-nowrap ${
                                  c.status === 'ouvert' ? 'bg-[#F1F7F1] text-[#3B8F5C]' : 'bg-[#F1EEE6] text-[#9C8552]'
                                }`}>
                                  {c.status === 'ouvert' ? 'Ouvert' : 'Fermé'}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      )}
        </>
      )}

      {activeTab === 'gestion' && (
        <div className="space-y-8">
          {/* Header & Controls Toolbar */}
          <div className="chantiers-flat-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 relative">
              <div>
                <h2 className="text-base font-black text-[#1B2A44] uppercase tracking-wide flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#C9962E]" />
                  Gestion des Chantiers par Secteur
                </h2>
                <p className="text-[11px] font-bold text-[#9C8552] mt-0.5">
                  Visualisation par cartes techniques avec croquis géométrique, gabarit, avancement et actions d'administration.
                </p>
              </div>

              <button
                onClick={() => {
                  setFormData({
                    name: '',
                    sector: 'Bure Imiter Est',
                    galleryType: '12m2',
                    plannedTotalMeterage: 0,
                    durationMonths: 0,
                    startDate: serverTodayStr(),
                    croquisUrl: ''
                  });
                  setShowAdd(true);
                }}
                className="px-4 py-2.5 rounded-xl text-slate-950 font-black text-xs uppercase tracking-wider flex items-center gap-2 transition-all shadow-md cursor-pointer hover:scale-[1.02] active:scale-[0.98] bg-gradient-to-r from-[#b8860b] to-[#ffd700] hover:from-[#a07409] hover:to-[#e5bf4e] border border-[#b8860b]/30"
              >
                <Plus className="w-4 h-4 text-slate-950" />
                <span>Nouveau Chantier</span>
              </button>
            </div>

            {/* Filters Row */}
            <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-100">
              {/* Sélecteur de Période (Mois / Global) */}
              <div className="flex items-center gap-1.5 bg-[#FAF7F0] px-3 py-1.5 rounded-xl border border-[#E4D5A8]">
                <Calendar className="w-3.5 h-3.5 text-[#B3A480]" />
                <span className="text-[10px] font-black uppercase tracking-wider text-[#5B4A2A]">Période :</span>
                <select
                  value={selectedMonth}
                  onChange={e => setSelectedMonth(e.target.value)}
                  className="bg-transparent text-xs font-black text-[#1B2A44] outline-none cursor-pointer pr-1"
                >
                  <option value="all">VUE GLOBALE</option>
                  {availableMonths.map(m => (
                    <option key={m} value={m}>
                      {formatMonthLabel(m)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Search Bar */}
              <div className="relative flex-1 min-w-[200px] max-w-md">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Rechercher par identifiant, nom..."
                  value={gestionSearch}
                  onChange={e => setGestionSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 placeholder-slate-400 focus:bg-white focus:border-amber-400 outline-none transition-all"
                />
              </div>

              {/* Sectors Filter Pills */}
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
                <button
                  type="button"
                  onClick={() => setGestionSector('all')}
                  className={`px-3 py-1 rounded-lg font-black text-[10px] uppercase tracking-wider transition-all cursor-pointer ${
                    gestionSector === 'all'
                      ? 'bg-white text-slate-900 shadow-2xs border border-slate-200'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Tous Secteurs
                </button>
                {SECTOR_CONFIG.map(sec => (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => setGestionSector(sec.id)}
                    className={`px-2.5 py-1 rounded-lg font-black text-[10px] uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer ${
                      gestionSector === sec.id
                        ? 'bg-white text-slate-900 shadow-2xs border border-slate-200'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: sec.color }} />
                    {sec.label}
                  </button>
                ))}
              </div>

              {/* Status Filter Pills */}
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs ml-auto">
                <button
                  type="button"
                  onClick={() => setGestionStatus('all')}
                  className={`px-3 py-1 rounded-lg font-black text-[10px] uppercase tracking-wider transition-all cursor-pointer ${
                    gestionStatus === 'all'
                      ? 'bg-white text-slate-900 shadow-2xs border border-slate-200'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Tous
                </button>
                <button
                  type="button"
                  onClick={() => setGestionStatus('ouvert')}
                  className={`px-3 py-1 rounded-lg font-black text-[10px] uppercase tracking-wider transition-all cursor-pointer ${
                    gestionStatus === 'ouvert'
                      ? 'bg-white text-emerald-700 shadow-2xs border border-slate-200'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Ouverts
                </button>
                <button
                  type="button"
                  onClick={() => setGestionStatus('fermé')}
                  className={`px-3 py-1 rounded-lg font-black text-[10px] uppercase tracking-wider transition-all cursor-pointer ${
                    gestionStatus === 'fermé'
                      ? 'bg-white text-slate-700 shadow-2xs border border-slate-200'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Fermés
                </button>
              </div>
            </div>
          </div>

          {/* Sectors Display */}
          <div className="space-y-10">
            {SECTOR_CONFIG.filter(sec => gestionSector === 'all' || sec.id === gestionSector).map(sec => {
              const allSecChantiers = sortedChantiers.filter(c => sec.matches(c.sector));
              const filteredSecChantiers = allSecChantiers.filter(c => {
                const matchesSearch = !gestionSearch.trim() || 
                  c.name.toLowerCase().includes(gestionSearch.toLowerCase()) || 
                  c.sector.toLowerCase().includes(gestionSearch.toLowerCase());
                const matchesStatus = gestionStatus === 'all' || c.status === gestionStatus;
                return matchesSearch && matchesStatus;
              });

              const totalCount = allSecChantiers.length;
              const activeCount = allSecChantiers.filter(c => c.status === 'ouvert').length;
              // Objectif et réalisé calculés selon le contexte temporel actif (mois sélectionné ou cumul annuel)
              const totalPlanned = allSecChantiers.reduce((sum, c) => {
                if (selectedMonth === 'all') {
                  return sum + (c.plannedTotalMeterage || 0);
                }
                const stats = getChantierMonthBreakdown(c.id, selectedMonth);
                return sum + (stats.plannedMeterage || 0);
              }, 0);
              const totalRealized = allSecChantiers.reduce((sum, c) => sum + getChantierMonthBreakdown(c.id, selectedMonth).totalMeterage, 0);
              const globalSecPercent = totalPlanned > 0 ? Math.min(100, Math.round((totalRealized / totalPlanned) * 100)) : 0;

              return (
                <div key={sec.id} className="space-y-4">
                  {/* Sector Header Banner */}
                  <div className="chantiers-gold-band rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 relative overflow-hidden">
                    <div className="flex items-center gap-3 relative">
                      <div 
                        className="w-3.5 h-8 rounded-full"
                        style={{ backgroundColor: sec.color }}
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-black text-[#1B2A44] uppercase tracking-tight">
                            Secteur {sec.label}
                          </h3>
                          <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-white/70 text-[#5B4A2A] border border-[#E4D5A8]">
                            {totalCount} chantier{totalCount > 1 ? 's' : ''} • {activeCount} actif{activeCount > 1 ? 's' : ''}
                          </span>
                        </div>
                        <p className="text-[11px] font-bold text-[#9C8552] mt-0.5">
                          {selectedMonth === 'all' ? 'Cumul historique' : `Période ${formatMonthLabel(selectedMonth)}`} : <strong className="text-[#5B4A2A]">{fmtNum(totalRealized)} m</strong> réalisés / {fmtNum(totalPlanned)} m planifiés ({globalSecPercent}%)
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 relative">
                      <div className="w-32 hidden sm:block">
                        <div className="h-2 bg-white/60 rounded-full overflow-hidden border border-[#E4D5A8]">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{ width: `${globalSecPercent}%`, background: `linear-gradient(90deg, ${sec.color}, ${sec.lightColor})` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Chantiers Cards Grid */}
                  {filteredSecChantiers.length === 0 ? (
                    <div className="p-8 text-center bg-white rounded-2xl border border-dashed border-slate-200 text-slate-400 text-xs font-bold">
                      Aucun chantier trouvé dans {sec.label} avec les critères sélectionnés
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                      {filteredSecChantiers.map(c => {
                        // Métrage réel et planifié synchronisés avec la période active (mois sélectionné ou global)
                        const stats = getChantierMonthBreakdown(c.id, selectedMonth);
                        const liveMeterage = stats.totalMeterage;
                        const effectivePlanned = selectedMonth === 'all'
                          ? (c.plannedTotalMeterage || 0)
                          : (stats.plannedMeterage || 0);
                        const progress = effectivePlanned > 0
                          ? Math.min(100, Math.round((liveMeterage / effectivePlanned) * 100))
                          : 0;
                        const remaining = Math.max(0, effectivePlanned - liveMeterage);

                        return (
                          <div
                            key={c.id}
                            className="chantiers-flat-card hover:shadow-md transition-all flex flex-col group"
                          >
                            {/* Emplacement Croquis Géométrique */}
                            <div className="relative h-44 w-full bg-slate-900/5 overflow-hidden border-b border-slate-100 flex items-center justify-center">
                              {c.croquisUrl ? (
                                <>
                                  <img
                                    src={c.croquisUrl}
                                    alt={`Croquis géométrique ${c.name}`}
                                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 cursor-pointer"
                                    onClick={() => setPreviewCroquis({ url: c.croquisUrl!, name: c.name, sector: c.sector })}
                                  />
                                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-transparent to-black/30 pointer-events-none" />

                                  <span className="absolute top-2.5 left-2.5 text-[9px] font-black uppercase tracking-wider bg-slate-900/80 text-amber-300 px-2 py-0.5 rounded-md backdrop-blur-xs flex items-center gap-1 border border-amber-400/20">
                                    <ImageIcon className="w-3 h-3 text-amber-400" />
                                    Croquis Géométrique
                                  </span>

                                  <button
                                    type="button"
                                    onClick={() => setPreviewCroquis({ url: c.croquisUrl!, name: c.name, sector: c.sector })}
                                    className="absolute top-2.5 right-2.5 p-1.5 bg-slate-900/80 hover:bg-slate-900 text-white rounded-lg backdrop-blur-xs transition-colors cursor-pointer"
                                    title="Agrandir le croquis"
                                  >
                                    <Maximize2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              ) : (
                                <div className="h-full w-full flex flex-col items-center justify-center p-4 text-center bg-slate-50 [background-image:radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:12px_12px]">
                                  <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center mb-2 shadow-2xs">
                                    <ImageIcon className="w-5 h-5 text-slate-300" />
                                  </div>
                                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                                    Croquis Géométrique
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => startEditing(c)}
                                    className="mt-2 text-[10px] font-bold text-amber-700 hover:text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1 rounded-md transition-colors cursor-pointer"
                                  >
                                    + Ajouter un croquis
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* Corps de la carte */}
                            <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                              <div>
                                {/* En-tête : Nom + Gabarit + Statut */}
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <h4 className="text-base font-black text-slate-900 uppercase tracking-tight">
                                      {c.name}
                                      {cycleInfo[c.id]?.total > 1 && (
                                        <span className="ml-1.5 align-middle text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 normal-case tracking-normal">
                                          cycle {cycleInfo[c.id].cycle}
                                        </span>
                                      )}
                                    </h4>
                                    <span className="block text-[10px] font-bold text-slate-400 tracking-wide">{chantierPeriodText(c)}</span>
                                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                                      Gabarit : <strong className="text-slate-700">{c.galleryType}</strong>
                                    </span>
                                    <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                                      Secteur : <strong className="text-slate-700">{c.sector}</strong>
                                    </span>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => toggleStatus(c.id, c.status)}
                                    className={`text-[9.5px] font-black uppercase px-2.5 py-1 rounded-md cursor-pointer transition-colors border ${
                                      c.status === 'ouvert'
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                        : 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200'
                                    }`}
                                    title="Cliquer pour changer le statut"
                                  >
                                    {c.status === 'ouvert' ? 'Ouvert' : 'Fermé'}
                                  </button>
                                </div>

                                {/* Progression métrique */}
                                <div className="mt-3 space-y-1.5">
                                  <div className="flex items-baseline justify-between text-xs">
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                      Avancement
                                    </span>
                                    <div className="flex items-baseline gap-1">
                                      <span className="font-mono font-black text-slate-900">
                                        {fmtNum(liveMeterage)} m
                                      </span>
                                      <span className="text-slate-400 text-[10px]">
                                        / {fmtNum(effectivePlanned)} m
                                      </span>
                                      <span className="text-[10px] font-black text-amber-700 ml-1">
                                        ({progress}%)
                                      </span>
                                    </div>
                                  </div>

                                  {/* Barre de progression */}
                                  <div className="w-full h-2 bg-[#F1EEE6] rounded-full overflow-hidden border border-[#ECE4D3]">
                                    <div
                                      className="h-full rounded-full transition-all duration-500"
                                      style={{ width: `${progress}%`, background: progress >= 100 ? 'linear-gradient(90deg,#3B8F5C,#6DBB8A)' : `linear-gradient(90deg, ${sec.color}, ${sec.lightColor})` }}
                                    />
                                  </div>

                                  <div className="flex justify-between items-center text-[9px] text-slate-400 font-semibold pt-0.5">
                                    <span>Reste : <strong className="text-slate-600">{toFixedFr(remaining, 1)} m</strong> • Objectif total : <strong className="text-slate-600">{fmtNum(c.plannedTotalMeterage || 0)} m</strong></span>
                                    <span className="text-slate-400">
                                      {c.status === 'ouvert'
                                        ? 'En exploitation'
                                        : c.closedAt
                                          ? `Clôturé le ${new Date(c.closedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}`
                                          : 'Clôturé'}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              {/* Barre d'actions */}
                              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => startEditing(c)}
                                  className="px-3 py-1.5 rounded-lg text-[#5B4A2A] hover:text-[#5B4A2A] hover:bg-[#FCF3E3] border border-[#ECE4D3] hover:border-[#E4D5A8] text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer"
                                  title="Modifier les paramètres du chantier"
                                >
                                  <Edit2 className="w-3.5 h-3.5 text-[#B3A480]" />
                                  <span>Modifier</span>
                                </button>

                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => toggleStatus(c.id, c.status)}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                                    title={c.status === 'ouvert' ? 'Clôturer le chantier' : 'Réouvrir le chantier'}
                                  >
                                    {c.status === 'ouvert' ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => deleteChantier(c.id)}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                    title="Supprimer définitivement"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modern High-contrast Custom Addition Form Modal */}
      {showAdd && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div 
            className="bg-white w-full max-w-lg rounded-2xl border border-gray-200 p-8 shadow-2xl relative"
          >
            {/* Close modal button */}
            <button 
              onClick={() => {
                setShowAdd(false);
                setFormData({
                  name: '',
                  sector: 'Bure Imiter Est',
                  galleryType: '12m2',
                  plannedTotalMeterage: 0,
                  durationMonths: 0,
                  startDate: serverTodayStr(),
                  croquisUrl: ''
                });
              }} 
              className="absolute right-6 top-6 p-2 hover:bg-slate-50 rounded-full transition-colors cursor-pointer"
            >
              <X className="w-5 h-5 text-slate-500" />
            </button>

            {/* Title block */}
            <div className="mb-6 text-center sm:text-left">
              <h3 className="text-2xl font-black tracking-tight uppercase text-slate-900">Ouverture d'un Chantier</h3>
              <p className="text-[10px] font-bold uppercase text-[#00BFFF] tracking-widest mt-0.5">Cahier d'enregistrement technique SMI</p>
            </div>

            {/* Input Form structure */}
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-4">
                {/* Chantier Name */}
                <div>
                  <label className="text-[9px] font-bold uppercase tracking-wider text-slate-400 mb-1.5 block">Identifiant / Nom du Chantier (ex: CH-101)</label>
                  <input 
                    required 
                    type="text"
                    maxLength={20}
                    placeholder="Saisir identifiant unique..." 
                    value={formData.name} 
                    onChange={e => setFormData({...formData, name: e.target.value})} 
                    className="w-full bg-slate-50 hover:bg-slate-100/50 border border-gray-200 focus:border-[#00BFFF] focus:bg-white rounded-xl px-4 py-3 text-sm font-extrabold uppercase outline-none transition-all" 
                  />
                </div>
                
                {/* Sector and gallery config */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-[9px] font-bold uppercase tracking-wider text-slate-400 mb-1.5 block">Secteur Géo-SMI</label>
                    <select 
                      value={formData.sector} 
                      onChange={e => setFormData({...formData, sector: e.target.value})} 
                      className="w-full bg-slate-50 hover:bg-slate-100/50 border border-gray-200 focus:border-[#00BFFF] rounded-xl px-3 py-3 text-xs font-extrabold uppercase outline-none cursor-pointer transition-all"
                    >
                      <option value="Bure Imiter Est">Bure Imiter Est</option>
                      <option value="Imiter Est">Imiter Est</option>
                      <option value="Imiter 2">Imiter 2</option>
                      <option value="Imiter 1">Imiter 1</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[9px] font-bold uppercase tracking-wider text-slate-400 mb-1.5 block">Type Volume m²</label>
                    <select 
                      value={formData.galleryType} 
                      onChange={e => setFormData({...formData, galleryType: e.target.value as any})} 
                      className="w-full bg-slate-50 hover:bg-slate-100/50 border border-gray-200 focus:border-[#00BFFF] rounded-xl px-3 py-3 text-xs font-extrabold uppercase outline-none cursor-pointer transition-all"
                    >
                      <option value="9m2">9 m²</option>
                      <option value="12m2">12 m²</option>
                    </select>
                  </div>
                </div>

                {/* Total Avancement Objective */}
                <div>
                  <label className="text-[9px] font-bold uppercase tracking-wider text-slate-400 mb-1.5 block">Objectif de Métrage Planifié (m)</label>
                  <input 
                    required 
                    type="number" 
                    min="1"
                    placeholder="Entrez la cible de creusement..." 
                    value={formData.plannedTotalMeterage === 0 ? '' : formData.plannedTotalMeterage} 
                    onChange={e => setFormData({...formData, plannedTotalMeterage: Number(e.target.value)})} 
                    className="w-full bg-slate-50 hover:bg-slate-100/50 border border-gray-200 focus:border-[#00BFFF] focus:bg-white rounded-xl px-4 py-3 text-sm font-extrabold outline-none transition-all" 
                  />
                </div>

                {/* Date de début réelle des travaux */}
                <div>
                  <label className="text-[9px] font-bold uppercase tracking-wider text-slate-400 mb-1.5 block">Date de début des travaux</label>
                  <input 
                    required
                    type="date" 
                    max={serverTodayStr()}
                    value={formData.startDate} 
                    onChange={e => setFormData({...formData, startDate: e.target.value})} 
                    className="w-full bg-slate-50 hover:bg-slate-100/50 border border-gray-200 focus:border-[#00BFFF] focus:bg-white rounded-xl px-4 py-3 text-sm font-extrabold outline-none transition-all" 
                  />
                </div>

                {/* Durée prévisionnelle (optionnelle) — sert à répartir l'objectif par mois */}
                <div>
                  <label className="text-[9px] font-bold uppercase tracking-wider text-slate-400 mb-1.5 block">Durée prévue en mois (Optionnel)</label>
                  <input 
                    type="number" 
                    min="1"
                    placeholder="Ex : 3 — laissez vide si inconnue" 
                    value={formData.durationMonths === 0 ? '' : formData.durationMonths} 
                    onChange={e => setFormData({...formData, durationMonths: Number(e.target.value)})} 
                    className="w-full bg-slate-50 hover:bg-slate-100/50 border border-gray-200 focus:border-[#00BFFF] focus:bg-white rounded-xl px-4 py-3 text-sm font-extrabold outline-none transition-all" 
                  />
                </div>

                {/* Optional Front Profile Image upload with rich feedback */}
                <div>
                  <label className="text-[9px] font-bold uppercase tracking-wider text-slate-400 mb-1.5 block">Croquis Technique de Coupe (Optionnel)</label>
                  <div className="relative border border-dashed border-gray-200 p-6 text-center hover:border-[#00BFFF] rounded-xl transition-all cursor-pointer bg-slate-50/50 hover:bg-slate-100/40 group">
                    <input 
                      type="file" 
                      accept="image/*" 
                      onChange={handleImageUpload} 
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full" 
                    />
                    {formData.croquisUrl ? (
                      <div className="flex items-center justify-center gap-3">
                        <img 
                          src={formData.croquisUrl} 
                          alt="Preview" 
                          className="w-12 h-12 object-cover border border-slate-200 rounded-lg shadow-xs" 
                        />
                        <div className="text-left">
                          <span className="text-[9px] font-bold uppercase text-[#00BFFF] block">Image Chargée avec succès</span>
                          <span className="text-[8px] text-gray-400 block font-semibold">Cliquez pour modifier</span>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-1.5">
                        <Upload className="w-6 h-6 text-slate-300 group-hover:text-[#00BFFF] transition-colors" />
                        <span className="text-[9px] font-bold uppercase text-slate-400">Cliquez pour téléverser un fichier</span>
                        <span className="text-[8px] text-gray-400 font-semibold uppercase">Format PNG, JPG • Max 1.5M</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Action triggering Button */}
              <button 
                type="submit" 
                disabled={loading} 
                className="w-full bg-slate-900 hover:bg-[#00BFFF] text-white py-4 rounded-xl font-bold uppercase tracking-wider shadow-md hover:shadow-lg transition-all disabled:opacity-50 flex items-center justify-center text-xs cursor-pointer"
              >
                {loading ? 'OUVERTURE EN COURS...' : 'ENREGISTRER TECHNIQUEMENT'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Fenêtre de clôture : choix de la date effective */}
      {closingChantier && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl border border-gray-200 p-7 shadow-2xl relative">
            <button
              type="button"
              onClick={() => setClosingChantier(null)}
              className="absolute right-5 top-5 p-2 hover:bg-slate-50 rounded-full transition-colors cursor-pointer"
            >
              <X className="w-5 h-5 text-slate-500" />
            </button>
            <h3 className="text-lg font-black uppercase tracking-tight text-slate-900 flex items-center gap-2">
              <Lock className="w-5 h-5 text-[#C9962E]" /> Clôturer le chantier {chantierLabel(closingChantier)}
            </h3>
            <p className="text-[11px] font-bold text-slate-500 mt-2 leading-relaxed">
              Le chantier ne sera plus proposé dans le Planning. Ses données restent dans l'historique. Pour reprendre ce même nom plus tard, créez un nouveau chantier (nouveau cycle).
            </p>
            <label className="text-[9px] font-bold uppercase tracking-wider text-slate-400 mt-5 mb-1.5 block">Date effective de clôture</label>
            <input
              type="date"
              value={closeDate}
              min={chantierStartDate(closingChantier) || undefined}
              max={serverTodayStr()}
              onChange={e => setCloseDate(e.target.value)}
              className="w-full bg-slate-50 border border-gray-200 focus:border-[#C9962E] rounded-xl px-4 py-3 text-sm font-extrabold outline-none"
            />
            <div className="flex gap-3 mt-6">
              <button type="button" onClick={() => setClosingChantier(null)} className="w-1/3 border border-slate-200 hover:bg-slate-50 text-slate-600 py-3 rounded-xl font-bold uppercase tracking-wider text-[10px] cursor-pointer">Annuler</button>
              <button type="button" onClick={confirmClose} className="flex-1 bg-slate-900 hover:bg-[#b8860b] text-white py-3 rounded-xl font-bold uppercase tracking-wider text-[10px] cursor-pointer">Confirmer la clôture</button>
            </div>
          </div>
        </div>
      )}

      {/* Modern High-contrast Custom Modification Form Modal */}
      {editingChantier && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div 
            className="bg-white w-full max-w-lg rounded-2xl border border-gray-200 p-8 shadow-2xl relative"
          >
            {/* Close modal button */}
            <button 
              onClick={() => {
                setEditingChantier(null);
              }} 
              className="absolute right-6 top-6 p-2 hover:bg-slate-50 rounded-full transition-colors cursor-pointer"
            >
              <X className="w-5 h-5 text-slate-500" />
            </button>

            {/* Title block */}
            <div className="mb-6 text-center sm:text-left">
              <h3 className="text-2xl font-black tracking-tight uppercase text-slate-900 flex items-center gap-2">
                <Edit2 className="w-5 h-5 text-[#00BFFF]" /> Modification du Chantier
              </h3>
              <p className="text-[10px] font-bold uppercase text-[#00BFFF] tracking-widest mt-0.5">Administration &amp; Ajustements Techniques SMI</p>
            </div>

            {/* Input Form structure */}
            <form onSubmit={handleEditSubmit} className="space-y-5">
              <div className="space-y-4">
                {/* Chantier Name */}
                <div>
                  <label className="text-[9px] font-bold uppercase tracking-wider text-slate-400 mb-1.5 block">Identifiant / Nom du Chantier</label>
                  <input 
                    required 
                    type="text"
                    maxLength={20}
                    placeholder="Saisir identifiant unique..." 
                    value={editFormData.name} 
                    onChange={e => setEditFormData({...editFormData, name: e.target.value})} 
                    className="w-full bg-slate-50 hover:bg-slate-100/50 border border-gray-200 focus:border-[#00BFFF] focus:bg-white rounded-xl px-4 py-3 text-sm font-extrabold uppercase outline-none transition-all" 
                  />
                </div>
                
                {/* Sector and gallery config */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-[9px] font-bold uppercase tracking-wider text-slate-400 mb-1.5 block">Secteur Géo-SMI</label>
                    <select 
                      value={editFormData.sector} 
                      onChange={e => setEditFormData({...editFormData, sector: e.target.value})} 
                      className="w-full bg-slate-50 hover:bg-slate-100/50 border border-gray-200 focus:border-[#00BFFF] rounded-xl px-3 py-3 text-xs font-extrabold uppercase outline-none cursor-pointer transition-all"
                    >
                      <option value="Bure Imiter Est">Bure Imiter Est</option>
                      <option value="Imiter Est">Imiter Est</option>
                      <option value="Imiter 2">Imiter 2</option>
                      <option value="Imiter 1">Imiter 1</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[9px] font-bold uppercase tracking-wider text-slate-400 mb-1.5 block">Type Volume m²</label>
                    <select 
                      value={editFormData.galleryType} 
                      onChange={e => setEditFormData({...editFormData, galleryType: e.target.value as any})} 
                      className="w-full bg-slate-50 hover:bg-slate-100/50 border border-gray-200 focus:border-[#00BFFF] rounded-xl px-3 py-3 text-xs font-extrabold uppercase outline-none cursor-pointer transition-all"
                    >
                      <option value="9m2">9 m²</option>
                      <option value="12m2">12 m²</option>
                    </select>
                  </div>
                </div>

                {/* Meterage Adjustment Configuration Grid */}
                <div className="grid grid-cols-1 gap-4">
                  <div>
                    <label className="text-[9px] font-bold uppercase tracking-wider text-slate-400 mb-1.5 block">Objectif Planifié (m)</label>
                    <input 
                      required 
                      type="number" 
                      min="1"
                      placeholder="Cible..." 
                      value={editFormData.plannedTotalMeterage === 0 ? '' : editFormData.plannedTotalMeterage} 
                      onChange={e => setEditFormData({...editFormData, plannedTotalMeterage: Number(e.target.value)})} 
                      className="w-full bg-slate-50 hover:bg-slate-100/50 border border-gray-200 focus:border-[#00BFFF] focus:bg-white rounded-xl px-4 py-3 text-sm font-extrabold outline-none transition-all" 
                    />
                  </div>

                  <div>
                    <label className="text-[9px] font-bold uppercase tracking-wider text-slate-400 mb-1.5 block">Date de début des travaux</label>
                    <input 
                      required
                      type="date" 
                      value={editFormData.startDate} 
                      onChange={e => setEditFormData({...editFormData, startDate: e.target.value})} 
                      className="w-full bg-slate-50 hover:bg-slate-100/50 border border-gray-200 focus:border-[#00BFFF] focus:bg-white rounded-xl px-4 py-3 text-sm font-extrabold outline-none transition-all" 
                    />
                  </div>

                  <div>
                    <label className="text-[9px] font-bold uppercase tracking-wider text-slate-400 mb-1.5 block">Durée prévue en mois (Optionnel)</label>
                    <input 
                      type="number" 
                      min="1"
                      placeholder="Laissez vide si inconnue" 
                      value={editFormData.durationMonths === 0 ? '' : editFormData.durationMonths} 
                      onChange={e => setEditFormData({...editFormData, durationMonths: Number(e.target.value)})} 
                      className="w-full bg-slate-50 hover:bg-slate-100/50 border border-gray-200 focus:border-[#00BFFF] focus:bg-white rounded-xl px-4 py-3 text-sm font-extrabold outline-none transition-all" 
                    />
                  </div>

                </div>

                {/* Optional Front Profile Image upload with rich feedback */}
                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="text-[9px] font-bold uppercase tracking-wider text-slate-400 block">Croquis Technique de Coupe</label>
                    {editFormData.croquisUrl && (
                      <button
                        type="button"
                        onClick={() => setEditFormData(prev => ({ ...prev, croquisUrl: '' }))}
                        className="text-[8px] font-extrabold text-rose-500 uppercase hover:underline"
                      >
                        Retirer le croquis
                      </button>
                    )}
                  </div>
                  <div className="relative border border-dashed border-gray-200 p-5 text-center hover:border-[#00BFFF] rounded-xl transition-all cursor-pointer bg-slate-50/50 hover:bg-slate-100/40 group">
                    <input 
                      type="file" 
                      accept="image/*" 
                      onChange={handleEditImageUpload} 
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full" 
                    />
                    {editFormData.croquisUrl ? (
                      <div className="flex items-center justify-center gap-3">
                        <img 
                          src={editFormData.croquisUrl} 
                          alt="Preview" 
                          className="w-12 h-12 object-cover border border-slate-200 rounded-lg shadow-xs" 
                        />
                        <div className="text-left">
                          <span className="text-[9px] font-bold uppercase text-emerald-600 block">Croquis Technique Chargé</span>
                          <span className="text-[8px] text-gray-400 block font-semibold">Cliquez pour modifier le fichier</span>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-1">
                        <Upload className="w-5 h-5 text-slate-300 group-hover:text-[#00BFFF] transition-colors" />
                        <span className="text-[9px] font-bold uppercase text-slate-400">Cliquez pour importer un croquis</span>
                        <span className="text-[8px] text-slate-400 font-semibold uppercase">Format PNG, JPG • Max 1.5M</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Action triggering Button */}
              <div className="flex gap-3 pt-2">
                <button 
                  type="button"
                  onClick={() => setEditingChantier(null)}
                  className="w-1/3 border border-slate-200 hover:bg-slate-50 hover:border-slate-300 text-slate-600 py-3 rounded-xl font-bold uppercase tracking-wider transition-all text-[10px] cursor-pointer"
                >
                  Annuler
                </button>
                <button 
                  type="submit" 
                  disabled={loading} 
                  className="flex-1 bg-slate-900 hover:bg-[#00BFFF] text-white py-3 rounded-xl font-bold uppercase tracking-wider shadow-md hover:shadow-lg transition-all disabled:opacity-50 flex items-center justify-center text-[10px] cursor-pointer whitespace-nowrap"
                >
                  {loading ? 'MODIFICATION...' : 'METTRE À JOUR LE CHANTIER'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Consolidated Executive Print & Export Preview Modal (100% Light/White Theme) */}
      {showPrintModal && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-6">
          <div
            className="bg-white w-full max-w-5xl max-h-[92vh] rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden text-slate-800"
          >
            {/* Modal Action Header */}
            <div className="bg-slate-50/90 border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-3 flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-amber-100 text-amber-800 border border-amber-300 rounded-xl">
                  <Printer className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black uppercase tracking-tight text-slate-900">
                    Rapport Exécutif &amp; Impression PDF
                  </h3>
                  <p className="text-[11px] font-bold text-slate-500">
                    Période : <span className="text-amber-700 font-extrabold">{selectedMonth === 'all' ? 'Historique Global Complet' : formatMonthLabel(selectedMonth)}</span>
                  </p>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    try {
                      window.print();
                    } catch (e) {
                      console.warn("Direct window.print blocked:", e);
                    }
                  }}
                  className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl transition-all shadow-xs flex items-center gap-2 cursor-pointer"
                  title="Déclencher l'impression standard"
                >
                  <Printer className="w-4 h-4" />
                  <span>Imprimer</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenReportTab}
                  className="px-3.5 py-2 bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 font-bold text-xs uppercase tracking-wider rounded-xl transition-all flex items-center gap-1.5 cursor-pointer"
                  title="Ouvrir dans un nouvel onglet plein écran"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Nouvel onglet</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadReportHtml}
                  className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-xs uppercase tracking-wider rounded-xl transition-all flex items-center gap-1.5 cursor-pointer"
                  title="Télécharger le fichier HTML/PDF autonome pour archivage"
                >
                  <Download className="w-4 h-4" />
                  <span>Télécharger HTML/PDF</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopySummary}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-bold text-xs uppercase tracking-wider rounded-xl transition-all flex items-center gap-1.5 cursor-pointer"
                  title="Copier le texte récapitulatif pour message ou email"
                >
                  <Copy className="w-4 h-4" />
                  <span>Copier</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowPrintModal(false)}
                  className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Printable Document Preview Canvas (100% Light/White Design) */}
            <div className="flex-1 overflow-y-auto p-6 sm:p-8 bg-slate-100/50">
              <div className="bg-white border border-slate-200 rounded-xl p-8 shadow-xs max-w-4xl mx-auto print-clean">
                {/* Document Header */}
                <div className="border-b-2 border-amber-500 pb-4 mb-6 flex flex-col sm:flex-row justify-between sm:items-end gap-3">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-widest text-amber-700 bg-amber-50 px-2.5 py-1 rounded-md border border-amber-200 inline-block mb-1.5">
                      Rapport Officiel SMI • Fond
                    </span>
                    <h2 className="text-xl font-black uppercase text-slate-900 tracking-tight">
                      Cockpit Exécutif — Avancement Chantiers
                    </h2>
                    <p className="text-xs text-slate-500 font-semibold mt-1">
                      Période d'analyse : <strong className="text-slate-800">{selectedMonth === 'all' ? 'Historique Global Complet' : formatMonthLabel(selectedMonth)}</strong>
                    </p>
                  </div>
                  <div className="text-left sm:text-right text-[11px] text-slate-500 font-medium">
                    <div>Date d'émission : <span className="font-bold text-slate-700">{new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}</span></div>
                    <div>Site opérationnel : <span className="font-bold text-slate-700">Imiter SMI</span></div>
                  </div>
                </div>

                {/* KPI Overview Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block">Avancement Global</span>
                    <p className="text-xl font-black text-slate-900 mt-1">{fmtNum(siteMetrics.totalMeterage)} m</p>
                    <span className="text-[11px] font-bold text-slate-500">sur {fmtNum(siteMetrics.totalPlanned)} m ({siteMetrics.progressPercent}%)</span>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block">Volées Réalisées</span>
                    <p className="text-xl font-black text-slate-900 mt-1">{siteMetrics.totalRounds}</p>
                    <span className="text-[11px] font-bold text-slate-500">{siteMetrics.rounds18m} × 1,8 m | {siteMetrics.rounds24m} × 2,4 m</span>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block">Qualité &amp; Succès</span>
                    <p className="text-xl font-black text-emerald-700 mt-1">{siteMetrics.successRate}%</p>
                    <span className="text-[11px] font-bold text-slate-500">{siteMetrics.failedRounds} volée(s) ratée(s)</span>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block">Rendement Moyen</span>
                    <div className="mt-1"><YieldByBar meterage18={siteMetrics.meterage18m} rounds18={siteMetrics.rounds18m} meterage24={siteMetrics.meterage24m} rounds24={siteMetrics.rounds24m} size="lg" layout="row" /></div>
                    <span className="text-[11px] font-bold text-slate-500">{fmtNum(siteMetrics.anfoPerMeter)} kg ANFO/m</span>
                  </div>
                </div>

                {/* Detailed Sectors and Chantiers Tables */}
                <div className="space-y-6">
                  {['Bure Imiter Est', 'Imiter 2', 'Imiter 1'].map(secName => {
                    const secChs = activeChantiers.filter(c => secName === 'Bure Imiter Est' ? (c.sector === 'Bure Imiter Est' || c.sector === 'Imiter Est') : c.sector === secName);
                    const secStats = sectorSummaries.find(s => s.key === (secName === 'Bure Imiter Est' ? 'imiter_est' : secName === 'Imiter 2' ? 'imiter_2' : 'imiter_1'));

                    return (
                      <div key={secName} className="border border-slate-200 rounded-xl overflow-hidden">
                        <div className="bg-slate-50 border-b border-slate-200 px-4 py-2.5 flex flex-wrap justify-between items-center gap-2">
                          <span className="text-xs font-black uppercase tracking-wide text-slate-900 flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />
                            {secName} ({secChs.length} chantier{secChs.length > 1 ? 's' : ''})
                          </span>
                          <span className="text-xs font-extrabold text-slate-600 font-mono">
                            {fmtNum(secStats?.totalMeterage || 0)} m / {fmtNum(secStats?.totalPlanned || 0)} m ({secStats?.progressPercent || 0}%) • <YieldByBar meterage18={secStats?.meterage18m || 0} rounds18={secStats?.rounds18m || 0} meterage24={secStats?.meterage24m || 0} rounds24={secStats?.rounds24m || 0} size="sm" layout="row" showCount={false} />
                          </span>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs border-collapse">
                            <thead>
                              <tr className="bg-slate-100/70 border-b border-slate-200 text-[10px] font-black uppercase text-slate-600">
                                <th className="py-2.5 px-3">Chantier</th>
                                <th className="py-2.5 px-3">Gabarit</th>
                                <th className="py-2.5 px-3 text-right">Réalisé (m)</th>
                                <th className="py-2.5 px-3 text-right">Objectif (m)</th>
                                <th className="py-2.5 px-3 text-right">Avancement</th>
                                <th className="py-2.5 px-3 text-center">Volées</th>
                                <th className="py-2.5 px-3 text-right">Cadence</th>
                                <th className="py-2.5 px-3 text-center">Statut</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {secChs.map(c => {
                                const cs = getChantierMonthBreakdown(c.id, selectedMonth);
                                // Métrage réel de la période affichée, même source que les autres colonnes de ce tableau
                                const p = c.plannedTotalMeterage > 0 ? Math.round((cs.totalMeterage / c.plannedTotalMeterage) * 100) : 0;
                                return (
                                  <tr key={c.id} className="hover:bg-slate-50/80 transition-colors">
                                    <td className="py-2.5 px-3 font-extrabold text-slate-900">{chantierLabel(c)}</td>
                                    <td className="py-2.5 px-3 font-semibold text-slate-600">{c.galleryType}</td>
                                    <td className="py-2.5 px-3 text-right font-black text-slate-900">{fmtNum(cs.totalMeterage)} m</td>
                                    <td className="py-2.5 px-3 text-right font-semibold text-slate-500">{fmtNum(c.plannedTotalMeterage)} m</td>
                                    <td className="py-2.5 px-3 text-right font-black text-amber-700">{p}%</td>
                                    <td className="py-2.5 px-3 text-center font-bold text-slate-700">{cs.totalRounds}</td>
                                    <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-800"><YieldByBar meterage18={cs.meterage18m} rounds18={cs.rounds18m} meterage24={cs.meterage24m} rounds24={cs.rounds24m} size="sm" showCount={false} /></td>
                                    <td className="py-2.5 px-3 text-center">
                                      <span className={`inline-block px-2 py-0.5 rounded text-[9px] font-black uppercase ${
                                        c.status === 'fermé' 
                                          ? 'bg-rose-50 text-rose-700 border border-rose-200' 
                                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      }`}>
                                        {c.status === 'fermé' ? 'Clôturé' : 'Actif'}
                                      </span>
                                      {c.status === 'fermé' && c.closedAt && (
                                        <div className="text-[8px] text-slate-400 font-semibold mt-0.5">
                                          {new Date(c.closedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}
                                        </div>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Footer notice */}
                <div className="mt-8 pt-4 border-t border-slate-200 text-center text-[10px] text-slate-400 font-semibold">
                  Direction Technique SMI • Rapport de Contrôle &amp; Avancement Chantiers Fond • Données temps réel synchronisées
                </div>
              </div>
            </div>

            {/* Modal Bottom Helper Bar */}
            <div className="bg-slate-50 border-t border-slate-200 px-6 py-3 flex flex-wrap justify-between items-center gap-3 text-xs text-slate-500 font-medium">
              <span className="inline-flex items-center gap-1.5"><Lightbulb className="w-3.5 h-3.5 text-amber-500" /> Format adapté pour l'impression A4 et l'export PDF haute résolution.</span>
              <button
                type="button"
                onClick={() => setShowPrintModal(false)}
                className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold rounded-lg text-xs uppercase tracking-wider transition-colors cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Real-time Mining Rounds & Historical Blast Modal */}
      {selectedChantierForVolees && (
        <ChantierVoleeModal
          isOpen={!!selectedChantierForVolees}
          onClose={() => setSelectedChantierForVolees(null)}
          chantier={selectedChantierForVolees}
          {...getChantierVoleeData(
            selectedChantierForVolees.id,
            selectedChantierForVolees.plannedTotalMeterage
          )}
        />
      )}

      {/* Slide-Over Executive Drill-Down Inspection Drawer */}
      <>
        {focusedChantier && renderChantierSlideOver()}
      </>

      {/* Lightbox Aperçu Croquis Géométrique */}
      {previewCroquis && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div
            className="bg-white w-full max-w-4xl rounded-2xl border border-slate-200 shadow-2xl overflow-hidden relative flex flex-col max-h-[90vh]"
          >
            <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-amber-500/20 text-amber-400 rounded-xl border border-amber-500/30">
                  <ImageIcon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black uppercase tracking-tight text-white">
                    Croquis Géométrique — Chantier {previewCroquis.name}
                  </h3>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Secteur : {previewCroquis.sector}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setPreviewCroquis(null)}
                className="p-1.5 hover:bg-white/10 rounded-lg transition-colors cursor-pointer text-slate-400 hover:text-white"
                title="Fermer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 bg-slate-950 flex items-center justify-center overflow-auto flex-1">
              <img
                src={previewCroquis.url}
                alt={`Croquis géométrique ${previewCroquis.name}`}
                className="max-h-[70vh] w-auto object-contain rounded-xl shadow-2xl border border-slate-800"
              />
            </div>
            <div className="bg-slate-50 px-6 py-3 border-t border-slate-200 flex justify-between items-center text-xs text-slate-500">
              <span>Croquis officiel d'implantation &amp; géométrie du front</span>
              <button
                onClick={() => setPreviewCroquis(null)}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
