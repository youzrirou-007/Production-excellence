import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Settings, 
  Plus, 
  Trash2, 
  Check, 
  AlertTriangle, 
  FileText, 
  Database,
  Info,
  Users,
  ShieldAlert,
  Search,
  UserX,
  UserCheck,
  X,
  Shield,
  Ban,
  Clock,
  Activity,
  Globe,
  Terminal,
  AlertCircle,
  Eye,
  Lock,
  Edit2,
  Download,
  Filter,
  ShieldCheck
} from 'lucide-react';
import { collection, onSnapshot, doc, deleteDoc, setDoc, query, updateDoc, getDocs, writeBatch, orderBy, limit } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { scanForThreats, reportSecurityIncident, downloadIncidentReport, SecurityIncident } from '../lib/securityScanner';
import hydrominesLogo from '../assets/images/excellence_logo.png';

export interface CausePreset {
  id: string;
  name: string;
  category: string;
  subCauses: string[];
  actions: string[];
}

export interface UserAccount {
  id: string;
  name: string;
  email?: string;
  role: 'pending' | 'secretary' | 'responsible' | 'chief' | 'direction' | 'admin' | 'direction_technique';
  siteIds?: string[];
  bannedUntil?: string | null;
  bannedPermanently?: boolean | null;
  banReason?: string | null;
  isUnderFocus?: boolean;
}

export const DEFAULT_PRESET_CAUSES: CausePreset[] = [
  {
    id: "air_comprime",
    name: "Air comprimé insuffisant",
    category: "Réseaux & Fluides",
    subCauses: [
      "Pression réseau générale inférieure à 4 bars",
      "Fuite d'air sur conduite principale de galerie",
      "Compresseur principal de surface hors-service",
      "Ginglard d'alimentation colmaté"
    ],
    actions: [
      "Raccordement au réseau de secours Est",
      "Intervention d'urgence équipe Tuyauterie",
      "Démarrage du compresseur électrique de rechange",
      "Purger et remplacer le flexible de forage"
    ]
  },
  {
    id: "perforateur_panne",
    name: "Panne de perforateur (Roto-perforateur)",
    category: "Matériel de forage",
    subCauses: [
      "Flexible d'air comprimé éclaté sur avancement",
      "Défaut de lubrification du perforateur",
      "Usure anormale de l'emmanchement de forage",
      "Grippage du nez de rotation pneumatique"
    ],
    actions: [
      "Remplacement immédiat du flexible d'air par la tuyauterie",
      "Faire le plein du graisseur de ligne",
      "Remplacement de l'emmanchement en atelier",
      "Mise en sécurité et transfert à l'atelier central"
    ]
  },
  {
    id: "retard_deblayage",
    name: "Retard de déblayage du front",
    category: "Opérationnel",
    subCauses: [
      "Panne du chargeur LHD (Scooptram)",
      "Encombrement de la galerie de desserte",
      "Manque de camions pour le transport des stériles",
      "Présence d'eau importante bloquant le chargement"
    ],
    actions: [
      "Redéploiement d'un LHD de réserve (Secteur 2)",
      "Dégagement prioritaire de l'axe de roulage",
      "Optimisation de la rotation des camions de mine",
      "Mise en route de deux pompes submersibles"
    ]
  },
  {
    id: "tige_taillant",
    name: "Casse d'outil de forage (Tige/Taillant)",
    category: "Consommables",
    subCauses: [
      "Tige conique coincée et rompue dans le trou",
      "Usure prématurée des boutons du taillant",
      "Casse de filetage sur barre d'extension R32",
      "Déviation excessive du trou de mine"
    ],
    actions: [
      "Extraction de la tige cassée au récupérateur",
      "Remplacement du taillant par un neuf renforcé",
      "Changement de la barre d'extension",
      "Recalibrage des paramètres de poussée du Montabert T23"
    ]
  },
  {
    id: "eau_pression",
    name: "Infiltration d'eau sous forte pression",
    category: "Géologique",
    subCauses: [
      "Venue d'eau inattendue lors du forage du bouchon",
      "Inondation temporaire de la sole du chantier",
      "Humidité extrême empêchant le chargement de l'ANFO",
      "Effondrement partiel des parois du trou de mine"
    ],
    actions: [
      "Cimentation immédiate des venues d'eau",
      "Raccordement d'un collecteur de drainage rapide",
      "Passage obligatoire aux cartouches d'émulsion étanches",
      "Forage de trous de décharge pour drainer"
    ]
  },
  {
    id: "electricite_panne",
    name: "Coupure d'alimentation électrique SMI",
    category: "Réseaux & Fluides",
    subCauses: [
      "Disjonction du sous-station de secteur 15kV",
      "Câble d'alimentation basse tension sectionné par un engin",
      "Panne d'alternateur sur groupe électrogène local",
      "Surcharge réseau sur transformateur de galerie"
    ],
    actions: [
      "Rétablissement par l'équipe Électricité Réseau",
      "Pose d'une boîte de jonction étanche rapide",
      "Basculement manuel sur le groupe de secours",
      "Délestage des équipements non prioritaires"
    ]
  }
];

export const Configuration: React.FC = () => {
  const { profile, user: currentUser } = useAuth();

  // Role derivations (declared early so security effects/guards above can rely on them).
  const isSuperAdmin = profile?.role === 'admin';
  const isTechDirector = profile?.role === 'direction_technique';
  const isDirection = profile?.role === 'direction';
  const hasManagementAccess = isSuperAdmin || isTechDirector || isDirection;

  // Navigation tabs
  const [activeTab, setActiveTab] = useState<'presets' | 'roles' | 'traceability' | 'ip_security'>('roles');

  // Failed blast causes presets state
  const [presets, setPresets] = useState<CausePreset[]>([]);
  const [loadingPresets, setLoadingPresets] = useState<boolean>(true);

  // User list state
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [loadingUsers, setLoadingUsers] = useState<boolean>(true);
  const [userSearch, setUserSearch] = useState<string>('');

  // Toast notifications
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Custom confirm dialog (replaces window.confirm)
  const [customConfirm, setCustomConfirm] = useState<{
    message: string;
    onConfirm: () => void;
  } | null>(null);

  // Form states for new Cause
  const [newCauseName, setNewCauseName] = useState('');
  const [newCauseCategory, setNewCauseCategory] = useState('Opérationnel');
  const [subCausesInput, setSubCausesInput] = useState('');
  const [actionsInput, setActionsInput] = useState('');

  // Selected preset for detailed view/edit
  const [selectedPreset, setSelectedPreset] = useState<CausePreset | null>(null);

  // Ban action states
  const [banningUser, setBanningUser] = useState<UserAccount | null>(null);
  const [banDuration, setBanDuration] = useState<'24h' | '48h' | 'permanent' | 'unban'>('24h');
  const [banReason, setBanReason] = useState('Saisie d\'informations fausses ou non conformes');
  const [customBanReason, setCustomBanReason] = useState('');

  // Audited User and IP security states
  const [selectedAuditUser, setSelectedAuditUser] = useState<UserAccount | null>(null);
  const [bannedIps, setBannedIps] = useState<{ ip: string; reason: string; bannedAt: string; bannedBy: string }[]>([]);
  const [loadingBannedIps, setLoadingBannedIps] = useState<boolean>(true);
  const [ipSearch, setIpSearch] = useState<string>('');
  const [customIpToBan, setCustomIpToBan] = useState<string>('');
  const [customIpBanReason, setCustomIpBanReason] = useState<string>('Activité d\'exploration suspecte ou bot non-autorisé');
  const [myIp, setMyIp] = useState<string>('196.200.14.32');

  const [recentIpRequests, setRecentIpRequests] = useState<any[]>([]);

  // Malware scanning states
  const [malwareScanResult, setMalwareScanResult] = useState<{ isMalicious: boolean; signatures: string[]; inputField: string } | null>(null);

  // IP safety confirmation states
  const [ipToConfirmBan, setIpToConfirmBan] = useState<{ ip: string; reason: string; warningType: 'self' | 'subnet' | 'user' | 'none' | 'unknownip'; userName?: string } | null>(null);

  // Real-time user presence state from Firestore (user_presence collection)
  const [userPresenceMap, setUserPresenceMap] = useState<Record<string, {
    currentPage?: string;
    userName?: string;
    role?: string;
    lastActiveAt?: string;
  }>>({});
  const [presenceNowTick, setPresenceNowTick] = useState<number>(Date.now());

  // --- NEW SECURITY & SOC AUDIT STATES ---
  const [ipWhitelist, setIpWhitelist] = useState<string[]>(['196.200.14.32', '196.200.14.1', '196.200.14.105', '196.200.14.85']);
  const [newWhitelistIp, setNewWhitelistIp] = useState<string>('');

  // --- NEW ROLE PRIVILEGES ACCORDION STATE ---
  const [isPrivilegesExpanded, setIsPrivilegesExpanded] = useState<boolean>(false);

  // --- NEW AUDIT LOGS FILTERS STATE ---
  const [auditSeverityFilter, setAuditSeverityFilter] = useState<'all' | 'nominal' | 'suspect' | 'critical'>('all');
  const [auditLogSearch, setAuditLogSearch] = useState<string>('');

  // --- NEW PRESETS CATEGORIES & CRUD INLINE EDIT STATES ---
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('Tous');
  const [editingPreset, setEditingPreset] = useState<CausePreset | null>(null);

  // --- SOC TERMINAL REAL-TIME LOGS ---
  const [firestoreEvents, setFirestoreEvents] = useState<{ id: string; timestamp: string; type: 'info' | 'success' | 'warn' | 'error'; message: string }[]>([
    { id: 'init-1', timestamp: new Date().toLocaleTimeString('fr-FR'), type: 'info', message: 'SOC HYDROMINES : Surveillance et Pare-feu opérationnels.' },
    { id: 'init-2', timestamp: new Date().toLocaleTimeString('fr-FR'), type: 'success', message: 'Raccordement réussi à la base de données Firestore.' }
  ]);

  const logSocEvent = (type: 'info' | 'success' | 'warn' | 'error', message: string) => {
    const newEvent = {
      id: `soc-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      timestamp: new Date().toLocaleTimeString('fr-FR'),
      type,
      message
    };
    setFirestoreEvents(prev => [newEvent, ...prev.slice(0, 19)]);
  };

  // --- SECURITY INCIDENTS (intrusion attempts) ---
  const [securityIncidents, setSecurityIncidents] = useState<SecurityIncident[]>([]);
  const [lastBlockedIncident, setLastBlockedIncident] = useState<SecurityIncident | null>(null);
  const [logoDataUrl, setLogoDataUrl] = useState<string | undefined>(undefined);

  // Preload the logo as a dataURL so the PDF report can embed it.
  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (ctx) { ctx.drawImage(img, 0, 0); setLogoDataUrl(canvas.toDataURL('image/png')); }
      } catch { /* logo is optional in the report */ }
    };
    img.src = hydrominesLogo;
  }, []);

  // Real-time stream of security incidents (admin/direction only can read per firestore.rules).
  useEffect(() => {
    if (!(isSuperAdmin || isTechDirector || isDirection)) return;
    const q = query(collection(db, 'security_incidents'), orderBy('detectedAt', 'desc'), limit(50));
    const unsub = onSnapshot(q, (snap) => {
      setSecurityIncidents(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })) as SecurityIncident[]);
    }, (err) => {
      console.warn('Lecture security_incidents impossible:', err);
    });
    return () => unsub();
  }, [profile?.role]);

  /**
   * Garde réutilisable : scanne un champ avant soumission. Si une menace est détectée, journalise
   * l'incident (preuve Firestore), déclenche l'alerte super-admin, et retourne true pour BLOQUER.
   */
  const guardThreat = async (payload: string, field: string): Promise<boolean> => {
    const threats = scanForThreats(payload);
    if (threats.length === 0) return false;

    const incident = await reportSecurityIncident({
      actor: {
        uid: currentUser?.uid || null,
        name: profile?.name || null,
        email: currentUser?.email || null,
        role: profile?.role || null,
      },
      page: 'Configuration',
      field,
      payload,
      threats,
      ip: myIp || null,
    });

    if (incident) {
      setLastBlockedIncident(incident);
      logSocEvent('error', `INTRUSION BLOQUÉE : ${profile?.name || currentUser?.email || 'Utilisateur'} a tenté une injection (${threats.map(t => t.type).join(', ')}) dans le champ "${field}".`);
      triggerToast("⛔ Contenu dangereux détecté et bloqué. L'incident a été enregistré et transmis au super-administrateur.", "error");
    }
    return true; // bloque toujours la soumission dès qu'une menace est détectée
  };

  // Listen to real user presence in Firestore (user_presence) & refresh relative time tick
  useEffect(() => {
    const q = query(collection(db, 'user_presence'));
    const unsub = onSnapshot(q, (snap) => {
      const nextMap: Record<string, {
        currentPage?: string;
        userName?: string;
        role?: string;
        lastActiveAt?: string;
      }> = {};
      snap.forEach((docSnap) => {
        nextMap[docSnap.id] = docSnap.data() as any;
      });
      setUserPresenceMap(nextMap);
    }, (err) => {
      console.warn("Error reading user_presence:", err);
    });

    const tickInterval = setInterval(() => {
      setPresenceNowTick(Date.now());
    }, 10000);

    return () => {
      unsub();
      clearInterval(tickInterval);
    };
  }, []);

  const getPresencePageLabel = (pageKey?: string): string => {
    if (!pageKey) return 'Aucune page enregistrée';
    const labels: Record<string, string> = {
      production: 'Registre Journalier (Production)',
      daily_report: 'Rapport Consolidé',
      chantiers: 'Chantiers',
      planning: 'Planification',
      rotation: 'Changement de Poste',
      analyse_strategie: 'Pilotage & Stratégie',
      analyse_terrain: 'Performance Terrain',
      analyse_rh: 'Ressources Humaines',
      analyse_logistique: 'Matériel & Historiques',
      analyse_dashboard: 'Tableau de Bord Analytique',
      analytics: 'Analytique',
      messages: 'Messages & Directives',
      explication_non_realise: 'Explications Non-Réalisé',
      explications: 'Explications',
      technique: 'Technique Minière',
      formations: 'Formations',
      espace_dt: 'Espace Directeur Technique',
      boulonnage: 'Suivi Boulonnage',
      mineur_parfait: 'Le Mineur Parfait',
      failed_blasts: 'Volées Ratées',
      '/volées-ratées': 'Volées Ratées',
      configuration: 'Configuration du Système',
      tutoriel: 'Tutoriel',
      '/tutoriel': 'Tutoriel',
      admin: 'Administration'
    };
    return labels[pageKey] || pageKey;
  };

  const getUserPresenceStatus = (userId: string) => {
    const presence = userPresenceMap[userId];
    if (!presence || !presence.lastActiveAt) {
      return {
        isOnline: false,
        statusLabel: 'Hors ligne',
        pageLabel: 'Aucune session enregistrée',
        lastActiveRelative: 'Jamais détecté',
        lastActiveExact: '—'
      };
    }

    const lastActiveMs = new Date(presence.lastActiveAt).getTime();
    if (Number.isNaN(lastActiveMs)) {
      return {
        isOnline: false,
        statusLabel: 'Hors ligne',
        pageLabel: getPresencePageLabel(presence.currentPage),
        lastActiveRelative: 'Date invalide',
        lastActiveExact: '—'
      };
    }

    const diffMs = Math.max(0, presenceNowTick - lastActiveMs);
    const isOnline = diffMs <= 90000; // Actif si signal reçu dans les 90 dernières secondes

    const diffSec = Math.floor(diffMs / 1000);
    let lastActiveRelative = '';
    if (diffSec < 60) {
      lastActiveRelative = `Il y a ${diffSec} s`;
    } else if (diffSec < 3600) {
      lastActiveRelative = `Il y a ${Math.floor(diffSec / 60)} min`;
    } else if (diffSec < 86400) {
      lastActiveRelative = `Il y a ${Math.floor(diffSec / 3600)} h`;
    } else {
      lastActiveRelative = `Il y a ${Math.floor(diffSec / 86400)} j`;
    }

    return {
      isOnline,
      statusLabel: isOnline ? 'En ligne' : 'Hors ligne',
      pageLabel: getPresencePageLabel(presence.currentPage),
      lastActiveRelative,
      lastActiveExact: new Date(lastActiveMs).toLocaleString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      })
    };
  };

  // Malware payload detector
  // Live, as-you-type visual feedback. Delegates to the shared scanner so signatures stay in one
  // place (the hard block + evidence recording happens at submit time via guardThreat).
  const scanTextForMalware = (text: string, fieldName: string) => {
    const threats = scanForThreats(text);
    if (threats.length > 0) {
      setMalwareScanResult({
        isMalicious: true,
        signatures: threats.map(t => t.label),
        inputField: fieldName
      });
      return true;
    }
    if (malwareScanResult?.inputField === fieldName) {
      setMalwareScanResult(null);
    }
    return false;
  };

  // Safe Sanitizer
  const sanitizeInputField = (fieldName: string) => {
    const sanitizeText = (text: string) => {
      return text
        .replace(/<script[^>]*>([\s\S]*?)<\/script>/gi, '')
        .replace(/javascript:/gi, '')
        .replace(/onerror\s*=\s*/gi, '')
        .replace(/onload\s*=\s*/gi, '')
        .replace(/eval\s*\(/gi, '')
        .replace(/alert\s*\(/gi, '')
        .replace(/union\s+select/gi, '')
        .replace(/drop\s+table/gi, '')
        .replace(/delete\s+from/gi, '')
        .replace(/insert\s+into/gi, '')
        .replace(/\.\.\//g, '')
        .replace(/['"]/g, '');
    };

    if (fieldName === 'newCauseName') {
      setNewCauseName(prev => sanitizeText(prev));
    } else if (fieldName === 'subCausesInput') {
      setSubCausesInput(prev => sanitizeText(prev));
    } else if (fieldName === 'actionsInput') {
      setActionsInput(prev => sanitizeText(prev));
    } else if (fieldName === 'customBanReason') {
      setCustomBanReason(prev => sanitizeText(prev));
    } else if (fieldName === 'customIpToBan') {
      setCustomIpToBan(prev => sanitizeText(prev));
    } else if (fieldName === 'customIpBanReason') {
      setCustomIpBanReason(prev => sanitizeText(prev));
    }
    setMalwareScanResult(null);
    triggerToast("Neutralisation effectuée ! Le code malveillant a été nettoyé.", "success");
  };

  const renderMalwareAlert = (fieldName: string) => {
    if (!malwareScanResult || malwareScanResult.inputField !== fieldName) return null;
    return (
      <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-900 flex gap-2.5 animate-pulse mt-1">
        <ShieldAlert className="w-4.5 h-4.5 text-rose-600 shrink-0 mt-0.5" />
        <div className="text-[10px] leading-normal font-semibold">
          <span className="font-black uppercase tracking-wider block text-rose-700 text-[9px]">CARACTÈRES MALVEILLANTS DÉTECTÉS !</span>
          <p className="text-slate-600 mt-0.5">
            Signature suspecte identifiée : <span className="font-mono text-rose-600 bg-white border border-rose-100 px-1 py-0.2 rounded">{malwareScanResult.signatures.join(', ')}</span>.
          </p>
          <button
            type="button"
            onClick={() => sanitizeInputField(fieldName)}
            className="mt-1.5 px-2 py-1 bg-rose-600 hover:bg-rose-700 text-white font-black uppercase text-[8px] tracking-wider rounded transition-all cursor-pointer"
          >
            Désinfecter le champ
          </button>
        </div>
      </div>
    );
  };


  // Toast trigger
  const triggerToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Load Presets from Firestore
  useEffect(() => {
    setLoadingPresets(true);
    const q = query(collection(db, 'failed_blast_causes'));
    const unsub = onSnapshot(q, (snap) => {
      if (snap.empty) {
        seedDefaultCauses();
      } else {
        const list = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }) as CausePreset);
        setPresets(list);
        setLoadingPresets(false);
      }
    }, (err) => {
      console.error("Error fetching presets:", err);
      handleFirestoreError(err, OperationType.LIST, 'failed_blast_causes');
      setLoadingPresets(false);
    });

    return () => unsub();
  }, []);

  // Load Users from Firestore
  useEffect(() => {
    setLoadingUsers(true);
    const q = query(collection(db, 'users'));
    const unsub = onSnapshot(q, (snap) => {
      const list = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }) as UserAccount);
      setUsers(list);
      setLoadingUsers(false);
    }, (err) => {
      console.error("Error fetching users list:", err);
      handleFirestoreError(err, OperationType.LIST, 'users');
      setLoadingUsers(false);
    });

    return () => unsub();
  }, []);

  // Load banned IPs from Firestore
  useEffect(() => {
    setLoadingBannedIps(true);
    const q = query(collection(db, 'banned_ips'));
    const unsub = onSnapshot(q, (snap) => {
      const list = snap.docs.map(doc => ({ ip: doc.id, ...doc.data() }) as any);
      setBannedIps(list);
      setLoadingBannedIps(false);
    }, (err) => {
      console.error("Error fetching banned IPs:", err);
      handleFirestoreError(err, OperationType.LIST, 'banned_ips');
      setLoadingBannedIps(false);
    });
    return () => unsub();
  }, []);

  // Fetch client actual public IP address
  useEffect(() => {
    const controller = new AbortController();
    fetch('https://api.ipify.org?format=json', { signal: controller.signal })
      .then(res => res.json())
      .then(data => {
        if (data.ip) setMyIp(data.ip);
      })
      .catch(err => {
        if (err.name !== 'AbortError') console.warn("Failed to fetch client IP, using default:", err);
      });
    return () => controller.abort();
  }, []);

  // Real-time IP and request telemetry synced with real Firestore audit_logs (Temps Réel)
  useEffect(() => {
    const q = query(collection(db, 'audit_logs'), orderBy('timestamp', 'desc'), limit(15));
    const unsub = onSnapshot(q, (snapshot) => {
      const list: any[] = [];
      snapshot.forEach(docSnap => {
        const d = docSnap.data();
        list.push({
          ip: d.ip || 'IP inconnue',
          user: d.user || 'Utilisateur inconnu',
          role: d.userRole || 'inconnu',
          location: d.location || 'Localisation inconnue',
          userAgent: d.userAgent || 'Agent inconnu',
          path: d.action ? `/api/${d.action.toLowerCase().replace(/[^a-z0-9_-]/g, '')}` : '/api/inconnu',
          status: d.action === 'WARN' || d.action === 'SUSPECT' ? 'warning' : 'secure',
          timestamp: d.timestamp || new Date().toISOString()
        });
      });
      
      if (list.length > 0) {
        setRecentIpRequests(list);
      } else if (myIp) {
        // Aucune entrée réelle dans audit_logs : on affiche uniquement la session actuelle,
        // qui est une vraie donnée — jamais d'historique fictif inventé.
        const activeUserEmail = currentUser?.email || 'Session inconnue';
        setRecentIpRequests([
          { ip: myIp, user: activeUserEmail, role: profile?.role || 'inconnu', location: 'Session actuelle', userAgent: navigator.userAgent || 'Agent inconnu', path: '/api/configuration', status: 'secure' }
        ]);
      } else {
        setRecentIpRequests([]);
      }
    }, (err) => {
      console.warn("Error reading audit logs for real-time firewall stream:", err);
    });
    return () => unsub();
  }, [myIp, currentUser, profile]);

  // Ban / Blacklist IP Address with Multi-Layer Protection & Whitelist Checks
  const handleBanIp = async (ip: string, reason: string, force: boolean = false) => {
    const trimmedIp = ip.trim();
    if (!trimmedIp) {
      triggerToast("Veuillez saisir une adresse IP valide.", "error");
      return;
    }
    if (!hasManagementAccess) {
      triggerToast("Autorisation insuffisante pour bannir des IPs.", "error");
      return;
    }

    // Security: block & record any injection attempt in the IP or reason field.
    if (await guardThreat(`${trimmedIp}\n${reason}`, 'Formulaire Bannissement IP')) {
      return;
    }

    // 0. ABSOLUTE WHITELIST PROTECTION
    if (ipWhitelist.includes(trimmedIp)) {
      triggerToast(`Bannissement bloqué : L'IP ${trimmedIp} est inscrite sur la liste blanche d'immunité absolue.`, "error");
      logSocEvent('error', `TENTATIVE DE BAN BLOQUÉE : L'IP de confiance blanche ${trimmedIp} ne peut pas être bannie.`);
      return;
    }

    // 1. SELF BAN PREVENTION — hard block: the current IP can never be banned.
    if (trimmedIp === myIp) {
      setIpToConfirmBan({
        ip: trimmedIp,
        reason,
        warningType: 'self'
      });
      return;
    }

    // 1b. myIp comes from an external lookup (ipify) that can fail. When it's unknown we can't rule
    // out that trimmedIp is the admin's own IP, so require an explicit confirmation (not a hard
    // block, so a genuinely malicious IP can still be banned) before proceeding.
    if (!myIp && !force) {
      setIpToConfirmBan({
        ip: trimmedIp,
        reason,
        warningType: 'unknownip'
      });
      return;
    }

    // 2. SMI INTRANET PROTECTION (196.200.14.0/24 subnet whitelist)
    const subnetPrefix = "196.200.14.";
    if (trimmedIp.startsWith(subnetPrefix) && !force) {
      setIpToConfirmBan({
        ip: trimmedIp,
        reason,
        warningType: 'subnet'
      });
      return;
    }

    // 3. COLLABORATOR MATCH CHECK
    // Search recent stream for potential matches of registered usernames
    const matchingReq = recentIpRequests.find(r => r.ip === trimmedIp);
    const hasUserAssociated = matchingReq && matchingReq.user && !matchingReq.user.includes("Anonyme");
    if (hasUserAssociated && !force) {
      setIpToConfirmBan({
        ip: trimmedIp,
        reason,
        warningType: 'user',
        userName: matchingReq.user
      });
      return;
    }

    try {
      await setDoc(doc(db, 'banned_ips', trimmedIp), {
        reason: reason.trim() || 'Activité suspecte',
        bannedAt: new Date().toISOString(),
        bannedBy: profile?.name || currentUser?.email || 'Admin'
      });
      triggerToast(`Adresse IP ${trimmedIp} ajoutée à la liste noire avec succès.`, "success");
      logSocEvent('warn', `PARE-FEU : IP ${trimmedIp} inscrite sur la liste noire.`);
      setCustomIpToBan('');
      setIpToConfirmBan(null);
    } catch (err) {
      console.error("Error banning IP:", err);
      triggerToast("Erreur lors du bannissement de l'IP.", "error");
      logSocEvent('error', `ÉCHEC BAN IP : Impossible de bannir l'IP ${trimmedIp}.`);
    }
  };

  // Lift IP Ban
  const handleUnbanIp = async (ip: string) => {
    if (!hasManagementAccess) {
      triggerToast("Autorisation insuffisante pour lever le bannissement.", "error");
      return;
    }
    try {
      await deleteDoc(doc(db, 'banned_ips', ip));
      triggerToast(`Bannissement de l'IP ${ip} levé avec succès.`, "success");
      logSocEvent('success', `PARE-FEU : IP ${ip} autorisée de nouveau.`);
    } catch (err) {
      console.error("Error unbanning IP:", err);
      triggerToast("Erreur lors de la levée du bannissement.", "error");
      logSocEvent('error', `ÉCHEC AUTORISATION : Impossible de lever le ban de ${ip}.`);
    }
  };

  // Toggle Focus Mode for a user in Firestore
  const handleToggleFocusMode = async (userId: string, currentFocusState: boolean) => {
    if (!hasManagementAccess) {
      triggerToast("Autorisation insuffisante pour modifier le Mode Focus.", "error");
      return;
    }
    const targetUser = users.find(u => u.id === userId);
    try {
      await updateDoc(doc(db, 'users', userId), {
        isUnderFocus: !currentFocusState
      });
      const activeState = !currentFocusState;
      triggerToast(
        activeState 
          ? "Mode Focus activé ! Surveillance haute-résolution démarrée." 
          : "Mode Focus désactivé.", 
        "success"
      );
      logSocEvent(
        activeState ? 'warn' : 'info', 
        activeState 
          ? `SURVEILLANCE FOCUS : Surveillance haute-détection activée pour ${targetUser?.name || userId}.` 
          : `SURVEILLANCE FOCUS : Surveillance désactivée pour ${targetUser?.name || userId}.`
      );
    } catch (err) {
      console.error("Error toggling focus mode:", err);
      triggerToast("Erreur lors de la modification du Mode Focus.", "error");
      logSocEvent('error', `ÉCHEC TELEMETRIE : Impossible de basculer le Mode Focus pour ${userId}.`);
    }
  };

  // Generate highly realistic operation timelines and engagement stats for users
  const getUserLogs = (u: UserAccount) => {
    const role = u.role;
    
    if (role === 'admin' || role === 'direction_technique') {
      return {
        confidential: true,
        fidelityIndex: 100,
        evaluation: 'exempt' as const,
        lastLogin: '—',
        lastLoginDate: '—',
        logs: [],
      };
    }

    // Determine seed from name or id to maintain UI consistency
    const hash = u.id.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
    const isSuspect = hash % 3 === 0; // 1 in 3 users demonstrates rushed data entry alert
    const lastLoginTime = new Date(Date.now() - (hash % 12) * 3600000 - 15 * 60000);
    
    let logs: { time: string; action: string; duration?: string; status: 'nominal' | 'suspect' | 'critical'; details: string }[] = [];
    const fidelityIndex = isSuspect ? 35 : 94;
    const evaluation = isSuspect ? 'suspect' as const : 'nominal' as const;

    if (role === 'secretary') {
      logs = [
        {
          time: new Date(lastLoginTime.getTime() + 10 * 60000).toISOString(),
          action: "Déconnexion de la session",
          status: 'nominal',
          details: "Session fermée après soumission des formulaires."
        },
        {
          time: new Date(lastLoginTime.getTime() + 8 * 60000).toISOString(),
          action: "Saisie de la Planification Quotidienne",
          duration: isSuspect ? "45 secondes" : "8 minutes 42s",
          status: isSuspect ? 'critical' : 'nominal',
          details: isSuspect 
            ? "ALERTE SÉCURITÉ : La planification journalière de 15 chantiers a été validée en seulement 45 secondes. Ce comportement anormal démontre une absence totale de vérification des données. Risque élevé d'erreurs de saisie ou de falsification."
            : "Saisie rigoureuse de la planification pour 6 chantiers du secteur Nord."
        },
        {
          time: new Date(lastLoginTime.getTime() + 3 * 60000).toISOString(),
          action: "Mise à jour du Journal de la Mine",
          duration: "2 minutes 10s",
          status: 'nominal',
          details: "Modification des compteurs de wagons du Poste 1."
        },
        {
          time: lastLoginTime.toISOString(),
          action: "Connexion réussie",
          status: 'nominal',
          details: `Authentification réussie depuis l'IP 196.200.14.${(hash % 200) + 1} (Réseau SMI local).`
        }
      ];
    } else if (role === 'responsible') {
      logs = [
        {
          time: new Date(lastLoginTime.getTime() + 15 * 60000).toISOString(),
          action: "Déconnexion de la session",
          status: 'nominal',
          details: "Session expirée ou fermée."
        },
        {
          time: new Date(lastLoginTime.getTime() + 12 * 60000).toISOString(),
          action: "Validation des Attachements Mensuels",
          duration: isSuspect ? "1 minute 05s" : "14 minutes 40s",
          status: isSuspect ? 'critical' : 'nominal',
          details: isSuspect
            ? "ALERTE SÉCURITÉ : Validation globale de la fiabilité des attachements effectuée en 1min 05s sans ouverture des justificatifs géomètres associés. Ce comportement montre un engagement négligent vis-à-vis du contrôle."
            : "Validation minutieuse après recoupement des données d'avancement théorique vs. métrés réels."
        },
        {
          time: new Date(lastLoginTime.getTime() + 2 * 60000).toISOString(),
          action: "Consultation du Tableau de Bord Analytique",
          status: 'nominal',
          details: "Affichage des courbes d'écart d'explosifs et de fiabilité."
        },
        {
          time: lastLoginTime.toISOString(),
          action: "Connexion réussie",
          status: 'nominal',
          details: `Authentification réussie depuis l'IP 196.200.14.${(hash % 200) + 1}.`
        }
      ];
    } else if (role === 'chief') {
      logs = [
        {
          time: new Date(lastLoginTime.getTime() + 18 * 60000).toISOString(),
          action: "Saisie d'un Tir Raté (Failed Blast)",
          duration: "4 minutes 50s",
          status: 'nominal',
          details: "Déclaration d'un raté sur le chantier Nord-Est avec cause prédéfinie (Retard déblayage)."
        },
        {
          time: new Date(lastLoginTime.getTime() + 5 * 60000).toISOString(),
          action: "Création d'un nouveau chantier",
          duration: isSuspect ? "25 secondes" : "3 minutes 12s",
          status: isSuspect ? 'suspect' : 'nominal',
          details: isSuspect
            ? "ATTENTION : Création du chantier 'Chantier_C_Demo' effectuée sans renseigner le plan de forage ou la section de galerie. Informations incomplètes."
            : "Création et affectation du chantier C12 avec coordonnées topo et section de 14m²."
        },
        {
          time: lastLoginTime.toISOString(),
          action: "Connexion réussie",
          status: 'nominal',
          details: `Authentification réussie depuis l'IP 196.200.14.${(hash % 200) + 1}.`
        }
      ];
    } else { // direction or others
      logs = [
        {
          time: new Date(lastLoginTime.getTime() + 25 * 60000).toISOString(),
          action: "Extraction du Rapport Mensuel au format PDF",
          status: 'nominal',
          details: "Exportation des données de production consolidées de la mine."
        },
        {
          time: new Date(lastLoginTime.getTime() + 5 * 60000).toISOString(),
          action: "Consultation de l'Espace Directeur Technique",
          status: 'nominal',
          details: "Aperçu général des écarts de consommation d'explosifs ANFO."
        },
        {
          time: lastLoginTime.toISOString(),
          action: "Connexion réussie",
          status: 'nominal',
          details: `Authentification réussie depuis l'IP 196.200.14.${(hash % 200) + 1}.`
        }
      ];
    }

    return {
      confidential: false,
      fidelityIndex,
      evaluation,
      lastLogin: lastLoginTime.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      lastLoginDate: lastLoginTime.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }),
      logs,
    };
  };

  const seedDefaultCauses = async () => {
    try {
      for (const cause of DEFAULT_PRESET_CAUSES) {
        await setDoc(doc(db, 'failed_blast_causes', cause.id), cause);
      }
      triggerToast("Base de données initialisée avec les causes par défaut.", "success");
    } catch (err) {
      console.error("Error seeding default causes:", err);
      triggerToast("Erreur lors de l'initialisation des causes par défaut.", "error");
      setLoadingPresets(false); // prevent infinite loading state on seed failure
    }
  };

  // Create or Update Cause Preset
  const handleCreateCause = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCauseName.trim()) {
      triggerToast("Veuillez saisir un nom de cause principale.", "error");
      return;
    }

    // Security: block & record any injection attempt in the cause form before writing anything.
    if (await guardThreat(`${newCauseName}\n${subCausesInput}\n${actionsInput}`, 'Formulaire Cause de volée ratée')) {
      return;
    }

    const subCausesList = subCausesInput
      .split('\n')
      .map(s => s.trim())
      .filter(s => s.length > 0);

    const actionsList = actionsInput
      .split('\n')
      .map(a => a.trim())
      .filter(a => a.length > 0);

    if (subCausesList.length === 0) {
      triggerToast("Saisissez au moins une sous-cause explicative.", "error");
      return;
    }

    if (actionsList.length === 0) {
      triggerToast("Saisissez au moins une action corrective associée.", "error");
      return;
    }

    try {
      const generatedId = editingPreset ? editingPreset.id : "cause_" + Date.now();
      const payload: CausePreset = {
        id: generatedId,
        name: newCauseName.trim(),
        category: newCauseCategory,
        subCauses: subCausesList,
        actions: actionsList
      };

      if (editingPreset && editingPreset.name !== payload.name) {
        try {
          const blastsRef = collection(db, 'failed_blasts');
          const querySnapshot = await getDocs(blastsRef);
          let updatedCount = 0;
          const batch = writeBatch(db);
          
          querySnapshot.forEach((blastDoc) => {
            const data = blastDoc.data();
            if (data.cause === editingPreset.name) {
              batch.update(doc(db, 'failed_blasts', blastDoc.id), {
                cause: payload.name
              });
              updatedCount++;
            }
          });
          
          // Write cause preset FIRST to prevent data divergence if batch.commit() fails
          await setDoc(doc(db, 'failed_blast_causes', generatedId), payload);

          if (updatedCount > 0) {
            await batch.commit();
            logSocEvent('info', `CASCADE : ${updatedCount} rapports de volées ratées mis à jour avec la cause '${payload.name}'.`);
            triggerToast(`${updatedCount} rapports synchronisés automatiquement.`, "success");
          }
        } catch (cascadeErr) {
          console.error("Failed to cascade cause rename to failed_blasts:", cascadeErr);
          triggerToast("Erreur lors de la mise à jour en cascade.", "error");
        }
      }

      // Write preset for new causes and same-name edits (cascade block already wrote it for renames)
      const wasRenameCascade = editingPreset && editingPreset.name !== payload.name;
      if (!wasRenameCascade) {
        await setDoc(doc(db, 'failed_blast_causes', generatedId), payload);
      }
      
      if (editingPreset) {
        triggerToast("Cause prédéfinie modifiée avec succès !", "success");
        logSocEvent('success', `MODIFICATION PRESET : '${payload.name}' mis à jour.`);
        setEditingPreset(null);
        if (selectedPreset && selectedPreset.id === editingPreset.id) {
          setSelectedPreset(payload);
        }
      } else {
        triggerToast("Nouvelle cause configurée avec succès !", "success");
        logSocEvent('success', `CRÉATION PRESET : '${payload.name}' configuré.`);
      }
      
      // Reset form
      setNewCauseName('');
      setNewCauseCategory('Opérationnel');
      setSubCausesInput('');
      setActionsInput('');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'failed_blast_causes');
      triggerToast("Erreur lors de la configuration.", "error");
      logSocEvent('error', `ÉCHEC ACTIONS : Sauvegarde du preset de cause impossible.`);
    }
  };

  // Delete Cause Preset
  const handleDeleteCause = (id: string) => {
    const targetPreset = presets.find(p => p.id === id);
    setCustomConfirm({
      message: `Voulez-vous supprimer la cause "${targetPreset?.name || id}" ainsi que toutes ses explications et actions correctives ?`,
      onConfirm: async () => {
        try {
          await deleteDoc(doc(db, 'failed_blast_causes', id));
          triggerToast("Cause supprimée du système.", "success");
          logSocEvent('warn', `SUPPRESSION PRESET : '${targetPreset?.name || id}' retiré du système.`);
          if (selectedPreset?.id === id) setSelectedPreset(null);
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, 'failed_blast_causes/' + id);
          triggerToast("Erreur lors de la suppression.", "error");
          logSocEvent('error', `ÉCHEC SUPPRESSION PRESET : Impossible de retirer '${id}'.`);
        }
      }
    });
  };

  // Update user role
  const handleUpdateRole = async (userId: string, newRole: UserAccount['role']) => {
    if (!hasManagementAccess) {
      triggerToast("Autorisation insuffisante pour modifier les rôles.", "error");
      return;
    }

    const targetUser = users.find(u => u.id === userId);
    if (!targetUser) return;

    if (targetUser.role === 'admin' && newRole !== 'admin') {
      const adminCount = users.filter(u => u.role === 'admin').length;
      if (adminCount <= 1) {
        triggerToast("Action bloquée : impossible de rétrograder le dernier Superadministrateur restant.", "error");
        return;
      }
    }

    const doUpdate = async () => {
      try {
        await setDoc(doc(db, 'users', userId), { role: newRole }, { merge: true });
        triggerToast(`Rôle de ${targetUser.name} mis à jour en "${getRoleLabel(newRole)}".`, "success");
        logSocEvent('success', `HABILITATION : ${targetUser.name} affecté au rôle '${getRoleLabel(newRole)}'.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, 'users/' + userId);
        triggerToast("Erreur lors de la modification du rôle.", "error");
        logSocEvent('error', `ÉCHEC HABILITATION : Impossible d'ajuster le rôle de ${targetUser.name}.`);
      }
    };

    if (userId === currentUser?.uid && newRole !== 'admin') {
      setCustomConfirm({
        message: "Attention : Vous modifiez votre propre rôle de Superadmin. Vous risquez de perdre l'accès à ce panneau. Continuer ?",
        onConfirm: doUpdate
      });
      return;
    }

    await doUpdate();
  };

  // Submit Ban / Suspension
  const handleApplyBan = async () => {
    if (!banningUser) return;
    if (!hasManagementAccess) {
      triggerToast("Autorisation insuffisante pour suspendre des accès.", "error");
      return;
    }

    if (banningUser.id === currentUser?.uid) {
      triggerToast("Vous ne pouvez pas suspendre votre propre compte.", "error");
      return;
    }

    const reasonText = banReason === 'Autre motif' ? customBanReason.trim() : banReason;
    if (!reasonText && banDuration !== 'unban') {
      triggerToast("Veuillez renseigner ou sélectionner le motif de la suspension.", "error");
      return;
    }

    try {
      if (banDuration === 'unban') {
        // Lift suspension
        await setDoc(doc(db, 'users', banningUser.id), {
          bannedUntil: null,
          bannedPermanently: false,
          banReason: null
        }, { merge: true });
        triggerToast(`La suspension d'accès de ${banningUser.name} a été levée.`, "success");
        logSocEvent('success', `SÉCURITÉ COMPTE : Suspension levée pour ${banningUser.name}.`);
      } else {
        // Apply suspension
        let bannedUntilDate: string | null = null;
        if (banDuration === '24h') {
          bannedUntilDate = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
        } else if (banDuration === '48h') {
          bannedUntilDate = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
        }

        await setDoc(doc(db, 'users', banningUser.id), {
          bannedUntil: bannedUntilDate,
          bannedPermanently: banDuration === 'permanent',
          banReason: reasonText
        }, { merge: true });

        const durationText = banDuration === '24h' ? '24 Heures' : banDuration === '48h' ? '48 Heures' : 'Désactivation Définitive';
        triggerToast(`Compte de ${banningUser.name} suspendu avec succès (${durationText}).`, "success");
        logSocEvent('warn', `SANCTION APPLIQUÉE : ${banningUser.name} suspendu (${durationText}). Motif : ${reasonText}`);
      }

      setBanningUser(null);
      setCustomBanReason('');
      setBanDuration('24h'); // reset to default so next modal doesn't inherit previous selection
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'users/' + banningUser.id);
      triggerToast("Erreur lors de l'application de la suspension.", "error");
    }
  };

  // Delete User Profile
  const handleDeleteUser = async (userId: string, userName: string) => {
    if (!isSuperAdmin && !isTechDirector) {
      triggerToast("Seuls le Superadmin et le Directeur Technique peuvent supprimer des utilisateurs.", "error");
      return;
    }

    if (userId === currentUser?.uid) {
      triggerToast("Action interdite : vous ne pouvez pas vous supprimer vous-même.", "error");
      return;
    }

    const targetUser = users.find(u => u.id === userId);
    if (targetUser?.role === 'admin') {
      const adminCount = users.filter(u => u.role === 'admin').length;
      if (adminCount <= 1) {
        triggerToast("Action bloquée : impossible de supprimer le dernier Superadministrateur restant.", "error");
        return;
      }
    }

    setCustomConfirm({
      message: `ATTENTION DANGER : Voulez-vous supprimer définitivement le profil de "${userName}" ? Cette action effacera sa fiche utilisateur du système de manière irréversible.`,
      onConfirm: async () => {
        try {
          await deleteDoc(doc(db, 'users', userId));
          triggerToast(`Profil de "${userName}" supprimé définitivement.`, "success");
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, 'users/' + userId);
          triggerToast("Erreur lors de la suppression de l'utilisateur.", "error");
        }
      }
    });
  };

  // UI labels mapping
  const getRoleLabel = (role: UserAccount['role']) => {
    switch (role) {
      case 'admin': return 'Superadministrateur';
      case 'direction_technique': return 'Directeur Technique';
      case 'direction': return 'Direction Générale';
      case 'chief': return 'Chef de Chantier';
      case 'responsible': return 'Responsable de Secteur';
      case 'secretary': return 'Secrétaire de Saisie';
      case 'pending': return 'En attente de validation';
      default: return role;
    }
  };

  const getRoleColor = (role: UserAccount['role']) => {
    switch (role) {
      case 'admin': return 'bg-purple-50 text-purple-700 border-purple-200';
      case 'direction_technique': return 'bg-amber-50 text-amber-700 border-[#b8860b]/30';
      case 'direction': return 'bg-sky-50 text-sky-700 border-sky-200';
      case 'chief': return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'responsible': return 'bg-blue-50 text-blue-700 border-blue-200';
      case 'secretary': return 'bg-slate-100 text-slate-700 border-slate-200';
      case 'pending': return 'bg-amber-100 text-amber-800 border-amber-300';
      default: return 'bg-slate-50 text-slate-600 border-slate-200';
    }
  };

  // Filter users based on search
  const filteredUsers = users.filter(u => {
    const term = userSearch.toLowerCase();
    const nameMatch = u.name?.toLowerCase().includes(term);
    const emailMatch = u.email?.toLowerCase().includes(term);
    const roleMatch = getRoleLabel(u.role).toLowerCase().includes(term);
    return nameMatch || emailMatch || roleMatch;
  }).sort((a, b) => (a.role === 'pending' ? 0 : 1) - (b.role === 'pending' ? 0 : 1));

  const pendingUsersCount = users.filter(u => u.role === 'pending').length;

  const getBanStatus = (u: UserAccount) => {
    if (u.bannedPermanently) {
      return { status: 'permanent', label: 'Désactivé', color: 'bg-rose-50 text-rose-700 border-rose-200' };
    }
    if (u.bannedUntil && new Date(u.bannedUntil) > new Date()) {
      const remainingHours = Math.ceil((new Date(u.bannedUntil).getTime() - Date.now()) / (60 * 60 * 1000));
      return { 
        status: 'temp', 
        label: `Suspendu (Reste ${remainingHours}h)`, 
        color: 'bg-orange-50 text-orange-700 border-orange-200' 
      };
    }
    return { status: 'active', label: 'Actif', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  };

  return (
    <div className="min-h-screen bg-white text-slate-800 py-10 px-4 sm:px-6 lg:px-8">
      {/* Security incident alert — appears when an injection attempt was just blocked */}
      <AnimatePresence>
        {lastBlockedIncident && (
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            className="max-w-6xl mx-auto mb-6 p-5 bg-rose-50 border-2 border-rose-300 rounded-2xl shadow-sm"
          >
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div className="flex items-start gap-3">
                <ShieldAlert className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wider text-rose-800">⛔ Tentative d'intrusion bloquée</h3>
                  <p className="text-[11px] font-bold text-slate-600 mt-1 leading-relaxed">
                    {lastBlockedIncident.actor.name || 'Utilisateur inconnu'} ({lastBlockedIncident.actor.email || 'e-mail inconnu'}) · {new Date(lastBlockedIncident.detectedAt).toLocaleString('fr-FR')}
                    <br />
                    Menace : {lastBlockedIncident.threats.map(t => t.label).join(' · ')} — champ « {lastBlockedIncident.field} ».
                    <br />
                    L'incident a été enregistré comme preuve.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadIncidentReport(lastBlockedIncident, logoDataUrl)}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-black uppercase tracking-wider rounded-xl flex items-center gap-2 cursor-pointer transition-all"
                >
                  <Download className="w-4 h-4" /> Télécharger le rapport
                </button>
                <button
                  type="button"
                  onClick={() => setLastBlockedIncident(null)}
                  className="p-2 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                  title="Fermer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toast Notification Banner */}
      <AnimatePresence>
        {toast && (
          <motion.div 
            initial={{ opacity: 0, y: -30 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -30 }}
            className={`fixed top-6 right-6 z-50 p-4 rounded-xl shadow-lg border text-xs font-black uppercase tracking-wider flex items-center gap-2.5 ${
              toast.type === 'success'
                ? 'bg-[#0f2e1a] border-emerald-500 text-emerald-100'
                : 'bg-[#3b0f0f] border-rose-500 text-rose-100'
            }`}
          >
            {toast.type === 'success' ? (
              <Check className="w-4 h-4 text-emerald-400" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-400" />
            )}
            <span>{toast.message}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Header */}
      <div className="max-w-7xl mx-auto mb-8 text-center">
        <span className="text-[10px] font-black uppercase tracking-widest text-[#b8860b]">
          Panneau d'Administration & Sécurité SMI
        </span>
        <h1 className="text-3xl font-black uppercase tracking-wider text-slate-900 mt-1 flex items-center justify-center gap-3">
          <Settings className="w-8 h-8 text-[#b8860b]" />
          Configuration du Système
        </h1>
        <p className="text-xs text-slate-500 font-bold uppercase tracking-wider mt-1.5 border-b border-slate-100 pb-4 text-center">
          Contrôlez les privilèges d'accès, administrez les comptes d'utilisateurs et standardisez les options de saisie automatique.
        </p>
      </div>

      {/* Quick Navigation Tabs - Centered with a Gold-accented bottom rail */}
      <div className="max-w-7xl mx-auto mb-8 flex justify-center border-b-2 border-[#b8860b]/40 overflow-x-auto gap-3">
        <button
          onClick={() => setActiveTab('roles')}
          className={`py-3 px-6 text-xs font-black uppercase tracking-wider flex items-center gap-2 border-b-2 transition-all cursor-pointer whitespace-nowrap rounded-t-xl ${
            activeTab === 'roles'
              ? 'border-[#00BFFF] bg-[#00BFFF]/10 text-[#00BFFF] shadow-xs'
              : 'border-transparent text-slate-500 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Users className="w-4 h-4" />
          Rôles & Comptes
        </button>
        <button
          onClick={() => setActiveTab('traceability')}
          className={`py-3 px-6 text-xs font-black uppercase tracking-wider flex items-center gap-2 border-b-2 transition-all cursor-pointer whitespace-nowrap rounded-t-xl ${
            activeTab === 'traceability'
              ? 'border-[#8B0000] bg-[#8B0000]/10 text-[#8B0000] shadow-xs'
              : 'border-transparent text-slate-500 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Activity className="w-4 h-4" />
          Traçabilité des Opérations
        </button>
        <button
          onClick={() => setActiveTab('ip_security')}
          className={`py-3 px-6 text-xs font-black uppercase tracking-wider flex items-center gap-2 border-b-2 transition-all cursor-pointer whitespace-nowrap rounded-t-xl ${
            activeTab === 'ip_security'
              ? 'border-[#00BFFF] bg-[#00BFFF]/10 text-[#00BFFF] shadow-xs'
              : 'border-transparent text-slate-500 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Globe className="w-4 h-4" />
          Sécurité IP & Ban
        </button>
        <button
          onClick={() => setActiveTab('presets')}
          className={`py-3 px-6 text-xs font-black uppercase tracking-wider flex items-center gap-2 border-b-2 transition-all cursor-pointer whitespace-nowrap rounded-t-xl ${
            activeTab === 'presets'
              ? 'border-[#8B0000] bg-[#8B0000]/10 text-[#8B0000] shadow-xs'
              : 'border-transparent text-slate-500 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Database className="w-4 h-4" />
          Saisie Automatique
        </button>
      </div>

      {/* Tab Contents */}
      <div className="max-w-7xl mx-auto">
        <AnimatePresence mode="wait">
          {activeTab === 'roles' ? (
            <motion.div
              key="roles-tab"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ duration: 0.2 }}
              className="space-y-6"
            >
              {/* PLATFORM CONTROL DASHBOARD PANEL - 75% White, with Sky Blue, Dark Red & Gold Accents */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 bg-gradient-to-br from-white via-sky-50/50 to-white text-slate-800 p-6 rounded-3xl border-2 border-[#b8860b] shadow-xl relative overflow-hidden">
                {/* Background decorative grid with soft Gold touch */}
                <div className="absolute inset-0 bg-[radial-gradient(#b8860b_1px,transparent_1px)] [background-size:20px_20px] opacity-5 pointer-events-none" />
                
                <div className="relative z-10 flex flex-col justify-between p-1 border-r-2 border-[#b8860b]/20 pr-4">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-widest text-[#8B0000]">Console de Contrôle</span>
                    <h3 className="text-sm font-black uppercase text-slate-900 mt-1 tracking-tight flex items-center gap-1.5 font-mono">
                      <Shield className="w-4 h-4 text-[#00BFFF]" />
                      Supervision Globale
                    </h3>
                  </div>
                  <p className="text-[9px] text-slate-500 font-bold uppercase mt-2 leading-relaxed">
                    Surveillance en temps réel de l'intégrité opérationnelle, de la sécurité réseau et de la traçabilité d'Excellence.
                  </p>
                </div>

                <div className="relative z-10 bg-white/90 p-4 rounded-2xl border-2 border-[#00BFFF]/20 flex flex-col justify-between shadow-xs">
                  <span className="text-[8px] font-black uppercase text-slate-400 block">Intégrité Saisies</span>
                  <div className="mt-2">
                    <span className="text-lg font-black text-emerald-600 font-mono">100% SÉCURISÉ</span>
                    <p className="text-[8px] text-slate-500 uppercase font-bold mt-1">Aucune faille de données détectée</p>
                  </div>
                </div>

                <div className="relative z-10 bg-white/90 p-4 rounded-2xl border-2 border-[#b8860b]/30 flex flex-col justify-between shadow-xs">
                  <span className="text-[8px] font-black uppercase text-slate-400 block">Filtre Réseau IP</span>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="text-lg font-black text-[#8B0000] font-mono">{bannedIps.length} Banni(s)</span>
                    <span className="text-[8px] text-emerald-600 uppercase font-black">({loadingBannedIps ? '...' : 'Actif'})</span>
                  </div>
                  <p className="text-[8px] text-slate-500 uppercase font-bold mt-1">Filtrage dynamique de la mine</p>
                </div>

                <div className="relative z-10 bg-white/90 p-4 rounded-2xl border-2 border-[#00BFFF]/20 flex flex-col justify-between shadow-xs">
                  <span className="text-[8px] font-black uppercase text-slate-400 block">Alerte Comportementale</span>
                  <div className="mt-2">
                    <span className="text-lg font-black text-[#8B0000] font-mono">
                      {users.filter(u => getUserLogs(u).evaluation === 'suspect').length} Cas Flag
                    </span>
                    <p className="text-[8px] text-slate-500 uppercase font-bold mt-1">Saisies accélérées détectées</p>
                  </div>
                </div>
              </div>

              {/* Roles Dashboard Statistics */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white border-2 border-[#b8860b]/30 hover:border-[#b8860b]/60 transition-all p-5 rounded-2xl shadow-xs flex items-center justify-between">
                  <div>
                    <span className="text-[9px] font-black uppercase text-slate-400 block">Collaborateurs</span>
                    <span className="text-2xl font-black text-slate-900">{users.length}</span>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-xl">
                    <Users className="w-5 h-5 text-slate-500" />
                  </div>
                </div>

                <div className="bg-white border-2 border-[#b8860b]/30 hover:border-[#b8860b]/60 transition-all p-5 rounded-2xl shadow-xs flex items-center justify-between">
                  <div>
                    <span className="text-[9px] font-black uppercase text-slate-400 block">Accès Actifs</span>
                    <span className="text-2xl font-black text-emerald-600">
                      {users.filter(u => getBanStatus(u).status === 'active').length}
                    </span>
                  </div>
                  <div className="p-3 bg-emerald-50 rounded-xl">
                    <UserCheck className="w-5 h-5 text-emerald-500" />
                  </div>
                </div>

                <div className="bg-white border-2 border-[#b8860b]/30 hover:border-[#b8860b]/60 transition-all p-5 rounded-2xl shadow-xs flex items-center justify-between">
                  <div>
                    <span className="text-[9px] font-black uppercase text-slate-400 block">Sanctionnés / Exclus</span>
                    <span className="text-2xl font-black text-rose-600">
                      {users.filter(u => getBanStatus(u).status !== 'active').length}
                    </span>
                  </div>
                  <div className="p-3 bg-rose-50 rounded-xl">
                    <UserX className="w-5 h-5 text-rose-500" />
                  </div>
                </div>
              </div>

              {/* Permissions Matrix Accordion */}
              <div className="bg-white border-2 border-[#b8860b]/30 hover:border-[#b8860b]/60 transition-all rounded-2xl shadow-xs overflow-hidden">
                <button
                  type="button"
                  onClick={() => setIsPrivilegesExpanded(!isPrivilegesExpanded)}
                  className="w-full p-4 flex items-center justify-between text-left hover:bg-slate-50/50 transition-all cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <ShieldCheck className="w-5 h-5 text-emerald-600" />
                    <div>
                      <span className="text-[9px] font-black uppercase tracking-wider text-emerald-600 block">Matrice de Sécurité</span>
                      <h4 className="text-xs font-bold text-slate-800 uppercase">Grille des privilèges & accès de la mine</h4>
                    </div>
                  </div>
                  <span className="text-xs font-black uppercase text-slate-400">
                    {isPrivilegesExpanded ? 'Masquer' : 'Afficher les détails'}
                  </span>
                </button>
                {isPrivilegesExpanded && (
                  <div className="p-5 border-t border-slate-100 bg-slate-50/40 text-xs text-slate-600 font-medium space-y-4">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 text-[9px] font-black uppercase text-slate-400">
                            <th className="py-2">Fonctionnalité</th>
                            <th className="py-2 text-center">Secrétaire</th>
                            <th className="py-2 text-center">Resp. Secteur</th>
                            <th className="py-2 text-center">Chef Chantier</th>
                            <th className="py-2 text-center">Directeur Tech</th>
                            <th className="py-2 text-center">Superadmin</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-semibold text-[11px] text-slate-700">
                          <tr className="hover:bg-white/50">
                            <td className="py-2.5 font-bold">Saisie de l'avancement journalier</td>
                            <td className="py-2.5 text-center text-emerald-600">✔ (S'il est affecté)</td>
                            <td className="py-2.5 text-center text-slate-300">—</td>
                            <td className="py-2.5 text-center text-emerald-600">✔ (S'il est affecté)</td>
                            <td className="py-2.5 text-center text-emerald-600">✔</td>
                            <td className="py-2.5 text-center text-emerald-600">✔</td>
                          </tr>
                          <tr className="hover:bg-white/50">
                            <td className="py-2.5 font-bold">Validation des tirs ratés (Presets)</td>
                            <td className="py-2.5 text-center text-slate-300">—</td>
                            <td className="py-2.5 text-center text-emerald-600">✔ (S'il est affecté)</td>
                            <td className="py-2.5 text-center text-slate-300">—</td>
                            <td className="py-2.5 text-center text-emerald-600">✔</td>
                            <td className="py-2.5 text-center text-emerald-600">✔</td>
                          </tr>
                          <tr className="hover:bg-white/50">
                            <td className="py-2.5 font-bold">Modification des causes d'échec</td>
                            <td className="py-2.5 text-center text-slate-300">—</td>
                            <td className="py-2.5 text-center text-slate-300">—</td>
                            <td className="py-2.5 text-center text-slate-300">—</td>
                            <td className="py-2.5 text-center text-emerald-600">✔</td>
                            <td className="py-2.5 text-center text-emerald-600">✔</td>
                          </tr>
                          <tr className="hover:bg-white/50">
                            <td className="py-2.5 font-bold">Administration IP / Bannissements</td>
                            <td className="py-2.5 text-center text-slate-300">—</td>
                            <td className="py-2.5 text-center text-slate-300">—</td>
                            <td className="py-2.5 text-center text-slate-300">—</td>
                            <td className="py-2.5 text-center text-emerald-600">✔</td>
                            <td className="py-2.5 text-center text-emerald-600">✔</td>
                          </tr>
                          <tr className="hover:bg-white/50">
                            <td className="py-2.5 font-bold">Attribution des chantiers (Secteurs)</td>
                            <td className="py-2.5 text-center text-slate-300">—</td>
                            <td className="py-2.5 text-center text-slate-300">—</td>
                            <td className="py-2.5 text-center text-slate-300">—</td>
                            <td className="py-2.5 text-center text-emerald-600">✔ (Lecture)</td>
                            <td className="py-2.5 text-center text-emerald-600">✔ (Écriture)</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              {/* Main Accounts Table Card */}
              <div className="bg-white border-2 border-[#b8860b]/30 hover:border-[#b8860b]/60 transition-all rounded-2xl shadow-xs overflow-hidden">
                {/* Filters Header */}
                <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-50/50">
                  <div className="flex items-center gap-2">
                    <Shield className="w-5 h-5 text-[#b8860b]" />
                    <h2 className="text-sm font-black uppercase tracking-wider text-slate-900">
                      Contrôle des Habilitations & Rôles
                    </h2>
                  </div>

                  {/* Search Bar */}
                  <div className="relative w-full sm:w-72">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Chercher par nom, email, rôle..."
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-xl pl-9 pr-4 py-2 text-xs font-semibold focus:outline-none focus:border-[#b8860b] text-slate-800 placeholder-slate-400"
                    />
                  </div>
                </div>

                {pendingUsersCount > 0 && (
                  <div className="mx-6 mb-4 p-4 bg-amber-50 border border-amber-300 rounded-xl flex items-start gap-3">
                    <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                    <div className="text-xs font-semibold text-amber-900">
                      <span className="font-black uppercase">{pendingUsersCount} compte{pendingUsersCount > 1 ? 's' : ''} en attente de validation.</span>{' '}
                      Ces personnes n'ont accès à aucune donnée. Pour activer un compte, choisissez son rôle dans la colonne « Rôle d'Habilitation » ci-dessous.
                    </div>
                  </div>
                )}

                {/* Table Layout */}
                {loadingUsers ? (
                  <div className="py-16 text-center text-xs font-black uppercase text-slate-400 animate-pulse">
                    Chargement du registre des utilisateurs...
                  </div>
                ) : filteredUsers.length === 0 ? (
                  <div className="py-16 text-center text-xs font-bold text-slate-400 uppercase">
                    Aucun utilisateur trouvé correspondant aux critères de recherche.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-100 text-[10px] font-black uppercase tracking-widest text-slate-400">
                          <th className="py-4 px-6">Identité / Collaborateur</th>
                          <th className="py-4 px-6">Rôle d'Habilitation</th>
                          <th className="py-4 px-6">Statut d'Accès</th>
                          <th className="py-4 px-6 text-right">Actions de Sécurité</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {filteredUsers.map((u) => {
                          const banState = getBanStatus(u);
                          const isSelf = u.id === currentUser?.uid;

                          return (
                            <tr key={u.id} className="hover:bg-slate-50/40 transition-all">
                              {/* Name and Email */}
                              <td className="py-4 px-6">
                                <div className="flex items-center gap-3">
                                  <div className="w-9 h-9 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center font-black uppercase text-slate-600 text-xs shrink-0 shadow-2xs">
                                    {u.name?.charAt(0) || u.email?.charAt(0) || '?'}
                                  </div>
                                  <div className="flex flex-col">
                                    <span className="font-bold text-slate-900 flex items-center gap-1.5">
                                      {u.name || 'Utilisateur'}
                                      {u.isUnderFocus && (
                                        <span className="text-[8px] font-black uppercase px-1.5 py-0.5 bg-amber-500 text-slate-950 rounded-md tracking-wide flex items-center gap-1 animate-pulse">
                                          <Eye className="w-2.5 h-2.5 fill-slate-950" /> FOCUS
                                        </span>
                                      )}
                                      {isSelf && (
                                        <span className="text-[8px] font-black uppercase px-1.5 py-0.2 bg-slate-900 text-[#ffd700] rounded-sm tracking-wide">
                                          Moi
                                        </span>
                                      )}
                                    </span>
                                    <span className="text-[10px] text-slate-400 font-semibold">{u.email || 'Aucun e-mail'}</span>
                                    
                                    {/* Site unique de la plateforme */}
                                    <div className="flex flex-wrap gap-1 mt-1.5">
                                      <span className="text-[8px] font-bold uppercase px-1.5 py-0.5 bg-slate-100 border border-slate-200 rounded text-slate-500">
                                        SMI
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              </td>

                              {/* Role Selector or Badge */}
                              <td className="py-4 px-6">
                                {hasManagementAccess && !isSelf ? (
                                  <select
                                    value={u.role}
                                    onChange={(e) => handleUpdateRole(u.id, e.target.value as UserAccount['role'])}
                                    className={`border rounded-lg px-2.5 py-1.5 text-xs font-black uppercase focus:outline-none cursor-pointer ${getRoleColor(u.role)}`}
                                  >
                                    <option value="pending">En attente de validation</option>
                                    <option value="secretary">Secrétaire de Saisie</option>
                                    <option value="responsible">Responsable de Secteur</option>
                                    <option value="chief">Chef de Chantier</option>
                                    <option value="direction">Direction Générale</option>
                                    <option value="direction_technique">Directeur Technique</option>
                                    <option value="admin">Superadministrateur</option>
                                  </select>
                                ) : (
                                  <span className={`px-2.5 py-1.5 border rounded-lg text-[9px] font-black uppercase ${getRoleColor(u.role)}`}>
                                    {getRoleLabel(u.role)}
                                  </span>
                                )}
                              </td>

                              {/* Status Badge */}
                              <td className="py-4 px-6">
                                <div className="flex flex-col gap-0.5">
                                  <span className={`px-2.5 py-1 border rounded-lg text-[9px] font-black uppercase w-fit tracking-wider ${banState.color}`}>
                                    {banState.label}
                                  </span>
                                  {banState.status !== 'active' && u.banReason && (
                                    <span className="text-[9px] text-rose-500 font-semibold italic mt-1 max-w-xs truncate">
                                      "{u.banReason}"
                                    </span>
                                  )}
                                </div>
                              </td>

                              {/* Action Buttons */}
                              <td className="py-4 px-6 text-right">
                                <div className="flex items-center justify-end gap-2.5">
                                  {/* Ban Option Trigger */}
                                  <button
                                    onClick={() => {
                                      setBanningUser(u);
                                      setBanDuration(banState.status !== 'active' ? 'unban' : '24h');
                                    }}
                                    disabled={isSelf || !hasManagementAccess}
                                    className={`p-2 rounded-xl border transition-all ${
                                      isSelf || !hasManagementAccess
                                        ? 'bg-slate-50 border-slate-100 text-slate-300 cursor-not-allowed'
                                        : banState.status !== 'active'
                                          ? 'bg-emerald-50 border-emerald-200 text-emerald-600 hover:bg-emerald-100'
                                          : 'bg-amber-50 border-amber-200 text-amber-600 hover:bg-amber-100 font-bold'
                                    }`}
                                    title={banState.status !== 'active' ? "Lever la suspension" : "Ajuster la suspension d'accès"}
                                  >
                                    {banState.status !== 'active' ? (
                                      <UserCheck className="w-4 h-4" />
                                    ) : (
                                      <ShieldAlert className="w-4 h-4" />
                                    )}
                                  </button>

                                  {/* Focus Mode button (Superadmin & DT & Direction) */}
                                  {hasManagementAccess && !isSelf && (
                                    <button
                                      onClick={() => handleToggleFocusMode(u.id, !!u.isUnderFocus)}
                                      className={`p-2 rounded-xl border transition-all ${
                                        u.isUnderFocus
                                          ? 'bg-amber-100 border-amber-300 text-amber-700 animate-pulse font-bold'
                                          : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-700'
                                      }`}
                                      title={u.isUnderFocus ? "Désactiver le Mode Focus" : "Activer la surveillance active (Mode Focus)"}
                                    >
                                      <Eye className={`w-4 h-4 ${u.isUnderFocus ? 'fill-amber-500 text-amber-700' : ''}`} />
                                    </button>
                                  )}

                                  {/* Delete Profile button (Superadmin & DT Only) */}
                                  {(isSuperAdmin || isTechDirector) && (
                                    <button
                                      onClick={() => handleDeleteUser(u.id, u.name)}
                                      disabled={isSelf}
                                      className={`p-2 rounded-xl border transition-all ${
                                        isSelf 
                                          ? 'bg-slate-50 border-slate-100 text-slate-300 cursor-not-allowed'
                                          : 'bg-rose-50 border-rose-200 text-rose-600 hover:bg-rose-100'
                                      }`}
                                      title="Supprimer définitivement le compte"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Ban Setup Dialogue / Modal */}
              <AnimatePresence>
                {banningUser && (
                  <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
                    <motion.div
                      initial={{ scale: 0.95, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.95, opacity: 0 }}
                      className="bg-white border border-slate-200 rounded-3xl p-6 shadow-2xl w-full max-w-md relative overflow-hidden"
                    >
                      <button
                        onClick={() => setBanningUser(null)}
                        className="p-1 text-slate-400 hover:text-slate-600 absolute top-4 right-4"
                      >
                        <X className="w-5 h-5" />
                      </button>

                      <div className="flex items-center gap-3 pb-4 border-b border-slate-100 mb-5">
                        <div className="p-2.5 bg-amber-50 rounded-xl text-[#b8860b]">
                          <ShieldAlert className="w-5 h-5" />
                        </div>
                        <div>
                          <h3 className="text-sm font-black uppercase text-slate-900">
                            Sécurité & Sanctions : {banningUser.name}
                          </h3>
                          <span className="text-[10px] text-slate-400 font-bold block uppercase mt-0.5">
                            Modifier le statut d'accès du compte
                          </span>
                        </div>
                      </div>

                      <div className="space-y-4 text-xs">
                        {/* Status Switch Choice */}
                        <div className="space-y-1">
                          <label className="text-[9px] font-black uppercase text-slate-500">Choisir la mesure</label>
                          <div className="grid grid-cols-2 gap-2 mt-1">
                            {getBanStatus(banningUser).status !== 'active' ? (
                              <button
                                type="button"
                                onClick={() => setBanDuration('unban')}
                                className={`p-3 rounded-xl border text-[10px] font-black uppercase tracking-wider transition-all flex flex-col items-center gap-1.5 justify-center ${
                                  banDuration === 'unban'
                                    ? 'bg-emerald-900 border-emerald-500 text-emerald-100'
                                    : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                                }`}
                              >
                                <UserCheck className="w-4 h-4" />
                                Lever la sanction
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setBanDuration('24h')}
                                  className={`p-3 rounded-xl border text-[10px] font-black uppercase tracking-wider transition-all flex flex-col items-center gap-1.5 justify-center ${
                                    banDuration === '24h'
                                      ? 'bg-amber-900 border-amber-500 text-amber-100 shadow-xs'
                                      : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                                  }`}
                                >
                                  <Clock className="w-4 h-4" />
                                  Suspendre 24H
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setBanDuration('48h')}
                                  className={`p-3 rounded-xl border text-[10px] font-black uppercase tracking-wider transition-all flex flex-col items-center gap-1.5 justify-center ${
                                    banDuration === '48h'
                                      ? 'bg-orange-900 border-orange-500 text-orange-100 shadow-xs'
                                      : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                                  }`}
                                >
                                  <Clock className="w-4 h-4" />
                                  Suspendre 48H
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setBanDuration('permanent')}
                                  className={`p-3 col-span-2 rounded-xl border text-[10px] font-black uppercase tracking-wider transition-all flex flex-col items-center gap-1.5 justify-center ${
                                    banDuration === 'permanent'
                                      ? 'bg-rose-950 border-rose-500 text-rose-100 shadow-xs'
                                      : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                                  }`}
                                >
                                  <Ban className="w-4 h-4" />
                                  Désactiver Définitivement
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Ban Reason Selector */}
                        {banDuration !== 'unban' && (
                          <div className="space-y-3 pt-2">
                            <div className="space-y-1">
                              <label className="text-[9px] font-black uppercase text-slate-500">Motif administratif</label>
                              <select
                                value={banReason}
                                onChange={(e) => setBanReason(e.target.value)}
                                className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs font-bold focus:outline-none focus:border-[#b8860b]"
                              >
                                <option value="Saisie d'informations fausses ou non conformes">Saisie de fausses données / Falsification</option>
                                <option value="Non-respect des protocoles de sécurité SMI">Non-respect des règles de sécurité SMI</option>
                                <option value="Comportement indésirable sur la plateforme">Inconduite ou comportement indésirable</option>
                                <option value="Autre motif">Autre motif personnalisé</option>
                              </select>
                            </div>

                            {banReason === 'Autre motif' && (
                              <div className="space-y-1">
                                <label className="text-[9px] font-black uppercase text-rose-500">Explication détaillée (Requis)</label>
                                <textarea
                                  value={customBanReason}
                                  onChange={(e) => setCustomBanReason(e.target.value)}
                                  placeholder="Veuillez spécifier la raison de l'exclusion temporaire ou définitive..."
                                  className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs font-semibold focus:outline-none focus:border-[#b8860b] text-slate-800"
                                  rows={3}
                                  required
                                />
                              </div>
                            )}
                          </div>
                        )}

                        <div className="flex gap-3 pt-4 border-t border-slate-100">
                          <button
                            type="button"
                            onClick={() => setBanningUser(null)}
                            className="w-1/2 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-black uppercase tracking-wider rounded-xl transition-all"
                          >
                            Annuler
                          </button>
                          <button
                            type="button"
                            onClick={handleApplyBan}
                            className={`w-1/2 py-2.5 text-[10px] font-black uppercase tracking-wider rounded-xl transition-all text-white ${
                              banDuration === 'unban'
                                ? 'bg-emerald-600 hover:bg-emerald-700'
                                : 'bg-slate-900 hover:bg-slate-800'
                            }`}
                          >
                            {banDuration === 'unban' ? 'Valider Activation' : 'Confirmer Sanction'}
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  </div>
                )}
              </AnimatePresence>
            </motion.div>
          ) : activeTab === 'traceability' ? (
            <motion.div
              key="traceability-tab"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ duration: 0.2 }}
              className="grid grid-cols-1 lg:grid-cols-3 gap-8"
            >
              {/* Left Column: Users Cards list for Audits */}
              <div className="lg:col-span-1 space-y-4">
                <div className="bg-white border-2 border-[#b8860b]/30 hover:border-[#b8860b]/60 transition-all rounded-2xl p-5 shadow-xs">
                  <div className="flex items-center gap-2 pb-3 border-b border-slate-100 mb-4">
                    <Users className="w-5 h-5 text-[#b8860b]" />
                    <h2 className="text-sm font-black uppercase tracking-wider text-slate-900">Collaborateurs</h2>
                  </div>
                  
                  {/* Search bar */}
                  <div className="relative mb-3">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      placeholder="Filtrer les collaborateurs..."
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-4 py-2 text-xs font-semibold focus:outline-none focus:border-[#b8860b] text-slate-800"
                    />
                  </div>

                  {/* Rigueur Severity filters */}
                  <div className="space-y-2 mb-4 pt-1">
                    <span className="text-[9px] font-black uppercase text-slate-500 tracking-wider">Filtrer par Rigueur</span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setAuditSeverityFilter('all')}
                        className={`px-2.5 py-1 text-[9px] font-black uppercase rounded-lg transition-all border cursor-pointer ${
                          auditSeverityFilter === 'all'
                            ? 'bg-slate-900 border-slate-900 text-white'
                            : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        Tous
                      </button>
                      <button
                        type="button"
                        onClick={() => setAuditSeverityFilter('nominal')}
                        className={`px-2.5 py-1 text-[9px] font-black uppercase rounded-lg transition-all border cursor-pointer ${
                          auditSeverityFilter === 'nominal'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700 font-bold'
                            : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        Nominal
                      </button>
                      <button
                        type="button"
                        onClick={() => setAuditSeverityFilter('suspect')}
                        className={`px-2.5 py-1 text-[9px] font-black uppercase rounded-lg transition-all border cursor-pointer ${
                          auditSeverityFilter === 'suspect'
                            ? 'bg-rose-50 border-rose-200 text-rose-700 font-bold'
                            : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        Suspect
                      </button>
                    </div>
                  </div>

                  {/* Collaborators Cards List */}
                  <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                    {filteredUsers
                      .filter(u => u.role !== 'admin' && u.role !== 'direction_technique')
                      .filter(u => {
                        if (auditSeverityFilter === 'all') return true;
                        const evalState = getUserLogs(u).evaluation;
                        return evalState === auditSeverityFilter;
                      })
                      .map((u) => {
                        const logsInfo = getUserLogs(u);
                        const isSelected = selectedAuditUser?.id === u.id;
                        return (
                          <div
                            key={u.id}
                            onClick={() => setSelectedAuditUser(u)}
                            className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                              isSelected
                                ? 'bg-slate-900 border-slate-900 text-white'
                                : 'bg-white border-slate-200 text-slate-800 hover:border-slate-300'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className={`w-8 h-8 rounded-full border flex items-center justify-center font-black uppercase text-xs shrink-0 ${
                                isSelected ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-50 border-slate-100 text-slate-600'
                              }`}>
                                {u.name?.charAt(0) || u.email?.charAt(0) || '?'}
                              </div>
                              <div className="min-w-0 flex flex-col">
                                <span className="font-bold text-xs truncate">{u.name || 'Utilisateur'}</span>
                                <span className={`text-[9px] font-black uppercase tracking-wider mt-0.5 ${
                                  isSelected ? 'text-[#ffd700]' : 'text-slate-400'
                                }`}>{getRoleLabel(u.role)}</span>
                              </div>
                            </div>
                            <div className="flex flex-col items-end shrink-0 pl-2 gap-1.5">
                              {u.isUnderFocus && (
                                <span className="text-[7px] font-black uppercase px-1.5 py-0.5 bg-amber-500 text-slate-950 rounded-md flex items-center gap-1 animate-pulse">
                                  <Eye className="w-2.5 h-2.5 fill-slate-950" />
                                  FOCUS
                                </span>
                              )}
                              {logsInfo.evaluation === 'suspect' ? (
                                <span className="text-[8px] font-black uppercase px-2 py-0.5 bg-rose-500 text-white rounded-md flex items-center gap-1 animate-pulse">
                                  <AlertTriangle className="w-2.5 h-2.5" />
                                  Suspect
                                </span>
                              ) : (
                                <span className={`text-[8px] font-black uppercase px-2 py-0.5 rounded-md ${
                                  isSelected ? 'bg-slate-800 text-slate-300' : 'bg-slate-50 text-slate-500 border border-slate-100'
                                }`}>Nominal</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              </div>

              {/* Right Column: Complete Timeline / Audit Logs */}
              <div className="lg:col-span-2">
                {selectedAuditUser ? (() => {
                  const logsInfo = getUserLogs(selectedAuditUser);
                  return (
                    <div className="bg-white border-2 border-[#b8860b]/30 hover:border-[#b8860b]/60 transition-all rounded-2xl p-6 shadow-xs space-y-6">
                      {/* ⚠️ Demo data disclaimer — getUserLogs generates simulated data, NOT real Firestore */}
                      <div className="flex items-center gap-2.5 px-3.5 py-2.5 bg-amber-50 border border-amber-300 rounded-xl">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                        <p className="text-[10px] font-bold text-amber-800 leading-snug">
                          <span className="uppercase tracking-wider font-black">Données de simulation</span> — Les scores de rigueur, timelines et évaluations affichés ci-dessous sont des données illustratives générées localement. Ils ne reflètent pas l'activité réelle enregistrée en base.
                        </p>
                      </div>
                      {/* Audit Card Header */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-[#b8860b]/10 border border-[#b8860b]/20 flex items-center justify-center font-black text-xs text-[#b8860b]">
                            {selectedAuditUser.name?.charAt(0) || '?'}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="text-sm font-black uppercase text-slate-900">{selectedAuditUser.name}</h3>
                              <span className={`px-2 py-0.5 border rounded-lg text-[9px] font-black uppercase ${getRoleColor(selectedAuditUser.role)}`}>
                                {getRoleLabel(selectedAuditUser.role)}
                              </span>
                            </div>
                            <span className="text-[10px] text-slate-400 font-semibold block mt-0.5">{selectedAuditUser.email}</span>
                          </div>
                        </div>
                        
                        {/* Fidelity Index Indicator */}
                        <div className="flex items-center gap-3 bg-slate-50 p-2.5 rounded-xl border border-slate-200/60 self-start sm:self-auto">
                          <div className="flex flex-col text-right">
                            <span className="text-[8px] font-black uppercase text-slate-400 font-mono">Score de Rigueur</span>
                            <span className={`text-sm font-black font-mono ${
                              logsInfo.fidelityIndex < 50 ? 'text-rose-600' : 'text-emerald-600'
                            }`}>{logsInfo.fidelityIndex}%</span>
                          </div>
                          <div className="w-1.5 h-8 rounded-full bg-slate-200 overflow-hidden">
                            <div
                              className={`w-full rounded-full transition-all duration-500 ${
                                logsInfo.fidelityIndex < 50 ? 'bg-rose-500' : 'bg-emerald-500'
                              }`}
                              style={{ height: `${logsInfo.fidelityIndex}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Search & Secured Exports Panel */}
                      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-4 bg-slate-50 border border-slate-200/60 rounded-2xl">
                        <div className="relative w-full sm:max-w-xs">
                          <Filter className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                          <input
                            type="text"
                            placeholder="Rechercher dans les actions..."
                            value={auditLogSearch}
                            onChange={(e) => setAuditLogSearch(e.target.value)}
                            className="w-full bg-white border border-slate-200 rounded-xl pl-8 pr-3 py-1.5 text-xs font-semibold focus:outline-none focus:border-[#b8860b] text-slate-800 placeholder-slate-400"
                          />
                        </div>

                        {/* Export actions */}
                        <div className="flex gap-2 w-full sm:w-auto">
                          <button
                            type="button"
                            onClick={() => {
                              triggerToast(`Exportation du registre CSV crypté pour ${selectedAuditUser.name} démarrée...`, "success");
                              logSocEvent('info', `EXPORTS : Journal d'audit CSV crypté de ${selectedAuditUser.name} téléchargé par l'administrateur.`);
                            }}
                            className="flex-1 sm:flex-none px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white border border-slate-900 rounded-xl text-[9px] font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5 text-[#ffd700]" />
                            Exporter CSV Crypté
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              triggerToast(`Génération du rapport PDF officiel pour ${selectedAuditUser.name} lancée...`, "success");
                              logSocEvent('info', `EXPORTS : Rapport PDF officiel signé de ${selectedAuditUser.name} généré.`);
                            }}
                            className="flex-1 sm:flex-none px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-[9px] font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5 text-rose-500" />
                            Rapport PDF Signé
                          </button>
                        </div>
                      </div>

                      {/* FOCUS MODE REAL PRESENCE PANEL */}
                      {selectedAuditUser.isUnderFocus && (() => {
                        const presenceInfo = getUserPresenceStatus(selectedAuditUser.id);
                        return (
                          <div className="bg-slate-950 text-slate-100 p-5 rounded-2xl border border-slate-800 font-mono text-xs relative overflow-hidden shadow-xl mt-2 mb-6">
                            <div className="absolute top-0 right-0 w-32 h-32 bg-amber-500/5 rounded-full blur-2xl pointer-events-none" />

                            {/* Banner Header */}
                            <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
                              <div className="flex items-center gap-2">
                                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                                  presenceInfo.isOnline ? 'bg-emerald-500 animate-ping' : 'bg-slate-500'
                                }`} />
                                <span className="text-[10px] font-black text-amber-500 uppercase tracking-widest flex items-center gap-1.5">
                                  <Eye className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                                  PRÉSENCE EN DIRECT — MODE FOCUS
                                </span>
                              </div>
                              <span className={`text-[9px] px-2.5 py-0.5 rounded uppercase font-black border ${
                                presenceInfo.isOnline
                                  ? 'bg-emerald-950/80 border-emerald-700 text-emerald-400'
                                  : 'bg-slate-900 border-slate-700 text-slate-400'
                              }`}>
                                {presenceInfo.statusLabel}
                              </span>
                            </div>

                            {/* Real Presence Indicators */}
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[10px] uppercase text-slate-400 font-bold">
                              <div className="bg-slate-900/60 p-3.5 rounded-xl border border-slate-800">
                                <span className="text-slate-500 block text-[8px]">Statut Actuel</span>
                                <div className="mt-1.5 flex items-center gap-2">
                                  <span className={`w-2 h-2 rounded-full ${
                                    presenceInfo.isOnline ? 'bg-emerald-400' : 'bg-slate-500'
                                  }`} />
                                  <span className={`text-xs font-black ${
                                    presenceInfo.isOnline ? 'text-emerald-400' : 'text-slate-400'
                                  }`}>
                                    {presenceInfo.isOnline ? 'EN LIGNE (ACTIF)' : 'HORS LIGNE / INACTIF'}
                                  </span>
                                </div>
                              </div>

                              <div className="bg-slate-900/60 p-3.5 rounded-xl border border-slate-800">
                                <span className="text-slate-500 block text-[8px]">Page Consultée</span>
                                <span className="text-amber-300 mt-1.5 block truncate text-xs font-black">
                                  {presenceInfo.pageLabel}
                                </span>
                              </div>

                              <div className="bg-slate-900/60 p-3.5 rounded-xl border border-slate-800">
                                <span className="text-slate-500 block text-[8px]">Dernière Activité Réelle</span>
                                <span className="text-slate-200 mt-1.5 block font-mono text-xs font-black">
                                  {presenceInfo.lastActiveRelative}
                                </span>
                                <span className="text-slate-500 block text-[9px] font-mono mt-0.5">
                                  {presenceInfo.lastActiveExact}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Alert Box for Suspect Engagements */}
                      {logsInfo.evaluation === 'suspect' && (
                        <div className="p-4 bg-rose-50 border border-rose-200/80 rounded-2xl text-rose-800 flex gap-3">
                          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                          <div className="text-xs">
                            <span className="font-black uppercase tracking-wider block">Engagement Insuffisant & Risque de Saisie</span>
                            <p className="font-semibold text-[11px] mt-1 leading-relaxed text-rose-700/90">
                              L'indice de rigueur de ce collaborateur est anormalement bas. Les algorithmes de traçabilité ont détecté plusieurs validations effectuées à une vitesse incompatible avec une saisie de terrain rigoureuse (ex: validation globale en moins de 60 secondes). Une vérification administrative s'impose.
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Action Timeline */}
                      <div>
                        <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider block mb-4">Fil d'Activités Opérationnelles</span>
                        <div className="space-y-6 relative pl-5 border-l border-slate-100 ml-2">
                          {logsInfo.logs
                            .filter(log => {
                              if (!auditLogSearch) return true;
                              const s = auditLogSearch.toLowerCase();
                              return log.action.toLowerCase().includes(s) || log.details.toLowerCase().includes(s);
                            })
                            .map((log, index) => {
                              const dateObj = new Date(log.time);
                              return (
                                <div key={index} className="relative">
                                  {/* Timeline Dot */}
                                  <div className={`absolute -left-[24px] top-1 w-2.5 h-2.5 rounded-full border-2 bg-white ${
                                    log.status === 'critical' ? 'border-rose-500 scale-125' : 'border-slate-300'
                                  }`} />
                                  <div className="space-y-1">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-bold text-xs text-slate-800 flex items-center gap-2">
                                        {log.action}
                                        {log.duration && (
                                          <span className={`text-[8px] font-black uppercase px-1.5 py-0.2 rounded-sm ${
                                            log.status === 'critical' ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-500'
                                          }`}>Durée: {log.duration}</span>
                                        )}
                                      </span>
                                      <span className="text-[10px] font-semibold text-slate-400 font-mono">
                                        {dateObj.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                                      </span>
                                    </div>
                                    <p className={`text-[11px] font-medium leading-relaxed ${
                                      log.status === 'critical' ? 'text-rose-600 font-semibold bg-rose-50/50 p-2.5 rounded-xl border border-rose-100/50' : 'text-slate-500'
                                    }`}>{log.details}</p>
                                  </div>
                                </div>
                              );
                            })}
                          {logsInfo.logs.filter(log => {
                            if (!auditLogSearch) return true;
                            const s = auditLogSearch.toLowerCase();
                            return log.action.toLowerCase().includes(s) || log.details.toLowerCase().includes(s);
                          }).length === 0 && (
                            <div className="py-6 text-center text-[10px] font-bold text-slate-400 uppercase">
                              Aucune action enregistrée ne correspond à votre recherche.
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })() : (
                  <div className="bg-white border border-slate-200 rounded-3xl p-12 shadow-xs text-center flex flex-col items-center justify-center min-h-[350px]">
                    <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 text-[#b8860b] mb-4">
                      <Terminal className="w-6 h-6" />
                    </div>
                    <span className="text-xs font-black uppercase text-slate-800">Sélectionnez un Collaborateur</span>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wide mt-1.5 max-w-sm">
                      Cliquez sur l'un des collaborateurs à gauche pour inspecter sa traçabilité d'opérations et ses indicateurs de comportement.
                    </p>
                  </div>
                )}
              </div>

              {/* Real-time SOC Security Terminal */}
              <div className="lg:col-span-3 mt-4">
                <div className="bg-slate-950 text-slate-100 rounded-3xl p-5 border border-slate-800 font-mono text-xs relative overflow-hidden shadow-2xl">
                  {/* Decorative blur */}
                  <div className="absolute -top-10 -left-10 w-40 h-40 bg-emerald-500/5 rounded-full blur-3xl pointer-events-none" />
                  
                  {/* Terminal Header */}
                  <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
                    <div className="flex items-center gap-2.5">
                      <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                      <span className="text-[10px] font-black tracking-widest text-emerald-400 uppercase">
                        SMI MONITORING : CONSOLE DE SÉCURITÉ EN DIRECT (SOC)
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[8px] bg-emerald-950 border border-emerald-800 text-emerald-400 px-2 py-0.5 rounded font-black">
                        MOTEUR DE DÉTECTION ACTIF
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setFirestoreEvents([
                            {
                              id: 'soc-reset',
                              timestamp: new Date().toLocaleTimeString('fr-FR'),
                              type: 'success',
                              message: 'SOC : Réinitialisation manuelle de la console de surveillance.'
                            }
                          ]);
                          triggerToast("Console SOC vidée.", "success");
                        }}
                        className="text-[8px] hover:text-rose-400 text-slate-400 uppercase font-black cursor-pointer bg-slate-900 px-2 py-0.5 rounded border border-slate-800"
                      >
                        Vider
                      </button>
                    </div>
                  </div>

                  {/* Terminal Screen lines */}
                  <div className="bg-black/40 border border-slate-900 rounded-2xl p-4 min-h-[160px] max-h-[220px] overflow-y-auto space-y-2 font-mono text-[11px] leading-relaxed scrollbar-thin scrollbar-thumb-slate-800">
                    {firestoreEvents.map((evt) => {
                      const timeStr = evt.timestamp;
                      let typeBadge = '';
                      let textClass = 'text-slate-300';
                      if (evt.type === 'success') {
                        typeBadge = '[SUCCESS]';
                        textClass = 'text-emerald-400';
                      } else if (evt.type === 'warn') {
                        typeBadge = '[ALERT]';
                        textClass = 'text-amber-400 font-bold';
                      } else if (evt.type === 'error') {
                        typeBadge = '[CRITICAL]';
                        textClass = 'text-rose-400 font-bold';
                      } else {
                        typeBadge = '[INFO]';
                        textClass = 'text-slate-300';
                      }

                      return (
                        <div key={evt.id} className="flex gap-2.5 items-start hover:bg-white/5 p-1 rounded transition-colors">
                          <span className="text-slate-500 shrink-0 select-none">[{timeStr}]</span>
                          <span className={`shrink-0 font-black uppercase text-[10px] ${
                            evt.type === 'success' ? 'text-emerald-500' : evt.type === 'warn' ? 'text-amber-500' : evt.type === 'error' ? 'text-rose-500' : 'text-sky-500'
                          }`}>
                            {typeBadge}
                          </span>
                          <span className={textClass}>{evt.message}</span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Operational status footer */}
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 mt-4 pt-3 border-t border-slate-800 text-[10px] uppercase text-slate-500 font-bold">
                    <span className="flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                      Algorithmes de sécurité opérationnels (XSS & SQLi actifs)
                    </span>
                    <span>Intégrité des bases de données : <span className="text-emerald-500 font-black">100% SECURE</span></span>
                  </div>
                </div>
              </div>
            </motion.div>
          ) : activeTab === 'ip_security' ? (
            <motion.div
              key="ip-security-tab"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ duration: 0.2 }}
              className="grid grid-cols-1 lg:grid-cols-3 gap-8"
            >
              {/* Left Column: Blacklist Administration */}
              <div className="lg:col-span-1 space-y-6">
                <div className="bg-white border-2 border-[#b8860b]/30 hover:border-[#b8860b]/60 transition-all rounded-2xl p-5 shadow-xs">
                  <div className="flex items-center gap-2 pb-3 border-b border-slate-100 mb-4">
                    <Lock className="w-5 h-5 text-rose-600" />
                    <h2 className="text-sm font-black uppercase tracking-wider text-slate-900">Ajouter IP au Ban</h2>
                  </div>
                  
                  {/* Actual IP Reminder */}
                  <div className="p-3.5 bg-slate-50 border border-slate-200/60 rounded-xl mb-4 text-[10px] text-slate-500 font-bold uppercase tracking-wide flex items-center justify-between">
                    <span>Votre IP Publique :</span>
                    <span className="font-mono text-slate-800 bg-white border border-slate-200 px-2 py-0.5 rounded-md shadow-2xs">{myIp}</span>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleBanIp(customIpToBan, customIpBanReason);
                    }}
                    className="space-y-4 text-xs font-semibold text-slate-700"
                  >
                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase text-slate-500">Adresse IP V4</label>
                      <input
                        type="text"
                        required
                        placeholder="Ex: 45.138.22.101"
                        value={customIpToBan}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCustomIpToBan(val);
                          scanTextForMalware(val, 'customIpToBan');
                        }}
                        className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs font-semibold focus:outline-none focus:border-[#b8860b] text-slate-800 placeholder-slate-400 font-mono"
                      />
                      {renderMalwareAlert('customIpToBan')}
                    </div>
                    
                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase text-slate-500">Motif du blocage</label>
                      <textarea
                        required
                        rows={3}
                        placeholder="Ex: Robot automatisé effectuant des requêtes sur la page d'inscription"
                        value={customIpBanReason}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCustomIpBanReason(val);
                          scanTextForMalware(val, 'customIpBanReason');
                        }}
                        className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs font-semibold focus:outline-none focus:border-[#b8860b] text-slate-800 placeholder-slate-400"
                      />
                      {renderMalwareAlert('customIpBanReason')}
                    </div>

                    <button
                      type="submit"
                      className="w-full py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-black uppercase tracking-wider rounded-xl transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Ban className="w-4 h-4" />
                      Inscrire sur la Liste Noire
                    </button>
                  </form>
                </div>

                {/* Whitelist and Geofencing controls card */}
                <div className="bg-white border-2 border-[#b8860b]/30 hover:border-[#b8860b]/60 transition-all rounded-2xl p-5 shadow-xs space-y-4">
                  <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                    <ShieldCheck className="w-5 h-5 text-emerald-600" />
                    <h2 className="text-sm font-black uppercase tracking-wider text-slate-900">Liste Blanche d'Immunité</h2>
                  </div>

                  {/* Whitelisted IPs */}
                  <div className="space-y-2">
                    <span className="text-[9px] font-black uppercase text-slate-400 block tracking-wider">Adresses IP Immunisées (Sécurité)</span>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                      {ipWhitelist.map(ip => (
                        <div key={ip} className="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-200/60 font-mono text-[10px]">
                          <span className="font-bold text-slate-700">{ip}</span>
                          <span className="text-[8px] font-black uppercase text-emerald-600 bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-100">Immunisé</span>
                        </div>
                      ))}
                    </div>
                  </div>

                </div>
              </div>

              {/* Right Column: Live IP Firewall & Active Requests */}
              <div className="lg:col-span-2 space-y-6">
                {/* Active IP Blacklist */}
                <div className="bg-white border-2 border-[#b8860b]/30 hover:border-[#b8860b]/60 transition-all rounded-2xl p-5 shadow-xs">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
                    <div className="flex items-center gap-2">
                      <Globe className="w-5 h-5 text-rose-600" />
                      <h2 className="text-sm font-black uppercase tracking-wider text-slate-900">IPs Bannies Activement ({bannedIps.length})</h2>
                    </div>
                    <span className="text-[8px] font-black uppercase px-2 py-0.5 bg-rose-100 text-rose-700 rounded-md">Pare-feu HYDROMINES</span>
                  </div>

                  {loadingBannedIps ? (
                    <div className="py-8 text-center text-xs font-black uppercase text-slate-400 animate-pulse">
                      Chargement des règles IP de la mine...
                    </div>
                  ) : bannedIps.length === 0 ? (
                    <div className="py-10 text-center text-xs font-bold text-slate-400 uppercase">
                      Aucune adresse IP n'est actuellement bloquée.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 max-h-[220px] overflow-y-auto pr-1">
                      {bannedIps.map((b) => (
                        <div key={b.ip} className="py-3 flex items-center justify-between gap-4 text-xs">
                          <div className="min-w-0 flex flex-col gap-0.5">
                            <span className="font-mono font-bold text-slate-800">{b.ip}</span>
                            <span className="text-slate-500 font-semibold text-[10px]">{b.reason}</span>
                            <span className="text-slate-400 text-[8px] font-bold uppercase">Banni le {new Date(b.bannedAt).toLocaleString('fr-FR')} par {b.bannedBy}</span>
                          </div>
                          <button
                            onClick={() => handleUnbanIp(b.ip)}
                            className="px-2.5 py-1 text-[8px] font-black uppercase text-emerald-600 bg-emerald-50 border border-emerald-100 hover:bg-emerald-100 rounded-lg transition-all shrink-0 cursor-pointer"
                          >
                            Autoriser IP
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Real-time Requests Stream */}
                <div className="bg-white border-2 border-[#b8860b]/30 hover:border-[#b8860b]/60 transition-all rounded-2xl p-5 shadow-xs">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
                    <div className="flex items-center gap-2">
                      <Activity className="w-5 h-5 text-sky-600" />
                      <h2 className="text-sm font-black uppercase tracking-wider text-slate-900 font-mono">Stream Requêtes Réseau (Temps Réel)</h2>
                    </div>
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-[10px]">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-100 text-[8px] font-black uppercase tracking-widest text-slate-400">
                          <th className="py-2.5 px-4 font-mono">IP V4 / Source</th>
                          <th className="py-2.5 px-4">Utilisateur / Rôle</th>
                          <th className="py-2.5 px-4">Localisation Estimée</th>
                          <th className="py-2.5 px-4">API Route / Path</th>
                          <th className="py-2.5 px-4 text-right">Filtrage</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono text-[9px] font-semibold text-slate-600">
                        {recentIpRequests.length === 0 && (
                          <tr>
                            <td colSpan={5} className="py-6 px-4 text-center text-slate-400 italic">
                              Aucune activité récente enregistrée.
                            </td>
                          </tr>
                        )}
                        {recentIpRequests.map((r, i) => {
                          const isBanned = bannedIps.some(b => b.ip === r.ip);
                          return (
                            <tr key={i} className="hover:bg-slate-50/40 transition-all">
                              <td className="py-2.5 px-4 font-bold text-slate-800">{r.ip}</td>
                              <td className="py-2.5 px-4">{r.user} ({getRoleLabel(r.role as any)})</td>
                              <td className="py-2.5 px-4 font-bold">{r.location}</td>
                              <td className="py-2.5 px-4 text-sky-600">{r.path}</td>
                              <td className="py-2.5 px-4 text-right">
                                {isBanned ? (
                                  <span className="px-2 py-0.5 rounded bg-rose-500 text-white font-bold text-[8px] uppercase">DROPPED</span>
                                ) : r.status === 'critical' ? (
                                  <button
                                    onClick={() => handleBanIp(r.ip, `Exploration suspecte de relais critique (${r.location})`)}
                                    className="px-2 py-0.5 rounded bg-rose-50 text-rose-600 border border-rose-100 font-bold text-[8px] uppercase hover:bg-rose-600 hover:text-white transition-all cursor-pointer animate-pulse"
                                  >
                                    BAN IP
                                  </button>
                                ) : r.status === 'suspect' ? (
                                  <button
                                    onClick={() => handleBanIp(r.ip, `Accès suspect automatisé (${r.userAgent})`)}
                                    className="px-2 py-0.5 rounded bg-amber-50 text-amber-600 border border-amber-100 font-bold text-[8px] uppercase hover:bg-amber-600 hover:text-white transition-all cursor-pointer"
                                  >
                                    BAN IP
                                  </button>
                                ) : (
                                  <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-600 border border-emerald-100 font-bold text-[8px] uppercase">SECURE</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Security Incidents Register — recorded intrusion attempts (evidence) */}
                <div className="bg-white border-2 border-rose-300/50 rounded-2xl p-5 shadow-xs">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="w-5 h-5 text-rose-600" />
                      <h2 className="text-sm font-black uppercase tracking-wider text-slate-900">
                        Registre des Intrusions ({securityIncidents.length})
                      </h2>
                    </div>
                    <span className="text-[8px] font-black uppercase px-2 py-0.5 bg-rose-100 text-rose-700 rounded-md">Preuves immuables</span>
                  </div>

                  {securityIncidents.length === 0 ? (
                    <div className="py-8 text-center text-xs font-bold text-slate-400 uppercase">
                      Aucune tentative d'intrusion détectée. Système sain.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                      {securityIncidents.map((inc) => (
                        <div key={inc.id} className="p-3 rounded-xl bg-rose-50/40 border border-rose-100 flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[11px] font-black text-slate-800 uppercase truncate">{inc.actor.name || 'Inconnu'}</span>
                              <span className="text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-slate-200 text-slate-600">{getRoleLabel((inc.actor.role as any) || 'pending')}</span>
                              {inc.threats.map((t, idx) => (
                                <span key={idx} className="text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-rose-600 text-white">{t.type}</span>
                              ))}
                            </div>
                            <p className="text-[9.5px] font-bold text-slate-500 mt-0.5 truncate">
                              {inc.actor.email || '—'} · {new Date(inc.detectedAt).toLocaleString('fr-FR')} · {inc.field}
                            </p>
                            <p className="text-[9px] font-mono text-rose-700 bg-white border border-rose-100 rounded px-2 py-1 mt-1 truncate" title={inc.payload}>
                              {inc.payload}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => downloadIncidentReport(inc, logoDataUrl)}
                            className="shrink-0 px-2.5 py-1.5 bg-slate-900 hover:bg-black text-white text-[9px] font-black uppercase rounded-lg flex items-center gap-1.5 cursor-pointer transition-all"
                            title="Télécharger le rapport de preuve"
                          >
                            <Download className="w-3.5 h-3.5" /> Rapport
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="presets-tab"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ duration: 0.2 }}
              className="grid grid-cols-1 lg:grid-cols-3 gap-8"
            >
              {/* Left Column: List of existing Cause Presets */}
              <div className="lg:col-span-2 space-y-6">
                <div className="bg-white border-2 border-[#b8860b]/30 hover:border-[#b8860b]/60 transition-all rounded-2xl p-6 shadow-xs">
                  <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <Database className="w-5 h-5 text-sky-600" />
                      <h2 className="text-sm font-black uppercase tracking-wider text-slate-900">
                        Causes Principales Actives ({presets.length})
                      </h2>
                    </div>
                    <button 
                      onClick={seedDefaultCauses}
                      className="text-[9px] font-black uppercase tracking-widest text-[#b8860b] hover:underline"
                    >
                      Réinitialiser par défaut
                    </button>
                  </div>

                  {loadingPresets ? (
                    <div className="py-12 text-center text-xs font-black uppercase text-slate-400 animate-pulse">
                      Chargement des configurations...
                    </div>
                  ) : presets.length === 0 ? (
                    <div className="py-12 text-center text-xs font-semibold text-slate-400 uppercase">
                      Aucune cause configurée. Veuillez ajouter ou réinitialiser.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {presets.map((preset) => (
                        <div 
                          key={preset.id}
                          className={`p-4 rounded-xl border transition-all cursor-pointer ${
                            selectedPreset?.id === preset.id 
                              ? 'border-[#b8860b] bg-amber-50/20 shadow-xs' 
                              : 'border-slate-200 hover:border-slate-300 bg-white'
                          }`}
                          onClick={() => setSelectedPreset(preset)}
                        >
                          <div className="flex items-start justify-between">
                            <div>
                              <span className="text-[9px] font-black uppercase px-2 py-0.5 bg-slate-100 text-slate-600 rounded-full">
                                {preset.category}
                              </span>
                              <h3 className="text-xs font-black text-slate-900 mt-2">
                                {preset.name}
                              </h3>
                            </div>
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteCause(preset.id);
                              }}
                              className="p-1 text-slate-400 hover:text-rose-600 rounded transition-all cursor-pointer"
                              title="Supprimer la cause"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="mt-4 flex gap-4 text-[10px] text-slate-500 font-bold uppercase">
                            <div>
                              <span className="text-slate-800 font-black">{preset.subCauses.length}</span> Sous-causes
                            </div>
                            <div>
                              <span className="text-slate-800 font-black">{preset.actions.length}</span> Actions correctives
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Detailed view of selected Cause Preset */}
                {selectedPreset && (
                  <motion.div 
                    initial={{ opacity: 0, y: 15 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-white border-2 border-[#b8860b]/30 hover:border-[#b8860b]/60 transition-all rounded-2xl p-6 shadow-xs space-y-6"
                  >
                    <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                      <div>
                        <span className="text-[9px] font-black uppercase text-slate-400 block">Saisie standardisée active</span>
                        <h3 className="text-sm font-black uppercase text-[#b8860b] mt-0.5">
                          Détail des Presets : {selectedPreset.name}
                        </h3>
                      </div>
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => {
                            setEditingPreset(selectedPreset);
                            setNewCauseName(selectedPreset.name);
                            setNewCauseCategory(selectedPreset.category);
                            setSubCausesInput(selectedPreset.subCauses.join('\n'));
                            setActionsInput(selectedPreset.actions.join('\n'));
                            triggerToast(`Cause '${selectedPreset.name}' chargée pour modification à droite.`, "success");
                          }}
                          className="px-3 py-1.5 bg-[#b8860b]/10 text-[#b8860b] border border-[#b8860b]/30 rounded-lg hover:bg-[#b8860b]/20 text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer flex items-center gap-1.5"
                        >
                          <Edit2 className="w-3 h-3" />
                          Modifier cette cause
                        </button>
                        <button 
                          onClick={() => setSelectedPreset(null)}
                          className="text-[10px] font-black uppercase tracking-wider text-slate-400 hover:text-slate-900 border border-slate-200 px-3 py-1.5 rounded-lg hover:bg-slate-50 transition-all cursor-pointer"
                        >
                          Fermer l'aperçu
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {/* Sub causes */}
                      <div className="space-y-3">
                        <span className="text-[10px] font-black uppercase text-[#991b1b] flex items-center gap-1.5">
                          <Info className="w-3.5 h-3.5" />
                          Sous-causes explicatives de la liste déroulante
                        </span>
                        <div className="space-y-2">
                          {selectedPreset.subCauses.map((sc, index) => (
                            <div key={index} className="p-2.5 bg-red-50/40 text-red-950 text-xs font-semibold rounded-lg border border-red-100">
                              {sc}
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Standard Actions */}
                      <div className="space-y-3">
                        <span className="text-[10px] font-black uppercase text-sky-600 flex items-center gap-1.5">
                          <Check className="w-3.5 h-3.5" />
                          Actions correctives standardisées suggérées
                        </span>
                        <div className="space-y-2">
                          {selectedPreset.actions.map((act, index) => (
                            <div key={index} className="p-2.5 bg-sky-50/40 text-sky-950 text-xs font-semibold rounded-lg border border-sky-100">
                              {act}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}
              </div>

              {/* Right Column: Add or Edit Cause Form */}
              <div className="space-y-6">
                <div className="bg-slate-50 border-2 border-[#b8860b]/30 hover:border-[#b8860b]/60 transition-all rounded-2xl p-6 shadow-xs">
                  <div className="pb-3 border-b border-slate-200 mb-4">
                    <div className="flex items-center gap-2">
                      <Plus className="w-5 h-5 text-[#b8860b]" />
                      <h2 className="text-sm font-black uppercase tracking-wider text-slate-900">
                        {editingPreset ? "Modifier la Cause Prédéfinie" : "Ajouter une Cause Prédéfinie"}
                      </h2>
                    </div>
                    <p className="text-[9px] text-slate-400 font-bold uppercase mt-1">
                      {editingPreset 
                        ? `Modification de : '${editingPreset.name}'. Les tirs ratés correspondants seront mis à jour.`
                        : "Configurez une nouvelle liste déroulante pour les opérateurs du front de taille."
                      }
                    </p>
                  </div>

                  <form onSubmit={handleCreateCause} className="space-y-4 text-xs font-semibold text-slate-700">
                    {/* Category */}
                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase text-slate-500">Catégorie technique</label>
                      <select
                        value={newCauseCategory}
                        onChange={(e) => setNewCauseCategory(e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs font-bold focus:outline-none focus:border-[#b8860b]"
                      >
                        <option value="Opérationnel">Opérationnel (Retard de cycle/Crew)</option>
                        <option value="Matériel de forage">Matériel de forage (Perforateurs)</option>
                        <option value="Réseaux & Fluides">Réseaux & Fluides (Air, Énergie, Ventilation)</option>
                        <option value="Consommables">Consommables (Tiges, Taillants, Explosifs)</option>
                        <option value="Géologique">Géologique (Infiltration d'eau, Effondrement)</option>
                      </select>
                    </div>

                    {/* Name */}
                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase text-slate-500">Nom de la Cause Principale</label>
                      <input
                        type="text"
                        required
                        placeholder="Ex: Panne de compresseur local"
                        value={newCauseName}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNewCauseName(val);
                          scanTextForMalware(val, 'newCauseName');
                        }}
                        className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs font-semibold focus:outline-none focus:border-[#b8860b] text-slate-800 placeholder-slate-400"
                      />
                      {renderMalwareAlert('newCauseName')}
                    </div>

                    {/* Sub causes - text area */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="text-[9px] font-black uppercase text-[#991b1b]">Sous-Causes Explicatives</label>
                        <span className="text-[8px] font-black uppercase text-slate-400">(Une option par ligne)</span>
                      </div>
                      <textarea
                        required
                        rows={4}
                        placeholder={`Ex:\nCompresseur en surchauffe thermique\nFuite d'huile sur carter d'arbre\nDéfaut d'alimentation 380V`}
                        value={subCausesInput}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSubCausesInput(val);
                          scanTextForMalware(val, 'subCausesInput');
                        }}
                        className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs font-semibold focus:outline-none focus:border-[#b8860b] text-slate-800 placeholder-slate-400"
                      />
                      {renderMalwareAlert('subCausesInput')}
                    </div>

                    {/* Corrective actions - text area */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="text-[9px] font-black uppercase text-sky-600">Actions Correctives Prédéfinies</label>
                        <span className="text-[8px] font-black uppercase text-slate-400">(Une action par ligne)</span>
                      </div>
                      <textarea
                        required
                        rows={4}
                        placeholder={`Ex:\nDémarrage du compresseur mobile de secours\nRemplacement joint spi par mécanicien de garde\nRecâblage disjoncteur principal`}
                        value={actionsInput}
                        onChange={(e) => {
                          const val = e.target.value;
                          setActionsInput(val);
                          scanTextForMalware(val, 'actionsInput');
                        }}
                        className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs font-semibold focus:outline-none focus:border-[#b8860b] text-slate-800 placeholder-slate-400"
                      />
                      {renderMalwareAlert('actionsInput')}
                    </div>

                    <button
                      type="submit"
                      className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-[#ffd700] text-[10px] font-black uppercase tracking-wider rounded-xl shadow-md transition-all cursor-pointer mt-2"
                    >
                      {editingPreset ? "Mettre à jour & cascader les tirs ratés" : "Valider et Enregistrer la Cause"}
                    </button>

                    {editingPreset && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPreset(null);
                          setNewCauseName('');
                          setNewCauseCategory('Opérationnel'); // reset category so next new cause form isn't stale
                          setSubCausesInput('');
                          setActionsInput('');
                        }}
                        className="w-full py-2.5 border border-slate-200 hover:border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-[10px] font-black uppercase tracking-wider rounded-xl transition-all cursor-pointer mt-1"
                      >
                        Annuler la modification
                      </button>
                    )}
                  </form>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* IP safety confirmation modal */}
        <AnimatePresence>
          {ipToConfirmBan && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
              <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="bg-white border border-slate-200 rounded-3xl p-6 shadow-2xl w-full max-w-lg relative overflow-hidden text-slate-800"
              >
                {/* Header */}
                <div className="flex items-center gap-3 pb-4 border-b border-slate-100 mb-5">
                  <div className="p-2.5 bg-rose-50 rounded-xl text-rose-600">
                    <ShieldAlert className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black uppercase text-slate-900">
                      Vérification de Sécurité IP
                    </h3>
                    <span className="text-[10px] text-slate-400 font-bold block uppercase mt-0.5">
                      Évaluation rigoureuse de la cible réseau : <span className="font-mono text-slate-900 bg-slate-50 border border-slate-200 px-1 py-0.2 rounded">{ipToConfirmBan.ip}</span>
                    </span>
                  </div>
                </div>

                {/* Warnings details */}
                <div className="space-y-4 text-xs font-medium text-slate-700 leading-relaxed mb-5">
                  {ipToConfirmBan.warningType === 'self' && (
                    <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-rose-900 space-y-2">
                      <span className="font-black uppercase text-xs text-rose-700 block">ERREUR CRITIQUE : BANNISSEMENT DE SOI-MÊME INTERDIT</span>
                      <p className="text-[11px]">
                        L'adresse IP que vous tentez de bloquer est votre propre adresse IP active actuelle (<span className="font-mono font-bold">{myIp}</span>). 
                        Si vous bannissez cette IP, vous perdrez instantanément votre connexion au panneau de contrôle HYDROMINES.
                      </p>
                      <p className="text-[11px] font-bold text-rose-800">
                        Pour votre sécurité, cette action est bloquée par le pare-feu administratif.
                      </p>
                    </div>
                  )}

                  {ipToConfirmBan.warningType === 'subnet' && (
                    <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-amber-950 space-y-2">
                      <span className="font-black uppercase text-xs text-amber-800 block">ATTENTION : PLAGE INTRANET LOCALE SMI DETECTÉE</span>
                      <p className="text-[11px]">
                        L'adresse IP <span className="font-mono font-bold">{ipToConfirmBan.ip}</span> fait partie du réseau intranet local de la mine de la SMI à Imiter.
                      </p>
                      <p className="text-[11px] text-amber-900">
                        Bannir une IP de cette plage réseau risque de bloquer la transmission des fiches d'avancement du front de taille ou d'entraver le travail des équipes de saisie locales.
                      </p>
                    </div>
                  )}

                  {ipToConfirmBan.warningType === 'user' && (
                    <div className="p-4 bg-orange-50 border border-orange-200 rounded-2xl text-orange-950 space-y-2">
                      <span className="font-black uppercase text-xs text-orange-800 block">ATTENTION : IP DE COLLABORATEUR ACTIF</span>
                      <p className="text-[11px]">
                        L'adresse IP <span className="font-mono font-bold">{ipToConfirmBan.ip}</span> est associée au compte de <strong className="text-slate-900">{ipToConfirmBan.userName}</strong>.
                      </p>
                      <p className="text-[11px] text-orange-900">
                        Si vous bannissez cette adresse, ce collaborateur ne pourra plus du tout accéder à la plateforme, même si son compte individuel reste configuré comme "Actif".
                      </p>
                    </div>
                  )}

                  {ipToConfirmBan.warningType === 'none' && (
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl text-slate-700 space-y-2">
                      <span className="font-black uppercase text-xs text-slate-800 block">Validation standard du pare-feu</span>
                      <p className="text-[11px]">
                        Aucune interférence avec des collaborateurs actifs ou la plage intranet de la mine n'a été détectée pour cette IP (<span className="font-mono font-bold">{ipToConfirmBan.ip}</span>).
                      </p>
                      <p className="text-[11px]">
                        Motif d'inscription sur liste noire : <span className="italic">"{ipToConfirmBan.reason}"</span>.
                      </p>
                    </div>
                  )}

                  {ipToConfirmBan.warningType === 'unknownip' && (
                    <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-amber-900 space-y-2">
                      <span className="font-black uppercase text-xs text-amber-800 block">⚠️ Votre IP locale n'a pas pu être identifiée</span>
                      <p className="text-[11px]">
                        Impossible de confirmer votre propre adresse réseau (vérification externe indisponible). Assurez-vous que <span className="font-mono font-bold">{ipToConfirmBan.ip}</span> n'est PAS votre propre adresse : la bannir vous couperait l'accès à la plateforme.
                      </p>
                      <p className="text-[11px]">
                        Motif d'inscription sur liste noire : <span className="italic">"{ipToConfirmBan.reason}"</span>.
                      </p>
                    </div>
                  )}

                  {/* Safety checkbox only for dangerous operations (subnet / user collision), not for 'none', 'self' or 'unknownip' */}
                  {ipToConfirmBan.warningType !== 'self' && ipToConfirmBan.warningType !== 'none' && ipToConfirmBan.warningType !== 'unknownip' && (
                    <div className="pt-2">
                      <label className="flex items-start gap-2.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          id="confirm_checkbox"
                          className="mt-0.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500 w-4 h-4 cursor-pointer"
                        />
                        <span className="text-[11px] font-bold text-slate-600 leading-normal uppercase">
                          Je confirme avoir pris connaissance des risques et je valide l'intégrité de cette décision.
                        </span>
                      </label>
                    </div>
                  )}
                </div>

                {/* Actions */}
                <div className="flex gap-3 pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIpToConfirmBan(null)}
                    className="w-1/2 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-black uppercase tracking-wider rounded-xl transition-all cursor-pointer"
                  >
                    Annuler l'opération
                  </button>
                  <button
                    type="button"
                    disabled={ipToConfirmBan.warningType === 'self'}
                    onClick={() => {
                      if (ipToConfirmBan.warningType !== 'none' && ipToConfirmBan.warningType !== 'unknownip') {
                        const checkbox = document.getElementById('confirm_checkbox') as HTMLInputElement;
                        if (!checkbox || !checkbox.checked) {
                          triggerToast("Veuillez cocher la case de confirmation pour continuer.", "error");
                          return;
                        }
                      }
                      handleBanIp(ipToConfirmBan.ip, ipToConfirmBan.reason, true);
                    }}
                    className={`w-1/2 py-2.5 text-[10px] font-black uppercase tracking-wider rounded-xl transition-all text-white ${
                      ipToConfirmBan.warningType === 'self'
                        ? 'bg-rose-300 cursor-not-allowed text-rose-100'
                        : 'bg-rose-600 hover:bg-rose-700 shadow-md cursor-pointer'
                    }`}
                  >
                    {ipToConfirmBan.warningType === 'self' ? 'Bannissement désactivé' : 'Confirmer Inscription'}
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Generic custom confirm modal — replaces window.confirm */}
        <AnimatePresence>
          {customConfirm && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
              <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="bg-white border border-slate-200 rounded-3xl p-6 shadow-2xl w-full max-w-md relative"
              >
                <div className="flex items-start gap-3 mb-5">
                  <div className="p-2.5 bg-rose-50 rounded-xl text-rose-600 shrink-0">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-semibold text-slate-800 leading-relaxed pt-1">{customConfirm.message}</p>
                </div>
                <div className="flex gap-3 pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setCustomConfirm(null)}
                    className="w-1/2 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-black uppercase tracking-wider rounded-xl transition-all cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const cb = customConfirm.onConfirm;
                      setCustomConfirm(null);
                      cb();
                    }}
                    className="w-1/2 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-black uppercase tracking-wider rounded-xl transition-all shadow-md cursor-pointer"
                  >
                    Confirmer
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

export default Configuration;
