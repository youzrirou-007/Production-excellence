import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Settings,
  Trash2,
  Check,
  AlertTriangle,
  Users,
  ShieldAlert,
  Search,
  UserX,
  UserCheck,
  X,
  Shield,
  Ban,
  Clock,
  Download,
  ShieldCheck
} from 'lucide-react';
import { collection, onSnapshot, doc, deleteDoc, setDoc, query, Timestamp } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { actorFromAuth, writeAudit } from '../lib/auditTrail';
import { serverNow } from '../lib/serverClock';
import { scanForThreats, reportSecurityIncident, downloadIncidentReport, SecurityIncident } from '../lib/securityScanner';
import hydrominesLogo from '../assets/images/excellence_logo.png';

export interface UserAccount {
  id: string;
  name: string;
  email?: string;
  role: 'pending' | 'secretary' | 'responsible' | 'direction' | 'admin';
  siteIds?: string[];
  bannedUntil?: string | null;
  bannedUntilTs?: Timestamp | null;
  bannedPermanently?: boolean | null;
  banReason?: string | null;
}

export const Configuration: React.FC = () => {
  const { profile, user: currentUser } = useAuth();

  // Rôles : Superadmin = tout ; Direction = comptes, rôles, suspensions (jamais sur un Superadmin).
  const isSuperAdmin = profile?.role === 'admin';
  const isDirection = profile?.role === 'direction';
  const hasManagementAccess = isSuperAdmin || isDirection;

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

  // Ban action states
  const [banningUser, setBanningUser] = useState<UserAccount | null>(null);
  const [banDuration, setBanDuration] = useState<'24h' | '48h' | 'permanent' | 'unban'>('24h');
  const [banReason, setBanReason] = useState('Saisie d\'informations fausses ou non conformes');
  const [customBanReason, setCustomBanReason] = useState('');

  // Real-time user presence state from Firestore (user_presence collection)
  const [userPresenceMap, setUserPresenceMap] = useState<Record<string, {
    currentPage?: string;
    userName?: string;
    role?: string;
    lastActiveAt?: string;
  }>>({});
  // Horloge SERVEUR (pas celle du PC) : sinon un PC mal réglé afficherait « en ligne » à tort.
  const [presenceNowTick, setPresenceNowTick] = useState<number>(() => serverNow());

  const [isPrivilegesExpanded, setIsPrivilegesExpanded] = useState<boolean>(false);

  // Tentative d'injection bloquée (champ libre du motif de suspension) : alerte affichée en haut de page.
  const [lastBlockedIncident, setLastBlockedIncident] = useState<SecurityIncident | null>(null);
  const [logoDataUrl, setLogoDataUrl] = useState<string | undefined>(undefined);

  /** Trace durable dans le journal d'audit (heure serveur). Ne bloque jamais l'action métier. */
  const audit = (action: string, details: string, extra: Record<string, any> = {}) => {
    void writeAudit(actorFromAuth(currentUser, profile), action, details, extra);
  };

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

  /**
   * Garde réutilisable : scanne un champ avant soumission. Si une menace est détectée, journalise
   * l'incident (preuve Firestore), affiche l'alerte, et retourne true pour BLOQUER.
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
    });

    if (incident) {
      setLastBlockedIncident(incident);
      audit('INTRUSION_BLOQUEE', `${profile?.name || currentUser?.email || 'Utilisateur'} a tenté une injection (${Array.from(new Set(threats.map(t => t.type))).join(', ')}) dans le champ « ${field} » de la page Configuration.`, { incidentId: incident.id || null });
      triggerToast("Contenu dangereux détecté et bloqué. L'incident a été enregistré et transmis au super-administrateur.", "error");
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
      setPresenceNowTick(serverNow());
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
      rotation: 'Rotation des Postes',
      analyse_strategie: 'Pilotage & Stratégie',
      analyse_terrain: 'Performance Terrain',
      analyse_rh: 'Ressources Humaines',
      analyse_logistique: 'Matériel & Historiques',
      analyse_dashboard: 'Tableau de Bord Analytique',
      analytics: 'Analytique',
      messages: 'Directives & Messages',
      explication_non_realise: 'Explications Non-Réalisé',
      explications: 'Explications',
      technique: 'Technique Minière',
      formations: 'Formations',
      espace_dt: 'Espace Directeur Technique',
      boulonnage: 'Suivi du Boulonnage',
      mineur_parfait: 'Le Mineur Parfait',
      failed_blasts: 'Volées Ratées',
      '/volées-ratées': 'Volées Ratées',
      configuration: 'Configuration du Système',
      tutoriel: 'Guide du Secrétaire',
      '/tutoriel': 'Guide du Secrétaire',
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
        pageLabel: '',
        lastActiveRelative: 'Aucune activité enregistrée',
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
    const isOnline = diffMs <= 90000; // En ligne si un signal est arrivé dans les 90 dernières secondes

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

  // Toast trigger
  const triggerToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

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

  // Changer le rôle d'un compte (ou activer un compte « en attente »)
  const handleUpdateRole = async (userId: string, newRole: UserAccount['role']) => {
    if (!hasManagementAccess) {
      triggerToast("Autorisation insuffisante pour modifier les rôles.", "error");
      return;
    }

    if (userId === currentUser?.uid) {
      triggerToast("Vous ne pouvez pas modifier votre propre rôle.", "error");
      return;
    }

    const targetUser = users.find(u => u.id === userId);
    if (!targetUser) return;
    const previousRole = targetUser.role;
    if (previousRole === newRole) return;

    // Seul le Superadmin peut attribuer ou retirer le rôle Superadministrateur (la Direction ne peut pas s'auto-promouvoir ni toucher à un admin).
    if (!isSuperAdmin && (newRole === 'admin' || previousRole === 'admin')) {
      triggerToast("Seul le Superadministrateur peut attribuer ou modifier le rôle Superadministrateur.", "error");
      return;
    }

    if (previousRole === 'admin' && newRole !== 'admin') {
      const adminCount = users.filter(u => u.role === 'admin').length;
      if (adminCount <= 1) {
        triggerToast("Action bloquée : impossible de rétrograder le dernier Superadministrateur restant.", "error");
        return;
      }
    }

    try {
      await setDoc(doc(db, 'users', userId), { role: newRole }, { merge: true });
      triggerToast(`Rôle de ${targetUser.name} mis à jour : « ${getRoleLabel(newRole)} ».`, "success");
      audit(
        previousRole === 'pending' ? 'ACTIVATION_COMPTE' : 'CHANGEMENT_ROLE',
        `${targetUser.name} (${targetUser.email || userId}) : ${getRoleLabel(previousRole)} → ${getRoleLabel(newRole)}`,
        { targetUid: userId, targetEmail: targetUser.email || null, previousRole, newRole }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'users/' + userId);
      triggerToast("Erreur lors de la modification du rôle.", "error");
    }
  };

  // Suspendre un compte (24 h, 48 h, définitif) ou lever la suspension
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

    if (!isSuperAdmin && banningUser.role === 'admin') {
      triggerToast("Seul le Superadministrateur peut suspendre un Superadministrateur.", "error");
      return;
    }

    const reasonText = banReason === 'Autre motif' ? customBanReason.trim() : banReason;
    if (!reasonText && banDuration !== 'unban') {
      triggerToast("Veuillez renseigner ou sélectionner le motif de la suspension.", "error");
      return;
    }

    // Le motif libre est le seul champ de texte de la page : on bloque et on trace toute injection.
    if (banDuration !== 'unban' && banReason === 'Autre motif' && await guardThreat(customBanReason, 'Motif de suspension')) {
      return;
    }

    const targetLabel = `${banningUser.name} (${banningUser.email || banningUser.id})`;

    try {
      if (banDuration === 'unban') {
        await setDoc(doc(db, 'users', banningUser.id), {
          bannedUntil: null,
          bannedUntilTs: null,
          bannedPermanently: false,
          banReason: null
        }, { merge: true });
        triggerToast(`La suspension d'accès de ${banningUser.name} a été levée.`, "success");
        audit('LEVEE_SUSPENSION', `Suspension levée pour ${targetLabel}.`, { targetUid: banningUser.id });
      } else {
        // Fin de suspension calculée sur l'heure SERVEUR. `bannedUntilTs` (vrai horodatage) est lu par
        // les règles Firestore ; `bannedUntil` (texte ISO) est conservé pour l'affichage.
        const untilMs = banDuration === '24h' ? serverNow() + 24 * 60 * 60 * 1000
          : banDuration === '48h' ? serverNow() + 48 * 60 * 60 * 1000
          : null;

        await setDoc(doc(db, 'users', banningUser.id), {
          bannedUntil: untilMs ? new Date(untilMs).toISOString() : null,
          bannedUntilTs: untilMs ? Timestamp.fromMillis(untilMs) : null,
          bannedPermanently: banDuration === 'permanent',
          banReason: reasonText
        }, { merge: true });

        const durationText = banDuration === '24h' ? '24 heures' : banDuration === '48h' ? '48 heures' : 'désactivation définitive';
        triggerToast(`Compte de ${banningUser.name} suspendu (${durationText}).`, "success");
        audit('SUSPENSION_COMPTE', `${targetLabel} : ${durationText}. Motif : ${reasonText}`, {
          targetUid: banningUser.id,
          duration: banDuration,
          reason: reasonText
        });
      }

      setBanningUser(null);
      setCustomBanReason('');
      setBanDuration('24h'); // reset to default so next modal doesn't inherit previous selection
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'users/' + banningUser.id);
      triggerToast("Erreur lors de l'application de la suspension.", "error");
    }
  };

  // Supprimer la fiche d'un utilisateur
  const handleDeleteUser = async (userId: string, userName: string) => {
    if (!isSuperAdmin && !isDirection) {
      triggerToast("Seuls le Superadmin et la Direction peuvent supprimer des utilisateurs.", "error");
      return;
    }

    if (userId === currentUser?.uid) {
      triggerToast("Action interdite : vous ne pouvez pas vous supprimer vous-même.", "error");
      return;
    }

    const targetUser = users.find(u => u.id === userId);
    if (targetUser?.role === 'admin' && !isSuperAdmin) {
      triggerToast("Seul le Superadministrateur peut supprimer un Superadministrateur.", "error");
      return;
    }
    if (targetUser?.role === 'admin') {
      const adminCount = users.filter(u => u.role === 'admin').length;
      if (adminCount <= 1) {
        triggerToast("Action bloquée : impossible de supprimer le dernier Superadministrateur restant.", "error");
        return;
      }
    }

    setCustomConfirm({
      message: `Supprimer la fiche de « ${userName} » ? Cette personne perd son accès immédiatement. Si elle se reconnecte un jour, une nouvelle fiche « en attente de validation » sera recréée et il faudra la valider à nouveau.`,
      onConfirm: async () => {
        try {
          await deleteDoc(doc(db, 'users', userId));
          audit(
            'SUPPRESSION_COMPTE',
            `Fiche de ${userName} (${targetUser?.email || userId}, ${targetUser ? getRoleLabel(targetUser.role) : 'rôle inconnu'}) supprimée.`,
            { targetUid: userId, targetEmail: targetUser?.email || null, previousRole: targetUser?.role || null }
          );
          triggerToast(`Fiche de « ${userName} » supprimée.`, "success");
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, 'users/' + userId);
          triggerToast("Erreur lors de la suppression de la fiche.", "error");
        }
      }
    });
  };

  // UI labels mapping
  const getRoleLabel = (role: UserAccount['role']) => {
    switch (role) {
      case 'admin': return 'Superadministrateur';
      case 'direction': return 'Direction Générale';
      case 'responsible': return 'Responsable de chantier SMI';
      case 'secretary': return 'Secrétaire SMI';
      case 'pending': return 'En attente de validation';
      default: return role;
    }
  };

  const getRoleColor = (role: UserAccount['role']) => {
    switch (role) {
      case 'admin': return 'bg-purple-50 text-purple-700 border-purple-200';
      case 'direction': return 'bg-sky-50 text-sky-700 border-sky-200';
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
    if (u.bannedUntil && new Date(u.bannedUntil).getTime() > serverNow()) {
      const remainingHours = Math.ceil((new Date(u.bannedUntil).getTime() - serverNow()) / (60 * 60 * 1000));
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
                  <h3 className="text-sm font-black uppercase tracking-wider text-rose-800 flex items-center gap-1.5"><ShieldAlert className="w-4 h-4" /> Tentative d'intrusion bloquée</h3>
                  <p className="text-[11px] font-bold text-slate-600 mt-1 leading-relaxed">
                    {lastBlockedIncident.actor.name || 'Utilisateur inconnu'} ({lastBlockedIncident.actor.email || 'e-mail inconnu'}) · {new Date(lastBlockedIncident.detectedAt).toLocaleString('fr-FR')}
                    <br />
                    Menace : {Array.from(new Set(lastBlockedIncident.threats.map(t => t.label))).join(' · ')} — champ « {lastBlockedIncident.field} ».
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
          Administration & Sécurité
        </span>
        <h1 className="text-3xl font-black uppercase tracking-wider text-slate-900 mt-1 flex items-center justify-center gap-3">
          <Settings className="w-8 h-8 text-[#b8860b]" />
          Configuration du Système
        </h1>
        <p className="text-xs text-slate-500 font-bold uppercase tracking-wider mt-1.5 border-b border-slate-100 pb-4 text-center">
          Validez les nouveaux comptes, attribuez les rôles et gérez les suspensions d'accès.
        </p>
      </div>

      <div className="max-w-7xl mx-auto">
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className="space-y-6"
            >
              {/* Chiffres clés des comptes */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border-2 border-[#b8860b]/30 hover:border-[#b8860b]/60 transition-all p-5 rounded-2xl shadow-xs flex items-center justify-between">
                  <div>
                    <span className="text-[9px] font-black uppercase text-slate-400 block">Comptes</span>
                    <span className="text-2xl font-black text-slate-900">{users.length}</span>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-xl">
                    <Users className="w-5 h-5 text-slate-500" />
                  </div>
                </div>

                <div className="bg-white border-2 border-[#b8860b]/30 hover:border-[#b8860b]/60 transition-all p-5 rounded-2xl shadow-xs flex items-center justify-between">
                  <div>
                    <span className="text-[9px] font-black uppercase text-slate-400 block">Accès actifs</span>
                    <span className="text-2xl font-black text-emerald-600">
                      {users.filter(u => u.role !== 'pending' && getBanStatus(u).status === 'active').length}
                    </span>
                  </div>
                  <div className="p-3 bg-emerald-50 rounded-xl">
                    <UserCheck className="w-5 h-5 text-emerald-500" />
                  </div>
                </div>

                <div className="bg-white border-2 border-[#b8860b]/30 hover:border-[#b8860b]/60 transition-all p-5 rounded-2xl shadow-xs flex items-center justify-between">
                  <div>
                    <span className="text-[9px] font-black uppercase text-slate-400 block">En attente</span>
                    <span className={`text-2xl font-black ${pendingUsersCount > 0 ? 'text-amber-600' : 'text-slate-400'}`}>
                      {pendingUsersCount}
                    </span>
                  </div>
                  <div className="p-3 bg-amber-50 rounded-xl">
                    <Clock className="w-5 h-5 text-amber-500" />
                  </div>
                </div>

                <div className="bg-white border-2 border-[#b8860b]/30 hover:border-[#b8860b]/60 transition-all p-5 rounded-2xl shadow-xs flex items-center justify-between">
                  <div>
                    <span className="text-[9px] font-black uppercase text-slate-400 block">Suspendus / désactivés</span>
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
                            <th className="py-2 text-center">Secrétaire SMI</th>
                            <th className="py-2 text-center">Resp. de chantier SMI</th>
                            <th className="py-2 text-center">Direction</th>
                            <th className="py-2 text-center">Superadmin</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-semibold text-[11px] text-slate-700">
                          {([
                            ["Saisie terrain (planning, production, rotations, chantiers)", true, true, true, true],
                            ["Tirs ratés : consulter le registre et les rapports (alimentés par la Production)", true, true, true, true],
                            ["Tirs ratés : supprimer une ancienne déclaration (terrain : libre sous 48 h, ensuite sur demande à la Direction)", '≤ 48 h', '≤ 48 h', 'Valide', true],
                            ["Registre de production : désceller un registre scellé (terrain : libre sous 48 h après le premier scellement, ensuite sur demande à la Direction)", '≤ 48 h', '≤ 48 h', 'Valide', true],
                            ["Messages : envoyer à un rôle précis", true, true, true, true],
                            ["Messages : diffuser à tous", false, false, true, true],
                            ["Clôturer un mois", true, true, true, true],
                            ["Approuver : déverrouillage du planning, suppression d'un tir raté > 48 h, descellement d'un registre > 48 h, réouverture d'un mois", false, false, true, true],
                            ["Gérer les comptes, les rôles et les suspensions (la Direction ne touche pas aux comptes Superadmin)", false, false, true, true],
                            ["Espace Directeur Technique et journal d'audit", false, false, true, true],
                            ["Page Administration", false, false, false, true],
                          ] as [string, boolean | string, boolean | string, boolean | string, boolean | string][]).map(([label, ...cells]) => (
                            <tr key={label} className="hover:bg-white/50">
                              <td className="py-2.5 font-bold">{label}</td>
                              {cells.map((ok, i) => typeof ok === 'string' ? (
                                <td key={i} className="py-2.5 text-center text-[10px] font-black text-amber-700 whitespace-nowrap">{ok}</td>
                              ) : (
                                <td key={i} className={`py-2.5 text-center ${ok ? 'text-emerald-600' : 'text-slate-300'}`}>{ok ? <Check className="w-4 h-4 mx-auto" /> : '—'}</td>
                              ))}
                            </tr>
                          ))}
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
                  <div className="mx-6 my-4 p-4 bg-amber-50 border border-amber-300 rounded-xl flex items-start gap-3">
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
                          // Un compte en attente n'a aucun accès : on ne l'affiche pas « Actif ».
                          const accessBadge = u.role === 'pending' && banState.status === 'active'
                            ? { label: 'Aucun accès (en attente)', color: 'bg-amber-50 text-amber-700 border-amber-200' }
                            : banState;

                          return (
                            <tr key={u.id} className="hover:bg-slate-50/40 transition-all">
                              {/* Name and Email */}
                              <td className="py-4 px-6 min-w-[15rem]">
                                <div className="flex items-center gap-3">
                                  <div className="w-9 h-9 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center font-black uppercase text-slate-600 text-xs shrink-0 shadow-2xs">
                                    {u.name?.charAt(0) || u.email?.charAt(0) || '?'}
                                  </div>
                                  <div className="flex flex-col">
                                    <span className="font-bold text-slate-900 flex items-center gap-1.5">
                                      {u.name || 'Utilisateur'}
                                      {isSelf && (
                                        <span className="text-[8px] font-black uppercase px-1.5 py-0.2 bg-slate-900 text-[#ffd700] rounded-sm tracking-wide">
                                          Moi
                                        </span>
                                      )}
                                    </span>
                                    <span className="text-[10px] text-slate-400 font-semibold">{u.email || 'Aucun e-mail'}</span>
                                    
                                    {/* Présence réelle (signal envoyé par l'application, heure serveur) */}
                                    {u.role !== 'pending' && (() => {
                                      const presence = getUserPresenceStatus(u.id);
                                      const never = presence.lastActiveRelative === 'Aucune activité enregistrée';
                                      return (
                                        <div className="flex items-center gap-1.5 mt-1.5 flex-wrap" title={`Dernière activité : ${presence.lastActiveExact}`}>
                                          <span className={`w-2 h-2 rounded-full shrink-0 ${presence.isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300'}`} />
                                          <span className={`text-[9px] font-black uppercase tracking-wide whitespace-nowrap ${presence.isOnline ? 'text-emerald-600' : 'text-slate-400'}`}>
                                            {presence.isOnline ? 'En ligne' : never ? presence.lastActiveRelative : `Hors ligne · ${presence.lastActiveRelative}`}
                                          </span>
                                          {presence.pageLabel && (
                                            <span className="text-[9px] font-semibold text-slate-400">· {presence.pageLabel}</span>
                                          )}
                                        </div>
                                      );
                                    })()}
                                  </div>
                                </div>
                              </td>

                              {/* Role Selector or Badge */}
                              <td className="py-4 px-6">
                                {hasManagementAccess && !isSelf && (isSuperAdmin || u.role !== 'admin') ? (
                                  <select
                                    value={u.role}
                                    onChange={(e) => handleUpdateRole(u.id, e.target.value as UserAccount['role'])}
                                    className={`border rounded-lg px-2.5 py-1.5 text-xs font-black uppercase focus:outline-none cursor-pointer ${getRoleColor(u.role)}`}
                                  >
                                    <option value="pending">En attente de validation</option>
                                    <option value="secretary">Secrétaire SMI</option>
                                    <option value="responsible">Responsable de chantier SMI</option>
                                    <option value="direction">Direction Générale</option>
                                    {isSuperAdmin && <option value="admin">Superadministrateur</option>}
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
                                  <span className={`px-2.5 py-1 border rounded-lg text-[9px] font-black uppercase w-fit tracking-wider ${accessBadge.color}`}>
                                    {accessBadge.label}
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

                                  {/* Supprimer la fiche (Superadmin et Direction) */}
                                  {(isSuperAdmin || isDirection) && (
                                    <button
                                      onClick={() => handleDeleteUser(u.id, u.name)}
                                      disabled={isSelf}
                                      className={`p-2 rounded-xl border transition-all ${
                                        isSelf 
                                          ? 'bg-slate-50 border-slate-100 text-slate-300 cursor-not-allowed'
                                          : 'bg-rose-50 border-rose-200 text-rose-600 hover:bg-rose-100'
                                      }`}
                                      title="Supprimer la fiche (retire l'accès)"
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
