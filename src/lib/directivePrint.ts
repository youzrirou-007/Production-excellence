/**
 * Note de service A4 (clair) d'une directive : en-tête HydroMines, référence, consigne,
 * accusés de lecture avec l'heure, cases de signature. Aucun calcul : les valeurs arrivent prêtes.
 */
export interface DirectivePrintData {
  ref: string | null;
  title: string;
  body: string;
  sender: string;
  senderRole: string;
  date: string;
  recipients: string;
  urgency: string;
  category: string;
  validity: string;
  deadline: string;
  context: string;
  attachments: string[];
  receipts: Array<{ name: string; readAt: string; act: string; response: string }>;
  pending: string[];
}

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

export function buildDirectivePrintHtml(d: DirectivePrintData, opts: { libSrc: string; logoUrl: string; generatedAt: string; site: string }): string {
  const fileName = `${d.ref || 'Directive'}_${d.title.replace(/[^\p{L}\p{N}]+/gu, '_').slice(0, 40)}.pdf`;
  const row = (k: string, v: string) => (v ? `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>` : '');
  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><title>${esc(d.ref || 'Note de service')} — ${esc(d.title)}</title>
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
  body { font-family: Calibri, Carlito, 'Segoe UI', Arial, sans-serif; color: #1F2937; background: #EEF0F2; font-size: 12px; }
  .bar { background: #fff; border-bottom: 1px solid #E5E7EB; padding: 10px 22px; display: flex; justify-content: space-between; align-items: center; font-size: 13px; }
  .bar button { background: #B8860B; color: #fff; border: none; padding: 8px 16px; border-radius: 6px; font-weight: 700; font-size: 12px; cursor: pointer; margin-left: 6px; }
  .bar button.alt { background: #fff; color: #7C6A3E; border: 1px solid #E2C675; }
  .page { width: 760px; margin: 16px auto; background: #fff; padding: 30px 34px; }
  .hd { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #E2C675; padding-bottom: 12px; }
  .hd small { color: #9C7A2B; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; font-size: 10px; }
  .hd h1 { font-size: 22px; color: #111827; margin-top: 2px; letter-spacing: .02em; }
  .hd img { height: 62px; width: auto; }
  .ref { margin-top: 10px; display: flex; justify-content: space-between; color: #6B7280; font-size: 11px; }
  .ref b { color: #7C6A3E; font-size: 13px; }
  h2 { font-size: 17px; color: #111827; margin: 18px 0 8px; }
  table.meta { width: 100%; border-collapse: collapse; margin-top: 8px; }
  table.meta th { width: 150px; text-align: left; color: #7C6A3E; font-size: 10px; text-transform: uppercase; padding: 5px 8px; background: #FFF8E1; border-bottom: 1px solid #F1E6C6; }
  table.meta td { padding: 5px 8px; border-bottom: 1px solid #F1E6C6; }
  .body { margin-top: 14px; padding: 14px 16px; border: 1px solid #EBDDB2; border-radius: 8px; background: #FFFDF6; white-space: pre-wrap; line-height: 1.55; font-size: 13px; }
  h3 { font-size: 11px; color: #7C6A3E; text-transform: uppercase; letter-spacing: .05em; margin: 18px 0 6px; }
  table.rc { width: 100%; border-collapse: collapse; font-size: 11px; }
  table.rc th { background: #FFF8E1; color: #7C6A3E; text-transform: uppercase; font-size: 9px; text-align: left; padding: 5px 6px; border-bottom: 1px solid #E9D49A; }
  table.rc td { padding: 5px 6px; border-bottom: 1px solid #F1E6C6; vertical-align: top; }
  .sign { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 22px; break-inside: avoid; }
  .sign div { border: 1px solid #E2C675; border-radius: 8px; height: 90px; padding: 8px 10px; color: #7C6A3E; font-size: 10px; text-transform: uppercase; font-weight: 700; }
  .ft { margin-top: 16px; color: #9CA3AF; font-size: 9px; text-align: right; }
  @media print { .bar { display: none; } body { background: #fff; } .page { margin: 0; width: auto; } }
</style></head>
<body>
  <div class="bar"><span>${esc(d.ref || 'Note de service')} — ${esc(d.title)}</span>
    <span><button class="alt" onclick="window.print()">Imprimer</button><button id="download-btn" onclick="downloadPDF()">Télécharger le PDF</button></span></div>
  <div class="page">
    <div class="hd">
      <div><small>HydroMines · ${esc(opts.site)}</small><h1>NOTE DE SERVICE</h1></div>
      <img src="${esc(opts.logoUrl)}" alt="Logo">
    </div>
    <div class="ref"><span>Référence : <b>${esc(d.ref || 'sans référence')}</b></span><span>Émise le ${esc(d.date)}</span></div>
    <h2>${esc(d.title)}</h2>
    <table class="meta">
      ${row('Émetteur', `${d.sender}${d.senderRole ? ` (${d.senderRole})` : ''}`)}
      ${row('Destinataires', d.recipients)}
      ${row('Urgence', d.urgency)}
      ${row('Catégorie', d.category)}
      ${row('En vigueur jusqu’au', d.validity)}
      ${row('À appliquer avant', d.deadline)}
      ${row('Concerne', d.context)}
      ${row('Pièces jointes', d.attachments.join(', '))}
    </table>
    <div class="body">${esc(d.body)}</div>
    ${d.receipts.length || d.pending.length ? `<h3>Accusés de lecture</h3>
    <table class="rc"><thead><tr><th>Destinataire</th><th>Lu le</th><th>Réponse</th></tr></thead><tbody>
      ${d.receipts.map(r => `<tr><td><b>${esc(r.name)}</b></td><td>${esc(r.readAt)}</td><td>${r.act ? `<b>${esc(r.act)}</b>${r.response ? ' — ' : ''}` : ''}${esc(r.response)}</td></tr>`).join('')}
      ${d.pending.map(n => `<tr><td><b>${esc(n)}</b></td><td>—</td><td>Pas encore lu</td></tr>`).join('')}
    </tbody></table>` : ''}
    <div class="sign"><div>Visa de l’émetteur</div><div>Visa du responsable de chantier</div></div>
    <div class="ft">Directives &amp; Messages · édité le ${esc(opts.generatedAt)}</div>
  </div>
</body></html>`;
}
