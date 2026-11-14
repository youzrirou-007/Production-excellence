/**
 * Marque affichée en tête (et pied) des rapports PDF / exports générés par la plateforme.
 *
 * Source UNIQUE du nom du site pour tous les rapports, présents et futurs : un générateur de rapport
 * importe getReportSiteName() au lieu d'écrire « HYDROMINES » en dur. La valeur par défaut reste
 * « HYDROMINES » ; le Superadmin peut la changer depuis Administration → Paramètres
 * (settings/platform.reportSiteName), appliquée au démarrage via setReportSiteName().
 */
export const REPORT_SITE_NAME_DEFAULT = 'HYDROMINES';

let reportSiteName = REPORT_SITE_NAME_DEFAULT;

/** Nom du site affiché dans les rapports (valeur active). */
export function getReportSiteName(): string {
  return reportSiteName;
}

/** Surcharge le nom du site des rapports. Ignore une valeur vide (on garde alors le défaut courant). */
export function setReportSiteName(name?: string | null): void {
  if (typeof name === 'string' && name.trim() !== '') reportSiteName = name.trim();
}
