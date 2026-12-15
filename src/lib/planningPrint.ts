/**
 * Fiche A4 de la planification (PDF, une seule page paysage, les 3 postes).
 * Même charte que l'export Excel « Cahier de planification » : fond blanc, logo en haut à droite,
 * bandeau de poste bleu / vert / rouge Hydromines, couleurs de secteur légères, grille fine.
 * Aucun calcul métier ici : la page Planning donne les lignes déjà résolues (noms, chantiers, valeurs).
 */

export interface PrintMinage { sector: string; chantier: string; advanceType: string; miner: string; aide: string; gabarit: string; barre: string; volees: number; metres: number; anfo: number; tovex: number; amorces: number }
export interface PrintDeblayage { sector: string; chantier: string; conducteur: string; engin: string; godets: number; volume: number; heures: number }
export interface PrintBoulonnage { sector: string; chantier: string; miner: string; aide: string; type: string; detail: string }
export interface PrintExtraction { treuilliste: string; equipiers: string[]; wagons: number; horaire: string }
export interface PrintMaintenance { role: string; agent: string; engin: string; heures: number; operations: string }
export interface PrintChef { sector: string; chef: string; boutefeu: string }

export interface PrintPoste {
  label: string;
  hours: string;
  chefLabel: string;
  chefs: PrintChef[];
  minage: PrintMinage[];
  deblayage: PrintDeblayage[];
  boulonnage: PrintBoulonnage[];
  extraction: PrintExtraction[];
  maintenance: PrintMaintenance[];
}

export interface PlanningPrintData {
  planDate: string;
  registreDate: string;
  statut: string;
  postes: PrintPoste[];
}

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const fr = (v: number, d = 1) => (Number.isFinite(v) ? v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—');
const int = (v: number) => (Number.isFinite(v) ? Math.round(v).toLocaleString('fr-FR') : '—');
const longDate = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  if (isNaN(d.getTime())) return iso;
  const s = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const frDate = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).split('-').reverse().join('/') : iso);

// Mêmes teintes légères que l'export Excel
const sectorColors = (sec: string): { fill: string; text: string } => {
  const n = (sec || '').toLowerCase().trim();
  if (n.includes('imiter 1')) return { fill: '#F1F8FD', text: '#3B6D8F' };
  if (n.includes('imiter 2')) return { fill: '#FDF2F4', text: '#9A4558' };
  if (n.includes('est') && n.includes('bure')) return { fill: '#F2F3FC', text: '#535AA0' };
  if (n.includes('est')) return { fill: '#F1FAF4', text: '#3A7A55' };
  return { fill: '#F6F7F8', text: '#5B6470' };
};
const secCell = (sec: string) => { const c = sectorColors(sec); return `<td class="sec" style="background:${c.fill};color:${c.text}">${esc(sec || '—')}</td>`; };

const block = (title: string, cls: string, head: string[], rows: string[], foot?: string) => `
  <div class="blk ${cls}">
    <div class="bt">${esc(title)}</div>
    ${rows.length === 0
      ? `<div class="empty">Rien de planifié</div>`
      : `<table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody>${foot ? `<tfoot>${foot}</tfoot>` : ''}</table>`}
  </div>`;

const posteHtml = (p: PrintPoste) => {
  const tm = p.minage.reduce((t, r) => t + (r.metres || 0), 0);
  const ta = p.minage.reduce((t, r) => t + (r.anfo || 0), 0);
  const tt = p.minage.reduce((t, r) => t + (r.tovex || 0), 0);
  const tam = p.minage.reduce((t, r) => t + (r.amorces || 0), 0);
  const tv = p.minage.reduce((t, r) => t + (r.volees || 0), 0);
  const minage = block('Forage et minage', 'b-min',
    ['Secteur', 'Chantier', 'Type', 'Mineur', 'Aide-mineur', 'Section', 'Barre', 'Vol.', 'Mètres', 'ANFO', 'Tovex', 'Amorces'],
    p.minage.map((r) => `<tr>${secCell(r.sector)}<td class="b">${esc(r.chantier)}</td><td>${esc(r.advanceType)}</td><td class="l">${esc(r.miner)}</td><td class="l">${esc(r.aide)}</td><td>${esc(r.gabarit)}</td><td>${esc(r.barre)}</td><td class="n">${int(r.volees)}</td><td class="n b">${r.advanceType === 'Creusement divers' ? 'Au devis' : fr(r.metres)}</td><td class="n">${fr(r.anfo)}</td><td class="n">${fr(r.tovex)}</td><td class="n">${int(r.amorces)}</td></tr>`),
    p.minage.length ? `<tr><td colspan="7" class="l b">Total du poste</td><td class="n b">${int(tv)}</td><td class="n b">${fr(tm)}</td><td class="n b">${fr(ta)}</td><td class="n b">${fr(tt)}</td><td class="n b">${int(tam)}</td></tr>` : undefined);
  const deb = block('Déblayage', 'b-deb', ['Secteur', 'Chantier', 'Conducteur', 'Engin', 'Godets', 'm³'],
    p.deblayage.map((r) => `<tr>${secCell(r.sector)}<td class="b">${esc(r.chantier)}</td><td class="l">${esc(r.conducteur)}</td><td>${esc(r.engin)}</td><td class="n">${int(r.godets)}</td><td class="n">${fr(r.volume)}</td></tr>`));
  const boul = block('Travaux annexes', 'b-boul', ['Secteur', 'Chantier', 'Mineur', 'Type', 'Détail'],
    p.boulonnage.map((r) => `<tr>${secCell(r.sector)}<td class="b">${esc(r.chantier)}</td><td class="l">${esc(r.miner)}${r.aide ? `<br><span class="mu">${esc(r.aide)}</span>` : ''}</td><td>${esc(r.type)}</td><td class="l">${esc(r.detail)}</td></tr>`));
  const ext = block('Extraction (Bure)', 'b-ext', ['Treuilliste', 'Équipiers', 'Wagons', 'Horaire'],
    p.extraction.map((r) => `<tr><td class="l b">${esc(r.treuilliste || '—')}</td><td class="l">${r.equipiers.length ? r.equipiers.map(esc).join('<br>') : '—'}</td><td class="n b">${int(r.wagons)}</td><td>${esc(r.horaire)}</td></tr>`));
  const mnt = block('Maintenance', 'b-mnt', ['Rôle', 'Agent', 'Engin', 'h', 'Opérations'],
    p.maintenance.map((r) => `<tr><td class="b">${esc(r.role)}</td><td class="l">${esc(r.agent)}</td><td>${esc(r.engin)}</td><td class="n">${fr(r.heures, 0)}</td><td class="l mu">${esc(r.operations)}</td></tr>`));
  const chefs = p.chefs.length
    ? p.chefs.map((c) => { const col = sectorColors(c.sector); return `<span class="chef" style="background:${col.fill};color:${col.text}"><b>${esc(c.sector)}</b> · ${esc(p.chefLabel)} : ${esc(c.chef || '—')}${c.boutefeu ? ` · boutefeu : ${esc(c.boutefeu)}` : ''}</span>`; }).join('')
    : '';
  return `
  <section class="poste">
    <div class="pband"><span class="pb-blue"></span><span class="pb-green">${esc(p.label.toUpperCase())} · ${esc(p.hours)}</span><span class="pb-red"></span></div>
    ${chefs ? `<div class="chefs">${chefs}</div>` : ''}
    <div class="pgrid">
      <div>${minage}</div>
      <div class="side">${deb}${boul}${ext}${mnt}</div>
    </div>
  </section>`;
};

export function buildPlanningPrintHtml(d: PlanningPrintData, opts: { libSrc: string; logoUrl: string; generatedAt: string }): string {
  const fileName = `Planification_SMI_Imiter_${d.planDate}.pdf`;
  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8">
<title>Planification du ${esc(frDate(d.planDate))}</title>
<script>${opts.libSrc}</script>
<script>
  // Une seule page A4 paysage : on réduit la taille du texte jusqu'à ce que tout tienne.
  var PAGE_W = 1075, PAGE_H = 740;
  function fit() {
    var page = document.querySelector('.page'); var fs = 10.5;
    document.documentElement.style.fontSize = fs + 'px';
    while (page.scrollHeight > PAGE_H && fs > 5.2) { fs -= 0.25; document.documentElement.style.fontSize = fs + 'px'; }
  }
  function downloadPDF() {
    var btn = document.getElementById('download-btn'); var t = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = 'Téléchargement…'; }
    html2pdf().from(document.querySelector('.page')).set({
      margin: [6, 6, 6, 6], filename: '${fileName}', image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, logging: false },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'landscape' }, pagebreak: { mode: 'avoid-all' }
    }).save().then(function () { if (btn) { btn.disabled = false; btn.innerHTML = t; } })
      .catch(function () { if (btn) { btn.disabled = false; btn.innerHTML = t; } });
  }
  // on attend que les polices et les images soient vraiment prêtes (plus de délai fixe de 900 ms)
  window.onload = function () { fit(); var ready = (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve(); ready.then(function () { requestAnimationFrame(function () { requestAnimationFrame(downloadPDF); }); }); };
</script>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: Calibri, Carlito, 'Segoe UI', Arial, sans-serif; color: #1F2937; background: #EEF0F2; }
  .bar { background: #fff; border-bottom: 1px solid #E5E7EB; padding: 10px 22px; display: flex; justify-content: space-between; align-items: center; font-size: 13px; }
  .bar button { background: #217346; color: #fff; border: none; padding: 8px 16px; border-radius: 6px; font-weight: 700; font-size: 12px; cursor: pointer; }
  .page { width: ${1075}px; max-height: ${740}px; overflow: hidden; margin: 16px auto; background: #fff; padding: 0; }
  .hd { display: flex; justify-content: space-between; align-items: center; border-bottom: 0.25rem solid #F2F2F2; padding-bottom: 0.4rem; margin-bottom: 0.5rem; }
  .hd h1 { font-family: Century, 'Century Gothic', Georgia, serif; font-size: 1.55rem; color: #404040; }
  .hd p { font-size: 0.95rem; color: #6B7280; margin-top: 0.15rem; }
  .hd .st { display: inline-block; margin-left: 0.5rem; padding: 0 0.45rem; border-radius: 0.3rem; background: #F2F2F2; color: #404040; font-weight: 700; font-size: 0.85rem; }
  .hd img { height: 6.2rem; width: auto; margin: -0.6rem -0.4rem -0.6rem 0; }
  .poste { margin-bottom: 0.55rem; }
  .pband { display: flex; height: 1.55rem; margin-bottom: 0.25rem; }
  .pb-blue { width: 1.6rem; background: #0090D0; } .pb-red { width: 1.6rem; background: #C42B2B; }
  .pb-green { flex: 1; background: #92D050; color: #fff; font-family: Century, 'Century Gothic', Georgia, serif; font-weight: 700; font-size: 1.02rem; display: flex; align-items: center; justify-content: center; letter-spacing: 0.05em; }
  .chefs { display: flex; flex-wrap: wrap; gap: 0.25rem; margin-bottom: 0.3rem; }
  .chef { font-size: 0.82rem; padding: 0.1rem 0.45rem; border-radius: 0.25rem; }
  .pgrid { display: grid; grid-template-columns: 1.55fr 1fr; gap: 0.45rem; align-items: start; }
  .side { display: grid; gap: 0.35rem; }
  .blk .bt { font-size: 0.8rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; padding: 0.12rem 0.4rem; }
  .b-min .bt { background: #FDF5F4; color: #7D3A34; } .b-deb .bt { background: #F4F8FC; color: #35597A; }
  .b-boul .bt { background: #FDFAF0; color: #735B1E; } .b-ext .bt { background: #F5FAF6; color: #3A6B4C; } .b-mnt .bt { background: #F8F5FC; color: #5B4784; }
  table { width: 100%; border-collapse: collapse; table-layout: auto; }
  th { font-size: 0.78rem; font-weight: 700; color: #4B5563; background: #F9FAFB; border: 1px solid #E5E7EB; padding: 0.12rem 0.25rem; text-align: center; white-space: nowrap; }
  td { font-size: 0.86rem; border: 1px solid #E5E7EB; padding: 0.1rem 0.25rem; text-align: center; vertical-align: middle; }
  td.l { text-align: left; } td.n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; } td.b { font-weight: 700; }
  td.sec { font-weight: 700; white-space: nowrap; font-size: 0.8rem; }
  tfoot td { background: #FCFCFC; border-top: 1px solid #D1D5DB; }
  .mu { color: #6B7280; font-size: 0.78rem; }
  .empty { font-size: 0.8rem; color: #9CA3AF; border: 1px solid #E5E7EB; padding: 0.15rem 0.4rem; }
  .ft { margin-top: 0.35rem; display: flex; justify-content: space-between; align-items: flex-end; font-size: 0.75rem; color: #9CA3AF; }
  .sg { display: flex; gap: 1.6rem; } .sg span { border-top: 1px solid #6B7280; padding-top: 0.15rem; min-width: 9rem; text-align: center; color: #4B5563; }
  @media print { .bar { display: none; } body { background: #fff; } .page { margin: 0; } }
</style></head>
<body>
  <div class="bar"><div><b>Fiche de planification</b> · aperçu du PDF (A4 paysage, une page)</div><button id="download-btn" onclick="downloadPDF()">Télécharger le PDF</button></div>
  <div class="page">
    <div class="hd">
      <div>
        <h1>PLANIFICATION DU ${esc(longDate(d.planDate).toUpperCase())}</h1>
        <p>Prépare le registre du ${esc(longDate(d.registreDate).toLowerCase())} · Mine d'Imiter (SMI) · Hydromines <span class="st">${esc(d.statut)}</span></p>
      </div>
      <img src="${esc(opts.logoUrl)}" alt="Logo">
    </div>
    ${d.postes.map(posteHtml).join('')}
    <div class="ft">
      <span>Document généré par la plateforme HYDROMINES le ${esc(opts.generatedAt)} — SMI Imiter. Planification prévisionnelle sujette aux ajustements opérationnels.</span>
      <span class="sg"><span>Chef de poste</span><span>Direction technique</span></span>
    </div>
  </div>
</body></html>`;
}
