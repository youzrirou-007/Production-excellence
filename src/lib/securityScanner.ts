/**
 * securityScanner.ts — Détection d'injections / malware côté client, journalisation d'incidents
 * et génération de rapports de preuve. Réutilisable par TOUTES les pages.
 *
 * Principe : on NE fait jamais confiance à la détection client comme unique rempart (les vraies
 * garanties sont les règles Firestore + le fait que Firestore ne fait pas de SQL). Mais on bloque
 * la soumission, on trace l'auteur, et on produit une preuve téléchargeable + une alerte temps réel.
 */

import { collection, addDoc } from 'firebase/firestore';
import { db } from './firebase';
import { serverIso } from './serverClock';
import { getReportSiteName } from './reportBranding';

export type ThreatType = 'XSS' | 'SQL' | 'PATH_TRAVERSAL';

export interface ThreatMatch {
  type: ThreatType;
  label: string;        // libellé FR lisible
  pattern: string;      // le motif concret qui a déclenché (pour la preuve)
}

export interface SecurityIncidentActor {
  uid: string | null;
  name: string | null;
  email: string | null;
  role: string | null;
}

export interface SecurityIncident {
  id?: string;
  actor: SecurityIncidentActor;
  page: string;          // d'où vient la tentative (ex: "Configuration", "Planning")
  field: string;         // quel champ
  payload: string;       // ce que l'auteur a tenté d'écrire (tronqué pour éviter un doc géant)
  threats: ThreatMatch[];
  ip: string | null;
  userAgent: string;
  detectedAt: string;    // ISO
}

// --- Signatures : uniquement des motifs sans ambiguïté, pour éviter les faux positifs en texte FR ---
const XSS_PATTERNS = ['<script', 'javascript:', 'onerror=', 'onload=', 'onclick=', 'eval(', '<iframe', '<img', 'document.cookie', 'alert('];
const SQL_PATTERNS = ['union select', 'or 1=1', "' or '", 'drop table', 'delete from', 'insert into', 'update ', 'truncate table', 'xp_cmdshell'];
const PATH_PATTERNS = ['../', '..\\', '/etc/passwd', 'cmd.exe', '/bin/bash', '/bin/sh', 'rm -rf', 'wget ', 'curl ', 'powershell'];

/**
 * Analyse un texte et retourne la liste des menaces détectées (vide = propre).
 */
export function scanForThreats(text: string): ThreatMatch[] {
  if (!text) return [];
  const lower = text.toLowerCase();
  const matches: ThreatMatch[] = [];

  for (const p of XSS_PATTERNS) {
    if (lower.includes(p)) { matches.push({ type: 'XSS', label: 'XSS — Injection de script', pattern: p }); }
  }
  for (const p of SQL_PATTERNS) {
    if (lower.includes(p)) { matches.push({ type: 'SQL', label: 'Injection SQL — Altération de base de données', pattern: p }); }
  }
  for (const p of PATH_PATTERNS) {
    if (lower.includes(p)) { matches.push({ type: 'PATH_TRAVERSAL', label: 'Path Traversal / Exécution de commande système', pattern: p }); }
  }
  return matches;
}

export function isPayloadMalicious(text: string): boolean {
  return scanForThreats(text).length > 0;
}

// Anti-spam : empêche qu'un même acteur génère des centaines d'incidents en quelques secondes.
const recentReports = new Map<string, number>();
const THROTTLE_MS = 4000;

/**
 * Journalise un incident dans Firestore (collection `security_incidents`) — preuve immuable.
 * Ne jette jamais : une erreur d'écriture ne doit pas empêcher le blocage de la soumission.
 * Retourne l'incident construit (avec son id si l'écriture a réussi), ou null si throttlé.
 */
export async function reportSecurityIncident(params: {
  actor: SecurityIncidentActor;
  page: string;
  field: string;
  payload: string;
  threats: ThreatMatch[];
  ip?: string | null;
}): Promise<SecurityIncident | null> {
  const { actor, page, field, payload, threats, ip = null } = params;

  // Clé de throttle par acteur + champ
  const key = `${actor.uid || actor.email || 'anon'}::${field}`;
  const now = Date.now();
  const last = recentReports.get(key) || 0;
  if (now - last < THROTTLE_MS) {
    return null; // trop rapproché : on ignore ce doublon
  }
  recentReports.set(key, now);

  const incident: SecurityIncident = {
    actor,
    page,
    field,
    payload: (payload || '').slice(0, 2000), // borne de sécurité (taille doc)
    threats,
    ip,
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'inconnu',
    detectedAt: serverIso(),
  };

  try {
    const ref = await addDoc(collection(db, 'security_incidents'), incident);
    incident.id = ref.id;
  } catch (err) {
    // On trace en console mais on ne bloque surtout pas le reste (le blocage de saisie prime).
    console.warn('[security] Échec enregistrement incident (le blocage de saisie reste appliqué):', err);
  }
  return incident;
}

/**
 * Génère un rapport de preuve téléchargeable (PDF via jsPDF) avec le logo et un titre pro.
 * Import dynamique de jsPDF (déjà utilisé ailleurs dans le projet) pour ne pas alourdir le bundle.
 * Fallback : si jsPDF échoue, télécharge un rapport HTML autonome imprimable.
 */
export async function downloadIncidentReport(incident: SecurityIncident, logoDataUrl?: string): Promise<void> {
  const dateFr = new Date(incident.detectedAt).toLocaleString('fr-FR');
  try {
    const { jsPDF } = await import('jspdf');
    const docPdf = new jsPDF('p', 'mm', 'a4');
    const pageW = docPdf.internal.pageSize.getWidth();
    let y = 16;

    if (logoDataUrl) {
      try { docPdf.addImage(logoDataUrl, 'PNG', 14, y, 24, 24); } catch { /* logo optionnel */ }
    }
    docPdf.setFont('helvetica', 'bold');
    docPdf.setFontSize(16);
    docPdf.setTextColor(139, 0, 0);
    docPdf.text('RAPPORT D\'INCIDENT DE SÉCURITÉ', pageW / 2, y + 8, { align: 'center' });
    docPdf.setFontSize(10);
    docPdf.setTextColor(90, 90, 90);
    docPdf.text(`${getReportSiteName()} — SMI · Système de Détection d'Intrusion`, pageW / 2, y + 15, { align: 'center' });

    y += 30;
    docPdf.setDrawColor(200, 200, 200);
    docPdf.line(14, y, pageW - 14, y);
    y += 8;

    const row = (label: string, value: string) => {
      docPdf.setFont('helvetica', 'bold');
      docPdf.setFontSize(9);
      docPdf.setTextColor(20, 20, 20);
      docPdf.text(label, 14, y);
      docPdf.setFont('helvetica', 'normal');
      docPdf.setTextColor(60, 60, 60);
      const lines = docPdf.splitTextToSize(value || '—', pageW - 70);
      docPdf.text(lines, 60, y);
      y += Math.max(7, lines.length * 5 + 2);
    };

    row('Date / Heure :', dateFr);
    row('Auteur (nom) :', incident.actor.name || 'Inconnu');
    row('E-mail :', incident.actor.email || 'Inconnu');
    row('Rôle :', incident.actor.role || 'Inconnu');
    row('Identifiant compte :', incident.actor.uid || 'Inconnu');
    row('Adresse IP :', incident.ip || 'Non disponible');
    row('Page :', incident.page);
    row('Champ visé :', incident.field);
    row('Type(s) de menace :', incident.threats.map(t => t.label).join(' | '));
    row('Motifs déclencheurs :', incident.threats.map(t => `"${t.pattern}"`).join(', '));
    row('Navigateur / Agent :', incident.userAgent);

    y += 2;
    docPdf.setFont('helvetica', 'bold');
    docPdf.setFontSize(9);
    docPdf.setTextColor(139, 0, 0);
    docPdf.text('CONTENU EXACT DE LA TENTATIVE :', 14, y);
    y += 6;
    docPdf.setFont('courier', 'normal');
    docPdf.setFontSize(8);
    docPdf.setTextColor(20, 20, 20);
    const payloadLines = docPdf.splitTextToSize(incident.payload || '—', pageW - 28);
    docPdf.setDrawColor(230, 230, 230);
    docPdf.setFillColor(248, 248, 248);
    docPdf.rect(14, y - 4, pageW - 28, payloadLines.length * 4 + 6, 'FD');
    docPdf.text(payloadLines, 16, y);
    y += payloadLines.length * 4 + 10;

    docPdf.setFont('helvetica', 'italic');
    docPdf.setFontSize(7.5);
    docPdf.setTextColor(120, 120, 120);
    docPdf.text(
      `Document généré automatiquement par le système de sécurité ${getReportSiteName()}. Pièce à valeur de preuve — ne pas modifier.`,
      14, 285
    );

    const safeName = (incident.actor.name || 'inconnu').replace(/[^a-zA-Z0-9]/g, '_');
    docPdf.save(`Incident_Securite_HYDROMINES_${safeName}_${incident.detectedAt.slice(0, 10)}.pdf`);
    return;
  } catch (err) {
    console.warn('[security] jsPDF indisponible, repli sur rapport HTML:', err);
  }

  // --- Fallback HTML autonome imprimable ---
  const esc = (s: string) => (s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<title>Rapport d'incident de sécurité — ${getReportSiteName()}</title>
<style>
  body{font-family:Arial,Helvetica,sans-serif;color:#1a1a1a;max-width:800px;margin:24px auto;padding:0 20px}
  h1{color:#8B0000;font-size:20px;text-align:center;margin-bottom:2px}
  .sub{text-align:center;color:#666;font-size:12px;margin-bottom:18px}
  table{width:100%;border-collapse:collapse;font-size:13px}
  td{padding:6px 8px;border-bottom:1px solid #eee;vertical-align:top}
  td.k{font-weight:bold;width:190px}
  pre{background:#f7f7f7;border:1px solid #e3e3e3;padding:10px;white-space:pre-wrap;word-break:break-word;font-size:12px}
  .foot{color:#888;font-style:italic;font-size:11px;margin-top:20px}
</style></head><body>
<h1>RAPPORT D'INCIDENT DE SÉCURITÉ</h1>
<div class="sub">${getReportSiteName()} — SMI · Système de Détection d'Intrusion</div>
<table>
  <tr><td class="k">Date / Heure</td><td>${esc(dateFr)}</td></tr>
  <tr><td class="k">Auteur (nom)</td><td>${esc(incident.actor.name || 'Inconnu')}</td></tr>
  <tr><td class="k">E-mail</td><td>${esc(incident.actor.email || 'Inconnu')}</td></tr>
  <tr><td class="k">Rôle</td><td>${esc(incident.actor.role || 'Inconnu')}</td></tr>
  <tr><td class="k">Identifiant compte</td><td>${esc(incident.actor.uid || 'Inconnu')}</td></tr>
  <tr><td class="k">Adresse IP</td><td>${esc(incident.ip || 'Non disponible')}</td></tr>
  <tr><td class="k">Page</td><td>${esc(incident.page)}</td></tr>
  <tr><td class="k">Champ visé</td><td>${esc(incident.field)}</td></tr>
  <tr><td class="k">Type(s) de menace</td><td>${esc(incident.threats.map(t => t.label).join(' | '))}</td></tr>
  <tr><td class="k">Motifs déclencheurs</td><td>${esc(incident.threats.map(t => '"' + t.pattern + '"').join(', '))}</td></tr>
  <tr><td class="k">Navigateur / Agent</td><td>${esc(incident.userAgent)}</td></tr>
</table>
<h3 style="color:#8B0000;font-size:13px;margin-top:18px">Contenu exact de la tentative</h3>
<pre>${esc(incident.payload || '—')}</pre>
<div class="foot">Document généré automatiquement par le système de sécurité ${getReportSiteName()}. Pièce à valeur de preuve — ne pas modifier.</div>
</body></html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Incident_Securite_HYDROMINES_${incident.detectedAt.slice(0, 10)}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
