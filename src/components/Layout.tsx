import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Check, BarChart3, Users, HardHat, AlertTriangle, LogOut, Menu, ChevronsLeft, ChevronsRight, Database, Plus, MapPin, Calendar, RefreshCw, Activity, Wrench, Mail, AlertCircle, CheckCircle2, Crown, Hammer, GraduationCap, FileText, TrendingUp, Mountain, Pickaxe } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useSite } from '../contexts/SiteContext';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { db } from '../lib/firebase';
import { doc, collection, collectionGroup, query, where, onSnapshot, updateDoc, orderBy, limit } from 'firebase/firestore';
import { format } from 'date-fns';
import { rotationDueMonday } from '../lib/rotation';
import { applyDueRotation } from '../lib/applyDueRotation';
import { runDfMeterMigrationOnce } from '../lib/dfMeterMigration';
import { runTypeCorrectionOnce } from '../lib/typeCorrectionMigration';
import { actorFromAuth } from '../lib/auditTrail';
import { notify } from './ToastHost';
import { isAddressee, hasRead, emailKeyOf } from '../lib/messageTargeting';
import { postThreadReply, REPLY_ACTS, replyActOf, type ReplyAct } from '../lib/directives';
import { startServerClockSync, serverNow, serverIso } from '../lib/serverClock';
import { getMonthPeriod, monthKeyForDate, type ClosuresMap } from '../lib/closurePeriods';
import { countPendingAnnexGaps, countPendingMinageGaps, isResolvedStatus, overdueGapsSummary, GAP_KIND_LABELS, GAP_KIND_PLURAL, type GapKind } from '../lib/nonRealisation';
import { getFreeWindowMs, getFreeWindowHours } from '../lib/operationalDelays';
import { annexTypesOf } from '../lib/operationTypes';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { countPendingPresenceGaps } from '../lib/planPresence';
import { HeaderNotifications } from './HeaderNotifications';
import { ThemeToggle } from './ThemeToggle';
import { restoreUserTheme } from '../theme/theme';
import logoImg from '../assets/images/excellence_logo.png';
import logoSombre from '../assets/images/hydromines-logo-sombre.webp'; // version « négative » pour fond sombre : slogan ivoire, « MINES » au rouge des briques
import sidebarBure from '../assets/images/sidebar-bure.webp';
import { bannerSources } from '../assets/banners';
const enteteSrc = bannerSources('entete');
import { LoginScreen } from './auth/LoginScreen';
import { IntroGoutte } from './auth/IntroGoutte';

// L'intro de la goutte n'est jouée qu'une fois par session de navigation.
const INTRO_KEY = 'hs_intro_seen';
const introAlreadySeen = () => { try { return sessionStorage.getItem(INTRO_KEY) === '1'; } catch { return false; } };

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}


interface NavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  roles?: string[];
  category: 'direction' | 'production' | 'ingenierie' | 'analyse' | 'admin';
}

const NAV_ITEMS: NavItem[] = [
  // DIRECTION
  {
    id: 'espace_dt',
    label: 'Espace Direction Technique',
    icon: <Crown className="w-5 h-5" />,
    roles: ['admin', 'direction'],
    category: 'direction'
  },

  // OPÉRATIONS CHANTIER
  { id: 'planning', label: 'Planification', icon: <Calendar className="w-5 h-5" />, category: 'production' },
  { id: 'production', label: 'Registre Journalier', icon: <Plus className="w-5 h-5" />, category: 'production' },
  { id: 'chantiers', label: 'Chantiers', icon: <MapPin className="w-5 h-5" />, category: 'production' },
  { id: 'creusements_divers', label: 'Creusements divers', icon: <Pickaxe className="w-5 h-5" />, category: 'production' },
  { id: '/volées-ratées', label: 'Volées Ratées', icon: <AlertTriangle className="w-5 h-5" />, category: 'production' },
  { id: 'explications', label: 'Explications', icon: <AlertTriangle className="w-5 h-5" />, category: 'production' },
  { id: 'boulonnage', label: 'Travaux annexes', icon: <Hammer className="w-5 h-5" />, category: 'production' },
  { id: 'rotation', label: 'Rotation des Postes', icon: <RefreshCw className="w-5 h-5" />, category: 'production' },
  
  // INGÉNIERIE & RÈGLEMENTS
  { id: 'technique', label: 'Technique Minière', icon: <Wrench className="w-5 h-5" />, category: 'ingenierie' },
  { id: 'formations', label: 'Formations', icon: <GraduationCap className="w-5 h-5" />, category: 'ingenierie' },
  {
    id: 'mineur_parfait',
    label: 'Le Mineur Parfait',
    icon: <HardHat className="w-5 h-5" />,
    category: 'ingenierie'
  },
  { id: '/tutoriel', label: 'Guide du Secrétaire', icon: <GraduationCap className="w-5 h-5" />, category: 'ingenierie' },
  
  // ANALYSE & PERFORMANCE
  { id: 'daily_report', label: 'Rapport Consolidé', icon: <FileText className="w-5 h-5" />, category: 'analyse' },
  { id: 'analytics', label: 'Analytique', icon: <BarChart3 className="w-5 h-5" />, category: 'analyse' },
  { id: 'analyse_strategie', label: 'Pilotage & Stratégie', icon: <Activity className="w-5 h-5" />, category: 'analyse' },
  { id: 'analyse_terrain', label: 'Performance Terrain', icon: <TrendingUp className="w-5 h-5" />, category: 'analyse' },
  { id: 'analyse_rh', label: 'Ressources Humaines', icon: <HardHat className="w-5 h-5" />, category: 'analyse' },
  { id: 'analyse_logistique', label: 'Matériel & Historiques', icon: <Database className="w-5 h-5" />, category: 'analyse' },

  // ADMIN
  { id: 'messages', label: 'Directives & Messages', icon: <Mail className="w-5 h-5" />, category: 'admin' },
  { id: 'admin', label: 'Administration', icon: <Users className="w-5 h-5" />, roles: ['admin', 'direction'], category: 'admin' },
  { id: 'import_smi', label: 'Import SMI', icon: <Database className="w-5 h-5" />, roles: ['admin'], category: 'admin' },
];

const prefetchPage = (id: string) => {
  switch (id) {
    case 'production':
      import('../pages/Production');
      break;
    case 'planning':
      import('../pages/Planning');
      break;
    case 'daily_report':
      import('../pages/DailyReport');
      break;
    case 'admin':
      import('../pages/Admin');
      break;
    case 'chantiers':
      import('../pages/Chantiers');
      break;
    case 'creusements_divers':
      import('../pages/CreusementsDivers');
      break;
    case 'rotation':
      import('../pages/RotationPoste');
      break;
    case 'analyse_strategie':
    case 'analyse_terrain':
    case 'analyse_rh':
    case 'analyse_logistique':
    case 'analyse_dashboard':
      import('../pages/AnalyseDashboard');
      break;
    case 'analytics':
      import('../pages/Analytics');
      break;
    case 'messages':
      import('../pages/Messages');
      break;
    case 'explication_non_realise':
    case 'explications':
      import('../pages/ExplicationNonRealise');
      break;
    case 'technique':
      import('../pages/TechniqueMiniere');
      break;
    case 'mineur_parfait':
      import('../pages/MineurParfait');
      break;
    case 'espace_dt':
      import('../pages/EspaceDT');
      break;
    case 'boulonnage':
      import('../pages/Boulonnage');
      break;
    case 'failed_blasts':
    case '/volées-ratées':
      import('../pages/FailedBlasts');
      break;
    case 'configuration':
      import('../pages/Configuration');
      break;
    case 'tutoriel':
    case '/tutoriel':
      import('../pages/Tutoriel');
      break;
    default:
      break;
  }
};

export const Layout: React.FC<{ 
  activeTab: string; 
  setActiveTab: (tab: string) => void;
  children: React.ReactNode;
}> = ({ activeTab, setActiveTab, children }) => {
  const { user, profile, loading, signIn, logout } = useAuth();
  const { siteConfig } = useSite();
  // Thème Jour / Nuit : reprend le choix propre à l'utilisateur dès la connexion
  React.useEffect(() => { restoreUserTheme(user?.uid); }, [user?.uid]);

  const [isOpen, setIsOpen] = React.useState(false);
  const [isMobile, setIsMobile] = React.useState(false);

  React.useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 1024);
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // Heure exacte du serveur (verrouillages 24 h, fenêtres de déverrouillage) : jamais l'horloge du PC.
  React.useEffect(() => {
    if (!user?.uid) return;
    return startServerClockSync(user.uid);
  }, [user?.uid]);

  const [rotationPending, setRotationPending] = React.useState(false);
  const [hasPendingRequests, setHasPendingRequests] = React.useState(false);
  const [pendingAccountsCount, setPendingAccountsCount] = React.useState(0);
  const [unexplainedCount, setUnexplainedCount] = React.useState(0);
  const [hoveredItem, setHoveredItem] = React.useState<{ label: string; top: number } | null>(null);

  // Intro de la goutte : 'intro' (en cours) -> 'reveal' (l'eau s'ouvre sur la galerie) -> 'done'
  const [introPhase, setIntroPhase] = React.useState<'intro' | 'reveal' | 'done'>(() =>
    introAlreadySeen() || (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ? 'done' : 'intro');
  const [postAuthPhase, setPostAuthPhase] = React.useState<
    'hidden' | 'showing' | 'wiping' | 'done'
  >('hidden');

  const [isLoggingOut, setIsLoggingOut] = React.useState(false);

  const handleInitiateLogout = async () => {
    setIsLoggingOut(true);
    setTimeout(async () => {
      try {
        await logout();
      } catch (err) {
        console.error("Logout error:", err);
      } finally {
        setIsLoggingOut(false);
      }
    }, 2000);
  };

  React.useEffect(() => {
    if (!user) {
      setPostAuthPhase('hidden');
      return;
    }
    setPostAuthPhase('showing');
    const timers = [
      setTimeout(() => setPostAuthPhase('wiping'), 2000),
      setTimeout(() => setPostAuthPhase('done'), 2300),
    ];
    return () => timers.forEach(clearTimeout);
  }, [user]);

  // Halo du trait doré après connexion (garde la valeur neutre)
  const [ripple] = React.useState({ x: 0, y: 0 });

  React.useEffect(() => {
    if (introPhase === 'intro') { try { sessionStorage.setItem(INTRO_KEY, '1'); } catch { /* navigation privée : l'intro rejouera */ } }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Unread alerts (System messages) states
  const [unreadAlerts, setUnreadAlerts] = React.useState<any[]>([]);
  const [activeAlert, setActiveAlert] = React.useState<any | null>(null);
  const [alertReply, setAlertReply] = React.useState('');
  const [submittingAlertReply, setSubmittingAlertReply] = React.useState(false);

  // Listen to unread critical or standard alerts in real-time
  React.useEffect(() => {
    if (!user || !profile) return;
    
    // Les 200 plus récentes suffisent pour les alertes non lues (évite de relire des années de directives à chaque connexion).
    const q = query(collection(db, 'system_messages'), orderBy('createdAt', 'desc'), limit(200));
    const unsub = onSnapshot(q, (snapshot) => {
      const unreadList: any[] = [];
      
      snapshot.forEach((doc) => {
        const msg = { id: doc.id, ...doc.data() } as any;
        
        // Même règle de ciblage que la page Messages (src/lib/messageTargeting.ts) : l'expéditeur n'est jamais destinataire.
        const isSenderById = !!(msg.senderId && user.uid && msg.senderId === user.uid);

        if (!isSenderById && isAddressee(msg, user.email, profile.role) && !hasRead(msg, user.email)) {
          unreadList.push(msg);
        }
      });
      
      setUnreadAlerts(unreadList);
      
      // La directive affichée RESTE affichée tant qu'elle n'est pas lue (sinon une réponse en cours de saisie
      // pourrait partir sur une autre directive) ; sinon : d'abord les critiques.
      setActiveAlert((prev: any) => {
        if (prev) {
          const fresh = unreadList.find(m => m.id === prev.id);
          if (fresh) return fresh;
        }
        return unreadList.find(m => m.urgency === 'critical') || unreadList[0] || null;
      });
    }, (err) => {
      console.warn("Unread system messages listener warning:", err);
    });
    
    return () => unsub();
  }, [user, profile]);

  // La réponse saisie appartient à UNE directive : elle est vidée quand la directive affichée change.
  const [alertAct, setAlertAct] = React.useState<ReplyAct | ''>('');
  const [alertError, setAlertError] = React.useState('');
  const activeAlertId = activeAlert?.id || '';
  React.useEffect(() => { setAlertReply(''); setAlertAct(''); setAlertError(''); }, [activeAlertId]);

  // Accusé de lecture depuis la fenêtre d'alerte (même écriture que la page Messages)
  const handleAcknowledgeAlert = async () => {
    if (!activeAlert || !user?.email) return;
    setSubmittingAlertReply(true);
    setAlertError('');
    const text = (alertReply.trim() || (alertAct ? replyActOf(alertAct)!.text : '')).trim();
    try {
      if (text) {
        await postThreadReply({
          message: activeAlert,
          withEmail: user.email,
          author: { email: user.email, name: profile?.name || user?.displayName || 'Utilisateur', role: profile?.role || 'operator' },
          text,
          act: alertAct || undefined,
          isRecipient: true,
        });
        // Une réponse du destinataire fait passer la directive « en cours » (même règle que la page Messages)
        if ((activeAlert.status || 'active') === 'active') {
          await updateDoc(doc(db, 'system_messages', activeAlert.id), { status: 'in_progress' }).catch(() => undefined);
        }
      } else {
        const emailKey = emailKeyOf(user.email);
        const created = activeAlert.createdAt?.seconds ? activeAlert.createdAt.seconds * 1000 : new Date(activeAlert.createdAt || 0).getTime();
        await updateDoc(doc(db, 'system_messages', activeAlert.id), {
          [`reads.${emailKey}.userEmail`]: user.email,
          [`reads.${emailKey}.userName`]: profile?.name || user?.displayName || 'Utilisateur',
          [`reads.${emailKey}.userRole`]: profile?.role || 'operator',
          [`reads.${emailKey}.readAt`]: serverIso(),
          [`reads.${emailKey}.delaySeconds`]: created ? Math.max(0, Math.floor((serverNow() - created) / 1000)) : 0,
        });
      }
      setActiveAlert(null);
    } catch (err) {
      console.error('Accusé de lecture impossible :', err);
      setAlertError("L'accusé n'a pas pu être enregistré. Vérifiez la connexion puis réessayez.");
    } finally {
      setSubmittingAlertReply(false);
    }
  };

  // Dates de clôture (Règle B) : le badge « Explications » compte sur la même période que la page.
  const [closuresForBadge, setClosuresForBadge] = React.useState<ClosuresMap | null>(null);
  // Types de travaux annexes (Administration) : mêmes identifiants d'écarts que la page Explications
  const { settings: platformForBadge } = usePlatformSettings();
  const annexTypesKey = JSON.stringify(annexTypesOf(platformForBadge));
  // Arriéré : écarts encore à justifier des mois plus anciens (settings/explanation_backlog, par mois calendaire)
  const [backlogForBadge, setBacklogForBadge] = React.useState<Record<string, number>>({});
  React.useEffect(() => {
    if (!user) { setBacklogForBadge({}); return; }
    const unsub = onSnapshot(doc(db, 'settings', 'explanation_backlog'), (snap) => {
      const d = snap.exists() ? snap.data() : {};
      setBacklogForBadge(Object.fromEntries(Object.entries(d).filter(([k, v]) => /^\d{4}-\d{2}$/.test(k) && Number(v) > 0).map(([k, v]) => [k, Number(v)])));
    }, () => setBacklogForBadge({}));
    return () => unsub();
  }, [user]);
  React.useEffect(() => {
    if (!user) {
      setClosuresForBadge(null);
      return;
    }
    const unsub = onSnapshot(doc(db, 'settings', 'closures'), (snap) => {
      setClosuresForBadge(snap.exists() ? (snap.data() as ClosuresMap) : {});
    }, () => setClosuresForBadge({}));
    return () => unsub();
  }, [user]);

  React.useEffect(() => {
    if (!user) {
      setUnexplainedCount(0);
      return;
    }
    if (!closuresForBadge) return; // clôtures pas encore lues

    // Mois en cours ET mois précédent selon la période de CLÔTURE (ex. clôture de septembre = 26/09 → le 28/09 est
    // dans octobre) ; les mois plus anciens comptent par l'arriéré (settings/explanation_backlog).
    const todayStr = format(new Date(serverNow()), 'yyyy-MM-dd');
    const curKey = monthKeyForDate(todayStr, closuresForBadge);
    const [cy, cm] = curKey.split('-').map(Number);
    const prevKey = `${cm === 1 ? cy - 1 : cy}-${String(cm === 1 ? 12 : cm - 1).padStart(2, '0')}`;
    const startStr = getMonthPeriod(prevKey, closuresForBadge).start;
    const endStr = getMonthPeriod(curKey, closuresForBadge).end;
    const annexTypes: string[] = JSON.parse(annexTypesKey);
    // Arriéré des mois calendaires entièrement AVANT la fenêtre lue (jamais compté deux fois)
    const backlogOlder = Object.entries(backlogForBadge).filter(([m]) => `${m}-31` < startStr).reduce((t, [, n]) => t + Number(n), 0);
    
    // Écarts à justifier de la période = volées ratées (V.R) ou à rendement faible des registres scellés,
    // dont l'explication n'est pas encore enregistrée (règle : lib/nonRealisation.ts).
    let monthProductionDocs: any[] = [];
    let resolvedIds: ReadonlySet<string> = new Set<string>();
    // + personnel planifié absent du réalisé sans cause (lib/planPresence.ts)
    let prodLoaded = false, explLoaded = false;
    const recompute = () => {
      setUnexplainedCount(
        countPendingMinageGaps(monthProductionDocs, resolvedIds)
        + countPendingAnnexGaps(monthProductionDocs, resolvedIds, annexTypes)
        + countPendingPresenceGaps(monthProductionDocs, resolvedIds)
        + backlogOlder
      );
      remindOverdue();
    };
    // Décision de Yahya : passé le délai libre (48 h), le secrétaire et le responsable de chantier reçoivent une
    // notification pour justifier les non-réalisations (on peut toujours expliquer après 48 h). Une fois par jour et par
    // session, seulement quand registres ET explications sont lus (sinon tout paraîtrait non justifié).
    const remindOverdue = () => {
      if (!prodLoaded || !explLoaded) return;
      if (profile?.role !== 'secretary' && profile?.role !== 'responsible') return;
      const key = `relance_explications_${todayStr}`;
      try { if (sessionStorage.getItem(key) === '1') return; } catch { /* stockage indisponible : relance quand même */ }
      const late = overdueGapsSummary(monthProductionDocs, resolvedIds, serverNow(), getFreeWindowMs(), annexTypes);
      if (late.total <= 0) return;
      try { sessionStorage.setItem(key, '1'); } catch { /* rien */ }
      const detail = (Object.entries(late.byKind) as [GapKind, number][])
        .sort((a, b) => b[1] - a[1])
        .map(([k, n]) => `${n} ${n > 1 ? GAP_KIND_PLURAL[k] : GAP_KIND_LABELS[k].toLowerCase()}`)
        .join(', ');
      notify({
        type: 'info', title: 'Justifications en attente', duration: 0,
        message: `${late.total} non-réalisation${late.total > 1 ? 's' : ''} scellée${late.total > 1 ? 's' : ''} depuis plus de ${getFreeWindowHours()} h ${late.total > 1 ? 'attendent' : 'attend'} encore une justification (${detail}). Merci de les justifier dans « Explications » avant la clôture du mois.`,
      });
    };

    const unsubProduction = onSnapshot(
      query(
        collection(db, 'production'),
        where('date', '>=', startStr),
        where('date', '<=', endStr)
      ),
      (snap) => {
        monthProductionDocs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        prodLoaded = true;
        recompute();
      },
      (err) => {
        console.warn('Compteur Explications : lecture des registres impossible', err.message);
      }
    );

    const unsubExplanations = onSnapshot(
      query(
        collection(db, 'non_realisation_explanations'),
        where('date', '>=', startStr),
        where('date', '<=', endStr)
      ),
      (snap) => {
        const ids = new Set<string>();
        snap.docs.forEach(d => {
          if (isResolvedStatus(d.data().status)) ids.add(d.id);
        });
        resolvedIds = ids;
        explLoaded = true;
        recompute();
      },
      (err) => {
        console.warn('Compteur Explications : lecture des explications impossible', err.message);
      }
    );

    return () => {
      unsubProduction();
      unsubExplanations();
    };
  }, [user, profile?.role, closuresForBadge, annexTypesKey, backlogForBadge]);

  React.useEffect(() => {
    if (!user || !profile || (profile.role !== 'admin' && profile.role !== 'direction')) {
      setHasPendingRequests(false);
      return;
    }
    // Point rouge du menu Administration : demandes du Planning + autres demandes à décider (approval_requests).
    let planningPending = false;
    let approvalPending = false;
    const refresh = () => setHasPendingRequests(planningPending || approvalPending);
    const qReqs = query(collectionGroup(db, 'modification_requests'), where('status', '==', 'pending'));
    const unsub = onSnapshot(qReqs, (snap) => {
      planningPending = !snap.empty;
      refresh();
    }, (err) => {
      console.warn("Permission logs on collectionGroup modification_requests:", err);
    });
    const qApprovals = query(collection(db, 'approval_requests'), where('status', '==', 'pending'));
    const unsubApprovals = onSnapshot(qApprovals, (snap) => {
      approvalPending = !snap.empty;
      refresh();
    }, (err) => {
      console.warn('Permission logs on approval_requests:', err);
    });
    return () => { unsub(); unsubApprovals(); };
  }, [user, profile]);
  React.useEffect(() => {
    if (!user || !profile || (profile.role !== 'admin' && profile.role !== 'direction')) {
      setPendingAccountsCount(0);
      return;
    }
    const qPending = query(collection(db, 'users'), where('role', '==', 'pending'));
    const unsub = onSnapshot(qPending, (snap) => {
      setPendingAccountsCount(snap.size);
    }, (err) => {
      console.warn("Permission logs on users pending:", err);
    });
    return () => unsub();
  }, [user, profile]);

  // Pastille rouge « Rotation des Postes » : samedi et dimanche (et lundi si la rotation n'a pas été faite),
  // tant que la rotation du lundi concerné n'est pas validée. Elle s'éteint toute seule dès la validation.
  const [rotationDue, setRotationDue] = React.useState<string | null>(() => rotationDueMonday(serverNow()));
  React.useEffect(() => {
    if (!user) return;
    const refresh = () => setRotationDue(rotationDueMonday(serverNow()));
    refresh();
    const timer = setInterval(refresh, 60 * 1000);
    return () => clearInterval(timer);
  }, [user]);

  React.useEffect(() => {
    if (!user || !rotationDue) {
      setRotationPending(false);
      return;
    }
    const unsub = onSnapshot(doc(db, 'rotations_history', rotationDue), (snap) => {
      setRotationPending(!snap.exists());
    }, (err) => {
      console.warn('Lecture de la rotation impossible (pastille) :', err);
    });
    return () => unsub();
  }, [user, rotationDue]);

  // La rotation COMMENCE LE LUNDI : à l'ouverture de l'application (puis toutes les 30 min), un compte autorisé
  // applique aux fiches du personnel toute rotation validée dont le lundi est arrivé (heure serveur).
  React.useEffect(() => {
    if (!user?.uid || !profile || profile.role === 'pending') return;
    let cancelled = false;
    const run = () => {
      applyDueRotation(user.uid, user.email || 'Application automatique')
        .then(n => { if (n > 0 && !cancelled) console.info(`Rotation appliquée aux fiches du personnel (${n} semaine(s)).`); })
        .catch(err => console.warn("Application automatique de la rotation impossible :", err));
    };
    run();
    const timer = setInterval(run, 30 * 60 * 1000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [user?.uid, profile?.role]);

  // Report automatique, UNE seule fois, des anciens mètres des creusements divers (décision de Yahya : sans outil ni
  // sauvegarde). Lancé seulement par le Superadmin ; un repère dans `settings/migrations` empêche toute répétition.
  React.useEffect(() => {
    if (!user?.uid || !profile || user.email?.toLowerCase() !== 'youzrirou@gmail.com') return;
    let cancelled = false;
    runDfMeterMigrationOnce(actorFromAuth(user, profile))
      .then(res => {
        if (cancelled) return;
        if (res.status === 'done') notify({ type: 'success', title: 'Creusements divers', duration: 0,
          message: `Les ${res.meters.toLocaleString('fr-FR')} m saisis autrefois sur des creusements divers sont reportés sur l'avancement (${res.registres} registres). Les totaux par mois et par secteur n'ont pas changé.` });
        if (res.status === 'refused') notify({ type: 'error', title: 'Creusements divers', duration: 0,
          message: `Report des anciens mètres non fait : ${res.reason}. Rien n'a été modifié.` });
        if (res.status === 'refused') return;
        // Ensuite (une seule fois) : types mal saisis dans le suivi Excel SMI (1143 Recoupe Niche 1 et 2, Niche 570)
        return runTypeCorrectionOnce(actorFromAuth(user, profile)).then(fix => {
          if (cancelled) return;
          if (fix.status === 'done') notify({ type: 'success', title: 'Types corrigés', duration: 0,
            message: `${fix.lines} ligne(s) corrigée(s) : 1143 Recoupe Niche 1 et 2 en Avancement, Niche 570 en Creusement divers${fix.meters > 0 ? ` (${fix.meters.toLocaleString('fr-FR')} m reportés sur l'avancement)` : ''}. Les totaux par mois et par secteur n'ont pas changé.` });
          if (fix.status === 'refused') notify({ type: 'error', title: 'Types non corrigés', duration: 0,
            message: `Correction des types non faite : ${fix.reason}. Rien n'a été modifié.` });
        });
      })
      .catch(err => console.warn('Corrections automatiques (creusements divers) : nouvel essai à la prochaine ouverture.', err));
    return () => { cancelled = true; };
  }, [user?.uid, profile?.role]);

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center gap-4">
        <div className="animate-spin w-10 h-10 border-4 border-[#1a5276] border-t-[#ffd700] rounded-full" />
        <span className="text-[11px] font-black uppercase tracking-widest text-slate-400">
          Chargement de l'application...
        </span>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen w-full relative overflow-hidden">
        <LoginScreen onSignIn={signIn} ready={introPhase !== 'intro'} holdLogo={introPhase === 'reveal'} />
        {introPhase !== 'done' && !user && (
          <IntroGoutte onReveal={() => setIntroPhase('reveal')} onDone={() => setIntroPhase('done')} />
        )}
      </div>
    );
  }

  // Intercept banned/suspended users
  const isBanned = profile && (
    (profile as any).bannedPermanently || 
    ((profile as any).bannedUntil && new Date((profile as any).bannedUntil).getTime() > serverNow())
  );

  if (isBanned) {
    const isPermanent = (profile as any).bannedPermanently;
    const banUntilDate = (profile as any).bannedUntil ? new Date((profile as any).bannedUntil) : null;
    const banReason = (profile as any).banReason || 'Infraction aux consignes de sécurité SMI ou suspension par la direction';

    return (
      <div className="min-h-screen bg-[#0d0707] flex items-center justify-center p-4 selection:bg-red-900/40">
        <div className="w-full max-w-md bg-zinc-950 border border-red-950 rounded-3xl p-8 shadow-[0_0_50px_rgba(239,68,68,0.15)] text-center relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-1.5 bg-gradient-to-r from-red-600 via-rose-500 to-red-600 animate-pulse" />
          
          <div className="flex justify-center mb-6">
            <div className="p-4 bg-red-950/20 border border-red-500/30 rounded-full">
              <AlertTriangle className="w-12 h-12 text-red-500" />
            </div>
          </div>
          
          <h2 className="text-xl font-black text-red-400 uppercase tracking-tight mb-1">
            Accès Suspendu
          </h2>
          <p className="text-[10px] font-black text-red-500/70 uppercase tracking-widest mb-6">
            Sécurité & Administration SMI HYDROMINES
          </p>

          <div className="bg-red-950/10 border border-red-500/20 rounded-2xl p-5 mb-8 text-left space-y-4">
            <div className="space-y-1">
              <span className="text-[9px] font-black uppercase text-red-400 tracking-wider">Statut de votre compte</span>
              <p className="text-xs font-bold text-zinc-300 uppercase">
                {isPermanent ? "Désactivation définitive" : "Suspension temporaire d'accès"}
              </p>
            </div>

            {!isPermanent && banUntilDate && (
              <div className="space-y-1">
                <span className="text-[9px] font-black uppercase text-red-400 tracking-wider">Fin de la suspension</span>
                <p className="text-xs font-black text-zinc-100">
                  {banUntilDate.toLocaleString('fr-FR', { 
                    day: 'numeric', 
                    month: 'long', 
                    year: 'numeric', 
                    hour: '2-digit', 
                    minute: '2-digit' 
                  })}
                </p>
              </div>
            )}

            <div className="space-y-1">
              <span className="text-[9px] font-black uppercase text-red-400 tracking-wider">Motif de la décision</span>
              <p className="text-xs font-semibold text-zinc-400 italic">
                "{banReason}"
              </p>
            </div>
          </div>

          <button
            onClick={handleInitiateLogout}
            className="w-full flex items-center justify-center gap-2 bg-red-950/40 hover:bg-red-900/30 border border-red-500/30 text-red-200 font-black uppercase text-xs tracking-wider py-3.5 px-6 rounded-2xl transition-all duration-300 shadow-lg cursor-pointer"
          >
            Se déconnecter
          </button>
        </div>
      </div>
    );
  }

  const filteredNav = NAV_ITEMS.filter(item => 
    !item.roles || (profile && item.roles.includes(profile.role))
  );

  const getGreeting = () => {
    const hour = new Date().getHours();
    const firstName = user?.displayName?.split(' ')[0] || '';
    const greeting = hour < 12 ? 'Bonjour' : hour < 18 ? 'Bon après-midi' : 'Bonsoir';
    return firstName ? `${greeting}, ${firstName}` : `${greeting}`;
  };

  const categories = [
    { id: 'direction', num: 'I', label: 'Direction' },
    { id: 'production', num: 'II', label: 'Opérations' },
    { id: 'ingenierie', num: 'III', label: 'Technique & Formation' },
    { id: 'analyse', num: 'IV', label: 'Analyses' },
    { id: 'admin', num: 'V', label: 'Administration' },
  ];

  return (
    <div className="flex h-screen bg-[#FAFAF9] font-sans selection:bg-[#b8860b]/20 overflow-hidden">
      <AnimatePresence>
        {isLoggingOut && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="fixed inset-0 z-[300] flex flex-col items-center justify-center bg-white text-slate-950 overflow-hidden"
          >
            {/* Ambient water vapor / bubbles drifting upwards with soft light colors */}
            <div className="absolute inset-0 pointer-events-none opacity-40">
              <div className="absolute bottom-0 left-1/4 w-1.5 h-1.5 bg-cyan-100 border border-cyan-200/50 rounded-full animate-bubble" style={{ animationDelay: '0.1s', animationDuration: '2.5s' }} />
              <div className="absolute bottom-0 left-2/4 w-2 h-2 bg-sky-100 border border-sky-200/50 rounded-full animate-bubble" style={{ animationDelay: '0.5s', animationDuration: '1.8s' }} />
              <div className="absolute bottom-0 left-3/4 w-1.5 h-1.5 bg-cyan-50 border border-cyan-100/50 rounded-full animate-bubble" style={{ animationDelay: '1.2s', animationDuration: '2.2s' }} />
              <div className="absolute bottom-0 left-1/3 w-2.5 h-2.5 bg-sky-50 border border-sky-100/50 rounded-full animate-bubble" style={{ animationDelay: '0.8s', animationDuration: '3s' }} />
              <div className="absolute bottom-0 left-2/3 w-1.5 h-1.5 bg-teal-50 border border-teal-100/50 rounded-full animate-bubble" style={{ animationDelay: '1.5s', animationDuration: '2s' }} />
            </div>

            {/* Soft glowing ring/pulse in the center */}
            <div className="relative mb-6">
              <motion.img
                src={logoImg}
                alt="Excellence Logo"
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.5, ease: 'easeOut' }}
                className="w-36 h-auto object-contain rounded-2xl shadow-[0_12px_32px_rgba(0,160,227,0.12)] border border-slate-100"
              />
              <div className="absolute -inset-4 bg-sky-500/5 rounded-full blur-xl animate-pulse pointer-events-none" />
            </div>

            {/* Title / Brand */}
            <motion.h1
              initial={{ y: 10, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.2, duration: 0.4 }}
              className="text-2xl font-black tracking-widest text-center uppercase"
            >
              <span className="text-[#00A0E3] drop-shadow-[0_1px_2px_rgba(0,160,227,0.15)]">HYDROMINES</span>
            </motion.h1>

            {/* Status texts */}
            <motion.p
              initial={{ y: 10, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.4, duration: 0.4 }}
              className="text-[10px] font-black tracking-[0.25em] text-slate-500 uppercase mt-4 text-center"
            >
              Sécurisation du Système de Pilotage...
            </motion.p>

            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.5 }}
              transition={{ delay: 0.7, duration: 0.4 }}
              className="text-[8px] font-bold tracking-widest text-slate-400 uppercase mt-2 max-w-xs text-center leading-relaxed"
            >
              Fermeture sécurisée des protocoles de communication avec HYDROMINES - SMI. Sauvegarde de la session de production.
            </motion.p>

            {/* Count-down Progress Bar (2 seconds) */}
            <div className="w-48 h-[2px] bg-slate-100 rounded-full mt-8 overflow-hidden relative">
              <motion.div
                initial={{ width: '0%' }}
                animate={{ width: '100%' }}
                transition={{ duration: 1.8, ease: 'linear' }}
                className="h-full bg-gradient-to-r from-[#00A0E3] to-[#0B6F9E]"
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {(postAuthPhase === 'showing' || postAuthPhase === 'wiping') && (
        <motion.div
          className="fixed inset-0 z-[200] flex flex-col items-center justify-center bg-white"
          animate={{ opacity: postAuthPhase === 'wiping' ? 0 : 1, y: postAuthPhase === 'wiping' ? -40 : 0 }}
          transition={{ duration: 0.3, ease: 'easeInOut' }}
        >
          {/* Halo d'eau discret, réutilisation atténuée */}
          <div
            className="fixed inset-0 pointer-events-none"
            style={{
              background: `radial-gradient(circle 180px at ${ripple.x}px ${ripple.y}px, rgba(0,160,227,0.03), transparent 70%)`,
            }}
          />

          <motion.img
            src={logoImg}
            alt="Excellence Logo"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, delay: 0.2 }}
            style={{ width: 180, height: 'auto' }}
          />

          <motion.p
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.6 }}
            className="text-xs md:text-sm font-extrabold text-slate-700 tracking-wider uppercase mt-4"
          >
            Système de Commandement de la Production
          </motion.p>

          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.4, delay: 0.9 }}
            className="text-[11px] text-slate-400 font-medium tracking-wide mt-2"
          >
            {getGreeting()}
          </motion.p>

          <div className="w-40 h-[3px] bg-slate-100 rounded-full mt-6 overflow-hidden">
            <motion.div
              className="h-full bg-gradient-to-r from-[#00A0E3] to-[#0B6F9E] rounded-full"
              initial={{ width: '0%' }}
              animate={{ width: '100%' }}
              transition={{ duration: 1.5, delay: 0.5, ease: 'linear' }}
            />
          </div>
        </motion.div>
      )}

      <motion.div
        initial={false}
        animate={{
          opacity: postAuthPhase === 'wiping' || postAuthPhase === 'done' ? 1 : 0,
          y: postAuthPhase === 'wiping' || postAuthPhase === 'done' ? 0 : 20,
        }}
        transition={{ duration: 0.4, ease: 'easeOut' }}
        className="flex-1 flex min-w-0 h-full w-full"
      >
        {/* Mobile Sidebar Overlay Backdrop */}
        <AnimatePresence>
          {isOpen && isMobile && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsOpen(false)}
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-40 lg:hidden cursor-pointer"
            />
          )}
        </AnimatePresence>

        {/* Sidebar */}
      <motion.aside 
        initial={false}
        animate={{ 
          width: isMobile ? (isOpen ? 260 : 0) : (isOpen ? 260 : 72),
          borderRightWidth: isMobile && !isOpen ? 0 : 1
        }}
        className={cn(
          "sidebar-photo bg-[#0b0a08] border-[#E2C675]/35 flex flex-col z-50 overflow-hidden relative shadow-[4px_0_22px_rgba(0,0,0,0.35)]",
          "fixed inset-y-0 left-0 lg:relative"
        )}
      >
        {/* Photo du Bure vu de l'intérieur (cadrage « vitrine » validé par Yaya : la cage sous le logo) + voile en pixels */}
        <img src={sidebarBure} alt="" aria-hidden="true" decoding="async"
          className="absolute left-1/2 -translate-x-1/2 max-w-none z-0 pointer-events-none select-none"
          style={{ width: 683, top: -69 }} />
        <div aria-hidden="true" className="absolute inset-0 z-0 pointer-events-none"
          style={{ background: isOpen
            ? 'radial-gradient(ellipse 160px 100px at 50% 74px, rgba(8,7,6,.55), rgba(8,7,6,0) 100%), linear-gradient(180deg, rgba(8,7,6,.15) 0px, rgba(8,7,6,.10) 90px, rgba(8,7,6,.18) 198px, rgba(8,7,6,.70) 270px, rgba(8,7,6,.86) 342px, rgba(8,7,6,.88) 675px, rgba(8,7,6,.70) 100%)'
            : 'linear-gradient(180deg, rgba(8,7,6,.30) 0px, rgba(8,7,6,.82) 70px, rgba(8,7,6,.88) 100%)' }} />

        <div className={cn(
          "relative z-10",
          isOpen ? "px-4 pt-4 pb-[149px]" : "p-3 flex justify-center border-b border-[#E2C675]/25"
        )}>
          {isOpen && (
            <button
              onClick={() => setIsOpen(false)}
              className="absolute top-2.5 right-2.5 p-1.5 text-white/75 hover:text-[#ffd700] hover:bg-white/10 rounded-lg transition-all duration-200 flex items-center justify-center"
              title="Réduire le menu"
            >
              <ChevronsLeft className="w-4.5 h-4.5 stroke-[2.5]" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsOpen(!isOpen)}
            className="mx-auto block rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E2C675]/60 cursor-pointer transition-transform duration-200 hover:scale-[1.04] active:scale-95"
            title={isOpen ? "Réduire le menu" : "Ouvrir le menu"}
            aria-label={isOpen ? "Réduire le menu" : "Ouvrir le menu"}
          >
            <img
              src={logoSombre}
              alt="HYDROMINES — Mines, Eau, Environnement"
              style={{ filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.85)) drop-shadow(0 0 18px rgba(0,0,0,0.65))' }}
              className={cn(
                "object-contain mx-auto transition-all duration-300",
                isOpen ? "w-[150px] h-auto animate-fade-in" : "w-12 h-12"
              )}
            />
          </button>
        </div>

        <nav className={cn(
          "relative z-10 flex-1 py-4 space-y-5 overflow-y-auto overflow-x-hidden custom-scrollbar",
          isOpen ? "px-3" : "px-2"
        )}>
          {categories.map(cat => {
            const items = filteredNav.filter(item => item.category === cat.id);
            if (items.length === 0) return null;
            return (
              <div key={cat.id} className="space-y-1">
                {isOpen && cat.label && (
                  <div className="flex items-center gap-2 px-2 mb-2.5">
                    <span className="flex-1 h-px bg-[#E2C675]/30" />
                    <span className="flex items-center justify-center w-[18px] h-[17px] rounded-[5px] text-[10px] font-bold text-[#F3D27A] bg-[#E2C675]/15 border border-[#E2C675]/55 shrink-0">{cat.num}</span>
                    <span className="text-[10.5px] font-extrabold uppercase tracking-[0.1em] text-[#E9C978] whitespace-nowrap">{cat.label}</span>
                    <span className="flex-1 h-px bg-[#E2C675]/30" />
                  </div>
                )}
                {items.map((item) => {
                  const isActive = activeTab === item.id || (item.id === 'admin' && activeTab === 'configuration');
                  const isEspaceDT = item.id === 'espace_dt';

                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setActiveTab(item.id);
                        if (isMobile) {
                          setIsOpen(false);
                        }
                      }}
                      onMouseEnter={(e) => {
                        prefetchPage(item.id);
                        if (!isOpen) {
                          const rect = e.currentTarget.getBoundingClientRect();
                          setHoveredItem({
                            label: item.label,
                            top: rect.top + (rect.height / 2) - 16
                          });
                        }
                      }}
                      onMouseLeave={() => setHoveredItem(null)}
                      className={cn(
                        "w-full flex items-center rounded-lg transition-all duration-200 group relative",
                        isOpen ? "overflow-hidden gap-3 px-3 py-2.5" : "justify-center p-3",
                        isActive
                          ? "bg-gradient-to-r from-[#E2C675]/25 to-[#E2C675]/[0.06] text-[#FFE7A3] font-bold"
                          : cn("text-white/90 hover:bg-white/[0.08] hover:text-white", isEspaceDT ? "font-semibold" : "font-medium"),
                        item.id === 'explications' && unexplainedCount > 0 && activeTab !== 'explications' && [
                          "border-l-2 border-red-500",
                          "bg-red-500/15"
                        ]
                      )}
                      title={undefined}
                    >
                      <div className={cn(
                        "flex-shrink-0 transition-transform duration-300 relative",
                        isActive && "scale-110",
                        isEspaceDT && !isActive && "text-[#F3D27A]",
                        item.id === 'explications' && unexplainedCount > 0 && activeTab !== 'explications' && "text-red-500 animate-bounce"
                      )}>
                        {isEspaceDT ? (
                          <Crown className="w-5 h-5 text-[#F3D27A]" />
                        ) : (
                          item.icon
                        )}
                      </div>
                      {isOpen && (
                        <span className={cn(
                          "text-[11px] uppercase tracking-wide flex-1 text-left",
                          isActive ? "font-bold" : "font-semibold",
                          isEspaceDT && !isActive && "text-white/90 group-hover:text-[#ffd700]"
                        )}>
                          {item.label}
                        </span>
                      )}
                      {isEspaceDT && isOpen && (
                        <div className="ml-auto flex items-center gap-1.5">
                          <span className="relative flex h-2 w-2">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 bg-[#E2C675]"></span>
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-[#E2C675]"></span>
                          </span>
                        </div>
                      )}
                      {item.id === 'explications' && (
                        unexplainedCount > 0 ? (
                          isOpen ? (
                            <span className="ml-auto bg-red-500 text-white text-[9px] font-extrabold rounded-full w-4 h-4 flex items-center justify-center animate-bounce">
                              {unexplainedCount}
                            </span>
                          ) : (
                            <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[8px] font-extrabold rounded-full w-4 h-4 flex items-center justify-center animate-bounce">
                              {unexplainedCount}
                            </span>
                          )
                        ) : (
                          isOpen && !isEspaceDT && (
                            <span className="ml-auto bg-emerald-700 text-white rounded-full w-4 h-4 flex items-center justify-center">
                              <Check className="w-2.5 h-2.5" strokeWidth={3} />
                            </span>
                          )
                        )
                      )}
                      {item.id === 'rotation' && rotationPending && (
                        isOpen ? (
                          <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-pulse absolute right-4 top-1/2 -translate-y-1/2" />
                        ) : (
                          <span className="w-2 h-2 rounded-full bg-red-600 animate-pulse absolute right-1.5 top-1.5" />
                        )
                      )}
                      {item.id === 'admin' && pendingAccountsCount > 0 && (
                        isOpen ? (
                          <span
                            className="ml-auto bg-red-500 text-white text-[9px] font-extrabold rounded-full min-w-[16px] h-4 px-1 flex items-center justify-center animate-pulse"
                            title={`${pendingAccountsCount} compte(s) en attente de validation`}
                          >
                            {pendingAccountsCount}
                          </span>
                        ) : (
                          <span
                            className="absolute -top-1 -right-1 bg-red-500 text-white text-[8px] font-extrabold rounded-full min-w-[16px] h-4 px-1 flex items-center justify-center animate-pulse"
                            title={`${pendingAccountsCount} compte(s) en attente de validation`}
                          >
                            {pendingAccountsCount}
                          </span>
                        )
                      )}
                      {item.id === 'admin' && hasPendingRequests && (
                        isOpen ? (
                          <span className="w-2.5 h-2.5 bg-red-600 border border-white rounded-full h-3 w-3 flex items-center justify-center text-[7px] text-white font-extrabold absolute right-4 top-1/2 -translate-y-1/2 animate-pulse" title="Demande en attente admin" />
                        ) : (
                          <span className="w-2 h-2 bg-red-600 border border-white rounded-full flex items-center justify-center absolute right-1.5 top-1.5 animate-pulse" title="Demande en attente admin" />
                        )
                      )}
                      {isActive && (
                        <motion.div 
                          layoutId="active-indicator"
                          className="absolute left-0 w-1 h-full bg-[#E2C675] rounded-r-full shadow-[0_0_8px_rgba(226,198,117,0.55)]"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div className={cn("relative z-10 p-4 border-t border-[#E2C675]/25 space-y-2", !isOpen && "px-2 text-center")}>
          {isMobile && isOpen && <ThemeToggle uid={user?.uid} variant="menu" />}
          <button 
            onClick={() => setIsOpen(!isOpen)}
            className={cn(
              "w-full flex items-center gap-3 px-3 py-2 text-white/75 hover:text-white hover:bg-white/10 rounded-lg transition-all",
              !isOpen && "justify-center"
            )}
            title={!isOpen ? "Agrandir" : "Réduire"}
          >
            {isOpen ? (
              <ChevronsLeft className="w-5 h-5 text-white/75 hover:text-[#ffd700] transition-colors" />
            ) : (
              <ChevronsRight className="w-5 h-5 text-[#F3D27A] hover:scale-110 transition-transform" />
            )}
            {isOpen && <span className="text-xs font-bold uppercase tracking-widest">Réduire</span>}
          </button>
        </div>
      </motion.aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 bg-white">
        <header className="photo-header h-16 border-b border-amber-500/30 bg-[#0b0a08] flex items-center justify-between px-3 sm:px-4 lg:px-8 sticky top-0 z-40 gap-2 relative">
          {/* Photo d'entête (mineurs Hydromines + ST7) : rognée seule, le bandeau ne coupe pas les listes déroulantes (cloche, messages) */}
          <div aria-hidden="true" className="absolute inset-0 z-0 pointer-events-none overflow-hidden">
            <picture>
              <source type="image/avif" srcSet={enteteSrc.avif} sizes="100vw" />
              <img src={enteteSrc.fallback} srcSet={enteteSrc.webp} sizes="100vw" alt="" decoding="async" fetchPriority="high" className="absolute inset-0 w-full h-full object-cover" style={{ objectPosition: '50% 50%' }} />
            </picture>
            <div className="absolute inset-0" style={{ background: 'linear-gradient(90deg, rgba(8,7,6,.82) 0%, rgba(8,7,6,.45) 22%, rgba(8,7,6,.10) 40%, rgba(8,7,6,.10) 60%, rgba(8,7,6,.50) 78%, rgba(8,7,6,.85) 100%)' }} />
          </div>
          <div className="relative z-10 flex items-center gap-2 sm:gap-4 min-w-0">
            <button
              onClick={() => setIsOpen(!isOpen)}
              className="p-2 bg-white/10 hover:bg-white/20 text-[#ffd700] transition-all duration-300 flex items-center justify-center rounded-lg border border-white/25 hover:border-[#ffd700]/50 backdrop-blur-sm shadow-sm active:scale-95 shrink-0"
              title="Menu principal"
              id="sidebar_toggle_button"
            >
              <Menu className="w-5 h-5 text-[#ffd700]" />
            </button>
            <h2 className="text-xs sm:text-sm font-bold uppercase tracking-[0.1em] sm:tracking-[0.2em] text-white/90 truncate max-w-[120px] sm:max-w-xs lg:max-w-none">
              {NAV_ITEMS.find(n => n.id === (activeTab === 'configuration' ? 'admin' : activeTab))?.label}
            </h2>
          </div>
          <div className="relative z-10 flex items-center gap-2 sm:gap-4 shrink-0">
            <div className="bg-black/35 border border-[#E2C675]/70 text-[#f3d27a] text-[9px] sm:text-[11px] font-black uppercase tracking-wider rounded-lg px-2 py-1 sm:px-3 sm:py-1.5 truncate max-w-[120px] sm:max-w-none backdrop-blur-sm">
              <Mountain className="w-3 h-3 inline-block align-[-2px] mr-1" />{siteConfig?.name || 'HYDROMINES - SMI'}
            </div>

            <div className="hidden sm:block h-6 w-px bg-white/25" />

            {/* Jour / Nuit (sur mobile : dans le menu latéral) */}
            <ThemeToggle uid={user?.uid} className="hidden sm:inline-flex" />

            <HeaderNotifications
              setActiveTab={setActiveTab}
              unreadMessages={unreadAlerts.length}
              pendingAccounts={pendingAccountsCount}
            />

            <div className="hidden sm:block h-6 w-px bg-white/25" />

            <div className="flex items-center gap-2 sm:gap-3">
              <div className="hidden md:flex flex-col text-right">
                <span className="text-xs font-black text-white uppercase tracking-tight leading-none">
                  {profile?.name || user?.displayName || 'Agent HYDROMINES'}
                </span>
                <span className="text-[9px] font-bold text-white/60 uppercase tracking-wider mt-0.5">
                  {profile?.role === 'admin' ? 'Superadministrateur' : profile?.role === 'direction' ? 'Direction Générale' : profile?.role === 'responsible' ? 'Responsable de chantier SMI' : profile?.role === 'secretary' ? 'Secrétaire SMI' : 'En attente de validation'}
                </span>
              </div>

              {user?.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Avatar'}
                  className="w-8 h-8 rounded-full border border-slate-200 object-cover shrink-0"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-white/15 border border-white/30 flex items-center justify-center text-xs font-black text-white uppercase shrink-0">
                  {(profile?.name || user?.email || 'H').substring(0, 2).toUpperCase()}
                </div>
              )}

              <button
                onClick={handleInitiateLogout}
                className="p-2 hover:bg-red-500/20 text-white/80 hover:text-red-300 rounded-lg transition-all border border-transparent hover:border-red-300/40 shadow-xs hover:scale-105 active:scale-95 flex items-center justify-center cursor-pointer"
                title="Se déconnecter"
              >
                <LogOut className="w-4.5 h-4.5" />
              </button>
            </div>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto overflow-x-hidden">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="p-2.5 sm:p-4 md:p-6 max-w-7xl mx-auto w-full"
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
      </motion.div>

      {/* Real-time In-App Notification Modal Overlay (God Level) */}
      <AnimatePresence>
        {activeAlert && (
          <div className="fixed inset-0 bg-white/70 backdrop-blur-md flex items-center justify-center z-[9999] p-6">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 16 }}
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="directive-alert-title"
              className={`bg-white max-w-xl w-full rounded-[28px] overflow-hidden border shadow-2xl flex flex-col relative ${activeAlert.urgency === 'critical' ? 'border-rose-300' : 'border-[#E2C675]'}`}
            >
              <div className={`px-6 py-5 flex items-center justify-between border-b ${activeAlert.urgency === 'critical' ? 'bg-rose-50 border-rose-200' : 'bg-gradient-to-r from-[#FFF8E1] to-[#FFFDF6] border-[#E2C675]'}`}>
                <div className="flex items-center gap-3">
                  <span className={`w-10 h-10 rounded-2xl flex items-center justify-center border ${activeAlert.urgency === 'critical' ? 'bg-white border-rose-200 text-rose-600' : 'bg-white border-[#E2C675] text-[#9C7A2B]'}`}><AlertCircle className="w-5 h-5" /></span>
                  <div>
                    <p className={`text-[10px] font-black uppercase tracking-widest ${activeAlert.urgency === 'critical' ? 'text-rose-700' : 'text-[#9C7A2B]'}`}>Directive à lire{activeAlert.ref ? ` · ${activeAlert.ref}` : ''}</p>
                    <p className="text-[11px] font-bold text-slate-600">De {activeAlert.senderName}</p>
                  </div>
                </div>
                <span className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full border ${activeAlert.urgency === 'critical' ? 'bg-rose-600 text-white border-rose-600' : activeAlert.urgency === 'medium' ? 'bg-amber-100 text-amber-800 border-amber-200' : 'bg-sky-100 text-sky-800 border-sky-200'}`}>
                  {activeAlert.urgency === 'critical' ? 'Critique' : activeAlert.urgency === 'medium' ? 'Importante' : activeAlert.urgency === 'low' ? 'Information' : 'Directive'}
                </span>
              </div>

              <div className="p-6 flex flex-col gap-4">
                <h3 id="directive-alert-title" className="text-lg font-black text-slate-900 leading-snug">{activeAlert.title}</h3>
                <div className="bg-[#FFFDF6] p-4 rounded-2xl border border-[#EBDDB2] text-sm text-slate-700 whitespace-pre-wrap leading-relaxed max-h-[200px] overflow-y-auto">
                  {activeAlert.body}
                </div>
                <div className="flex flex-wrap gap-2">
                  {REPLY_ACTS.map(a => (
                    <button key={a.key} type="button" onClick={() => setAlertAct(alertAct === a.key ? '' : a.key)} aria-pressed={alertAct === a.key}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-[11px] font-bold cursor-pointer ${alertAct === a.key ? a.cls + ' ring-2 ring-offset-1 ring-[#E2C675]' : 'bg-white border-[#E8DDBE] text-slate-700 hover:bg-[#FFF8E1]'}`}>
                      <span className={`w-2 h-2 rounded-full ${a.dot}`} /> {a.label}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={alertReply}
                  onChange={(e) => setAlertReply(e.target.value)}
                  placeholder="Votre réponse (facultative)…"
                  className="w-full px-4 py-3 bg-white border border-[#E8DDBE] rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#b8860b]/30 focus:border-[#b8860b]"
                />
                {alertError && <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{alertError}</p>}
              </div>

              <div className="px-6 py-4 bg-[#FFFDF6] border-t border-[#F1E6C6] flex items-center justify-between gap-3">
                <span className="text-[11px] font-semibold text-slate-500">{unreadAlerts.length > 1 ? `${unreadAlerts.length - 1} autre${unreadAlerts.length > 2 ? 's' : ''} directive${unreadAlerts.length > 2 ? 's' : ''} ensuite` : ''}</span>
                <button
                  onClick={handleAcknowledgeAlert}
                  disabled={submittingAlertReply}
                  className="px-6 py-3 bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-sm disabled:opacity-50 cursor-pointer"
                >
                  {submittingAlertReply ? <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  {alertReply.trim() || alertAct ? 'Envoyer et confirmer la lecture' : 'Confirmer la lecture'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Floating high-contrast tooltip for collapsed sidebar */}
      <AnimatePresence>
        {hoveredItem && !isOpen && (
          <motion.div
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -10 }}
            transition={{ duration: 0.15 }}
            style={{ top: hoveredItem.top }}
            className="fixed left-20 z-[99999] bg-[#0E2A38] text-white border border-[#E2C675]/50 text-[10px] font-black uppercase tracking-wider px-3.5 py-2 rounded-xl shadow-[0_10px_30px_rgba(0,0,0,0.5)] pointer-events-none whitespace-nowrap flex items-center gap-2"
          >
            <div className="w-1.5 h-1.5 rounded-full bg-[#E2C675] animate-pulse" />
            {hoveredItem.label}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
