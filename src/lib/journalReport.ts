/**
 * Rapport PDF d'UNE journée (Journal de la Mine, Espace DT).
 * Il reprend exactement les chiffres affichés dans le Journal : aucun calcul ici, seulement la mise en page.
 */
import { toFixedFr } from './formatNumber';
import { rateTone } from './sectorAggregates';
import type { JournalDayData } from '../components/dt/JournalDay';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const pct = (r: number | null) => (r === null ? '—' : `${toFixedFr(r, 0)} %`);
const badge = (r: number | null) => {
  const t = rateTone(r);
  const cls = t === 'ok' ? 'g' : t === 'warn' ? 'a' : t === 'bad' ? 'r' : 'n';
  return `<span class="b ${cls}">${pct(r)}</span>`;
};
const longDate = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  const s = isNaN(d.getTime()) ? iso : d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export function buildJournalReportHtml(d: JournalDayData, opts: { libSrc: string; generatedAt: string }): string {
  const sealed = d.sealed;
  const m = (v: number, n = 1) => (sealed ? toFixedFr(v, n) : '—');
  const postesRows = d.postes.map((p) => `
    <tr>
      <td><strong>${esc(p.label)}</strong><br><span class="mu">${esc(p.hours)}</span></td>
      <td>${esc(p.chef || 'Non renseigné')}</td>
      <td class="n">${m(p.realMet)} / ${toFixedFr(p.planMet, 1)} m</td>
      <td class="n">${sealed ? badge(p.rate) : '—'}</td>
      <td class="n">${sealed ? p.wagons : '—'}</td>
      <td class="n">${m(p.anfo, 0)} kg</td>
      <td class="n">${sealed ? `${p.ratees} / ${p.tirs}` : '—'}</td>
      <td class="n">${sealed ? `${p.gapsExplained} / ${p.gaps}` : '—'}</td>
    </tr>`).join('');
  const sectorNames = Array.from(new Set(d.postes.flatMap((p) => p.sectors.map((s) => s.name))));
  const sectorRows = sectorNames.map((name) => {
    const cells = d.postes.map((p) => {
      const s = p.sectors.find((x) => x.name === name);
      if (!s) return '<td class="n">—</td>';
      return `<td class="n">${m(s.realMet)} / ${toFixedFr(s.planMet, 1)} m ${sealed ? badge(s.rate) : ''}${s.ratees > 0 ? ` <span class="b r">${s.ratees} V.R</span>` : ''}</td>`;
    }).join('');
    return `<tr><td><strong>${esc(name)}</strong></td>${cells}</tr>`;
  }).join('');
  const expl = d.postes.flatMap((p) => p.explications.map((e) => `
    <tr><td>${esc(p.label)}</td><td>${esc(e.chantier)}</td><td>${esc(e.cause)}${e.remarks ? ` — « ${esc(e.remarks)} »` : ''}</td><td>${esc(e.by || '')}</td></tr>`)).join('');
  const fileName = `Journal_Mine_SMI_Imiter_${d.date}.pdf`;

  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8">
<title>Journal de la Mine — ${esc(longDate(d.date))}</title>
<script>${opts.libSrc}</script>
<script>
  function downloadPDF() {
    var btn = document.getElementById('download-btn'); var t = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = 'Téléchargement...'; }
    html2pdf().from(document.querySelector('.page')).set({
      margin: [10, 10, 10, 10], filename: '${fileName}', image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, logging: false }, jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
    }).save().then(function () { if (btn) { btn.disabled = false; btn.innerHTML = t; } })
      .catch(function () { if (btn) { btn.disabled = false; btn.innerHTML = t; } });
  }
  window.onload = function () { setTimeout(downloadPDF, 1000); };
</script>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: Arial, sans-serif; font-size: 10.5px; color: #1e293b; background: #f4f1e6; }
  .bar { background: #fffcf1; border-bottom: 2px solid #d9b45a; padding: 10px 22px; display: flex; justify-content: space-between; align-items: center; }
  .bar b { color: #0e2a38; font-size: 12px; }
  .bar button { background: #b8860b; color: #fff; border: none; padding: 8px 16px; border-radius: 8px; font-weight: 800; font-size: 11px; cursor: pointer; }
  .page { max-width: 200mm; margin: 18px auto; background: #fff; padding: 14mm; border-radius: 10px; }
  .hd { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid #d9b45a; padding-bottom: 10px; margin-bottom: 14px; }
  .hd h1 { font-size: 15px; color: #0e2a38; letter-spacing: 1px; }
  .hd p { color: #7c6a3e; font-size: 9px; margin-top: 3px; letter-spacing: .6px; text-transform: uppercase; }
  .hd .dt { text-align: right; }
  .hd .dt div { font-size: 15px; font-weight: 900; color: #0e2a38; }
  .st { display: inline-block; margin-top: 4px; padding: 2px 8px; border-radius: 99px; font-size: 8.5px; font-weight: 900; text-transform: uppercase; }
  .st.ok { background: #dcfce7; color: #166534; } .st.no { background: #fef3c7; color: #92400e; }
  h2 { font-size: 9.5px; text-transform: uppercase; letter-spacing: 1.3px; color: #7c6a3e; margin: 16px 0 8px; }
  .k { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
  .k > div { border: 1.2px solid #e8e4da; border-radius: 8px; padding: 9px; }
  .k .v { font-size: 17px; font-weight: 900; color: #0e2a38; }
  .k .l { font-size: 8px; text-transform: uppercase; color: #7c6a3e; font-weight: 700; letter-spacing: .6px; margin-bottom: 3px; }
  .k .s { font-size: 8.5px; color: #64748b; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; }
  th { background: #fbf8ef; color: #7c6a3e; text-align: left; font-size: 8px; text-transform: uppercase; letter-spacing: .5px; padding: 6px; border-bottom: 1.5px solid #e2c675; }
  td { padding: 6px; border-bottom: 1px solid #f1ede2; vertical-align: top; }
  td.n, th.n { text-align: right; white-space: nowrap; }
  .mu { color: #94a3b8; font-size: 8.5px; }
  .b { display: inline-block; padding: 1px 6px; border-radius: 99px; font-size: 8px; font-weight: 900; }
  .b.g { background: #dcfce7; color: #166534; } .b.a { background: #fef3c7; color: #92400e; } .b.r { background: #fee2e2; color: #991b1b; } .b.n { background: #e2e8f0; color: #475569; }
  .nt { margin-top: 10px; padding: 8px 10px; border-radius: 8px; background: #fef9c3; color: #854d0e; font-weight: 700; font-size: 9px; }
  .mo { margin-top: 14px; padding: 9px 10px; border-radius: 8px; background: #fffcf1; border: 1px solid #e2c675; font-size: 9.5px; }
  .ft { margin-top: 26px; display: flex; justify-content: space-between; align-items: flex-end; color: #94a3b8; font-size: 8px; }
  .sg { border-top: 1px solid #0e2a38; width: 170px; padding-top: 4px; color: #64748b; text-transform: uppercase; font-size: 8px; }
  @media print { .bar { display: none; } body { background: #fff; } .page { margin: 0; padding: 0; max-width: 100%; } }
</style></head>
<body>
  <div class="bar"><div><b>Journal de la Mine</b> · aperçu du PDF</div><button id="download-btn" onclick="downloadPDF()">Télécharger le PDF</button></div>
  <div class="page">
    <div class="hd">
      <div><h1>HYDROMINES – SMI · JOURNAL DE LA MINE</h1><p>Mine d'Imiter · Direction technique</p></div>
      <div class="dt"><div>${esc(longDate(d.date))}</div><span class="st ${sealed ? 'ok' : 'no'}">${sealed ? 'Registre scellé' : d.postes.some((p: any) => p.status === 'non_scelle') ? 'Registre non scellé' : d.postes.some((p: any) => p.status === 'planifie') ? 'Planifié, pas de registre' : 'Aucun registre saisi'}</span></div>
    </div>
    ${d.notice ? `<div class="nt">${esc(d.notice)}</div>` : ''}
    <h2>La journée</h2>
    <div class="k">
      <div><div class="l">Forage</div><div class="v">${m(d.totalReel)} m</div><div class="s">Prévu ${toFixedFr(d.totalPlan, 1)} m · ${sealed ? pct(d.metRate) : '—'}</div></div>
      <div><div class="l">Wagons extraits</div><div class="v">${sealed ? d.wagonsReel : '—'}</div><div class="s">Prévu ${d.wagonsPlan} · ${sealed ? pct(d.wagRate) : '—'}</div></div>
      <div><div class="l">Explosifs</div><div class="v">${m(d.anfo, 0)} kg</div><div class="s">ANFO · Tovex ${m(d.tovex, 1)} kg · ${m(d.amorces, 0)} amorces</div></div>
      <div><div class="l">Écarts de minage</div><div class="v">${sealed ? `${d.ecartsExpliques} / ${d.ecartsTotal}` : '—'}</div><div class="s">expliqués</div></div>
    </div>
    <h2>Les trois postes</h2>
    <table><thead><tr><th>Poste</th><th>Chef</th><th class="n">Forage</th><th class="n">Taux</th><th class="n">Wagons</th><th class="n">ANFO</th><th class="n">Ratées / tirs</th><th class="n">Écarts expliqués</th></tr></thead>
    <tbody>${postesRows}</tbody></table>
    <h2>Forage par secteur</h2>
    <table><thead><tr><th>Secteur</th>${d.postes.map((p) => `<th class="n">${esc(p.label)}</th>`).join('')}</tr></thead><tbody>${sectorRows}</tbody></table>
    ${expl ? `<h2>Explications saisies</h2><table><thead><tr><th>Poste</th><th>Chantier</th><th>Cause</th><th>Saisie par</th></tr></thead><tbody>${expl}</tbody></table>` : ''}
    ${d.month ? `<div class="mo"><strong>${esc(d.month.label)}</strong>, cumul au soir du ${esc(d.date.slice(8, 10))}/${esc(d.date.slice(5, 7))} (${d.month.days} registres scellés) : <strong>${toFixedFr(d.month.meters, 1)} m</strong> · <strong>${d.month.wagons} wagons</strong> · <strong>${d.month.meters > 0 ? toFixedFr(d.month.ratioAnfo / d.month.meters, 1) : '—'} kg d'ANFO/m</strong></div>` : ''}
    <div class="ft"><span>Généré le ${esc(opts.generatedAt)} · registres scellés uniquement · Bure Imiter Est compté dans Imiter Est</span><span class="sg">Visa du Directeur technique</span></div>
  </div>
</body></html>`;
}
