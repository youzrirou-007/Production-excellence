import React, { useState, useEffect, useMemo, useDeferredValue } from 'react';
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
  limit,
  arrayUnion,
  arrayRemove
} from 'firebase/firestore';
import {
  Send,
  Inbox,
  CheckCircle2,
  Search,
  RefreshCw,
  Eye,
  EyeOff,
  Shield,
  AlertTriangle,
  Wrench,
  Users,
  Archive,
  Fuel,
  Paperclip,
  X,
  ChevronLeft,
  Download,
  FileText,
  Cpu,
  AlertCircle,
  MessageSquarePlus,
  Clock
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { format, formatDistanceToNow } from 'date-fns';
import { fr } from 'date-fns/locale';
import bannerExcellenceImg from '../assets/images/Banner excellence.jpg';
import { serverIso, serverNow } from '../lib/serverClock';
import { isAddressee, isMessageSender, getExpectedRecipients, emailKeyOf } from '../lib/messageTargeting';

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
  finalizedAt?: string;
}

type Urgency = 'low' | 'medium' | 'critical';
type Status = 'active' | 'in_progress' | 'closed';

interface SystemMessage {
  id: string;
  title: string;
  body: string;
  senderEmail: string;
  senderName: string;
  createdAt: any; // Firestore Timestamp ou chaîne ISO
  targetRole: string; // 'all' | 'responsible' | 'secretary' | 'direction'
  targetUserEmail?: string;
  targetChantier?: string;
  targetShift?: 'all' | 'P1' | 'P2' | 'P3';
  targetSector?: string;
  category?: string;
  urgency: Urgency;
  status?: Status;
  attachments?: MessageAttachment[];
  comments?: MessageComment[];
  reads?: { [email: string]: ReadReceipt };
  archivedBy?: string[];
}

// Réponses rapides proposées au destinataire (le texte reste modifiable avant l'envoi).
const QUICK_REPLIES = [
  { label: 'Bien reçu, appliqué', dot: 'bg-emerald-500', text: "Directive bien reçue. Consignes transmises aux équipes de quart et appliquées sur le chantier." },
  { label: 'Difficulté, arbitrage requis', dot: 'bg-amber-500', text: "Directive reçue. Une contrainte technique est constatée sur le chantier ; demande d'arbitrage de la direction." },
  { label: 'Risque sécurité, arrêt préventif', dot: 'bg-rose-500', text: "Alerte sécurité prise en compte. Arrêt préventif et évacuation de la zone activés immédiatement." }
];

const CATEGORIES: { key: string; label: string; cls: string; icon: React.ReactNode }[] = [
  { key: 'exploitation', label: 'Exploitation', cls: 'bg-blue-50 text-blue-700 border-blue-100', icon: <Cpu className="w-3 h-3" /> },
  { key: 'urgence', label: "Arrêt d'urgence", cls: 'bg-red-50 text-red-700 border-red-100', icon: <AlertCircle className="w-3 h-3" /> },
  { key: 'maintenance', label: 'Maintenance', cls: 'bg-amber-50 text-amber-700 border-amber-100', icon: <Wrench className="w-3 h-3" /> },
  { key: 'securite', label: 'Sécurité / HSE', cls: 'bg-emerald-50 text-emerald-700 border-emerald-100', icon: <Shield className="w-3 h-3" /> },
  { key: 'rh', label: 'Ressources humaines', cls: 'bg-purple-50 text-purple-700 border-purple-100', icon: <Users className="w-3 h-3" /> },
  { key: 'magasin', label: 'Magasin', cls: 'bg-indigo-50 text-indigo-700 border-indigo-100', icon: <Archive className="w-3 h-3" /> },
  { key: 'carburant', label: 'Carburants', cls: 'bg-orange-50 text-orange-700 border-orange-100', icon: <Fuel className="w-3 h-3" /> }
];
const GENERAL_CATEGORY = { key: 'general', label: 'Note générale', cls: 'bg-slate-50 text-slate-600 border-slate-200', icon: <FileText className="w-3 h-3" /> };
const categoryOf = (key?: string) => CATEGORIES.find(c => c.key === key) || GENERAL_CATEGORY;

const STATUSES: { key: Status; label: string; short: string; one: string; dot: string; cls: string }[] = [
  { key: 'active', label: 'Active / en attente', short: 'Actives', one: 'Active', dot: 'bg-rose-500', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  { key: 'in_progress', label: 'En cours de traitement', short: 'En cours', one: 'En cours', dot: 'bg-amber-500', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  { key: 'closed', label: 'Clôturée', short: 'Clôturées', one: 'Clôturée', dot: 'bg-emerald-500', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
];
const statusOf = (s?: string) => STATUSES.find(x => x.key === s) || STATUSES[0];

const URGENCY: Record<Urgency, { label: string; bar: string; cls: string }> = {
  critical: { label: 'Critique', bar: 'bg-rose-600', cls: 'bg-rose-100 text-rose-800 border-rose-200' },
  medium: { label: 'Importante', bar: 'bg-amber-500', cls: 'bg-amber-100 text-amber-800 border-amber-200' },
  low: { label: 'Information', bar: 'bg-sky-400', cls: 'bg-sky-100 text-sky-800 border-sky-200' }
};

const ROLE_LABELS: Record<string, string> = {
  admin: 'Administration',
  direction: 'Direction',
  responsible: 'Responsable de chantier',
  secretary: 'Secrétaire',
  all: 'Tous les collaborateurs'
};

const toDate = (v: any): Date => (v?.seconds ? new Date(v.seconds * 1000) : new Date(v || 0));

const formatDelay = (seconds: number) => {
  if (seconds < 60) return `${seconds} s`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  return `${hours} h ${String(mins % 60).padStart(2, '0')} min`;
};

const inputCls =
  'w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#b8860b]/40 focus:border-[#b8860b]';
const labelCls = 'text-[11px] font-bold text-slate-500 block mb-1';

export const Messages: React.FC = () => {
  const { user, profile } = useAuth();
  const { siteConfig } = useSite();
  const [messages, setMessages] = useState<SystemMessage[]>([]);
  const [loading, setLoading] = useState(true);

  const siteDisplayName = siteConfig?.name || 'SMI - Imiter';

  const [activeFolder, setActiveFolder] = useState<'inbox' | 'sent' | 'archive'>('inbox');
  const [statusFilter, setStatusFilter] = useState<Status | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  // Recherche différée : la frappe reste fluide pendant que la liste se recalcule.
  const deferredSearch = useDeferredValue(searchQuery);
  // Chargement progressif : 300 messages récents lus (puis +300 à la demande), 60 affichés à la fois.
  const [msgLimit, setMsgLimit] = useState(300);
  const [visibleCount, setVisibleCount] = useState(60);
  const [selectedMessage, setSelectedMessage] = useState<SystemMessage | null>(null);

  // Rédaction
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [composeTitle, setComposeTitle] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeTargetRole, setComposeTargetRole] = useState('responsible');
  const [composeTargetEmail, setComposeTargetEmail] = useState('');
  const [selectedRecipientId, setSelectedRecipientId] = useState('');
  const [composeUrgency, setComposeUrgency] = useState<Urgency>('medium');
  const [composeCategory, setComposeCategory] = useState('exploitation');
  const [composeAttachments, setComposeAttachments] = useState<MessageAttachment[]>([]);
  const [sending, setSending] = useState(false);
  const [composeSuccess, setComposeSuccess] = useState(false);
  const [composeError, setComposeError] = useState('');

  // Réponse du destinataire
  const [replyText, setReplyText] = useState('');
  const [replying, setReplying] = useState(false);

  const [registeredUsers, setRegisteredUsers] = useState<any[]>([]);
  const [personnelList, setPersonnelList] = useState<any[]>([]);

  const isAdminOrDirection = profile?.role === 'admin' || profile?.role === 'direction';
  // Le terrain (Secrétaire / Responsable) écrit à la Direction et à ses collègues ; seule la Direction
  // et le Superadmin diffusent à « Tous » et suivent les accusés de lecture.
  const canCompose = isAdminOrDirection || profile?.role === 'secretary' || profile?.role === 'responsible';

  const userEmailNorm = user?.email?.toLowerCase().trim() || '';
  const userEmailKey = emailKeyOf(user?.email);
  const myName = profile?.name || user?.displayName || 'Utilisateur';

  // Règle unique « ce message me concerne-t-il ? » (boîte de réception, archives, compteurs).
  const isMessageForUser = (msg: SystemMessage) => {
    const isTargetEmail = !!msg.targetUserEmail && msg.targetUserEmail.toLowerCase().trim() === userEmailNorm;
    const isTargetRole =
      msg.targetRole === 'all' ||
      msg.targetRole === profile?.role ||
      profile?.role === 'admin' ||
      profile?.role === 'direction';
    return isTargetEmail || (!msg.targetUserEmail && isTargetRole);
  };

  const isArchivedByMe = (msg: SystemMessage) =>
    (msg.archivedBy || []).some(e => e.toLowerCase().trim() === userEmailNorm);

  const getSenderRoleLabel = (senderEmail?: string) => {
    if (!senderEmail) return '';
    const sender = registeredUsers.find(u => u.email && u.email.toLowerCase().trim() === senderEmail.toLowerCase().trim());
    return (sender?.role && ROLE_LABELS[sender.role]) || '';
  };

  // Temps réel : directives
  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'system_messages'), orderBy('createdAt', 'desc'), limit(msgLimit));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const msgs: SystemMessage[] = [];
        snapshot.forEach((d) => msgs.push({ id: d.id, ...d.data() } as SystemMessage));
        setMessages(msgs);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'system_messages');
      }
    );
    return () => unsubscribe();
  }, [user, msgLimit]);

  // Le message ouvert reste synchronisé (accusés, réponses, statut) sans fermer le détail.
  useEffect(() => {
    if (!selectedMessage) return;
    const fresh = messages.find((m) => m.id === selectedMessage.id);
    if (fresh && fresh !== selectedMessage) setSelectedMessage(fresh);
  }, [messages]);

  useEffect(() => {
    if (!composeSuccess) return;
    const t = setTimeout(() => setComposeSuccess(false), 4000);
    return () => clearTimeout(t);
  }, [composeSuccess]);

  // Comptes inscrits et personnel (choix du destinataire précis)
  useEffect(() => {
    if (!user) return;
    const unsubUsers = onSnapshot(
      collection(db, 'users'),
      (snap) => setRegisteredUsers(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (err) => console.warn('Lecture des comptes impossible :', err)
    );
    const unsubPersonnel = onSnapshot(
      collection(db, 'personnel'),
      (snap) => setPersonnelList(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (err) => console.warn('Lecture du personnel impossible :', err)
    );
    return () => {
      unsubUsers();
      unsubPersonnel();
    };
  }, [user]);

  const findRegisteredUserForPersonnel = (p: any) => {
    const pFullName = `${p.prenom || ''} ${p.nom || ''}`.toLowerCase().trim();
    const pFullNameReverse = `${p.nom || ''} ${p.prenom || ''}`.toLowerCase().trim();
    return registeredUsers.find((u: any) => {
      if (p.email && u.email && p.email.toLowerCase().trim() === u.email.toLowerCase().trim()) return true;
      const uName = (u.name || `${u.prenom || ''} ${u.nom || ''}`).toLowerCase().trim();
      if (!uName || !pFullName) return false;
      return uName.includes(pFullName) || uName.includes(pFullNameReverse) || pFullName.includes(uName) || pFullNameReverse.includes(uName);
    });
  };

  const selectableRecipients = useMemo(() => {
    let matchingPersonnel = personnelList;
    if (composeTargetRole === 'responsible') {
      matchingPersonnel = personnelList.filter(p => p.fonction === 'RESPONSABLE_CHANTIER' || p.fonction === 'RESPONSABLE');
    } else if (composeTargetRole === 'secretary') {
      matchingPersonnel = personnelList.filter(p => p.fonction === 'SECRETAIRE_CHANTIER' || p.fonction === 'SECRETAIRE');
    } else if (composeTargetRole === 'direction') {
      matchingPersonnel = personnelList.filter(p => p.fonction === 'DIRECTEUR_TECHNIQUE' || p.fonction === 'DIRECTION');
    }

    const list = matchingPersonnel.map(p => {
      const regUser = findRegisteredUserForPersonnel(p);
      return {
        id: p.id as string,
        name: `${p.prenom || ''} ${p.nom || ''}`.trim() || 'Agent de terrain',
        email: (regUser?.email || p.email || '') as string
      };
    });

    registeredUsers.forEach(u => {
      if (composeTargetRole !== 'all' && u.role !== composeTargetRole) return;
      const uName = (u.name || `${u.prenom || ''} ${u.nom || ''}`).toLowerCase().trim();
      const alreadyIncluded = list.some(item => {
        if (item.email && u.email && item.email.toLowerCase().trim() === u.email.toLowerCase().trim()) return true;
        const n = item.name.toLowerCase().trim();
        return !!uName && (n.includes(uName) || uName.includes(n));
      });
      if (!alreadyIncluded) {
        list.push({
          id: u.id,
          name: u.name || `${u.prenom || ''} ${u.nom || ''}`.trim() || 'Utilisateur enregistré',
          email: u.email || ''
        });
      }
    });
    return list;
  }, [personnelList, registeredUsers, composeTargetRole]);

  const handleRecipientSelect = (recipientId: string) => {
    setSelectedRecipientId(recipientId);
    const selected = selectableRecipients.find(r => r.id === recipientId);
    setComposeTargetEmail(selected?.email || '');
  };

  const handleToggleArchive = async (msg: SystemMessage) => {
    if (!user?.email) return;
    try {
      const msgRef = doc(db, 'system_messages', msg.id);
      const mine = (msg.archivedBy || []).filter(e => e.toLowerCase().trim() === userEmailNorm);
      // Écritures atomiques : deux personnes qui archivent en même temps ne s'écrasent pas.
      if (mine.length > 0) {
        await updateDoc(msgRef, { archivedBy: arrayRemove(...mine) });
      } else {
        await updateDoc(msgRef, { archivedBy: arrayUnion(userEmailNorm) });
      }
      setSelectedMessage(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `system_messages/${msg.id}`);
    }
  };

  const handleUpdateStatus = async (msgId: string, newStatus: Status) => {
    try {
      await updateDoc(doc(db, 'system_messages', msgId), { status: newStatus });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `system_messages/${msgId}`);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    Array.from(files).forEach((file: File) => {
      // Le fichier est stocké en base64 (+33 %) dans le document du message (limite Firestore ~1 Mo).
      if (file.size > 650 * 1024) {
        setComposeError(`Le fichier ${file.name} dépasse la limite de 650 Ko.`);
        return;
      }
      const reader = new FileReader();
      reader.onload = (event) => {
        const dataUrl = event.target?.result as string;
        if (!dataUrl) return;
        setComposeAttachments((prev) => {
          const currentTotal = prev.reduce((sum, a) => sum + (a.dataUrl?.length || 0), 0);
          if (currentTotal + dataUrl.length > 900 * 1024) {
            setComposeError(`Impossible d'ajouter ${file.name} : le total des pièces jointes dépasserait la limite (environ 650 Ko de fichiers par message).`);
            return prev;
          }
          setComposeError('');
          return [...prev, { name: file.name, size: file.size, type: file.type || 'application/octet-stream', dataUrl }];
        });
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const openCompose = () => {
    setComposeError('');
    setIsComposeOpen(true);
  };

  const handleSelectMessage = async (msg: SystemMessage) => {
    setSelectedMessage(msg);
    setReplyText('');

    // Accusé de lecture UNIQUEMENT pour un vrai destinataire (ni l'expéditeur, ni un admin qui consulte pour le suivi).
    const alreadyRead = msg.reads && msg.reads[userEmailKey];
    if (!alreadyRead && userEmailKey && isAddressee(msg, user?.email, profile?.role)) {
      try {
        const delaySecs = msg.createdAt ? Math.max(0, Math.floor((serverNow() - toDate(msg.createdAt).getTime()) / 1000)) : 0;
        const readRecord: ReadReceipt = {
          userEmail: user?.email || '',
          userName: myName,
          userRole: profile?.role || 'operator',
          readAt: serverIso(),
          delaySeconds: delaySecs
        };
        await updateDoc(doc(db, 'system_messages', msg.id), { [`reads.${userEmailKey}`]: readRecord });
      } catch (err) {
        console.error("Enregistrement de l'accusé de lecture impossible :", err);
      }
    }
  };

  const handleSendReply = async () => {
    if (!selectedMessage || !replyText.trim()) return;
    setReplying(true);
    try {
      await updateDoc(doc(db, 'system_messages', selectedMessage.id), {
        [`reads.${userEmailKey}.response`]: replyText.trim(),
        [`reads.${userEmailKey}.finalizedAt`]: serverIso(),
        status: selectedMessage.status === 'closed' ? 'closed' : 'in_progress'
      });
      setReplyText('');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `system_messages/${selectedMessage.id}`);
    } finally {
      setReplying(false);
    }
  };

  const handleComposeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!composeTitle.trim() || !composeBody.trim() || !canCompose) return;
    if (!isAdminOrDirection && composeTargetRole === 'all') {
      setComposeError('La diffusion à tous est réservée à la Direction et au Superadmin.');
      return;
    }
    setSending(true);
    setComposeError('');
    try {
      const newMessage: Omit<SystemMessage, 'id'> = {
        title: composeTitle.trim(),
        body: composeBody.trim(),
        senderEmail: user?.email || '',
        senderName: myName,
        createdAt: serverIso(),
        targetRole: composeTargetRole,
        targetChantier: siteDisplayName,
        targetShift: 'all',
        targetSector: 'all',
        category: composeCategory,
        urgency: composeUrgency,
        status: 'active',
        attachments: composeAttachments,
        comments: [],
        reads: {}
      };
      // Firestore refuse `undefined` : targetUserEmail seulement si un destinataire précis est choisi.
      if (composeTargetEmail.trim()) newMessage.targetUserEmail = composeTargetEmail.trim();

      await addDoc(collection(db, 'system_messages'), newMessage);

      setComposeTitle('');
      setComposeBody('');
      setComposeTargetRole('responsible');
      setComposeTargetEmail('');
      setSelectedRecipientId('');
      setComposeUrgency('medium');
      setComposeCategory('exploitation');
      setComposeAttachments([]);
      setIsComposeOpen(false);
      setComposeSuccess(true);
      setActiveFolder('sent');
      setStatusFilter(null);
      setSelectedMessage(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'system_messages');
    } finally {
      setSending(false);
    }
  };

  // Suivi des accusés de lecture (expéditeur / Direction)
  const getTrackingStats = (msg: SystemMessage) => {
    const expected = getExpectedRecipients(msg, registeredUsers);
    const receipts = (msg.reads ? Object.values(msg.reads) : []).filter(r => !!r.readAt && !isMessageSender(msg, r.userEmail));
    const totalReads = receipts.length;
    const totalReplies = receipts.filter(r => !!r.response).length;
    const totalExpected = Math.max(expected.length, totalReads);
    const readKeys = new Set(receipts.map(r => emailKeyOf(r.userEmail)));
    const pending = expected.filter(e => !readKeys.has(emailKeyOf(e.email)));
    return { totalExpected, totalReads, totalReplies, pending, receipts };
  };

  const handleExportCSV = () => {
    const headers = ['Date', 'Expéditeur', 'Objet', 'Urgence', 'Catégorie', 'Destinataires', 'Statut', 'Attendus', 'Lus', 'Réponses', 'Pièces jointes'];
    const rows = messages.map((m) => {
      const s = getTrackingStats(m);
      return [
        `"${format(toDate(m.createdAt), 'dd/MM/yyyy HH:mm')}"`,
        `"${(m.senderName || '').replace(/"/g, '""')}"`,
        `"${(m.title || '').replace(/"/g, '""')}"`,
        `"${URGENCY[m.urgency]?.label || ''}"`,
        `"${categoryOf(m.category).label}"`,
        `"${m.targetUserEmail || ROLE_LABELS[m.targetRole] || m.targetRole || ''}"`,
        `"${statusOf(m.status).label}"`,
        s.totalExpected,
        s.totalReads,
        s.totalReplies,
        m.attachments?.length || 0
      ].join(';');
    });
    const csv = '﻿' + [headers.join(';'), ...rows].join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `Hydromines - directives ${format(new Date(serverNow()), 'dd MM yyyy HH mm')}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Compteurs et liste
  const inFolder = (msg: SystemMessage, folder: 'inbox' | 'sent' | 'archive') => {
    if (folder === 'sent') return isMessageSender(msg, user?.email);
    if (!isMessageForUser(msg)) return false;
    return folder === 'archive' ? isArchivedByMe(msg) : !isArchivedByMe(msg);
  };

  const unreadCount = messages.filter(
    (m) => isAddressee(m, user?.email, profile?.role) && !isArchivedByMe(m) && !(m.reads && m.reads[userEmailKey])
  ).length;
  const sentCount = messages.filter((m) => inFolder(m, 'sent')).length;
  const archiveCount = messages.filter((m) => inFolder(m, 'archive')).length;

  const filteredMessages = useMemo(() => {
    const q = deferredSearch.toLowerCase().trim();
    return messages
      .filter((msg) => {
        if (!inFolder(msg, activeFolder)) return false;
        if (statusFilter && (msg.status || 'active') !== statusFilter) return false;
        if (q) {
          const hay = `${msg.title || ''} ${msg.body || ''} ${msg.senderName || ''} ${categoryOf(msg.category).label}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => toDate(b.createdAt).getTime() - toDate(a.createdAt).getTime());
  }, [messages, activeFolder, statusFilter, deferredSearch, user, profile]);

  const folders: { key: 'inbox' | 'sent' | 'archive'; label: string; icon: React.ReactNode; count: number; alert?: boolean }[] = [
    { key: 'inbox', label: 'Reçues', icon: <Inbox className="w-4 h-4" />, count: unreadCount, alert: true },
    { key: 'sent', label: 'Envoyées', icon: <Send className="w-4 h-4" />, count: sentCount },
    { key: 'archive', label: 'Archives', icon: <Archive className="w-4 h-4" />, count: archiveCount }
  ];

  // ─────────────────────────────── Rendu ───────────────────────────────
  const renderDetail = (msg: SystemMessage) => {
    const stats = getTrackingStats(msg);
    const showTracking = isAdminOrDirection || isMessageSender(msg, user?.email);
    const myReceipt = msg.reads?.[userEmailKey];
    const canReply = activeFolder === 'inbox' && isAddressee(msg, user?.email, profile?.role);
    const cat = categoryOf(msg.category);
    const st = statusOf(msg.status);
    const archived = isArchivedByMe(msg);
    const recipientsLabel = msg.targetUserEmail
      ? msg.targetUserEmail
      : msg.targetRole === 'all'
        ? 'Tous les collaborateurs'
        : `${ROLE_LABELS[msg.targetRole] || msg.targetRole}s`;

    return (
      <div className="flex flex-col h-full">
        {/* Barre d'actions */}
        <div className="px-4 sm:px-6 py-3 border-b border-slate-200 bg-white flex items-center justify-between gap-2 flex-wrap">
          <button
            onClick={() => setSelectedMessage(null)}
            className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <ChevronLeft className="w-4 h-4" /> Retour
          </button>
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold ${URGENCY[msg.urgency]?.cls}`}>
              {URGENCY[msg.urgency]?.label}
            </span>
            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-bold ${cat.cls}`}>
              {cat.icon} {cat.label}
            </span>
          </div>
          <div className="flex items-center gap-2 ml-auto">
            {isAdminOrDirection ? (
              <select
                value={msg.status || 'active'}
                onChange={(e) => handleUpdateStatus(msg.id, e.target.value as Status)}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer focus:outline-none ${st.cls}`}
                aria-label="Statut de la directive"
              >
                {STATUSES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            ) : (
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold ${st.cls}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} /> {st.label}
              </span>
            )}
            <button
              onClick={() => handleToggleArchive(msg)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <Archive className="w-4 h-4" /> {archived ? 'Désarchiver' : 'Archiver'}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* Expéditeur */}
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-slate-900 text-amber-300 flex items-center justify-center font-black text-base uppercase shrink-0">
              {(msg.senderName || '?').charAt(0)}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">
                {msg.senderName}
                {getSenderRoleLabel(msg.senderEmail) && (
                  <span className="ml-2 text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">{getSenderRoleLabel(msg.senderEmail)}</span>
                )}
              </p>
              <p className="text-xs text-slate-500">
                {format(toDate(msg.createdAt), "d MMMM yyyy 'à' HH:mm", { locale: fr })} · À : {recipientsLabel}
              </p>
            </div>
          </div>

          {/* Objet + contenu */}
          <div>
            <h2 className="text-xl font-extrabold text-slate-900 leading-snug">{msg.title}</h2>
            <p className="mt-3 text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">{msg.body}</p>
          </div>

          {/* Pièces jointes */}
          {msg.attachments && msg.attachments.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
                <Paperclip className="w-3.5 h-3.5" /> Pièces jointes ({msg.attachments.length})
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {msg.attachments.map((att, i) => (
                  <a
                    key={i}
                    href={att.dataUrl}
                    download={att.name}
                    className="flex items-center gap-3 p-3 bg-slate-50 hover:bg-amber-50 border border-slate-200 hover:border-amber-300 rounded-xl transition-colors"
                  >
                    {att.type.startsWith('image/') ? (
                      <img src={att.dataUrl} alt={att.name} className="w-12 h-12 object-cover rounded-lg border border-slate-200" />
                    ) : (
                      <div className="w-12 h-12 rounded-lg bg-white border border-slate-200 flex items-center justify-center">
                        <FileText className="w-5 h-5 text-slate-400" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-800 truncate">{att.name}</p>
                      <p className="text-[11px] text-slate-500">{(att.size / 1024).toFixed(0)} Ko</p>
                    </div>
                    <Download className="w-4 h-4 text-amber-700 shrink-0" />
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Anciennes notes de suivi (lecture seule) */}
          {msg.comments && msg.comments.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
                <MessageSquarePlus className="w-3.5 h-3.5" /> Notes de suivi ({msg.comments.length})
              </p>
              {msg.comments.map((c) => (
                <div key={c.id} className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">{c.senderName}</span>
                    <span className="text-[11px] text-slate-400">{format(new Date(c.createdAt), 'dd/MM/yyyy HH:mm')}</span>
                  </div>
                  <p className="text-xs text-slate-700 mt-1 whitespace-pre-wrap">{c.text}</p>
                </div>
              ))}
            </div>
          )}

          {/* Suivi des lectures (expéditeur / Direction) */}
          {showTracking && (
            <div className="space-y-3 pt-5 border-t border-slate-200">
              <p className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5" /> Suivi des lectures
              </p>
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-sky-50 border border-sky-100">
                  <p className="text-[11px] font-bold text-sky-700">Lus</p>
                  <p className="text-lg font-black text-sky-900">{stats.totalReads}<span className="text-xs font-bold text-sky-600"> / {stats.totalExpected}</span></p>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-100">
                  <p className="text-[11px] font-bold text-emerald-700">Réponses</p>
                  <p className="text-lg font-black text-emerald-900">{stats.totalReplies}<span className="text-xs font-bold text-emerald-600"> / {stats.totalExpected}</span></p>
                </div>
                <div className={`p-3 rounded-xl border ${stats.pending.length > 0 ? 'bg-rose-50 border-rose-100' : 'bg-slate-50 border-slate-200'}`}>
                  <p className={`text-[11px] font-bold ${stats.pending.length > 0 ? 'text-rose-700' : 'text-slate-500'}`}>Pas encore lus</p>
                  <p className={`text-lg font-black ${stats.pending.length > 0 ? 'text-rose-900' : 'text-slate-700'}`}>{stats.pending.length}</p>
                </div>
              </div>

              {stats.receipts.length === 0 && stats.pending.length === 0 ? (
                <p className="text-xs text-slate-400 italic">Aucun destinataire identifié pour le moment.</p>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden bg-white">
                  {stats.receipts.map((r) => (
                    <div key={r.userEmail} className="p-3 flex gap-3">
                      <CheckCircle2 className={`w-4 h-4 mt-0.5 shrink-0 ${r.response ? 'text-emerald-500' : 'text-amber-500'}`} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-slate-800 truncate">{r.userName}</p>
                          <span className="text-[11px] text-slate-400 shrink-0 flex items-center gap-1">
                            <Clock className="w-3 h-3" /> lu après {formatDelay(r.delaySeconds)}
                          </span>
                        </div>
                        {r.response ? (
                          <p className="mt-1 text-xs text-slate-700 bg-emerald-50 border border-emerald-100 rounded-lg px-2.5 py-1.5 whitespace-pre-wrap">{r.response}</p>
                        ) : (
                          <p className="mt-0.5 text-[11px] text-amber-700">Lu, pas encore de réponse</p>
                        )}
                      </div>
                    </div>
                  ))}
                  {stats.pending.map((p) => (
                    <div key={p.email} className="p-3 flex items-center gap-3">
                      <EyeOff className="w-4 h-4 text-rose-400 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-800 truncate">{p.name}</p>
                        <p className="text-[11px] text-slate-400 truncate">{p.email}</p>
                      </div>
                      <span className="text-[11px] font-bold text-rose-600">Pas encore lu</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Réponse du destinataire */}
          {canReply && (
            <div className="pt-5 border-t border-slate-200 space-y-3">
              {myReceipt?.response ? (
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl">
                  <p className="text-xs font-bold text-emerald-800 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" /> Votre réponse a été transmise
                  </p>
                  <p className="mt-2 text-sm text-slate-800 whitespace-pre-wrap">{myReceipt.response}</p>
                </div>
              ) : (
                <>
                  <p className="text-xs font-bold text-slate-500">Votre réponse</p>
                  <div className="flex flex-wrap gap-2">
                    {QUICK_REPLIES.map((qr) => (
                      <button
                        key={qr.label}
                        type="button"
                        onClick={() => setReplyText(qr.text)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-amber-50 border border-slate-200 hover:border-amber-300 rounded-full text-[11px] font-bold text-slate-700 transition-colors"
                      >
                        <span className={`w-2 h-2 rounded-full ${qr.dot}`} /> {qr.label}
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={3}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !replying && replyText.trim()) {
                        e.preventDefault();
                        handleSendReply();
                      }
                    }}
                    placeholder="Votre retour pour la direction… (Ctrl + Entrée pour envoyer)"
                    className={inputCls}
                  />
                  <div className="flex justify-end">
                    <button
                      onClick={handleSendReply}
                      disabled={replying || !replyText.trim()}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 hover:bg-black text-white rounded-xl text-xs font-bold disabled:opacity-40"
                    >
                      {replying ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                      Envoyer la réponse
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 font-sans" id="messages_page_wrapper">
      {/* Confirmation d'envoi */}
      <AnimatePresence>
        {composeSuccess && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="flex items-center gap-2.5 p-4 bg-emerald-50 border border-emerald-200 rounded-2xl shadow-sm"
          >
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <p className="text-sm font-bold text-emerald-800">Directive diffusée. Vous la retrouvez dans « Envoyées ».</p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* En-tête */}
      <div className="p-6 md:p-8 rounded-3xl border border-amber-500/30 shadow-xl relative overflow-hidden" id="messages-header-banner">
        <div
          className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none"
          style={{ backgroundImage: `url(${bannerExcellenceImg})` }}
        />
        <div className="relative z-10 flex flex-col items-center text-center gap-3">
          <div className="subtle-glow-line w-full max-w-2xl opacity-80" />
          <h1 className="gold-title select-none text-[18px] sm:text-xl md:text-[22px] tracking-[0.06em] leading-none">Directives & Messages</h1>
          <div className="subtle-glow-line w-full max-w-2xl opacity-80" />
          <p className="uppercase tracking-[0.2em] text-[9px] md:text-[10px] font-extrabold text-slate-700">
            HYDROMINES • Directives, accusés de lecture et suivi
          </p>
          <div className="flex items-center justify-center gap-3 flex-wrap mt-1">
            {unreadCount > 0 && (
              <span className="inline-flex items-center gap-1.5 bg-rose-600/90 text-white border border-rose-300 text-[11px] font-bold px-3 py-2 rounded-xl">
                <AlertTriangle className="w-3.5 h-3.5" /> {unreadCount} non lue{unreadCount > 1 ? 's' : ''}
              </span>
            )}
            {canCompose && (
              <button
                onClick={openCompose}
                className="px-5 py-2.5 rounded-xl text-slate-950 font-black text-xs uppercase tracking-wider flex items-center gap-2 border border-[#b8860b]/30 shadow-md cursor-pointer hover:scale-[1.02] active:scale-[0.98] transition-transform bg-gradient-to-r from-[#b8860b] to-[#ffd700]"
                id="btn_compose_directive"
              >
                <Send className="w-4 h-4" />
                {isAdminOrDirection ? 'Diffuser une directive' : 'Écrire un message'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Messagerie : liste + détail */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden grid grid-cols-1 lg:grid-cols-[380px_1fr] min-h-[680px]" id="messages_workspace">
        {/* Colonne liste */}
        <div className={`${selectedMessage ? 'hidden lg:flex' : 'flex'} flex-col border-r border-slate-200 bg-slate-50/60 min-w-0`}>
          <div className="p-4 space-y-3 bg-white border-b border-slate-200">
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
              {folders.map((f) => (
                <button
                  key={f.key}
                  onClick={() => {
                    setActiveFolder(f.key);
                    setSelectedMessage(null);
                  }}
                  className={`relative flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold transition-all ${
                    activeFolder === f.key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {f.icon} {f.label}
                  {f.count > 0 && (
                    <span className={`text-[10px] font-black px-1.5 rounded-full ${f.alert ? 'bg-rose-600 text-white' : 'text-slate-400'}`}>{f.count}</span>
                  )}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher un objet, un auteur…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-3 py-2 bg-slate-100 focus:bg-white border border-transparent focus:border-[#b8860b] rounded-xl text-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#b8860b]/30"
              />
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                onClick={() => setStatusFilter(null)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                  !statusFilter ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Toutes
              </button>
              {STATUSES.map((s) => (
                <button
                  key={s.key}
                  onClick={() => setStatusFilter(statusFilter === s.key ? null : s.key)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                    statusFilter === s.key ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} /> {s.short}
                </button>
              ))}
              {isAdminOrDirection && (
                <button
                  onClick={handleExportCSV}
                  className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  title="Télécharger le registre des directives (CSV)"
                >
                  <Download className="w-3 h-3" /> CSV
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="p-16 flex flex-col items-center gap-3">
                <RefreshCw className="w-7 h-7 text-[#b8860b] animate-spin" />
                <p className="text-xs font-semibold text-slate-500">Chargement…</p>
              </div>
            ) : filteredMessages.length === 0 ? (
              <div className="p-16 text-center flex flex-col items-center gap-3">
                <Inbox className="w-10 h-10 text-slate-300" />
                <p className="text-sm font-bold text-slate-600">Aucun message ici</p>
                <p className="text-xs text-slate-400">
                  {searchQuery || statusFilter ? 'Aucun résultat pour ces critères.' : 'Les directives diffusées apparaîtront dans cette liste.'}
                </p>
                {messages.length >= msgLimit && (
                  <button
                    type="button"
                    onClick={() => setMsgLimit(l => l + 300)}
                    className="mt-1 px-3 py-1.5 bg-white hover:bg-amber-50 text-slate-600 border border-slate-200 rounded-lg font-extrabold uppercase text-[10px] tracking-wider cursor-pointer"
                  >
                    Charger les messages plus anciens
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredMessages.slice(0, visibleCount).map((msg) => {
                  const isRead = !!(msg.reads && msg.reads[userEmailKey]);
                  const unread = activeFolder === 'inbox' && !isRead && isAddressee(msg, user?.email, profile?.role);
                  const isSelected = selectedMessage?.id === msg.id;
                  const cat = categoryOf(msg.category);
                  const stats = activeFolder === 'sent' ? getTrackingStats(msg) : null;
                  return (
                    <button
                      key={msg.id}
                      onClick={() => handleSelectMessage(msg)}
                      className={`w-full text-left relative pl-5 pr-4 py-3.5 transition-colors ${isSelected ? 'bg-amber-50' : 'bg-white hover:bg-slate-50'}`}
                    >
                      <span className={`absolute left-0 top-0 bottom-0 w-1 ${URGENCY[msg.urgency]?.bar || 'bg-slate-300'}`} />
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-xs truncate ${unread ? 'font-black text-slate-900' : 'font-semibold text-slate-600'}`}>
                          {unread && <span className="inline-block w-2 h-2 rounded-full bg-rose-500 mr-1.5 align-middle" />}
                          {activeFolder === 'sent' ? `À : ${msg.targetUserEmail || ROLE_LABELS[msg.targetRole] || msg.targetRole}` : msg.senderName}
                        </span>
                        <span className="text-[11px] text-slate-400 shrink-0">
                          {formatDistanceToNow(toDate(msg.createdAt), { addSuffix: true, locale: fr })}
                        </span>
                      </div>
                      <p className={`mt-0.5 text-sm truncate ${unread ? 'font-extrabold text-slate-900' : 'font-bold text-slate-700'}`}>{msg.title}</p>
                      <p className="text-xs text-slate-500 truncate">{msg.body}</p>
                      <div className="mt-2 flex items-center gap-2 flex-wrap">
                        <span className={`inline-flex items-center gap-1 text-[10px] font-bold border rounded-full px-2 py-0.5 ${cat.cls}`}>
                          {cat.icon} {cat.label}
                        </span>
                        {msg.urgency === 'critical' && (
                          <span className="text-[10px] font-bold text-rose-700 bg-rose-100 border border-rose-200 rounded-full px-2 py-0.5">Critique</span>
                        )}
                        {msg.attachments && msg.attachments.length > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-[11px] text-slate-400"><Paperclip className="w-3 h-3" />{msg.attachments.length}</span>
                        )}
                        {stats && (
                          <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-bold text-slate-500">
                            <Eye className="w-3 h-3" /> {stats.totalReads}/{stats.totalExpected}
                          </span>
                        )}
                        {!stats && (
                          <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-slate-400">
                            <span className={`w-1.5 h-1.5 rounded-full ${statusOf(msg.status).dot}`} /> {statusOf(msg.status).one}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
                {(filteredMessages.length > visibleCount || messages.length >= msgLimit) && (
                  <div className="p-3 text-center bg-slate-50/60">
                    <button
                      type="button"
                      onClick={() => {
                        if (filteredMessages.length > visibleCount) setVisibleCount(v => v + 60);
                        else setMsgLimit(l => l + 300);
                      }}
                      className="px-3 py-1.5 bg-white hover:bg-amber-50 text-slate-600 border border-slate-200 rounded-lg font-extrabold uppercase text-[10px] tracking-wider cursor-pointer"
                    >
                      {filteredMessages.length > visibleCount ? 'Afficher plus' : 'Charger les messages plus anciens'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Colonne détail */}
        <div className={`${selectedMessage ? 'flex' : 'hidden lg:flex'} flex-col bg-white min-w-0`}>
          {selectedMessage ? (
            renderDetail(selectedMessage)
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 p-10">
              <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center">
                <Inbox className="w-8 h-8 text-slate-300" />
              </div>
              <p className="text-sm font-bold text-slate-600">Sélectionnez un message</p>
              <p className="text-xs text-slate-400 max-w-xs">Son contenu, ses pièces jointes et le suivi des lectures s'afficheront ici.</p>
            </div>
          )}
        </div>
      </div>

      {/* Rédaction */}
      <AnimatePresence>
        {isComposeOpen && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setIsComposeOpen(false)}>
            <motion.form
              onSubmit={handleComposeSubmit}
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              className="bg-white w-full max-w-2xl max-h-[92vh] rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col"
              id="messages_composer"
            >
              <div className="px-6 py-4 bg-slate-950 flex items-center justify-between border-b border-amber-500/30">
                <div>
                  <h3 className="text-sm font-black text-amber-200">{isAdminOrDirection ? 'Diffuser une directive' : 'Écrire un message'}</h3>
                  <p className="text-[11px] text-slate-400">{siteDisplayName}</p>
                </div>
                <button type="button" onClick={() => setIsComposeOpen(false)} className="p-2 text-slate-400 hover:text-white rounded-full hover:bg-white/10" aria-label="Fermer">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-4 overflow-y-auto">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls}>Destinataires</label>
                    <select
                      value={composeTargetRole}
                      onChange={(e) => {
                        setComposeTargetRole(e.target.value);
                        setSelectedRecipientId('');
                        setComposeTargetEmail('');
                      }}
                      className={inputCls}
                    >
                      {isAdminOrDirection && <option value="all">Tous les collaborateurs</option>}
                      <option value="responsible">Responsables de chantier</option>
                      <option value="secretary">Secrétaires</option>
                      <option value="direction">Direction</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>Une personne précise (facultatif)</label>
                    <select value={selectedRecipientId} onChange={(e) => handleRecipientSelect(e.target.value)} className={inputCls}>
                      <option value="">Toutes les personnes du rôle</option>
                      {selectableRecipients.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} {r.email ? `(${r.email})` : '(sans e-mail)'}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls}>Urgence</label>
                    <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
                      {(['low', 'medium', 'critical'] as Urgency[]).map((u) => (
                        <button
                          key={u}
                          type="button"
                          onClick={() => setComposeUrgency(u)}
                          className={`py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                            composeUrgency === u ? `bg-white shadow-sm ${u === 'critical' ? 'text-rose-700' : u === 'medium' ? 'text-amber-700' : 'text-sky-700'}` : 'text-slate-500'
                          }`}
                        >
                          {URGENCY[u].label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className={labelCls}>Catégorie</label>
                    <select value={composeCategory} onChange={(e) => setComposeCategory(e.target.value)} className={inputCls}>
                      {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                    </select>
                  </div>
                </div>

                <div>
                  <label className={labelCls}>Objet</label>
                  <input
                    type="text"
                    required
                    value={composeTitle}
                    onChange={(e) => setComposeTitle(e.target.value)}
                    placeholder="Objet du message"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Message</label>
                  <textarea
                    required
                    rows={6}
                    value={composeBody}
                    onChange={(e) => setComposeBody(e.target.value)}
                    placeholder="Écrivez la consigne ou le message…"
                    className={`${inputCls} leading-relaxed`}
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className={labelCls + ' mb-0'}>Pièces jointes (images, PDF, Word, 650 Ko max)</span>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-bold cursor-pointer">
                      <Paperclip className="w-3.5 h-3.5" /> Ajouter
                      <input type="file" onChange={handleFileUpload} multiple accept="image/*,application/pdf,.doc,.docx" className="hidden" />
                    </label>
                  </div>
                  {composeAttachments.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {composeAttachments.map((att, idx) => (
                        <span key={idx} className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-amber-50 border border-amber-200 rounded-full text-[11px] font-bold text-amber-900">
                          <span className="truncate max-w-[160px]">{att.name}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setComposeError('');
                              setComposeAttachments((prev) => prev.filter((_, i) => i !== idx));
                            }}
                            className="text-rose-500 hover:text-rose-700"
                            aria-label={`Retirer ${att.name}`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  {composeError && (
                    <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{composeError}</p>
                  )}
                </div>
              </div>

              <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
                <button type="button" onClick={() => setIsComposeOpen(false)} className="px-4 py-2.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold rounded-xl">
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={sending}
                  className="px-6 py-2.5 bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 text-xs font-black rounded-xl shadow-md flex items-center gap-2 disabled:opacity-50"
                >
                  {sending ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  {isAdminOrDirection ? 'Diffuser' : 'Envoyer'}
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default Messages;
