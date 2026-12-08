import React from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { Check, BarChart3, Users, HardHat, AlertTriangle, LogOut, Menu, ChevronsLeft, ChevronsRight, Database, Plus, MapPin, Calendar, RefreshCw, Activity, Wrench, Mail, AlertCircle, CheckCircle2, Crown, Hammer, GraduationCap, FileText, TrendingUp, Mountain } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useSite } from '../contexts/SiteContext';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { db } from '../lib/firebase';
import { doc, collection, collectionGroup, query, where, onSnapshot, updateDoc, orderBy, limit } from 'firebase/firestore';
import { format } from 'date-fns';
import { rotationDueMonday } from '../lib/rotation';
import { applyDueRotation } from '../lib/applyDueRotation';
import { isAddressee, hasRead, emailKeyOf } from '../lib/messageTargeting';
import { postThreadReply, REPLY_ACTS, replyActOf, type ReplyAct } from '../lib/directives';
import { startServerClockSync, serverNow, serverIso } from '../lib/serverClock';
import { getMonthPeriod, monthKeyForDate, type ClosuresMap } from '../lib/closurePeriods';
import { countPendingAnnexGaps, countPendingMinageGaps, isResolvedStatus } from '../lib/nonRealisation';
import { annexTypesOf } from '../lib/operationTypes';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { countPendingPresenceGaps } from '../lib/planPresence';
import { HeaderNotifications } from './HeaderNotifications';
import logoImg from '../assets/images/excellence_logo.png';
import logoTransparent from '../assets/images/hydromines-logo-transparent.webp';
import sidebarGoldVeil from '../assets/images/sidebar-gold-soft.webp';
import headerGoldVeil from '../assets/images/header-gold.webp';
import loginBgImg from '../assets/images/login_background_smi.jpg';
import loginBgImg2 from '../assets/images/login-background-2.jpg';
import loginBgImg3 from '../assets/images/login-background-3.jpg';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const starPositions = [
  { x: 50, y: 8, size: 20, delay: 0 },
  { x: 18, y: 30, size: 16, delay: 130 },
  { x: 82, y: 30, size: 16, delay: 260 },
  { x: 30, y: 0, size: 14, delay: 390 },
  { x: 70, y: 0, size: 14, delay: 520 },
];

const hydrominesChars = "HYDROMINES".split("");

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

  const [introPhase, setIntroPhase] = React.useState<
    'drop' | 'splash' | 'reveal' | 'brand-hydro' | 'brand-mines' | 'tagline' | 'mission' | 'stars' | 'done'
  >('drop');
  const prefersReducedMotion = useReducedMotion();
  const [showLoginText, setShowLoginText] = React.useState(false);
  const [showLoginForm, setShowLoginForm] = React.useState(false);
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

  const [bgLoaded, setBgLoaded] = React.useState(false);
  const loginBgImages = [loginBgImg, loginBgImg2, loginBgImg3];
  const [bgIndex, setBgIndex] = React.useState(0);

  React.useEffect(() => {
    const interval = setInterval(() => {
      setBgIndex(prev => (prev + 1) % loginBgImages.length);
    }, 6000);
    return () => clearInterval(interval);
  }, []);

  const [mousePos, setMousePos] = React.useState({ x: 0, y: 0 });
  const [ripple, setRipple] = React.useState({ x: 0, y: 0 });
  const lastRippleTime = React.useRef(0);

  const handleMouseMove = (e: React.MouseEvent) => {
    const { clientWidth, clientHeight } = e.currentTarget;
    const x = (e.clientX - clientWidth / 2) / (clientWidth / 2);
    const y = (e.clientY - clientHeight / 2) / (clientHeight / 2);
    setMousePos({ x, y });

    const now = Date.now();
    if (now - lastRippleTime.current > 60) {
      setRipple({ x: e.clientX, y: e.clientY });
      lastRippleTime.current = now;
    }
  };

  const handleMouseLeave = () => {
    setMousePos({ x: 0, y: 0 });
  };

  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      let loadedCount = 0;
      const onOneLoaded = () => {
        loadedCount++;
        if (loadedCount >= loginBgImages.length) setBgLoaded(true);
      };
      loginBgImages.forEach(src => {
        const img = new Image();
        img.onload = onOneLoaded;
        img.onerror = onOneLoaded;
        img.src = src;
      });

      // Preload HydroMines Logo image
      const logo = new Image();
      logo.src = logoImg;
    }
  }, []);

  React.useEffect(() => {
    if (user || prefersReducedMotion) {
      setIntroPhase('done');
      return;
    }
    const sequence: { phase: typeof introPhase; delay: number }[] = [
      { phase: 'reveal', delay: 1100 },       // le logo naît de l'impact de la goutte
      { phase: 'brand-hydro', delay: 2100 },  // HYDROMINES — lettre par lettre
      { phase: 'brand-mines', delay: 2750 },  // PRODUCTION · SMI — wipe par masque
      { phase: 'tagline', delay: 3250 },      // trait doré se dessine
      { phase: 'mission', delay: 3650 },      // ligne de mission
      { phase: 'stars', delay: 4300 },        // final — étoiles HydroMines
      { phase: 'done', delay: 6000 },         // tenue ~1,7s puis dissolution
    ];
    const timers = sequence.map(s =>
      setTimeout(() => setIntroPhase(s.phase), s.delay)
    );
    return () => timers.forEach(clearTimeout);
  }, [user, prefersReducedMotion]);

  React.useEffect(() => {
    if (user) {
      setShowLoginText(true);
      setShowLoginForm(true);
      return;
    }
    if (introPhase === 'done') {
      const t1 = setTimeout(() => setShowLoginText(true), 700);
      const t2 = setTimeout(() => setShowLoginForm(true), 1300);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    } else {
      setShowLoginText(false);
      setShowLoginForm(false);
    }
  }, [introPhase, user]);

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
    const recompute = () => setUnexplainedCount(
      countPendingMinageGaps(monthProductionDocs, resolvedIds)
      + countPendingAnnexGaps(monthProductionDocs, resolvedIds, annexTypes)
      + countPendingPresenceGaps(monthProductionDocs, resolvedIds)
      + backlogOlder
    );

    const unsubProduction = onSnapshot(
      query(
        collection(db, 'production'),
        where('date', '>=', startStr),
        where('date', '<=', endStr)
      ),
      (snap) => {
        monthProductionDocs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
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
  }, [user, closuresForBadge, annexTypesKey, backlogForBadge]);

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

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F5F5F0] flex flex-col items-center justify-center gap-4">
        <div className="animate-spin w-10 h-10 border-4 border-[#1a5276] border-t-[#ffd700] rounded-full" />
        <span className="text-[11px] font-black uppercase tracking-widest text-slate-400">
          Chargement de l'application...
        </span>
      </div>
    );
  }

  if (!user) {
    const isMobile = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

    return (
      <div 
        className="min-h-screen w-full relative overflow-hidden flex items-center justify-center animate-fade-in"
        style={{ background: 'radial-gradient(circle at center, #1b354a 0%, #0c1822 100%)' }}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
      >
        {/* Full-screen Background with Golden Hour Atmosphere & Dust Particles */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ 
            opacity: (bgLoaded && (introPhase === 'reveal' || introPhase === 'text' || introPhase === 'done')) ? 1 : 0,
            x: mousePos.x * -15,
            y: mousePos.y * -15,
          }}
          transition={{ duration: 1.4, ease: 'easeOut' }}
          className="fixed inset-0 w-full h-full z-0 overflow-hidden"
        >
          {/* Pile des 3 photos — fondu croisé discret entre elles, une seule visible à la fois */}
          {loginBgImages.map((src, i) => (
            <motion.div
              key={src}
              className="absolute inset-0 bg-cover bg-center"
              style={{ backgroundImage: `url(${src})` }}
              initial={false}
              animate={{
                opacity: i === bgIndex ? 1 : 0,
                scale: i === bgIndex ? 1.02 : 1,
              }}
              transition={{ opacity: { duration: 0.5, ease: 'easeInOut' }, scale: { duration: 6, ease: 'easeOut' } }}
            />
          ))}

          {/* Balayage lumineux au moment de la transition — rejoue à chaque changement de bgIndex */}
          <motion.div
            key={`sweep-${bgIndex}`}
            className="absolute inset-0 pointer-events-none"
            style={{
              background: 'linear-gradient(115deg, transparent 40%, rgba(255,235,180,0.35) 50%, transparent 60%)',
            }}
            initial={{ x: '-120%', opacity: 0 }}
            animate={{ x: '120%', opacity: [0, 1, 1, 0] }}
            transition={{ duration: 0.9, ease: 'easeInOut', times: [0, 0.15, 0.7, 1] }}
          />

          {/* Assombrissement furtif au moment de la transition */}
          <motion.div
            key={`dim-${bgIndex}`}
            className="absolute inset-0 pointer-events-none bg-black"
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 0.18, 0] }}
            transition={{ duration: 0.5, ease: 'easeInOut' }}
          />

          {/* Professional Camera High-Definition Adjustment & Sun-drenched Luminous Tint */}
          <div className="absolute inset-0 bg-gradient-to-tr from-amber-500/5 via-transparent to-white/10 backdrop-brightness-[1.28] backdrop-contrast-[1.12] backdrop-saturate-[1.3]" />
          
          {/* Subtle warm ambient dust/particle layer */}
          <div className="absolute inset-0 pointer-events-none overflow-hidden opacity-30">
            <div className="absolute top-[-50%] left-[-50%] right-[-50%] bottom-[-50%] bg-[radial-gradient(circle_at_center,_rgba(255,215,0,0.18)_1.5px,_transparent_1.5px)] bg-[length:24px_24px] animate-[pulse_6s_infinite_ease-in-out]" />
          </div>
          
          {/* High-end linear shadow gradient overlay for text legibility */}
          <div className="absolute inset-0 bg-gradient-to-tr from-slate-950/80 via-slate-900/35 to-transparent" />
        </motion.div>

        {/* Fond aquatique réactif à la souris */}
        {!isMobile && (
          <div
            className="fixed inset-0 pointer-events-none z-[5]"
            style={{
              background: `radial-gradient(circle 180px at ${ripple.x}px ${ripple.y}px, rgba(0,160,227,0.06), transparent 70%)`,
              transition: 'background 0.3s ease-out',
            }}
          />
        )}

        {/* Dynamic bottom-left text (Typography pair with custom colors) */}
        <motion.div
          initial={{ opacity: 0, y: 35 }}
          animate={{
            opacity: showLoginText ? 1 : 0,
            y: showLoginText ? 0 : 35
          }}
          transition={{ type: 'spring', stiffness: 90, damping: 15 }}
          className="absolute bottom-12 left-10 md:left-16 lg:left-24 z-10 max-w-2xl select-none"
        >
          <div className="flex flex-col gap-0.5">
            <h1 className="text-4xl md:text-5xl lg:text-6xl font-black tracking-tighter leading-none text-white drop-shadow-xl mt-1.5 flex items-center">
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#ffd700] via-[#f59e0b] to-[#b8860b] drop-shadow-[0_2px_12px_rgba(255,215,0,0.5)]">HYDROMINES</span>
            </h1>
            
            <div className="h-1 w-32 bg-gradient-to-r from-[#ffd700] via-[#b8860b] to-[#78350f] rounded-full my-3 shadow-[0_0_12px_rgba(255,215,0,0.5)]" />
            
            <p className="text-xs md:text-sm font-extrabold text-[#ffd700] tracking-wider uppercase drop-shadow-md">
              Système de Commandement Minier de Haute Précision
            </p>
            <p className="text-[10px] md:text-[11px] text-slate-200 font-medium tracking-wider mt-1 whitespace-nowrap drop-shadow-md uppercase">
              ABATTAGE & TECHNIQUE MINIERE & PLANIFICATIONS & ANALYSES ... ETC
            </p>
          </div>
        </motion.div>

        {/* Floating Pure White form aligned on the right */}
        <div className="absolute right-6 md:right-16 lg:right-24 top-1/2 -translate-y-1/2 z-10 w-full max-w-sm p-4">
          <motion.div
            initial={{ opacity: 0, x: 50, scale: 0.95 }}
            animate={{
              opacity: showLoginForm ? 1 : 0,
              x: showLoginForm ? mousePos.x * 12 : 50,
              y: showLoginForm ? mousePos.y * 12 : 0,
              scale: showLoginForm ? 1 : 0.95,
            }}
            transition={{ type: 'spring', stiffness: 100, damping: 16 }}
            className="w-full bg-white border border-amber-200/80 rounded-3xl p-8 shadow-2xl relative overflow-hidden"
          >
            {/* Elegant gold border stripe */}
            <div className="absolute top-0 left-0 w-full h-1.5 bg-gradient-to-r from-[#b8860b] via-[#ffd700] to-[#d97706]" />
            
            {/* Visual internal gradient overlays to enrich the form look */}
            <div className="absolute -top-12 -right-12 w-32 h-32 bg-[#ffd700]/10 rounded-full blur-2xl pointer-events-none" />
            <div className="absolute -bottom-12 -left-12 w-32 h-32 bg-[#b8860b]/10 rounded-full blur-2xl pointer-events-none" />

            <div className="flex justify-center mb-5">
              <img
                src={logoImg}
                alt="Excellence Logo"
                className="h-16 w-auto object-contain rounded-xl shadow-md p-1 bg-gradient-to-b from-amber-50 to-white border border-amber-300/40"
              />
            </div>

            <div className="text-center mb-7">
              <div className="flex items-center justify-center mb-2">
                <span className="text-2.5xl font-black text-transparent bg-clip-text bg-gradient-to-r from-[#b8860b] via-[#ffd700] to-[#b8860b] tracking-wider uppercase text-center drop-shadow-sm">
                  HYDROMINES
                </span>
              </div>
              <div className="inline-block px-3 py-0.5 bg-amber-500/10 border border-amber-500/30 rounded-full mb-2">
                <span className="text-[9px] font-black text-amber-700 uppercase tracking-widest">
                  PLATEFORME D'EXCELLENCE OPÉRATIONNELLE
                </span>
              </div>
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                Commandement & Gestion des Opérations Minières
              </p>
            </div>

            <motion.div
              whileHover={{ scale: 1.025 }}
              whileTap={{ scale: 0.975 }}
            >
              <button
                onClick={signIn}
                className="group relative w-full flex items-center justify-center gap-3 bg-gradient-to-r from-[#b8860b] via-[#ffd700] to-[#b8860b] hover:from-[#d97706] hover:via-[#ffe066] hover:to-[#d97706] text-slate-950 font-black uppercase text-xs tracking-wider py-4 px-6 rounded-2xl transition-[transform,shadow,border-color,opacity] duration-300 cursor-pointer overflow-hidden border border-[#ffd700]/50 shadow-[0_4px_20px_rgba(184,134,11,0.25)]"
              >
                {/* Reflet métallique — déclenché uniquement au survol, pas en boucle continue */}
                <div 
                  className="absolute inset-0 w-full h-full bg-gradient-to-r from-transparent via-white/40 to-transparent pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                  style={{
                    transform: 'translateX(-200%) skewX(-25deg)',
                  }}
                >
                  <style>{`
                    .group:hover .absolute[style*="skewX"] {
                      animation: shimmer-sweep-once 0.6s ease-out;
                    }
                    @keyframes shimmer-sweep-once {
                      from { transform: translateX(-200%) skewX(-25deg); }
                      to { transform: translateX(200%) skewX(-25deg); }
                    }
                  `}</style>
                </div>
                
                {/* Discrete gold border glow */}
                <div className="absolute inset-0 border border-amber-300/40 rounded-2xl pointer-events-none" />

                <div className="bg-white p-1 rounded-lg shadow-sm group-hover:scale-110 transition-transform duration-300 z-10">
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" fill="#FBBC05" />
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" fill="#EA4335" />
                  </svg>
                </div>
                <span className="z-10 group-hover:translate-x-1 transition-transform duration-300">Se connecter avec Google</span>
              </button>
            </motion.div>

            <div className="mt-8 text-center border-t border-slate-200/50 pt-6">
              <span className="inline-block px-2.5 py-0.5 bg-[#b8860b]/10 border border-[#b8860b]/30 rounded-full text-[8px] font-black text-[#b8860b] uppercase tracking-widest">
                HYDROMINES — ACCÈS SÉCURISÉ ISO 27001
              </span>
              <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest mt-2">
                Accès réservé exclusivement au personnel habilité du chantier
              </p>
            </div>
          </motion.div>
        </div>

        {/* Cinematic Assembly Intro Overlay with White/Light Radial Background */}
        <AnimatePresence>
          {introPhase !== 'done' && (
            <motion.div
              className="fixed inset-0 z-[100] flex items-center justify-center pointer-events-none overflow-hidden"
              style={{ backgroundColor: '#ffffff' }}
              initial={{ opacity: 1 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, scale: 1.04, filter: 'blur(8px)' }}
              transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
            >
              <div className="grain" />

              {/* Passer l'intro */}
              <button
                type="button"
                onClick={() => setIntroPhase('done')}
                className="absolute bottom-5 right-6 z-[110] pointer-events-auto text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400 hover:text-[#b8860b] transition-colors"
              >
                Passer →
              </button>
              
              {/* Caustics drifting background */}
              <div className={cn("caustics", ['stars', 'done'].includes(introPhase) && "on")} />
              
              {/* Stars Wrap */}
              <div className={cn("stars-wrap", ['stars', 'done'].includes(introPhase) && "on")}>
                {starPositions.map((pos, i) => (
                  <div
                    key={i}
                    className={cn("star-item", ['stars', 'done'].includes(introPhase) && "on twinkle")}
                    style={{
                      left: `calc(${pos.x}% - ${pos.size / 2}px)`,
                      top: `calc(${pos.y}% - ${pos.size / 2}px)`,
                      transitionDelay: `${pos.delay}ms`,
                    }}
                  >
                    <svg className="star-svg" width={pos.size} height={pos.size} viewBox="0 0 24 24" fill="none">
                      <defs>
                        {/* Mélange des couleurs HydroMines : cœur blanc incandescent → or → bleu hydro */}
                        <radialGradient id={`hm-star-grad-${i}`} cx="42%" cy="36%" r="70%">
                          <stop offset="0%" stopColor="#FFFFFF" />
                          <stop offset="22%" stopColor="#FFD700" />
                          <stop offset="48%" stopColor="#b8860b" />
                          <stop offset="74%" stopColor="#00BFFF" />
                          <stop offset="100%" stopColor="#0284C7" />
                        </radialGradient>
                      </defs>
                      <path
                        d="M12 1.5L14.7 9.3L23 9.8L16.5 15.2L18.8 23L12 18.8L5.2 23L7.5 15.2L1 9.8L9.3 9.3L12 1.5Z"
                        fill={`url(#hm-star-grad-${i})`}
                        stroke="#FFF2C0"
                        strokeWidth="0.5"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                ))}
              </div>

              {/* FALLING DROPLET */}
              {['drop', 'reveal'].includes(introPhase) && (
                <div className={cn("droplet-wrap", introPhase === 'drop' ? "fall" : "vanish")}>
                  <div className="droplet-trail" />
                  <svg className="droplet-svg w-12 h-[72px]" viewBox="0 0 48 72" xmlns="http://www.w3.org/2000/svg">
                    <defs>
                      <radialGradient id="d-body" cx="45%" cy="42%" r="68%">
                        <stop offset="0%" stopColor="#E0F2FE" stopOpacity="0.08"/>
                        <stop offset="35%" stopColor="#38BDF8" stopOpacity="0.2"/>
                        <stop offset="75%" stopColor="#0284C7" stopOpacity="0.32"/>
                        <stop offset="100%" stopColor="#0C4A6E" stopOpacity="0.42"/>
                      </radialGradient>
                      <linearGradient id="d-flow" x1="50%" y1="0%" x2="50%" y2="100%">
                        <stop offset="0%" stopColor="#E0F2FE" stopOpacity="0"/>
                        <stop offset="25%" stopColor="#E0F2FE" stopOpacity="0.3"/>
                        <stop offset="55%" stopColor="#BAE6FD" stopOpacity="0.2"/>
                        <stop offset="85%" stopColor="#7DD3FC" stopOpacity="0.1"/>
                        <stop offset="100%" stopColor="#38BDF8" stopOpacity="0"/>
                      </linearGradient>
                      <radialGradient id="d-caustic1" cx="32%" cy="38%" r="22%">
                        <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.45"/>
                        <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0"/>
                      </radialGradient>
                      <radialGradient id="d-caustic2" cx="62%" cy="52%" r="18%">
                        <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.3"/>
                        <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0"/>
                      </radialGradient>
                      <radialGradient id="d-caustic3" cx="48%" cy="68%" r="16%">
                        <stop offset="0%" stopColor="#E0F2FE" stopOpacity="0.35"/>
                        <stop offset="100%" stopColor="#E0F2FE" stopOpacity="0"/>
                      </radialGradient>
                      <linearGradient id="d-rim" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#0EA5E9" stopOpacity="0.3"/>
                        <stop offset="25%" stopColor="#38BDF8" stopOpacity="0.12"/>
                        <stop offset="50%" stopColor="#7DD3FC" stopOpacity="0.06"/>
                        <stop offset="75%" stopColor="#38BDF8" stopOpacity="0.12"/>
                        <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0.3"/>
                      </linearGradient>
                      <filter id="d-turb" x="-30%" y="-30%" width="160%" height="160%">
                        <feTurbulence type="fractalNoise" baseFrequency="0.1" numOctaves="3" result="noise" />
                        <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.2" xChannelSelector="R" yChannelSelector="G"/>
                      </filter>
                      <clipPath id="d-clip">
                        <path d="M24 1.5 C23.6 1.5, 4 28, 4 46 C4 60.5, 12.8 70.5, 24 70.5 C35.2 70.5, 44 60.5, 44 46 C44 28, 24.4 1.5, 24 1.5 Z"/>
                      </clipPath>
                    </defs>

                    <path d="M24 1.5 C23.6 1.5, 4 28, 4 46 C4 60.5, 12.8 70.5, 24 70.5 C35.2 70.5, 44 60.5, 44 46 C44 28, 24.4 1.5, 24 1.5 Z" 
                          fill="url(#d-body)" stroke="url(#d-rim)" strokeWidth="0.5"/>

                    <g clipPath="url(#d-clip)">
                      <path d="M18 6 Q21 22 19 36 Q17 50 21 62 Q22 66 24 69" 
                            fill="none" stroke="url(#d-flow)" strokeWidth="7" strokeLinecap="round" opacity="0.5" />
                      <path d="M28 8 Q25 24 27 38 Q29 52 25 64 Q24 67 24 70" 
                            fill="none" stroke="url(#d-flow)" strokeWidth="4.5" strokeLinecap="round" opacity="0.35" />

                      <ellipse cx="19" cy="26" rx="4.5" ry="6.5" fill="url(#d-caustic1)" className="droplet-caustic-pulse" />
                      <ellipse cx="29" cy="44" rx="3.5" ry="4.5" fill="url(#d-caustic2)" className="droplet-caustic-pulse" />
                      <ellipse cx="23" cy="56" rx="2.5" ry="3.5" fill="url(#d-caustic3)" className="droplet-caustic-pulse" />

                      <ellipse cx="24" cy="38" rx="15" ry="24" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="0.4" filter="url(#d-turb)"/>
                    </g>

                    {/* Highly polished specular highlight curves on left and right borders of the droplet */}
                    <path d="M11 30 C9.5 38, 11 48, 15 56" fill="none" stroke="rgba(255, 255, 255, 0.65)" strokeWidth="1.6" strokeLinecap="round" />
                    <path d="M13 24 C11.5 32, 13 42, 17 48" fill="none" stroke="rgba(255, 255, 255, 0.25)" strokeWidth="0.8" strokeLinecap="round" />
                    <path d="M37 30 C38.5 38, 37 48, 33 56" fill="none" stroke="rgba(56, 189, 248, 0.35)" strokeWidth="1.2" strokeLinecap="round" />

                    <ellipse cx="18" cy="18" rx="6" ry="9" fill="rgba(255,255,255,0.15)" transform="rotate(-16 18 18)"/>
                    <ellipse cx="20" cy="16" rx="2.5" ry="4" fill="rgba(255,255,255,0.25)" transform="rotate(-16 20 16)"/>
                    <path d="M14 60 Q24 65 34 60" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="0.8" strokeLinecap="round"/>
                  </svg>
                </div>
              )}

              {/* LOGO REVEAL */}
              {['reveal', 'brand-hydro', 'brand-mines', 'tagline', 'mission', 'stars'].includes(introPhase) && (
                <div className="logo-wrap-intro on breathe">
                  <img src={logoImg} alt="Excellence Logo" className="w-[170px] sm:w-[220px] h-auto" />
                </div>
              )}

              {/* TYPOGRAPHIE — titre de marque sur deux lignes (Motion) */}
              {['brand-hydro', 'brand-mines', 'tagline', 'mission', 'stars'].includes(introPhase) && (
                <div className="typo-wrap-intro on">
                  {/* Ligne 1 — HYDROMINES : lettre par lettre, spring + blur-in + stagger */}
                  <motion.div
                    style={{ display: 'flex', gap: '1px', lineHeight: 1 }}
                    variants={{ hidden: {}, show: { transition: { staggerChildren: 0.04 } } }}
                    initial="hidden"
                    animate="show"
                  >
                    {hydrominesChars.map((char, index) => (
                      <motion.span
                        key={index}
                        variants={{
                          hidden: { opacity: 0, y: 20, filter: 'blur(10px)' },
                          show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { type: 'spring', stiffness: 260, damping: 22 } },
                        }}
                        style={{
                          display: 'inline-block',
                          fontFamily: "'Space Grotesk', sans-serif",
                          fontWeight: 900,
                          fontSize: 'clamp(30px, 4.5vw, 52px)',
                          letterSpacing: '-0.03em',
                          color: '#b8860b',
                          textShadow: '0 2px 14px rgba(184, 134, 11, 0.35)',
                        }}
                      >
                        {char}
                      </motion.span>
                    ))}
                  </motion.div>

                  {/* Ligne 2 — PRODUCTION · SMI : révélée par masque (wipe) */}
                  <motion.div
                    initial={{ clipPath: 'inset(0 100% 0 0)', opacity: 0 }}
                    animate={['brand-mines', 'tagline', 'mission', 'stars'].includes(introPhase)
                      ? { clipPath: 'inset(0 0% 0 0)', opacity: 1 }
                      : { clipPath: 'inset(0 100% 0 0)', opacity: 0 }}
                    transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                    style={{
                      marginTop: 7,
                      fontFamily: "'Space Grotesk', sans-serif",
                      fontWeight: 700,
                      fontSize: 'clamp(11px, 1.3vw, 15px)',
                      letterSpacing: '0.42em',
                      paddingLeft: '0.42em',
                      color: '#9C7A1E',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    PRODUCTION · SMI
                  </motion.div>

                  {/* Trait doré — se dessine depuis le centre (spring) */}
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: ['tagline', 'mission', 'stars'].includes(introPhase) ? 1 : 0 }}
                    transition={{ type: 'spring', stiffness: 120, damping: 20 }}
                    style={{
                      transformOrigin: 'center',
                      width: 150,
                      height: 2.5,
                      borderRadius: 2,
                      margin: '15px 0',
                      background: 'linear-gradient(90deg, transparent, #b8860b, #ffd700, #b8860b, transparent)',
                    }}
                  />

                  {/* Ligne de mission */}
                  <motion.div
                    initial={{ opacity: 0, y: 8, filter: 'blur(6px)' }}
                    animate={['mission', 'stars'].includes(introPhase)
                      ? { opacity: 1, y: 0, filter: 'blur(0px)' }
                      : { opacity: 0, y: 8, filter: 'blur(6px)' }}
                    transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                    style={{
                      fontFamily: "'Inter', sans-serif",
                      fontWeight: 400,
                      fontSize: 'clamp(9px, 1vw, 11px)',
                      letterSpacing: '0.08em',
                      color: '#94A3B8',
                      marginTop: 2,
                      textAlign: 'center',
                      maxWidth: 380,
                      lineHeight: 1.5,
                    }}
                  >
                    Plateforme Opérationnelle &amp; Commandement — HYDROMINES SMI
                  </motion.div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* CSS Keyframes for High-End Premium Micro-Animations */}
        <style dangerouslySetInnerHTML={{ __html: `
          @keyframes shimmer-fast {
            0% { transform: translateX(-150%) skewX(-25deg); }
            100% { transform: translateX(150%) skewX(-25deg); }
          }
          @keyframes shimmer-slow {
            0% { transform: translateX(-150%) skewX(-20deg); }
            15% { transform: translateX(-150%) skewX(-20deg); }
            45% { transform: translateX(150%) skewX(-20deg); }
            100% { transform: translateX(150%) skewX(-20deg); }
          }
        `}} />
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
          "bg-white border-[#0E2A38]/8 flex flex-col z-50 overflow-hidden relative shadow-[2px_0_18px_rgba(14,42,56,0.05)]",
          "fixed inset-y-0 left-0 lg:relative"
        )}
      >
        <div aria-hidden="true" className="absolute inset-0 z-0 pointer-events-none bg-cover bg-center opacity-90" style={{ backgroundImage: `url(${sidebarGoldVeil})` }} />

        <div className={cn(
          "relative z-10 border-b border-[#0E2A38]/8",
          isOpen ? "px-4 pt-4 pb-3" : "p-3 flex justify-center"
        )}>
          {isOpen && (
            <button
              onClick={() => setIsOpen(false)}
              className="absolute top-2.5 right-2.5 p-1.5 text-slate-400 hover:text-[#00A0E3] hover:bg-[#00A0E3]/10 rounded-lg transition-all duration-200 flex items-center justify-center"
              title="Réduire le menu"
            >
              <ChevronsLeft className="w-4.5 h-4.5 stroke-[2.5]" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsOpen(!isOpen)}
            className="mx-auto block rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00A0E3]/50 cursor-pointer"
            title={isOpen ? "Réduire le menu" : "Ouvrir le menu"}
            aria-label={isOpen ? "Réduire le menu" : "Ouvrir le menu"}
          >
            <img
              src={logoTransparent}
              alt="HYDROMINES — Mines, Eau, Environnement"
              className={cn(
                "object-contain mx-auto transition-all duration-300",
                isOpen ? "w-[118px] h-auto animate-fade-in" : "w-10 h-10"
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
                    <span className="flex-1 h-px bg-[#0E2A38]/8" />
                    <span className="flex items-center justify-center w-[18px] h-[17px] rounded-[5px] text-[10px] font-bold text-[#0B6F9E] bg-[#00A0E3]/10 border border-[#00A0E3]/25 shrink-0">{cat.num}</span>
                    <span className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-400 whitespace-nowrap">{cat.label}</span>
                    <span className="flex-1 h-px bg-[#0E2A38]/8" />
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
                        isEspaceDT
                          ? isActive
                            ? "bg-[#00A0E3]/12 text-[#0B6F9E] font-bold"
                            : "text-[#0b5a7a] hover:bg-[#00A0E3]/10 font-semibold"
                          : isActive
                            ? "bg-[#00A0E3]/12 text-[#0B6F9E] font-bold"
                            : "text-[#44565E] hover:bg-[#00A0E3]/[0.07] hover:text-[#13232C] font-medium",
                        item.id === 'explications' && unexplainedCount > 0 && activeTab !== 'explications' && [
                          "border-l-2 border-red-500",
                          "bg-red-50/60"
                        ]
                      )}
                      title={undefined}
                    >
                      <div className={cn(
                        "flex-shrink-0 transition-transform duration-300 relative",
                        isActive && "scale-110",
                        isEspaceDT && !isActive && "text-[#00A0E3]",
                        item.id === 'explications' && unexplainedCount > 0 && activeTab !== 'explications' && "text-red-500 animate-bounce"
                      )}>
                        {isEspaceDT ? (
                          <Crown className="w-5 h-5 text-[#00A0E3]" />
                        ) : (
                          item.icon
                        )}
                      </div>
                      {isOpen && (
                        <span className={cn(
                          "text-[11px] uppercase tracking-wide flex-1 text-left",
                          isActive ? "font-bold" : "font-semibold",
                          isEspaceDT && !isActive && "text-[#0b5a7a] group-hover:text-[#00A0E3]"
                        )}>
                          {item.label}
                        </span>
                      )}
                      {isEspaceDT && isOpen && (
                        <div className="ml-auto flex items-center gap-1.5">
                          <span className="relative flex h-2 w-2">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 bg-[#00A0E3]"></span>
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-[#00A0E3]"></span>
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
                            <span className="ml-auto bg-emerald-600 text-white rounded-full w-4 h-4 flex items-center justify-center">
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
                          className="absolute left-0 w-1 h-full bg-[#00A0E3] rounded-r-full shadow-[0_0_8px_rgba(0,160,227,0.5)]"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div className={cn("relative z-10 p-4 border-t border-[#0E2A38]/8 space-y-2", !isOpen && "px-2 text-center")}>
          <button 
            onClick={() => setIsOpen(!isOpen)}
            className={cn(
              "w-full flex items-center gap-3 px-3 py-2 text-[#141414]/60 hover:text-[#141414] hover:bg-slate-100 rounded-lg transition-all",
              !isOpen && "justify-center"
            )}
            title={!isOpen ? "Agrandir" : "Réduire"}
          >
            {isOpen ? (
              <ChevronsLeft className="w-5 h-5 text-slate-500 hover:text-[#8B0000] transition-colors" />
            ) : (
              <ChevronsRight className="w-5 h-5 text-[#00BFFF] hover:scale-110 transition-transform" />
            )}
            {isOpen && <span className="text-xs font-bold uppercase tracking-widest">Réduire</span>}
          </button>
        </div>
      </motion.aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 bg-white">
        <header className="h-16 border-b border-[#141414]/10 bg-white/80 backdrop-blur-md flex items-center justify-between px-3 sm:px-4 lg:px-8 sticky top-0 z-40 gap-2 relative">
          {/* Le voile décoratif est rogné seul : le bandeau ne coupe plus les listes déroulantes (cloche, messages) */}
          <div aria-hidden="true" className="absolute inset-0 z-0 pointer-events-none bg-cover bg-center opacity-90 overflow-hidden" style={{ backgroundImage: `url(${headerGoldVeil})` }} />
          <div className="relative z-10 flex items-center gap-2 sm:gap-4 min-w-0">
            <button
              onClick={() => setIsOpen(!isOpen)}
              className="p-2 hover:bg-slate-50 text-[#141414] hover:text-[#00BFFF] transition-all duration-300 flex items-center justify-center rounded-lg border border-slate-200 hover:border-[#00BFFF]/20 shadow-sm active:scale-95 shrink-0"
              title="Menu principal"
              id="sidebar_toggle_button"
            >
              <Menu className="w-5 h-5 text-[#00BFFF]" />
            </button>
            <h2 className="text-xs sm:text-sm font-bold uppercase tracking-[0.1em] sm:tracking-[0.2em] text-[#141414]/60 truncate max-w-[120px] sm:max-w-xs lg:max-w-none">
              {NAV_ITEMS.find(n => n.id === (activeTab === 'configuration' ? 'admin' : activeTab))?.label}
            </h2>
          </div>
          <div className="relative z-10 flex items-center gap-2 sm:gap-4 shrink-0">
            <div className="bg-[#FFFDF6] border border-[#E2C675] text-[#9C7A2B] text-[9px] sm:text-[11px] font-black uppercase tracking-wider rounded-lg px-2 py-1 sm:px-3 sm:py-1.5 truncate max-w-[120px] sm:max-w-none shadow-[0_4px_10px_-8px_rgba(124,90,0,0.6)]">
              <Mountain className="w-3 h-3 inline-block align-[-2px] mr-1" />{siteConfig?.name || 'HYDROMINES - SMI'}
            </div>

            <div className="hidden sm:block h-6 w-px bg-slate-200" />

            <HeaderNotifications
              setActiveTab={setActiveTab}
              unreadMessages={unreadAlerts.length}
              pendingAccounts={pendingAccountsCount}
            />

            <div className="hidden sm:block h-6 w-px bg-slate-200" />

            <div className="flex items-center gap-2 sm:gap-3">
              <div className="hidden md:flex flex-col text-right">
                <span className="text-xs font-black text-slate-800 uppercase tracking-tight leading-none">
                  {profile?.name || user?.displayName || 'Agent HYDROMINES'}
                </span>
                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider mt-0.5">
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
                <div className="w-8 h-8 rounded-full bg-[#1a5276]/10 border border-[#1a5276]/20 flex items-center justify-center text-xs font-black text-[#1a5276] uppercase shrink-0">
                  {(profile?.name || user?.email || 'H').substring(0, 2).toUpperCase()}
                </div>
              )}

              <button
                onClick={handleInitiateLogout}
                className="p-2 hover:bg-red-50 text-slate-500 hover:text-red-600 rounded-lg transition-all border border-transparent hover:border-red-200/50 shadow-xs hover:scale-105 active:scale-95 flex items-center justify-center cursor-pointer"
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
            className="fixed left-20 z-[99999] bg-[#0E2A38] text-white border border-[#00A0E3]/40 text-[10px] font-black uppercase tracking-wider px-3.5 py-2 rounded-xl shadow-[0_10px_30px_rgba(0,0,0,0.5)] pointer-events-none whitespace-nowrap flex items-center gap-2"
          >
            <div className="w-1.5 h-1.5 rounded-full bg-[#00BFFF] animate-pulse" />
            {hoveredItem.label}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
