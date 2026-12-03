/**
 * Fiche RH imprimable (PDF A4 portrait). Aucun calcul ici : le Dossier RH donne les valeurs déjà calculées
 * et formatées (mêmes chiffres qu'à l'écran).
 */

export interface RhPrintTile { label: string; value: string; note?: string }
export interface RhPrintSection { title: string; tiles: RhPrintTile[]; lines?: string[] }
export interface RhPrintData {
  name: string;
  fonction: string;
  matricule: string;
  periodLabel: string;
  presence: RhPrintTile[];
  sections: RhPrintSection[];
  strengths: string[];
  weaknesses: string[];
  notes: string[];
  months: { headers: string[]; rows: string[][] };
  absences: string[];
  journal: Array<{ when: string; lines: string[] }>;
}

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

export function buildRhDossierPrintHtml(d: RhPrintData, opts: { libSrc: string; logoUrl: string; generatedAt: string }): string {
  const fileName = `Dossier_RH_${d.matricule}_${d.periodLabel.replace(/[^\p{L}\p{N}]+/gu, '_')}.pdf`;
  const tiles = (t: RhPrintTile[]) => `<div class="tiles">${t.map(x => `<div class="tile"><span>${esc(x.label)}</span><b>${esc(x.value)}</b>${x.note ? `<i>${esc(x.note)}</i>` : ''}</div>`).join('')}</div>`;
  const list = (title: string, items: string[], cls: string) => items.length ? `<div class="box ${cls}"><h4>${esc(title)}</h4><ul>${items.map(i => `<li>${esc(i)}</li>`).join('')}</ul></div>` : '';
  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8">
<title>Dossier RH — ${esc(d.name)}</title>
<script>${opts.libSrc}</script>
<script>
  function downloadPDF() {
    var btn = document.getElementById('download-btn'); var t = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = 'Téléchargement…'; }
    html2pdf().from(document.querySelector('.page')).set({
      margin: [8, 8, 8, 8], filename: ${JSON.stringify(fileName)}, image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, logging: false },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }, pagebreak: { mode: ['css', 'avoid-all'] }
    }).save().then(function () { if (btn) { btn.disabled = false; btn.innerHTML = t; } })
      .catch(function () { if (btn) { btn.disabled = false; btn.innerHTML = t; } });
  }
</script>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: Calibri, Carlito, 'Segoe UI', Arial, sans-serif; color: #1F2937; background: #EEF0F2; font-size: 11px; }
  .bar { background: #fff; border-bottom: 1px solid #E5E7EB; padding: 10px 22px; display: flex; justify-content: space-between; align-items: center; font-size: 13px; gap: 10px; }
  .bar button { background: #B8860B; color: #fff; border: none; padding: 8px 16px; border-radius: 6px; font-weight: 700; font-size: 12px; cursor: pointer; margin-left: 6px; }
  .bar button.alt { background: #fff; color: #7C6A3E; border: 1px solid #E2C675; }
  .page { width: 760px; margin: 16px auto; background: #fff; padding: 26px 30px; }
  .hd { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #E2C675; padding-bottom: 10px; margin-bottom: 14px; }
  .hd small { color: #9C7A2B; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; font-size: 9.5px; }
  .hd h1 { font-size: 21px; color: #111827; margin-top: 2px; }
  .hd p { color: #6B7280; margin-top: 3px; }
  .hd img { height: 64px; width: auto; }
  h3 { font-size: 11.5px; color: #7C6A3E; text-transform: uppercase; letter-spacing: .05em; margin: 14px 0 6px; }
  .tiles { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
  .tile { border: 1px solid #EBDDB2; border-radius: 6px; padding: 6px 8px; background: #FFFDF6; }
  .tile span { display: block; font-size: 8.5px; color: #7C6A3E; text-transform: uppercase; font-weight: 700; }
  .tile b { display: block; font-size: 14px; color: #111827; margin-top: 2px; }
  .tile i { display: block; font-style: normal; font-size: 8.5px; color: #6B7280; margin-top: 1px; }
  .sec { break-inside: avoid; page-break-inside: avoid; }
  .lines { margin-top: 5px; color: #4B5563; }
  .lines div { padding: 1px 0; }
  .boxes { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .box { border: 1px solid #EBDDB2; border-radius: 6px; padding: 7px 9px; break-inside: avoid; }
  .box h4 { font-size: 9px; text-transform: uppercase; margin-bottom: 3px; }
  .box.ok h4 { color: #047857; } .box.ko h4 { color: #B45309; } .box.nt h4 { color: #6B7280; }
  .box ul { padding-left: 14px; } .box li { margin: 1px 0; }
  table { width: 100%; border-collapse: collapse; font-size: 10px; }
  th { background: #FFF8E1; color: #7C6A3E; text-transform: uppercase; font-size: 8.5px; text-align: left; padding: 4px 5px; border-bottom: 1px solid #E9D49A; }
  td { padding: 3px 5px; border-bottom: 1px solid #F1E6C6; }
  .jr { display: grid; grid-template-columns: 120px 1fr; gap: 6px; padding: 2px 0; border-bottom: 1px solid #F5EED8; }
  .jr b { color: #374151; }
  .ft { margin-top: 16px; color: #9CA3AF; font-size: 9px; text-align: right; }
  @media print { .bar { display: none; } body { background: #fff; } .page { margin: 0; width: auto; } }
</style></head>
<body>
  <div class="bar"><span>Dossier RH — ${esc(d.name)} (${esc(d.matricule)}) · ${esc(d.periodLabel)}</span>
    <span><button class="alt" onclick="window.print()">Imprimer</button><button id="download-btn" onclick="downloadPDF()">Télécharger le PDF</button></span></div>
  <div class="page">
    <div class="hd">
      <div><small>HydroMines · Mine d'Imiter (SMI) · Dossier RH</small><h1>${esc(d.name)}</h1>
        <p>${esc(d.fonction)} · Matricule ${esc(d.matricule)} · Période : ${esc(d.periodLabel)}</p></div>
      <img src="${esc(opts.logoUrl)}" alt="Logo">
    </div>
    <div class="sec"><h3>Présence et planning</h3>${tiles(d.presence)}</div>
    ${d.sections.map(s => `<div class="sec"><h3>${esc(s.title)}</h3>${tiles(s.tiles)}${s.lines && s.lines.length ? `<div class="lines">${s.lines.map(l => `<div>${esc(l)}</div>`).join('')}</div>` : ''}</div>`).join('')}
    ${(d.strengths.length || d.weaknesses.length || d.notes.length) ? `<div class="sec"><h3>Constats</h3><div class="boxes">${list('Points forts', d.strengths, 'ok')}${list("Pistes d'amélioration", d.weaknesses, 'ko')}${list('À noter', d.notes, 'nt')}</div></div>` : ''}
    ${d.absences.length ? `<div class="sec"><h3>Absences du réalisé</h3><div class="lines">${d.absences.map(a => `<div>${esc(a)}</div>`).join('')}</div></div>` : ''}
    ${d.months.rows.length ? `<div class="sec"><h3>Évolution mois par mois (12 derniers mois)</h3><table><thead><tr>${d.months.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${d.months.rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}
    ${d.journal.length ? `<div class="sec"><h3>Derniers postes de la période</h3>${d.journal.map(j => `<div class="jr"><b>${esc(j.when)}</b><div>${j.lines.map(l => esc(l)).join('<br>')}</div></div>`).join('')}</div>` : ''}
    <div class="ft">Calculé sur les registres scellés · édité le ${esc(opts.generatedAt)}</div>
  </div>
</body></html>`;
}
