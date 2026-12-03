import React, { useState, useEffect, useMemo, useDeferredValue, useCallback, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useSite } from '../contexts/SiteContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { collection, addDoc, updateDoc, doc, onSnapshot, query, orderBy, limit, arrayUnion, arrayRemove } from 'firebase/firestore';
import {
  Send, Inbox, CheckCircle2, Search, RefreshCw, Eye, EyeOff, Shield, AlertTriangle, Wrench, Users, Archive, Fuel,
  Paperclip, X, ChevronLeft, Download, FileText, Cpu, AlertCircle, MessageSquarePlus, Clock, Printer, Pin, MapPin,
  CalendarClock, ListChecks, ArrowUpRight,
} from 'lucide-react';
import { format, formatDistance } from 'date-fns';
import { fr } from 'date-fns/locale';
import bannerExcellenceImg from '../assets/images/Banner excellence.jpg';
import excellenceLogoImg from '../assets/images/excellence_logo.png';
import { serverIso, serverNow } from '../lib/serverClock';
import { isAddressee, isMessageSender, getExpectedRecipients, emailKeyOf, hasRead, myReceiptOf, isAccountSuspended } from '../lib/messageTargeting';
import {
  REPLY_ACTS, replyActOf, contextLabel, openContext, isInForce, todayServer, allocateDirectiveRef, saveAttachments,
  loadAttachments, loadThread, postThreadReply, readSeen, markSeen, lastForeignActivity, toMillis, POSTE_LABELS,
  type ReplyAct, type DirectiveContext, type AttachmentFull, type AttachmentMeta, type ThreadPost,
} from '../lib/directives';
import type { DirectivePrintData } from '../lib/directivePrint';

interface MessageComment { id: string; senderName: string; senderEmail: string; senderRole: string; text: string; createdAt: string }

interface ReadReceipt {
  userEmail: string;
  userName: string;
  userRole: string;
  readAt: string;
  delaySeconds: number;
  response?: string;
  act?: ReplyAct;
  finalizedAt?: string;
}

type Urgency = 'low' | 'medium' | 'critical';
type Status = 'active' | 'in_progress' | 'closed';
type Folder = 'inbox' | 'sent' | 'archive' | 'suivi';

interface SystemMessage {
  id: string;
  ref?: string;
  title: string;
  body: string;
  senderEmail: string;
  senderName: string;
  createdAt: any;
  targetRole: string;
  targetUserEmail?: string;
  targetChantier?: string;
  category?: string;
  urgency: string;
  status?: Status;
  validUntil?: string;
  deadline?: { date: string; poste?: string };
  context?: DirectiveContext;
  /** Anciennes directives : pièces jointes dans le document. */
  attachments?: AttachmentFull[];
  /** Nouvelles directives : liste légère, contenu dans la sous-collection. */
  attachmentsMeta?: AttachmentMeta[];
  comments?: MessageComment[];
  reads?: { [email: string]: ReadReceipt };
  threadMeta?: { [key: string]: { count: number; lastAt: string; lastBy: string } };
  archivedBy?: string[];
}

const CATEGORIES: { key: string; label: string; cls: string; icon: React.ReactNode }[] = [
  { key: 'exploitation', label: 'Exploitation', cls: 'bg-blue-50 text-blue-700 border-blue-100', icon: <Cpu className="w-3 h-3" /> },
  { key: 'urgence', label: "Arrêt d'urgence", cls: 'bg-red-50 text-red-700 border-red-100', icon: <AlertCircle className="w-3 h-3" /> },
  { key: 'maintenance', label: 'Maintenance', cls: 'bg-amber-50 text-amber-700 border-amber-100', icon: <Wrench className="w-3 h-3" /> },
  { key: 'securite', label: 'Sécurité / HSE', cls: 'bg-emerald-50 text-emerald-700 border-emerald-100', icon: <Shield className="w-3 h-3" /> },
  { key: 'rh', label: 'Ressources humaines', cls: 'bg-purple-50 text-purple-700 border-purple-100', icon: <Users className="w-3 h-3" /> },
  { key: 'magasin', label: 'Magasin', cls: 'bg-indigo-50 text-indigo-700 border-indigo-100', icon: <Archive className="w-3 h-3" /> },
  { key: 'carburant', label: 'Carburants', cls: 'bg-orange-50 text-orange-700 border-orange-100', icon: <Fuel className="w-3 h-3" /> },
];
const GENERAL_CATEGORY = { key: 'general', label: 'Note générale', cls: 'bg-slate-50 text-slate-600 border-slate-200', icon: <FileText className="w-3 h-3" /> };
const categoryOf = (key?: string) => CATEGORIES.find(c => c.key === key) || GENERAL_CATEGORY;

const STATUSES: { key: Status; label: string; short: string; one: string; dot: string; cls: string }[] = [
  { key: 'active', label: 'Active / en attente', short: 'Actives', one: 'Active', dot: 'bg-rose-500', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  { key: 'in_progress', label: 'En cours de traitement', short: 'En cours', one: 'En cours', dot: 'bg-amber-500', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  { key: 'closed', label: 'Clôturée', short: 'Clôturées', one: 'Clôturée', dot: 'bg-emerald-500', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
];
const statusOf = (s?: string) => STATUSES.find(x => x.key === s) || STATUSES[0];

const URGENCY: Record<Urgency, { label: string; bar: string; cls: string }> = {
  critical: { label: 'Critique', bar: 'bg-rose-600', cls: 'bg-rose-100 text-rose-800 border-rose-200' },
  medium: { label: 'Importante', bar: 'bg-amber-500', cls: 'bg-amber-100 text-amber-800 border-amber-200' },
  low: { label: 'Information', bar: 'bg-sky-400', cls: 'bg-sky-100 text-sky-800 border-sky-200' },
};
// Ancienne directive à l'urgence inconnue : on l'affiche telle quelle, sans deviner.
const urgencyOf = (u?: string) => URGENCY[u as Urgency] || { label: 'Urgence non précisée', bar: 'bg-slate-300', cls: 'bg-slate-50 text-slate-600 border-slate-200' };

const ROLE_LABELS: Record<string, string> = {
  admin: 'Superadministrateur',
  direction: 'Direction',
  responsible: 'Responsable de chantier',
  secretary: 'Secrétaire',
  all: 'Tous les collaborateurs',
};
const ROLE_PLURALS: Record<string, string> = {
  admin: 'Superadministrateur',
  direction: 'Direction',
  responsible: 'Responsables de chantier',
  secretary: 'Secrétaires',
  all: 'Tous les collaborateurs',
};
const SECTORS = ['Imiter 1', 'Imiter 2', 'Imiter Est'];

const toDate = (v: any): Date => new Date(toMillis(v));
const ago = (v: any) => formatDistance(toDate(v), new Date(serverNow()), { addSuffix: true, locale: fr });
const frDate = (iso?: string) => (iso ? iso.split('-').reverse().join('/') : '');
const nameOfUser = (u: any) => u?.name || `${u?.prenom || ''} ${u?.nom || ''}`.trim() || u?.email || 'Utilisateur';

const formatDelay = (seconds: number) => {
  if (seconds < 60) return `${seconds} s`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `${hours} h ${String(mins % 60).padStart(2, '0')} min`;
  return `${Math.floor(hours / 24)} j`;
};

const inputCls = 'w-full px-3 py-2.5 bg-white border border-[#E8DDBE] rounded-xl text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#b8860b]/30 focus:border-[#b8860b]';
const labelCls = 'text-[11px] font-bold text-[#7C6A3E] block mb-1';
const goldBtn = 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white shadow-sm';

export const Messages: React.FC = () => {
  const { user, profile } = useAuth();
  const { siteConfig } = useSite();
  const [messages, setMessages] = useState<SystemMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const siteDisplayName = siteConfig?.name || 'SMI - Imiter';

  const [activeFolder, setActiveFolder] = useState<Folder>('inbox');
  const [statusFilter, setStatusFilter] = useState<Status | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearch = useDeferredValue(searchQuery);
  const [msgLimit, setMsgLimit] = useState(300);
  const [visibleCount, setVisibleCount] = useState(60);
  const [selectedId, setSelectedId] = useState<string>('');

  // Rédaction
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [composeTitle, setComposeTitle] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeTargetRole, setComposeTargetRole] = useState('responsible');
  const [composeTargetEmail, setComposeTargetEmail] = useState('');
  const [composeUrgency, setComposeUrgency] = useState<Urgency>('medium');
  const [composeCategory, setComposeCategory] = useState('exploitation');
  const [composeAttachments, setComposeAttachments] = useState<AttachmentFull[]>([]);
  const [composeValidUntil, setComposeValidUntil] = useState('');
  const [composeDeadlineDate, setComposeDeadlineDate] = useState('');
  const [composeDeadlinePoste, setComposeDeadlinePoste] = useState('');
  const [ctxKind, setCtxKind] = useState<'' | DirectiveContext['kind']>('');
  const [ctxChantierId, setCtxChantierId] = useState('');
  const [ctxSector, setCtxSector] = useState('');
  const [ctxDate, setCtxDate] = useState('');
  const [ctxPoste, setCtxPoste] = useState('');
  const [sending, setSending] = useState(false);
  const [composeSuccess, setComposeSuccess] = useState('');
  const [composeError, setComposeError] = useState('');

  // Détail : fil d'échanges, pièces jointes, réponse
  const [thread, setThread] = useState<ThreadPost[]>([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [threadWith, setThreadWith] = useState('');
  const [replyText, setReplyText] = useState('');
  const [replyAct, setReplyAct] = useState<ReplyAct | ''>('');
  const [replying, setReplying] = useState(false);
  const [replyError, setReplyError] = useState('');
  const [attachmentsFull, setAttachmentsFull] = useState<AttachmentFull[] | null>(null);
  const [printing, setPrinting] = useState(false);
  const [seen, setSeen] = useState<Record<string, string>>({});

  const [registeredUsers, setRegisteredUsers] = useState<any[]>([]);
  const [chantiers, setChantiers] = useState<any[]>([]);

  const role = profile?.role || '';
  const isAdminOrDirection = role === 'admin' || role === 'direction';
  const canCompose = isAdminOrDirection || role === 'secretary' || role === 'responsible';
  const myEmail = user?.email || '';
  const userEmailNorm = myEmail.toLowerCase().trim();
  const userEmailKey = emailKeyOf(myEmail);
  const myName = profile?.name || user?.displayName || 'Utilisateur';

  useEffect(() => { if (myEmail) setSeen(readSeen(myEmail)); }, [myEmail]);

  const isArchivedByMe = useCallback((msg: SystemMessage) => (msg.archivedBy || []).some(e => e.toLowerCase().trim() === userEmailNorm), [userEmailNorm]);
  const getSenderRoleLabel = (senderEmail?: string) => {
    if (!senderEmail) return '';
    const sender = registeredUsers.find(u => u.email && u.email.toLowerCase().trim() === senderEmail.toLowerCase().trim());
    return (sender?.role && ROLE_LABELS[sender.role]) || '';
  };

  // Temps réel : directives
  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'system_messages'), orderBy('createdAt', 'desc'), limit(msgLimit));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const msgs: SystemMessage[] = [];
      snapshot.forEach((d) => msgs.push({ id: d.id, ...d.data() } as SystemMessage));
      setMessages(msgs);
      setLoading(false);
    }, (err) => {
      setLoading(false);
      handleFirestoreError(err, OperationType.LIST, 'system_messages');
    });
    return () => unsubscribe();
  }, [user, msgLimit]);

  // Comptes (seuls les comptes peuvent recevoir une directive) et chantiers (rattachement)
  useEffect(() => {
    if (!user) return;
    const u1 = onSnapshot(collection(db, 'users'), (snap) => setRegisteredUsers(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), (err) => console.warn('Lecture des comptes impossible :', err));
    const u2 = onSnapshot(collection(db, 'chantiers'), (snap) => setChantiers(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), () => setChantiers([]));
    return () => { u1(); u2(); };
  }, [user]);

  // Directive préparée par une autre page (bouton « Créer une directive »)
  useEffect(() => {
    if (!canCompose) return;
    try {
      const raw = window.sessionStorage.getItem('compose-directive');
      if (!raw) return;
      window.sessionStorage.removeItem('compose-directive');
      const p = JSON.parse(raw);
      if (p.title) setComposeTitle(String(p.title));
      if (p.body) setComposeBody(String(p.body));
      if (p.context?.kind) {
        setCtxKind(p.context.kind);
        setCtxChantierId(p.context.chantierId || '');
        setCtxSector(p.context.sector || '');
        setCtxDate(p.context.date || '');
        setCtxPoste(p.context.poste || '');
      }
      setIsComposeOpen(true);
    } catch { /* rien à préparer */ }
  }, [canCompose]);

  useEffect(() => {
    if (!composeSuccess) return;
    const t = setTimeout(() => setComposeSuccess(''), 5000);
    return () => clearTimeout(t);
  }, [composeSuccess]);

  const selectedMessage = useMemo(() => messages.find(m => m.id === selectedId) || null, [messages, selectedId]);

  // ---- Destinataires précis : uniquement des comptes réels du rôle choisi (jamais un rapprochement de noms) ----
  const selectableRecipients = useMemo(() => {
    return registeredUsers
      .filter(u => u?.email && u.role && u.role !== 'pending' && !isAccountSuspended(u) && u.email.toLowerCase().trim() !== userEmailNorm)
      .filter(u => composeTargetRole === 'all' || u.role === composeTargetRole)
      .map(u => ({ email: String(u.email).toLowerCase().trim(), name: nameOfUser(u), role: u.role as string }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [registeredUsers, composeTargetRole, userEmailNorm]);

  const handleToggleArchive = async (msg: SystemMessage) => {
    if (!myEmail) return;
    try {
      const mine = (msg.archivedBy || []).filter(e => e.toLowerCase().trim() === userEmailNorm);
      await updateDoc(doc(db, 'system_messages', msg.id), mine.length > 0 ? { archivedBy: arrayRemove(...mine) } : { archivedBy: arrayUnion(userEmailNorm) });
      setSelectedId('');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `system_messages/${msg.id}`);
    }
  };

  const handleUpdateStatus = async (msgId: string, newStatus: Status) => {
    try { await updateDoc(doc(db, 'system_messages', msgId), { status: newStatus }); }
    catch (err) { handleFirestoreError(err, OperationType.UPDATE, `system_messages/${msgId}`); }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    Array.from(files).forEach((file: File) => {
      // Chaque pièce jointe a son propre document (limite Firestore ~1 Mo) : 650 Ko par fichier, 5 fichiers au plus.
      if (file.size > 650 * 1024) { setComposeError(`Le fichier ${file.name} dépasse la limite de 650 Ko.`); return; }
      const reader = new FileReader();
      reader.onload = (event) => {
        const dataUrl = event.target?.result as string;
        if (!dataUrl) return;
        setComposeAttachments((prev) => {
          if (prev.length >= 5) { setComposeError('5 pièces jointes au plus par directive.'); return prev; }
          return [...prev, { name: file.name, size: file.size, type: file.type || 'application/octet-stream', dataUrl }];
        });
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  // ---- Ouverture d'une directive : accusé (vrai destinataire seulement), fil, pièces jointes ----
  const allThreadsFor = useCallback((msg: SystemMessage) => isAdminOrDirection || isMessageSender(msg, myEmail), [isAdminOrDirection, myEmail]);

  const refreshThread = useCallback(async (msg: SystemMessage) => {
    setThreadLoading(true);
    try { setThread(await loadThread(msg.id, { mode: isAdminOrDirection ? 'all' : isMessageSender(msg, myEmail) ? 'sender' : 'recipient', myEmail })); }
    catch { setThread([]); }
    finally { setThreadLoading(false); }
  }, [isAdminOrDirection, myEmail]);

  // Fil en direct : dès qu'une réponse arrive (threadMeta change sur la directive ouverte), on recharge le fil affiché.
  const threadSig = selectedMessage ? JSON.stringify(selectedMessage.threadMeta || {}) : '';
  const lastThreadSig = useRef<{ id: string; sig: string }>({ id: '', sig: '' });
  useEffect(() => {
    if (!selectedMessage) { lastThreadSig.current = { id: '', sig: '' }; return; }
    const prev = lastThreadSig.current;
    lastThreadSig.current = { id: selectedMessage.id, sig: threadSig };
    if (prev.id === selectedMessage.id && prev.sig !== threadSig) refreshThread(selectedMessage);
  }, [threadSig, selectedMessage?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSelectMessage = async (msg: SystemMessage) => {
    setSelectedId(msg.id);
    setReplyText('');
    setReplyAct('');
    setReplyError('');
    setThread([]);
    setThreadWith('');
    setAttachmentsFull(msg.attachments && msg.attachments.length > 0 ? msg.attachments : (msg.attachmentsMeta && msg.attachmentsMeta.length > 0 ? null : []));
    const now = serverIso();
    markSeen(myEmail, msg.id, now);
    setSeen(s => ({ ...s, [msg.id]: now }));
    refreshThread(msg);
    if (msg.attachmentsMeta && msg.attachmentsMeta.length > 0 && !(msg.attachments && msg.attachments.length > 0)) {
      loadAttachments(msg.id).then(setAttachmentsFull).catch(() => setAttachmentsFull([]));
    }
    if (!hasRead(msg, myEmail) && userEmailKey && isAddressee(msg, myEmail, role)) {
      try {
        const delaySecs = msg.createdAt ? Math.max(0, Math.floor((serverNow() - toMillis(msg.createdAt)) / 1000)) : 0;
        await updateDoc(doc(db, 'system_messages', msg.id), {
          [`reads.${userEmailKey}.userEmail`]: myEmail,
          [`reads.${userEmailKey}.userName`]: myName,
          [`reads.${userEmailKey}.userRole`]: role || 'operator',
          [`reads.${userEmailKey}.readAt`]: serverIso(),
          [`reads.${userEmailKey}.delaySeconds`]: delaySecs,
        });
      } catch (err) {
        console.error("Enregistrement de l'accusé de lecture impossible :", err);
      }
    }
  };

  // ---- Réponse dans le fil ----
  const handleSendReply = async (msg: SystemMessage) => {
    const text = (replyText.trim() || (replyAct ? replyActOf(replyAct)!.text : '')).trim();
    if (!text) return;
    const iAmSender = isMessageSender(msg, myEmail);
    const withEmail = iAmSender ? threadWith : myEmail;
    if (!withEmail) { setReplyError('Choisissez la personne à qui répondre.'); return; }
    setReplying(true);
    setReplyError('');
    try {
      await postThreadReply({
        message: msg,
        withEmail,
        author: { email: myEmail, name: myName, role },
        text,
        act: !iAmSender && replyAct ? replyAct : undefined,
        isRecipient: !iAmSender,
      });
      if (!iAmSender && (msg.status || 'active') === 'active') {
        await updateDoc(doc(db, 'system_messages', msg.id), { status: 'in_progress' }).catch(() => undefined);
      }
      setReplyText('');
      setReplyAct('');
      const now = serverIso();
      markSeen(myEmail, msg.id, now);
      setSeen(s => ({ ...s, [msg.id]: now }));
      await refreshThread(msg);
    } catch (err: any) {
      setReplyError("La réponse n'a pas pu être envoyée. Vérifiez la connexion puis réessayez.");
      console.error('Réponse impossible :', err);
    } finally {
      setReplying(false);
    }
  };

  const resetCompose = () => {
    setComposeTitle(''); setComposeBody(''); setComposeTargetRole('responsible'); setComposeTargetEmail('');
    setComposeUrgency('medium'); setComposeCategory('exploitation'); setComposeAttachments([]);
    setComposeValidUntil(''); setComposeDeadlineDate(''); setComposeDeadlinePoste('');
    setCtxKind(''); setCtxChantierId(''); setCtxSector(''); setCtxDate(''); setCtxPoste('');
  };

  const composeContext = (): DirectiveContext | null => {
    if (ctxKind === 'chantier' && ctxChantierId) {
      const c = chantiers.find(x => x.id === ctxChantierId);
      return { kind: 'chantier', chantierId: ctxChantierId, chantierName: c?.name || ctxChantierId, ...(c?.sector ? { sector: c.sector } : {}) };
    }
    if (ctxKind === 'secteur' && ctxSector) return { kind: 'secteur', sector: ctxSector, ...(ctxPoste ? { poste: ctxPoste as any } : {}) };
    if (ctxKind === 'registre' && ctxDate) return { kind: 'registre', date: ctxDate, ...(ctxPoste ? { poste: ctxPoste as any } : {}) };
    return null;
  };

  const handleComposeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!composeTitle.trim() || !composeBody.trim() || !canCompose) return;
    if (!isAdminOrDirection && composeTargetRole === 'all') { setComposeError('La diffusion à tous est réservée à la Direction et au Superadmin.'); return; }
    if (composeValidUntil && composeValidUntil < todayServer()) { setComposeError("La date « en vigueur jusqu'au » est déjà passée."); return; }
    if (selectableRecipients.length === 0) { setComposeError('Aucun destinataire éligible : choisissez un autre rôle (les comptes suspendus ou en attente ne reçoivent pas de directive).'); return; }
    setSending(true);
    setComposeError('');
    try {
      const ref = await allocateDirectiveRef();
      const ctx = composeContext();
      const payload: Record<string, any> = {
        title: composeTitle.trim(),
        body: composeBody.trim(),
        senderEmail: myEmail,
        senderName: myName,
        createdAt: serverIso(),
        targetRole: composeTargetRole,
        targetChantier: siteDisplayName,
        targetShift: 'all',
        targetSector: 'all',
        category: composeCategory,
        urgency: composeUrgency,
        status: 'active',
        attachmentsMeta: composeAttachments.map(a => ({ name: a.name, size: a.size, type: a.type })),
        comments: [],
        reads: {},
        threadMeta: {},
      };
      if (ref) payload.ref = ref;
      if (composeTargetEmail) payload.targetUserEmail = composeTargetEmail;
      if (composeValidUntil) payload.validUntil = composeValidUntil;
      if (composeDeadlineDate) payload.deadline = { date: composeDeadlineDate, ...(composeDeadlinePoste ? { poste: composeDeadlinePoste } : {}) };
      if (ctx) payload.context = ctx;

      const created = await addDoc(collection(db, 'system_messages'), payload);
      let note = `Directive ${ref ? `${ref} ` : ''}envoyée. Vous la retrouvez dans « Envoyées ».`;
      if (composeAttachments.length > 0) {
        try { await saveAttachments(created.id, composeAttachments); }
        catch { note = `Directive ${ref ? `${ref} ` : ''}envoyée, mais les pièces jointes n'ont pas pu être enregistrées. Renvoyez-les dans une nouvelle directive.`; }
      }
      resetCompose();
      setIsComposeOpen(false);
      setComposeSuccess(note);
      setActiveFolder('sent');
      setStatusFilter(null);
      setSelectedId('');
    } catch (err) {
      setComposeError("La directive n'a pas pu être envoyée. Vérifiez la connexion puis réessayez.");
      handleFirestoreError(err, OperationType.CREATE, 'system_messages');
    } finally {
      setSending(false);
    }
  };

  // Suivi des accusés (expéditeur / Direction)
  const getTrackingStats = (msg: SystemMessage) => {
    const expected = getExpectedRecipients(msg, registeredUsers);
    const receipts = (msg.reads ? Object.values(msg.reads) : []).filter(r => !!r?.readAt && !isMessageSender(msg, r.userEmail));
    const totalReads = receipts.length;
    const totalReplies = receipts.filter(r => !!r.response || !!r.act).length;
    const totalExpected = Math.max(expected.length, totalReads);
    const readKeys = new Set(receipts.map(r => emailKeyOf(r.userEmail)));
    const pending = expected.filter(e => !readKeys.has(emailKeyOf(e.email)));
    const blocked = receipts.filter(r => r.act === 'bloque').length;
    return { totalExpected, totalReads, totalReplies, pending, receipts, blocked };
  };

  const recipientsLabelOf = (msg: SystemMessage) => {
    if (msg.targetUserEmail) {
      const u = registeredUsers.find(x => x.email && x.email.toLowerCase().trim() === msg.targetUserEmail!.toLowerCase().trim());
      return u ? nameOfUser(u) : msg.targetUserEmail;
    }
    const r = msg.targetRole === 'direction_technique' ? 'direction' : msg.targetRole;
    return ROLE_PLURALS[r] || r;
  };

  const handleExportCSV = () => {
    const headers = ['Référence', 'Date', 'Expéditeur', 'Objet', 'Urgence', 'Catégorie', 'Destinataires', 'Statut', 'En vigueur jusqu’au', 'Concerne', 'Attendus', 'Lus', 'Réponses', 'Bloqués', 'Pièces jointes'];
    const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filteredMessages.map((m) => {
      const s = getTrackingStats(m);
      return [q(m.ref || ''), q(m.createdAt ? format(toDate(m.createdAt), 'dd/MM/yyyy HH:mm') : ''), q(m.senderName), q(m.title), q(urgencyOf(m.urgency).label), q(categoryOf(m.category).label),
        q(recipientsLabelOf(m)), q(statusOf(m.status).label), q(frDate(m.validUntil)), q(contextLabel(m.context)),
        s.totalExpected, s.totalReads, s.totalReplies, s.blocked, (m.attachmentsMeta?.length || m.attachments?.length || 0)].join(';');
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

  // ---- Dossiers : une seule règle par dossier ----
  //  Reçues   : je suis destinataire (même règle que le compteur et la fenêtre d'alerte), non archivée.
  //  Envoyées : j'en suis l'expéditeur.
  //  Archives : je suis destinataire et je l'ai archivée.
  //  Suivi    : (Direction / Superadmin) toutes les directives, pour le contrôle.
  const inFolder = useCallback((msg: SystemMessage, folder: Folder) => {
    if (folder === 'sent') return isMessageSender(msg, myEmail);
    if (folder === 'suivi') return isAdminOrDirection;
    if (!isAddressee(msg, myEmail, role)) return false;
    return folder === 'archive' ? isArchivedByMe(msg) : !isArchivedByMe(msg);
  }, [myEmail, role, isAdminOrDirection, isArchivedByMe]);

  const hasNewReply = useCallback((msg: SystemMessage) => {
    const last = lastForeignActivity(msg, myEmail, allThreadsFor(msg));
    return !!last && (!seen[msg.id] || last > seen[msg.id]);
  }, [myEmail, allThreadsFor, seen]);

  const unreadCount = messages.filter(m => isAddressee(m, myEmail, role) && !isArchivedByMe(m) && !hasRead(m, myEmail)).length;
  const sentNewReplies = messages.filter(m => isMessageSender(m, myEmail) && hasNewReply(m)).length;
  const archiveCount = messages.filter(m => inFolder(m, 'archive')).length;

  // Consignes en vigueur qui me concernent
  const inForce = useMemo(() => {
    const today = todayServer();
    const rank: Record<string, number> = { critical: 0, medium: 1, low: 2 };
    return messages
      .filter(m => isInForce(m, today) && (isAddressee(m, myEmail, role) || isMessageSender(m, myEmail) || isAdminOrDirection))
      .sort((a, b) => (rank[a.urgency] ?? 3) - (rank[b.urgency] ?? 3) || (a.validUntil || '').localeCompare(b.validUntil || ''));
  }, [messages, myEmail, role, isAdminOrDirection]);

  const filteredMessages = useMemo(() => {
    const q = deferredSearch.toLowerCase().trim();
    return messages
      .filter((msg) => {
        if (!inFolder(msg, activeFolder)) return false;
        if (statusFilter && (msg.status || 'active') !== statusFilter) return false;
        if (q) {
          const hay = `${msg.ref || ''} ${msg.title || ''} ${msg.body || ''} ${msg.senderName || ''} ${categoryOf(msg.category).label} ${recipientsLabelOf(msg)} ${contextLabel(msg.context)}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, activeFolder, statusFilter, deferredSearch, inFolder, registeredUsers]);

  const folders: { key: Folder; label: string; icon: React.ReactNode; count: number; alert?: boolean }[] = [
    { key: 'inbox', label: 'Reçues', icon: <Inbox className="w-4 h-4" />, count: unreadCount, alert: true },
    { key: 'sent', label: 'Envoyées', icon: <Send className="w-4 h-4" />, count: sentNewReplies, alert: true },
    { key: 'archive', label: 'Archives', icon: <Archive className="w-4 h-4" />, count: archiveCount },
    ...(isAdminOrDirection ? [{ key: 'suivi' as Folder, label: 'Suivi', icon: <ListChecks className="w-4 h-4" />, count: 0 }] : []),
  ];

  // ---- Note de service (PDF A4) ----
  const openPrint = async (msg: SystemMessage) => {
    if (printing) return;
    const win = window.open('', '_blank');
    if (!win) return;
    setPrinting(true);
    try {
      const [{ default: libSrc }, { buildDirectivePrintHtml }] = await Promise.all([
        import('html2pdf.js/dist/html2pdf.bundle.min.js?raw'),
        import('../lib/directivePrint'),
      ]);
      const stats = getTrackingStats(msg);
      const data: DirectivePrintData = {
        ref: msg.ref || null,
        title: msg.title,
        body: msg.body,
        sender: msg.senderName,
        senderRole: getSenderRoleLabel(msg.senderEmail),
        date: format(toDate(msg.createdAt), "dd/MM/yyyy 'à' HH:mm"),
        recipients: recipientsLabelOf(msg),
        urgency: urgencyOf(msg.urgency).label,
        category: categoryOf(msg.category).label,
        validity: frDate(msg.validUntil),
        deadline: msg.deadline?.date ? `${frDate(msg.deadline.date)}${msg.deadline.poste ? ` · ${POSTE_LABELS[msg.deadline.poste] || msg.deadline.poste}` : ''}` : '',
        context: contextLabel(msg.context),
        attachments: (msg.attachmentsMeta || msg.attachments || []).map(a => a.name),
        receipts: stats.receipts.map(r => ({
          name: r.userName,
          readAt: r.readAt ? format(new Date(r.readAt), 'dd/MM/yyyy HH:mm') : '',
          act: replyActOf(r.act)?.label || '',
          response: r.response || '',
        })),
        pending: stats.pending.map(p => p.name),
      };
      win.document.write(buildDirectivePrintHtml(data, {
        libSrc,
        logoUrl: new URL(excellenceLogoImg, window.location.href).href,
        generatedAt: format(new Date(serverNow()), 'dd/MM/yyyy HH:mm'),
        site: siteDisplayName,
      }));
      win.document.close();
    } catch {
      win.close();
    } finally {
      setPrinting(false);
    }
  };

  // ─────────────────────────────── Rendu ───────────────────────────────
  const renderDetail = (msg: SystemMessage) => {
    const stats = getTrackingStats(msg);
    const iAmSender = isMessageSender(msg, myEmail);
    const showTracking = isAdminOrDirection || iAmSender;
    const iAmRecipient = isAddressee(msg, myEmail, role);
    const myReceipt = myReceiptOf(msg, myEmail) as ReadReceipt | undefined;
    const cat = categoryOf(msg.category);
    const st = statusOf(msg.status);
    const urg = urgencyOf(msg.urgency);
    const archived = isArchivedByMe(msg);
    const attMeta = msg.attachmentsMeta && msg.attachmentsMeta.length > 0 ? msg.attachmentsMeta : (msg.attachments || []);

    // Fils : regroupés par destinataire
    const conversations = new Map<string, { email: string; name: string; posts: ThreadPost[] }>();
    thread.forEach(p => {
      const c = conversations.get(p.withKey) || { email: p.withEmail, name: '', posts: [] };
      if (p.authorEmail === p.withEmail) c.name = p.authorName;
      c.posts.push(p);
      conversations.set(p.withKey, c);
    });
    // L'expéditeur (ou la Direction) peut écrire en premier à n'importe quel destinataire attendu, même s'il n'a pas encore répondu.
    if (iAmSender || isAdminOrDirection) {
      getExpectedRecipients(msg, registeredUsers).forEach(r => {
        const k = emailKeyOf(r.email);
        if (!conversations.has(k)) conversations.set(k, { email: r.email, name: r.name, posts: [] });
      });
    }
    conversations.forEach(c => { if (!c.name) c.name = msg.reads?.[emailKeyOf(c.email)]?.userName || c.email; });
    const myConversation = conversations.get(userEmailKey);
    const shownPosts = iAmRecipient && !iAmSender ? (myConversation?.posts || []) : (threadWith ? conversations.get(emailKeyOf(threadWith))?.posts || [] : []);
    const legacyResponse = iAmRecipient && !myConversation && myReceipt?.response ? myReceipt.response : '';
    const canWrite = (iAmRecipient && !iAmSender) || (iAmSender && !!threadWith);

    return (
      <div className="flex flex-col h-full">
        {/* Barre d'actions */}
        <div className="px-4 sm:px-6 py-3 border-b border-[#F1E6C6] bg-[#FFFDF6] flex items-center justify-between gap-2 flex-wrap">
          <button onClick={() => setSelectedId('')} className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E8DDBE] text-xs font-bold text-slate-700 hover:bg-white">
            <ChevronLeft className="w-4 h-4" /> Retour
          </button>
          <div className="flex items-center gap-2 flex-wrap">
            {msg.ref && <span className="font-mono text-[11px] font-black text-[#7C6A3E] bg-white border border-[#E2C675] rounded-full px-2.5 py-1">{msg.ref}</span>}
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold ${urg.cls}`}>{urg.label}</span>
            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-bold ${cat.cls}`}>{cat.icon} {cat.label}</span>
          </div>
          <div className="flex items-center gap-2 ml-auto">
            {isAdminOrDirection ? (
              <select value={msg.status || 'active'} onChange={(e) => handleUpdateStatus(msg.id, e.target.value as Status)} className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer focus:outline-none ${st.cls}`} aria-label="Statut de la directive">
                {STATUSES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            ) : (
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold ${st.cls}`}><span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} /> {st.label}</span>
            )}
            <button onClick={() => openPrint(msg)} disabled={printing} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2C675] bg-white text-xs font-bold text-[#7C6A3E] hover:bg-[#FFF8E1] disabled:opacity-60">
              <Printer className="w-4 h-4" /> {printing ? 'Préparation…' : 'Note de service'}
            </button>
            {iAmRecipient && (
              <button onClick={() => handleToggleArchive(msg)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E8DDBE] bg-white text-xs font-bold text-slate-700 hover:bg-[#FFF8E1]">
                <Archive className="w-4 h-4" /> {archived ? 'Désarchiver' : 'Archiver'}
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* Expéditeur */}
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-[#FFF3D0] border border-[#E2C675] text-[#8a6508] flex items-center justify-center font-black text-base uppercase shrink-0">
              {(msg.senderName || '?').charAt(0)}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">
                {msg.senderName}
                {getSenderRoleLabel(msg.senderEmail) && <span className="ml-2 text-[10px] font-bold text-[#7C6A3E] bg-[#FFF8E1] border border-[#F1E6C6] px-2 py-0.5 rounded-full">{getSenderRoleLabel(msg.senderEmail)}</span>}
              </p>
              <p className="text-xs text-slate-500">{format(toDate(msg.createdAt), "d MMMM yyyy 'à' HH:mm", { locale: fr })} · À : {recipientsLabelOf(msg)}</p>
            </div>
          </div>

          {/* Validité, échéance, contexte */}
          {(msg.validUntil || msg.deadline?.date || msg.context) && (
            <div className="flex flex-wrap gap-2">
              {msg.validUntil && (
                <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11px] font-bold ${isInForce(msg) ? 'bg-[#FFF8E1] border-[#E2C675] text-[#7C6A3E]' : 'bg-slate-50 border-slate-200 text-slate-500'}`}>
                  <Pin className="w-3.5 h-3.5" /> {isInForce(msg) ? `En vigueur jusqu'au ${frDate(msg.validUntil)}` : msg.status === 'closed' ? 'Consigne clôturée' : `Expirée le ${frDate(msg.validUntil)}`}
                </span>
              )}
              {msg.deadline?.date && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border bg-rose-50 border-rose-200 text-rose-800 text-[11px] font-bold">
                  <CalendarClock className="w-3.5 h-3.5" /> À appliquer avant le {frDate(msg.deadline.date)}{msg.deadline.poste ? ` · ${POSTE_LABELS[msg.deadline.poste] || msg.deadline.poste}` : ''}
                </span>
              )}
              {msg.context && (
                <button type="button" onClick={() => openContext(msg.context)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border bg-white border-[#E8DDBE] text-slate-700 text-[11px] font-bold hover:bg-[#FFF8E1] cursor-pointer">
                  <MapPin className="w-3.5 h-3.5 text-[#9C7A2B]" /> Concerne : {contextLabel(msg.context)} <ArrowUpRight className="w-3.5 h-3.5 text-[#9C7A2B]" />
                </button>
              )}
            </div>
          )}

          {/* Objet + contenu */}
          <div>
            <h2 className="text-xl font-extrabold text-slate-900 leading-snug">{msg.title}</h2>
            <p className="mt-3 text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">{msg.body}</p>
          </div>

          {/* Pièces jointes (chargées à l'ouverture) */}
          {attMeta.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-[#7C6A3E] flex items-center gap-1.5"><Paperclip className="w-3.5 h-3.5" /> Pièces jointes ({attMeta.length})</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {attMeta.map((meta, i) => {
                  const full = attachmentsFull?.find(a => a.name === meta.name && a.size === meta.size) || (attachmentsFull ? attachmentsFull[i] : undefined);
                  const inner = (
                    <>
                      {full && meta.type.startsWith('image/') ? (
                        <img src={full.dataUrl} alt={meta.name} className="w-12 h-12 object-cover rounded-lg border border-[#EBDDB2]" />
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-white border border-[#EBDDB2] flex items-center justify-center"><FileText className="w-5 h-5 text-[#9C7A2B]" /></div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-800 truncate">{meta.name}</p>
                        <p className="text-[11px] text-slate-500">{meta.size < 1024 ? '< 1' : Math.round(meta.size / 1024)} Ko{attachmentsFull === null ? ' · chargement…' : !full ? ' · indisponible' : ''}</p>
                      </div>
                      {full && <Download className="w-4 h-4 text-[#9C7A2B] shrink-0" />}
                    </>
                  );
                  return full ? (
                    <a key={i} href={full.dataUrl} download={meta.name} className="flex items-center gap-3 p-3 bg-[#FFFDF6] hover:bg-[#FFF8E1] border border-[#EBDDB2] rounded-xl transition-colors">{inner}</a>
                  ) : (
                    <div key={i} className="flex items-center gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl opacity-80">{inner}</div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Anciennes notes de suivi (lecture seule) */}
          {msg.comments && msg.comments.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-[#7C6A3E] flex items-center gap-1.5"><MessageSquarePlus className="w-3.5 h-3.5" /> Notes de suivi ({msg.comments.length})</p>
              {msg.comments.map((c) => (
                <div key={c.id} className="p-3 bg-[#FFFDF6] border border-[#EBDDB2] rounded-xl">
                  <div className="flex items-center justify-between gap-2"><span className="text-xs font-bold text-slate-800">{c.senderName}</span><span className="text-[11px] text-slate-400">{format(new Date(c.createdAt), 'dd/MM/yyyy HH:mm')}</span></div>
                  <p className="text-xs text-slate-700 mt-1 whitespace-pre-wrap">{c.text}</p>
                </div>
              ))}
            </div>
          )}

          {/* Suivi des lectures (expéditeur / Direction) */}
          {showTracking && (
            <div className="space-y-3 pt-5 border-t border-[#F1E6C6]">
              <p className="text-xs font-bold text-[#7C6A3E] flex items-center gap-1.5"><Eye className="w-3.5 h-3.5" /> Suivi des lectures</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  ['Lus', `${stats.totalReads}`, ` / ${stats.totalExpected}`, 'bg-sky-50 border-sky-100 text-sky-900'],
                  ['Réponses', `${stats.totalReplies}`, ` / ${stats.totalExpected}`, 'bg-emerald-50 border-emerald-100 text-emerald-900'],
                  ['Bloqués', `${stats.blocked}`, '', stats.blocked > 0 ? 'bg-rose-50 border-rose-100 text-rose-900' : 'bg-slate-50 border-slate-200 text-slate-700'],
                  ['Pas encore lus', `${stats.pending.length}`, '', stats.pending.length > 0 ? 'bg-amber-50 border-amber-100 text-amber-900' : 'bg-slate-50 border-slate-200 text-slate-700'],
                ].map(([l, v, s, cls]) => (
                  <div key={l} className={`p-3 rounded-xl border ${cls}`}>
                    <p className="text-[11px] font-bold opacity-80">{l}</p>
                    <p className="text-lg font-black">{v}<span className="text-xs font-bold opacity-70">{s}</span></p>
                  </div>
                ))}
              </div>
              {stats.receipts.length === 0 && stats.pending.length === 0 ? (
                <p className="text-xs text-slate-400 italic">Aucun destinataire identifié pour le moment.</p>
              ) : (
                <div className="divide-y divide-[#F5EED8] border border-[#EBDDB2] rounded-xl overflow-hidden bg-white">
                  {stats.receipts.map((r) => {
                    const act = replyActOf(r.act);
                    const conv = conversations.get(emailKeyOf(r.userEmail));
                    return (
                      <div key={r.userEmail} className="p-3 flex gap-3">
                        <CheckCircle2 className={`w-4 h-4 mt-0.5 shrink-0 ${r.act === 'bloque' ? 'text-rose-500' : r.response || r.act ? 'text-emerald-500' : 'text-sky-500'}`} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <p className="text-xs font-bold text-slate-800 truncate">{r.userName}</p>
                            <span className="text-[11px] text-slate-400 shrink-0 flex items-center gap-1"><Clock className="w-3 h-3" /> lu après {formatDelay(r.delaySeconds || 0)}</span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2">
                            {act && <span className={`inline-flex items-center gap-1 text-[10px] font-bold border rounded-full px-2 py-0.5 ${act.cls}`}><span className={`w-1.5 h-1.5 rounded-full ${act.dot}`} />{act.label}</span>}
                            {!act && !r.response && <span className="text-[11px] text-slate-500">Lu, pas encore de réponse</span>}
                            {conv && <button type="button" onClick={() => setThreadWith(conv.email)} className="text-[11px] font-bold text-[#7C6A3E] underline underline-offset-2 cursor-pointer">Voir l'échange ({conv.posts.length})</button>}
                          </div>
                          {r.response && !conv && <p className="mt-1 text-xs text-slate-700 bg-emerald-50 border border-emerald-100 rounded-lg px-2.5 py-1.5 whitespace-pre-wrap">{r.response}</p>}
                        </div>
                      </div>
                    );
                  })}
                  {stats.pending.map((p) => (
                    <div key={p.email} className="p-3 flex items-center gap-3">
                      <EyeOff className="w-4 h-4 text-amber-500 shrink-0" />
                      <div className="min-w-0 flex-1"><p className="text-xs font-bold text-slate-800 truncate">{p.name}</p><p className="text-[11px] text-slate-400 truncate">{p.email}</p></div>
                      <span className="text-[11px] font-bold text-amber-700">Pas encore lu</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Échanges */}
          {(iAmRecipient || showTracking) && (
            <div className="pt-5 border-t border-[#F1E6C6] space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-xs font-bold text-[#7C6A3E] flex items-center gap-1.5"><MessageSquarePlus className="w-3.5 h-3.5" /> Échanges {threadLoading && <RefreshCw className="w-3 h-3 animate-spin" />}</p>
                {(iAmSender || isAdminOrDirection) && conversations.size > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {Array.from(conversations.values()).map(c => (
                      <button key={c.email} type="button" onClick={() => setThreadWith(c.email)}
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-full border cursor-pointer ${threadWith === c.email ? `${goldBtn} border-transparent` : 'bg-white border-[#E8DDBE] text-slate-600 hover:bg-[#FFF8E1]'}`}>
                        {c.name} · {c.posts.length}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {(iAmSender || isAdminOrDirection) && !iAmRecipient && conversations.size === 0 && !threadLoading && (
                <p className="text-xs text-slate-400 italic">Aucun échange pour le moment.</p>
              )}
              {(iAmSender || isAdminOrDirection) && !iAmRecipient && conversations.size > 0 && !threadWith && (
                <p className="text-xs text-slate-500">Choisissez une personne pour lire l'échange{iAmSender ? ' et lui répondre' : ''}.</p>
              )}

              {legacyResponse && (
                <div className="flex justify-end"><div className="max-w-[85%] rounded-2xl rounded-br-md px-4 py-2.5 bg-[#FFF3D0] border border-[#E2C675] text-sm text-slate-800 whitespace-pre-wrap">{legacyResponse}</div></div>
              )}
              {shownPosts.length > 0 && (
                <div className="space-y-2.5">
                  {shownPosts.map(p => {
                    const mine = p.authorEmail === userEmailNorm;
                    const act = replyActOf(p.act);
                    return (
                      <div key={p.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 border ${mine ? 'rounded-br-md bg-[#FFF3D0] border-[#E2C675]' : 'rounded-bl-md bg-white border-[#EBDDB2]'}`}>
                          <div className="flex items-center gap-2 text-[10px] font-bold text-slate-500 mb-1">
                            <span className="text-slate-700">{mine ? 'Vous' : p.authorName}</span>
                            <span>{format(new Date(p.createdAt), 'dd/MM HH:mm')}</span>
                            {act && <span className={`inline-flex items-center gap-1 border rounded-full px-1.5 py-0.5 ${act.cls}`}><span className={`w-1.5 h-1.5 rounded-full ${act.dot}`} />{act.label}</span>}
                          </div>
                          <p className="text-sm text-slate-800 whitespace-pre-wrap">{p.text}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {canWrite && (
                <div className="space-y-2.5">
                  {iAmRecipient && !iAmSender && (
                    <div className="flex flex-wrap gap-2">
                      {REPLY_ACTS.map(a => (
                        <button key={a.key} type="button" onClick={() => setReplyAct(replyAct === a.key ? '' : a.key)} aria-pressed={replyAct === a.key}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-[11px] font-bold transition-colors cursor-pointer ${replyAct === a.key ? a.cls + ' ring-2 ring-offset-1 ring-[#E2C675]' : 'bg-white border-[#E8DDBE] text-slate-700 hover:bg-[#FFF8E1]'}`}>
                          <span className={`w-2 h-2 rounded-full ${a.dot}`} /> {a.label}
                        </button>
                      ))}
                    </div>
                  )}
                  <textarea
                    rows={3}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !replying) { e.preventDefault(); handleSendReply(msg); } }}
                    placeholder={iAmSender ? `Votre réponse à ${conversations.get(emailKeyOf(threadWith))?.name || ''}… (Ctrl + Entrée pour envoyer)` : 'Votre message (facultatif si vous choisissez une réponse ci-dessus)… (Ctrl + Entrée)'}
                    className={inputCls}
                  />
                  {replyError && <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{replyError}</p>}
                  <div className="flex justify-end">
                    <button onClick={() => handleSendReply(msg)} disabled={replying || (!replyText.trim() && !replyAct)} className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold disabled:opacity-40 cursor-pointer ${goldBtn}`}>
                      {replying ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Envoyer
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  // ---- Aperçu en direct de la note dans la rédaction ----
  const previewCtx = composeContext();
  const previewRecipients = composeTargetEmail
    ? selectableRecipients.find(r => r.email === composeTargetEmail)?.name || composeTargetEmail
    : ROLE_PLURALS[composeTargetRole] || composeTargetRole;

  return (
    <div className="space-y-6 font-sans" id="messages_page_wrapper">
      {composeSuccess && (
        <div className="flex items-center gap-2.5 p-4 bg-emerald-50 border border-emerald-200 rounded-2xl shadow-sm" role="status">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <p className="text-sm font-bold text-emerald-800">{composeSuccess}</p>
        </div>
      )}

      {/* En-tête */}
      <div className="p-6 md:p-8 rounded-3xl border border-amber-500/30 shadow-xl relative overflow-hidden" id="messages-header-banner">
        <div className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none" style={{ backgroundImage: `url(${bannerExcellenceImg})` }} />
        <div className="relative z-10 flex flex-col items-center text-center gap-3">
          <div className="subtle-glow-line w-full max-w-2xl opacity-80" />
          <h1 className="gold-title select-none text-[18px] sm:text-xl md:text-[22px] tracking-[0.06em] leading-none">Directives & Messages</h1>
          <div className="subtle-glow-line w-full max-w-2xl opacity-80" />
          <p className="uppercase tracking-[0.2em] text-[9px] md:text-[10px] font-extrabold text-slate-700">HYDROMINES • Directives, accusés de lecture et échanges</p>
          <div className="flex items-center justify-center gap-3 flex-wrap mt-1">
            {unreadCount > 0 && (
              <span className="inline-flex items-center gap-1.5 bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold px-3 py-2 rounded-xl">
                <AlertTriangle className="w-3.5 h-3.5" /> {unreadCount} non lue{unreadCount > 1 ? 's' : ''}
              </span>
            )}
            {canCompose && (
              <button onClick={() => { setComposeError(''); setIsComposeOpen(true); }} className={`px-5 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider flex items-center gap-2 cursor-pointer hover:brightness-105 transition ${goldBtn}`} id="btn_compose_directive">
                <Send className="w-4 h-4" /> {isAdminOrDirection ? 'Diffuser une directive' : 'Écrire un message'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Consignes en vigueur */}
      {inForce.length > 0 && (
        <div className="rounded-3xl border border-[#E2C675] bg-gradient-to-br from-[#FFFDF6] via-white to-[#FFF8E1] p-4 sm:p-5 space-y-3">
          <p className="text-[10px] font-black uppercase tracking-wider text-[#9C7A2B] flex items-center gap-1.5"><Pin className="w-3.5 h-3.5" /> Consignes en vigueur · {inForce.length}</p>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {inForce.map(m => {
              const urg = urgencyOf(m.urgency);
              return (
                <button key={m.id} type="button" onClick={() => { setActiveFolder(isAddressee(m, myEmail, role) ? (isArchivedByMe(m) ? 'archive' : 'inbox') : isMessageSender(m, myEmail) ? 'sent' : 'suivi'); handleSelectMessage(m); }}
                  className="relative shrink-0 w-72 text-left bg-white border border-[#EBDDB2] rounded-2xl pl-4 pr-3 py-3 hover:bg-[#FFFBF0] cursor-pointer">
                  <span className={`absolute left-0 top-3 bottom-3 w-1 rounded-r ${urg.bar}`} />
                  <p className="text-[10px] font-bold text-slate-500 flex items-center gap-1.5">{m.ref && <span className="font-mono text-[#7C6A3E]">{m.ref}</span>} jusqu'au {frDate(m.validUntil)}</p>
                  <p className="text-sm font-extrabold text-slate-900 truncate mt-0.5">{m.title}</p>
                  {m.context && <p className="text-[11px] text-slate-500 truncate mt-0.5">{contextLabel(m.context)}</p>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Messagerie : liste + détail */}
      <div className="bg-white rounded-3xl border border-[#EBDDB2] shadow-sm overflow-hidden grid grid-cols-1 lg:grid-cols-[380px_1fr] min-h-[680px]" id="messages_workspace">
        <div className={`${selectedMessage ? 'hidden lg:flex' : 'flex'} flex-col border-r border-[#F1E6C6] bg-[#FFFDF6] min-w-0`}>
          <div className="p-4 space-y-3 bg-white border-b border-[#F1E6C6]">
            <div className={`grid ${folders.length === 4 ? 'grid-cols-4' : 'grid-cols-3'} gap-1 p-1 bg-[#F6F1E3] border border-[#E8DDBE] rounded-xl`}>
              {folders.map((f) => (
                <button key={f.key} onClick={() => { setActiveFolder(f.key); setSelectedId(''); setVisibleCount(60); }}
                  className={`relative flex items-center justify-center gap-1 py-2 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${activeFolder === f.key ? `${goldBtn}` : 'text-[#7C6A3E] hover:text-[#4A3A16]'}`}>
                  {f.icon} {f.label}
                  {f.count > 0 && <span className={`text-[10px] font-black px-1.5 rounded-full ${f.alert ? 'bg-rose-600 text-white' : activeFolder === f.key ? 'text-white/90' : 'text-slate-400'}`}>{f.count}</span>}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input type="text" placeholder="Rechercher une référence, un objet, un auteur…" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-3 py-2 bg-[#FFFDF6] focus:bg-white border border-[#E8DDBE] focus:border-[#b8860b] rounded-xl text-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#b8860b]/30" />
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button onClick={() => setStatusFilter(null)} className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${!statusFilter ? `${goldBtn} border-transparent` : 'bg-white text-slate-500 border-[#E8DDBE] hover:bg-[#FFF8E1]'}`}>Toutes</button>
              {STATUSES.map((s) => (
                <button key={s.key} onClick={() => setStatusFilter(statusFilter === s.key ? null : s.key)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${statusFilter === s.key ? `${goldBtn} border-transparent` : 'bg-white text-slate-500 border-[#E8DDBE] hover:bg-[#FFF8E1]'}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} /> {s.short}
                </button>
              ))}
              {isAdminOrDirection && (
                <button onClick={handleExportCSV} className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border border-[#E8DDBE] bg-white text-slate-600 hover:bg-[#FFF8E1] cursor-pointer" title="Télécharger le registre des directives (CSV)">
                  <Download className="w-3 h-3" /> CSV
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="p-16 flex flex-col items-center gap-3"><RefreshCw className="w-7 h-7 text-[#b8860b] animate-spin" /><p className="text-xs font-semibold text-slate-500">Chargement…</p></div>
            ) : filteredMessages.length === 0 ? (
              <div className="p-16 text-center flex flex-col items-center gap-3">
                <Inbox className="w-10 h-10 text-[#E2C675]" />
                <p className="text-sm font-bold text-slate-600">Aucun message ici</p>
                <p className="text-xs text-slate-400">{searchQuery || statusFilter ? 'Aucun résultat pour ces critères.' : activeFolder === 'inbox' ? 'Les directives qui vous sont adressées apparaîtront ici.' : 'Rien pour le moment.'}</p>
                {messages.length >= msgLimit && (
                  <button type="button" onClick={() => setMsgLimit(l => l + 300)} className="mt-1 px-3 py-1.5 bg-white hover:bg-[#FFF8E1] text-slate-600 border border-[#E8DDBE] rounded-lg font-extrabold uppercase text-[10px] tracking-wider cursor-pointer">Charger les messages plus anciens</button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-[#F5EED8]">
                {filteredMessages.slice(0, visibleCount).map((msg) => {
                  const unread = activeFolder === 'inbox' && !hasRead(msg, myEmail);
                  const newReply = hasNewReply(msg);
                  const isSelected = selectedId === msg.id;
                  const cat = categoryOf(msg.category);
                  const urg = urgencyOf(msg.urgency);
                  const stats = activeFolder === 'sent' || activeFolder === 'suivi' ? getTrackingStats(msg) : null;
                  return (
                    <button key={msg.id} onClick={() => handleSelectMessage(msg)} className={`w-full text-left relative pl-5 pr-4 py-3.5 transition-colors cursor-pointer ${isSelected ? 'bg-[#FFF3D0]' : 'bg-white hover:bg-[#FFFBF0]'}`}>
                      <span className={`absolute left-0 top-0 bottom-0 w-1 ${urg.bar}`} />
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-xs truncate ${unread ? 'font-black text-slate-900' : 'font-semibold text-slate-600'}`}>
                          {unread && <span className="inline-block w-2 h-2 rounded-full bg-rose-500 mr-1.5 align-middle" />}
                          {activeFolder === 'sent' ? `À : ${recipientsLabelOf(msg)}` : activeFolder === 'suivi' ? `${msg.senderName} → ${recipientsLabelOf(msg)}` : msg.senderName}
                        </span>
                        <span className="text-[11px] text-slate-400 shrink-0">{ago(msg.createdAt)}</span>
                      </div>
                      <p className={`mt-0.5 text-sm truncate ${unread ? 'font-extrabold text-slate-900' : 'font-bold text-slate-700'}`}>{msg.title}</p>
                      <p className="text-xs text-slate-500 truncate">{msg.body}</p>
                      <div className="mt-2 flex items-center gap-2 flex-wrap">
                        {msg.ref && <span className="font-mono text-[10px] font-bold text-[#7C6A3E]">{msg.ref}</span>}
                        <span className={`inline-flex items-center gap-1 text-[10px] font-bold border rounded-full px-2 py-0.5 ${cat.cls}`}>{cat.icon} {cat.label}</span>
                        {msg.urgency === 'critical' && <span className="text-[10px] font-bold text-rose-700 bg-rose-100 border border-rose-200 rounded-full px-2 py-0.5">Critique</span>}
                        {isInForce(msg) && <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#7C6A3E] bg-[#FFF8E1] border border-[#E9D49A] rounded-full px-2 py-0.5"><Pin className="w-2.5 h-2.5" /> En vigueur</span>}
                        {newReply && <span className="text-[10px] font-bold text-white bg-[#b8860b] rounded-full px-2 py-0.5">Nouvelle réponse</span>}
                        {((msg.attachmentsMeta?.length || 0) + (msg.attachments?.length || 0)) > 0 && <span className="inline-flex items-center gap-0.5 text-[11px] text-slate-400"><Paperclip className="w-3 h-3" />{(msg.attachmentsMeta?.length || 0) + (msg.attachments?.length || 0)}</span>}
                        {stats ? (
                          <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-bold text-slate-500"><Eye className="w-3 h-3" /> {stats.totalReads}/{stats.totalExpected}{stats.blocked > 0 && <span className="text-rose-600"> · {stats.blocked} bloqué{stats.blocked > 1 ? 's' : ''}</span>}</span>
                        ) : (
                          <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-slate-400"><span className={`w-1.5 h-1.5 rounded-full ${statusOf(msg.status).dot}`} /> {statusOf(msg.status).one}</span>
                        )}
                      </div>
                    </button>
                  );
                })}
                {(filteredMessages.length > visibleCount || messages.length >= msgLimit) && (
                  <div className="p-3 text-center bg-[#FFFDF6]">
                    <button type="button" onClick={() => { if (filteredMessages.length > visibleCount) setVisibleCount(v => v + 60); else setMsgLimit(l => l + 300); }}
                      className="px-3 py-1.5 bg-white hover:bg-[#FFF8E1] text-slate-600 border border-[#E8DDBE] rounded-lg font-extrabold uppercase text-[10px] tracking-wider cursor-pointer">
                      {filteredMessages.length > visibleCount ? 'Afficher plus' : 'Charger les messages plus anciens'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className={`${selectedMessage ? 'flex' : 'hidden lg:flex'} flex-col bg-white min-w-0`}>
          {selectedMessage ? renderDetail(selectedMessage) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 p-10">
              <div className="w-16 h-16 rounded-2xl bg-[#FFF8E1] border border-[#F1E6C6] flex items-center justify-center"><Inbox className="w-8 h-8 text-[#E2C675]" /></div>
              <p className="text-sm font-bold text-slate-600">Sélectionnez un message</p>
              <p className="text-xs text-slate-400 max-w-xs">Son contenu, ses pièces jointes, le suivi des lectures et les échanges s'afficheront ici.</p>
            </div>
          )}
        </div>
      </div>

      {/* Rédaction, avec l'aperçu de la note en direct */}
      {isComposeOpen && (
        <div className="fixed inset-0 z-50 bg-[#FFFDF6]/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setIsComposeOpen(false)}>
          <form onSubmit={handleComposeSubmit} onClick={(e) => e.stopPropagation()} className="bg-white w-full max-w-6xl max-h-[94vh] rounded-3xl shadow-2xl border border-[#E2C675] overflow-hidden flex flex-col" id="messages_composer">
            <div className="px-6 py-4 bg-gradient-to-r from-[#FFF8E1] to-[#FFFDF6] flex items-center justify-between border-b border-[#E2C675]">
              <div>
                <h3 className="text-sm font-black text-slate-900">{isAdminOrDirection ? 'Diffuser une directive' : 'Écrire un message'}</h3>
                <p className="text-[11px] text-[#9C7A2B] font-bold">{siteDisplayName}</p>
              </div>
              <button type="button" onClick={() => setIsComposeOpen(false)} className="p-2 text-[#9C7A2B] hover:text-slate-900 rounded-full hover:bg-white" aria-label="Fermer"><X className="w-5 h-5" /></button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[1fr_400px] min-h-0 flex-1 overflow-hidden">
              <div className="p-6 space-y-4 overflow-y-auto">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls}>Destinataires</label>
                    <select value={composeTargetRole} onChange={(e) => { setComposeTargetRole(e.target.value); setComposeTargetEmail(''); }} className={inputCls}>
                      {isAdminOrDirection && <option value="all">Tous les collaborateurs</option>}
                      <option value="responsible">Responsables de chantier</option>
                      <option value="secretary">Secrétaires</option>
                      <option value="direction">Direction</option>
                      <option value="admin">Superadministrateur</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>Une personne précise (facultatif)</label>
                    <select value={composeTargetEmail} onChange={(e) => setComposeTargetEmail(e.target.value)} className={inputCls}>
                      <option value="">Toutes les personnes du rôle ({selectableRecipients.length})</option>
                      {selectableRecipients.map((r) => <option key={r.email} value={r.email}>{r.name} · {ROLE_LABELS[r.role] || r.role}</option>)}
                    </select>
                    {selectableRecipients.length === 0 && <p className="mt-1 text-[11px] font-semibold text-amber-700">Aucun compte avec ce rôle : personne ne recevra ce message.</p>}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls}>Urgence</label>
                    <div className="grid grid-cols-3 gap-1 p-1 bg-[#F6F1E3] border border-[#E8DDBE] rounded-xl">
                      {(['low', 'medium', 'critical'] as Urgency[]).map((u) => (
                        <button key={u} type="button" onClick={() => setComposeUrgency(u)}
                          className={`py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${composeUrgency === u ? `bg-white shadow-sm ${u === 'critical' ? 'text-rose-700' : u === 'medium' ? 'text-amber-700' : 'text-sky-700'}` : 'text-[#7C6A3E]'}`}>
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
                  <input type="text" required value={composeTitle} onChange={(e) => setComposeTitle(e.target.value)} placeholder="Objet du message" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Message</label>
                  <textarea required rows={6} value={composeBody} onChange={(e) => setComposeBody(e.target.value)} placeholder="Écrivez la consigne ou le message…" className={`${inputCls} leading-relaxed`} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={labelCls}>En vigueur jusqu'au (facultatif)</label>
                    <input type="date" value={composeValidUntil} min={todayServer()} onChange={(e) => setComposeValidUntil(e.target.value)} className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls}>À appliquer avant le</label>
                    <input type="date" value={composeDeadlineDate} onChange={(e) => setComposeDeadlineDate(e.target.value)} className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls}>Poste</label>
                    <select value={composeDeadlinePoste} onChange={(e) => setComposeDeadlinePoste(e.target.value)} disabled={!composeDeadlineDate} className={inputCls}>
                      <option value="">Sans poste</option>
                      {Object.entries(POSTE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className={labelCls}>Concerne (facultatif)</label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <select value={ctxKind} onChange={(e) => setCtxKind(e.target.value as any)} className={inputCls}>
                      <option value="">Rien de précis</option>
                      <option value="chantier">Un chantier</option>
                      <option value="secteur">Un secteur</option>
                      <option value="registre">Un registre journalier</option>
                    </select>
                    {ctxKind === 'chantier' && (
                      <select value={ctxChantierId} onChange={(e) => setCtxChantierId(e.target.value)} className={`${inputCls} sm:col-span-2`}>
                        <option value="">Choisir un chantier…</option>
                        {chantiers.filter(c => !['cloture', 'clôturé', 'closed', 'termine'].includes(String(c.status || '').toLowerCase())).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))).map(c => (
                          <option key={c.id} value={c.id}>{c.name || c.id}{c.sector ? ` · ${c.sector}` : ''}</option>
                        ))}
                      </select>
                    )}
                    {ctxKind === 'secteur' && (
                      <>
                        <select value={ctxSector} onChange={(e) => setCtxSector(e.target.value)} className={inputCls}>
                          <option value="">Choisir un secteur…</option>
                          {SECTORS.map(s => <option key={s} value={s}>{s}</option>)}
                        </select>
                        <select value={ctxPoste} onChange={(e) => setCtxPoste(e.target.value)} className={inputCls}>
                          <option value="">Tous les postes</option>
                          {Object.entries(POSTE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </select>
                      </>
                    )}
                    {ctxKind === 'registre' && (
                      <>
                        <input type="date" value={ctxDate} onChange={(e) => setCtxDate(e.target.value)} className={inputCls} />
                        <select value={ctxPoste} onChange={(e) => setCtxPoste(e.target.value)} className={inputCls}>
                          <option value="">Tous les postes</option>
                          {Object.entries(POSTE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </select>
                      </>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className={labelCls + ' mb-0'}>Pièces jointes (images, PDF, Word · 650 Ko par fichier, 5 au plus)</span>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#E2C675] hover:bg-[#FFF8E1] text-[#7C6A3E] rounded-lg text-[11px] font-bold cursor-pointer">
                      <Paperclip className="w-3.5 h-3.5" /> Ajouter
                      <input type="file" onChange={handleFileUpload} multiple accept="image/*,application/pdf,.doc,.docx" className="hidden" />
                    </label>
                  </div>
                  {composeAttachments.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {composeAttachments.map((att, idx) => (
                        <span key={idx} className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#FFF8E1] border border-[#E9D49A] rounded-full text-[11px] font-bold text-[#7C6A3E]">
                          <span className="truncate max-w-[160px]">{att.name}</span>
                          <button type="button" onClick={() => { setComposeError(''); setComposeAttachments((prev) => prev.filter((_, i) => i !== idx)); }} className="text-rose-500 hover:text-rose-700" aria-label={`Retirer ${att.name}`}><X className="w-3 h-3" /></button>
                        </span>
                      ))}
                    </div>
                  )}
                  {composeError && <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{composeError}</p>}
                </div>
              </div>

              {/* Aperçu en direct */}
              <div className="hidden lg:block border-l border-[#F1E6C6] bg-[#F7F4EC] p-5 overflow-y-auto">
                <p className="text-[10px] font-black uppercase tracking-wider text-[#9C7A2B] mb-3">Aperçu de la note de service</p>
                <div className="bg-white rounded-lg shadow-sm border border-[#EBDDB2] p-5 text-[11px] text-slate-700 space-y-3">
                  <div className="flex items-center justify-between border-b-2 border-[#E2C675] pb-2">
                    <div><p className="text-[8.5px] font-bold uppercase tracking-wider text-[#9C7A2B]">HydroMines · {siteDisplayName}</p><p className="text-sm font-black text-slate-900">NOTE DE SERVICE</p></div>
                    <img src={excellenceLogoImg} alt="" className="h-9 w-auto" />
                  </div>
                  <p className="text-[10px] text-slate-500">Référence attribuée à l'envoi · {format(new Date(serverNow()), 'dd/MM/yyyy')}</p>
                  <p className="text-[13px] font-extrabold text-slate-900 leading-snug">{composeTitle || 'Objet du message'}</p>
                  <div className="divide-y divide-[#F1E6C6] border border-[#F1E6C6] rounded">
                    {[
                      ['Émetteur', myName],
                      ['Destinataires', previewRecipients],
                      ['Urgence', URGENCY[composeUrgency].label],
                      ['Catégorie', categoryOf(composeCategory).label],
                      ...(composeValidUntil ? [['En vigueur jusqu’au', frDate(composeValidUntil)]] : []),
                      ...(composeDeadlineDate ? [['À appliquer avant', `${frDate(composeDeadlineDate)}${composeDeadlinePoste ? ` · ${POSTE_LABELS[composeDeadlinePoste]}` : ''}`]] : []),
                      ...(previewCtx ? [['Concerne', contextLabel(previewCtx)]] : []),
                    ].map(([k, v]) => (
                      <div key={k} className="grid grid-cols-[95px_1fr]"><span className="bg-[#FFF8E1] text-[#7C6A3E] text-[8.5px] font-bold uppercase px-2 py-1">{k}</span><span className="px-2 py-1">{v}</span></div>
                    ))}
                  </div>
                  <div className="border border-[#EBDDB2] bg-[#FFFDF6] rounded p-2.5 whitespace-pre-wrap leading-relaxed min-h-[70px]">{composeBody || <span className="text-slate-400">Le texte de la consigne s'affichera ici.</span>}</div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div className="border border-[#E2C675] rounded h-12 p-1 text-[8px] font-bold uppercase text-[#7C6A3E]">Visa de l'émetteur</div>
                    <div className="border border-[#E2C675] rounded h-12 p-1 text-[8px] font-bold uppercase text-[#7C6A3E]">Visa du responsable</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-[#F1E6C6] bg-[#FFFDF6] flex justify-end gap-2">
              <button type="button" onClick={() => { resetCompose(); setComposeError(''); setIsComposeOpen(false); }} className="px-4 py-2.5 bg-white hover:bg-[#FFF8E1] border border-[#E8DDBE] text-slate-700 text-xs font-bold rounded-xl cursor-pointer">Annuler</button>
              <button type="submit" disabled={sending} className={`px-6 py-2.5 text-xs font-black rounded-xl flex items-center gap-2 disabled:opacity-50 cursor-pointer ${goldBtn}`}>
                {sending ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} {isAdminOrDirection ? 'Diffuser' : 'Envoyer'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default Messages;
