import React, { useState, useEffect } from 'react';
import { 
  Plus, 
  Search, 
  Trash2, 
  X, 
  HardHat, 
  BadgeCheck, 
  MapPin, 
  Users, 
  Building2, 
  Filter,
  Edit2,
  Check,
  Network,
  Briefcase,
  ChevronDown,
  ChevronRight,
  TrendingUp,
  Tractor
} from 'lucide-react';
import { collection, query, onSnapshot, addDoc, deleteDoc, doc, getDoc, getDocs, orderBy, updateDoc, setDoc, collectionGroup, deleteField } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { logPlanningAction } from '../components/AuditLogsDrawer';
import { SMI_SEED, SEED_EMPLOYEES, ADDITIONAL_EMPLOYEES, ALL_SEED_EMPLOYEES } from '../config/siteSeed';
import bannerExcellenceImg from '../assets/images/Banner excellence.jpg';
import { YIELD_THRESHOLDS } from '../lib/yieldClassification';
import { WagonsTargetPanel } from '../components/WagonsTargetPanel';
import { WagonsTargetEntry, normalizeWagonsHistory } from '../lib/wagonsTarget';
import { getExplosifsData } from './TechniqueMiniere/explosifsCalc';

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

export const Admin: React.FC = () => {
  const { user, profile } = useAuth();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSectorFilter, setSelectedSectorFilter] = useState<string>('Tous');
  const [selectedRoleFilter, setSelectedRoleFilter] = useState<string>('Tous');
  const [showAdd, setShowAdd] = useState(false);
  const [smiSite, setSmiSite] = useState<any>(null);
  const [loadingSmiSite, setLoadingSmiSite] = useState(true);

  useEffect(() => {
    const fetchSmiSite = async () => {
      try {
        const snap = await getDoc(doc(db, 'sites', 'SMI'));
        if (snap.exists()) {
          setSmiSite(snap.data());
        } else {
          setSmiSite(null);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoadingSmiSite(false);
      }
    };
    fetchSmiSite();
  }, []);

  const handleInitSmiSite = async () => {
    try {
      await setDoc(doc(db, 'sites', 'SMI'), SMI_SEED);
      setSmiSite(SMI_SEED);
      alert("Site CHANTIER MINIER (X) initialisé avec succès !");
    } catch (err) {
      console.error(err);
      alert("Une erreur est survenue lors de l'initialisation.");
    }
  };

  const [seeding, setSeeding] = useState(false);

  const [adminConfirm, setAdminConfirm] = useState<{
    show: boolean;
    title: string;
    message: string;
    actionType: 'seed_workforce';
  }>({
    show: false,
    title: '',
    message: '',
    actionType: 'seed_workforce'
  });

  const [adminAlert, setAdminAlert] = useState<{
    show: boolean;
    type: 'success' | 'error' | 'warning' | 'info';
    message: string;
  } | null>(null);

  const showCustomAlert = (type: 'success' | 'error' | 'warning' | 'info', message: string) => {
    setAdminAlert({ show: true, type, message });
  };

  const handleSeedCompleteWorkforce = () => {
    setAdminConfirm({
      show: true,
      title: "⚡ INITIALISATION DE L'EFFECTIF RÉGLEMENTAIRE",
      message: `Voulez-vous vraiment initialiser l'effectif complet réglementaire de la mine ?\n\nCela enregistrera jusqu'à ${ALL_SEED_EMPLOYEES.length} collaborateurs (Chefs de poste, Boutefeus, Mineurs, Aides mineurs, Conducteurs d'engins, Mécaniciens, Chaudronniers, Treuillistes, etc.) dans votre base de données.\nLes collaborateurs déjà existants avec les mêmes matricules ne seront pas dupliqués.`,
      actionType: 'seed_workforce'
    });
  };

  const executeSeedCompleteWorkforce = async () => {
    setSeeding(true);
    let addedCount = 0;
    let updatedCount = 0;
    try {
      for (const emp of ALL_SEED_EMPLOYEES) {
        const cleanMat = emp.matricule.trim().toUpperCase();
        const existing = employees.find(e => e.matricule?.toUpperCase() === cleanMat);
        if (!existing) {
          await setDoc(doc(db, 'personnel', cleanMat), {
            ...emp,
            matricule: cleanMat
          });
          addedCount++;
        } else if (emp.sector && emp.sector !== 'Non assigné' && emp.sector !== 'Atelier / Surface' && existing.sector !== emp.sector) {
          await updateDoc(doc(db, 'personnel', existing.id), { sector: emp.sector });
          updatedCount++;
        }
      }
      showCustomAlert("success", `🎉 Succès ! ${addedCount} collaborateurs initialisés et ${updatedCount} affectations harmonisées.`);
    } catch (err: any) {
      console.error("Erreur d'initialisation de l'effectif:", err);
      showCustomAlert("error", `Une erreur s'est produite lors de la génération de l'effectif : ${err.message}`);
    } finally {
      setSeeding(false);
    }
  };

  const [loading, setLoading] = useState(false);
  const [activeAdminSubTab, setActiveAdminSubTab] = useState<'effectifs' | 'hierarchie' | 'parametres' | 'demandes'>('effectifs');

  const [rolePermissions, setRolePermissions] = useState<any>({
    'Super Admin': { planning: 'full', production: 'full', chantiers: 'full', rapports: 'full', settings: 'full', approve: true },
    'Directeur Technique': { planning: 'read', production: 'read', chantiers: 'read', rapports: 'full', settings: 'read', approve: false },
    'Secretaire': { planning: 'write', production: 'write', chantiers: 'read', rapports: 'read', settings: 'none', approve: false },
    'Magasinier': { planning: 'none', production: 'none', chantiers: 'none', rapports: 'read', settings: 'none', approve: false }
  });

  useEffect(() => {
    const docRef = doc(db, 'settings', 'permissions');
    const unsub = onSnapshot(docRef, (snap) => {
      if (snap.exists()) {
        setRolePermissions(snap.data());
      }
    });
    return () => unsub();
  }, []);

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

  const approveRequest = async (req: any) => {
    try {
      const docRef = doc(db, req.refPath);
      const now = new Date();
      const twoHoursLater = new Date(now.getTime() + 2 * 60 * 60 * 1000); // 2 hours window
      const email = user?.email || 'Administrateur';
      
      await updateDoc(docRef, {
        status: 'approved',
        approvedBy: email,
        approvedAt: now.toISOString(),
        reopenUntil: twoHoursLater.toISOString()
      });

      // Write trace in audit_logs (corrected)
      await addDoc(collection(db, 'audit_logs'), {
        action: 'APPROBATION_MODIFICATION',
        date: req.dateId,
        approvedBy: email,
        approvedByUid: user?.uid || '',
        approvedAt: now.toISOString(),
        requestedBy: req.requestedBy || '',
        reason: req.reason || '',
        reopenUntil: twoHoursLater.toISOString(),
        details: `Approbation de déverrouillage de la planification du ${req.dateId}. Édition permise jusqu'à : ${twoHoursLater.toLocaleTimeString()}`
      });

      alert(`Demande approuvée pour le ${req.dateId} ! L'édition est permise pendant 2h.`);
    } catch (err) {
      console.error("Error approving request:", err);
      alert("Une erreur est survenue lors de l'approbation.");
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
      alert("Le motif de rejet est obligatoire.");
      return;
    }

    try {
      const req = rejectTargetRequest;
      const docRef = doc(db, req.refPath);
      const now = new Date();
      const email = user?.email || 'Administrateur';

      await updateDoc(docRef, {
        status: 'rejected',
        rejectReason: reason,
        rejectedBy: email,
        rejectedAt: now.toISOString()
      });

      // Write rejection log in audit_logs
      await addDoc(collection(db, 'audit_logs'), {
        action: 'REJET_MODIFICATION',
        date: req.dateId,
        rejectedBy: email,
        rejectedByUid: user?.uid || '',
        rejectedAt: now.toISOString(),
        requestedBy: req.requestedBy || '',
        reason: req.reason || '',
        rejectReason: reason,
        details: `Rejet de la demande de déverrouillage de la planification du ${req.dateId}. Motif : ${reason}`
      });

      setIsRejectModalOpen(false);
      setRejectTargetRequest(null);
      setRejectReasonInput('');
      alert("Demande rejetée.");
    } catch (err) {
      console.error("Error rejecting request:", err);
      alert("Une erreur est survenue lors du rejet.");
    }
  };

  // Platform Settings State
  const [platformSettings, setPlatformSettings] = useState<{
    sectors: string[];
    engines: string[];
    oils: string[];
    defaultWagonsTarget?: number;
    wagonsTargetHistory?: WagonsTargetEntry[];
    lhdBucketCapacities?: Record<string, number>;
  }>({
    sectors: ['Imiter 1', 'Imiter 2', 'Imiter Est', 'Atelier / Surface', 'Non assigné'],
    engines: ['ST2D 1', 'ST2D 3', 'ST2D 4', 'ST2D 5', 'ST2D 6', 'ST2G'],
    oils: ['Huile Moteur 15W40', 'Huile Hydraulique HV46', 'Huile Hydraulique HV68', 'Huile Transmission SAE30', 'Huile Transmission SAE50', 'Graisse Extrême Pression'],
    defaultWagonsTarget: 45,
    lhdBucketCapacities: {
      'ST2D': 1.7,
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
  }>({
    advance_18m: 1.7,
    advance_24m: 2.3,
  });

  const [newSector, setNewSector] = useState('');
  const [newEngine, setNewEngine] = useState('');
  const [newOil, setNewOil] = useState('');
  const [closures, setClosures] = useState<Record<string, any>>({});
  const [closureDateInputs, setClosureDateInputs] = useState<Record<string, string>>({});

  // Historique des prix de revient au mètre (9m² et 12m²) — jamais écrasé, toujours complété
  interface PrixMetreEntry {
    price: number;
    effectiveDate: string;   // YYYY-MM-DD — date à partir de laquelle ce prix s'applique
    changedBy: string;       // email de l'auteur du changement
    changedAt: string;       // timestamp ISO complet du changement
  }
  const [prixMetre9m2History, setPrixMetre9m2History] = useState<PrixMetreEntry[]>([
    { price: 6000, effectiveDate: '2020-01-01', changedBy: 'Système (valeur initiale)', changedAt: '2020-01-01T00:00:00.000Z' }
  ]);
  const [prixMetre12m2History, setPrixMetre12m2History] = useState<PrixMetreEntry[]>([
    { price: 8000, effectiveDate: '2020-01-01', changedBy: 'Système (valeur initiale)', changedAt: '2020-01-01T00:00:00.000Z' }
  ]);
  const [newPrixMetre9m2, setNewPrixMetre9m2] = useState<string>('');
  const [newPrixMetre12m2, setNewPrixMetre12m2] = useState<string>('');
  const isSuperAdminPrix = profile?.role === 'admin';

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
          oils: data.oils || ['Huile Moteur 15W40', 'Huile Hydraulique HV46', 'Huile Hydraulique HV68', 'Huile Transmission SAE30', 'Huile Transmission SAE50', 'Graisse Extrême Pression'],
          defaultWagonsTarget: data.defaultWagonsTarget !== undefined ? data.defaultWagonsTarget : 45,
          wagonsTargetHistory: normalizeWagonsHistory(data.wagonsTargetHistory),
          lhdBucketCapacities: data.lhdBucketCapacities || {
            'ST2D': 1.7,
            'ST2D 1': 1.7,
            'ST2D 3': 1.7,
            'ST2D 4': 1.7,
            'ST2D 5': 1.7,
            'ST2D 6': 1.7,
            'ST2G': 2.0,
          }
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
        });
        if (Array.isArray(data.prixMetre9m2History) && data.prixMetre9m2History.length > 0) {
          setPrixMetre9m2History(data.prixMetre9m2History);
        }
        if (Array.isArray(data.prixMetre12m2History) && data.prixMetre12m2History.length > 0) {
          setPrixMetre12m2History(data.prixMetre12m2History);
        }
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
  const [cleanSummary, setCleanSummary] = useState<string | null>(null);
  const deduplicationRanRef = React.useRef(false);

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
  const runDeduplicationAndCleanup = async (isAuto = false) => {
    setCleaningDuplicates(true);
    try {
      const snap = await getDocs(collection(db, 'personnel'));
      const docs = snap.docs;

      // Group documents by normalized matricule, or by nom_prenom if matricule is missing
      const groups = new Map<string, Array<{ id: string; data: any; ref: any }>>();

      for (const d of docs) {
        const data = d.data();
        const rawMat = (data.matricule || '').trim().toUpperCase();
        const key = rawMat || `${(data.nom || '').trim().toUpperCase()}_${(data.prenom || '').trim().toUpperCase()}`;
        if (!key) continue;

        if (!groups.has(key)) {
          groups.set(key, []);
        }
        groups.get(key)!.push({ id: d.id, data, ref: d.ref });
      }

      let deletedCount = 0;
      let updatedCount = 0;

      for (const [key, docList] of groups.entries()) {
        // Find reference seed definition if exists
        const seedMatch = ALL_SEED_EMPLOYEES.find(s => s.matricule.toUpperCase() === key);

        // Keep document whose id equals the matricule, or the first doc
        const keepDoc = docList.find(d => d.id === key) || docList[0];

        // Delete all extra duplicate documents
        for (const duplicate of docList) {
          if (duplicate.id !== keepDoc.id) {
            try {
              await deleteDoc(duplicate.ref);
              deletedCount++;
            } catch (err) {
              console.error("Erreur suppression doublon:", duplicate.id, err);
            }
          }
        }

        // Clean fields of the kept document
        const currentData = keepDoc.data;
        const updates: any = {};

        // Replace DEMO names if present
        if (currentData.matricule === 'M041' && (currentData.nom === 'DEMO' || currentData.prenom?.includes('Démo') || currentData.prenom?.includes('Demo'))) {
          updates.nom = 'EL HASSANI';
          updates.prenom = 'Karim';
        }
        if (currentData.matricule === 'M042' && (currentData.nom === 'DEMO' || currentData.prenom?.includes('Démo') || currentData.prenom?.includes('Demo'))) {
          updates.nom = 'BENALI';
          updates.prenom = 'Yassine';
        }

        // Unify 'Imiter Est Bure' into 'Imiter Est'
        if (currentData.sector === 'Imiter Est Bure') {
          updates.sector = 'Imiter Est';
        }

        // Harmonize sector with seed requirement
        if (seedMatch && seedMatch.sector && !['Non assigné', 'Atelier / Surface'].includes(seedMatch.sector)) {
          if (currentData.sector !== seedMatch.sector) {
            updates.sector = seedMatch.sector;
          }
        }

        if (Object.keys(updates).length > 0) {
          try {
            await updateDoc(keepDoc.ref, updates);
            updatedCount++;
          } catch (err) {
            console.error("Erreur mise à jour document conservé:", keepDoc.id, err);
          }
        }
      }

      const msg = `${deletedCount} doublons supprimés avec succès, ${updatedCount} affectations harmonisées.`;
      setCleanSummary(msg);
      if (!isAuto || deletedCount > 0) {
        showCustomAlert("success", `🧹 Nettoyage terminé : ${msg}`);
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

  // Run cleanup once on mount to automatically sweep away existing duplicates
  useEffect(() => {
    if (!deduplicationRanRef.current) {
      deduplicationRanRef.current = true;
      runDeduplicationAndCleanup(true);
    }
  }, []);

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
    const existing = employees.find(emp => emp.matricule?.toUpperCase() === cleanMat);
    if (existing) {
      showCustomAlert("warning", `⚠️ Le matricule ${cleanMat} est déjà attribué à ${existing.nom} ${existing.prenom}.`);
      return;
    }

    setLoading(true);
    try {
      // Use matricule as document ID to guarantee uniqueness in Firestore
      await setDoc(doc(db, 'personnel', cleanMat), {
        matricule: cleanMat,
        nom: formData.nom.trim().toUpperCase(),
        prenom: formData.prenom.trim(),
        fonction: formData.fonction,
        sector: formData.sector || 'Non assigné',
        status: formData.status,
        currentPost: formData.currentPost || 'Poste 1',
        rotationGroup: formData.rotationGroup || 'default'
      });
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
    try {
      await updateDoc(doc(db, 'personnel', id), {
        matricule: editForm.matricule.trim().toUpperCase(),
        nom: editForm.nom.trim().toUpperCase(),
        prenom: editForm.prenom.trim(),
        fonction: editForm.fonction,
        sector: editForm.sector,
        status: editForm.status,
        currentPost: editForm.currentPost,
        rotationGroup: editForm.rotationGroup
      });
      setEditingId(null);
    } catch (err) {
      console.error("Error updating employee: ", err);
    }
  };

  const handleQuickUpdate = async (empId: string, field: 'sector' | 'currentPost', value: string) => {
    try {
      await updateDoc(doc(db, 'personnel', empId), {
        [field]: value
      });
    } catch (err) {
      console.error(`Error quick updating employee ${field}:`, err);
    }
  };

  const deleteEmployee = async (id: string, name: string) => {
    if (window.confirm(`Voulez-vous vraiment supprimer "${name}" de l'effectif ?`)) {
      try {
        await deleteDoc(doc(db, 'personnel', id));
      } catch (err) {
        console.error("Error deleting employee: ", err);
      }
    }
  };

  const getRoleLabel = (roleId: string) => {
    const r = ROLES.find(item => item.id === roleId || item.label.toUpperCase() === roleId.toUpperCase());
    return r ? r.label : roleId;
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
    const n1 = parseInt(m1, 10);
    const n2 = parseInt(m2, 10);
    if (!isNaN(n1) && !isNaN(n2)) {
      return n1 - n2;
    }
    return m1.localeCompare(m2);
  };

  const filteredEmployees = employees.filter(emp => {
    const matchesSearch = 
      emp.matricule.toLowerCase().includes(searchQuery.toLowerCase()) ||
      emp.nom.toLowerCase().includes(searchQuery.toLowerCase()) ||
      emp.prenom.toLowerCase().includes(searchQuery.toLowerCase()) ||
      getRoleLabel(emp.fonction).toLowerCase().includes(searchQuery.toLowerCase());
    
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
  });

  // Hierarchy variables computed based on live personnel data
  const topResponsables = employees.filter(e => e.fonction === 'RESPONSABLE_CHANTIER');
  
  const supportStaff = employees.filter(e => 
    e.fonction === 'SECRETAIRE_CHANTIER' || 
    e.fonction === 'MAGASINIER' || 
    e.fonction === 'MECANICIEN'
  );

  const bottomTechStaff = employees.filter(e => 
    e.fonction === 'CHAUDRONNIER' || 
    e.fonction === 'ELECTRICIEN' || 
    e.fonction === 'OUVRIER' || 
    e.fonction === 'POMPISTE'
  );

  const getSecteurChefs = (sectorId: string) => employees.filter(e => e.fonction === 'CHEF' && e.sector === sectorId);
  const getSecteurStaff = (sectorId: string) => employees.filter(e => 
    e.sector === sectorId && 
    e.fonction !== 'CHEF' && 
    e.fonction !== 'RESPONSABLE_CHANTIER' &&
    e.fonction !== 'SECRETAIRE_CHANTIER' &&
    e.fonction !== 'MAGASINIER' &&
    e.fonction !== 'MECANICIEN' &&
    e.fonction !== 'CHAUDRONNIER' &&
    e.fonction !== 'ELECTRICIEN' &&
    e.fonction !== 'OUVRIER' &&
    e.fonction !== 'POMPISTE'
  );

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
              RECONSTITUTION DES RESSOURCES HUMAINES
            </h1>
            
            {/* Lower Decorative Gold Line */}
            <div className="subtle-glow-line w-full opacity-80" />

            {/* Elegant Subtitle directly on banner */}
            <p className="uppercase tracking-[0.2em] my-1.5 block text-[9px] md:text-[10px] font-extrabold text-amber-100 text-center">
              Classification, affectation territoriale et registre d'effectifs • Excellence
            </p>
          </div>

          {/* Centered Controls: Tab controls & Seed/Add buttons */}
          <div className="flex flex-col items-center justify-center gap-4 w-full mx-auto">
            {/* Main Tab Controls styled as premium pills */}
            <div className="flex flex-wrap gap-1 p-1 bg-slate-100/95 backdrop-blur-md rounded-xl border border-slate-200 shadow-xs max-w-full justify-center">
              <button
                onClick={() => setActiveAdminSubTab('effectifs')}
                className={`px-3 py-1.5 font-black text-[10px] uppercase tracking-wider transition-all rounded-lg cursor-pointer ${
                  activeAdminSubTab === 'effectifs' 
                    ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-sm' 
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                }`}
              >
                📋 Effectif
              </button>
              <button
                onClick={() => setActiveAdminSubTab('hierarchie')}
                className={`px-3 py-1.5 font-black text-[10px] uppercase tracking-wider transition-all rounded-lg cursor-pointer ${
                  activeAdminSubTab === 'hierarchie' 
                    ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-sm' 
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                }`}
              >
                🌿 Hiérarchie
              </button>
              <button
                onClick={() => setActiveAdminSubTab('parametres')}
                className={`px-3 py-1.5 font-black text-[10px] uppercase tracking-wider transition-all rounded-lg cursor-pointer ${
                  activeAdminSubTab === 'parametres' 
                    ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-sm' 
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                }`}
              >
                ⚙️ Paramètres
              </button>
              <button
                onClick={() => setActiveAdminSubTab('demandes')}
                className={`px-3 py-1.5 font-black text-[10px] uppercase tracking-wider transition-all rounded-lg relative flex items-center gap-1.5 cursor-pointer ${
                  activeAdminSubTab === 'demandes' 
                    ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-sm' 
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                }`}
              >
                🔒 Demandes
                {requests.filter(r => r.status === 'pending').length > 0 && (
                  <span className="bg-red-600 text-white font-extrabold text-[8px] rounded-full px-1.5 py-0.5 animate-bounce">
                    {requests.filter(r => r.status === 'pending').length}
                  </span>
                )}
              </button>
            </div>

            {/* Seed and Add buttons container */}
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button 
                onClick={() => runDeduplicationAndCleanup(false)}
                disabled={cleaningDuplicates}
                title="Supprimer les doublons et harmoniser l'effectif"
                className="px-3.5 py-2.5 rounded-xl text-amber-900 font-bold text-[10px] uppercase tracking-wider flex items-center justify-center gap-1.5 border border-amber-300 shadow-xs cursor-pointer bg-amber-50 hover:bg-amber-100 transition-colors disabled:opacity-50"
              >
                {cleaningDuplicates ? '🧹 Nettoyage...' : `🧹 Nettoyer Doublons${duplicateMatricules.length > 0 ? ` (${duplicateMatricules.length})` : ''}`}
              </button>
              <button 
                onClick={handleSeedCompleteWorkforce}
                disabled={seeding}
                className="px-4 py-2.5 rounded-xl text-slate-900 font-bold text-[10px] uppercase tracking-wider flex items-center justify-center gap-1.5 border border-amber-300 shadow-xs cursor-pointer bg-white/90 hover:bg-white transition-colors disabled:opacity-50"
              >
                {seeding ? '⚡ Initialisation...' : `⚡ Initialiser l'Effectif (${ALL_SEED_EMPLOYEES.length})`}
              </button>
              <button 
                onClick={() => setShowAdd(true)}
                className="px-5 py-2.5 rounded-xl text-slate-950 font-black text-[10.5px] uppercase tracking-wider flex items-center justify-center gap-1.5 border border-[#b8860b]/30 shadow-md cursor-pointer hover:scale-[1.02] active:scale-[0.98] bg-gradient-to-r from-[#b8860b] to-[#ffd700] hover:from-[#a07409] hover:to-[#e5bf4e]"
              >
                <Plus className="w-4 h-4 text-slate-950" /> Ajouter Effectif
              </button>
            </div>
          </div>
        </div>
      </div>

      {activeAdminSubTab === 'effectifs' ? (
        <>
          {/* DUPLICATE WARNING BANNER */}
          {duplicateMatricules.length > 0 && (
            <div className="bg-amber-50 border-2 border-amber-400 p-4 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-amber-200 text-amber-900 flex items-center justify-center font-black text-lg shrink-0">
                  ⚠️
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
                onClick={() => runDeduplicationAndCleanup(false)}
                disabled={cleaningDuplicates}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-black uppercase tracking-wider rounded-lg shadow-sm shrink-0 flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {cleaningDuplicates ? 'Nettoyage en cours...' : '🧹 Supprimer les doublons'}
              </button>
            </div>
          )}

          {/* SEARCH AND SECTOR QUICK TABS */}
          <div className="bg-white border border-slate-200 p-4 space-y-4 shadow-sm">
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
                            <input
                              type="text"
                              value={editForm.matricule}
                              onChange={e => setEditForm({ ...editForm, matricule: e.target.value })}
                              className="w-20 bg-slate-50 border border-slate-300 px-2 py-1 font-mono font-bold text-xs uppercase focus:border-[#8B0000] outline-none"
                            />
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
                          <h4 className="text-xs font-black uppercase text-slate-800 tracking-wider">
                            Aucun collaborateur enregistré dans la base de données
                          </h4>
                          <p className="text-[11px] text-slate-500 leading-relaxed font-medium">
                            L'effectif réglementaire de la mine S.M.I Imiter n'est pas encore initialisé dans votre nouvelle base de données Firestore. Vous pouvez le générer instantanément avec l'équipe complète ({ALL_SEED_EMPLOYEES.length} collaborateurs, répartis par postes, spécialités et secteurs).
                          </p>
                          <div className="pt-2">
                            <button
                              type="button"
                              onClick={handleSeedCompleteWorkforce}
                              disabled={seeding}
                              className="inline-flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 font-black text-[10px] uppercase tracking-wider rounded-xl shadow-md border border-[#b8860b]/20 cursor-pointer hover:scale-[1.02] active:scale-[0.98] transition-transform disabled:opacity-50"
                            >
                              {seeding ? '⚡ Génération en cours...' : `🚀 Initialiser l'effectif complet (${ALL_SEED_EMPLOYEES.length})`}
                            </button>
                          </div>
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
      ) : activeAdminSubTab === 'hierarchie' ? (
        /* HIERARCHY TREE DIAGRAM - SCIENTIFICALLY POLISHED & ACCURATE */
        <div className="bg-slate-50 border border-slate-200 p-8 shadow-sm rounded-none min-h-[700px] flex flex-col items-center gap-12 overflow-x-auto relative">
          <div className="absolute right-4 top-4 bg-white/70 backdrop-blur border border-slate-200 px-3 py-1.5 text-[9px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 block" /> Actif
            <span className="w-2.5 h-2.5 rounded-full bg-slate-300 block ml-2" /> Hors-Shift
          </div>

          {/* LEVEL 1: EXECUTIVE / SUPERVISION (RESPONSABLE_CHANTIER) */}
          <div className="flex flex-col items-center max-w-lg w-full text-center">
            <span className="text-[9px] font-black uppercase tracking-[0.25em] text-[#8B0000] mb-2">★ Direction Suprême du Chantier</span>
            <div className="bg-white border-2 border-slate-900 p-4 shadow-md class-header relative group transition-all hover:scale-[1.01] w-full max-w-sm">
              <div className="absolute top-0 left-0 w-full h-1 bg-[#8B0000]" />
              <div className="flex items-center justify-center gap-2 mb-2">
                <Briefcase className="w-4 h-4 text-[#8B0000]" />
                <h4 className="font-black text-[10.5px] uppercase tracking-wide text-slate-900">Responsable de Chantiers (S.M.I)</h4>
              </div>
              <div className="space-y-1.5 pt-1 border-t border-slate-100 max-h-40 overflow-y-auto">
                {topResponsables.length > 0 ? (
                  topResponsables.map(r => (
                    <div key={r.id} className="flex items-center justify-between px-2 py-1 hover:bg-slate-50">
                      <div className="text-left">
                        <span className="font-mono text-[9px] font-black text-[#8B0000] mr-1.5">[{r.matricule}]</span>
                        <span className="text-slate-900 font-bold uppercase text-[10px]">{r.nom} {r.prenom}</span>
                      </div>
                      <span className={`w-1.5 h-1.5 rounded-full ${r.status === 'actif' ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                    </div>
                  ))
                ) : (
                  <p className="text-[10px] text-slate-400 italic font-medium py-1">Aucun Responsable assigné</p>
                )}
              </div>
            </div>
            {/* Visual connector branch line */}
            <div className="w-0.5 h-8 bg-slate-300 mt-2 relative">
              <ChevronDown className="w-3.5 h-3.5 text-slate-300 absolute -bottom-3 -left-1.5" />
            </div>
          </div>

          {/* LEVEL 2: COMPARTMENT GRID - SYMMETRICAL BRANCHES (FOND PRODUCTION VS PARC SERVICES) */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-10 w-full max-w-7xl pt-4 relative">
            
            {/* COLUMN A: PRODUCTION TIERS (SECTEURS FOND DETAILED WITH SUB-LEVELS) */}
            <div className="border border-slate-200 bg-white p-6 shadow-sm flex flex-col items-center">
              <div className="text-center pb-4 mb-4 border-b border-slate-100 w-full">
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-[#00BFFF]">Filière Production & Secteurs Secs</span>
                <h3 className="font-black text-xs uppercase text-slate-900 mt-1">Secteurs Opérationnels de Fond</h3>
              </div>

              {/* THREE MAIN GEOGRAPHICAL SECTOR COLUMNS */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 w-full">
                
                {/* SECTOR 1: IMITER 1 */}
                <div className="bg-slate-50/70 border border-slate-200 p-3 flex flex-col items-center">
                  <div className="text-center font-black text-[9.5px] uppercase text-[#00BFFF] tracking-wider mb-2">Imiter 1</div>
                  
                  {/* CHEF DE POSTE CARD */}
                  <div className="bg-white border border-slate-300 p-2.5 shadow-xs w-full text-center">
                    <div className="text-[8px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1">Chef de Poste</div>
                    {getSecteurChefs('Imiter 1').length > 0 ? (
                      getSecteurChefs('Imiter 1').map(c => (
                        <div key={c.id} className="text-[9.5px] font-black text-slate-900 uppercase">
                          {c.nom} <span className="font-mono text-[#8B0000] text-[8px]">[{c.matricule}]</span>
                        </div>
                      ))
                    ) : (
                      <span className="text-[8.5px] font-bold text-amber-600 bg-amber-50 border border-amber-200 px-1.5 py-0.5 uppercase block">Poste Vacant</span>
                    )}
                  </div>

                  {/* Connect arrow */}
                  <div className="w-0.5 h-4 bg-slate-300 my-1.5" />

                  {/* UNDERNEATH: MINEURS & AIDE MINEURS ATTACHED */}
                  <div className="w-full space-y-1">
                    <div className="text-[7.5px] font-bold text-center text-slate-400 uppercase tracking-wide mb-1">Brigade Mineurs</div>
                    {getSecteurStaff('Imiter 1').length > 0 ? (
                      getSecteurStaff('Imiter 1').map(s => (
                        <div key={s.id} className="bg-white border border-slate-200 px-2 py-1 text-[9px] flex items-center justify-between">
                          <div className="truncate">
                            <span className="font-mono text-[#8B0000] text-[8px] font-bold mr-1">[{s.matricule}]</span>
                            <span className="text-slate-800 font-bold uppercase truncate">{s.nom} {s.prenom[0]}.</span>
                          </div>
                          <span className="text-[7px] font-black uppercase text-slate-400 bg-slate-100 px-1 py-0.2">{getRoleLabel(s.fonction).split(' ')[0]}</span>
                        </div>
                      ))
                    ) : (
                      <p className="text-[8px] text-slate-400 italic text-center py-1">Équipe vide</p>
                    )}
                  </div>
                </div>

                {/* SECTOR 2: IMITER 2 */}
                <div className="bg-slate-50/70 border border-slate-200 p-3 flex flex-col items-center">
                  <div className="text-center font-black text-[9.5px] uppercase text-[#00BFFF] tracking-wider mb-2">Imiter 2</div>
                  
                  {/* CHEF DE POSTE CARD */}
                  <div className="bg-white border border-slate-300 p-2.5 shadow-xs w-full text-center">
                    <div className="text-[8px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1">Chef de Poste</div>
                    {getSecteurChefs('Imiter 2').length > 0 ? (
                      getSecteurChefs('Imiter 2').map(c => (
                        <div key={c.id} className="text-[9.5px] font-black text-slate-900 uppercase">
                          {c.nom} <span className="font-mono text-[#8B0000] text-[8px]">[{c.matricule}]</span>
                        </div>
                      ))
                    ) : (
                      <span className="text-[8.5px] font-bold text-amber-600 bg-amber-50 border border-amber-200 px-1.5 py-0.5 uppercase block">Poste Vacant</span>
                    )}
                  </div>

                  {/* Connect arrow */}
                  <div className="w-0.5 h-4 bg-slate-300 my-1.5" />

                  {/* UNDERNEATH: MINEURS & AIDE MINEURS ATTACHED */}
                  <div className="w-full space-y-1">
                    <div className="text-[7.5px] font-bold text-center text-slate-400 uppercase tracking-wide mb-1">Brigade Mineurs</div>
                    {getSecteurStaff('Imiter 2').length > 0 ? (
                      getSecteurStaff('Imiter 2').map(s => (
                        <div key={s.id} className="bg-white border border-slate-200 px-2 py-1 text-[9px] flex items-center justify-between">
                          <div className="truncate mb-0.2">
                            <span className="font-mono text-[#8B0000] text-[8px] font-bold mr-1">[{s.matricule}]</span>
                            <span className="text-slate-800 font-bold uppercase truncate">{s.nom} {s.prenom[0]}.</span>
                          </div>
                          <span className="text-[7px] font-black uppercase text-slate-400 bg-slate-100 px-1 py-0.2">{getRoleLabel(s.fonction).split(' ')[0]}</span>
                        </div>
                      ))
                    ) : (
                      <p className="text-[8px] text-slate-400 italic text-center py-1">Équipe vide</p>
                    )}
                  </div>
                </div>

                {/* SECTOR 3: IMITER EST WITH TREUILLISTES */}
                <div className="bg-slate-50/70 border border-slate-200 p-3 flex flex-col items-center">
                  <div className="text-center font-black text-[9.5px] uppercase text-[#00BFFF] tracking-wider mb-2">Imiter Est</div>
                  
                  {/* CHEF DE POSTE CARD */}
                  <div className="bg-white border border-slate-300 p-2.5 shadow-xs w-full text-center">
                    <div className="text-[8px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1">Chef de Poste</div>
                    {getSecteurChefs('Imiter Est').length > 0 ? (
                      getSecteurChefs('Imiter Est').map(c => (
                        <div key={c.id} className="text-[9.5px] font-black text-slate-900 uppercase">
                          {c.nom} <span className="font-mono text-[#8B0000] text-[8px]">[{c.matricule}]</span>
                        </div>
                      ))
                    ) : (
                      <span className="text-[8.5px] font-bold text-amber-600 bg-amber-50 border border-amber-200 px-1.5 py-0.5 uppercase block">Poste Vacant</span>
                    )}
                  </div>

                  {/* Connect arrow */}
                  <div className="w-0.5 h-4 bg-slate-300 my-1.5" />

                  {/* UNDERNEATH: MINEURS, AIDES, ET TREUILLISTES SPÉCIFIQUEMENT */}
                  <div className="w-full space-y-1">
                    <div className="text-[7.5px] font-bold text-center text-slate-400 uppercase tracking-wide mb-1 italic">Mineurs & Treuillistes</div>
                    {getSecteurStaff('Imiter Est').length > 0 ? (
                      getSecteurStaff('Imiter Est').map(s => (
                        <div key={s.id} className="bg-white border border-slate-200 px-2 py-1 text-[9px] flex flex-col gap-0.5">
                          <div className="flex items-center justify-between">
                            <div className="truncate">
                              <span className="font-mono text-[#8B0000] text-[8px] font-bold mr-1">[{s.matricule}]</span>
                              <span className="text-slate-800 font-bold uppercase truncate">{s.nom} {s.prenom[0]}.</span>
                            </div>
                            <span className={`w-1.5 h-1.5 rounded-full ${s.status === 'actif' ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                          </div>
                          {/* Role tag highlighting Treuillistes for absolute clarity */}
                          <div className="flex items-center justify-between">
                            <span className={`text-[7.5px] font-bold uppercase px-1 py-0.2 ${
                              s.fonction === 'TREUILLISTE' 
                                ? 'bg-indigo-50 border border-indigo-200 text-indigo-700 font-black' 
                                : 'bg-slate-100 text-slate-500'
                            }`}>
                              {getRoleLabel(s.fonction)}
                            </span>
                            <span className="text-[6.5px] text-slate-400 capitalize">{s.status}</span>
                          </div>
                        </div>
                      ))
                    ) : (
                      <p className="text-[8px] text-slate-400 italic text-center py-1">Équipe vide</p>
                    )}
                  </div>
                </div>

              </div>
            </div>

            {/* COLUMN B: SUPPORT TIERS & PARC LOGISTIQUE (SECRETAIRE, MAGASINIER, MECANICIENS + BOTTOM BRIGADES) */}
            <div className="border border-slate-200 bg-white p-6 shadow-sm flex flex-col items-center">
              <div className="text-center pb-4 mb-4 border-b border-slate-100 w-full">
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-[#8B0000]">Filière Logistique & Ateliers</span>
                <h3 className="font-black text-xs uppercase text-slate-900 mt-1">Administration, Parc & Brigades Techniques</h3>
              </div>

              {/* LEVEL 2.1 SUPPORT DIRECTORS (SECRETAIRES, MAGASINIERS, MECANICIENS DANS LA MEME CATEGORIE) */}
              <div className="w-full bg-slate-50 border border-slate-200 p-4 rounded-none space-y-3">
                <div className="text-center">
                  <span className="text-[8.5px] font-black uppercase text-slate-500 tracking-[0.15em] block">
                    Gérance administrative & Mécaniques (Même Niveau)
                  </span>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {/* Category: Secrétaires */}
                  <div className="bg-white border border-slate-200 p-2 text-center shadow-xs">
                    <span className="text-[7.5px] font-black uppercase text-slate-400 block mb-1">Secrétariat</span>
                    <div className="space-y-1 max-h-24 overflow-y-auto">
                      {supportStaff.filter(e => e.fonction === 'SECRETAIRE_CHANTIER').length > 0 ? (
                        supportStaff.filter(e => e.fonction === 'SECRETAIRE_CHANTIER').map(s => (
                          <div key={s.id} className="text-[9.5px] font-extrabold text-slate-800 uppercase text-left truncate">
                            👤 {s.nom} <span className="text-[7.5px] font-mono text-[#8B0000]">[{s.matricule}]</span>
                          </div>
                        ))
                      ) : (
                        <p className="text-[8.5px] text-slate-400 italic">Aucun secrétaire</p>
                      )}
                    </div>
                  </div>

                  {/* Category: Magasiniers */}
                  <div className="bg-white border border-slate-200 p-2 text-center shadow-xs">
                    <span className="text-[7.5px] font-black uppercase text-slate-400 block mb-1">Magasiniers</span>
                    <div className="space-y-1 max-h-24 overflow-y-auto">
                      {supportStaff.filter(e => e.fonction === 'MAGASINIER').length > 0 ? (
                        supportStaff.filter(e => e.fonction === 'MAGASINIER').map(s => (
                          <div key={s.id} className="text-[9.5px] font-extrabold text-slate-800 uppercase text-left truncate">
                            📦 {s.nom} <span className="text-[7.5px] font-mono text-[#8B0000]">[{s.matricule}]</span>
                          </div>
                        ))
                      ) : (
                        <p className="text-[8.5px] text-slate-400 italic">Aucun magasinier</p>
                      )}
                    </div>
                  </div>

                  {/* Category: Mécaniciens (Parc) */}
                  <div className="bg-white border border-slate-200 p-2 text-center shadow-xs">
                    <span className="text-[7.5px] font-black uppercase text-slate-400 block mb-1">Mécanique Parc</span>
                    <div className="space-y-1 max-h-24 overflow-y-auto">
                      {supportStaff.filter(e => e.fonction === 'MECANICIEN').length > 0 ? (
                        supportStaff.filter(e => e.fonction === 'MECANICIEN').map(s => (
                          <div key={s.id} className="text-[9.5px] font-extrabold text-[#8B0000] uppercase text-left truncate">
                            🔧 {s.nom} <span className="text-[7.5px] font-mono text-slate-400">[{s.matricule}]</span>
                          </div>
                        ))
                      ) : (
                        <p className="text-[8.5px] text-slate-400 italic">Aucun mécanicien</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Vertical link line to the bottom units */}
              <div className="w-0.5 h-6 bg-slate-300 my-2" />

              {/* LEVEL 2.2 ATELIERS DE CHAUDRONNERIE, ELEC, ET AUTRES OUVRIERS (EN BAS DU PARC) */}
              <div className="w-full bg-[#141414] text-white p-4">
                <div className="text-center mb-2.5">
                  <span className="text-[8.5px] font-black uppercase text-[#00BFFF] tracking-[0.2em] block">
                    ⚡ Ateliers de Maintenance & Services du Parc (Échelons Bas)
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Chaudronniers & Électriciens */}
                  <div className="bg-white/10 p-2.5">
                    <span className="text-[7px] font-black uppercase text-slate-300 tracking-wider block mb-1 border-b border-white/5 pb-1">⚡ Technique d'Atelier</span>
                    <div className="space-y-1 max-h-28 overflow-y-auto text-[8.5px]">
                      {bottomTechStaff.filter(e => e.fonction === 'CHAUDRONNIER' || e.fonction === 'ELECTRICIEN').length > 0 ? (
                        bottomTechStaff.filter(e => e.fonction === 'CHAUDRONNIER' || e.fonction === 'ELECTRICIEN').map(b => (
                          <div key={b.id} className="flex justify-between items-center text-white font-extrabold">
                            <span className="uppercase truncate">⚡ {b.nom}</span>
                            <span className="font-mono text-slate-400 uppercase text-[7.5px] px-1 bg-white/5">({getRoleLabel(b.fonction).split(' ')[0]})</span>
                          </div>
                        ))
                      ) : (
                        <p className="text-[8px] text-slate-500 italic">Aucun électricien / chaudronnier</p>
                      )}
                    </div>
                  </div>

                  {/* Ouvriers et Pompistes */}
                  <div className="bg-white/10 p-2.5">
                    <span className="text-[7%px] font-black uppercase text-slate-300 tracking-wider block mb-1 border-b border-white/5 pb-1">⚓ Ouvriers & Pompes</span>
                    <div className="space-y-1 max-h-28 overflow-y-auto text-[8.5px]">
                      {bottomTechStaff.filter(e => e.fonction === 'OUVRIER' || e.fonction === 'POMPISTE').length > 0 ? (
                        bottomTechStaff.filter(e => e.fonction === 'OUVRIER' || e.fonction === 'POMPISTE').map(b => (
                          <div key={b.id} className="flex justify-between items-center text-white" style={{fontWeight: 900}}>
                            <span className="uppercase truncate">⚓ {b.nom}</span>
                            <span className="font-mono text-slate-400 text-[7px] bg-white/5 px-1 truncate">({getRoleLabel(b.fonction).split(' ')[0]})</span>
                          </div>
                        ))
                      ) : (
                        <p className="text-[8px] text-slate-500 italic">Aucun ouvrier / pompiste</p>
                      )}
                    </div>
                  </div>
                </div>

              </div>

            </div>

          </div>
          
          <div className="mt-4 text-center">
            <span className="text-[10px] font-bold text-slate-400 block uppercase tracking-widest">Excellence S.A. Digital Fleet Registry</span>
            <span className="text-[8px] font-semibold text-slate-400 block">Calculé en temps réel depuis le cloud firestore</span>
          </div>
        </div>
      ) : activeAdminSubTab === 'parametres' ? (
        /* PARAMETERS PLATEFORME - EXTREMELY POLISHED SECTORS, ENGINES AND LUBRICANTS EDITOR */
        <div className="bg-white border border-slate-200 p-6 space-y-6 shadow-sm">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-sm font-black uppercase text-[#8B0000] tracking-wide">
              ⚙️ Paramètres Globaux de la Plateforme S.M.I
            </h3>
            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mt-1">
              Configuration des listes restrictives pour le Registre de poste (la saisie manuelle est interdite).
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            
            {/* CARD 1: SECTEURS */}
            <div className="border border-slate-200 p-4 space-y-4">
              <div className="flex items-center justify-between border-b pb-2">
                <span className="font-black text-xs uppercase text-slate-800">Secteurs de Travail</span>
                <span className="font-mono text-[9px] font-bold text-slate-400">({platformSettings.sectors.length} actifs)</span>
              </div>
              <div className="space-y-1 max-h-60 overflow-y-auto">
                {platformSettings.sectors.map((sec, idx) => (
                  <div key={idx} className="flex justify-between items-center py-1.5 px-2 bg-slate-50 border border-slate-100 font-bold text-xs uppercase text-slate-700">
                    <span>{sec}</span>
                    <button 
                      onClick={async () => {
                        try {
                          const updated = platformSettings.sectors.filter((_, i) => i !== idx);
                          setPlatformSettings(prev => ({ ...prev, sectors: updated }));
                          await setDoc(doc(db, 'settings', 'platform'), { sectors: updated }, { merge: true });
                        } catch (err) {
                          console.error("Erreur de suppression du secteur:", err);
                        }
                      }}
                      className="text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                      title="Supprimer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                {platformSettings.sectors.length === 0 && (
                  <p className="text-[10px] text-slate-400 italic">Aucun secteur configuré</p>
                )}
              </div>
              <div className="flex gap-2 pt-2 border-t border-slate-100">
                <input 
                  type="text"
                  placeholder="Nouveau secteur (Ex: Imiter Est)..."
                  value={newSector}
                  onChange={e => setNewSector(e.target.value)}
                  className="flex-1 text-xs border border-slate-300 p-1.5 px-2 font-bold uppercase outline-none focus:border-[#8B0000]"
                />
                <button
                  onClick={async () => {
                    if (newSector.trim()) {
                      try {
                        const updated = [...platformSettings.sectors, newSector.trim()];
                        setPlatformSettings(prev => ({ ...prev, sectors: updated }));
                        await setDoc(doc(db, 'settings', 'platform'), { sectors: updated }, { merge: true });
                        setNewSector('');
                      } catch (err) {
                        console.error("Erreur d'ajout du secteur:", err);
                      }
                    }
                  }}
                  className="bg-[#141414] hover:bg-[#8B0000] text-white px-3 py-1.5 font-black text-xs uppercase transition-colors"
                >
                  Ajouter
                </button>
              </div>
            </div>

            {/* CARD 2: ENGINS (LHD) */}
            <div className="border border-slate-200 p-4 space-y-4">
              <div className="flex items-center justify-between border-b pb-2">
                <span className="font-black text-xs uppercase text-slate-800">Engins de Charge (LHD)</span>
                <span className="font-mono text-[9px] font-bold text-slate-400">({platformSettings.engines.length} actifs)</span>
              </div>
              <div className="space-y-1 max-h-60 overflow-y-auto">
                {platformSettings.engines.map((eng, idx) => (
                  <div key={idx} className="flex justify-between items-center py-1.5 px-2 bg-slate-50 border border-slate-100 font-bold text-xs uppercase text-slate-700">
                    <span>{eng}</span>
                    <button 
                      onClick={async () => {
                        try {
                          const updated = platformSettings.engines.filter((_, i) => i !== idx);
                          setPlatformSettings(prev => ({ ...prev, engines: updated }));
                          await setDoc(doc(db, 'settings', 'platform'), { engines: updated }, { merge: true });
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
                ))}
                {platformSettings.engines.length === 0 && (
                  <p className="text-[10px] text-slate-400 italic">Aucun engin configuré</p>
                )}
              </div>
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
                    if (newEngine.trim()) {
                      try {
                        const updated = [...platformSettings.engines, newEngine.trim()];
                        setPlatformSettings(prev => ({ ...prev, engines: updated }));
                        await setDoc(doc(db, 'settings', 'platform'), { engines: updated }, { merge: true });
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


          </div>

          <WagonsTargetPanel
            settings={platformSettings}
            operator={user?.email || 'Administrateur'}
            operatorUid={user?.uid}
          />

          {/* SECTION: PARAMÈTRES OPÉRATIONNELS */}
          <div className="border-t border-slate-100 pt-5 mt-4 space-y-4">
            <h4 className="text-xs font-black uppercase text-slate-800 tracking-wider flex items-center gap-2">
              ⚙️ Paramètres Opérationnels
            </h4>
            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">
              Configuration globale des rendements, KPI de minage et consommations d'explosifs théoriques.
            </p>
            
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Groupe 1: Avancement par type de barre */}
              <div className="bg-slate-50 border border-slate-200 p-4 rounded space-y-3">
                <h5 className="text-[10px] font-black uppercase text-slate-700 tracking-wider border-b border-slate-200 pb-1.5 flex items-center gap-1.5">
                  📐 Avancement par barre
                </h5>
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col gap-1">
                    <label className="text-[9px] font-bold uppercase tracking-wider text-slate-500">Barre 1.8m (m)</label>
                    <input 
                      type="number" 
                      step="0.1" 
                      value={operationalSettings.advance_18m}
                      onChange={(e) => setOperationalSettings(prev => ({ ...prev, advance_18m: Number(e.target.value) || 0 }))}
                      className="text-xs border border-slate-300 p-2 font-black outline-none focus:border-[#8B0000] bg-white text-center rounded shadow-xs"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[9px] font-bold uppercase tracking-wider text-slate-500">Barre 2.4m (m)</label>
                    <input 
                      type="number" 
                      step="0.1" 
                      value={operationalSettings.advance_24m}
                      onChange={(e) => setOperationalSettings(prev => ({ ...prev, advance_24m: Number(e.target.value) || 0 }))}
                      className="text-xs border border-slate-300 p-2 font-black outline-none focus:border-[#8B0000] bg-white text-center rounded shadow-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Classification des rendements — règle unique, lecture seule (src/lib/yieldClassification.ts) */}
              <div className="bg-slate-50 border border-slate-200 p-4 rounded space-y-3">
                <h5 className="text-[10px] font-black uppercase text-slate-700 tracking-wider border-b border-slate-200 pb-1.5 flex items-center gap-1.5">
                  ⚡ KPI Barre 1.8m
                </h5>
                <div className="space-y-1.5 text-[10px] font-bold">
                  <div className="flex justify-between"><span className="text-emerald-700 uppercase">Performant</span><span className="font-mono text-slate-700">≥ {YIELD_THRESHOLDS['1.8m'].performant} m</span></div>
                  <div className="flex justify-between"><span className="text-amber-700 uppercase">Acceptable</span><span className="font-mono text-slate-700">entre les deux</span></div>
                  <div className="flex justify-between"><span className="text-rose-700 uppercase">Faible</span><span className="font-mono text-slate-700">≤ {YIELD_THRESHOLDS['1.8m'].faible} m</span></div>
                </div>
                <p className="text-[9px] text-slate-400 italic">Règle fixe, commune à toutes les pages (non modifiable ici).</p>
              </div>

              <div className="bg-slate-50 border border-slate-200 p-4 rounded space-y-3">
                <h5 className="text-[10px] font-black uppercase text-slate-700 tracking-wider border-b border-slate-200 pb-1.5 flex items-center gap-1.5">
                  ⚡ KPI Barre 2.4m
                </h5>
                <div className="space-y-1.5 text-[10px] font-bold">
                  <div className="flex justify-between"><span className="text-emerald-700 uppercase">Performant</span><span className="font-mono text-slate-700">≥ {YIELD_THRESHOLDS['2.4m'].performant} m</span></div>
                  <div className="flex justify-between"><span className="text-amber-700 uppercase">Acceptable</span><span className="font-mono text-slate-700">entre les deux</span></div>
                  <div className="flex justify-between"><span className="text-rose-700 uppercase">Faible</span><span className="font-mono text-slate-700">≤ {YIELD_THRESHOLDS['2.4m'].faible} m</span></div>
                </div>
                <p className="text-[9px] text-slate-400 italic">Règle fixe, commune à toutes les pages (non modifiable ici).</p>
              </div>

              {/* Explosifs : le calcul technique est la source unique (src/pages/TechniqueMiniere/explosifsCalc.ts) — lecture seule */}
              <div className="bg-slate-50 border border-slate-200 p-4 rounded space-y-3 col-span-1 md:col-span-2 lg:col-span-2">
                <h5 className="text-[10px] font-black uppercase text-slate-700 tracking-wider border-b border-slate-200 pb-1.5 flex items-center gap-1">
                  💥 Explosifs — calcul technique (lecture seule)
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
                            <span className="font-mono text-slate-800">{d.totalHoles} trous • {d.anfoKgTotal} kg ANFO • {d.tovexCartouches} cart. TOVEX • {d.amorces} amorces</span>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
                <p className="text-[9px] text-slate-400 italic">Source unique : le calcul technique (Technique minière). Ces valeurs alimentent le pré-remplissage du registre et les analyses ; elles ne se saisissent plus ici.</p>
              </div>
            </div>

            {/* Groupe 6: Coût de revient au mètre — SUPERADMIN UNIQUEMENT */}
            {isSuperAdminPrix && (
              <div className="border-t border-slate-100 pt-5 mt-4 space-y-4">
                <h4 className="text-xs font-black uppercase text-slate-800 tracking-wider flex items-center gap-2">
                  💰 Coût de Revient au Mètre (Superadmin uniquement)
                </h4>
                <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">
                  Chaque changement est historisé et daté. Le prix appliqué à une volée ratée est toujours celui en vigueur à sa date réelle — les volées passées ne sont jamais recalculées.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-slate-50 border border-slate-200 p-4 rounded space-y-2">
                    <h5 className="text-[10px] font-black uppercase text-slate-700 tracking-wider border-b border-slate-200 pb-1.5">
                      Galerie 9m²
                    </h5>
                    <p className="text-[10px] text-slate-500 font-bold">
                      Prix actuel : <span className="text-slate-900 font-black">{prixMetre9m2History[prixMetre9m2History.length - 1].price.toLocaleString('fr-FR')} DH/m</span>
                      {' '}(depuis le {prixMetre9m2History[prixMetre9m2History.length - 1].effectiveDate})
                    </p>
                    <input
                      type="number"
                      step="1"
                      placeholder="Nouveau prix (DH/m)"
                      value={newPrixMetre9m2}
                      onChange={(e) => setNewPrixMetre9m2(e.target.value)}
                      className="text-xs border border-slate-300 p-2 font-black outline-none focus:border-[#8B0000] bg-white text-center rounded shadow-xs w-full"
                    />
                  </div>
                  <div className="bg-slate-50 border border-slate-200 p-4 rounded space-y-2">
                    <h5 className="text-[10px] font-black uppercase text-slate-700 tracking-wider border-b border-slate-200 pb-1.5">
                      Galerie 12m²
                    </h5>
                    <p className="text-[10px] text-slate-500 font-bold">
                      Prix actuel : <span className="text-slate-900 font-black">{prixMetre12m2History[prixMetre12m2History.length - 1].price.toLocaleString('fr-FR')} DH/m</span>
                      {' '}(depuis le {prixMetre12m2History[prixMetre12m2History.length - 1].effectiveDate})
                    </p>
                    <input
                      type="number"
                      step="1"
                      placeholder="Nouveau prix (DH/m)"
                      value={newPrixMetre12m2}
                      onChange={(e) => setNewPrixMetre12m2(e.target.value)}
                      className="text-xs border border-slate-300 p-2 font-black outline-none focus:border-[#8B0000] bg-white text-center rounded shadow-xs w-full"
                    />
                  </div>
                </div>
                <div className="flex justify-end pt-2">
                  <button
                    onClick={async () => {
                      const today = new Date().toISOString().slice(0, 10);
                      const nowIso = new Date().toISOString();
                      const authorEmail = user?.email || 'Superadmin';
                      let updatedNine = prixMetre9m2History;
                      let updatedTwelve = prixMetre12m2History;
                      let hasChange = false;

                      const val9 = parseFloat(newPrixMetre9m2);
                      if (!isNaN(val9) && val9 > 0 && val9 !== prixMetre9m2History[prixMetre9m2History.length - 1].price) {
                        const oldVal = prixMetre9m2History[prixMetre9m2History.length - 1].price;
                        updatedNine = [...prixMetre9m2History, { price: val9, effectiveDate: today, changedBy: authorEmail, changedAt: nowIso }];
                        await logPlanningAction(authorEmail, 'MODIFICATION_PRIX_METRE_9M2', 'Superadmin', today, `Prix 9m² changé de ${oldVal} DH/m à ${val9} DH/m`);
                        hasChange = true;
                      }

                      const val12 = parseFloat(newPrixMetre12m2);
                      if (!isNaN(val12) && val12 > 0 && val12 !== prixMetre12m2History[prixMetre12m2History.length - 1].price) {
                        const oldVal = prixMetre12m2History[prixMetre12m2History.length - 1].price;
                        updatedTwelve = [...prixMetre12m2History, { price: val12, effectiveDate: today, changedBy: authorEmail, changedAt: nowIso }];
                        await logPlanningAction(authorEmail, 'MODIFICATION_PRIX_METRE_12M2', 'Superadmin', today, `Prix 12m² changé de ${oldVal} DH/m à ${val12} DH/m`);
                        hasChange = true;
                      }

                      if (!hasChange) {
                        alert("Aucun nouveau prix valide saisi.");
                        return;
                      }

                      try {
                        await setDoc(doc(db, 'platform_settings', 'config'), {
                          prixMetre9m2History: updatedNine,
                          prixMetre12m2History: updatedTwelve,
                        }, { merge: true });
                        setPrixMetre9m2History(updatedNine);
                        setPrixMetre12m2History(updatedTwelve);
                        setNewPrixMetre9m2('');
                        setNewPrixMetre12m2('');
                        alert("💾 Prix de revient au mètre mis à jour avec succès !");
                      } catch (err) {
                        console.error("Erreur de sauvegarde du prix au mètre:", err);
                        alert("Une erreur est survenue lors de l'enregistrement.");
                      }
                    }}
                    className="px-5 py-2.5 bg-[#8B0000] text-white text-[10px] font-black uppercase tracking-wider rounded-none hover:bg-red-800 transition-colors flex items-center gap-2 shadow-sm"
                  >
                    💾 Enregistrer le nouveau prix
                  </button>
                </div>
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                onClick={async () => {
                  try {
                    await setDoc(doc(db, 'platform_settings', 'config'), {
                      advance_18m: Number(operationalSettings.advance_18m) || 1.7,
                      advance_24m: Number(operationalSettings.advance_24m) || 2.3,
                    }, { merge: true });
                    alert("💾 Paramètres opérationnels enregistrés avec succès !");
                  } catch (err) {
                    console.error("Erreur de sauvegarde des paramètres:", err);
                    alert("Une erreur est survenue lors de l'enregistrement des paramètres.");
                  }
                }}
                className="px-5 py-2.5 bg-[#8B0000] text-white text-[10px] font-black uppercase tracking-wider rounded-none hover:bg-red-800 transition-colors flex items-center gap-2 shadow-sm"
              >
                💾 Enregistrer les paramètres opérationnels
              </button>
            </div>
          </div>

          {profile?.role === 'admin' && (
            <div className="border-t border-slate-100 pt-5 mt-4 space-y-4">
              <h4 className="text-xs font-black uppercase text-slate-800 tracking-wider flex items-center gap-2">
                🏔️ Gestion des Sites
              </h4>
              <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">
                Configuration multi-sites de la plateforme. Initialisation et visualisation des caractéristiques géologiques et opérationnelles des sites miniers.
              </p>

              {loadingSmiSite ? (
                <div className="text-xs font-bold text-slate-400 uppercase tracking-wider p-4">Chargement du site...</div>
              ) : !smiSite ? (
                <div className="bg-slate-50 border border-slate-200 p-6 rounded text-center space-y-4">
                  <div className="text-xs font-bold uppercase text-slate-500">Aucun site initialisé</div>
                  <button
                    onClick={handleInitSmiSite}
                    className="px-5 py-2.5 bg-gradient-to-r from-[#b8860b] to-[#ffd700] hover:from-[#a07409] hover:to-[#e5bf4e] text-slate-950 font-black text-[10px] uppercase tracking-wider rounded shadow-md cursor-pointer hover:scale-[1.02] active:scale-[0.98] transition-transform"
                  >
                    🚀 Initialiser le site CHANTIER MINIER (X)
                  </button>
                </div>
              ) : (
                <div className="border border-slate-200 rounded overflow-hidden">
                  <div className="bg-[#0f172a] text-white px-4 py-3 flex items-center justify-between">
                    <span className="font-black text-xs uppercase tracking-wider">Fiche Technique : {smiSite.name || 'CHANTIER MINIER (X)'}</span>
                    <span className="bg-[#ffd700] text-slate-950 text-[9px] font-black uppercase px-2 py-0.5 tracking-wider rounded">SMI</span>
                  </div>
                  <div className="bg-white p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="space-y-1">
                      <span className="block text-[9px] font-bold text-slate-400 uppercase tracking-wider">Minerai extrait</span>
                      <span className="block font-black text-xs text-slate-800 uppercase">{smiSite.minerai || 'N/A'}</span>
                    </div>
                    <div className="space-y-1">
                      <span className="block text-[9px] font-bold text-slate-400 uppercase tracking-wider">Type de mine</span>
                      <span className="block font-black text-xs text-slate-800 uppercase">{smiSite.type || 'N/A'}</span>
                    </div>
                    <div className="space-y-1">
                      <span className="block text-[9px] font-bold text-slate-400 uppercase tracking-wider">Nombre de postes</span>
                      <span className="block font-black text-xs text-slate-800 uppercase">{smiSite.postes !== undefined ? `${smiSite.postes} postes` : 'N/A'}</span>
                    </div>
                    <div className="space-y-1">
                      <span className="block text-[9px] font-bold text-slate-400 uppercase tracking-wider">Coefficient de roche</span>
                      <span className="block text-xs font-bold text-slate-700">
                        <strong className="font-black text-slate-800 uppercase">{smiSite.roche?.coefficient || 'N/A'}</strong> — {smiSite.roche?.description || 'N/A'}
                      </span>
                    </div>
                    <div className="space-y-1 col-span-1 md:col-span-2 lg:col-span-1">
                      <span className="block text-[9px] font-bold text-slate-400 uppercase tracking-wider">Taillant de foration</span>
                      <span className="block text-xs font-bold text-slate-700">
                        Diamètre <strong className="font-black text-slate-800">{smiSite.taillant?.diametre || 'N/A'} mm</strong> (Type : <strong className="font-black text-slate-800 uppercase">{smiSite.taillant?.type || 'N/A'}</strong>)
                      </span>
                    </div>
                    <div className="space-y-1.5 col-span-1 md:col-span-2">
                      <span className="block text-[9px] font-bold text-slate-400 uppercase tracking-wider">Secteurs géographiques</span>
                      <div className="flex flex-wrap gap-1">
                        {Array.isArray(smiSite.secteurs) && smiSite.secteurs.length > 0 ? (
                          smiSite.secteurs.map((s: string, i: number) => (
                            <span key={i} className="bg-[#ffd700]/15 text-[#b8860b] border border-[#b8860b]/20 px-2 py-0.5 text-[10px] font-bold uppercase rounded">
                              {s}
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-slate-400 italic">Aucun secteur configuré</span>
                        )}
                      </div>
                    </div>
                    <div className="space-y-1.5 col-span-1 md:col-span-2 lg:col-span-1">
                      <span className="block text-[9px] font-bold text-slate-400 uppercase tracking-wider">Types de galeries (m²)</span>
                      <div className="flex flex-wrap gap-1">
                        {Array.isArray(smiSite.galleryTypes) && smiSite.galleryTypes.length > 0 ? (
                          smiSite.galleryTypes.map((g: string, i: number) => (
                            <span key={i} className="bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 text-[10px] font-mono font-bold uppercase rounded">
                              {g} m²
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-slate-400 italic">Aucun type de galerie configuré</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SECTION: CAPACITÉS DES ENGINS LHD */}
          <div className="border-t border-slate-100 pt-5 mt-4 space-y-2">
            <h4 className="text-xs font-black uppercase text-slate-800 tracking-wider flex items-center gap-2">
              <Tractor className="w-3.5 h-3.5 text-slate-700" /> Capacités des Godets LHD (en m³ foisonné)
            </h4>
            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">
              Définissez la capacité du godet par engin LHD, en m³ foisonné (déblai stérile). Repère de conversion : m³ = tonnage du godet ÷ densité foisonnée stérile (~1,8 t/m³). ST2D (ancienne) ≈ 1,7 m³ · ST2G (nouvelle) ≈ 2,0 m³.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-3 bg-slate-50 border border-slate-200 p-4 rounded">
              {Object.keys(platformSettings.lhdBucketCapacities || {
                'ST2D': 1.7,
                'ST2D 1': 1.7,
                'ST2D 3': 1.7,
                'ST2D 4': 1.7,
                'ST2D 5': 1.7,
                'ST2D 6': 1.7,
                'ST2G': 2.0,
              }).map((key) => {
                const caps = platformSettings.lhdBucketCapacities || {
                  'ST2D': 1.7,
                  'ST2D 1': 1.7,
                  'ST2D 3': 1.7,
                  'ST2D 4': 1.7,
                  'ST2D 5': 1.7,
                  'ST2D 6': 1.7,
                  'ST2G': 2.0,
                };
                return (
                  <div key={key} className="flex flex-col gap-1">
                    <label className="text-[9px] font-black uppercase tracking-wider text-slate-500 text-center">
                      {key}
                    </label>
                    <div className="flex items-center gap-1 justify-center">
                      <input 
                        type="number"
                        min="0.1"
                        step="0.1"
                        value={caps[key] !== undefined ? caps[key] : 2.0}
                        onChange={async (e) => {
                          const val = Number(e.target.value) || 2.0;
                          const updatedCaps = { ...caps, [key]: val };
                          try {
                            setPlatformSettings(prev => ({ ...prev, lhdBucketCapacities: updatedCaps }));
                            await setDoc(doc(db, 'settings', 'platform'), { lhdBucketCapacities: updatedCaps }, { merge: true });
                          } catch (err) {
                            console.error("Erreur de mise à jour lhdBucketCapacities:", err);
                          }
                        }}
                        className="w-16 text-xs border border-slate-300 p-1 font-black outline-none focus:border-[#8B0000] bg-white text-center rounded shadow-sm"
                      />
                      <span className="text-[9px] font-bold text-slate-500">m³</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* SECTION: TABLEAU DES RÔLES ET PERMISSIONS DE LA PLATEFORME */}
          <div className="border-t border-slate-100 pt-5 mt-4 space-y-3">
            <h4 className="text-xs font-black uppercase text-slate-800 tracking-wider flex items-center gap-2">
              🛡️ Tableau d'Attribution des Rôles &amp; Permissions de la Plateforme (S.M.I)
            </h4>
            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">
              Définir les habilitations fonctionnelles par type de compte pour s'aligner sur la hiérarchie et la politique d'exploitation de la mine.
            </p>

            <div className="overflow-x-auto bg-white border border-slate-200 rounded-lg shadow-sm">
              <table className="min-w-full divide-y divide-slate-200 animate-fade-in">
                <thead className="bg-[#141414] text-[9.5px] uppercase font-black tracking-wider text-white">
                  <tr>
                    <th scope="col" className="px-4 py-3 text-left">Rôle Utilisateur</th>
                    <th scope="col" className="px-4 py-3 text-center">Module Planning</th>
                    <th scope="col" className="px-4 py-3 text-center">Rapports &amp; Suivi Production</th>
                    <th scope="col" className="px-4 py-3 text-center">Gestion Chantiers</th>
                    <th scope="col" className="px-4 py-3 text-center">Paramètres Globaux</th>
                    <th scope="col" className="px-4 py-3 text-center">Approbateur Dérogations</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-[11px] font-bold text-slate-700">
                  {Object.keys(rolePermissions).map((role) => {
                    const perm = rolePermissions[role] || {};

                    const updatePerm = async (field: string, val: any) => {
                      const updatedRoleData = { ...perm, [field]: val };
                      const fullUpdated = { ...rolePermissions, [role]: updatedRoleData };
                      setRolePermissions(fullUpdated);
                      try {
                        await setDoc(doc(db, 'settings', 'permissions'), fullUpdated, { merge: true });
                      } catch (err) {
                        console.error("Error updating permissions document: ", err);
                      }
                    };

                    return (
                      <tr key={role} className="hover:bg-slate-50/50">
                        <td className="px-4 py-4 whitespace-nowrap">
                          <div className="flex flex-col">
                            <span className="text-xs font-black text-slate-900 uppercase tracking-wide">{role}</span>
                            <span className="text-[9px] text-slate-400 font-semibold uppercase tracking-wider mt-0.5">
                              {role === 'Super Admin' && "Supervision totale & super-administrateur"}
                              {role === 'Directeur Technique' && "Suivi permanent de production & direction générale"}
                              {role === 'Secretaire' && "Opérateur de permanence (Bureau jour)"}
                              {role === 'Magasinier' && "Gestion de stock & distribution d'explosifs"}
                            </span>
                          </div>
                        </td>

                        <td className="px-4 py-4 text-center whitespace-nowrap">
                          <select
                            value={perm.planning || 'none'}
                            onChange={(e) => updatePerm('planning', e.target.value)}
                            className="bg-white border border-slate-300 rounded px-2.5 py-1 text-[10px] uppercase font-black text-slate-800 outline-none focus:ring-1 focus:ring-[#8B0000]"
                          >
                            <option value="full">Saisie totale &amp; Clones</option>
                            <option value="write">Saisie limitée (J)</option>
                            <option value="read">Lecture seule</option>
                            <option value="none">Aucun accès</option>
                          </select>
                        </td>

                        <td className="px-4 py-4 text-center whitespace-nowrap">
                          <select
                            value={perm.production || 'none'}
                            onChange={(e) => updatePerm('production', e.target.value)}
                            className="bg-white border border-slate-300 rounded px-2.5 py-1 text-[10px] uppercase font-black text-slate-800 outline-none focus:ring-1 focus:ring-[#8B0000]"
                          >
                            <option value="full">Total (Consolidé + PDF)</option>
                            <option value="write">Saisie seulement</option>
                            <option value="read">Consultation seulement</option>
                            <option value="none">Aucun accès</option>
                          </select>
                        </td>

                        <td className="px-4 py-4 text-center whitespace-nowrap">
                          <select
                            value={perm.chantiers || 'none'}
                            onChange={(e) => updatePerm('chantiers', e.target.value)}
                            className="bg-white border border-slate-300 rounded px-2.5 py-1 text-[10px] uppercase font-black text-slate-800 outline-none focus:ring-1 focus:ring-[#8B0000]"
                          >
                            <option value="full">Administration complète</option>
                            <option value="read">Consultation seule</option>
                            <option value="none">Aucun accès</option>
                          </select>
                        </td>

                        <td className="px-4 py-4 text-center whitespace-nowrap">
                          <select
                            value={perm.settings || 'none'}
                            onChange={(e) => updatePerm('settings', e.target.value)}
                            className="bg-white border border-slate-300 rounded px-2.5 py-1 text-[10px] uppercase font-black text-slate-800 outline-none focus:ring-1 focus:ring-[#8B0000]"
                          >
                            <option value="full">Accès Administrateur</option>
                            <option value="read">Lecture seule</option>
                            <option value="none">Aucun accès</option>
                          </select>
                        </td>

                        <td className="px-4 py-4 text-center whitespace-nowrap">
                          <input
                            type="checkbox"
                            checked={!!perm.approve}
                            onChange={(e) => updatePerm('approve', e.target.checked)}
                            className="w-4 h-4 text-[#8B0000] border-slate-300 rounded focus:ring-[#8B0000]"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* SECTION: CLÔTURE MENSUELLE DES ACTIVITÉS MINE */}
          <div className="border-t border-slate-100 pt-5 mt-4 space-y-2">
            <h4 className="text-xs font-black uppercase text-slate-800 tracking-wider flex items-center gap-2">
              🔒 Clôture Mensuelle des Activités de Production &amp; Planning
            </h4>
            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">
              Verrouiller définitivement l'ensemble des données d'un mois de l'exercice. Plus aucune modification ne sera autorisée après clôture.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 p-4 rounded">
              {['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'].map(m => {
                const closure = closures[m];
                return (
                  <div key={m} className={`flex flex-col justify-between p-3 border rounded text-xs ${closure ? 'bg-red-50/70 border-red-200' : 'bg-slate-100 border-slate-200'}`}>
                    <div className="flex items-center justify-between font-black uppercase tracking-wider">
                      <span>Mois : {m}</span>
                      {closure ? (
                        <span className="text-[9px] text-red-700 bg-red-100 px-1 py-0.2 rounded-sm font-extrabold uppercase">🔒 Clôturé</span>
                      ) : (
                        <span className="text-[9px] text-emerald-700 bg-emerald-50 px-1 py-0.2 rounded-sm font-extrabold uppercase">🔓 Ouvert</span>
                      )}
                    </div>
                    {closure ? (
                      <div className="flex flex-col h-full justify-between">
                        <div className="mt-2 text-[9.5px] text-slate-500 font-medium">
                          Par : <strong className="text-slate-800">{closure.closedBy}</strong>
                          <br />
                          Le : {new Date(closure.closedAt).toLocaleDateString()} à {new Date(closure.closedAt).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                          {closure.closureDate && (<><br />Clôture au : <strong className="text-slate-800">{closure.closureDate}</strong></>)}
                        </div>
                        <button
                          onClick={async () => {
                            const confirmReopen = window.confirm(`⚠️ IMPORTANT ! Voulez-vous vraiment réouvrir le mois de ${m} ?\n\nUne fois réouvert, les utilisateurs pourront à nouveau modifier les plannings et les registres journaliers pour ce mois.`);
                            if (confirmReopen) {
                              try {
                                await updateDoc(doc(db, 'settings', 'closures'), {
                                  [m]: deleteField()
                                });
                                await addDoc(collection(db, 'audit_logs'), {
                                  action: 'REOUVERTURE_MOIS',
                                  month: m, // format YYYY-MM
                                  reopenedBy: user?.displayName || user?.email || 'Administrateur',
                                  reopenedByUid: user?.uid || '',
                                  reopenedAt: new Date().toISOString(),
                                  originalClosedBy: closure.closedBy || '',
                                  originalClosedAt: closure.closedAt || ''
                                });
                              } catch (err: any) {
                                alert(`Erreur lors de la réouverture : ${err.message}`);
                              }
                            }
                          }}
                          className="mt-3.5 w-full bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[9.5px] uppercase py-1 px-2.5 transition-colors cursor-pointer text-center rounded border-0"
                        >
                          🔓 Réouvrir le mois
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2 mt-3.5">
                        <label className="text-[9px] font-bold uppercase text-slate-500 leading-tight">
                          Date de clôture<br />(1er jour du mois suivant — Règle B)
                        </label>
                        <input
                          type="date"
                          value={closureDateInputs[m] || `${m}-25`}
                          onChange={e => setClosureDateInputs(prev => ({ ...prev, [m]: e.target.value }))}
                          className="text-xs border border-slate-300 p-1.5 font-bold outline-none focus:border-[#8B0000] bg-white rounded w-full"
                        />
                        <button
                          onClick={async () => {
                            const closureDate = (closureDateInputs[m] || `${m}-25`).trim();
                            if (!/^\d{4}-\d{2}-\d{2}$/.test(closureDate)) {
                              alert("Veuillez saisir une date de clôture valide (AAAA-MM-JJ).");
                              return;
                            }
                            const confirmClose = window.confirm(`⚠️ ATTENTION ! Clôturer définitivement le mois ${m} ?\n\nDate de clôture : ${closureDate}\n(la production de CE jour-là comptera sur le mois SUIVANT — Règle B).\n\nAction STRICTEMENT IRRÉVERSIBLE : toutes les fiches du mois ${m} seront verrouillées.`);
                            if (confirmClose) {
                              try {
                                await setDoc(doc(db, 'settings', 'closures'), {
                                  [m]: {
                                    closedBy: user?.displayName || user?.email || 'Administrateur SMI',
                                    closedAt: new Date().toISOString(),
                                    closureDate: closureDate,
                                    month: m
                                  }
                                }, { merge: true });
                              } catch (err: any) {
                                alert(`Erreur lors de la clôture : ${err.message}`);
                              }
                            }
                          }}
                          className="w-full bg-[#141414] hover:bg-red-700 text-white font-black text-[9.5px] uppercase py-1 px-2.5 transition-colors cursor-pointer text-center rounded border-0"
                        >
                          ⛔ Clôturer le mois
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : activeAdminSubTab === 'demandes' ? (
        /* DEMANDES DE MODIFICATION TAB PANEL */
        <div className="bg-white border border-slate-200 p-6 space-y-6 shadow-sm font-sans">
          <div className="border-b border-slate-100 pb-3 flex justify-between items-center">
            <div>
              <h3 className="text-sm font-black uppercase text-[#8B0000] tracking-wide">
                🔒 Demandes de Déverrouillage Exceptionnel (Niveau 2)
              </h3>
              <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mt-1">
                Gérer les demandes de dérogations formulées par le secrétariat sur les plannings vieux de plus de 24h.
              </p>
            </div>
            <span className="bg-red-50 text-red-800 font-black px-2.5 py-1 rounded text-xs select-none">
              {requests.filter(r => r.status === 'pending').length} en attente
            </span>
          </div>

          <div className="space-y-4">
            {requests.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed border-slate-200 rounded-xl">
                <span className="text-3xl">🕊️</span>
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
                    const diffMs = new Date(req.reopenUntil).getTime() - Date.now();
                    if (diffMs > 0) {
                      reopenTimeStr = `(Reste ${Math.ceil(diffMs / 1000 / 60)} minutes)`;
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
                              {isPending ? '⏳ En attente' : isApproved ? '✅ Approuvée' : '❌ Rejetée'}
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
                            {isApproved && <p>Re-ouvert jusqu'à : <strong>{new Date(req.reopenUntil).toLocaleTimeString()}</strong> <span className="text-emerald-700 font-bold">{reopenTimeStr}</span></p>}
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
                            className="bg-emerald-600 hover:bg-emerald-700 text-white font-black px-3.5 py-1.5 rounded-lg text-[9px] uppercase tracking-wider transition-all cursor-pointer shadow-xs"
                          >
                            Approuver (🔓 2H)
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
                  <span className="text-lg">🚫</span> Rejeter la demande de déverrouillage
                </h3>
                <p className="text-[9.5px] text-slate-400 font-medium">Spécifiez le motif de rejet pour la planification du {rejectTargetRequest?.dateId}. Ce motif sera notifié à l'utilisateur.</p>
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
                    className="flex-1 bg-[#8B0000] text-white font-black py-2 text-[10px] uppercase tracking-wider transition-colors hover:bg-red-800"
                  >
                    Confirmer le rejet
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* CUSTOM ADMIN CONFIRMATION DIALOG */}
        {adminConfirm.show && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[60] flex items-center justify-center p-4">
            <div 
              className="bg-white w-full max-w-lg rounded-none border-t-4 border-[#8B0000] border-x border-b border-slate-200 p-6 shadow-2xl relative font-sans text-left animate-fade-in"
            >
              <div className="mb-4">
                <h3 className="text-sm font-black tracking-tight text-slate-950 uppercase flex items-center gap-2">
                  {adminConfirm.title}
                </h3>
                <div className="h-px bg-slate-100 my-2" />
              </div>
              
              <div className="text-xs text-slate-600 font-medium leading-relaxed mb-6 whitespace-pre-wrap">
                {adminConfirm.message}
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setAdminConfirm(prev => ({ ...prev, show: false }))}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-black text-[10px] uppercase tracking-wider rounded border-0 cursor-pointer transition-colors"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const { actionType } = adminConfirm;
                    setAdminConfirm(prev => ({ ...prev, show: false }));
                    if (actionType === 'seed_workforce') {
                      executeSeedCompleteWorkforce();
                    }
                  }}
                  className="px-5 py-2 bg-[#8B0000] hover:bg-red-800 text-white font-black text-[10px] uppercase tracking-wider rounded border-0 cursor-pointer transition-colors shadow-sm"
                >
                  Confirmer et Lancer
                </button>
              </div>
            </div>
          </div>
        )}

        {/* CUSTOM ADMIN ALERT DIALOG */}
        {adminAlert?.show && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[70] flex items-center justify-center p-4">
            <div 
              className="bg-white w-full max-w-md rounded-none border border-slate-200 p-6 shadow-2xl relative font-sans text-left animate-fade-in"
            >
              <div className="mb-4">
                <h3 className="text-sm font-black tracking-tight text-slate-950 uppercase flex items-center gap-1.5">
                  {adminAlert.type === 'success' ? '🎉 Succès' : adminAlert.type === 'error' ? '❌ Erreur' : '⚠️ Attention'}
                </h3>
              </div>
              
              <div className="text-xs text-slate-700 font-medium leading-relaxed mb-6 whitespace-pre-wrap">
                {adminAlert.message}
              </div>

              <div className="flex justify-end border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setAdminAlert(null)}
                  className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-black text-[10px] uppercase tracking-wider rounded border-0 cursor-pointer transition-colors"
                >
                  D'accord
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    </div>
  );
};
