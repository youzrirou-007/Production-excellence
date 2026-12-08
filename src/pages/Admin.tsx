import React, { useState, useEffect, useMemo, useDeferredValue, lazy, Suspense } from 'react';
import { OperationRulesPanel } from '../components/admin/OperationRulesPanel';
import { Plus, Search, Trash2, X, HardHat, Filter, Edit2, Check, Users, Briefcase, ChevronDown, Tractor, ClipboardList, Settings, Lock, Unlock, Eraser, AlertTriangle, Ruler, Zap, Bomb, Save, Clock, CheckCircle2, XCircle, Ban, Activity } from 'lucide-react';
import { collection, query, onSnapshot, deleteDoc, doc, getDocs, orderBy, limit, updateDoc, setDoc, collectionGroup, deleteField } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { approvePlanningUnlock, rejectPlanningUnlock, formatDateTimeFr, approveApprovalRequest, rejectApprovalRequest, APPROVAL_TYPE_LABEL, type ApprovalRequest } from '../lib/approvals';
import { actorFromAuth, commitWithAudit, type AuditedOp } from '../lib/auditTrail';
import { fmtKg } from '../lib/formatNumber';
import { serverIso, serverNow, serverTodayStr } from '../lib/serverClock';
import { isFutureMonth, validateClosure } from '../lib/closureRules';
import bannerExcellenceImg from '../assets/images/Banner excellence.jpg';
import { YIELD_THRESHOLDS_DEFAULTS, setYieldThresholds } from '../lib/yieldClassification';
import { EXPLOSIFS_ECART_TOLERANCE_DEFAULT, setExplosifsTolerancePct } from '../lib/explosifsDeviation';
import { FREE_WINDOW_HOURS_DEFAULT, setFreeWindowHours } from '../lib/operationalDelays';
import { REPORT_SITE_NAME_DEFAULT, setReportSiteName } from '../lib/reportBranding';
import { WagonsTargetPanel } from '../components/WagonsTargetPanel';
import { WagonsTargetEntry, normalizeWagonsHistory } from '../lib/wagonsTarget';
import { getExplosifsData } from './TechniqueMiniere/explosifsCalc';
import { ROTATION_SECTORS, DEFAULT_PUMPING_POINTS, type PumpingPoint } from '../lib/rotation';
import { confirmDialog, infoDialog } from '../components/ConfirmHost';

interface Employee {
  id: string;
  matricule: string;
  nom: string;
  prenom: string;
  fonction: string;
  status: 'actif' | 'inactif';
  sector: string; // "Imiter 1" | "Imiter 2" | "Imiter Est" | "Imiter Est Bure" | "Atelier / Surface" | "Non assigné"
  currentPost: 'Poste 1' | 'Poste 2' | 'Poste 3';
  rotationGroup?: string;
}

// Hierarchy-perfect definition representing literal roles of interest
const ROLES = [
  { id: 'RESPONSABLE_CHANTIER', label: 'Responsable de Chantiers' },
  { id: 'SECRETAIRE_CHANTIER', label: 'Secrétaire de Chantiers' },
  { id: 'MAGASINIER', label: 'Magasinier' },
  { id: 'CHEF', label: 'Chef de Poste' },
  { id: 'BOUTEFEU', label: 'Boutefeu / Boutefeux' },
  { id: 'MINEUR', label: 'Mineur' },
  { id: 'TREUILLISTE', label: 'Treuilliste' },
  { id: 'CONDUCTEUR_ENGIN', label: "Conducteur d'Engins" },
  { id: 'MECANICIEN', label: 'Mécanicien' },
  { id: 'AIDE_MINEUR', label: 'Aide Mineur' },
  { id: 'CHAUDRONNIER', label: 'Chaudronnier' },
  { id: 'ELECTRICIEN', label: 'Électricien' },
  { id: 'OUVRIER', label: 'Ouvrier' },
  { id: 'POMPISTE', label: 'Pompiste' }
];

const SECTORS = [
  { id: 'Imiter 1', label: 'Imiter 1' },
  { id: 'Imiter 2', label: 'Imiter 2' },
  { id: 'Imiter Est', label: 'Imiter Est' },
  { id: 'Atelier / Surface', label: 'Atelier / Surface' },
  { id: 'Non assigné', label: 'Non assigné' }
];

// Onglet « Comptes & accès » : l'ancienne page Configuration (validation des comptes, rôles, suspensions).
const Configuration = lazy(() => import('./Configuration').then((m) => ({ default: m.Configuration })));
// Télémétrie du dossier public (super-administrateur seul) : chargée seulement à l'ouverture de l'onglet.
const DossierTelemetry = lazy(() => import('../components/admin/DossierTelemetry').then((m) => ({ default: m.DossierTelemetry })));

/** Le matricule sert d'identifiant de document : pas de « / », pas de valeurs réservées. */
const matriculeProblem = (m: string): string | null => {
  if (!m) return 'Le matricule est obligatoire.';
  if (/[\/\\]/.test(m)) return 'Le matricule ne peut pas contenir « / » ni « \\ ».';
  if (m === '.' || m === '..' || m.length > 40) return 'Matricule invalide (40 caractères au plus).';
  return null;
};

export type AdminSubTab = 'effectifs' | 'parametres' | 'demandes' | 'comptes' | 'telemetrie';

export const Admin: React.FC<{ initialSubTab?: AdminSubTab }> = ({ initialSubTab }) => {
  const { user, profile } = useAuth();

  // Accès par onglet : Effectifs et Paramètres = Superadmin seul ; Demandes et Comptes & accès = Direction + Superadmin.
  const isSuperAdmin = profile?.role === 'admin';
  const canSeeDemandes = profile?.role === 'admin' || profile?.role === 'direction';
  // Télémétrie du dossier : réservée au super-administrateur (même e-mail que les règles Firestore > isSuperAdmin()).
  const isOwner = user?.email?.toLowerCase() === 'youzrirou@gmail.com';
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSectorFilter, setSelectedSectorFilter] = useState<string>('Tous');
  const [selectedRoleFilter, setSelectedRoleFilter] = useState<string>('Tous');
  const [showAdd, setShowAdd] = useState(false);

  type AdminConfirmRequest = {
    show: boolean;
    title: string;
    message: string;
    actionType: 'delete_employee' | 'close_month' | 'reopen_month';
    payload?: { id?: string; name?: string; month?: string; closureDate?: string; closure?: any; archive?: boolean; count?: number; };
  };

  const runAdminConfirm = async (
    actionType: AdminConfirmRequest['actionType'],
    payload: AdminConfirmRequest['payload']
  ) => {
        if (actionType === 'delete_employee' && payload?.id) {
          try {
            if (payload.archive) {
              // Le collaborateur figure dans des plannings / registres : sa fiche est conservée (Inactif) pour que son nom
              // reste affiché dans tous les anciens rapports. Il n'est plus proposé en saisie.
              // Action et trace : un seul lot (tout ou rien).
              await commitWithAudit([{ type: 'update', ref: doc(db, 'personnel', payload.id), data: { status: 'inactif', retireLe: serverIso(), retirePar: user?.email || '' } }], actorFromAuth(user, profile), 'EFFECTIF_RETRAIT', `Retrait du collaborateur ${payload.id} (${payload.name || ''}) : fiche conservée en Inactif, présent dans ${payload.count || 0} journée(s).`, { matricule: payload.id });
              showCustomAlert('success', `${payload.name || payload.id} est retiré de l'effectif actif. Son nom reste visible dans les anciens rapports.`);
            } else {
              // Action et trace : un seul lot (tout ou rien).
              await commitWithAudit([{ type: 'delete', ref: doc(db, 'personnel', payload.id) }], actorFromAuth(user, profile), 'EFFECTIF_SUPPRESSION', `Suppression du collaborateur ${payload.id} (${payload.name || ''}), sans historique.`, { matricule: payload.id });
            }
          } catch (err: any) {
            console.error("Error deleting employee: ", err);
            showCustomAlert('error', `Erreur lors de la suppression : ${err.message}`);
          }
        } else if (actionType === 'close_month' && payload?.month && payload?.closureDate) {
          const m = payload.month;
          const closureDate = payload.closureDate;
          const closureProblem = validateClosure(m, closureDate, serverTodayStr(), closures);
          if (closureProblem) {
            showCustomAlert('warning', closureProblem);
            return;
          }
          try {
            const closedAtIso = serverIso();
            // Action et trace : un seul lot (tout ou rien).
            await commitWithAudit([{ type: 'set', ref: doc(db, 'settings', 'closures'), data: {
              [m]: {
                closedBy: user?.displayName || user?.email || 'Administrateur SMI',
                closedAt: closedAtIso,
                closureDate,
                month: m
              }
            }, options: { merge: true } }], actorFromAuth(user, profile),
              'CLOTURE_MOIS',
              `Clôture du mois ${m} (date de clôture ${closureDate}).`,
              { month: m, closureDate });
            showCustomAlert('success', `Mois ${m} clôturé.`);
          } catch (err: any) {
            showCustomAlert('error', `Erreur lors de la clôture : ${err.message}`);
          }
        } else if (actionType === 'reopen_month' && payload?.month) {
          const m = payload.month;
          const cls = payload.closure;
          try {
            // Action et trace : un seul lot (tout ou rien).
            await commitWithAudit([{ type: 'update', ref: doc(db, 'settings', 'closures'), data: { [m]: deleteField() } }], actorFromAuth(user, profile),
              'REOUVERTURE_MOIS',
              `Réouverture du mois ${m} (clôturé à l'origine par ${cls?.closedBy || '—'}).`,
              { month: m, originalClosedBy: cls?.closedBy || '', originalClosedAt: cls?.closedAt || '' });
            showCustomAlert('success', `Mois ${m} réouvert avec succès.`);
          } catch (err: any) {
            showCustomAlert('error', `Erreur lors de la réouverture : ${err.message}`);
          }
        }
  };

  // Confirmation : fenêtre unique de la plateforme (ConfirmHost), puis exécution de l'action.
  const setAdminConfirm = (req: AdminConfirmRequest) => {
    void confirmDialog({
      title: req.title,
      message: req.message,
      tone: 'danger',
      confirmLabel: req.actionType === 'delete_employee' ? (req.payload?.archive ? 'Retirer (garder l\'historique)' : 'Supprimer') : req.actionType === 'close_month' ? 'Clôturer le mois' : 'Rouvrir le mois',
    }).then((ok) => { if (ok) void runAdminConfirm(req.actionType, req.payload); });
  };

  const showCustomAlert = (type: 'success' | 'error' | 'warning' | 'info', message: string) => {
    void infoDialog({
      title: type === 'success' ? 'Succès' : type === 'error' ? 'Erreur' : type === 'warning' ? 'Attention' : 'Information',
      message,
      tone: type === 'success' ? 'success' : type === 'error' ? 'danger' : 'info',
    });
  };

  const [loading, setLoading] = useState(false);
  const [activeAdminSubTab, setActiveAdminSubTab] = useState<AdminSubTab>(
    initialSubTab || (profile?.role === 'admin' ? 'effectifs' : 'comptes')
  );
  // Un lien externe (cloche : « compte en attente ») peut demander l'onglet Comptes & accès, même si la page est déjà ouverte.
  useEffect(() => { if (initialSubTab) setActiveAdminSubTab(initialSubTab); }, [initialSubTab]);
  // Onglet réellement affiché : la Direction n'a que « Comptes & accès » et « Demandes » (jamais Effectifs ni Paramètres).
  const subTab: AdminSubTab = activeAdminSubTab === 'telemetrie'
    ? (isOwner ? 'telemetrie' : (isSuperAdmin ? 'effectifs' : 'comptes'))
    : isSuperAdmin
      ? activeAdminSubTab
      : (activeAdminSubTab === 'demandes' ? 'demandes' : 'comptes');

  // Modification Requests State
  const [requests, setRequests] = useState<any[]>([]);

  // Realtime subscription to modification requests subcollections group
  useEffect(() => {
    const q = query(collectionGroup(db, 'modification_requests'));
    const unsub = onSnapshot(q, (snapshot) => {
      const list: any[] = [];
      snapshot.forEach(docSnap => {
        const parentPath = docSnap.ref.parent.parent;
        const dateId = parentPath ? parentPath.id : 'unknown';
        list.push({
          id: docSnap.id,
          dateId,
          refPath: docSnap.ref.path,
          ...docSnap.data()
        });
      });
      list.sort((a, b) => new Date(b.requestedAt || 0).getTime() - new Date(a.requestedAt || 0).getTime());
      setRequests(list);
    }, (err) => {
      console.warn("Error listening all modification_requests:", err);
    });

    return () => unsub();
  }, []);

  // Autres demandes à décider (suppression d'un tir raté, descellement d'un registre, réouverture d'un mois) : collection approval_requests.
  const [approvalReqs, setApprovalReqs] = useState<ApprovalRequest[]>([]);
  const [busyReqId, setBusyReqId] = useState<string | null>(null);
  useEffect(() => {
    if (!canSeeDemandes) return;
    const q = query(collection(db, 'approval_requests'), orderBy('requestedAt', 'desc'), limit(100));
    const unsub = onSnapshot(q, (snap) => setApprovalReqs(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) } as ApprovalRequest))), () => setApprovalReqs([]));
    return () => unsub();
  }, [canSeeDemandes]);
  const pendingApprovals = approvalReqs.filter(r => r.status === 'pending');
  const pendingTotal = requests.filter(r => r.status === 'pending').length + pendingApprovals.length;

  const approveGenericRequest = async (req: ApprovalRequest) => {
    if (busyReqId) return;
    setBusyReqId(req.id);
    try {
      const res = await approveApprovalRequest(req, actorFromAuth(user, profile));
      showCustomAlert('success', res.outcome === 'executed' ? 'Demande approuvée et exécutée.' : "Cette demande est devenue sans objet (élément déjà modifié). Rien n'a été supprimé.");
    } catch (err: any) {
      showCustomAlert('error', err?.message || "L'approbation a échoué. Rien n'a été modifié.");
    } finally {
      setBusyReqId(null);
    }
  };

  const approveRequest = async (req: any) => {
    if (busyReqId) return;
    setBusyReqId(req.id || req.refPath || 'planning');
    try {
      const until = await approvePlanningUnlock(
        { refPath: req.refPath, dateId: req.dateId, requestedBy: req.requestedBy, reason: req.reason },
        actorFromAuth(user, profile)
      );
      showCustomAlert('success', `Demande approuvée pour le ${req.dateId} ! L'édition est permise pendant 24 h, jusqu'au ${formatDateTimeFr(until)}.`);
    } catch (err: any) {
      console.error("Error approving request:", err);
      showCustomAlert('error', err?.message || "Une erreur est survenue lors de l'approbation.");
    } finally {
      setBusyReqId(null);
    }
  };

  const handleRejectClick = (req: any) => {
    setRejectTargetRequest(req);
    setRejectReasonInput('');
    setIsRejectModalOpen(true);
  };

  const rejectRequestConfirmed = async () => {
    if (!rejectTargetRequest) return;
    const reason = rejectReasonInput.trim();
    if (!reason) {
      showCustomAlert('warning', "Le motif de rejet est obligatoire.");
      return;
    }

    if (busyReqId) return;
    setBusyReqId('reject');
    try {
      const req = rejectTargetRequest;
      if (req.__generic) {
        await rejectApprovalRequest(req.__generic as ApprovalRequest, actorFromAuth(user, profile), reason);
      } else {
        await rejectPlanningUnlock(
          { refPath: req.refPath, dateId: req.dateId, requestedBy: req.requestedBy },
          actorFromAuth(user, profile),
          reason
        );
      }

      setIsRejectModalOpen(false);
      setRejectTargetRequest(null);
      setRejectReasonInput('');
      showCustomAlert('success', "Demande rejetée avec succès.");
    } catch (err: any) {
      console.error("Error rejecting request:", err);
      showCustomAlert('error', err?.message || "Une erreur est survenue lors du rejet.");
    } finally {
      setBusyReqId(null);
    }
  };

  // Platform Settings State
  const [platformSettings, setPlatformSettings] = useState<{
    sectors: string[];
    engines: string[];
    /** engin → secteur (Imiter 1 / Imiter 2 / Imiter Est) : sert à la rotation des postes. */
    engineSectors?: Record<string, string>;
    /** Points de pompage par secteur (absent = valeurs par défaut de la rotation). */
    pumpingPoints?: PumpingPoint[];
    defaultWagonsTarget?: number;
    wagonsTargetHistory?: WagonsTargetEntry[];
    lhdBucketCapacities?: Record<string, number>;
  }>({
    sectors: ['Imiter 1', 'Imiter 2', 'Imiter Est', 'Atelier / Surface', 'Non assigné'],
    engines: ['ST2D 1', 'ST2D 3', 'ST2D 4', 'ST2D 5', 'ST2D 6', 'ST2G'],
    defaultWagonsTarget: 45,
    lhdBucketCapacities: {
      'ST2D 1': 1.7,
      'ST2D 3': 1.7,
      'ST2D 4': 1.7,
      'ST2D 5': 1.7,
      'ST2D 6': 1.7,
      'ST2G': 2.0,
    }
  });

  const [operationalSettings, setOperationalSettings] = useState<{
    advance_18m: number;
    advance_24m: number;
    // Bandeau « À surveiller » de la page Chantiers
    chantierAlertInactiveDays: number;
    chantierAlertFailedCount: number;
    chantierAlertFailedWindowDays: number;
    // Rotation : signaler un agent resté plus de N semaines au même poste
    rotationStuckWeeks: number;
  }>({
    advance_18m: 1.7,
    advance_24m: 2.3,
    chantierAlertInactiveDays: 4,
    chantierAlertFailedCount: 2,
    chantierAlertFailedWindowDays: 7,
    rotationStuckWeeks: 4,
  });

  // Réglages éditables (Superadmin) stockés dans settings/platform : seuils de rendement, tolérance explosifs, délai libre terrain.
  const [configEdits, setConfigEdits] = useState<{
    yP18: number; yF18: number; yP24: number; yF24: number;
    tolerancePct: number; freeWindowHours: number; reportSiteName: string;
  }>({
    yP18: YIELD_THRESHOLDS_DEFAULTS['1.8m'].performant,
    yF18: YIELD_THRESHOLDS_DEFAULTS['1.8m'].faible,
    yP24: YIELD_THRESHOLDS_DEFAULTS['2.4m'].performant,
    yF24: YIELD_THRESHOLDS_DEFAULTS['2.4m'].faible,
    tolerancePct: EXPLOSIFS_ECART_TOLERANCE_DEFAULT,
    freeWindowHours: FREE_WINDOW_HOURS_DEFAULT,
    reportSiteName: REPORT_SITE_NAME_DEFAULT,
  });

  const [newEngine, setNewEngine] = useState('');
  const [newPumpSector, setNewPumpSector] = useState<string>(ROTATION_SECTORS[0]);
  const [newPumpLabel, setNewPumpLabel] = useState('');
  const [closures, setClosures] = useState<Record<string, any>>({});
  const [closureDateInputs, setClosureDateInputs] = useState<Record<string, string>>({});
  const [closureYear, setClosureYear] = useState<string>(() => serverTodayStr().substring(0, 4));

  // Reject request modal states
  const [isRejectModalOpen, setIsRejectModalOpen] = useState(false);
  const [rejectTargetRequest, setRejectTargetRequest] = useState<any | null>(null);
  const [rejectReasonInput, setRejectReasonInput] = useState('');

  // Listener for settings
  useEffect(() => {
    const unsubSettings = onSnapshot(doc(db, 'settings', 'platform'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setPlatformSettings({
          sectors: (data.sectors || ['Imiter 1', 'Imiter 2', 'Imiter Est', 'Atelier / Surface', 'Non assigné']).filter((s: string) => s !== 'Imiter Est Bure'),
          engines: data.engines || ['ST2D 1', 'ST2D 3', 'ST2D 4', 'ST2D 5', 'ST2D 6', 'ST2G'],
          engineSectors: data.engineSectors && typeof data.engineSectors === 'object' ? data.engineSectors : {},
          pumpingPoints: Array.isArray(data.pumpingPoints)
            ? data.pumpingPoints.filter((pt: any) => pt && typeof pt.id === 'string' && typeof pt.sector === 'string' && typeof pt.label === 'string' && pt.label.trim() !== '')
            : undefined,
          defaultWagonsTarget: data.defaultWagonsTarget !== undefined ? data.defaultWagonsTarget : 45,
          wagonsTargetHistory: normalizeWagonsHistory(data.wagonsTargetHistory),
          lhdBucketCapacities: (() => {
            const raw = data.lhdBucketCapacities || {};
            // Strip the legacy generic 'ST2D' key if present (superseded by numbered units)
            const { 'ST2D': _removed, ...rest } = raw;
            return Object.keys(rest).length > 0 ? rest : {
              'ST2D 1': 1.7,
              'ST2D 3': 1.7,
              'ST2D 4': 1.7,
              'ST2D 5': 1.7,
              'ST2D 6': 1.7,
              'ST2G': 2.0,
            };
          })()
        });

        // Seed des champs éditables (seuils / tolérance / délai) : valeur stockée sinon valeur par défaut du module.
        const yt = data.yieldThresholds || {};
        setConfigEdits({
          yP18: Number(yt?.['1.8m']?.performant) || YIELD_THRESHOLDS_DEFAULTS['1.8m'].performant,
          yF18: Number(yt?.['1.8m']?.faible) || YIELD_THRESHOLDS_DEFAULTS['1.8m'].faible,
          yP24: Number(yt?.['2.4m']?.performant) || YIELD_THRESHOLDS_DEFAULTS['2.4m'].performant,
          yF24: Number(yt?.['2.4m']?.faible) || YIELD_THRESHOLDS_DEFAULTS['2.4m'].faible,
          tolerancePct: Number(data.explosifsTolerancePct) || EXPLOSIFS_ECART_TOLERANCE_DEFAULT,
          freeWindowHours: Number(data.freeWindowHours) || FREE_WINDOW_HOURS_DEFAULT,
          reportSiteName: (typeof data.reportSiteName === 'string' && data.reportSiteName.trim() !== '') ? data.reportSiteName : REPORT_SITE_NAME_DEFAULT,
        });
      }
    }, (err) => {
      console.warn("Error loading settings:", err);
    });

    // Realtime monthly closures document listener
    const unsubClosures = onSnapshot(doc(db, 'settings', 'closures'), (docSnap) => {
      if (docSnap.exists()) {
        setClosures(docSnap.data());
      } else {
        setClosures({});
      }
    }, (err) => {
      console.warn("Error loading closures:", err);
    });

    const unsubOpSettings = onSnapshot(doc(db, 'platform_settings', 'config'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setOperationalSettings({
          advance_18m: data.advance_18m ?? 1.7,
          advance_24m: data.advance_24m ?? 2.3,
          chantierAlertInactiveDays: data.chantierAlertInactiveDays ?? 4,
          chantierAlertFailedCount: data.chantierAlertFailedCount ?? 2,
          chantierAlertFailedWindowDays: data.chantierAlertFailedWindowDays ?? 7,
          rotationStuckWeeks: data.rotationStuckWeeks ?? 4,
        });
      }
    }, (err) => {
      console.warn("Error loading operational settings:", err);
    });

    return () => {
      unsubSettings();
      unsubClosures();
      unsubOpSettings();
    };
  }, []);

  // Inline editing states
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    matricule: '',
    nom: '',
    prenom: '',
    fonction: 'MINEUR',
    sector: 'Non assigné',
    status: 'actif' as 'actif' | 'inactif',
    currentPost: 'Poste 1' as 'Poste 1' | 'Poste 2' | 'Poste 3',
    rotationGroup: 'default'
  });

  // RH Form init
  const [formData, setFormData] = useState({
    matricule: '',
    nom: '',
    prenom: '',
    fonction: 'MINEUR',
    sector: 'Non assigné',
    status: 'actif' as 'actif' | 'inactif',
    currentPost: 'Poste 1' as 'Poste 1' | 'Poste 2' | 'Poste 3',
    rotationGroup: 'default'
  });

  const [cleaningDuplicates, setCleaningDuplicates] = useState(false);

  // Purely read-only onSnapshot to eliminate race conditions and infinite loops
  useEffect(() => {
    const qEmp = query(collection(db, 'personnel'), orderBy('matricule', 'asc'));
    const unsubEmp = onSnapshot(qEmp, (snapshot) => {
      const list = snapshot.docs.map(doc => {
        const data = doc.data();
        return {
          id: doc.id,
          matricule: data.matricule || '',
          nom: data.nom || '',
          prenom: data.prenom || '',
          fonction: data.fonction || 'MINEUR',
          status: data.status || 'actif',
          sector: data.sector || 'Non assigné',
          currentPost: data.currentPost || 'Poste 1',
          rotationGroup: data.rotationGroup || 'default'
        } as Employee;
      });
      setEmployees(list);
    });

    return () => unsubEmp();
  }, []);

  // Dedicated deduplication and workforce cleanup routine
  const confirmCleanDuplicates = async () => {
    const ok = await confirmDialog({
      title: 'Nettoyer les doublons',
      message: `Les fiches qui partagent le même matricule seront regroupées : la fiche la plus complète est conservée, les champs manquants y sont repris des autres, puis les doublons sont supprimés.\n\nCette action est irréversible. Continuer ?`,
      tone: 'danger',
      confirmLabel: 'Nettoyer',
    });
    if (ok) void runDeduplicationAndCleanup(false);
  };

  const runDeduplicationAndCleanup = async (isAuto = false) => {
    setCleaningDuplicates(true);
    try {
      const snap = await getDocs(collection(db, 'personnel'));
      const docs = snap.docs;

      // Group documents by normalized matricule only (docs without a matricule are left untouched).
      const groups = new Map<string, Array<{ id: string; data: any; ref: any }>>();

      for (const d of docs) {
        const data = d.data();
        const rawMat = (data.matricule || '').trim().toUpperCase();
        // Group ONLY by matricule. Grouping by nom_prenom would fuse two distinct homonymous
        // employees who have no matricule and silently delete one of them — never do that.
        if (!rawMat) continue;

        if (!groups.has(rawMat)) {
          groups.set(rawMat, []);
        }
        groups.get(rawMat)!.push({ id: d.id, data, ref: d.ref });
      }

      let deletedCount = 0;
      let updatedCount = 0;
      // Toutes les écritures du nettoyage et leur trace partent dans un seul lot (tout ou rien).
      const cleanOps: AuditedOp[] = [];

      for (const [key, docList] of groups.entries()) {
        // Keep the document whose id equals the matricule; otherwise keep the richest one
        // (most non-empty fields), not just the first — getDocs order isn't guaranteed, so
        // docList[0] could be the emptiest and we'd delete the most complete record.
        const countFilledFields = (data: any) =>
          Object.values(data || {}).filter(v => v !== undefined && v !== null && String(v).trim() !== '').length;
        const keepDoc =
          docList.find(d => d.id === key) ||
          docList.reduce((best, d) => (countFilledFields(d.data) > countFilledFields(best.data) ? d : best), docList[0]);

        // Les champs vides de la fiche conservée sont complétés avec ceux des doublons avant leur suppression.
        const mergedFill: any = {};
        for (const duplicate of docList) {
          if (duplicate.id === keepDoc.id) continue;
          for (const [k, v] of Object.entries(duplicate.data || {})) {
            const keepVal = (keepDoc.data as any)?.[k];
            const empty = keepVal === undefined || keepVal === null || String(keepVal).trim() === '' || keepVal === 'Non assigné';
            if (empty && v !== undefined && v !== null && String(v).trim() !== '' && v !== 'Non assigné' && mergedFill[k] === undefined) mergedFill[k] = v;
          }
        }
        if (Object.keys(mergedFill).length > 0) {
          cleanOps.push({ type: 'update', ref: keepDoc.ref, data: mergedFill }); Object.assign(keepDoc.data, mergedFill);
        }

        // Delete all extra duplicate documents
        for (const duplicate of docList) {
          if (duplicate.id !== keepDoc.id) {
            cleanOps.push({ type: 'delete', ref: duplicate.ref });
            deletedCount++;
          }
        }

        // Clean fields of the kept document
        const currentData = keepDoc.data;
        const updates: any = {};

        // Unify 'Imiter Est Bure' into 'Imiter Est'
        if (currentData.sector === 'Imiter Est Bure') {
          updates.sector = 'Imiter Est';
        }

        if (Object.keys(updates).length > 0) {
          cleanOps.push({ type: 'update', ref: keepDoc.ref, data: updates });
          updatedCount++;
        }
      }

      const msg = `${deletedCount} doublons supprimés avec succès, ${updatedCount} affectations harmonisées.`;
      if (cleanOps.length > 0) await commitWithAudit(cleanOps, actorFromAuth(user, profile), 'EFFECTIF_NETTOYAGE_DOUBLONS', msg);
      if (!isAuto || deletedCount > 0) {
        showCustomAlert("success", `Nettoyage terminé : ${msg}`);
      }
    } catch (err: any) {
      console.error("Erreur nettoyage doublons:", err);
      if (!isAuto) {
        showCustomAlert("error", `Erreur lors de l'assainissement : ${err.message}`);
      }
    } finally {
      setCleaningDuplicates(false);
    }
  };

  // Deduplication is NOT run automatically on mount anymore: it deletes personnel documents, so
  // it must only run on an explicit admin click (the "Nettoyer les doublons" button, with confirm).

  // Detect duplicate matricules in real-time from active loaded employees
  const duplicateMatricules = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of employees) {
      const mat = (e.matricule || '').toUpperCase().trim();
      if (mat) {
        counts.set(mat, (counts.get(mat) || 0) + 1);
      }
    }
    const dupes: string[] = [];
    for (const [mat, count] of counts.entries()) {
      if (count > 1) dupes.push(mat);
    }
    return dupes;
  }, [employees]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.matricule || !formData.nom) return;

    const cleanMat = formData.matricule.trim().toUpperCase();
    const matProblem = matriculeProblem(cleanMat);
    if (matProblem) { showCustomAlert('warning', matProblem); return; }
    const existing = employees.find(emp => (emp.matricule || '').trim().toUpperCase() === cleanMat);
    if (existing) {
      showCustomAlert("warning", `Le matricule ${cleanMat} est déjà attribué à ${existing.nom} ${existing.prenom}.`);
      return;
    }

    setLoading(true);
    try {
      // Use matricule as document ID to guarantee uniqueness in Firestore
      // Ajout et trace : un seul lot (tout ou rien).
      await commitWithAudit([{ type: 'set', ref: doc(db, 'personnel', cleanMat), data: {
        matricule: cleanMat,
        nom: formData.nom.trim().toUpperCase(),
        prenom: formData.prenom.trim(),
        fonction: formData.fonction,
        sector: formData.sector || 'Non assigné',
        status: formData.status,
        currentPost: formData.currentPost || 'Poste 1',
        rotationGroup: formData.rotationGroup || 'default'
      } }], actorFromAuth(user, profile), 'EFFECTIF_AJOUT', `Ajout du collaborateur ${cleanMat} (${formData.nom.trim().toUpperCase()} ${formData.prenom.trim()}).`, { matricule: cleanMat });
      setShowAdd(false);
      setFormData({
        matricule: '',
        nom: '',
        prenom: '',
        fonction: 'MINEUR',
        sector: 'Non assigné',
        status: 'actif',
        currentPost: 'Poste 1',
        rotationGroup: 'default'
      });
      showCustomAlert("success", `Collaborateur ${cleanMat} ajouté avec succès.`);
    } catch (err: any) {
      console.error("Error adding employee: ", err);
      showCustomAlert("error", `Erreur d'ajout : ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const startEditing = (emp: Employee) => {
    setEditingId(emp.id);
    setEditForm({
      matricule: emp.matricule,
      nom: emp.nom,
      prenom: emp.prenom,
      fonction: emp.fonction,
      sector: emp.sector || 'Non assigné',
      status: emp.status,
      currentPost: emp.currentPost || 'Poste 1',
      rotationGroup: emp.rotationGroup || 'default'
    });
  };

  const handleSaveEdit = async (id: string) => {
    const newMat = editForm.matricule.trim().toUpperCase();
    const newNom = editForm.nom.trim().toUpperCase();

    // Validation (mirrors handleAdd): matricule and nom are mandatory.
    if (!newMat || !newNom) {
      showCustomAlert('warning', "Le matricule et le nom sont obligatoires.");
      return;
    }

    // The matricule is the document ID. If it changed, block collisions with another employee
    // and migrate the document (new ID) instead of only editing the field, otherwise the doc
    // would end up with id !== matricule and break deduplication / uniqueness checks.
    const matriculeChanged = newMat !== id;
    if (matriculeChanged) {
      const matProblem = matriculeProblem(newMat);
      if (matProblem) { showCustomAlert('warning', matProblem); return; }
      const collision = employees.find(emp => emp.id !== id && (emp.matricule || '').trim().toUpperCase() === newMat);
      if (collision) {
        showCustomAlert('warning', `Le matricule ${newMat} est déjà attribué à ${collision.nom} ${collision.prenom}.`);
        return;
      }
    }

    const payload = {
      matricule: newMat,
      nom: newNom,
      prenom: editForm.prenom.trim(),
      fonction: editForm.fonction,
      sector: editForm.sector,
      status: editForm.status,
      currentPost: editForm.currentPost,
      rotationGroup: editForm.rotationGroup
    };

    try {
      // Modification et trace : un seul lot (tout ou rien). Changement de matricule : nouvelle fiche + suppression
      // de l'ancienne dans le même lot, donc jamais de fiche perdue ou en double.
      const editOps: AuditedOp[] = matriculeChanged
        ? [{ type: 'set', ref: doc(db, 'personnel', newMat), data: payload }, { type: 'delete', ref: doc(db, 'personnel', id) }]
        : [{ type: 'update', ref: doc(db, 'personnel', id), data: payload }];
      await commitWithAudit(editOps, actorFromAuth(user, profile), 'EFFECTIF_MODIFICATION',
        `Modification du collaborateur ${id}${matriculeChanged ? ` (nouveau matricule ${newMat})` : ''} : ${newNom} ${payload.prenom}, ${payload.fonction}, ${payload.sector}, ${payload.status}.`, { matricule: newMat });
      setEditingId(null);
    } catch (err: any) {
      console.error("Error updating employee: ", err);
      showCustomAlert('error', `Erreur de mise à jour : ${err.message}`);
    }
  };

  const handleQuickUpdate = async (empId: string, field: 'sector' | 'currentPost', value: string) => {
    try {
      await updateDoc(doc(db, 'personnel', empId), {
        [field]: value
      });
    } catch (err: any) {
      console.error(`Error quick updating employee ${field}:`, err);
      showCustomAlert('error', `Erreur de mise à jour : ${err.message}`);
    }
  };

  const deleteEmployee = async (id: string, name: string) => {
    // Cherche le matricule dans les registres et plannings : s'il y figure, la fiche est conservée (Inactif).
    let count = 0;
    try {
      const needle = `"${(id || '').toUpperCase()}"`;
      const [prod, plan] = await Promise.all([getDocs(collection(db, 'production')), getDocs(collection(db, 'daily_planning_sheets'))]);
      [...prod.docs, ...plan.docs].forEach(d => { if (JSON.stringify(d.data()).toUpperCase().includes(needle)) count++; });
    } catch {
      showCustomAlert('error', "Impossible de vérifier l'historique de ce collaborateur. Réessayez avant de le retirer.");
      return;
    }
    setAdminConfirm({
      show: true,
      title: count > 0 ? 'Retirer un collaborateur (historique conservé)' : 'Supprimer un collaborateur',
      message: count > 0
        ? `"${name}" apparaît dans ${count} journée(s) de planning ou de registre.\n\nSa fiche sera conservée avec le statut Inactif : son nom et son prénom restent affichés dans tous les anciens rapports, et il n'est plus proposé en saisie.`
        : `"${name}" n'apparaît dans aucun planning ni registre.\n\nVoulez-vous vraiment le supprimer de l'effectif ? Cette action est irréversible.`,
      actionType: 'delete_employee',
      payload: { id, name, archive: count > 0, count }
    });
  };

  const getRoleLabel = (roleId: string) => {
    const safeId = roleId || '';
    const r = ROLES.find(item => item.id === safeId || item.label.toUpperCase() === safeId.toUpperCase());
    return r ? r.label : safeId;
  };

  const getRoleBadgeStyle = (roleId: string) => {
    const normalized = roleId?.toUpperCase() || '';
    if (normalized === 'BOUTEFEU') {
      return 'bg-amber-100 text-amber-900 border-amber-300';
    }
    if (normalized === 'CHEF' || normalized === 'CHEF_DE_POSTE') {
      return 'bg-red-50 text-red-700 border-[#8B0000]/20';
    }
    if (normalized.includes('RESPONSABLE')) {
      return 'bg-purple-50 text-purple-700 border-purple-200';
    }
    if (normalized.includes('SECRETAIRE')) {
      return 'bg-blue-50 text-blue-700 border-blue-200';
    }
    if (normalized === 'MAGASINIER') {
      return 'bg-amber-50 text-amber-700 border-amber-200';
    }
    if (normalized === 'MECANICIEN') {
      return 'bg-teal-50 text-teal-700 border-teal-200';
    }
    if (normalized === 'ELECTRICIEN') {
      return 'bg-yellow-50 text-yellow-800 border-yellow-200';
    }
    if (normalized === 'CHAUDRONNIER') {
      return 'bg-cyan-50 text-cyan-700 border-cyan-200';
    }
    if (normalized === 'CONDUCTEUR_ENGIN') {
      return 'bg-orange-50 text-orange-700 border-orange-200';
    }
    if (normalized === 'POMPISTE') {
      return 'bg-indigo-50 text-indigo-700 border-indigo-200';
    }
    return 'bg-slate-50 text-slate-700 border-slate-200';
  };

  // Filter & Search Logic with perfect hierarchy sorting
  const getSectorPriority = (sec: string | undefined): number => {
    if (!sec) return 99;
    const s = sec.toLowerCase().trim();
    if (s === 'imiter 2') return 1;
    if (s === 'imiter 1') return 2;
    if (s === 'imiter est') return 3;
    if (s === 'imiter est bure') return 4;
    if (s === 'atelier / surface') return 5;
    if (s === 'non assigné') return 6;
    return 99;
  };

  const getRolePriority = (roleId: string | undefined): number => {
    if (!roleId) return 99;
    const r = roleId.toUpperCase().trim();
    if (r === 'CHEF') return 1;
    if (r === 'BOUTEFEU') return 2;
    if (r === 'MINEUR') return 3;
    if (r === 'AIDE_MINEUR') return 4;
    if (r === 'CONDUCTEUR_ENGIN') return 5;
    if (r === 'TREUILLISTE') return 6;
    if (r === 'MECANICIEN') return 7;
    if (r === 'CHAUDRONNIER') return 8;
    if (r === 'ELECTRICIEN') return 9;
    if (r === 'POMPISTE') return 10;
    if (r === 'OUVRIER') return 11;
    if (r === 'SECRETAIRE_CHANTIER') return 12;
    if (r === 'MAGASINIER') return 13;
    if (r === 'RESPONSABLE_CHANTIER') return 14;
    return 99;
  };

  const compareMatricule = (m1: string, m2: string): number => {
    const s1 = m1 || '';
    const s2 = m2 || '';
    const n1 = parseInt(s1, 10);
    const n2 = parseInt(s2, 10);
    if (!isNaN(n1) && !isNaN(n2) && n1 !== n2) {
      return n1 - n2;
    }
    return s1.localeCompare(s2, 'fr', { numeric: true });
  };

  // La recherche est « différée » : la frappe reste fluide, la liste se recalcule juste après (et seulement si les données changent).
  const deferredSearch = useDeferredValue(searchQuery);
  const filteredEmployees = useMemo(() => employees.filter(emp => {
    // Guard every field: a single personnel doc with a missing matricule/nom/prenom would
    // otherwise throw on .toLowerCase() and crash the whole list (blank Admin page).
    const q = deferredSearch.toLowerCase();
    const matchesSearch =
      (emp.matricule || '').toLowerCase().includes(q) ||
      (emp.nom || '').toLowerCase().includes(q) ||
      (emp.prenom || '').toLowerCase().includes(q) ||
      getRoleLabel(emp.fonction).toLowerCase().includes(q);
    
    const matchesSector = selectedSectorFilter === 'Tous' || emp.sector?.toLowerCase() === selectedSectorFilter.toLowerCase();
    const matchesRole = selectedRoleFilter === 'Tous' || emp.fonction === selectedRoleFilter;
    
    return matchesSearch && matchesSector && matchesRole;
  }).sort((a, b) => {
    // 1. Sort by Sector priority: Imiter 2 first, then Imiter 1, then Imiter Est, then others
    const sectorA = getSectorPriority(a.sector);
    const sectorB = getSectorPriority(b.sector);
    if (sectorA !== sectorB) {
      return sectorA - sectorB;
    }
    
    // 2. Sort by Role priority inside sector
    const roleA = getRolePriority(a.fonction);
    const roleB = getRolePriority(b.fonction);
    if (roleA !== roleB) {
      return roleA - roleB;
    }
    
    // 3. Sort by Matricule ascending
    return compareMatricule(a.matricule, b.matricule);
  }), [employees, deferredSearch, selectedSectorFilter, selectedRoleFilter]);


  return (
    <div className="space-y-6">
      {/* Executive Page Header - Banner Excellence image background */}
      <div 
        id="admin-header-banner" 
        className="p-6 md:p-8 rounded-3xl shadow-xl border border-amber-500/30 relative overflow-hidden flex flex-col items-center justify-center text-center gap-6"
      >
        {/* Banner Image Background */}
        <div 
          className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none"
          style={{ backgroundImage: `url(${bannerExcellenceImg})` }}
        />

        <div className="relative z-10 w-full flex flex-col items-center justify-center text-center gap-6">

          {/* Centered Column: Header Title on One Line, Subtitle */}
          <div className="flex flex-col justify-center items-center text-center space-y-3.5 max-w-3xl px-2 mx-auto w-full">
            {/* Upper Decorative Gold Line */}
            <div className="subtle-glow-line w-full opacity-80" />
            
            {/* Premium Gold Shimmer Title */}
            <h1 className="gold-title my-1 select-none text-[15px] sm:text-lg md:text-[20px] lg:text-[22px] tracking-[0.06em] whitespace-normal sm:whitespace-nowrap leading-none text-center">
              {subTab === 'parametres' ? 'PARAMÈTRES DE LA PLATEFORME'
                : subTab === 'comptes' ? 'COMPTES ET ACCÈS'
                : subTab === 'demandes' ? 'DEMANDES À DÉCIDER'
                : subTab === 'telemetrie' ? 'TÉLÉMÉTRIE DU DOSSIER'
                : 'GESTION DU PERSONNEL'}
            </h1>
            
            {/* Lower Decorative Gold Line */}
            <div className="subtle-glow-line w-full opacity-80" />

            {/* Elegant Subtitle directly on banner */}
            <p className="uppercase tracking-[0.2em] my-1.5 block text-[9px] md:text-[10px] font-extrabold text-slate-700 text-center">
              {subTab === 'parametres' ? 'HYDROMINES • Règles de saisie, explosifs théoriques et clôtures'
                : subTab === 'comptes' ? 'HYDROMINES • Rôles, activations et suspensions'
                : subTab === 'demandes' ? 'HYDROMINES • Descellements et réouvertures de mois'
                : subTab === 'telemetrie' ? 'HYDROMINES • Ce que les visiteurs du dossier ont vu, lu et téléchargé'
                : 'HYDROMINES • Personnel, affectations et effectifs'}
            </p>
          </div>

          {/* Centered Controls: Tab controls & Seed/Add buttons */}
          <div className="flex flex-col items-center justify-center gap-4 w-full mx-auto">
            {/* Main Tab Controls styled as premium pills */}
            <div className="flex flex-wrap gap-1 p-1 bg-slate-100/95 backdrop-blur-md rounded-xl border border-slate-200 shadow-xs max-w-full justify-center">
              {isSuperAdmin && (
              <button
                onClick={() => setActiveAdminSubTab('effectifs')}
                className={`px-3 py-1.5 font-black text-[10px] uppercase tracking-wider transition-all rounded-lg cursor-pointer ${
                  subTab === 'effectifs' 
                    ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-sm' 
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                }`}
              >
                <ClipboardList className="w-3.5 h-3.5 inline-block mr-1 align-[-2px]" />Effectif
              </button>
              )}
              {isSuperAdmin && (
              <button
                onClick={() => setActiveAdminSubTab('parametres')}
                className={`px-3 py-1.5 font-black text-[10px] uppercase tracking-wider transition-all rounded-lg cursor-pointer ${
                  subTab === 'parametres' 
                    ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-sm' 
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                }`}
              >
                <Settings className="w-3.5 h-3.5 inline-block mr-1 align-[-2px]" />Paramètres
              </button>
              )}
              <button
                onClick={() => setActiveAdminSubTab('comptes')}
                className={`px-3 py-1.5 font-black text-[10px] uppercase tracking-wider transition-all rounded-lg cursor-pointer relative flex items-center gap-1.5 ${
                  subTab === 'comptes'
                    ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                }`}
              >
                <Users className="w-3.5 h-3.5 inline-block mr-1 align-[-2px]" />Comptes &amp; accès
              </button>
              {canSeeDemandes && (
                <button
                  onClick={() => setActiveAdminSubTab('demandes')}
                  className={`px-3 py-1.5 font-black text-[10px] uppercase tracking-wider transition-all rounded-lg relative flex items-center gap-1.5 cursor-pointer ${
                    subTab === 'demandes'
                      ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5 inline-block mr-1 align-[-2px]" />Demandes
                  {pendingTotal > 0 && (
                    <span className="bg-red-600 text-white font-extrabold text-[8px] rounded-full px-1.5 py-0.5 animate-bounce">
                      {pendingTotal}
                    </span>
                  )}
              {isOwner && (
                <button
                  onClick={() => setActiveAdminSubTab('telemetrie')}
                  className={`px-3 py-1.5 font-black text-[10px] uppercase tracking-wider transition-all rounded-lg cursor-pointer ${
                    subTab === 'telemetrie'
                      ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                  }`}
                >
                  <Activity className="w-3.5 h-3.5 inline-block mr-1 align-[-2px]" />Télémétrie
                </button>
              )}
                </button>
              )}
            </div>

            {isSuperAdmin && (
            <>
            {/* Seed and Add buttons container */}
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button 
                onClick={confirmCleanDuplicates}
                disabled={cleaningDuplicates}
                title="Supprimer les doublons et harmoniser l'effectif"
                className="px-3.5 py-2.5 rounded-xl text-amber-900 font-bold text-[10px] uppercase tracking-wider flex items-center justify-center gap-1.5 border border-amber-300 shadow-xs cursor-pointer bg-amber-50 hover:bg-amber-100 transition-colors disabled:opacity-50"
              >
                {cleaningDuplicates ? 'Nettoyage...' : <><Eraser className="w-3.5 h-3.5 inline-block mr-1 align-[-2px]" />{`Nettoyer Doublons${duplicateMatricules.length > 0 ? ` (${duplicateMatricules.length})` : ''}`}</>}
              </button>
              <button 
                onClick={() => setShowAdd(true)}
                className="px-5 py-2.5 rounded-xl text-slate-950 font-black text-[10.5px] uppercase tracking-wider flex items-center justify-center gap-1.5 border border-[#b8860b]/30 shadow-md cursor-pointer hover:scale-[1.02] active:scale-[0.98] bg-gradient-to-r from-[#b8860b] to-[#ffd700] hover:from-[#a07409] hover:to-[#e5bf4e]"
              >
                <Plus className="w-4 h-4 text-slate-950" /> Ajouter Effectif
              </button>
            </div>
            </>
            )}
          </div>
        </div>
      </div>

      {subTab === 'effectifs' ? (
        <>
          {/* DUPLICATE WARNING BANNER */}
          {duplicateMatricules.length > 0 && (
            <div className="bg-amber-50 border-2 border-amber-400 p-4 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-amber-200 text-amber-900 flex items-center justify-center font-black text-lg shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-xs font-black text-amber-950 uppercase tracking-wide">
                    {duplicateMatricules.length} matricules en doublon détectés dans la base
                  </h4>
                  <p className="text-[11px] text-amber-800 font-medium">
                    Exemples : <span className="font-bold">{duplicateMatricules.slice(0, 5).join(', ')}</span>... Cliquez sur le bouton ci-contre pour supprimer les doublons et ne conserver qu'une seule fiche unique par collaborateur.
                  </p>
                </div>
              </div>
              <button
                onClick={confirmCleanDuplicates}
                disabled={cleaningDuplicates}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-black uppercase tracking-wider rounded-lg shadow-sm shrink-0 flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {cleaningDuplicates ? 'Nettoyage en cours...' : 'Supprimer les doublons'}
              </button>
            </div>
          )}

          {/* SEARCH AND SECTOR QUICK TABS */}
          <div className="bg-white rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04),0_8px_24px_-18px_rgba(15,23,42,.35)] p-5 space-y-3 shadow-sm">
            <div className="flex flex-col md:flex-row gap-3 items-center justify-between">
              <div className="relative w-full md:max-w-md">
                <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Rechercher par nom, prénom, matricule, rôle..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-1.5 text-xs border border-slate-300 rounded-none outline-none focus:border-[#8B0000] focus:ring-1 focus:ring-[#8B0000]/15"
                />
              </div>

              <div className="text-[10.5px] font-bold text-slate-400">
                Total : <span className="text-slate-800 font-black">{filteredEmployees.length}</span> / {employees.length} collaborateurs
              </div>
            </div>

            {/* Sector Quick Filter Tags */}
            <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
              <span className="text-[9.5px] font-black uppercase text-slate-400 mr-2 tracking-wider flex items-center gap-1">
                <Filter className="w-3.5 h-3.5" /> Secteur d'affectation :
              </span>
              {['Tous', 'Imiter 1', 'Imiter 2', 'Imiter Est', 'Atelier / Surface', 'Non assigné'].map(sect => {
                const isSel = selectedSectorFilter === sect;
                return (
                  <button
                    key={sect}
                    onClick={() => setSelectedSectorFilter(sect)}
                    className={`px-3 py-1 font-bold text-[9.5px] uppercase tracking-wide transition-all border ${
                      isSel 
                        ? 'bg-[#8B0000] border-[#8B0000] text-white' 
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {sect}
                  </button>
                );
              })}
            </div>

            {/* Role Custom Select Dropdown Filter */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 border-t border-slate-100 pt-3 mt-2">
              <span className="text-[9.5px] font-black uppercase text-slate-400 tracking-wider flex items-center gap-1.5 shrink-0">
                <Briefcase className="w-3.5 h-3.5" /> Hiérarchie / Fonction :
              </span>
              <div className="relative w-full sm:max-w-xs">
                <select
                  value={selectedRoleFilter}
                  onChange={e => setSelectedRoleFilter(e.target.value)}
                  className="appearance-none w-full bg-white border border-slate-300 px-3.5 py-1.5 pr-9 font-bold text-[9.5px] uppercase tracking-wide text-slate-700 outline-none focus:border-[#8B0000] focus:ring-1 focus:ring-[#8B0000]/15 cursor-pointer rounded-none transition-colors"
                >
                  <option value="Tous">Tous les rôles ({employees.length})</option>
                  {ROLES.map(role => {
                    const count = employees.filter(emp => emp.fonction === role.id).length;
                    return (
                      <option key={role.id} value={role.id}>
                        {role.label} ({count})
                      </option>
                    );
                  })}
                </select>
                <div className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none flex items-center border-l border-slate-200 pl-1.5">
                  <ChevronDown className="w-3.5 h-3.5 text-[#8B0000]" />
                </div>
              </div>
            </div>
          </div>

          {/* COLLABORATIVES DATABASE TABLE */}
          <div className="bg-white border border-slate-200 shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                    <th className="px-5 py-3 text-[10px] font-black uppercase tracking-wider border-r border-slate-100">Matricule</th>
                    <th className="px-5 py-3 text-[10px] font-black uppercase tracking-wider border-r border-slate-100">Collaborateur</th>
                    <th className="px-5 py-3 text-[10px] font-black uppercase tracking-wider border-r border-slate-100">Hiérarchie / Fonction</th>
                    <th className="px-5 py-3 text-[10px] font-black uppercase tracking-wider border-r border-slate-100">Secteur / Rattachement</th>
                    <th className="px-5 py-3 text-[10px] font-black uppercase tracking-wider border-r border-slate-100">Poste actuel</th>
                    <th className="px-5 py-3 text-[10px] font-black uppercase tracking-wider border-r border-slate-100 text-center">Statut (Shift)</th>
                    <th className="px-5 py-3 text-[10px] font-black uppercase tracking-wider text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[11px]">
                  {filteredEmployees.map((emp) => (
                    <tr key={emp.id} className="hover:bg-slate-50/55 transition-colors group">
                      {editingId === emp.id ? (
                        <>
                          {/* INLINE EDIT MODE ACTIVE */}
                          <td className="px-4 py-2 border-r border-slate-100 font-mono">
                            {/* Matricule is the Firestore doc ID — read-only in edit mode */}
                            <span className="font-mono font-bold text-xs uppercase text-slate-500 select-none">{editForm.matricule}</span>
                          </td>
                          <td className="px-4 py-2 border-r border-slate-100">
                            <div className="flex gap-2">
                              <input
                                type="text"
                                placeholder="Nom"
                                value={editForm.nom}
                                onChange={e => setEditForm({ ...editForm, nom: e.target.value })}
                                className="w-28 bg-slate-50 border border-slate-300 px-2 py-1 font-semibold text-xs uppercase focus:border-[#8B0000] outline-none"
                              />
                              <input
                                type="text"
                                placeholder="Prénom"
                                value={editForm.prenom}
                                onChange={e => setEditForm({ ...editForm, prenom: e.target.value })}
                                className="w-28 bg-slate-50 border border-slate-300 px-2 py-1 font-semibold text-xs focus:border-[#8B0000] outline-none"
                              />
                            </div>
                          </td>
                          <td className="px-4 py-2 border-r border-slate-100">
                            <select
                              value={editForm.fonction}
                              onChange={e => setEditForm({ ...editForm, fonction: e.target.value })}
                              className="bg-slate-50 border border-slate-300 px-2 py-1 font-bold text-[10.5px] uppercase text-slate-800 focus:border-[#8B0000] outline-none"
                            >
                              {ROLES.map(r => (
                                <option key={r.id} value={r.id}>{r.label}</option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-2 border-r border-slate-100">
                            <select
                              value={editForm.sector}
                              onChange={e => setEditForm({ ...editForm, sector: e.target.value })}
                              className="bg-slate-50 border border-slate-300 px-2 py-1 font-bold text-[10px] uppercase text-slate-800 focus:border-[#8B0000] outline-none"
                            >
                              {SECTORS.map(s => (
                                <option key={s.id} value={s.id}>{s.label}</option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-2 border-r border-slate-100">
                            <select
                              value={editForm.currentPost}
                              onChange={e => setEditForm({ ...editForm, currentPost: e.target.value as any })}
                              className="bg-slate-50 border border-slate-300 px-2 py-1 font-bold text-[10px] uppercase text-slate-800 focus:border-[#8B0000] outline-none"
                            >
                              <option value="Poste 1">Poste 1</option>
                              <option value="Poste 2">Poste 2</option>
                              <option value="Poste 3">Poste 3</option>
                            </select>
                          </td>
                          <td className="px-4 py-2 border-r border-slate-100 text-center">
                            <select
                              value={editForm.status}
                              onChange={e => setEditForm({ ...editForm, status: e.target.value as any })}
                              className="bg-slate-50 border border-slate-300 px-1 py-1 font-bold text-[10px] uppercase text-slate-800 outline-none"
                            >
                              <option value="actif">Actif</option>
                              <option value="inactif">Inactif</option>
                            </select>
                          </td>
                          <td className="px-4 py-2 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1 px-1">
                              <button
                                onClick={() => handleSaveEdit(emp.id)}
                                className="bg-emerald-700 hover:bg-emerald-800 text-white font-black text-[9px] uppercase tracking-wider px-3 py-1.5 flex items-center gap-1 border-b-2 border-emerald-900 shadow-sm"
                              >
                                <Check className="w-3.5 h-3.5" /> Valider
                              </button>
                              <button
                                onClick={() => setEditingId(null)}
                                className="bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-[9px] uppercase tracking-wider px-2.5 py-1.5"
                              >
                                Annuler
                              </button>
                            </div>
                          </td>
                        </>
                      ) : (
                        <>
                          {/* STANDARD CELL DISPLAY */}
                          <td className="px-5 py-3 font-mono font-bold text-[#8B0000] border-r border-slate-100 text-[11px]">
                            {emp.matricule}
                          </td>
                          <td className="px-5 py-3 font-semibold text-slate-800 uppercase tracking-tight border-r border-slate-100">
                            {emp.nom} {emp.prenom}
                          </td>
                          <td className="px-5 py-3 border-r border-slate-100">
                            <span className={`inline-block px-2.5 py-0.5 border text-[9.5px] font-bold uppercase ${getRoleBadgeStyle(emp.fonction)}`}>
                              {getRoleLabel(emp.fonction)}
                            </span>
                          </td>
                          <td className="px-4 py-2 border-r border-slate-100">
                            <select
                              value={emp.sector || 'Non assigné'}
                              onChange={e => handleQuickUpdate(emp.id, 'sector', e.target.value)}
                              className="bg-slate-50 border border-slate-200 px-2 py-1 font-bold text-[10.5px] uppercase text-slate-700 outline-none focus:border-[#8B0000] hover:bg-slate-100 transition-colors cursor-pointer"
                            >
                              {SECTORS.map(s => (
                                <option key={s.id} value={s.id}>{s.label}</option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-2 border-r border-slate-100">
                            <select
                              value={emp.currentPost || 'Poste 1'}
                              onChange={e => handleQuickUpdate(emp.id, 'currentPost', e.target.value)}
                              className="bg-slate-50 border border-slate-200 px-2 py-1 font-bold text-[10.5px] uppercase text-slate-700 outline-none focus:border-[#8B0000] hover:bg-slate-100 transition-colors cursor-pointer"
                            >
                              <option value="Poste 1">Poste 1</option>
                              <option value="Poste 2">Poste 2</option>
                              <option value="Poste 3">Poste 3</option>
                            </select>
                          </td>
                          <td className="px-5 py-3 border-r border-slate-100 text-center">
                            <span className={`inline-flex items-center gap-1 text-[9.5px] font-black uppercase ${
                              emp.status === 'actif' ? 'text-emerald-700' : 'text-slate-400'
                            }`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${emp.status === 'actif' ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                              {emp.status}
                            </span>
                          </td>
                          <td className="px-5 py-2.5 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              <button 
                                onClick={() => startEditing(emp)}
                                className="p-1.5 rounded-none text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors"
                                title="Modifier les détails de la ligne"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button 
                                onClick={() => deleteEmployee(emp.id, `${emp.nom} ${emp.prenom}`)}
                                className="p-1.5 rounded-none text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors border-l border-slate-100 pl-2"
                                title="Supprimer définitivement"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                  {employees.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-20 px-6 bg-slate-50/40">
                        <div className="max-w-lg mx-auto space-y-4">
                          <div className="mx-auto w-12 h-12 rounded-full bg-amber-50 flex items-center justify-center text-[#b8860b]">
                            <Briefcase className="w-6 h-6" />
                          </div>
                          <h4 className="text-[17px] font-black tracking-[-.01em] text-slate-900">
                            Aucun collaborateur enregistré dans la base de données
                          </h4>
                          <p className="text-[11px] text-slate-500 leading-relaxed font-medium">
                            Ajoutez vos collaborateurs avec le bouton « Ajouter Effectif ».
                          </p>
                        </div>
                      </td>
                    </tr>
                  ) : filteredEmployees.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-10 text-slate-400 font-bold italic bg-slate-50/20">
                        Aucun collaborateur ne correspond à ces critères.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : subTab === 'parametres' ? (
        !isSuperAdmin ? (
          <div className="bg-white border border-slate-200 p-10 shadow-sm text-center space-y-3">
            <AlertTriangle className="w-10 h-10 text-[#8B0000] mx-auto" />
            <h3 className="text-[19px] font-black tracking-[-.015em] text-slate-900">Accès refusé</h3>
            <p className="text-xs font-bold text-slate-500 uppercase tracking-wider max-w-md mx-auto">
              L'onglet Paramètres est réservé au super-administrateur. Rapproche-toi de lui pour toute modification de la configuration de la plateforme.
            </p>
          </div>
        ) : (
        /* PARAMETERS PLATEFORME - EXTREMELY POLISHED SECTORS, ENGINES AND LUBRICANTS EDITOR */
        <div className="bg-white border border-slate-200 p-6 space-y-6 shadow-sm">
          <div className="border-b-2 border-slate-900 pb-3">
            <div className="text-[9.5px] font-black uppercase tracking-[.22em] text-[#B8860B]">Administration · Paramètres</div>
            <h3 className="text-[21px] font-black tracking-[-.015em] text-slate-900 mt-1">
              Paramètres globaux de la plateforme SMI
            </h3>
            <p className="text-[11.5px] text-slate-500 mt-1">
              Configuration des listes restrictives pour le Registre de poste (la saisie manuelle est interdite).
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            
            {/* CARD 1: ENGINS (LHD) */}
            <div className="rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04),0_8px_24px_-18px_rgba(15,23,42,.35)] p-5 space-y-3">
              <div className="flex items-center justify-between border-b pb-2">
                <span className="text-[11.5px] font-black uppercase text-slate-900 tracking-[.09em]">Engins de Charge (LHD)</span>
                <span className="font-mono text-[9px] font-bold text-slate-400">({platformSettings.engines.length} actifs)</span>
              </div>
              <div className="space-y-1 max-h-80 overflow-y-auto">
                {platformSettings.engines.map((eng, idx) => (
                  <div key={eng} className="flex justify-between items-center gap-2 py-1.5 px-2 bg-slate-50 border border-slate-100 font-bold text-xs uppercase text-slate-700">
                    <span>{eng}</span>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={platformSettings.engineSectors?.[eng] || ''}
                        onChange={async (e) => {
                          try {
                            const next = { ...(platformSettings.engineSectors || {}) };
                            if (e.target.value) next[eng] = e.target.value; else delete next[eng];
                            setPlatformSettings(prev => ({ ...prev, engineSectors: next }));
                            // mergeFields remplace toute la table engin → secteur (sans cela, un engin « détaché » resterait rattaché)
                            await setDoc(doc(db, 'settings', 'platform'), { engineSectors: next }, { mergeFields: ['engineSectors'] });
                          } catch (err) {
                            console.error("Erreur de rattachement de l'engin:", err);
                            showCustomAlert('error', "Le secteur de l'engin n'a pas pu être enregistré.");
                          }
                        }}
                        className={`text-[10px] font-bold border p-1 outline-none cursor-pointer normal-case ${platformSettings.engineSectors?.[eng] ? 'border-slate-300 bg-white text-slate-700' : 'border-amber-300 bg-amber-50 text-amber-800'}`}
                        title="Secteur où travaille cet engin"
                      >
                        <option value="">Sans secteur</option>
                        {ROTATION_SECTORS.map(sec => (<option key={sec} value={sec}>{sec}</option>))}
                      </select>
                      <button 
                        onClick={async () => {
                          try {
                            const updated = platformSettings.engines.filter((_, i) => i !== idx);
                            const nextSectors = { ...(platformSettings.engineSectors || {}) };
                            delete nextSectors[eng];
                            setPlatformSettings(prev => ({ ...prev, engines: updated, engineSectors: nextSectors }));
                            // Action et trace : un seul lot (tout ou rien).
                            await commitWithAudit([{ type: 'set', ref: doc(db, 'settings', 'platform'), data: { engines: updated, engineSectors: nextSectors }, options: { mergeFields: ['engines', 'engineSectors'] } }], actorFromAuth(user, profile), 'PARAMETRES_ENGIN_SUPPRIME', `Engin ${eng} retiré de la liste des engins.`);
                          } catch (err) {
                            console.error("Erreur de suppression de l'engin:", err);
                          }
                        }}
                        className="text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                        title="Supprimer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                {platformSettings.engines.length === 0 && (
                  <p className="text-[10px] text-slate-400 italic">Aucun engin configuré</p>
                )}
              </div>
              {platformSettings.engines.length > 0 && (() => {
                const attached = platformSettings.engines.filter(e => platformSettings.engineSectors?.[e]);
                const loose = platformSettings.engines.filter(e => !platformSettings.engineSectors?.[e]);
                if (attached.length === 0) {
                  return <p className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 p-2">Aucun engin n'est rattaché à un secteur : la rotation propose tous les engins à tous les conducteurs. Choisissez le secteur de chaque engin.</p>;
                }
                if (loose.length > 0) {
                  return <p className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 p-2">Sans secteur, donc non proposé dans la rotation : {loose.join(', ')}.</p>;
                }
                return <p className="text-[10px] font-semibold text-slate-400">Pour déplacer un engin vers un autre secteur, changez simplement son secteur ci-dessus : la rotation s'adapte.</p>;
              })()}
              <div className="flex gap-2 pt-2 border-t border-slate-100">
                <input 
                  type="text"
                  placeholder="Code engin (Ex: ST2G 1)..."
                  value={newEngine}
                  onChange={e => setNewEngine(e.target.value)}
                  className="flex-1 text-xs border border-slate-300 p-1.5 px-2 font-bold uppercase outline-none focus:border-[#8B0000]"
                />
                <button
                  onClick={async () => {
                    const trimmedEng = newEngine.trim();
                    if (trimmedEng) {
                      if (platformSettings.engines.some(e => e.toLowerCase() === trimmedEng.toLowerCase())) {
                        showCustomAlert('warning', `L'engin "${trimmedEng}" existe déjà.`);
                        return;
                      }
                      try {
                        const updated = [...platformSettings.engines, trimmedEng];
                        setPlatformSettings(prev => ({ ...prev, engines: updated }));
                        // Action et trace : un seul lot (tout ou rien).
                        await commitWithAudit([{ type: 'set', ref: doc(db, 'settings', 'platform'), data: { engines: updated }, options: { merge: true } }], actorFromAuth(user, profile), 'PARAMETRES_ENGIN_AJOUTE', `Engin ${trimmedEng} ajouté à la liste des engins.`);
                        setNewEngine('');
                      } catch (err) {
                        console.error("Erreur d'ajout de l'engin:", err);
                      }
                    }
                  }}
                  className="bg-[#141414] hover:bg-[#8B0000] text-white px-3 py-1.5 font-black text-xs uppercase transition-colors"
                >
                  Ajouter
                </button>
              </div>
            </div>

            {/* CARD 3: POINTS DE POMPAGE */}
            {(() => {
              const points: PumpingPoint[] = platformSettings.pumpingPoints ?? DEFAULT_PUMPING_POINTS;
              const savePoints = async (updated: PumpingPoint[]) => {
                setPlatformSettings(prev => ({ ...prev, pumpingPoints: updated }));
                await setDoc(doc(db, 'settings', 'platform'), { pumpingPoints: updated }, { merge: true });
              };
              return (
                <div className="rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04),0_8px_24px_-18px_rgba(15,23,42,.35)] p-5 space-y-3">
                  <div className="flex items-center justify-between border-b pb-2">
                    <span className="text-[11.5px] font-black uppercase text-slate-900 tracking-[.09em]">Points de Pompage</span>
                    <span className="font-mono text-[9px] font-bold text-slate-400">({points.length} actifs)</span>
                  </div>
                  <div className="space-y-1 max-h-60 overflow-y-auto">
                    {points.map(pt => (
                      <div key={pt.id} className="flex justify-between items-center gap-2 py-1.5 px-2 bg-slate-50 border border-slate-100 font-bold text-xs uppercase text-slate-700">
                        <span>{pt.label} <span className="text-[10px] normal-case text-slate-400 font-semibold">· {pt.sector}</span></span>
                        <button
                          onClick={async () => {
                            try {
                              await savePoints(points.filter(x => x.id !== pt.id));
                            } catch (err) {
                              console.error("Erreur de suppression du point de pompage:", err);
                              showCustomAlert('error', "Le point de pompage n'a pas pu être supprimé.");
                            }
                          }}
                          className="text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                          title="Supprimer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                    {points.length === 0 && (
                      <p className="text-[10px] text-slate-400 italic">Aucun point de pompage configuré</p>
                    )}
                  </div>
                  <p className="text-[10px] font-semibold text-slate-400">
                    Chaque point reçoit un pompiste du secteur, poste par poste, dans la rotation. Un nouveau point apparaît aussitôt dans « Rotation des Postes ».
                  </p>
                  <div className="flex flex-col gap-2 pt-2 border-t border-slate-100">
                    <div className="flex gap-2">
                      <select
                        value={newPumpSector}
                        onChange={e => setNewPumpSector(e.target.value)}
                        className="text-xs border border-slate-300 p-1.5 font-bold outline-none focus:border-[#8B0000] cursor-pointer"
                      >
                        {ROTATION_SECTORS.map(sec => (<option key={sec} value={sec}>{sec}</option>))}
                      </select>
                      <input
                        type="text"
                        placeholder="Point (Ex: Niveau 300)..."
                        value={newPumpLabel}
                        onChange={e => setNewPumpLabel(e.target.value)}
                        className="flex-1 min-w-0 text-xs border border-slate-300 p-1.5 px-2 font-bold uppercase outline-none focus:border-[#8B0000]"
                      />
                    </div>
                    <button
                      onClick={async () => {
                        const label = newPumpLabel.trim();
                        if (!label) return;
                        if (points.some(x => x.sector === newPumpSector && x.label.toLowerCase() === label.toLowerCase())) {
                          showCustomAlert('warning', `Le point "${label}" existe déjà dans ${newPumpSector}.`);
                          return;
                        }
                        try {
                          const slug = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
                          const id = `${slug(newPumpSector)}-${slug(label)}-${Date.now().toString(36)}`;
                          await savePoints([...points, { id, sector: newPumpSector, label }]);
                          setNewPumpLabel('');
                        } catch (err) {
                          console.error("Erreur d'ajout du point de pompage:", err);
                          showCustomAlert('error', "Le point de pompage n'a pas pu être ajouté.");
                        }
                      }}
                      className="bg-[#141414] hover:bg-[#8B0000] text-white px-3 py-1.5 font-black text-xs uppercase transition-colors"
                    >
                      Ajouter le point
                    </button>
                  </div>
                </div>
              );
            })()}

          </div>

          <WagonsTargetPanel
            settings={platformSettings}
            operator={user?.email || 'Administrateur'}
            operatorUid={user?.uid}
          />

          {/* SECTION: PARAMÈTRES OPÉRATIONNELS */}
          <OperationRulesPanel canEdit={isSuperAdmin} />

          <div className="border-t border-slate-100 pt-6 mt-5 space-y-4">
            <div className="border-b-2 border-slate-900 pb-3">
            <div className="text-[9.5px] font-black uppercase tracking-[.22em] text-[#B8860B]">Administration · Paramètres</div>
            <h4 className="text-[21px] font-black tracking-[-.015em] text-slate-900 mt-1 flex items-center gap-2">
              <Settings className="w-4 h-4" /> Paramètres Opérationnels
            </h4>
            <p className="text-[11.5px] text-slate-500">
              Configuration globale des rendements, KPI de minage et consommations d'explosifs théoriques.
            </p>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Groupe 1: Avancement par type de barre */}
              <div className="rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04),0_8px_24px_-18px_rgba(15,23,42,.35)] p-5 space-y-3">
                <h5 className="text-[11.5px] font-black uppercase text-slate-900 tracking-[.09em] border-b border-slate-100 pb-2 flex items-center gap-1.5">
                  <Ruler className="w-3.5 h-3.5" /> Avancement par barre
                </h5>
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col gap-1">
                    <label className="text-[9.5px] font-black uppercase tracking-[.1em] text-slate-400">Barre 1,8m (m)</label>
                    <input 
                      type="number" 
                      step="0.1" 
                      value={operationalSettings.advance_18m}
                      onChange={(e) => setOperationalSettings(prev => ({ ...prev, advance_18m: Number(e.target.value) || 0 }))}
                      className="h-9 rounded-lg border border-slate-200 px-3 text-[13px] font-semibold tabular-nums text-center outline-none focus:border-slate-900 bg-white"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[9.5px] font-black uppercase tracking-[.1em] text-slate-400">Barre 2,4m (m)</label>
                    <input 
                      type="number" 
                      step="0.1" 
                      value={operationalSettings.advance_24m}
                      onChange={(e) => setOperationalSettings(prev => ({ ...prev, advance_24m: Number(e.target.value) || 0 }))}
                      className="h-9 rounded-lg border border-slate-200 px-3 text-[13px] font-semibold tabular-nums text-center outline-none focus:border-slate-900 bg-white"
                    />
                  </div>
                </div>
              </div>

              {/* Seuils de rendement ÉDITABLES (src/lib/yieldClassification.ts). Appliqués à toutes les pages après enregistrement. */}
              <div className="rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04),0_8px_24px_-18px_rgba(15,23,42,.35)] p-5 space-y-3">
                <h5 className="text-[11.5px] font-black uppercase text-slate-900 tracking-[.09em] border-b border-slate-100 pb-2 flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5" /> KPI Barre 1,8 m (m/volée)
                </h5>
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col gap-1">
                    <label className="text-[9px] font-bold uppercase tracking-wider text-emerald-700">Performant ≥</label>
                    <input type="number" step="0.1" min="0" value={configEdits.yP18}
                      onChange={(e) => setConfigEdits(p => ({ ...p, yP18: Number(e.target.value) || 0 }))}
                      className="h-9 rounded-lg border border-slate-200 px-3 text-[13px] font-semibold tabular-nums text-center outline-none focus:border-slate-900 bg-white" />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[9px] font-bold uppercase tracking-wider text-rose-700">Faible ≤</label>
                    <input type="number" step="0.1" min="0" value={configEdits.yF18}
                      onChange={(e) => setConfigEdits(p => ({ ...p, yF18: Number(e.target.value) || 0 }))}
                      className="h-9 rounded-lg border border-slate-200 px-3 text-[13px] font-semibold tabular-nums text-center outline-none focus:border-slate-900 bg-white" />
                  </div>
                </div>
                <p className="text-[9px] text-slate-400 italic">Entre les deux : Acceptable.</p>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04),0_8px_24px_-18px_rgba(15,23,42,.35)] p-5 space-y-3">
                <h5 className="text-[11.5px] font-black uppercase text-slate-900 tracking-[.09em] border-b border-slate-100 pb-2 flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5" /> KPI Barre 2,4 m (m/volée)
                </h5>
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col gap-1">
                    <label className="text-[9px] font-bold uppercase tracking-wider text-emerald-700">Performant ≥</label>
                    <input type="number" step="0.1" min="0" value={configEdits.yP24}
                      onChange={(e) => setConfigEdits(p => ({ ...p, yP24: Number(e.target.value) || 0 }))}
                      className="h-9 rounded-lg border border-slate-200 px-3 text-[13px] font-semibold tabular-nums text-center outline-none focus:border-slate-900 bg-white" />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[9px] font-bold uppercase tracking-wider text-rose-700">Faible ≤</label>
                    <input type="number" step="0.1" min="0" value={configEdits.yF24}
                      onChange={(e) => setConfigEdits(p => ({ ...p, yF24: Number(e.target.value) || 0 }))}
                      className="h-9 rounded-lg border border-slate-200 px-3 text-[13px] font-semibold tabular-nums text-center outline-none focus:border-slate-900 bg-white" />
                  </div>
                </div>
                <p className="text-[9px] text-slate-400 italic">Entre les deux : Acceptable.</p>
              </div>

              {/* Tolérance écart explosifs ÉDITABLE (src/lib/explosifsDeviation.ts). */}
              <div className="rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04),0_8px_24px_-18px_rgba(15,23,42,.35)] p-5 space-y-3">
                <h5 className="text-[11.5px] font-black uppercase text-slate-900 tracking-[.09em] border-b border-slate-100 pb-2 flex items-center gap-1.5">
                  <Bomb className="w-3.5 h-3.5" /> Tolérance écart explosifs
                </h5>
                <div className="flex flex-col gap-1">
                  <label className="text-[9.5px] font-black uppercase tracking-[.1em] text-slate-400">± Pourcentage</label>
                  <input type="number" step="1" min="1" max="100" value={configEdits.tolerancePct}
                    onChange={(e) => setConfigEdits(p => ({ ...p, tolerancePct: Number(e.target.value) || 0 }))}
                    className="h-9 rounded-lg border border-slate-200 px-3 text-[13px] font-semibold tabular-nums text-center outline-none focus:border-slate-900 bg-white" />
                </div>
                <p className="text-[9px] text-slate-400 italic">Au-delà de ± cette valeur, l'écart ANFO réel / théorique est signalé (sur ou sous-consommation).</p>
              </div>

              {/* Délai libre terrain ÉDITABLE (src/lib/operationalDelays.ts). Les règles Firestore lisent la même valeur. */}
              <div className="rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04),0_8px_24px_-18px_rgba(15,23,42,.35)] p-5 space-y-3">
                <h5 className="text-[11.5px] font-black uppercase text-slate-900 tracking-[.09em] border-b border-slate-100 pb-2 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" /> Délai libre terrain
                </h5>
                <div className="flex flex-col gap-1">
                  <label className="text-[9.5px] font-black uppercase tracking-[.1em] text-slate-400">Heures</label>
                  <input type="number" step="1" min="1" value={configEdits.freeWindowHours}
                    onChange={(e) => setConfigEdits(p => ({ ...p, freeWindowHours: Number(e.target.value) || 0 }))}
                    className="h-9 rounded-lg border border-slate-200 px-3 text-[13px] font-semibold tabular-nums text-center outline-none focus:border-slate-900 bg-white" />
                </div>
                <p className="text-[9px] text-slate-400 italic">Fenêtre pendant laquelle le terrain supprime un tir raté ou descelle un registre sans validation. Au-delà : demande à la Direction.</p>
              </div>

              {/* Seuils du bandeau « À surveiller » de la page Chantiers (src/lib/chantierInsights.ts) */}
              <div className="rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04),0_8px_24px_-18px_rgba(15,23,42,.35)] p-5 space-y-3">
                <h5 className="text-[11.5px] font-black uppercase text-slate-900 tracking-[.09em] border-b border-slate-100 pb-2 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" /> Chantiers à surveiller
                </h5>
                <div className="grid grid-cols-3 gap-2">
                  <div className="flex flex-col gap-1">
                    <label className="text-[9.5px] font-black uppercase tracking-[.1em] text-slate-400">Sans volée (jours)</label>
                    <input type="number" step="1" min="1" value={operationalSettings.chantierAlertInactiveDays}
                      onChange={(e) => setOperationalSettings(p => ({ ...p, chantierAlertInactiveDays: Number(e.target.value) || 0 }))}
                      className="h-9 rounded-lg border border-slate-200 px-3 text-[13px] font-semibold tabular-nums text-center outline-none focus:border-slate-900 bg-white" />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[9.5px] font-black uppercase tracking-[.1em] text-slate-400">Volées ratées</label>
                    <input type="number" step="1" min="1" value={operationalSettings.chantierAlertFailedCount}
                      onChange={(e) => setOperationalSettings(p => ({ ...p, chantierAlertFailedCount: Number(e.target.value) || 0 }))}
                      className="h-9 rounded-lg border border-slate-200 px-3 text-[13px] font-semibold tabular-nums text-center outline-none focus:border-slate-900 bg-white" />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[9.5px] font-black uppercase tracking-[.1em] text-slate-400">En (jours)</label>
                    <input type="number" step="1" min="1" value={operationalSettings.chantierAlertFailedWindowDays}
                      onChange={(e) => setOperationalSettings(p => ({ ...p, chantierAlertFailedWindowDays: Number(e.target.value) || 0 }))}
                      className="h-9 rounded-lg border border-slate-200 px-3 text-[13px] font-semibold tabular-nums text-center outline-none focus:border-slate-900 bg-white" />
                  </div>
                </div>
                <p className="text-[9px] text-slate-400 italic">Un chantier ouvert est signalé s'il n'a aucune volée depuis ce nombre de jours, ou s'il cumule ce nombre de volées ratées sur la période indiquée. Le rendement en baisse 3 semaines de suite est toujours signalé. Les arrêts du ruban de galerie utilisent le même nombre de jours.</p>
                <div className="flex items-center gap-2 pt-2 border-t border-slate-200">
                  <label className="text-[9.5px] font-black uppercase tracking-[.1em] text-slate-400 flex-1">Rotation : signaler un agent au même poste depuis (semaines)</label>
                  <input type="number" step="1" min="2" max="8" value={operationalSettings.rotationStuckWeeks}
                    onChange={(e) => setOperationalSettings(p => ({ ...p, rotationStuckWeeks: Number(e.target.value) || 0 }))}
                    className="w-20 h-9 rounded-lg border border-slate-200 px-3 text-[13px] font-semibold tabular-nums text-center outline-none focus:border-slate-900 bg-white" />
                </div>
                <p className="text-[9px] text-slate-400 italic">Page Rotation, onglet « Historique 8 semaines » : un agent qui tourne normalement et reste au même poste depuis ce nombre de semaines est signalé (entre 2 et 8).</p>
              </div>

              {/* Nom de marque des rapports PDF ÉDITABLE (src/lib/reportBranding.ts). Appliqué aux rapports générés. */}
              <div className="rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04),0_8px_24px_-18px_rgba(15,23,42,.35)] p-5 space-y-3">
                <h5 className="text-[11.5px] font-black uppercase text-slate-900 tracking-[.09em] border-b border-slate-100 pb-2 flex items-center gap-1.5">
                  <Settings className="w-3.5 h-3.5" /> Nom du site (rapports PDF)
                </h5>
                <div className="flex flex-col gap-1">
                  <label className="text-[9.5px] font-black uppercase tracking-[.1em] text-slate-400">Nom affiché en tête des rapports</label>
                  <input type="text" value={configEdits.reportSiteName}
                    onChange={(e) => setConfigEdits(p => ({ ...p, reportSiteName: e.target.value }))}
                    placeholder={REPORT_SITE_NAME_DEFAULT}
                    className="text-xs border border-slate-300 p-2 font-black uppercase outline-none focus:border-[#8B0000] bg-white rounded shadow-xs" />
                </div>
                <p className="text-[9px] text-slate-400 italic">Nom affiché en en-tête et pied des rapports générés (consolidé, boulonnage, rotation, incident). Le logo de l'interface n'est pas concerné.</p>
              </div>

              {/* Explosifs : le calcul technique est la source unique (src/pages/TechniqueMiniere/explosifsCalc.ts) — lecture seule */}
              <div className="rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04),0_8px_24px_-18px_rgba(15,23,42,.35)] p-5 space-y-3 col-span-1 md:col-span-2 lg:col-span-2">
                <h5 className="text-[11.5px] font-black uppercase text-slate-900 tracking-[.09em] border-b border-slate-100 pb-2 flex items-center gap-1">
                  <Bomb className="w-3.5 h-3.5" /> Explosifs — calcul technique (lecture seule)
                </h5>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[10px] font-bold">
                  {(['9m2', '12m2'] as const).map(gab => (
                    <div key={gab} className="space-y-1.5">
                      <p className="uppercase text-slate-500 tracking-wider">Galerie {gab === '9m2' ? '9 m²' : '12 m²'}</p>
                      {(['1.8', '2.4'] as const).map(bar => {
                        const d = getExplosifsData(gab, bar);
                        return (
                          <div key={bar} className="flex justify-between gap-2 bg-white border border-slate-200 rounded px-2 py-1.5">
                            <span className="text-slate-600 uppercase">Barre {bar}m</span>
                            <span className="font-mono text-slate-800">{d.totalHoles} trous • {fmtKg(d.anfoKgTotal)} kg ANFO • {d.tovexCartouches} cart. TOVEX • {d.amorces} amorces</span>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
                <p className="text-[9px] text-slate-400 italic">Source unique : le calcul technique (Technique minière). Ces valeurs alimentent le pré-remplissage du registre et les analyses ; elles ne se saisissent plus ici.</p>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={async () => {
                  // Validation des seuils : « Performant » strictement supérieur à « Faible », toutes valeurs > 0.
                  const { yP18, yF18, yP24, yF24, tolerancePct, freeWindowHours, reportSiteName } = configEdits;
                  if (yP18 <= 0 || yF18 <= 0 || yP24 <= 0 || yF24 <= 0 || yP18 <= yF18 || yP24 <= yF24) {
                    showCustomAlert('warning', "Seuils invalides : « Performant » doit être supérieur à « Faible », et toutes les valeurs positives.");
                    return;
                  }
                  if (!(tolerancePct > 0 && tolerancePct <= 100)) {
                    showCustomAlert('warning', "La tolérance explosifs doit être comprise entre 1 et 100 %.");
                    return;
                  }
                  const { chantierAlertInactiveDays, chantierAlertFailedCount, chantierAlertFailedWindowDays } = operationalSettings;
                  if (!(Number(operationalSettings.rotationStuckWeeks) >= 2 && Number(operationalSettings.rotationStuckWeeks) <= 8)) {
                    showCustomAlert('warning', "Rotation : le nombre de semaines au même poste doit être compris entre 2 et 8.");
                    return;
                  }
                  if (!(chantierAlertInactiveDays >= 1 && chantierAlertFailedCount >= 1 && chantierAlertFailedWindowDays >= 1)) {
                    showCustomAlert('warning', "Chantiers à surveiller : chaque seuil doit être d'au moins 1.");
                    return;
                  }
                  if (!(freeWindowHours >= 1)) {
                    showCustomAlert('warning', "Le délai libre terrain doit être d'au moins 1 heure.");
                    return;
                  }
                  const adv18 = Number(operationalSettings.advance_18m);
                  const adv24 = Number(operationalSettings.advance_24m);
                  if (!(adv18 >= 0.5 && adv18 <= 3) || !(adv24 >= 0.5 && adv24 <= 4)) {
                    showCustomAlert('warning', "Avancement par barre invalide : entrez une valeur positive (barre de 1,8 m : entre 0,5 et 3 m ; barre de 2,4 m : entre 0,5 et 4 m).");
                    return;
                  }
                  try {
                    const cfgData = {
                      advance_18m: adv18,
                      advance_24m: adv24,
                      chantierAlertInactiveDays: Math.round(Number(operationalSettings.chantierAlertInactiveDays)) || 4,
                      chantierAlertFailedCount: Math.round(Number(operationalSettings.chantierAlertFailedCount)) || 2,
                      chantierAlertFailedWindowDays: Math.round(Number(operationalSettings.chantierAlertFailedWindowDays)) || 7,
                      rotationStuckWeeks: Math.round(Number(operationalSettings.rotationStuckWeeks)) || 4,
                    };

                    const yieldPayload = {
                      '1.8m': { performant: Number(yP18), faible: Number(yF18) },
                      '2.4m': { performant: Number(yP24), faible: Number(yF24) },
                    };
                    const siteNameClean = (reportSiteName || '').trim() || REPORT_SITE_NAME_DEFAULT;
                    const platData = {
                      yieldThresholds: yieldPayload,
                      explosifsTolerancePct: Number(tolerancePct),
                      freeWindowHours: Number(freeWindowHours),
                      reportSiteName: siteNameClean,
                    };

                    // Les deux réglages et leur trace : un seul lot (tout ou rien).
                    await commitWithAudit([
                      { type: 'set', ref: doc(db, 'platform_settings', 'config'), data: cfgData, options: { merge: true } },
                      { type: 'set', ref: doc(db, 'settings', 'platform'), data: platData, options: { merge: true } },
                    ], actorFromAuth(user, profile), 'PARAMETRES_MODIFIES',
                      `Paramètres opérationnels enregistrés : avancement 1,8 m = ${adv18} m, 2,4 m = ${adv24} m ; seuils de rendement 1,8 m (${yP18}/${yF18}) et 2,4 m (${yP24}/${yF24}) ; tolérance explosifs ${tolerancePct} % ; délai libre ${freeWindowHours} h ; rotation bloquée ${operationalSettings.rotationStuckWeeks} sem. ; chantiers à surveiller (${chantierAlertInactiveDays} j, ${chantierAlertFailedCount} ratés/${chantierAlertFailedWindowDays} j).`);
                    // Application immédiate dans cette session ; les autres postes appliquent au prochain chargement.
                    setYieldThresholds(yieldPayload);
                    setExplosifsTolerancePct(Number(tolerancePct));
                    setFreeWindowHours(Number(freeWindowHours));
                    setReportSiteName(siteNameClean);
                    showCustomAlert('success', "Paramètres opérationnels enregistrés avec succès !");
                  } catch (err) {
                    console.error("Erreur de sauvegarde des paramètres:", err);
                    showCustomAlert('error', "Une erreur est survenue lors de l'enregistrement des paramètres.");
                  }
                }}
                className="px-5 py-2.5 bg-[#8B0000] text-white text-[11px] font-black uppercase tracking-wider rounded-lg hover:bg-red-800 transition-colors flex items-center gap-2 shadow-sm"
              >
                <Save className="w-3.5 h-3.5 inline-block mr-1 align-[-2px]" />Enregistrer les paramètres opérationnels
              </button>
            </div>
          </div>

          {/* SECTION: CAPACITÉS DES ENGINS LHD */}
          <div className="border-t border-slate-100 pt-6 mt-5 space-y-2">
            <div className="border-b-2 border-slate-900 pb-3">
            <div className="text-[9.5px] font-black uppercase tracking-[.22em] text-[#B8860B]">Administration · Paramètres</div>
            <h4 className="text-[21px] font-black tracking-[-.015em] text-slate-900 mt-1 flex items-center gap-2">
              <Tractor className="w-3.5 h-3.5 text-slate-700" /> Capacités des Godets LHD (en m³ foisonné)
            </h4>
            <p className="text-[11.5px] text-slate-500">
              Définissez la capacité du godet par engin LHD, en m³ foisonné (déblai stérile). Valeurs actuelles : ST2D (ancienne, 3 t) ≈ 1,7 m³ · ST2G (nouvelle, 3,6 t) ≈ 2,0 m³.
            </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-3 bg-slate-50 border border-slate-200 p-4 rounded">
              {(() => {
                const DEFAULT_CAPS: Record<string, number> = {
                  'ST2D 1': 1.7, 'ST2D 3': 1.7, 'ST2D 4': 1.7, 'ST2D 5': 1.7, 'ST2D 6': 1.7, 'ST2G': 2.0,
                };
                // Per-engine default: ST2G ≈ 2.0, every ST2D ≈ 1.7. Never fall back to a flat 2.0,
                // which would silently inflate ST2D bucket capacity and skew Production volumes.
                const defaultCapFor = (k: string) => DEFAULT_CAPS[k] ?? (k.toUpperCase().startsWith('ST2G') ? 2.0 : 1.7);
                const caps = platformSettings.lhdBucketCapacities || DEFAULT_CAPS;
                // La grille suit la liste des engins : un LHD ajouté apparaît ici, un engin supprimé en disparaît.
                const lhdKeys: string[] = Array.from<string>(new Set<string>((platformSettings.engines || []).filter(e => /^ST2[DG]/i.test(String(e).trim())).map(e => String(e).toUpperCase().trim())));
                const gridKeys = (lhdKeys.length > 0 ? lhdKeys : Object.keys(platformSettings.lhdBucketCapacities || DEFAULT_CAPS)).filter(key => key !== 'ST2D');
                return gridKeys.map((key) => (
                  <div key={key} className="flex flex-col gap-1">
                    <label className="text-[9px] font-black uppercase tracking-wider text-slate-500 text-center">
                      {key}
                    </label>
                    <div className="flex items-center gap-1 justify-center">
                      <input
                        type="number"
                        min="0.1"
                        step="0.1"
                        value={caps[key] !== undefined ? caps[key] : defaultCapFor(key)}
                        onChange={(e) => {
                          // Saisie libre à l'écran ; l'enregistrement se fait à la sortie du champ, une fois la valeur validée.
                          const raw = e.target.value;
                          setPlatformSettings(prev => ({ ...prev, lhdBucketCapacities: { ...caps, [key]: raw === '' ? ('' as any) : Number(raw) } }));
                        }}
                        onBlur={async () => {
                          const val = Number(caps[key]);
                          if (!(val >= 0.1 && val <= 10)) {
                            setPlatformSettings(prev => ({ ...prev, lhdBucketCapacities: { ...caps, [key]: defaultCapFor(key) } }));
                            showCustomAlert('warning', `Capacité du godet ${key} invalide : entrez une valeur entre 0,1 et 10 m³.`);
                            return;
                          }
                          try {
                            // Action et trace : un seul lot (tout ou rien).
                            await commitWithAudit([{ type: 'set', ref: doc(db, 'settings', 'platform'), data: { lhdBucketCapacities: { ...caps, [key]: val } }, options: { merge: true } }], actorFromAuth(user, profile), 'PARAMETRES_GODET_LHD', `Capacité du godet ${key} réglée à ${val} m³.`);
                          } catch (err) {
                            console.error("Erreur de mise à jour lhdBucketCapacities:", err);
                            showCustomAlert('error', "La capacité du godet n'a pas pu être enregistrée.");
                          }
                        }}
                        className="w-16 text-xs border border-slate-300 p-1 font-black outline-none focus:border-[#8B0000] bg-white text-center rounded shadow-sm"
                      />
                      <span className="text-[9px] font-bold text-slate-500">m³</span>
                    </div>
                  </div>
                ));
              })()}
            </div>
          </div>

          {/* SECTION: CLÔTURE MENSUELLE DES ACTIVITÉS MINE */}
          <div className="border-t border-slate-100 pt-6 mt-5 space-y-2">
            <div className="border-b-2 border-slate-900 pb-3">
            <div className="text-[9.5px] font-black uppercase tracking-[.22em] text-[#B8860B]">Administration · Paramètres</div>
            <h4 className="text-[21px] font-black tracking-[-.015em] text-slate-900 mt-1 flex items-center gap-2">
              <Lock className="w-4 h-4" /> Clôture Mensuelle des Activités de Production &amp; Planning
            </h4>
            <p className="text-[11.5px] text-slate-500">
              Verrouiller définitivement l'ensemble des données d'un mois de l'exercice. Plus aucune modification ne sera autorisée après clôture.
            </p>
            </div>
<div className="flex items-center gap-2">
              <label className="text-[10px] font-black uppercase tracking-wider text-slate-500">Année</label>
              <select value={closureYear} onChange={(e) => setClosureYear(e.target.value)} className="text-xs border border-slate-300 bg-white px-2 py-1 font-bold rounded cursor-pointer" aria-label="Année de clôture">
                {[Number(serverTodayStr().substring(0, 4)) - 1, Number(serverTodayStr().substring(0, 4))].map(y => <option key={y} value={String(y)}>{y}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 p-4 rounded">
              {Array.from({ length: 12 }, (_, i) => `${closureYear}-${String(i + 1).padStart(2, '0')}`).map(m => {
                const closure = closures[m];
                return (
                  <div key={m} className={`flex flex-col justify-between p-3 border rounded text-xs ${closure ? 'bg-red-50/70 border-red-200' : 'bg-slate-100 border-slate-200'}`}>
                    <div className="flex items-center justify-between font-black uppercase tracking-wider">
                      <span>Mois : {m}</span>
                      {closure ? (
                        <span className="text-[9px] text-red-700 bg-red-100 px-1 py-0.5 rounded-sm font-extrabold uppercase inline-flex items-center gap-0.5"><Lock className="w-2.5 h-2.5" /> Clôturé</span>
                      ) : (
                        <span className="text-[9px] text-emerald-700 bg-emerald-50 px-1 py-0.5 rounded-sm font-extrabold uppercase inline-flex items-center gap-0.5"><Unlock className="w-2.5 h-2.5" /> Ouvert</span>
                      )}
                    </div>
                    {closure ? (
                      <div className="flex flex-col h-full justify-between">
                        <div className="mt-2 text-[9.5px] text-slate-500 font-medium">
                          Par : <strong className="text-slate-800">{closure.closedBy}</strong>
                          <br />
                          Le : {closure.closedAt ? formatDateTimeFr(closure.closedAt) : '—'}
                          {closure.closureDate && (<><br />Clôture au : <strong className="text-slate-800">{closure.closureDate}</strong></>)}
                        </div>
                        <button
                          onClick={() => {
                            setAdminConfirm({
                              show: true,
                              title: `Réouverture du mois ${m}`,
                              message: `IMPORTANT ! Voulez-vous vraiment rouvrir le mois de ${m} ?\n\nUne fois réouvert, les utilisateurs pourront à nouveau modifier les plannings et les registres journaliers pour ce mois.`,
                              actionType: 'reopen_month',
                              payload: { month: m, closure }
                            });
                          }}
                          className="mt-3.5 w-full bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[9.5px] uppercase py-1 px-2.5 transition-colors cursor-pointer text-center rounded border-0"
                        >
                          <Unlock className="w-3.5 h-3.5 inline-block mr-1 align-[-2px]" />Réouvrir le mois
                        </button>
                      </div>
                    ) : isFutureMonth(m, serverTodayStr()) ? (
                      <p className="mt-3.5 text-[10px] font-semibold text-slate-500">Mois à venir : on ne peut pas le clôturer.</p>
                    ) : (
                      <div className="flex flex-col gap-2 mt-3.5">
                        <label className="text-[9px] font-bold uppercase text-slate-500 leading-tight">
                          Date de clôture<br />(1er jour de la période suivante)
                        </label>
                        <input
                          type="date"
                          value={closureDateInputs[m] || `${m}-25`}
                          onChange={e => setClosureDateInputs(prev => ({ ...prev, [m]: e.target.value }))}
                          className="text-xs border border-slate-300 p-1.5 font-bold outline-none focus:border-[#8B0000] bg-white rounded w-full"
                        />
                        <button
                          onClick={() => {
                            const closureDate = (closureDateInputs[m] || `${m}-25`).trim();
                            const problem = validateClosure(m, closureDate, serverTodayStr(), closures);
                            if (problem) {
                              showCustomAlert('warning', problem);
                              return;
                            }
                            setAdminConfirm({
                              show: true,
                              title: `Clôture du mois ${m}`,
                              message: `ATTENTION ! Clôturer le mois ${m} ?\n\nDate de clôture : ${closureDate}\n(la production de CE jour-là comptera sur la période SUIVANTE — Règle B).\n\nToutes les fiches du mois ${m} seront verrouillées. Seule la Direction ou le Superadmin pourra le rouvrir.`,
                              actionType: 'close_month',
                              payload: { month: m, closureDate }
                            });
                          }}
                          className="w-full h-9 bg-slate-900 hover:bg-[#8B0000] text-white font-black text-[10.5px] uppercase tracking-[.06em] transition-colors cursor-pointer text-center rounded-lg border-0"
                        >
                          <Lock className="w-3.5 h-3.5 inline-block mr-1 align-[-2px]" />Clôturer le mois
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        )
      ) : subTab === 'demandes' ? (
        /* DEMANDES DE MODIFICATION TAB PANEL */
        <div className="bg-white border border-slate-200 p-6 space-y-6 shadow-sm font-sans">
          <div className="border-b border-slate-100 pb-3 flex justify-between items-center">
            <div>
              <h3 className="text-[19px] font-black tracking-[-.015em] text-slate-900">
                <Lock className="w-4 h-4 inline-block mr-1.5 align-[-3px]" />Demandes de Déverrouillage Exceptionnel (Niveau 2)
              </h3>
              <p className="text-[11.5px] text-slate-500 mt-1">
                Historique des demandes de dérogation sur les plannings de plus de 24 h. Le traitement se fait aussi depuis la cloche de l'en-tête.
              </p>
            </div>
            <span className="bg-red-50 text-red-800 font-black px-2.5 py-1 rounded text-xs select-none">
              {pendingTotal} en attente
            </span>
          </div>

          <div className="space-y-3">
            <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-700">Autres demandes à décider ({pendingApprovals.length})</h4>
            {pendingApprovals.length === 0 ? (
              <p className="text-[11px] text-slate-400 italic">Aucune demande de suppression de tir raté, de descellement de registre ou de réouverture de mois en attente.</p>
            ) : pendingApprovals.map(r => (
              <div key={r.id} className="border border-amber-200 bg-amber-50/50 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 text-xs">
                  <p className="font-black text-slate-800">{APPROVAL_TYPE_LABEL[r.type] || r.type} · {r.targetLabel || r.targetId}</p>
                  <p className="text-slate-600 font-semibold">Demandé par {r.requestedByName || r.requestedBy} le {formatDateTimeFr(r.requestedAt)}</p>
                  {r.reason && <p className="text-slate-500 italic">Motif : {r.reason}</p>}
                </div>
                <div className="flex gap-2 shrink-0">
                  <button type="button" disabled={!!busyReqId}
                    onClick={() => { setRejectTargetRequest({ __generic: r }); setRejectReasonInput(''); setIsRejectModalOpen(true); }}
                    className="px-3 py-1.5 border border-slate-300 bg-white text-slate-700 font-black text-[9px] uppercase tracking-wider disabled:opacity-50 cursor-pointer">Refuser</button>
                  <button type="button" disabled={!!busyReqId} onClick={() => approveGenericRequest(r)}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[9px] uppercase tracking-wider disabled:opacity-50 cursor-pointer">Approuver</button>
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-4">
            {requests.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed border-slate-200 rounded-xl">
                <CheckCircle2 className="w-10 h-10 mx-auto text-slate-300" />
                <p className="text-[11px] text-slate-400 font-black uppercase tracking-wider mt-2">Aucune demande soumise à ce jour</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {requests.map((req) => {
                  const reqDate = req.dateId.split('-').reverse().join('/');
                  const isPending = req.status === 'pending';
                  const isApproved = req.status === 'approved';
                  const isRejected = req.status === 'rejected';

                  // calculate remaining reopening time
                  let reopenTimeStr = '';
                  if (isApproved && req.reopenUntil) {
                    const diffMs = new Date(req.reopenUntil).getTime() - serverNow();
                    if (diffMs > 0) {
                      const mins = Math.ceil(diffMs / 1000 / 60);
                      reopenTimeStr = mins >= 60 ? `(Reste ${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, '0')} min)` : `(Reste ${mins} min)`;
                    } else {
                      reopenTimeStr = `(Expiré)`;
                    }
                  }

                  return (
                    <div 
                      key={req.id} 
                      className={`border p-4 rounded-2xl flex flex-col justify-between transition-all ${
                        isPending 
                          ? 'border-red-200 bg-red-50/20 shadow-xs' 
                          : isApproved 
                            ? 'border-emerald-200 bg-emerald-50/10' 
                            : 'border-slate-200 bg-slate-50/50'
                      }`}
                    >
                      <div className="space-y-3.5 flex-1 flex flex-col justify-between">
                        <div>
                          <div className="flex justify-between items-start">
                            <div>
                              <span className="bg-slate-900 text-white font-extrabold px-2.5 py-1 rounded-lg text-[9px] uppercase tracking-wider">
                                Planning du {reqDate}
                              </span>
                              <p className="text-[9.5px] text-slate-400 font-bold uppercase mt-1">
                                Par : {req.requestedBy}
                              </p>
                            </div>
                            <span className={`px-2 py-0.5 rounded text-[8.5px] font-black uppercase tracking-wider ${
                              isPending 
                                ? 'bg-amber-100 text-amber-800' 
                                : isApproved 
                                  ? 'bg-emerald-100 text-emerald-800' 
                                  : 'bg-red-100 text-red-800'
                            }`}>
                              {isPending ? <><Clock className="w-3 h-3 inline-block mr-1 align-[-2px]" />En attente</> : isApproved ? <><CheckCircle2 className="w-3 h-3 inline-block mr-1 align-[-2px]" />Approuvée</> : <><XCircle className="w-3 h-3 inline-block mr-1 align-[-2px]" />Rejetée</>}
                            </span>
                          </div>

                          <div className="bg-white border border-slate-100 p-3 rounded-xl mt-3">
                            <span className="text-[8.5px] font-black text-slate-400 uppercase tracking-widest block mb-1">Motif de déverrouillage</span>
                            <p className="text-[11px] text-slate-800 font-medium leading-relaxed italic">{req.reason}</p>
                          </div>
                        </div>

                        {/* Additional details for actions */}
                        {(isApproved || isRejected) && (
                          <div className="bg-slate-100/70 p-2.5 rounded-lg text-[9.5px] text-slate-600 font-medium space-y-0.5 mt-3">
                            <p>Traitée par : <strong>{req.approvedBy || req.rejectedBy}</strong></p>
                            {isApproved && <p>Autorisé jusqu'au : <strong>{formatDateTimeFr(req.reopenUntil)}</strong> <span className="text-emerald-700 font-bold">{reopenTimeStr}</span></p>}
                            {isRejected && <p>Motif du rejet : <strong className="text-red-700">{req.rejectReason}</strong></p>}
                          </div>
                        )}
                      </div>

                      {isPending && (
                        <div className="flex gap-2 mt-4 pt-3 border-t border-slate-200/65 justify-end bg-transparent">
                          <button
                            type="button"
                            onClick={() => handleRejectClick(req)}
                            className="bg-red-50 hover:bg-red-100 text-red-700 font-black px-3 py-1.5 rounded-lg text-[9px] uppercase tracking-wider transition-colors cursor-pointer border border-red-200"
                          >
                            Refuser
                          </button>
                          <button
                            type="button"
                            onClick={() => approveRequest(req)}
                            disabled={!!busyReqId}
                            className="disabled:opacity-50 bg-emerald-600 hover:bg-emerald-700 text-white font-black px-3.5 py-1.5 rounded-lg text-[9px] uppercase tracking-wider transition-all cursor-pointer shadow-xs"
                          >
                            Approuver (24 h)
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : subTab === 'telemetrie' ? (
        <Suspense fallback={<div className="py-16 text-center text-[11px] font-bold uppercase tracking-widest text-slate-400">Chargement de la télémétrie...</div>}>
          <DossierTelemetry />
        </Suspense>
      ) : subTab === 'comptes' ? (
        <Suspense fallback={<div className="py-16 text-center text-[11px] font-bold uppercase tracking-widest text-slate-400">Chargement des comptes...</div>}>
          <Configuration embedded />
        </Suspense>
      ) : null}

      {/* ADD COLLABORATOR DIALOG BOX - Reduced Heading Titles */}
      <>
        {showAdd && (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div 
              className="bg-white w-full max-w-md rounded-none border border-slate-200 p-6 shadow-2xl relative animate-fade-in"
            >
              <button 
                onClick={() => setShowAdd(false)} 
                className="absolute right-4 top-4 p-1 hover:bg-slate-100 text-slate-500 transition-colors"
              >
                <X className="w-5 h-5"/>
              </button>
              
              <div className="mb-4">
                <h3 className="text-sm font-bold tracking-tight text-slate-950 uppercase flex items-center gap-1.5">
                  <HardHat className="w-4 h-4 text-[#8B0000]" /> Nouveau Collaborateur
                </h3>
                <p className="text-[9.5px] text-slate-400 font-medium">Saisissez les informations d'affectation réglementaires.</p>
              </div>

              <form onSubmit={handleAdd} className="space-y-4">
                {/* Matricule */}
                <div className="space-y-1">
                  <label className="text-[9.5px] font-black uppercase tracking-wider text-slate-500 block">Matricule réglementaire *</label>
                  <input 
                    required 
                    placeholder="200" 
                    value={formData.matricule} 
                    onChange={e => setFormData({...formData, matricule: e.target.value})} 
                    className="w-full bg-slate-50 border border-slate-300 px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-[#8B0000] focus:ring-1 focus:ring-[#8B0000]/15" 
                  />
                </div>

                {/* Nom & Prénom */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[9.5px] font-black uppercase tracking-wider text-slate-500 block">Nom de famille *</label>
                    <input 
                      required 
                      placeholder="Ex: OUZRIROU" 
                      value={formData.nom} 
                      onChange={e => setFormData({...formData, nom: e.target.value})} 
                      className="w-full bg-slate-50 border border-slate-300 px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-[#8B0000]" 
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[9.5px] font-black uppercase tracking-wider text-slate-500 block">Prénom *</label>
                    <input 
                      required 
                      placeholder="Ex: Yahya" 
                      value={formData.prenom} 
                      onChange={e => setFormData({...formData, prenom: e.target.value})} 
                      className="w-full bg-slate-50 border border-slate-300 px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-[#8B0000]" 
                    />
                  </div>
                </div>

                {/* Role / Hierarchy Selection */}
                <div className="space-y-1">
                  <label className="text-[9.5px] font-black uppercase tracking-wider text-slate-500 block">Fonction (Échelon-Poste) *</label>
                  <select 
                    value={formData.fonction} 
                    onChange={e => setFormData({...formData, fonction: e.target.value})} 
                    className="w-full bg-slate-50 border border-slate-300 px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#8B0000] font-bold"
                  >
                    {ROLES.map(role => (
                      <option key={role.id} value={role.id}>{role.label}</option>
                    ))}
                  </select>
                </div>

                {/* Sector / Affectation Selection */}
                <div className="space-y-1">
                  <label className="text-[9.5px] font-black uppercase tracking-wider text-[#141414] block">Secteur / Gisement Principal *</label>
                  <select 
                    value={formData.sector} 
                    onChange={e => setFormData({...formData, sector: e.target.value})} 
                    className="w-full bg-slate-50 border border-slate-300 px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#8B0000] font-bold"
                  >
                    {SECTORS.map(sec => (
                      <option key={sec.id} value={sec.id}>{sec.label}</option>
                    ))}
                  </select>
                </div>

                {/* Poste actuel */}
                <div className="space-y-1">
                  <label className="text-[9.5px] font-black uppercase tracking-wider text-slate-500 block">Poste actuel *</label>
                  <select 
                    value={formData.currentPost} 
                    onChange={e => setFormData({...formData, currentPost: e.target.value as any})} 
                    className="w-full bg-slate-50 border border-slate-300 px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#8B0000] font-bold"
                  >
                    <option value="Poste 1">Poste 1</option>
                    <option value="Poste 2">Poste 2</option>
                    <option value="Poste 3">Poste 3</option>
                  </select>
                </div>

                {/* Shift status */}
                <div className="space-y-1">
                  <label className="text-[9.5px] font-black uppercase tracking-wider text-slate-500 block">Statut d'activité</label>
                  <select 
                    value={formData.status} 
                    onChange={e => setFormData({...formData, status: e.target.value as any})} 
                    className="w-full bg-slate-50 border border-slate-300 px-3 py-2 text-xs text-slate-800 outline-none"
                  >
                    <option value="actif">Actif (Inclus aux shifts)</option>
                    <option value="inactif">Inactif (Congé / Suspension)</option>
                  </select>
                </div>

                {/* Actions */}
                <div className="flex gap-2 pt-2">
                  <button 
                    type="button"
                    onClick={() => setShowAdd(false)}
                    className="flex-1 border border-slate-300 text-slate-600 font-bold py-2 text-[10px] uppercase transition-colors"
                  >
                    Annuler
                  </button>
                  <button 
                    type="submit" 
                    disabled={loading}
                    className="flex-1 bg-[#8B0000] text-white font-black py-2 text-[10px] uppercase tracking-wider transition-colors disabled:opacity-50"
                  >
                    {loading ? 'Création...' : 'Graver l\'Effectif'}
                  </button>
                </div>

              </form>
            </div>
          </div>
        )}
        {isRejectModalOpen && (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div 
              className="bg-white w-full max-w-md rounded-none border border-red-200 p-6 shadow-2xl relative animate-fade-in"
            >
              <button 
                onClick={() => {
                  setIsRejectModalOpen(false);
                  setRejectTargetRequest(null);
                  setRejectReasonInput('');
                }} 
                className="absolute right-4 top-4 p-1 hover:bg-slate-100 text-slate-500 transition-colors"
                type="button"
              >
                <X className="w-5 h-5"/>
              </button>
              
              <div className="mb-4">
                <h3 className="text-sm font-bold tracking-tight text-red-950 uppercase flex items-center gap-1.5">
                  <Ban className="w-5 h-5" /> Rejeter la demande
                </h3>
                <p className="text-[9.5px] text-slate-400 font-medium">Spécifiez le motif du rejet{rejectTargetRequest?.dateId ? ` pour la planification du ${rejectTargetRequest.dateId}` : ''}. Ce motif sera notifié à l'utilisateur.</p>
              </div>

              <div className="space-y-4">
                <div className="space-y-1">
                  <label className="text-[9.5px] font-black uppercase tracking-wider text-slate-500 block">Motif du rejet *</label>
                  <textarea 
                    rows={3}
                    required
                    placeholder="Ex: Les données de production de ce jour ont déjà été consolidées." 
                    value={rejectReasonInput} 
                    onChange={e => setRejectReasonInput(e.target.value)} 
                    className="w-full bg-slate-50 border border-slate-300 px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#8B0000] focus:ring-1 focus:ring-[#8B0000]/15 min-h-[80px]" 
                  />
                </div>

                <div className="flex gap-2 pt-2">
                  <button 
                    type="button"
                    onClick={() => {
                      setIsRejectModalOpen(false);
                      setRejectTargetRequest(null);
                      setRejectReasonInput('');
                    }}
                    className="flex-1 border border-slate-300 text-slate-600 font-bold py-2 text-[10px] uppercase transition-colors hover:bg-slate-50"
                  >
                    Annuler
                  </button>
                  <button 
                    type="button"
                    onClick={rejectRequestConfirmed}
                    disabled={!!busyReqId}
                    className="disabled:opacity-50 flex-1 bg-[#8B0000] text-white font-black py-2 text-[10px] uppercase tracking-wider transition-colors hover:bg-red-800"
                  >
                    Confirmer le rejet
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}


      </>
    </div>
  );
};
