/** Vérifie les règles de fenêtre de src/lib/sharedData.ts :  npx tsx scripts/shared-data-test.ts */
import { __internals as t } from '../src/lib/sharedData';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = got === want;
  if (!ok) fails++;
  console.log(`${ok ? 'OK  ' : 'ECHEC'} ${name} -> ${got}`);
};

eq('tout couvre une fenêtre', t.covers({}, { from: '2026-01-01', to: '2026-01-31' }), true);
eq('fenêtre étroite ne couvre pas tout', t.covers({ from: '2026-01-01', to: '2026-01-31' }, {}), false);
eq('fenêtre ouverte à droite couvre un mois dedans', t.covers({ from: '2026-01-01' }, { from: '2026-03-01', to: '2026-03-31' }), true);
eq('fenêtre qui commence plus tard ne couvre pas', t.covers({ from: '2026-03-01' }, { from: '2026-01-01', to: '2026-01-31' }), false);
eq('abonnement sans site couvre une demande pour un site', t.covers({}, { siteId: 'SMI' }), true);
eq('abonnement d’un site ne couvre pas un autre site', t.covers({ siteId: 'SMI' }, { siteId: 'XYZ' }), false);
eq('filtre date incluse (borne basse)', t.inWindow({ id: 'a', date: '2026-01-01' }, { from: '2026-01-01', to: '2026-01-31' }), true);
eq('filtre date incluse (borne haute)', t.inWindow({ id: 'a', date: '2026-01-31' }, { from: '2026-01-01', to: '2026-01-31' }), true);
eq('filtre date hors fenêtre', t.inWindow({ id: 'a', date: '2026-02-01' }, { from: '2026-01-01', to: '2026-01-31' }), false);
eq('document sans date exclu d’une fenêtre', t.inWindow({ id: 'a' }, { from: '2026-01-01' }), false);
eq('document sans date gardé sans fenêtre', t.inWindow({ id: 'a' }, {}), true);
eq('filtre de site', t.inWindow({ id: 'a', date: '2026-01-05', siteId: 'XYZ' }, { siteId: 'SMI' }), false);
if (fails) { console.error(`${fails} échec(s)`); process.exit(1); }
console.log('Règles de fenêtre : OK');

// ── Comportement des abonnements (Firestore simulé) ─────────────────────────────────────────────
import { subscribeShared } from '../src/lib/sharedData';

async function behaviour() {
  let opened = 0, closed = 0;
  const pushers: Record<string, (d: any[]) => void> = {};
  t.setOpener((entry, push) => {
    opened++;
    pushers[entry.key] = push;
    return () => { closed++; };
  });

  const got: Record<string, number> = {};
  const wide = subscribeShared('production', { from: '2026-01-01' }, (d) => { got.wide = d.length; });
  const narrow = subscribeShared('production', { from: '2026-03-01', to: '2026-03-31' }, (d) => { got.narrow = d.length; });
  eq('une fenêtre étroite réutilise la large (1 seul abonnement)', opened, 1);

  pushers[t.keyOf('production', { from: '2026-01-01' })]([
    { id: 'a', date: '2026-01-10' }, { id: 'b', date: '2026-03-05' }, { id: 'c', date: '2026-04-01' },
  ]);
  eq('la fenêtre large reçoit les 3 documents', got.wide, 3);
  eq('la fenêtre étroite ne reçoit que mars', got.narrow, 1);

  const late = subscribeShared('production', { from: '2026-03-01', to: '2026-03-31' }, (d) => { got.late = d.length; });
  eq('un abonné tardif reçoit tout de suite les données', got.late, 1);

  wide(); narrow(); late();
  eq('pas de fermeture immédiate (conservation 60 s)', closed, 0);
  const again = subscribeShared('production', { from: '2026-01-01' }, (d) => { got.again = d.length; });
  eq('revenir dans les 60 s ne rouvre rien', opened, 1);
  eq('et les données sont déjà là', got.again, 3);
  again();

  const other = subscribeShared('personnel', {}, () => {});
  eq('une autre collection ouvre son propre abonnement', opened, 2);
  other();

  const site = subscribeShared('production', { from: '2026-01-01', siteId: 'SMI' }, (d) => { got.site = d.length; });
  pushers[t.keyOf('production', { from: '2026-01-01' })]([
    { id: 'a', date: '2026-01-10', siteId: 'SMI' }, { id: 'b', date: '2026-03-05', siteId: 'XYZ' },
  ]);
  eq('filtre de site côté client', got.site, 1);
  site();
  if (fails) { console.error(`${fails} échec(s)`); process.exit(1); }
  console.log('Comportement des abonnements : OK');
  process.exit(0);
}
behaviour();
