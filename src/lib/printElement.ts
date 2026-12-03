/**
 * Imprime UN bloc de la page (et non toute l'application) : le bloc est copié dans une iframe invisible avec les
 * feuilles de style de l'application, puis la boîte d'impression du navigateur s'ouvre (« Enregistrer en PDF »
 * y est proposé). Ce que l'on voit à l'écran est donc exactement ce qui sort sur papier.
 */
export function printElement(el: HTMLElement | null, title: string): boolean {
  if (!el) return false;
  try {
    const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
      .map(n => n.outerHTML)
      .join('\n');
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
    document.body.appendChild(iframe);
    const d = iframe.contentWindow?.document;
    if (!d) { document.body.removeChild(iframe); return false; }
    const safeTitle = title.replace(/[<>&]/g, '');
    d.open();
    d.write(`<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>${safeTitle}</title>${styles}
<style>
  @page { size: A4 portrait; margin: 10mm; }
  html, body { background: #ffffff !important; }
  body { padding: 0; margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .no-print { display: none !important; }
  * { animation: none !important; transition: none !important; }
</style></head><body>${el.outerHTML}</body></html>`);
    d.close();
    // Laisse le temps aux feuilles de style de se charger avant d'imprimer
    setTimeout(() => {
      try { iframe.contentWindow?.focus(); iframe.contentWindow?.print(); } finally {
        setTimeout(() => { if (iframe.parentNode) iframe.parentNode.removeChild(iframe); }, 2000);
      }
    }, 600);
    return true;
  } catch (e) {
    console.error('Impression impossible :', e);
    return false;
  }
}
