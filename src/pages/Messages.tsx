import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useSite } from '../contexts/SiteContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { 
  collection, 
  addDoc, 
  updateDoc, 
  doc, 
  onSnapshot, 
  query, 
  orderBy,
  arrayUnion
} from 'firebase/firestore';
import { 
  Mail, 
  Send, 
  Inbox, 
  Clock, 
  AlertCircle, 
  CheckCircle2, 
  User, 
  ChevronRight, 
  Search, 
  RefreshCw, 
  EyeOff, 
  Eye,
  MessageSquare,
  Shield,
  MousePointer,
  Sparkles,
  Zap,
  MapPin,
  TrendingUp,
  AlertTriangle,
  Layers,
  ArrowRight,
  Filter,
  Check,
  FileText,
  Wrench,
  Users,
  Archive,
  Fuel,
  Star,
  Trash2,
  Paperclip,
  Maximize2,
  Cpu,
  Minimize2,
  X,
  ChevronLeft,
  CornerUpLeft,
  Calendar,
  Printer,
  SlidersHorizontal,
  Download,
  FileSpreadsheet,
  CheckCheck,
  ExternalLink,
  MessageSquarePlus,
  Tag,
  CircleDot,
  CheckCircle,
  HelpCircle,
  HardHat
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { format, formatDistanceToNow } from 'date-fns';
import { fr } from 'date-fns/locale';
import bannerExcellenceImg from '../assets/images/Banner excellence.jpg';

interface MessageAttachment {
  name: string;
  size: number;
  type: string;
  dataUrl: string;
}

interface MessageComment {
  id: string;
  senderName: string;
  senderEmail: string;
  senderRole: string;
  text: string;
  createdAt: string;
}

interface ReadReceipt {
  userEmail: string;
  userName: string;
  userRole: string;
  readAt: string;
  delaySeconds: number;
  response?: string;
  complianceCertified?: boolean;
  deletedDrafts?: string[];
  totalKeystrokes?: number;
  lastActiveDraft?: string;
  telemetryUpdates?: number;
  finalizedAt?: string;
}

interface SystemMessage {
  id: string;
  title: string;
  body: string;
  senderEmail: string;
  senderName: string;
  createdAt: any; // Firestore Timestamp or string
  targetRole: string; // 'all' | 'chief' | 'responsible' | 'operator' | 'direction' | 'direction_technique' | 'secretary'
  targetUserEmail?: string;
  targetChantier?: string; // site name or ID
  targetShift?: 'all' | 'P1' | 'P2' | 'P3';
  targetSector?: string; // 'all' | 'Imiter 1' | 'Imiter 2' | 'Imiter Est' | 'Bure' | 'Laverie'
  category?: string; // 'exploitation' | 'urgence' | 'logistique' | 'maintenance' | 'securite' | 'rh' | 'magasin' | 'carburant'
  urgency: 'low' | 'medium' | 'critical';
  status?: 'active' | 'in_progress' | 'closed';
  attachments?: MessageAttachment[];
  comments?: MessageComment[];
  reads?: { [email: string]: ReadReceipt };
  archivedBy?: string[];
}

// Preset quick answers for field teams
const QUICK_FIELD_REPLIES = [
  {
    label: "🟢 Bien reçu - En cours d'application",
    text: "Directive bien reçue. Consignes transmises aux équipes de quart et application immédiate sur le chantier.",
    certified: true
  },
  {
    label: "🟡 Difficulté technique / Arbitrage requis",
    text: "Directive reçue. Une contrainte technique est constatée sur le front de taille ; demande d'arbitrage de la direction.",
    certified: false
  },
  {
    label: "🔴 Risque sécurité - Arrêt préventif",
    text: "Alerte sécurité prise en compte. Procédure d'arrêt d'urgence et évacuation préventive activée immédiatement.",
    certified: true
  },
  {
    label: "⚡ Équipements & Effectifs opérationnels",
    text: "Point de situation : machines et effectifs conformes aux objectifs assignés pour le poste en cours.",
    certified: true
  }
];

// Extended high-fidelity preset templates for Excellence SMI
const DIRECTIVE_PRESETS = [
  {
    id: 'arr_urg_travaux',
    title: "🚨 ÉCO-RÉAL : Écarts critiques Planifié vs Réalisé (Action d'Urgence)",
    body: "Les écarts récents constatés entre le planifié et le réalisé ne témoignent pas d'un engagement suffisant sur l'avancement des travaux. Veuillez soumettre immédiatement un plan d'action d'urgence pour rattraper ce retard de production, et consigner les explications techniques requises.",
    urgency: 'critical' as const,
    category: 'exploitation',
    targetRole: 'responsible',
    targetShift: 'all' as const,
    targetSector: 'all',
    label: "🚨 Écarts Planifié / Réalisé"
  },
  {
    id: 'cons_expl',
    title: "📋 Consigne d'Exploitation : Objectifs du Poste",
    body: "Pour le poste en cours, l'objectif de traitement est fixé à 850 tonnes. Veuillez ajuster le débit d'injection des réactifs chimiques et veiller au maintien des pressions hydrauliques nominales sur les broyeurs secondaires.",
    urgency: 'medium' as const,
    category: 'exploitation',
    targetRole: 'responsible',
    targetShift: 'all' as const,
    targetSector: 'all',
    label: "📋 Objectifs du Poste"
  },
  {
    id: 'maint_prev',
    title: "🔧 Maintenance Préventive : Filtre-Presse & Tambours",
    body: "Intervention programmée sur le filtre-presse de la laverie aujourd'hui. Les responsables de chantiers doivent coordonner l'arrêt temporaire de l'alimentation avec l'équipe technique pour éviter tout engorgement des circuits.",
    urgency: 'medium' as const,
    category: 'maintenance',
    targetRole: 'responsible',
    targetShift: 'P1' as const,
    targetSector: 'Laverie',
    label: "🔧 Maintenance Filtre-Presse"
  },
  {
    id: 'alerte_meteo',
    title: "⚠️ Alerte Sécurité HSE : Risque d'Inondation / Orages violents",
    body: "Bulletins météo reçus. Risques d'orages violents sur le secteur minier. Consignes : évacuation préventive des galeries basses, sécurisation des pompes de drainage de fond et contrôle immédiat des raccordements électriques extérieurs.",
    urgency: 'critical' as const,
    category: 'securite',
    targetRole: 'all',
    targetShift: 'all' as const,
    targetSector: 'all',
    label: "⚠️ Sécurité Météo & HSE"
  },
  {
    id: 'coordination_rh',
    title: "👥 Coordination RH : Validation d'Effectif & Pompistes",
    body: "Il a été constaté un manque d'équipiers qualifiés sur certains postes de nuit. Les responsables de chantier doivent valider l'appel de renforts RH avant le début du poste et s'assurer de la présence systématique des pompistes de garde.",
    urgency: 'medium' as const,
    category: 'rh',
    targetRole: 'responsible',
    targetShift: 'P3' as const,
    targetSector: 'all',
    label: "👥 Présence Équipes RH"
  },
  {
    id: 'magasin_stock',
    title: "📦 Espace Magasinier : Alerte Stock Critique Pièces d'usure",
    body: "Alerte de l'espace magasinier concernant des pièces d'usure critiques pour les treuils d'extraction. Veuillez coordonner avec l'équipe de maintenance pour optimiser l'utilisation des stocks restants et éviter tout arrêt intempestif.",
    urgency: 'medium' as const,
    category: 'magasin',
    targetRole: 'responsible',
    targetShift: 'all' as const,
    targetSector: 'all',
    label: "📦 Stock Pièces Magasin"
  },
  {
    id: 'carburant_cons',
    title: "⛽ Carburants & Lubrifiants : Écarts de Consommation Chargeuses",
    body: "Des anomalies notables de consommation de gasoil ont été détectées sur les chargeuses LHD. Merci de vérifier immédiatement la conformité des jauges de ravitaillement et de consigner les volumes précis dans le registre.",
    urgency: 'low' as const,
    category: 'carburant',
    targetRole: 'responsible',
    targetShift: 'all' as const,
    targetSector: 'all',
    label: "⛽ Consommation Gasoil"
  }
];

export const Messages: React.FC = () => {
  const { user, profile } = useAuth();
  const { siteConfig } = useSite();
  const [messages, setMessages] = useState<SystemMessage[]>([]);
  const [loading, setLoading] = useState(true);
  
  const siteDisplayName = siteConfig?.name || 'SMI - Imiter';

  // Navigation states (Gmail-style folders and labels)
  const [activeFolder, setActiveFolder] = useState<'inbox' | 'sent' | 'archive'>('inbox');
  const [activeLabelFilter, setActiveLabelFilter] = useState<string | null>(null);
  const [activeStatusFilter, setActiveStatusFilter] = useState<string | null>(null);
  const [activeShiftFilter, setActiveShiftFilter] = useState<string | null>(null);
  const [activeSectorFilter, setActiveSectorFilter] = useState<string | null>(null);
  const [selectedMessage, setSelectedMessage] = useState<SystemMessage | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest' | 'critical_first' | 'unread_first'>('newest');
  
  // Audit Modal state
  const [isAuditModalOpen, setIsAuditModalOpen] = useState(false);

  // Gmail Compose window state
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [isComposeMaximized, setIsComposeMaximized] = useState(false);
  
  // Form fields for composing
  const [composeTitle, setComposeTitle] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeTargetRole, setComposeTargetRole] = useState('responsible');
  const [composeTargetEmail, setComposeTargetEmail] = useState('');
  const [composeTargetShift, setComposeTargetShift] = useState<'all' | 'P1' | 'P2' | 'P3'>('all');
  const [composeTargetSector, setComposeTargetSector] = useState('all');
  const [composeUrgency, setComposeUrgency] = useState<'low' | 'medium' | 'critical'>('medium');
  const [composeCategory, setComposeCategory] = useState('exploitation');
  const [composeChantier, setComposeChantier] = useState(siteDisplayName);
  const [composeAttachments, setComposeAttachments] = useState<MessageAttachment[]>([]);
  const [sending, setSending] = useState(false);
  const [composeSuccess, setComposeSuccess] = useState(false);

  // Reply states
  const [replyText, setReplyText] = useState('');
  const [complianceCertified, setComplianceCertified] = useState(false);
  const prevReplyTextRef = useRef('');
  const [deletedDrafts, setDeletedDrafts] = useState<string[]>([]);
  const [keystrokeCount, setKeystrokeCount] = useState(0);
  const [replying, setReplying] = useState(false);
  const [refreshSpin, setRefreshSpin] = useState(false);

  // Follow-up comment / Thread state
  const [newCommentText, setNewCommentText] = useState('');
  const [commenting, setCommenting] = useState(false);

  // Intelligent recipient detection
  const [registeredUsers, setRegisteredUsers] = useState<any[]>([]);
  const [personnelList, setPersonnelList] = useState<any[]>([]);
  const [selectedRecipientId, setSelectedRecipientId] = useState<string>('');

  const isAdminOrDirection = 
    profile?.role === 'admin' || 
    profile?.role === 'direction' || 
    profile?.role === 'direction_technique' || 
    profile?.role === 'manager';

  // Helper for normalising email keys
  const getEmailKey = (email?: string | null) => {
    if (!email) return '';
    return email.toLowerCase().trim().replace(/\./g, '_');
  };

  // Keep composeChantier synced with active site
  useEffect(() => {
    if (siteDisplayName) {
      setComposeChantier(siteDisplayName);
    }
  }, [siteDisplayName]);

  // Load messages in real-time
  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'system_messages'), orderBy('createdAt', 'desc'));
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const msgs: SystemMessage[] = [];
      snapshot.forEach((doc) => {
        msgs.push({ id: doc.id, ...doc.data() } as SystemMessage);
      });
      setMessages(msgs);
      setLoading(false);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'system_messages');
    });

    return () => unsubscribe();
  }, [user]);

  // Load registered users and personnel in real-time
  useEffect(() => {
    if (!user) return;
    const unsubUsers = onSnapshot(collection(db, 'users'), (snap) => {
      const list: any[] = [];
      snap.forEach((doc) => {
        list.push({ id: doc.id, ...doc.data() });
      });
      setRegisteredUsers(list);
    }, (err) => {
      console.warn("Error fetching registered users in real-time:", err);
    });

    const unsubPersonnel = onSnapshot(collection(db, 'personnel'), (snap) => {
      const list: any[] = [];
      snap.forEach((doc) => {
        list.push({ id: doc.id, ...doc.data() });
      });
      setPersonnelList(list);
    }, (err) => {
      console.warn("Error fetching personnel list in real-time:", err);
    });

    return () => {
      unsubUsers();
      unsubPersonnel();
    };
  }, [user]);

  const findRegisteredUserForPersonnel = (p: any) => {
    if (!p) return null;
    const pFullName = `${p.prenom || ''} ${p.nom || ''}`.toLowerCase().trim();
    const pFullNameReverse = `${p.nom || ''} ${p.prenom || ''}`.toLowerCase().trim();
    
    return registeredUsers.find((u: any) => {
      if (p.email && u.email && p.email.toLowerCase().trim() === u.email.toLowerCase().trim()) {
        return true;
      }
      const uName = (u.name || `${u.prenom || ''} ${u.nom || ''}`).toLowerCase().trim();
      return uName.includes(pFullName) || 
             uName.includes(pFullNameReverse) || 
             pFullName.includes(uName) || 
             pFullNameReverse.includes(uName);
    });
  };

  const getSelectableRecipients = () => {
    let matchingPersonnel = personnelList;
    let targetRole = composeTargetRole;

    if (composeTargetRole === 'responsible') {
      matchingPersonnel = personnelList.filter(p => p.fonction === 'RESPONSABLE_CHANTIER' || p.fonction === 'RESPONSABLE');
    } else if (composeTargetRole === 'secretary') {
      matchingPersonnel = personnelList.filter(p => p.fonction === 'SECRETAIRE_CHANTIER' || p.fonction === 'SECRETAIRE');
    } else if (composeTargetRole === 'chief') {
      matchingPersonnel = personnelList.filter(p => p.fonction === 'CHEF_POSTE' || p.fonction === 'CHEF_SECTEUR' || p.fonction === 'CHEF');
    } else if (composeTargetRole === 'direction_technique') {
      matchingPersonnel = personnelList.filter(p => p.fonction === 'DIRECTEUR_TECHNIQUE' || p.fonction === 'DIRECTION');
    }

    // 1. Map personnel to registered accounts
    const list = matchingPersonnel.map(p => {
      const regUser = findRegisteredUserForPersonnel(p);
      return {
        id: p.id,
        name: `${p.prenom || ''} ${p.nom || ''}`.trim() || 'Agent de terrain',
        email: regUser?.email || p.email || '',
        isRegistered: !!regUser,
        role: regUser?.role || p.fonction || '',
        source: 'personnel'
      };
    });

    // 2. Add registered users who match the role but might not be in the personnel list
    registeredUsers.forEach(u => {
      const matchRole = composeTargetRole === 'all' || 
                        u.role === targetRole || 
                        (composeTargetRole === 'direction_technique' && (u.role === 'direction_technique' || u.role === 'direction'));

      if (matchRole) {
        const alreadyIncluded = list.some(item => {
          if (item.email && u.email && item.email.toLowerCase().trim() === u.email.toLowerCase().trim()) return true;
          const uName = (u.name || `${u.prenom || ''} ${u.nom || ''}`).toLowerCase().trim();
          return item.name.toLowerCase().trim().includes(uName) || uName.includes(item.name.toLowerCase().trim());
        });
        if (!alreadyIncluded) {
          list.push({
            id: u.id,
            name: u.name || `${u.prenom || ''} ${u.nom || ''}`.trim() || 'Utilisateur enregistré',
            email: u.email || '',
            isRegistered: true,
            role: u.role || '',
            source: 'users'
          });
        }
      }
    });

    return list;
  };

  const handleRecipientSelect = (recipientId: string) => {
    setSelectedRecipientId(recipientId);
    const recipients = getSelectableRecipients();
    const selected = recipients.find(r => r.id === recipientId);
    if (selected) {
      setComposeTargetEmail(selected.email || '');
    } else {
      setComposeTargetEmail('');
    }
  };

  const handleToggleArchive = async (msg: SystemMessage) => {
    if (!user?.email) return;
    try {
      const msgRef = doc(db, 'system_messages', msg.id);
      const currentArchived = msg.archivedBy || [];
      const email = user.email.toLowerCase().trim();
      
      let updatedArchived: string[] = [];
      if (currentArchived.some(e => e.toLowerCase().trim() === email)) {
        updatedArchived = currentArchived.filter(e => e.toLowerCase().trim() !== email);
      } else {
        updatedArchived = [...currentArchived, email];
      }

      await updateDoc(msgRef, {
        archivedBy: updatedArchived
      });

      setSelectedMessage((prev) => {
        if (!prev) return null;
        return { ...prev, archivedBy: updatedArchived };
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `system_messages/${msg.id}`);
    }
  };

  const handleUpdateStatus = async (msgId: string, newStatus: 'active' | 'in_progress' | 'closed') => {
    try {
      const msgRef = doc(db, 'system_messages', msgId);
      await updateDoc(msgRef, { status: newStatus });
      setSelectedMessage((prev) => {
        if (!prev || prev.id !== msgId) return prev;
        return { ...prev, status: newStatus };
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `system_messages/${msgId}`);
    }
  };

  const handleAddComment = async () => {
    if (!selectedMessage || !newCommentText.trim() || !user) return;
    setCommenting(true);
    try {
      const msgRef = doc(db, 'system_messages', selectedMessage.id);
      const newComment: MessageComment = {
        id: `com_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
        senderName: profile?.nom ? `${profile.prenom || ''} ${profile.nom}`.trim() : user.displayName || 'Intervenant SMI',
        senderEmail: user.email || '',
        senderRole: profile?.role || 'operator',
        text: newCommentText.trim(),
        createdAt: new Date().toISOString()
      };

      await updateDoc(msgRef, {
        comments: arrayUnion(newComment)
      });

      setSelectedMessage((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          comments: [...(prev.comments || []), newComment]
        };
      });

      setNewCommentText('');
      setCommenting(false);
    } catch (err) {
      setCommenting(false);
      handleFirestoreError(err, OperationType.UPDATE, `system_messages/${selectedMessage.id}`);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    Array.from(files).forEach((file: File) => {
      if (file.size > 850 * 1024) {
        alert(`Le fichier ${file.name} dépasse la taille limite de 850 Ko pour les fiches techniques.`);
        return;
      }

      const reader = new FileReader();
      reader.onload = (event) => {
        const dataUrl = event.target?.result as string;
        if (dataUrl) {
          setComposeAttachments((prev) => [
            ...prev,
            {
              name: file.name,
              size: file.size,
              type: file.type || 'application/octet-stream',
              dataUrl
            }
          ]);
        }
      };
      reader.readAsDataURL(file);
    });

    e.target.value = '';
  };

  const removeAttachment = (index: number) => {
    setComposeAttachments((prev) => prev.filter((_, i) => i !== index));
  };

  const getCategoryDetails = (cat?: string) => {
    switch (cat) {
      case 'exploitation':
        return { label: 'Exploitation / Travaux', bg: 'bg-blue-50 text-blue-700 border-blue-100', icon: <Cpu className="w-3.5 h-3.5 text-blue-600" /> };
      case 'urgence':
        return { label: 'Arrêt d\'Urgence', bg: 'bg-red-50 text-red-700 border-red-100', icon: <AlertCircle className="w-3.5 h-3.5 text-red-600" /> };
      case 'maintenance':
        return { label: 'Maintenance', bg: 'bg-amber-50 text-amber-700 border-amber-100', icon: <Wrench className="w-3.5 h-3.5 text-amber-600" /> };
      case 'securite':
        return { label: 'Sécurité / HSE', bg: 'bg-emerald-50 text-emerald-700 border-emerald-100', icon: <Shield className="w-3.5 h-3.5 text-emerald-600" /> };
      case 'rh':
        return { label: 'Ressources Humaines', bg: 'bg-purple-50 text-purple-700 border-purple-100', icon: <Users className="w-3.5 h-3.5 text-purple-600" /> };
      case 'magasin':
        return { label: 'Espace Magasin', bg: 'bg-indigo-50 text-indigo-700 border-indigo-100', icon: <Archive className="w-3.5 h-3.5 text-indigo-600" /> };
      case 'carburant':
        return { label: 'Carburants & Lubrifiants', bg: 'bg-orange-50 text-orange-700 border-orange-100', icon: <Fuel className="w-3.5 h-3.5 text-orange-600" /> };
      default:
        return { label: 'Note Générale', bg: 'bg-gray-50 text-gray-700 border-gray-100', icon: <FileText className="w-3.5 h-3.5 text-gray-600" /> };
    }
  };

  const getStatusDetails = (status?: string) => {
    switch (status) {
      case 'in_progress':
        return { label: 'En cours de traitement', bg: 'bg-amber-100 text-amber-800 border-amber-200', dot: 'bg-amber-500' };
      case 'closed':
        return { label: 'Directive Clôturée', bg: 'bg-emerald-100 text-emerald-800 border-emerald-200', dot: 'bg-emerald-500' };
      case 'active':
      default:
        return { label: 'Active / En attente', bg: 'bg-rose-100 text-rose-800 border-rose-200', dot: 'bg-rose-500' };
    }
  };

  // Filter messages based on active folders, search query, labels, status, shift and sector
  const filteredMessages = useMemo(() => {
    const userEmailNorm = user?.email?.toLowerCase().trim() || '';
    const userEmailKey = getEmailKey(user?.email);

    return messages
      .filter((msg) => {
        // 1. Folder filter
        if (activeFolder === 'sent') {
          if (msg.senderEmail?.toLowerCase().trim() !== userEmailNorm) return false;
        } else {
          // For Inbox & Archive: must be a target of the message
          const isTargetEmail = msg.targetUserEmail && msg.targetUserEmail.toLowerCase().trim() === userEmailNorm;
          const isTargetRole = 
            msg.targetRole === 'all' || 
            msg.targetRole === profile?.role || 
            profile?.role === 'admin' || 
            profile?.role === 'direction' ||
            profile?.role === 'direction_technique';
          
          const isTarget = isTargetEmail || (!msg.targetUserEmail && isTargetRole);
          if (!isTarget) return false;

          const archivedList = (msg.archivedBy || []).map(e => e.toLowerCase().trim());
          const isArchivedByUser = archivedList.includes(userEmailNorm);

          if (activeFolder === 'archive') {
            if (!isArchivedByUser) return false;
          } else { // activeFolder === 'inbox'
            if (isArchivedByUser) return false;
          }
        }

        // 2. Label filter
        if (activeLabelFilter) {
          if (msg.category !== activeLabelFilter) return false;
        }

        // 3. Status filter
        if (activeStatusFilter) {
          const currentStatus = msg.status || 'active';
          if (currentStatus !== activeStatusFilter) return false;
        }

        // 4. Shift filter
        if (activeShiftFilter) {
          if (msg.targetShift && msg.targetShift !== 'all' && msg.targetShift !== activeShiftFilter) return false;
        }

        // 5. Sector filter
        if (activeSectorFilter) {
          if (msg.targetSector && msg.targetSector !== 'all' && msg.targetSector !== activeSectorFilter) return false;
        }

        // 6. Search query filter
        if (searchQuery.trim()) {
          const queryLower = searchQuery.toLowerCase().trim();
          const catLabel = getCategoryDetails(msg.category).label.toLowerCase();
          const roleStr = (msg.targetRole || '').toLowerCase();
          const chantierStr = (msg.targetChantier || '').toLowerCase();
          const sectorStr = (msg.targetSector || '').toLowerCase();
          const shiftStr = (msg.targetShift || '').toLowerCase();

          const matches = 
            msg.title.toLowerCase().includes(queryLower) ||
            msg.body.toLowerCase().includes(queryLower) ||
            msg.senderName.toLowerCase().includes(queryLower) ||
            catLabel.includes(queryLower) ||
            roleStr.includes(queryLower) ||
            chantierStr.includes(queryLower) ||
            sectorStr.includes(queryLower) ||
            shiftStr.includes(queryLower);

          if (!matches) return false;
        }

        return true;
      })
      .sort((a, b) => {
        const timeA = a.createdAt?.seconds ? a.createdAt.seconds * 1000 : new Date(a.createdAt || 0).getTime();
        const timeB = b.createdAt?.seconds ? b.createdAt.seconds * 1000 : new Date(b.createdAt || 0).getTime();
        
        if (sortOrder === 'oldest') {
          return timeA - timeB;
        }
        if (sortOrder === 'critical_first') {
          const urgencyWeight = { critical: 3, medium: 2, low: 1 };
          const weightA = urgencyWeight[a.urgency] || 0;
          const weightB = urgencyWeight[b.urgency] || 0;
          if (weightA !== weightB) return weightB - weightA;
          return timeB - timeA;
        }
        if (sortOrder === 'unread_first') {
          const isReadA = !!(a.reads && (a.reads[userEmailKey] || a.reads[user?.email?.replace(/\./g, '_') || '']));
          const isReadB = !!(b.reads && (b.reads[userEmailKey] || b.reads[user?.email?.replace(/\./g, '_') || '']));
          if (isReadA !== isReadB) return isReadA ? 1 : -1;
          return timeB - timeA;
        }
        // Default 'newest'
        return timeB - timeA;
      });
  }, [messages, activeFolder, activeLabelFilter, activeStatusFilter, activeShiftFilter, activeSectorFilter, searchQuery, sortOrder, user, profile]);

  // Calculate stats for folders & labels
  const userEmailNorm = user?.email?.toLowerCase().trim() || '';
  const userEmailKey = getEmailKey(user?.email);

  const archiveMessagesCount = messages.filter((msg) => {
    const isTargetEmail = msg.targetUserEmail && msg.targetUserEmail.toLowerCase().trim() === userEmailNorm;
    const isTargetRole = msg.targetRole === 'all' || msg.targetRole === profile?.role || profile?.role === 'admin' || profile?.role === 'direction' || profile?.role === 'direction_technique';
    const isTarget = isTargetEmail || (!msg.targetUserEmail && isTargetRole);
    if (!isTarget) return false;

    const archivedList = (msg.archivedBy || []).map(e => e.toLowerCase().trim());
    return archivedList.includes(userEmailNorm);
  }).length;

  const sentMessagesCount = messages.filter((msg) => msg.senderEmail?.toLowerCase().trim() === userEmailNorm).length;

  const unreadCount = messages.filter((msg) => {
    const isTargetEmail = msg.targetUserEmail && msg.targetUserEmail.toLowerCase().trim() === userEmailNorm;
    const isTargetRole = msg.targetRole === 'all' || msg.targetRole === profile?.role || profile?.role === 'admin' || profile?.role === 'direction' || profile?.role === 'direction_technique';
    const isTarget = isTargetEmail || (!msg.targetUserEmail && isTargetRole);
    if (!isTarget) return false;

    const archivedList = (msg.archivedBy || []).map(e => e.toLowerCase().trim());
    if (archivedList.includes(userEmailNorm)) return false;

    const isRead = msg.reads && (msg.reads[userEmailKey] || msg.reads[user?.email?.replace(/\./g, '_') || '']);
    return !isRead;
  }).length;

  const getLabelCount = (labelKey: string) => {
    return messages.filter((msg) => {
      if (msg.category !== labelKey) return false;
      if (activeFolder === 'sent') {
        return msg.senderEmail?.toLowerCase().trim() === userEmailNorm;
      } else {
        const isTargetEmail = msg.targetUserEmail && msg.targetUserEmail.toLowerCase().trim() === userEmailNorm;
        const isTargetRole = msg.targetRole === 'all' || msg.targetRole === profile?.role || profile?.role === 'admin' || profile?.role === 'direction' || profile?.role === 'direction_technique';
        const isTarget = isTargetEmail || (!msg.targetUserEmail && isTargetRole);
        if (!isTarget) return false;

        const archivedList = (msg.archivedBy || []).map(e => e.toLowerCase().trim());
        if (activeFolder === 'archive') {
          return archivedList.includes(userEmailNorm);
        } else {
          return !archivedList.includes(userEmailNorm);
        }
      }
    }).length;
  };

  // Track draft keystrokes & detect deleted draft parts
  useEffect(() => {
    if (!selectedMessage) return;
    
    const prev = prevReplyTextRef.current;
    if (replyText === prev) return;

    setKeystrokeCount((c) => c + 1);

    if (prev.length > replyText.length) {
      const diffLength = prev.length - replyText.length;
      let deletedPart = '';
      if (prev.startsWith(replyText)) {
        deletedPart = prev.substring(replyText.length);
      } else if (prev.endsWith(replyText)) {
        deletedPart = prev.substring(0, diffLength);
      } else {
        let firstDiff = 0;
        while (firstDiff < replyText.length && prev[firstDiff] === replyText[firstDiff]) {
          firstDiff++;
        }
        deletedPart = prev.substring(firstDiff, firstDiff + diffLength);
      }

      const trimmed = deletedPart.trim();
      if (trimmed.length > 2) {
        setDeletedDrafts((prevList) => {
          if (!prevList.includes(trimmed)) {
            return [...prevList, trimmed];
          }
          return prevList;
        });
      }
    }

    prevReplyTextRef.current = replyText;

    const emailKey = getEmailKey(user?.email);
    const delayTimer = setTimeout(() => {
      const hasResponseSaved = selectedMessage.reads?.[emailKey]?.response;
      if (!hasResponseSaved && emailKey) {
        const msgRef = doc(db, 'system_messages', selectedMessage.id);
        const readAt = selectedMessage.reads?.[emailKey]?.readAt || new Date().toISOString();
        const delaySeconds = selectedMessage.reads?.[emailKey]?.delaySeconds || 0;

        updateDoc(msgRef, {
          [`reads.${emailKey}`]: {
            userEmail: user?.email || '',
            userName: profile?.nom ? `${profile.prenom || ''} ${profile.nom}`.trim() : user?.displayName || 'Utilisateur',
            userRole: profile?.role || 'operator',
            readAt,
            delaySeconds,
            lastActiveDraft: replyText,
            deletedDrafts: deletedDrafts,
            totalKeystrokes: keystrokeCount + 1,
            telemetryUpdates: (selectedMessage.reads?.[emailKey]?.telemetryUpdates || 0) + 1
          }
        }).catch((err) => console.warn("Live telemetry sync ignored: ", err));
      }
    }, 1500);

    return () => clearTimeout(delayTimer);
  }, [replyText, selectedMessage]);

  const handleSelectMessage = async (msg: SystemMessage) => {
    setSelectedMessage(msg);
    setReplyText('');
    setComplianceCertified(false);
    prevReplyTextRef.current = '';
    setDeletedDrafts([]);
    setKeystrokeCount(0);

    const emailKey = getEmailKey(user?.email);
    const alreadyRead = msg.reads && (msg.reads[emailKey] || msg.reads[user?.email?.replace(/\./g, '_') || '']);

    if (!alreadyRead && emailKey) {
      try {
        const msgRef = doc(db, 'system_messages', msg.id);
        const now = new Date();
        
        let delaySecs = 0;
        if (msg.createdAt) {
          const createdTime = msg.createdAt.seconds 
            ? new Date(msg.createdAt.seconds * 1000) 
            : new Date(msg.createdAt);
          delaySecs = Math.max(0, Math.floor((now.getTime() - createdTime.getTime()) / 1000));
        }

        const readRecord: ReadReceipt = {
          userEmail: user?.email || '',
          userName: profile?.nom ? `${profile.prenom || ''} ${profile.nom}`.trim() : user?.displayName || 'Utilisateur',
          userRole: profile?.role || 'operator',
          readAt: now.toISOString(),
          delaySeconds: delaySecs,
          deletedDrafts: [],
          totalKeystrokes: 0,
          lastActiveDraft: ''
        };

        await updateDoc(msgRef, {
          [`reads.${emailKey}`]: readRecord
        });
      } catch (err) {
        console.error("Error setting read status:", err);
      }
    }
  };

  const handleSendReply = async () => {
    if (!selectedMessage || !replyText.trim()) return;
    setReplying(true);

    try {
      const emailKey = getEmailKey(user?.email);
      const msgRef = doc(db, 'system_messages', selectedMessage.id);

      await updateDoc(msgRef, {
        [`reads.${emailKey}.response`]: replyText.trim(),
        [`reads.${emailKey}.complianceCertified`]: complianceCertified,
        [`reads.${emailKey}.deletedDrafts`]: deletedDrafts,
        [`reads.${emailKey}.totalKeystrokes`]: keystrokeCount,
        [`reads.${emailKey}.finalizedAt`]: new Date().toISOString(),
        status: selectedMessage.status === 'closed' ? 'closed' : 'in_progress'
      });

      setReplyText('');
      setReplying(false);
      
      setSelectedMessage((prev) => {
        if (!prev) return null;
        const updatedReads = { ...prev.reads };
        if (updatedReads[emailKey]) {
          updatedReads[emailKey] = {
            ...updatedReads[emailKey],
            response: replyText.trim(),
            complianceCertified,
            deletedDrafts,
            totalKeystrokes: keystrokeCount,
            finalizedAt: new Date().toISOString()
          };
        }
        return { 
          ...prev, 
          status: prev.status === 'closed' ? 'closed' : 'in_progress',
          reads: updatedReads 
        };
      });
    } catch (err) {
      setReplying(false);
      handleFirestoreError(err, OperationType.UPDATE, `system_messages/${selectedMessage.id}`);
    }
  };

  const applyQuickReply = (preset: typeof QUICK_FIELD_REPLIES[0]) => {
    setReplyText(preset.text);
    if (preset.certified) {
      setComplianceCertified(true);
    }
  };

  const applyPreset = (preset: typeof DIRECTIVE_PRESETS[0]) => {
    setComposeTitle(preset.title);
    setComposeBody(preset.body);
    setComposeUrgency(preset.urgency);
    setComposeCategory(preset.category);
    setComposeTargetRole(preset.targetRole);
    setComposeTargetShift(preset.targetShift || 'all');
    setComposeTargetSector(preset.targetSector || 'all');
  };

  const handleComposeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!composeTitle.trim() || !composeBody.trim()) return;

    setSending(true);
    setComposeSuccess(false);

    try {
      const newMessage: Omit<SystemMessage, 'id'> = {
        title: composeTitle.trim(),
        body: composeBody.trim(),
        senderEmail: user?.email || '',
        senderName: profile?.nom ? `${profile.prenom || ''} ${profile.nom}`.trim() : user?.displayName || 'Directeur Technique',
        createdAt: new Date().toISOString(),
        targetRole: composeTargetRole,
        targetUserEmail: composeTargetEmail.trim() || undefined,
        targetChantier: composeChantier || siteDisplayName,
        targetShift: composeTargetShift,
        targetSector: composeTargetSector,
        category: composeCategory,
        urgency: composeUrgency,
        status: 'active',
        attachments: composeAttachments,
        comments: [],
        reads: {}
      };

      await addDoc(collection(db, 'system_messages'), newMessage);
      
      setComposeTitle('');
      setComposeBody('');
      setComposeTargetRole('responsible');
      setComposeTargetEmail('');
      setComposeTargetShift('all');
      setComposeTargetSector('all');
      setSelectedRecipientId('');
      setComposeUrgency('medium');
      setComposeCategory('exploitation');
      setComposeAttachments([]);
      setSending(false);
      setComposeSuccess(true);
      setIsComposeOpen(false);
      
      setActiveFolder('sent');
      setSelectedMessage(null);
      
      setTimeout(() => setComposeSuccess(false), 4000);
    } catch (err) {
      setSending(false);
      handleFirestoreError(err, OperationType.CREATE, 'system_messages');
    }
  };

  const handleRefresh = () => {
    setRefreshSpin(true);
    setTimeout(() => setRefreshSpin(false), 1000);
  };

  const handlePrintDirective = () => {
    window.print();
  };

  const getUrgencyBadge = (urgency: 'low' | 'medium' | 'critical') => {
    switch (urgency) {
      case 'critical':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-red-100 text-[#8B0000] border border-red-200 shadow-xs">
            <span className="w-1.5 h-1.5 rounded-full bg-[#8B0000] animate-ping" />
            CRITIQUE
          </span>
        );
      case 'medium':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-100 text-amber-800 border border-amber-200">
            IMPORTANTE
          </span>
        );
      case 'low':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-sky-100 text-[#00BFFF] border border-sky-200">
            INFO / NOTE
          </span>
        );
    }
  };

  const formatDelay = (seconds: number) => {
    if (seconds < 60) return `${seconds}s`;
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    if (mins < 60) return `${mins}m ${secs}s`;
    const hours = Math.floor(mins / 60);
    const remainingMins = mins % 60;
    return `${hours}h ${remainingMins}m`;
  };

  const getTelemetryStats = (msg: SystemMessage) => {
    const readsVal = msg.reads ? Object.values(msg.reads) : [];
    const totalSent = readsVal.length || 0;
    const totalReads = readsVal.filter(r => !!r.readAt).length;
    const totalReplies = readsVal.filter(r => !!r.response).length;
    
    let sumDelay = 0;
    let countsWithDelay = 0;
    readsVal.forEach(r => {
      if (r.delaySeconds !== undefined) {
        sumDelay += r.delaySeconds;
        countsWithDelay++;
      }
    });
    
    const avgDelay = countsWithDelay > 0 ? Math.round(sumDelay / countsWithDelay) : 0;
    const readRate = totalSent > 0 ? Math.round((totalReads / totalSent) * 100) : 0;
    const replyRate = totalReads > 0 ? Math.round((totalReplies / totalReads) * 100) : 0;

    return {
      totalReads,
      totalReplies,
      avgDelay,
      readRate,
      replyRate
    };
  };

  // Export audit table to CSV
  const handleExportAuditCSV = () => {
    const headers = [
      "ID",
      "Date Diffusion",
      "Expéditeur",
      "Objet de la Directive",
      "Urgence",
      "Catégorie",
      "Chantier",
      "Poste Cible",
      "Secteur Cible",
      "Rôle Cible",
      "Statut",
      "Total Ouvertures",
      "Total Retours",
      "Pièces Jointes"
    ];

    const rows = messages.map((m) => {
      const stats = getTelemetryStats(m);
      const createdStr = m.createdAt?.seconds 
        ? format(new Date(m.createdAt.seconds * 1000), 'yyyy-MM-dd HH:mm')
        : format(new Date(m.createdAt || 0), 'yyyy-MM-dd HH:mm');

      return [
        `"${m.id}"`,
        `"${createdStr}"`,
        `"${m.senderName}"`,
        `"${m.title.replace(/"/g, '""')}"`,
        `"${m.urgency}"`,
        `"${m.category || 'general'}"`,
        `"${m.targetChantier || siteDisplayName}"`,
        `"${m.targetShift || 'all'}"`,
        `"${m.targetSector || 'all'}"`,
        `"${m.targetRole || 'all'}"`,
        `"${m.status || 'active'}"`,
        stats.totalReads,
        stats.totalReplies,
        m.attachments?.length || 0
      ].join(';');
    });

    const csvContent = "\uFEFF" + [headers.join(';'), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `SMI_Registre_Emargement_Directives_${format(new Date(), 'yyyyMMdd_HHmm')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6 font-sans select-none" id="messages_page_wrapper">
      
      {/* 1. CORPORATE TITLE BANNER with Banner excellence image */}
      <div 
        className="p-6 md:p-8 rounded-3xl border border-amber-500/30 shadow-xl relative overflow-hidden flex flex-col lg:flex-row items-center justify-between gap-6"
        id="messages-header-banner"
      >
        {/* Banner Image Background */}
        <div 
          className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none"
          style={{ backgroundImage: `url(${bannerExcellenceImg})` }}
        />

        <div className="relative z-10 w-full flex flex-col lg:flex-row items-stretch justify-center gap-6">

          {/* Centered Column: Header Title with Premium Gold Shimmer */}
          <div className="flex-1 flex flex-col justify-center items-center text-center space-y-3.5 max-w-2xl px-2">
            <div className="subtle-glow-line w-full opacity-80" />
            
            <h1 className="gold-title my-1 select-none text-[15px] sm:text-lg md:text-[20px] lg:text-[22px] tracking-[0.06em] whitespace-normal sm:whitespace-nowrap leading-none flex items-center gap-3">
              Directives & Communication Tactique
            </h1>
            
            <div className="subtle-glow-line w-full opacity-80" />

            <p className="uppercase tracking-[0.2em] my-1.5 block text-[9px] md:text-[10px] font-extrabold text-amber-100">
              SOCIÉTÉ MÉTALLURGIQUE D'IMITER • Portail Haute Fidélité & Télémétrie SMI
            </p>

            {unreadCount > 0 && (
              <span className="inline-flex items-center gap-1.5 bg-rose-600/90 backdrop-blur-md text-white border border-rose-300 text-[10px] font-black uppercase tracking-wider px-2.5 py-1.5 rounded-xl shadow-lg animate-bounce mt-1">
                🚨 {unreadCount} Directive(s) non lue(s)
              </span>
            )}
          </div>

          {/* Right Column: Actions (Audit Register & Compose) */}
          <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-end gap-3 self-center lg:self-stretch min-h-[100px]">
            <button
              onClick={() => setIsAuditModalOpen(true)}
              className="px-4 py-3.5 rounded-xl bg-slate-900/90 hover:bg-black text-amber-300 font-bold text-[10.5px] uppercase tracking-wider flex items-center justify-center gap-2 border border-amber-500/40 shadow-md cursor-pointer hover:scale-[1.02] active:scale-[0.98] backdrop-blur-md"
              title="Ouvrir le registre officiel d'émargement et d'audit"
            >
              <FileSpreadsheet className="w-4 h-4 text-[#ffd700]" />
              Registre & Audit
            </button>

            {isAdminOrDirection && (
              <button
                onClick={() => {
                  setIsComposeOpen(true);
                  setIsComposeMaximized(false);
                }}
                className="px-5 py-3.5 rounded-xl text-slate-950 font-black text-[10.5px] uppercase tracking-wider flex items-center justify-center gap-1.5 border border-[#b8860b]/30 shadow-md cursor-pointer hover:scale-[1.02] active:scale-[0.98] bg-gradient-to-r from-[#b8860b] to-[#ffd700] hover:from-[#a07409] hover:to-[#e5bf4e]"
                id="btn_compose_directive_shimmer"
              >
                <Zap className="w-4 h-4 text-slate-950 animate-pulse" />
                Diffuser une directive
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 2. GMAIL-STYLE GALAXY ENGINE (GOD LEVEL INTERFACE) */}
      <div className="bg-[#f6f8fc] rounded-3xl border border-slate-200 shadow-sm overflow-hidden min-h-[720px] grid grid-cols-1 lg:grid-cols-12 items-stretch" id="gmail_style_desktop">
        
        {/* SIDEBAR COL (Span 3) - Folder, Status & Filter Nav */}
        <div className="lg:col-span-3 bg-white p-5 border-r border-slate-200 flex flex-col gap-5" id="gmail_sidebar">
          
          {/* Main Compose Button */}
          {isAdminOrDirection && (
            <button
              onClick={() => {
                setIsComposeOpen(true);
                setIsComposeMaximized(false);
              }}
              className="w-full py-4 px-6 bg-[#c2e7ff] hover:bg-[#b3dcfa] text-[#001d35] font-black uppercase text-xs tracking-widest rounded-2xl transition-all flex items-center justify-center gap-3 shadow-sm"
            >
              <Send className="w-4.5 h-4.5 text-[#004a77]" />
              Rédiger une directive
            </button>
          )}

          {/* System Folders */}
          <div className="space-y-1">
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 px-3 block mb-2">Boîte SMI</span>
            
            <button
              onClick={() => {
                setActiveFolder('inbox');
                setActiveLabelFilter(null);
                setActiveStatusFilter(null);
                setSelectedMessage(null);
              }}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-full text-xs font-bold transition-all ${
                activeFolder === 'inbox' && !activeLabelFilter && !activeStatusFilter
                  ? 'bg-[#d3e3fd] text-[#041e49] font-black'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <div className="flex items-center gap-3">
                <Inbox className="w-4 h-4" />
                <span className="uppercase">📥 Directives Reçues</span>
              </div>
              {unreadCount > 0 && (
                <span className="bg-red-600 text-white px-2 py-0.5 rounded-full text-[9px] font-black">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              onClick={() => {
                setActiveFolder('sent');
                setActiveLabelFilter(null);
                setActiveStatusFilter(null);
                setSelectedMessage(null);
              }}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-full text-xs font-bold transition-all ${
                activeFolder === 'sent' && !activeLabelFilter && !activeStatusFilter
                  ? 'bg-[#d3e3fd] text-[#041e49] font-black'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <div className="flex items-center gap-3">
                <Send className="w-4 h-4" />
                <span className="uppercase">📤 Envoyées / Registre</span>
              </div>
              <span className="text-[10px] text-slate-400 font-bold">
                {sentMessagesCount}
              </span>
            </button>

            <button
              onClick={() => {
                setActiveFolder('archive');
                setActiveLabelFilter(null);
                setActiveStatusFilter(null);
                setSelectedMessage(null);
              }}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-full text-xs font-bold transition-all ${
                activeFolder === 'archive' && !activeLabelFilter && !activeStatusFilter
                  ? 'bg-[#d3e3fd] text-[#041e49] font-black'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <div className="flex items-center gap-3">
                <Archive className="w-4 h-4" />
                <span className="uppercase">📦 Directives Archivées</span>
              </div>
              <span className="text-[10px] text-slate-400 font-bold">
                {archiveMessagesCount}
              </span>
            </button>
          </div>

          <hr className="border-slate-200" />

          {/* Status Lifecycle Filter */}
          <div className="space-y-1">
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 px-3 block mb-2">Cycle de Vie Directive</span>
            {[
              { key: 'active', label: '🔴 Directives Actives', count: messages.filter(m => !m.status || m.status === 'active').length },
              { key: 'in_progress', label: '🟡 En cours de traitement', count: messages.filter(m => m.status === 'in_progress').length },
              { key: 'closed', label: '🟢 Directives Clôturées', count: messages.filter(m => m.status === 'closed').length }
            ].map(st => {
              const isActive = activeStatusFilter === st.key;
              return (
                <button
                  key={st.key}
                  onClick={() => {
                    setActiveStatusFilter(isActive ? null : st.key);
                    setSelectedMessage(null);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                    isActive ? 'bg-slate-900 text-white font-black' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <span className="truncate">{st.label}</span>
                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${isActive ? 'bg-white/20 text-white' : 'text-slate-400'}`}>
                    {st.count}
                  </span>
                </button>
              );
            })}
          </div>

          <hr className="border-slate-200" />

          {/* Categories / Labels Filter */}
          <div className="space-y-1">
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 px-3 block mb-2">Thématiques Techniques</span>
            
            {[
              { key: 'exploitation', label: 'Exploitation / Travaux', icon: <Cpu className="w-3.5 h-3.5" /> },
              { key: 'urgence', label: 'Arrêt d\'Urgence', icon: <AlertCircle className="w-3.5 h-3.5" /> },
              { key: 'maintenance', label: 'Maintenance', icon: <Wrench className="w-3.5 h-3.5" /> },
              { key: 'securite', label: 'Sécurité / HSE', icon: <Shield className="w-3.5 h-3.5" /> },
              { key: 'rh', label: 'Ressources Humaines', icon: <Users className="w-3.5 h-3.5" /> },
              { key: 'magasin', label: 'Espace Magasin', icon: <Archive className="w-3.5 h-3.5" /> },
              { key: 'carburant', label: 'Carburants & Lubrifiants', icon: <Fuel className="w-3.5 h-3.5" /> }
            ].map(cat => {
              const count = getLabelCount(cat.key);
              const isActive = activeLabelFilter === cat.key;

              return (
                <button
                  key={cat.key}
                  onClick={() => {
                    setActiveLabelFilter(isActive ? null : cat.key);
                    setSelectedMessage(null);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                    isActive 
                      ? 'bg-slate-900 text-white font-black shadow-xs' 
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    {cat.icon}
                    <span className="truncate">{cat.label}</span>
                  </div>
                  {count > 0 && (
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${isActive ? 'bg-white/20 text-white' : 'text-slate-400'}`}>
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <hr className="border-slate-200" />

          {/* Active Yard Indicator */}
          <div className="p-3.5 bg-gradient-to-br from-[#111111] to-[#222222] text-white rounded-2xl flex flex-col gap-1.5 shadow-sm border border-slate-800">
            <span className="text-[9px] font-black uppercase text-[#00BFFF] tracking-widest flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
              Mine Active
            </span>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200">Secteur {siteDisplayName}</h4>
            <p className="text-[10px] text-slate-400">Télémétrie et émargement en direct.</p>
          </div>
        </div>

        {/* WORKSPACE CONTENT AREA (Span 9) */}
        <div className="lg:col-span-9 flex flex-col bg-[#f6f8fc]" id="gmail_workspace">
          
          {/* Top Gmail Action Toolbar */}
          <div className="px-6 py-3.5 border-b border-slate-200 bg-white flex flex-col md:flex-row items-center justify-between gap-3" id="gmail_toolbar">
            
            {/* Search Input bar */}
            <div className="relative w-full md:max-w-md">
              <Search className="absolute left-4 top-2.5 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Recherche : objet, consigne, auteur, secteur, poste..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-11 pr-4 py-2 bg-[#f1f3f4] hover:bg-[#e8eaed] focus:bg-white border border-transparent focus:border-[#b8860b] rounded-full text-xs font-bold uppercase placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#b8860b]/40 transition-all"
              />
            </div>

            {/* Shift & Sector Filter Bar */}
            <div className="flex items-center gap-2 self-stretch md:self-auto justify-end flex-wrap">
              {/* Shift Filter Dropdown */}
              <div className="flex items-center gap-1 bg-slate-50 px-2 py-1 rounded-xl border border-slate-200 text-xs">
                <Clock className="w-3.5 h-3.5 text-slate-500" />
                <select
                  value={activeShiftFilter || ''}
                  onChange={(e) => {
                    setActiveShiftFilter(e.target.value || null);
                    setSelectedMessage(null);
                  }}
                  className="bg-transparent text-[10px] font-bold text-slate-700 uppercase focus:outline-none cursor-pointer"
                >
                  <option value="">Tous les Postes</option>
                  <option value="P1">Poste 1 (Matin)</option>
                  <option value="P2">Poste 2 (Après-midi)</option>
                  <option value="P3">Poste 3 (Nuit)</option>
                </select>
              </div>

              {/* Sector Filter Dropdown */}
              <div className="flex items-center gap-1 bg-slate-50 px-2 py-1 rounded-xl border border-slate-200 text-xs">
                <MapPin className="w-3.5 h-3.5 text-slate-500" />
                <select
                  value={activeSectorFilter || ''}
                  onChange={(e) => {
                    setActiveSectorFilter(e.target.value || null);
                    setSelectedMessage(null);
                  }}
                  className="bg-transparent text-[10px] font-bold text-slate-700 uppercase focus:outline-none cursor-pointer"
                >
                  <option value="">Tous les Secteurs</option>
                  <option value="Imiter 1">Imiter 1</option>
                  <option value="Imiter 2">Imiter 2</option>
                  <option value="Imiter Est">Imiter Est / Bure</option>
                  <option value="Laverie">Laverie / Traitement</option>
                  <option value="Fond">Fond / Galeries</option>
                </select>
              </div>

              {/* Sort selector */}
              <div className="flex items-center gap-1 bg-slate-50 px-2 py-1 rounded-xl border border-slate-200 text-xs">
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
                <select
                  value={sortOrder}
                  onChange={(e: any) => setSortOrder(e.target.value)}
                  className="bg-transparent text-[10px] font-bold text-slate-700 uppercase focus:outline-none cursor-pointer"
                >
                  <option value="newest">Plus récents</option>
                  <option value="oldest">Plus anciens</option>
                  <option value="critical_first">Critiques d'abord</option>
                  <option value="unread_first">Non lus d'abord</option>
                </select>
              </div>

              <button
                onClick={handleRefresh}
                title="Rafraîchir"
                className="p-2 text-slate-500 hover:bg-slate-100 rounded-full transition-all"
              >
                <RefreshCw className={`w-4 h-4 ${refreshSpin ? 'animate-spin text-sky-500' : ''}`} />
              </button>

              {(activeLabelFilter || activeStatusFilter || activeShiftFilter || activeSectorFilter) && (
                <button
                  onClick={() => {
                    setActiveLabelFilter(null);
                    setActiveStatusFilter(null);
                    setActiveShiftFilter(null);
                    setActiveSectorFilter(null);
                    setSelectedMessage(null);
                  }}
                  className="px-2.5 py-1 bg-slate-100 text-slate-700 text-[10px] font-bold rounded-lg border border-slate-200 hover:bg-slate-200 uppercase"
                >
                  Effacer filtres
                </button>
              )}
            </div>
          </div>

          {/* MAIN COMMUNICATIONS MULTIPLEXER */}
          <div className="flex-1 p-5 md:p-6" id="gmail_multiplexer">
            
            {/* 1. GMAIL MESSAGE DETAIL VIEW */}
            {selectedMessage ? (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col overflow-hidden animate-fade-in print:border-none print:shadow-none" id="detailed_msg_workspace">
                
                {/* Back bar & Directive actions */}
                <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between flex-wrap gap-3 print:hidden">
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      onClick={() => setSelectedMessage(null)}
                      className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-100 text-xs font-black uppercase text-slate-700 rounded-lg transition-all flex items-center gap-2"
                    >
                      <ChevronLeft className="w-4 h-4" /> Retour
                    </button>
                    {user?.email && (
                      <button
                        onClick={() => handleToggleArchive(selectedMessage)}
                        className={`px-3.5 py-2 border text-xs font-black uppercase rounded-lg transition-all flex items-center gap-2 ${
                          (selectedMessage.archivedBy || []).map(e => e.toLowerCase().trim()).includes(user.email.toLowerCase().trim())
                            ? 'bg-sky-50 text-[#00BFFF] border-sky-200 hover:bg-sky-100'
                            : 'bg-white text-amber-700 border-slate-200 hover:bg-amber-50 hover:text-amber-800'
                        }`}
                        title={(selectedMessage.archivedBy || []).map(e => e.toLowerCase().trim()).includes(user.email.toLowerCase().trim()) ? "Désarchiver" : "Archiver"}
                      >
                        <Archive className="w-4 h-4" />
                        {(selectedMessage.archivedBy || []).map(e => e.toLowerCase().trim()).includes(user.email.toLowerCase().trim()) ? 'Désarchiver' : 'Archiver'}
                      </button>
                    )}
                    <button
                      onClick={handlePrintDirective}
                      className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-100 text-xs font-bold uppercase text-slate-600 rounded-lg transition-all flex items-center gap-1.5"
                      title="Imprimer ou exporter en PDF"
                    >
                      <Printer className="w-4 h-4 text-slate-500" />
                      Imprimer / PDF
                    </button>
                  </div>

                  {/* Status update selector for Sender / Management */}
                  <div className="flex items-center gap-2 flex-wrap">
                    {isAdminOrDirection && (
                      <div className="flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-lg border border-slate-200 text-xs">
                        <span className="text-[9px] font-black uppercase text-slate-400">Statut :</span>
                        <select
                          value={selectedMessage.status || 'active'}
                          onChange={(e: any) => handleUpdateStatus(selectedMessage.id, e.target.value)}
                          className="bg-transparent text-[10px] font-black uppercase focus:outline-none cursor-pointer"
                        >
                          <option value="active">🔴 Active / En attente</option>
                          <option value="in_progress">🟡 En cours d'application</option>
                          <option value="closed">🟢 Clôturée</option>
                        </select>
                      </div>
                    )}
                    
                    {getUrgencyBadge(selectedMessage.urgency)}
                    
                    <span className="text-[10px] font-black uppercase text-slate-500 tracking-widest bg-slate-100 px-2.5 py-1 rounded-md border border-slate-200">
                      Chantier: {selectedMessage.targetChantier || siteDisplayName}
                    </span>
                  </div>
                </div>

                {/* Email headers area */}
                <div className="p-6 border-b border-slate-200 flex flex-col gap-5">
                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 bg-slate-900 text-white rounded-full flex items-center justify-center font-black text-base uppercase border-2 border-[#00BFFF]">
                        {selectedMessage.senderName.charAt(0)}
                      </div>
                      <div>
                        <h4 className="text-sm font-black uppercase text-slate-800 flex items-center gap-1.5">
                          {selectedMessage.senderName}
                          <span className="text-[9px] bg-red-800 text-white px-2 py-0.5 rounded font-black tracking-wider uppercase">
                            Direction
                          </span>
                        </h4>
                        <p className="text-[11px] font-bold text-slate-400">{selectedMessage.senderEmail}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-xs text-slate-500 font-semibold block">
                        Diffusé le {format(selectedMessage.createdAt?.seconds 
                          ? new Date(selectedMessage.createdAt.seconds * 1000) 
                          : new Date(selectedMessage.createdAt || 0), "dd MMMM yyyy 'à' HH:mm", { locale: fr })}
                      </span>
                      {selectedMessage.status && (
                        <span className={`inline-block mt-1 text-[9px] font-black uppercase px-2 py-0.5 rounded-full border ${getStatusDetails(selectedMessage.status).bg}`}>
                          {getStatusDetails(selectedMessage.status).label}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Title & target block */}
                  <div className="p-5 bg-slate-50 border-l-4 border-[#00BFFF] rounded-r-xl space-y-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] font-black uppercase tracking-wider bg-sky-100 text-[#00BFFF] border border-sky-200 px-2 py-0.5 rounded">
                        SOCIÉTÉ MÉTALLURGIQUE D'IMITER
                      </span>
                      {selectedMessage.category && (
                        <span className="text-[10px] font-black uppercase tracking-wider bg-slate-200 text-slate-700 px-2 py-0.5 rounded flex items-center gap-1">
                          {getCategoryDetails(selectedMessage.category).icon}
                          {getCategoryDetails(selectedMessage.category).label}
                        </span>
                      )}
                      {selectedMessage.targetShift && selectedMessage.targetShift !== 'all' && (
                        <span className="text-[10px] font-black uppercase tracking-wider bg-purple-100 text-purple-800 border border-purple-200 px-2 py-0.5 rounded">
                          Shift : {selectedMessage.targetShift}
                        </span>
                      )}
                      {selectedMessage.targetSector && selectedMessage.targetSector !== 'all' && (
                        <span className="text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded">
                          Secteur : {selectedMessage.targetSector}
                        </span>
                      )}
                    </div>
                    <h2 className="text-lg font-extrabold uppercase tracking-tight text-slate-800">
                      {selectedMessage.title}
                    </h2>
                    <p className="text-[10px] font-bold uppercase text-slate-400">
                      Destinataires : {selectedMessage.targetRole === 'all' ? 'Tous les collaborateurs & chantiers' : `Rôle: ${selectedMessage.targetRole}`}
                      {selectedMessage.targetUserEmail && ` • Destinataire ciblé : ${selectedMessage.targetUserEmail}`}
                    </p>
                  </div>

                  {/* Body Content */}
                  <div className="leading-relaxed bg-slate-50/50 p-6 rounded-xl border border-slate-100">
                    <p className="text-sm text-slate-700 font-semibold whitespace-pre-wrap leading-loose">
                      {selectedMessage.body}
                    </p>
                  </div>

                  {/* Attachments Section */}
                  {selectedMessage.attachments && selectedMessage.attachments.length > 0 && (
                    <div className="p-4 bg-amber-50/40 border border-amber-200/60 rounded-xl space-y-3">
                      <div className="flex items-center gap-2">
                        <Paperclip className="w-4 h-4 text-amber-700" />
                        <h4 className="text-xs font-black uppercase text-amber-900 tracking-wider">
                          Pièces Jointes & Fiches Techniques ({selectedMessage.attachments.length})
                        </h4>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                        {selectedMessage.attachments.map((att, index) => {
                          const isImage = att.type.startsWith('image/');
                          return (
                            <div key={index} className="bg-white p-3 rounded-lg border border-amber-200/80 shadow-xs flex flex-col justify-between gap-2">
                              {isImage && (
                                <img 
                                  src={att.dataUrl} 
                                  alt={att.name} 
                                  className="w-full h-24 object-cover rounded border border-slate-100"
                                />
                              )}
                              <div className="truncate">
                                <p className="text-xs font-bold text-slate-800 truncate" title={att.name}>{att.name}</p>
                                <p className="text-[10px] text-slate-400 uppercase font-semibold">
                                  {(att.size / 1024).toFixed(1)} Ko
                                </p>
                              </div>
                              <a
                                href={att.dataUrl}
                                download={att.name}
                                className="px-2.5 py-1.5 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded text-[10px] font-bold uppercase flex items-center justify-center gap-1.5 transition-all"
                              >
                                <Download className="w-3.5 h-3.5" /> Télécharger
                              </a>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Discussion Thread / Follow-up notes */}
                  <div className="border-t border-slate-200 pt-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-black uppercase text-slate-800 flex items-center gap-2">
                        <MessageSquare className="w-4 h-4 text-[#00BFFF]" /> 
                        Fil d'Échanges & Cadrage Direction ({selectedMessage.comments?.length || 0})
                      </h4>
                    </div>

                    {selectedMessage.comments && selectedMessage.comments.length > 0 ? (
                      <div className="space-y-3">
                        {selectedMessage.comments.map((com) => (
                          <div key={com.id} className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-black uppercase text-slate-800 flex items-center gap-1.5">
                                {com.senderName}
                                <span className="text-[8px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-bold uppercase">
                                  {com.senderRole}
                                </span>
                              </span>
                              <span className="text-[10px] text-slate-400 font-semibold">
                                {format(new Date(com.createdAt), "dd/MM/yyyy HH:mm")}
                              </span>
                            </div>
                            <p className="text-xs text-slate-700 font-semibold whitespace-pre-wrap">
                              {com.text}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] font-semibold text-slate-400 italic">
                        Aucun commentaire ou note de suivi pour cette directive.
                      </p>
                    )}

                    {/* Add comment box */}
                    <div className="flex gap-2 pt-2">
                      <input
                        type="text"
                        value={newCommentText}
                        onChange={(e) => setNewCommentText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleAddComment();
                          }
                        }}
                        placeholder="Ajouter une note de suivi technique ou instruction complémentaire..."
                        className="flex-1 px-4 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-[#b8860b]"
                      />
                      <button
                        onClick={handleAddComment}
                        disabled={commenting || !newCommentText.trim()}
                        className="px-4 py-2 bg-slate-900 hover:bg-black text-white text-xs font-bold uppercase rounded-xl flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                      >
                        {commenting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <MessageSquarePlus className="w-3.5 h-3.5" />}
                        Publier
                      </button>
                    </div>
                  </div>
                </div>

                {/* HIGH FIDELITY TELEMETRY REGISTER (ACCUSÉS DE LECTURE & TELEMETRY) */}
                {selectedMessage && (
                  <div className="p-6 bg-slate-50 border-t border-slate-200 flex flex-col gap-6">
                    
                    {/* Live Telemetry KPI Cards */}
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4" id="sent_telemetry_kpi">
                      {(() => {
                        const stats = getTelemetryStats(selectedMessage);
                        return (
                          <>
                            <div className="bg-white p-4 rounded-xl border border-slate-200 flex items-center justify-between shadow-xs">
                              <div>
                                <p className="text-[9px] font-black uppercase text-slate-400 tracking-wider">Taux d'ouverture</p>
                                <h4 className="text-lg font-black text-[#00BFFF] mt-1">{stats.readRate}%</h4>
                              </div>
                              <TrendingUp className="w-7 h-7 text-[#00BFFF]/20" />
                            </div>

                            <div className="bg-white p-4 rounded-xl border border-slate-200 flex items-center justify-between shadow-xs">
                              <div>
                                <p className="text-[9px] font-black uppercase text-slate-400 tracking-wider">Retours Soumis</p>
                                <h4 className="text-lg font-black text-[#8B0000] mt-1">{stats.totalReplies} / {stats.totalReads}</h4>
                              </div>
                              <CheckCircle2 className="w-7 h-7 text-[#8B0000]/20" />
                            </div>

                            <div className="bg-white p-4 rounded-xl border border-slate-200 flex items-center justify-between shadow-xs">
                              <div>
                                <p className="text-[9px] font-black uppercase text-slate-400 tracking-wider">Temps de réaction moyen</p>
                                <h4 className="text-lg font-black text-slate-700 mt-1">
                                  {stats.avgDelay > 0 ? formatDelay(stats.avgDelay) : "Immédiat"}
                                </h4>
                              </div>
                              <Clock className="w-7 h-7 text-slate-300" />
                            </div>

                            <div className="bg-[#111111] p-4 rounded-xl flex items-center justify-between text-white shadow-xs">
                              <div>
                                <p className="text-[9px] font-black uppercase text-white/50 tracking-wider">Moteur Télémétrique</p>
                                <h4 className="text-[11px] font-bold uppercase mt-1 flex items-center gap-1.5 text-[#00BFFF]">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                                  Traceur Actif
                                </h4>
                              </div>
                              <Sparkles className="w-5 h-5 text-[#00BFFF]" />
                            </div>
                          </>
                        );
                      })()}
                    </div>

                    <div className="border-t border-slate-200 pt-4">
                      <h4 className="text-xs font-black uppercase text-slate-800 flex items-center gap-1.5">
                        <Shield className="w-4 h-4 text-[#00BFFF]" /> Registre de traçabilité des Responsables & Encadrants
                      </h4>
                      <p className="text-[10px] font-semibold text-slate-400 uppercase mt-0.5">
                        Suivi détaillé en direct des temps de réaction, brouillons annulés et réponses finales soumises par chaque responsable
                      </p>
                    </div>

                    {!selectedMessage.reads || Object.keys(selectedMessage.reads).length === 0 ? (
                      <div className="p-10 text-center bg-white border border-slate-200 rounded-xl">
                        <EyeOff className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                        <p className="text-xs font-bold uppercase text-slate-400">Aucun signal ou lecture pour le moment</p>
                        <p className="text-[10px] text-slate-400 mt-1">Les encadrants de chantiers n'ont pas encore ouvert ce message sur leur tableau de bord.</p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {Object.values(selectedMessage.reads).map((receipt: any) => {
                          const hasResponse = !!receipt.response;
                          const hasDeletedDrafts = receipt.deletedDrafts && receipt.deletedDrafts.length > 0;
                          const hasLiveDraft = receipt.lastActiveDraft && receipt.lastActiveDraft.length > 0 && !hasResponse;

                          return (
                            <div key={receipt.userEmail} className="bg-white p-5 rounded-xl border border-slate-200 flex flex-col gap-4 shadow-xs relative overflow-hidden">
                              <div className={`absolute top-0 left-0 w-1.5 h-full ${hasResponse ? 'bg-emerald-500' : 'bg-amber-500'}`} />

                              <div className="flex items-start justify-between gap-2 pl-2">
                                <div>
                                  <h5 className="text-xs font-black uppercase text-slate-800 flex items-center gap-1.5">
                                    {receipt.userName}
                                    <span className="text-[8px] bg-sky-50 text-[#00BFFF] border border-sky-100 font-bold px-1.5 py-0.5 rounded uppercase">
                                      {receipt.userRole === 'responsible' ? 'Responsable' : receipt.userRole === 'chief' ? 'Chef de Secteur' : receipt.userRole === 'direction_technique' ? 'Dir. Technique' : 'Encadrant'}
                                    </span>
                                  </h5>
                                  <p className="text-[10px] font-bold uppercase text-slate-400">{receipt.userEmail}</p>
                                </div>
                                <div className="text-right shrink-0">
                                  <span className="text-[9px] font-bold text-slate-400 block uppercase">
                                    Réaction :
                                  </span>
                                  <span className="inline-block px-2 py-0.5 bg-[#00BFFF]/10 text-[#00BFFF] border border-[#00BFFF]/20 font-black rounded text-[9px] uppercase mt-1">
                                    {formatDelay(receipt.delaySeconds)}
                                  </span>
                                </div>
                              </div>

                              {/* Response */}
                              {hasResponse ? (
                                <div className="pl-2 border-l-2 border-emerald-500 bg-emerald-50/40 p-3 rounded-lg">
                                  <div className="flex items-center justify-between">
                                    <p className="text-[10px] font-black uppercase text-emerald-700 flex items-center gap-1">
                                      <CheckCircle2 className="w-3.5 h-3.5" /> Réponse Technique Soumise :
                                    </p>
                                    {receipt.complianceCertified && (
                                      <span className="text-[9px] bg-emerald-100 text-emerald-800 font-black px-2 py-0.5 rounded uppercase border border-emerald-200">
                                        ✓ Engagement Certifié
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs font-bold text-slate-800 mt-1.5 italic bg-white p-2.5 rounded border border-emerald-100 shadow-xs leading-relaxed">
                                    "{receipt.response}"
                                  </p>
                                </div>
                              ) : hasLiveDraft ? (
                                <div className="pl-2 border-l-2 border-[#00BFFF] bg-[#00BFFF]/5 p-3 rounded-lg animate-pulse">
                                  <p className="text-[10px] font-black uppercase text-[#00BFFF] flex items-center gap-1">
                                    <Clock className="w-3.5 h-3.5" /> Saisie active (Télémétrie Live) :
                                  </p>
                                  <p className="text-xs font-bold text-slate-700 mt-1.5 italic">
                                    "{receipt.lastActiveDraft}"
                                  </p>
                                </div>
                              ) : (
                                <div className="pl-2 text-xs font-bold uppercase text-amber-600 bg-amber-50/20 p-3 rounded-lg border-l-2 border-amber-400">
                                  Directive lue, sans réponse rédigée pour l'instant
                                </div>
                              )}

                              {/* Metrics */}
                              <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 pl-4 flex flex-col gap-2">
                                <p className="text-[9px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
                                  <MousePointer className="w-3 h-3 text-[#00BFFF]" /> Télémétrie Clavier & Analyse Éthique
                                </p>
                                <div className="grid grid-cols-2 gap-2 text-[10px] font-bold uppercase text-slate-500">
                                  <div>Frappes clavier : <span className="text-slate-800 font-black">{receipt.totalKeystrokes || 0}</span></div>
                                  <div>Réécritures : <span className="text-slate-800 font-black">{receipt.telemetryUpdates || 0}</span></div>
                                </div>

                                {hasDeletedDrafts && (
                                  <div className="mt-2 pt-2 border-t border-slate-100">
                                    <p className="text-[9px] font-black uppercase tracking-wider text-red-600 flex items-center gap-1">
                                      <AlertTriangle className="w-3 h-3 animate-bounce" /> Brouillons supprimés du terminal (Mots clés effacés) :
                                    </p>
                                    <div className="flex flex-wrap gap-1 mt-1.5">
                                      {receipt.deletedDrafts?.map((d: string, idx: number) => (
                                        <span key={idx} className="bg-red-50 text-[#8B0000] border border-red-100 text-[9px] font-semibold px-2 py-0.5 rounded italic">
                                          "{d}"
                                        </span>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* RECIPIENT VIEW - REPLY FORM (WITH PRESET BUTTONS & LIVE LOGGING) */}
                {activeFolder === 'inbox' && (
                  <div className="p-6 bg-slate-50 border-t border-slate-200 flex flex-col gap-4 print:hidden">
                    {selectedMessage.reads?.[getEmailKey(user?.email)]?.response || selectedMessage.reads?.[user?.email?.replace(/\./g, '_') || '']?.response ? (
                      <div className="p-6 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-col gap-3 shadow-inner">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="w-5 h-5 text-emerald-600 animate-bounce" />
                          <h4 className="text-xs font-black uppercase text-emerald-800 tracking-wider">
                            Accusé de réception et réponse technique transmis avec succès à la Direction
                          </h4>
                        </div>
                        <p className="text-sm font-semibold text-slate-800 bg-white p-4 rounded-xl shadow-xs italic border border-emerald-100 leading-relaxed">
                          "{selectedMessage.reads?.[getEmailKey(user?.email)]?.response || selectedMessage.reads?.[user?.email?.replace(/\./g, '_') || '']?.response}"
                        </p>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-4">
                        {/* Quick field responses toolbar */}
                        <div className="space-y-2">
                          <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                            <Zap className="w-3.5 h-3.5 text-amber-500" /> Réponses rapides terrain (Cliquez pour insérer) :
                          </span>
                          <div className="flex flex-wrap gap-2">
                            {QUICK_FIELD_REPLIES.map((qf, i) => (
                              <button
                                key={i}
                                type="button"
                                onClick={() => applyQuickReply(qf)}
                                className="px-3 py-1.5 bg-white hover:bg-amber-50 border border-slate-200 hover:border-amber-300 rounded-lg text-[10px] font-bold text-slate-700 transition-all shadow-xs"
                              >
                                {qf.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="p-4 bg-sky-50/50 border border-sky-100 rounded-xl flex items-start gap-3">
                          <Shield className="w-5 h-5 text-[#00BFFF] shrink-0 mt-0.5" />
                          <div>
                            <h4 className="text-xs font-black uppercase text-[#00BFFF] tracking-wider">
                              Protocole de traçabilité SMI actif
                            </h4>
                            <p className="text-[10px] font-semibold text-slate-500 uppercase mt-0.5 leading-relaxed">
                              Votre vitesse de réaction et vos corrections clavier font l'objet d'un suivi de conformité technique en temps réel par la direction.
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-col gap-2 relative">
                          <textarea
                            rows={4}
                            value={replyText}
                            onChange={(e) => setReplyText(e.target.value)}
                            placeholder="Saisir votre retour technique ou consignes d'application pour la direction..."
                            className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-xs font-bold uppercase placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#b8860b] focus:border-[#b8860b] leading-relaxed shadow-inner"
                          />
                          <div className="absolute bottom-3 right-4 flex items-center gap-1.5 text-[9px] font-black text-red-600 uppercase tracking-widest bg-red-50 border border-red-100 px-2 py-0.5 rounded-md shadow-xs animate-pulse">
                            <span className="w-1.5 h-1.5 bg-red-500 rounded-full animate-ping" />
                            Saisie active ({keystrokeCount} frappes)
                          </div>
                        </div>

                        {/* Optional compliance certification checkbox */}
                        <label className="flex items-center gap-2.5 p-3 bg-amber-50/80 border border-amber-200 rounded-xl cursor-pointer">
                          <input
                            type="checkbox"
                            checked={complianceCertified}
                            onChange={(e) => setComplianceCertified(e.target.checked)}
                            className="w-4 h-4 text-[#b8860b] rounded border-slate-300 focus:ring-[#b8860b]"
                          />
                          <span className="text-[11px] font-bold uppercase text-amber-900">
                            J'atteste avoir pris connaissance des consignes et m'engage à leur application immédiate sur le chantier.
                          </span>
                        </label>

                        <div className="flex justify-end">
                          <button
                            onClick={handleSendReply}
                            disabled={replying || !replyText.trim()}
                            className="px-6 py-3.5 bg-slate-900 hover:bg-black text-white rounded-xl text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2 shadow-md disabled:opacity-40 cursor-pointer"
                          >
                            {replying ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                            Transmettre l'accusé et la réponse
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              
              /* 2. GMAIL INBOX / SENT LIST VIEW (GRID LIST) */
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col" id="gmail_messages_list">
                
                {/* List filters header */}
                <div className="px-6 py-3 border-b border-slate-200 bg-slate-50/50 flex items-center justify-between flex-wrap gap-2">
                  <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider">
                    Affichage de {filteredMessages.length} message(s) technique(s)
                  </span>
                  <div className="flex items-center gap-3 text-slate-400 text-xs">
                    <button
                      onClick={handleExportAuditCSV}
                      className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded text-[10px] font-bold uppercase flex items-center gap-1 transition-all"
                      title="Télécharger le registre complet sous format CSV"
                    >
                      <Download className="w-3.5 h-3.5 text-amber-600" /> Export CSV
                    </button>
                    <div className="flex items-center gap-1.5">
                      <Filter className="w-3.5 h-3.5" />
                      <span className="text-[10px] font-bold uppercase">Secteur {siteDisplayName}</span>
                    </div>
                  </div>
                </div>

                {loading ? (
                  <div className="p-24 flex flex-col items-center justify-center gap-4">
                    <RefreshCw className="w-8 h-8 text-[#b8860b] animate-spin" />
                    <p className="text-xs font-semibold text-slate-500">Chargement des directives en cours...</p>
                  </div>
                ) : filteredMessages.length === 0 ? (
                  <div className="p-24 text-center flex flex-col items-center justify-center gap-4">
                    <Inbox className="w-12 h-12 text-[#b8860b]/40" />
                    <div className="max-w-md mx-auto space-y-1">
                      <p className="text-sm font-bold text-slate-700">Aucune directive ou consigne pour les filtres actifs</p>
                      <p className="text-xs text-slate-400">
                        Vous recevrez une notification dès qu'un message officiel ou une consigne technique sera diffusé par la direction.
                      </p>
                    </div>
                  </div>
                ) : (
                  
                  /* Gmail List Table style list */
                  <div className="divide-y divide-slate-100">
                    {filteredMessages.map((msg) => {
                      const emailKey = getEmailKey(user?.email);
                      const isRead = msg.reads && (msg.reads[emailKey] || msg.reads[user?.email?.replace(/\./g, '_') || '']);
                      const stats = getTelemetryStats(msg);
                      const catDetails = getCategoryDetails(msg.category);
                      const statusDetails = getStatusDetails(msg.status);

                      const createdDate = msg.createdAt?.seconds 
                        ? new Date(msg.createdAt.seconds * 1000) 
                        : new Date(msg.createdAt || 0);

                      return (
                        <div
                          key={msg.id}
                          onClick={() => handleSelectMessage(msg)}
                          className={`px-6 py-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 cursor-pointer hover:bg-slate-50 transition-all ${
                            activeFolder === 'inbox' && !isRead 
                              ? 'bg-[#d3e3fd]/20 border-l-4 border-[#00BFFF]' 
                              : 'border-l-4 border-transparent'
                          }`}
                        >
                          {/* Left: Star / Urgency indicator and Sender */}
                          <div className="flex items-center gap-4 min-w-[200px] max-w-full sm:max-w-[240px] truncate">
                            <div className="shrink-0">
                              {msg.urgency === 'critical' ? (
                                <AlertTriangle className="w-4 h-4 text-red-600 animate-pulse" />
                              ) : (
                                <Star className={`w-4 h-4 ${activeFolder === 'sent' ? 'text-amber-400 fill-amber-400' : 'text-slate-300'}`} />
                              )}
                            </div>
                            
                            <span className={`text-xs uppercase truncate ${activeFolder === 'inbox' && !isRead ? 'font-black text-slate-900' : 'font-bold text-slate-600'}`}>
                              {msg.senderName}
                            </span>
                          </div>

                          {/* Middle: Subject with category badges and text excerpt */}
                          <div className="flex-1 min-w-0 flex items-center gap-3">
                            {/* Status Indicator Dot */}
                            <span className={`w-2 h-2 rounded-full shrink-0 ${statusDetails.dot}`} title={statusDetails.label} />

                            {/* Category Badge */}
                            <span className={`shrink-0 inline-flex items-center gap-1 text-[9px] font-black uppercase border rounded px-1.5 py-0.5 ${catDetails.bg}`}>
                              {catDetails.icon}
                              {catDetails.label}
                            </span>

                            {/* Attachments Indicator */}
                            {msg.attachments && msg.attachments.length > 0 && (
                              <span className="shrink-0 text-slate-400 flex items-center gap-0.5 text-[9px]" title={`${msg.attachments.length} pièce(s) jointe(s)`}>
                                <Paperclip className="w-3.5 h-3.5" /> {msg.attachments.length}
                              </span>
                            )}

                            {/* Subject & snippet on one line */}
                            <div className="truncate text-xs">
                              <span className={`uppercase ${activeFolder === 'inbox' && !isRead ? 'font-black text-slate-900' : 'font-bold text-slate-700'}`}>
                                {msg.title}
                              </span>
                              <span className="text-slate-400 mx-2">—</span>
                              <span className="text-slate-500 font-semibold italic">{msg.body}</span>
                            </div>
                          </div>

                          {/* Right: Date / Reading telemetry */}
                          <div className="flex items-center gap-3 shrink-0 self-end sm:self-auto text-right">
                            {getUrgencyBadge(msg.urgency)}

                            <span className="text-[9px] bg-red-800 text-white font-black px-2 py-0.5 rounded flex items-center gap-1">
                              <Eye className="w-3 h-3 text-[#ffd700]" /> {stats.totalReads} Lu(s)
                            </span>

                            {activeFolder === 'inbox' && isRead && (
                              <span className="text-[9px] bg-emerald-50 text-emerald-700 border border-emerald-100 font-black px-1.5 py-0.5 rounded">
                                LU
                              </span>
                            )}

                            <span className="text-[10px] text-slate-400 font-bold whitespace-nowrap uppercase">
                              {formatDistanceToNow(createdDate, { addSuffix: true, locale: fr })}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 3. AUDIT & ÉMARGEMENT MODAL (TABLEAU DE BORD OFFICIEL) */}
      <AnimatePresence>
        {isAuditModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white w-full max-w-5xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]"
            >
              {/* Modal Header */}
              <div className="px-6 py-4 bg-slate-950 text-white flex items-center justify-between border-b border-amber-500/30">
                <div className="flex items-center gap-3">
                  <FileSpreadsheet className="w-6 h-6 text-[#ffd700]" />
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-wider text-amber-200">
                      Registre Officiel d'Émargement & Télémétrie SMI
                    </h3>
                    <p className="text-[10px] text-slate-400 uppercase tracking-widest">
                      Journal de diffusion des consignes techniques & conformité HSE
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={handleExportAuditCSV}
                    className="px-4 py-2 bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl flex items-center gap-2 shadow-md hover:scale-105 transition-all cursor-pointer"
                  >
                    <Download className="w-4 h-4" /> Exporter en CSV / Excel
                  </button>
                  <button
                    onClick={() => setIsAuditModalOpen(false)}
                    className="p-2 text-slate-400 hover:text-white rounded-full hover:bg-white/10"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Modal Body: Summary Cards + Table */}
              <div className="p-6 overflow-y-auto space-y-6">
                {/* Global Metrics Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl">
                    <p className="text-[10px] font-black uppercase text-slate-400">Total Directives</p>
                    <h4 className="text-2xl font-black text-slate-900 mt-1">{messages.length}</h4>
                  </div>
                  <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl">
                    <p className="text-[10px] font-black uppercase text-rose-700">Directives Critiques</p>
                    <h4 className="text-2xl font-black text-rose-900 mt-1">
                      {messages.filter(m => m.urgency === 'critical').length}
                    </h4>
                  </div>
                  <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl">
                    <p className="text-[10px] font-black uppercase text-amber-700">En Cours de Traitement</p>
                    <h4 className="text-2xl font-black text-amber-900 mt-1">
                      {messages.filter(m => m.status === 'in_progress').length}
                    </h4>
                  </div>
                  <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl">
                    <p className="text-[10px] font-black uppercase text-emerald-700">Directives Clôturées</p>
                    <h4 className="text-2xl font-black text-emerald-900 mt-1">
                      {messages.filter(m => m.status === 'closed').length}
                    </h4>
                  </div>
                </div>

                {/* Detailed Table */}
                <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 text-slate-600 uppercase text-[10px] font-black tracking-wider border-b border-slate-200">
                        <th className="p-3">Date</th>
                        <th className="p-3">Objet Directive</th>
                        <th className="p-3">Expéditeur</th>
                        <th className="p-3">Secteur / Shift</th>
                        <th className="p-3">Urgence</th>
                        <th className="p-3">Statut</th>
                        <th className="p-3 text-right">Lectures / Retours</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-semibold text-slate-700">
                      {messages.map((m) => {
                        const stats = getTelemetryStats(m);
                        const createdStr = m.createdAt?.seconds 
                          ? format(new Date(m.createdAt.seconds * 1000), 'dd/MM/yyyy HH:mm')
                          : format(new Date(m.createdAt || 0), 'dd/MM/yyyy HH:mm');

                        return (
                          <tr key={m.id} className="hover:bg-slate-50">
                            <td className="p-3 text-slate-500 font-mono text-[11px] whitespace-nowrap">{createdStr}</td>
                            <td className="p-3 font-bold text-slate-900 max-w-xs truncate">{m.title}</td>
                            <td className="p-3 uppercase text-[11px]">{m.senderName}</td>
                            <td className="p-3 text-[10px] uppercase text-slate-500">
                              {m.targetSector || 'Tous'} • {m.targetShift || 'Tous'}
                            </td>
                            <td className="p-3">{getUrgencyBadge(m.urgency)}</td>
                            <td className="p-3">
                              <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full border ${getStatusDetails(m.status).bg}`}>
                                {getStatusDetails(m.status).label}
                              </span>
                            </td>
                            <td className="p-3 text-right font-black text-slate-900">
                              <span className="text-sky-600">{stats.totalReads}</span> / <span className="text-emerald-600">{stats.totalReplies}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 4. GMAIL FLOATING COMPOSE WINDOW (WITH ATTACHMENTS, SHIFT & SECTOR SELECTORS) */}
      <AnimatePresence>
        {isComposeOpen && (
          <motion.div
            initial={{ opacity: 0, y: 100, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 100, scale: 0.95 }}
            className={`fixed bottom-0 right-4 bg-white border border-slate-300 rounded-t-2xl shadow-2xl z-50 flex flex-col overflow-hidden transition-all duration-300 ${
              isComposeMaximized 
                ? 'w-[90vw] md:w-[70vw] h-[85vh]' 
                : 'w-[95vw] sm:w-[560px] h-[660px]'
            }`}
            id="gmail_floating_composer"
          >
            {/* Window header */}
            <div className="px-4 py-3 bg-[#111111] text-white flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-widest text-[#00BFFF] flex items-center gap-1.5">
                <Send className="w-4 h-4 animate-bounce" />
                Diffuser une directive • {siteDisplayName}
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setIsComposeMaximized(!isComposeMaximized)}
                  className="p-1 hover:bg-white/10 rounded transition-all text-slate-300 hover:text-white"
                >
                  {isComposeMaximized ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
                <button
                  onClick={() => setIsComposeOpen(false)}
                  className="p-1 hover:bg-white/10 rounded transition-all text-slate-300 hover:text-[#EF4444]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Compose content */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              
              {/* Presets Grid */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <p className="text-[9px] font-black uppercase tracking-widest text-slate-400 flex items-center gap-1">
                  <Zap className="w-3.5 h-3.5 text-amber-500" /> Modèles de consignes rapides (Cliquez pour remplir) :
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {DIRECTIVE_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPreset(preset)}
                      className="px-2 py-1 bg-white hover:bg-sky-50 border border-slate-200 rounded-md text-[9px] font-bold text-slate-600 transition-all flex items-center gap-1"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Compose fields Form */}
              <form onSubmit={handleComposeSubmit} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[9px] font-black uppercase tracking-wider text-slate-400">Urgence</label>
                    <select
                      value={composeUrgency}
                      onChange={(e: any) => setComposeUrgency(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-[10px] font-bold uppercase focus:outline-none focus:ring-1 focus:ring-[#b8860b] focus:border-[#b8860b]"
                    >
                      <option value="low">Faible / Simple note</option>
                      <option value="medium">Moyenne / Importante</option>
                      <option value="critical">Critique / Alerte immédiate</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[9px] font-black uppercase tracking-wider text-slate-400">Catégorie</label>
                    <select
                      value={composeCategory}
                      onChange={(e) => setComposeCategory(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-[10px] font-bold uppercase focus:outline-none focus:ring-1 focus:ring-[#b8860b] focus:border-[#b8860b]"
                    >
                      <option value="exploitation">Exploitation / Travaux</option>
                      <option value="urgence">Arrêt d'Urgence</option>
                      <option value="maintenance">Maintenance</option>
                      <option value="securite">Sécurité / HSE</option>
                      <option value="rh">Ressources Humaines (RH)</option>
                      <option value="magasin">Magasin / Stock</option>
                      <option value="carburant">Carburants & Lubrifiants</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[9px] font-black uppercase tracking-wider text-slate-400">Poste / Shift Ciblé</label>
                    <select
                      value={composeTargetShift}
                      onChange={(e: any) => setComposeTargetShift(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-[10px] font-bold uppercase focus:outline-none focus:ring-1 focus:ring-[#b8860b]"
                    >
                      <option value="all">Tous les Postes</option>
                      <option value="P1">Poste 1 (Matin)</option>
                      <option value="P2">Poste 2 (Après-midi)</option>
                      <option value="P3">Poste 3 (Nuit)</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[9px] font-black uppercase tracking-wider text-slate-400">Secteur Minier</label>
                    <select
                      value={composeTargetSector}
                      onChange={(e) => setComposeTargetSector(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-[10px] font-bold uppercase focus:outline-none focus:ring-1 focus:ring-[#b8860b]"
                    >
                      <option value="all">Tous les Secteurs</option>
                      <option value="Imiter 1">Imiter 1</option>
                      <option value="Imiter 2">Imiter 2</option>
                      <option value="Imiter Est">Imiter Est / Bure</option>
                      <option value="Laverie">Laverie / Traitement</option>
                      <option value="Fond">Fond / Galeries</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[9px] font-black uppercase tracking-wider text-slate-400">Rôle des Destinataires</label>
                    <select
                      value={composeTargetRole}
                      onChange={(e) => {
                        const newRole = e.target.value;
                        setComposeTargetRole(newRole);
                        setSelectedRecipientId('');
                        setComposeTargetEmail('');
                      }}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-[10px] font-bold uppercase focus:outline-none focus:ring-1 focus:ring-[#b8860b] focus:border-[#b8860b]"
                    >
                      <option value="all">Tous les collaborateurs & chantiers</option>
                      <option value="responsible">Responsables de chantier</option>
                      <option value="chief">Chefs de poste / secteur</option>
                      <option value="secretary">Secrétaires de chantier</option>
                      <option value="direction_technique">Direction Technique</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[9px] font-black uppercase tracking-wider text-slate-400">Destinataire spécifique (Personnel / Inscrit)</label>
                    <select
                      value={selectedRecipientId}
                      onChange={(e) => handleRecipientSelect(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-[10px] font-bold uppercase focus:outline-none focus:ring-1 focus:ring-[#b8860b] focus:border-[#b8860b]"
                    >
                      <option value="">-- Tous les destinataires du rôle --</option>
                      {getSelectableRecipients().map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} {r.email ? `(${r.email})` : '(Aucun e-mail renseigné)'}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[9px] font-black uppercase tracking-wider text-slate-400">Objet de la directive</label>
                  <input
                    type="text"
                    required
                    value={composeTitle}
                    onChange={(e) => setComposeTitle(e.target.value)}
                    placeholder="Objet de la consigne..."
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold uppercase focus:outline-none focus:ring-1 focus:ring-[#b8860b] focus:border-[#b8860b]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[9px] font-black uppercase tracking-wider text-slate-400">Contenu écrit (Texte officiel)</label>
                  <textarea
                    required
                    rows={isComposeMaximized ? 12 : 6}
                    value={composeBody}
                    onChange={(e) => setComposeBody(e.target.value)}
                    placeholder="Saisir la consigne détaillée..."
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-[#b8860b] focus:border-[#b8860b] leading-relaxed"
                  />
                </div>

                {/* Attachments Section */}
                <div className="space-y-2 pt-1 border-t border-slate-100">
                  <div className="flex items-center justify-between">
                    <label className="text-[9px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
                      <Paperclip className="w-3 h-3 text-slate-500" />
                      Pièces Jointes & Fiches Techniques (Images, PDF, Plans)
                    </label>
                    <label className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[9px] font-black uppercase cursor-pointer flex items-center gap-1 transition-all">
                      <Paperclip className="w-3 h-3" /> Ajouter un fichier
                      <input 
                        type="file" 
                        onChange={handleFileUpload} 
                        multiple 
                        accept="image/*,application/pdf,.doc,.docx" 
                        className="hidden" 
                      />
                    </label>
                  </div>

                  {composeAttachments.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {composeAttachments.map((att, idx) => (
                        <div key={idx} className="flex items-center gap-1.5 px-2.5 py-1 bg-amber-50 border border-amber-200 rounded-md text-[10px] font-bold text-amber-900">
                          <span className="truncate max-w-[150px]">{att.name}</span>
                          <button
                            type="button"
                            onClick={() => removeAttachment(idx)}
                            className="text-red-500 hover:text-red-700"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsComposeOpen(false)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-black uppercase rounded-lg transition-all"
                  >
                    Fermer
                  </button>
                  <button
                    type="submit"
                    disabled={sending}
                    className="px-6 py-2 bg-gradient-to-r from-red-800 to-[#8B0000] text-white text-[10px] font-black uppercase rounded-lg transition-all shadow-md flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {sending ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    Diffuser la directive
                  </button>
                </div>
              </form>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
};

export default Messages;
