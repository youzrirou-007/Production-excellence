/**
 * Report des anciens mètres des creusements divers (outil Superadmin, page Import SMI) :
 *   npx tsx scripts/df-meter-transfer-test.ts
 * Données d'essai = import SMI juillet → novembre 2026 reconstruit depuis les classeurs de reprise du dépôt.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSmi } from '../src/lib/smiImport/parseSmi';
import { buildSmiDocs } from '../src/lib/smiImport/buildDocs';
import { planDfMeterTransfer, docsAfterTransfer, minageTotals, DF_TRANSFER_POSTES } from '../src/lib/smiImport/dfMeterTransfer';
import { rendementOverBar, advanceOf, barOfRow } from '../src/lib/operationTypes';

const DIR = 'docs/superpowers/reprise/';
const ab = (f: string) => { const b = readFileSync(DIR + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };

(async () => {
  const parsed = await parseSmi({
    data: ab('DATA_SMI_juillet-novembre_2026_equilibree.xlsx'), chantiers: ab('Chantiers_SMI_par_secteur.xlsx'),
    effectif: ab('Effectif_SMI_38_personnes.xlsx'), ratees: ab('Volees_ratees_SMI_juillet-novembre_2026.xlsx'),
  });
  const built = buildSmiDocs(parsed, { email: 'test@hydromines', name: 'Test' }, '2026-12-04T10:00:00.000Z');
  const asDocs = (list: any[]) => list.map((d: any) => ({ id: d.id, ...d.data }));
  const prod = asDocs(built.registers);
  const chantiers = asDocs(built.chantiers) as any[];

  for (const closures of [null, { '2026-09': { closureDate: '2026-09-20' } } as any]) {
    const plan = planDfMeterTransfer(prod, chantiers, closures);
    const sources = plan.groups.flatMap(g => g.sources);
    assert.equal(sources.length, 8, '8 lignes de creusement divers portent des mètres');
    assert.equal(plan.totalMeters, 14, '14 m au total');
    assert.equal(plan.movableMeters, 14, 'tout est reportable');
    assert.ok(plan.groups.every(g => g.blocked === null), plan.groups.map(g => g.blocked).join(' / '));

    const after = docsAfterTransfer(prod, plan);
    // Totaux : le brut d'avant (fichier SMI) = ce que la porte compte après, par mois calendaire, mois de clôture et secteur
    const before = minageTotals(prod, chantiers, closures, 'brut');
    const gated = minageTotals(after, chantiers, closures, 'porte');
    for (const k of new Set([...Object.keys(before), ...Object.keys(gated)])) {
      assert.ok(Math.abs((before[k] || 0) - (gated[k] || 0)) < 1e-6, `${k} : ${before[k]} avant, ${gated[k]} après`);
    }
    // Aucune ligne ne dépasse l'avancée de sa barre à cause du report ; aucune n'est une volée ratée
    plan.groups.forEach(g => g.receivers.forEach(r => {
      assert.ok(r.after <= r.cap + 1e-9, `${r.date} ${r.chantier} : ${r.after} m > ${r.cap} m`);
      assert.ok(r.add > 0 && Math.abs(r.add * 100 - Math.round(r.add * 100)) < 1e-9, 'au centimètre');
    }));
    // Chaque groupe reporte exactement ses mètres
    plan.groups.forEach(g => assert.ok(Math.abs(g.receivers.reduce((t, r) => t + r.add, 0) - g.meters) < 1e-9, `${g.month} ${g.sector}`));
    // Seuls realMeterage et meterage du réel changent ; le plan et les autres champs sont intacts
    const byId = new Map(prod.map(d => [d.id, d]));
    let changedRows = 0;
    after.forEach(d => DF_TRANSFER_POSTES.forEach(p => (d.postes?.[p]?.minage || []).forEach((row: any, i: number) => {
      const old = byId.get(d.id).postes[p].minage[i];
      if (row === old) return;
      changedRows++;
      assert.deepEqual(row.plan, old.plan, 'plan intact');
      const { realMeterage: a1, meterage: a2, ...restNew } = row.reel;
      const { realMeterage: b1, meterage: b2, ...restOld } = old.reel;
      assert.deepEqual(restNew, restOld, 'seuls les mètres du réel changent');
      if (old.reel.advanceType === 'Creusement divers') assert.ok(a1 === 0 && a2 === 0, 'creusement divers à 0 m');
      else assert.ok(!rendementOverBar(a1 / (Number(row.reel.realRounds) || 1), barOfRow(row)) && a1 / (Number(row.reel.realRounds) || 1) <= advanceOf(barOfRow(row)!) + 1e-9);
    })));
    assert.ok(changedRows > 8, 'des lignes d\'avancement ont reçu les mètres');
    // Relancer l'outil ne déplace rien de plus
    const again = planDfMeterTransfer(after, chantiers, closures);
    assert.equal(again.totalMeters, 0, 'relance : rien à reporter');
    assert.equal(again.changedDocIds.length, 0);
    console.log(`  clôtures ${closures ? 'septembre clos le 20/09' : 'calendaires'} : ${plan.groups.length} groupes, ${changedRows} lignes, ${plan.changedDocIds.length} registres`);
  }
  // Cas limites (registre fabriqué) : une ligne à 2 volées ne dépasse jamais la longueur d'UNE barre (contrôle du
  // scellement) ; une ligne sans `realMeterage` compte 0 m pour la plateforme (règle de rowReal) : elle ne reçoit rien
  // et garde ses valeurs ; une ancienne ligne « à plat » n'est jamais réécrite.
  {
    const ch = [{ id: 'df', name: '1123 DF', sector: 'Imiter 2' }, { id: 'av', name: 'Accès', sector: 'Imiter 2' }];
    const reg = { id: '2026-09-16', date: '2026-09-16', postes: { poste1: { minage: [
      { plan: { advanceType: 'Creusement divers' }, reel: { chantierId: 'df', advanceType: 'Creusement divers', barType: '2.4m', realMeterage: 0.5, realRounds: 1 } },
      { plan: {}, reel: { chantierId: 'av', advanceType: 'Avancement', barType: '1.8m', realMeterage: 1.5, meterage: 1.5, realRounds: 2 } },
      { plan: {}, reel: { chantierId: 'av', advanceType: 'Avancement', barType: '1.8m', realMeterage: 1.0, meterage: 1.0, realRounds: 1 } },
      { plan: {}, reel: { chantierId: 'av', advanceType: 'Avancement', barType: '1.8m', meterage: 1.0, realRounds: 1 } },
      { chantierId: 'av', advanceType: 'Avancement', barType: '1.8m', realMeterage: 1.0, realRounds: 1 },
    ] } } };
    const plan = planDfMeterTransfer([reg], ch, null);
    assert.ok(plan.groups.every(g => !g.blocked), plan.groups.map(g => g.blocked).join(' / '));
    const rec = plan.groups[0].receivers;
    const two = rec.find(r => r.rounds === 2);
    assert.ok(two && two.cap === 1.8 && two.after <= 1.8 + 1e-9, `ligne à 2 volées : plafond ${two?.cap}, ${two?.after} m`);
    assert.ok(rec.every(r => r.index === 1 || r.index === 2), 'ni la ligne sans realMeterage ni la ligne à plat ne reçoivent');
    const after = docsAfterTransfer([reg], plan)[0].postes.poste1.minage;
    assert.deepEqual(after[3], reg.postes.poste1.minage[3], 'ligne sans realMeterage inchangée');
    assert.deepEqual(after[4], reg.postes.poste1.minage[4], 'ligne à plat inchangée');
    assert.equal(after[0].reel.realMeterage, 0);
    const moved = after[1].reel.realMeterage + after[2].reel.realMeterage - 2.5;
    assert.ok(Math.abs(moved - 0.5) < 1e-9, `0,5 m reportés (${moved})`);
  }
  console.log('df-meter-transfer OK');
})().catch(e => { console.error(e); process.exit(1); });
