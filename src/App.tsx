import React, { useState, Suspense, lazy } from 'react';
import { PWAUpdateBanner } from './components/PWAUpdateBanner';
import { doc, setDoc } from 'firebase/firestore';
import { db } from './lib/firebase';
import { serverIso } from './lib/serverClock';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { SiteProvider } from './contexts/SiteContext';
import { PlatformSettingsProvider } from './contexts/PlatformSettingsContext';
import { Layout } from './components/Layout';
import { PendingApproval } from './components/PendingApproval';
import { ConfirmHost } from './components/ConfirmHost';
import { ToastHost } from './components/ToastHost';

const Production = lazy(() =>
  import('./pages/Production').then(m => ({ default: m.Production })));

const Planning = lazy(() =>
  import('./pages/Planning').then(m => ({ default: m.Planning })));

const DailyReport = lazy(() =>
  import('./pages/DailyReport').then(m => ({ default: m.DailyReport })));

const Admin = lazy(() =>
  import('./pages/Admin').then(m => ({ default: m.Admin })));

const ImportSMI = lazy(() =>
  import('./pages/ImportSMI').then(m => ({ default: m.ImportSMI })));

const Chantiers = lazy(() =>
  import('./pages/Chantiers').then(m => ({ default: m.Chantiers })));

const CreusementsDivers = lazy(() =>
  import('./pages/CreusementsDivers').then(m => ({ default: m.CreusementsDivers })));

const RotationPoste = lazy(() =>
  import('./pages/RotationPoste').then(m => ({ default: m.RotationPoste })));

const AnalyseDashboard = lazy(() =>
  import('./pages/AnalyseDashboard').then(m => ({ default: m.AnalyseDashboard })));

const ExplicationNonRealise = lazy(() =>
  import('./pages/ExplicationNonRealise').then(m => ({ default: m.ExplicationNonRealise })));

const Analytics = lazy(() =>
  import('./pages/Analytics').then(m => ({ default: m.Analytics })));

const Messages = lazy(() =>
  import('./pages/Messages').then(m => ({ default: m.Messages })));

const TechniqueMiniere = lazy(() =>
  import('./pages/TechniqueMiniere').then(m => ({ default: m.TechniqueMiniere })));

const EspaceDT = lazy(() =>
  import('./pages/EspaceDT').then(m => ({ default: m.EspaceDT })));

const Boulonnage = lazy(() =>
  import('./pages/Boulonnage').then(m => ({ default: m.Boulonnage })));

const MineurParfait = lazy(() =>
  import('./pages/MineurParfait').then(m => ({ default: m.MineurParfait })));

const FailedBlasts = lazy(() => import('./pages/FailedBlasts'));


const Tutoriel = lazy(() => import('./pages/Tutoriel').then(m => ({ default: m.Tutoriel || m.default })));
const Formations = lazy(() => import('./pages/Formations').then(m => ({ default: m.Formations || m.default })));

// Declarative route helper support
export const Route: React.FC<{ path: string; element: React.ReactNode }> = () => null;

const AppContent: React.FC = () => {
  const [activeTab, setActiveTab] = useState('production');
  const { user, profile } = useAuth();

  // Single source of truth for per-tab access (mirrors the role restrictions of the sidebar menu).
  // Used both to guard rendering AND to avoid reporting a refused page in the presence heartbeat.
  const TAB_ROLE_RESTRICTIONS: Record<string, string[]> = {
    admin: ['admin', 'direction'],       // Direction : uniquement « Comptes & accès » et « Demandes » (voir pages/Admin.tsx)
    espace_dt: ['admin', 'direction'],
    configuration: ['admin', 'direction'], // ancien lien : ouvre Administration > Comptes & accès
    import_smi: ['admin'],                 // reprise du fichier SMI : Superadministrateur seul
  };
  const canAccessTab = (tab: string): boolean => {
    const allowed = TAB_ROLE_RESTRICTIONS[tab];
    if (!allowed) return true; // unrestricted tab
    return !!profile?.role && allowed.includes(profile.role);
  };

  const AccessDenied: React.FC<{ message: string }> = ({ message }) => (
    <div className="flex items-center justify-center h-64">
      <div className="max-w-md text-center space-y-2 px-6">
        <p className="text-sm font-black uppercase tracking-widest text-[#8B0000]">Accès refusé</p>
        <p className="text-xs text-slate-500 font-semibold">{message}</p>
      </div>
    </div>
  );

  // Présence réelle : détecte une interaction utilisateur authentique (souris/clavier/scroll/tactile),
  // sans jamais lire le contenu tapé — seulement le fait qu'il y ait eu une interaction.
  const lastInteractionRef = React.useRef<number>(Date.now());
  React.useEffect(() => {
    const markInteraction = () => { lastInteractionRef.current = Date.now(); };
    window.addEventListener('mousemove', markInteraction, { passive: true });
    window.addEventListener('keydown', markInteraction, { passive: true });
    window.addEventListener('scroll', markInteraction, { passive: true });
    window.addEventListener('touchstart', markInteraction, { passive: true });
    return () => {
      window.removeEventListener('mousemove', markInteraction);
      window.removeEventListener('keydown', markInteraction);
      window.removeEventListener('scroll', markInteraction);
      window.removeEventListener('touchstart', markInteraction);
    };
  }, []);

  // Heartbeat de présence : signale la page active toutes les 30 s, mais seulement s'il y a eu
  // une vraie interaction dans les 90 dernières secondes. Sans ça, le document reste tel quel —
  // sa dernière date d'activité devient de plus en plus ancienne, ce qui permettra d'afficher
  // honnêtement "hors ligne" côté Configuration plutôt que de prétendre une présence continue.
  React.useEffect(() => {
    if (!user?.uid || profile?.role === 'pending') return;
    const sendHeartbeat = () => {
      const idleMs = Date.now() - lastInteractionRef.current;
      if (idleMs > 90000) return;
      // Never report a page the user isn't allowed to see (a non-admin could still set activeTab to
      // 'admin' via a navigate event; the render is blocked, so presence shouldn't claim otherwise).
      const reportedPage = canAccessTab(activeTab) ? activeTab : 'production';
      setDoc(doc(db, 'user_presence', user.uid), {
        currentPage: reportedPage,
        userName: profile?.name || user.email || 'Utilisateur',
        role: profile?.role || 'inconnu',
        lastActiveAt: serverIso()
      }, { merge: true }).catch(() => {});
    };
    sendHeartbeat();
    const interval = setInterval(sendHeartbeat, 30000);
    return () => clearInterval(interval);
  }, [activeTab, user?.uid, profile?.role, profile?.name]);

  React.useEffect(() => {
    const handleNavigate = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail && customEvent.detail.tab) {
        setActiveTab(customEvent.detail.tab);
        if (customEvent.detail.date) {
          window.sessionStorage.setItem('goto-production-date', customEvent.detail.date);
          window.dispatchEvent(new CustomEvent('production-date-changed', { detail: { date: customEvent.detail.date } }));
        }
      }
    };
    window.addEventListener('navigate-to-tab', handleNavigate);
    return () => window.removeEventListener('navigate-to-tab', handleNavigate);
  }, []);

  // Underground Pre-caching mechanism: Preload all other lazy components in the background when online
  React.useEffect(() => {
    if (typeof window !== 'undefined' && 'navigator' in window && navigator.onLine) {
      const preloadChunks = [
        () => import('./pages/Production'),
        () => import('./pages/Planning'),
        () => import('./pages/DailyReport'),
        () => import('./pages/Admin'),
        () => import('./pages/Chantiers'),
        () => import('./pages/CreusementsDivers'),
        () => import('./pages/RotationPoste'),
        () => import('./pages/AnalyseDashboard'),
        () => import('./pages/ExplicationNonRealise'),
        () => import('./pages/Analytics'),
        () => import('./pages/Messages'),
        () => import('./pages/TechniqueMiniere'),
        () => import('./pages/EspaceDT'),
        () => import('./pages/Boulonnage'),
        () => import('./pages/MineurParfait'),
        () => import('./pages/FailedBlasts'),
        () => import('./pages/Configuration'),
        () => import('./pages/Tutoriel'),
        () => import('./pages/Formations')
      ];

      // Staggered preload to not block the main threat and initial render
      const timer = setTimeout(() => {
        preloadChunks.forEach((importFn) => {
          importFn().catch((err) => {
            console.debug('Asynchronous route chunk preloading handled:', err);
          });
        });
      }, 4000);

      return () => clearTimeout(timer);
    }
  }, []);

  // Route Rendering
  const renderContent = () => {
    switch (activeTab) {
      case 'production': return <Production />;
      case 'daily_report': return <DailyReport />;
      case 'chantiers': return <Chantiers />;
      case 'creusements_divers': return <CreusementsDivers />;
      case 'planning': return <Planning />;
      case 'rotation': return <RotationPoste />;
      case 'analyse_strategie': return <AnalyseDashboard pillar="strategie" />;
      case 'analyse_terrain': return <AnalyseDashboard pillar="terrain" />;
      case 'analyse_rh': return <AnalyseDashboard pillar="rh" />;
      case 'analyse_logistique': return <AnalyseDashboard pillar="logistique" />;
      case 'analyse_dashboard': return <AnalyseDashboard />;
      case 'analytics': return <Analytics />;
      case 'messages': return <Messages />;
      case 'explication_non_realise':
      case 'explications': return <ExplicationNonRealise />;
      case 'technique': return <TechniqueMiniere />;
      case 'formations': return <Formations />;
      case 'espace_dt':
        if (!canAccessTab('espace_dt')) {
          return <AccessDenied message="Cette section est réservée à la direction technique." />;
        }
        return <EspaceDT />;
      case 'boulonnage': return <Boulonnage />;
      case 'mineur_parfait': return <MineurParfait />;
      case 'failed_blasts':
      case '/volées-ratées': return <FailedBlasts />;
      case 'configuration':
        if (!canAccessTab('configuration')) {
          return <AccessDenied message="Cette section est réservée à la Direction et au Superadministrateur." />;
        }
        return <Admin initialSubTab="comptes" />;
      case 'tutoriel':
      case '/tutoriel': return <Tutoriel />;
      case 'import_smi':
        if (!canAccessTab('import_smi')) {
          return <AccessDenied message="Cette section est réservée au Superadministrateur." />;
        }
        return <ImportSMI />;
      case 'admin':
        if (!canAccessTab('admin')) {
          return <AccessDenied message="Cette section est réservée à la Direction et au Superadministrateur." />;
        }
        return <Admin />;
      default: return <Production />;
    }
  };

  // Compte créé mais pas encore validé par un administrateur : aucun accès aux données
  if (profile?.role === 'pending') {
    return <PendingApproval />;
  }

  return (
    <Layout activeTab={activeTab} setActiveTab={setActiveTab}>
      <Suspense fallback={
        <div className="flex items-center justify-center h-64">
          <div className="flex flex-col items-center gap-4">
            <div className="animate-spin w-10 h-10 border-4 border-[#1a5276] border-t-[#ffd700] rounded-full" />
            <span className="text-[11px] font-black uppercase tracking-widest text-slate-400">
              Chargement du module...
            </span>
          </div>
        </div>
      }>
        {renderContent()}
      </Suspense>
    </Layout>
  );
};

export default function App() {
  return (
    <>
      <AuthProvider>
        <SiteProvider>
          <PlatformSettingsProvider>
            <AppContent />
          </PlatformSettingsProvider>
        </SiteProvider>
      </AuthProvider>
      <PWAUpdateBanner />
      <ConfirmHost />
      <ToastHost />
    </>
  );
}
