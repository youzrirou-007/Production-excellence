/**
 * Règles de la page « Import SMI » (Superadmin) : collections sauvegardées, collections vidées, collections jamais
 * touchées, limites de l'offre Spark, sérialisation de la sauvegarde. Aucune écriture ici : la page appelle Firestore.
 */
import { yieldThresholdOf } from '../yieldClassification';
import { ALL_BARS } from '../operationTypes';

/** Collections de DONNÉES vidées avant l'import (ordre de suppression : sous-collections d'abord). */
export const PURGE_COLLECTIONS = [
  'production',
  'daily_planning_sheets',
  'planning',
  'chantiers',
  'personnel',
  'attachements', // seulement les attachements NON signés (un signé reste : signature à annuler d'abord)
  'non_realisation_explanations',
  'failed_blasts',
  'rotations_drafts',
  'rotations_history',
  'modification_requests',
  'maintenance',
  'stocks',
] as const;

/** Jamais lues pour être supprimées, jamais vidées (décision de Yahya). */
export const PROTECTED_COLLECTIONS = ['users', 'sites', 'platform_settings', 'engines'] as const;
/** Document protégé dans `settings` (la purge ne touche aucun document de `settings`). */
export const PROTECTED_SETTINGS_DOC = 'settings/platform';

/** Journaux : sauvegardés, jamais supprimés. */
export const LOG_COLLECTIONS = [
  'audit_logs', 'logs', 'deleted_plannings_log', 'approval_requests', 'security_incidents',
] as const;

/** Autres collections sauvegardées (jamais supprimées). `production_history` n'est ni lue ni supprimée. */
export const OTHER_BACKUP_COLLECTIONS = [
  'users', 'sites', 'platform_settings', 'engines', 'settings', 'production_seals', 'counters', 'system_messages', 'user_presence',
] as const;

/** Limite de lectures de la sauvegarde (offre Spark : 50 000 lectures par jour, marge pour l'aperçu et le contrôle). */
export const BACKUP_READ_LIMIT = 40_000;
/** Limite de suppressions (offre Spark : 20 000 suppressions par jour, marge de sécurité). */
export const PURGE_DELETE_LIMIT = 18_000;
/** Taille d'un lot d'écritures (Firestore : 500 au plus). */
export const BATCH_SIZE = 400;
/** Mot à taper pour vider les données. */
export const PURGE_CONFIRM_WORD = 'VIDER';

export const chunk = <T,>(arr: readonly T[], size = BATCH_SIZE): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

/** Valeur Firestore → JSON (horodatage, référence, point géographique, octets) ; le reste tel quel. */
export function toBackupValue(v: any): any {
  if (v === null || v === undefined) return v ?? null;
  if (Array.isArray(v)) return v.map(toBackupValue);
  if (typeof v === 'object') {
    if (typeof v.toDate === 'function' && typeof v.seconds === 'number') {
      return { __type: 'timestamp', iso: v.toDate().toISOString(), seconds: v.seconds, nanoseconds: v.nanoseconds ?? 0 };
    }
    if (typeof v.path === 'string' && typeof v.id === 'string' && v.firestore) return { __type: 'reference', path: v.path };
    if (typeof v.latitude === 'number' && typeof v.longitude === 'number' && Object.keys(v).length <= 2) {
      return { __type: 'geopoint', latitude: v.latitude, longitude: v.longitude };
    }
    if (typeof v.toBase64 === 'function') return { __type: 'bytes', base64: v.toBase64() };
    const out: Record<string, any> = {};
    Object.keys(v).forEach(k => { out[k] = toBackupValue(v[k]); });
    return out;
  }
  return v;
}

/** Nom du fichier de sauvegarde : `sauvegarde_SMI_AAAA-MM-JJ_HHhMM.json`. */
export const backupFileName = (iso: string): string => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `sauvegarde_SMI_${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}h${p(d.getMinutes())}.json`;
};

/**
 * Seuils exigés par l'import : « Faible » 1,3 m (barre 1,8 m) et 1,9 m (barre 2,4 m), aucun seuil sur les autres barres
 * (sinon les 279 explications de rendement faible ne correspondraient pas aux écarts détectés).
 */
export function thresholdIssues(): string[] {
  const issues: string[] = [];
  const f18 = yieldThresholdOf('1.8m')?.faible;
  const f24 = yieldThresholdOf('2.4m')?.faible;
  if (f18 !== 1.3) issues.push(`Seuil « Faible » de la barre 1,8 m : ${f18 ?? 'aucun'} (l'import exige 1,3 m).`);
  if (f24 !== 1.9) issues.push(`Seuil « Faible » de la barre 2,4 m : ${f24 ?? 'aucun'} (l'import exige 1,9 m).`);
  ALL_BARS.filter(b => b !== '1.8m' && b !== '2.4m').forEach(b => {
    if (yieldThresholdOf(b)) issues.push(`Un seuil de rendement est réglé pour la barre ${b.replace('m', '').replace('.', ',')} m : l'import n'en prévoit aucun.`);
  });
  return issues;
}
