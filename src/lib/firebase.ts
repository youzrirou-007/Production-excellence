import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore, initializeFirestore, setLogLevel, persistentLocalCache, persistentMultipleTabManager, CACHE_SIZE_UNLIMITED, Firestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

// Suppress internal SDK transient network warning logs that trigger false-positive error alerts
setLogLevel('silent');

const configDbId = firebaseConfig.firestoreDatabaseId || undefined;

// Cache offline (IndexedDB) pour les opérations souterraines (réseau isolé SMI Imiter).
// Avec l'API moderne, le cache se configure À L'INITIALISATION : ce garde-fou doit
// donc être évalué AVANT la création de `db`.
const isPersistenceSafe = () => {
  try {
    // Dans une iframe (aperçu AI Studio), on désactive le cache persistant pour éviter un blocage de 30 s
    if (typeof window !== 'undefined' && window.self !== window.top) {
      return false;
    }
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      return false;
    }
    return true;
  } catch (e) {
    return false;
  }
};

export const db: Firestore = (() => {
  // ignoreUndefinedProperties : un champ « undefined » dans un enregistrement est ignoré au lieu de faire échouer toute l'écriture
  const baseSettings = { experimentalAutoDetectLongPolling: true, ignoreUndefinedProperties: true };

  // 1) Cache persistant multi-onglets, taille illimitée (navigation et historique plus rapides)
  if (isPersistenceSafe()) {
    try {
      const cachedSettings = {
        ...baseSettings,
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
          cacheSizeBytes: CACHE_SIZE_UNLIMITED,
        }),
      };
      return configDbId
        ? initializeFirestore(app, cachedSettings, configDbId)
        : initializeFirestore(app, cachedSettings);
    } catch (e) {
      console.warn('Firestore : cache persistant indisponible, repli sans cache :', e);
    }
  }

  // 2) Repli : initialisation sans cache persistant
  try {
    return configDbId
      ? initializeFirestore(app, baseSettings, configDbId)
      : initializeFirestore(app, baseSettings);
  } catch (e) {
    try {
      return configDbId ? getFirestore(app, configDbId) : getFirestore(app);
    } catch (innerErr) {
      console.warn('Initial Firestore setup error, defaulting to (default):', innerErr);
      return getFirestore(app);
    }
  }
})();

export const auth = getAuth(app);

// Centralized error handling as mandated by Firebase Skill
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export enum NonRealisationCause {
  BARRE_CONIQUE_CASSEE = 'barre_conique_cassee',
  CHANTIER_DANGER = 'chantier_danger',
  TAILLANT_MAUVAIS_ETAT = 'taillant_mauvais_etat',
  TAILLANT_CASSE = 'taillant_casse',
  NON_RESPECT_ALIGNEMENT_TROUS = 'non_respect_alignement_trous',
  NON_RESPECT_METHODES_FORAGE = 'non_respect_methodes_forage',
  ROCHES_DURES = 'roches_dures',
  MANQUE_PERSONNEL = 'manque_personnel',
  PANNE_ENGIN = 'panne_engin',
  CHANTIER_NON_DEBLAYE = 'chantier_non_deblaye',
  PANNE_CHARGEUSE_LHD = 'panne_chargeuse_lhd',
  MANQUE_CONDUCTEUR = 'manque_conducteur',
  VOIE_ENCOMBREE = 'voie_encombree',
  PROBLEME_VENTILATION = 'probleme_ventilation',
  ARRET_CONSIGNATION = 'arret_consignation',
  MANQUE_GASOIL = 'manque_gasoil',
  PANNE_TREUIL = 'panne_treuil',
  PROBLEME_VOIE = 'probleme_voie',
  MANQUE_WAGONS = 'manque_wagons',
  ARRET_ELECTRIQUE = 'arret_electrique',
  MANQUE_EQUIPIERS = 'manque_equipiers',
  BOURRAGE_BURE = 'bourrage_bure',
  PIECE_INDISPONIBLE = 'piece_indisponible',
  DIAGNOSTIC_COMPLEXE = 'diagnostic_complexe',
  ARRET_SECURITE = 'arret_securite',
  MANQUE_PERSONNEL_TECHNIQUE = 'manque_personnel_technique',
  PRIORITE_CHANGEE = 'priorite_changee',
  AUTRE = 'autre'
}
