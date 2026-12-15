/**
 * Test de caractérisation (découpage, étape 4) : fige la sortie des calculs sortis des pages
 * Planification (fiche, rapport de validation, différences, impression) et Registre (lignes vides,
 * reprise de la planification, chargement, contrôles, heures) sur les vraies fiches importées (juillet → novembre 2026)
 * et sur des cas limites.
 *   npx tsx scripts/decoupage-etape4-test.ts            → compare à la référence
 *   npx tsx scripts/decoupage-etape4-test.ts --update   → réécrit la référence (seulement si un changement est VOULU)
 * La référence a été produite après une comparaison ancien code (f37c678) = nouveau code sur 14 230 cas : toute différence future est une régression.
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { parseSmi } from '../src/lib/smiImport/parseSmi';
import { buildSmiDocs } from '../src/lib/smiImport/buildDocs';
import * as N_def from '../src/features/planification/lib/defaults';
import * as N_val from '../src/features/planification/lib/validationReport';
import * as N_dif from '../src/features/planification/lib/differences';
import * as N_pri from '../src/features/planification/lib/print';
import * as N_rows from '../src/features/registre/lib/rows';
import * as N_fp from '../src/features/registre/lib/fromPlan';
import * as N_an from '../src/features/registre/lib/anomalies';
import * as N_h from '../src/features/registre/lib/hours';

const DIR = 'docs/superpowers/reprise/';
const ab = (f: string) => { const b = readFileSync(DIR + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const realRandom = Math.random;
const seed = () => { let s = 7; Math.random = () => ((s = (s * 9301 + 49297) % 233280) / 233280); };
const clone = (x: any) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const GOLDEN = 'scripts/fixtures/decoupage-etape4.golden.json';
const sha = (x: any): string => createHash('sha256').update(JSON.stringify(x === undefined ? null : x)).digest('hex').slice(0, 16);
const parts: Record<string, string[]> = {}; let compared = 0; const counts: Record<string, number> = {};
// Appelle le code (suite « aléatoire » fixe : les identifiants de ligne tirés au hasard restent stables) et note l'empreinte du résultat.
const rec = (label: string, call: () => any) => {
  seed(); let b: any, eb: any; try { b = call(); } catch (e: any) { eb = String(e?.message || e); }
  Math.random = realRandom;
  // Regroupement par « fonction + date/poste » : la référence reste légère et dit encore quelle date a changé.
  const key = label.split(' ').slice(0, 2).join(' ');
  (parts[key] ||= []).push(sha(eb !== undefined ? { erreur: eb } : clone(b)));
  compared++; const k = label.split(' ')[0]; counts[k] = (counts[k] || 0) + 1;
};
const POSTS = ['Poste 1', 'Poste 2', 'Poste 3'] as const;
const KEY: Record<string, 'poste1' | 'poste2' | 'poste3'> = { 'Poste 1': 'poste1', 'Poste 2': 'poste2', 'Poste 3': 'poste3' };
const byPost = (doc: any, kind: string) => Object.fromEntries(POSTS.map(p => [p, clone(doc?.postes?.[KEY[p]]?.[kind] || [])]));

(async () => {
  const parsed = await parseSmi({
    data: ab('DATA_SMI_juillet-novembre_2026_equilibree.xlsx'), chantiers: ab('Chantiers_SMI_par_secteur.xlsx'),
    effectif: ab('Effectif_SMI_38_personnes.xlsx'), ratees: ab('Volees_ratees_SMI_juillet-novembre_2026.xlsx'),
  });
  const built: any = buildSmiDocs(parsed, { email: 'test@hydromines', name: 'Test' }, '2026-12-04T10:00:00.000Z');
  const chantiers = built.chantiers.map((d: any) => ({ id: d.id, ...d.data }));
  const employees = built.personnel.map((d: any) => ({ id: d.id, ...d.data }));
  const plannings = built.plannings.map((d: any) => d.data);
  const registers = built.registers.map((d: any) => d.data);
  // Mêmes valeurs par défaut que la page (Planning.tsx 193-218), avec en plus un historique d'objectif wagons.
  const platformSettings: any = {
    sectors: ['Imiter 1', 'Imiter 2', 'Imiter Est'], engines: ['ST2D 1', 'ST2D 3', 'ST2D 4', 'ST2D 5', 'ST2D 6', 'ST2G'], oils: [],
    defaultWagonsTarget: 45, wagonsTargetHistory: [{ from: '2026-09-01', value: 50 }],
    lhdBucketCapacities: { 'ST2D': 1.7, 'ST2D 1': 1.7, 'ST2D 3': 1.7, 'ST2D 4': 1.7, 'ST2D 5': 1.7, 'ST2D 6': 1.7, 'ST2G': 2.0 },
    advance_18m: 1.7, advance_24m: 2.3,
  };
  // Mêmes fonctions de noms que la page (Planning.tsx 933-990).
  const activeEmployeesByMatricule = new Map<string, any>();
  for (const e of employees) if (e?.status === 'actif' && e?.matricule) activeEmployeesByMatricule.set(String(e.matricule).toUpperCase(), e);
  const getEmployeeName = (m: string) => { if (!m) return ''; const emp = activeEmployeesByMatricule.get(String(m).trim().toUpperCase()); if (!emp) return ''; return emp.fonction ? `${emp.nom} ${emp.prenom} (${emp.fonction})` : `${emp.nom} ${emp.prenom}`; };
  const chantiersById = new Map<string, any>(); for (const c of chantiers) if (c?.id) chantiersById.set(c.id, c);
  const printName = (matricule?: string, fallback?: string): string => { const m = String(matricule || '').trim().toUpperCase(); if (!m) return (fallback || '').trim(); const emp = employees.find((e: any) => String(e.matricule || '').trim().toUpperCase() === m); return emp ? `${emp.nom || ''} ${emp.prenom || ''}`.trim() || m : ((fallback || '').trim() || m); };
  const printChantier = (id?: string): string => { if (!id) return '—'; if (id.startsWith('stock_')) return `Stock : ${id.replace('stock_', '')}`; if (id === 'goulotte_BURE') return 'Remplissage de la goulotte'; if (id === 'fosse_BURE') return 'Déblayage de la fosse'; return chantiersById.get(id)?.name || id; };

  // ── Planification : 151 fiches réelles ─────────────────────────────────────
  plannings.forEach((doc: any, i: number) => {
    const d = () => ({
      minageRowsByPost: byPost(doc, 'minage'), deblayageRowsByPost: byPost(doc, 'deblayage'), boulonnageRowsByPost: byPost(doc, 'boulonnage'),
      extractionRowsByPost: byPost(doc, 'extraction'), maintenanceRowsByPost: byPost(doc, 'maintenance'),
      sectorChiefs: clone(doc.sectorChiefs), sectorBoutefeus: clone(doc.sectorBoutefeus), selectedDate: doc.date, platformSettings, chantiers,
      activeEmployeesByMatricule, getEmployeeName, printName, printChantier,
      duplicatedFromDayData: i > 0 ? clone(plannings[i - 1]) : null,
      validationInfo: { validatedBy: doc.validatedBy, validatedByUid: doc.validatedByUid, validatedAt: doc.validatedAt, status: doc.status },
      isPlanningSavedInDb: i % 2 === 0, planningProductionDate: doc.date,
    });
    rec(`validationReport ${doc.date}`, () => N_val.getPlanningValidationReport(d()));
    if (i > 0) rec(`differences ${doc.date}`, () => N_dif.getPlanningDifferences(d()));
    rec(`printData ${doc.date}`, () => N_pri.buildPrintData(d()));
    for (const p of POSTS) {
      rec(`defaultMaintenance ${p}`, () => N_def.getDefaultMaintenanceRows(p));
      rec(`defaultExtraction ${doc.date} ${p}`, () => N_def.getDefaultExtractionRows({ platformSettings }, p, doc.date));
    }
  });
  // « Différences » sans fiche de la veille, et avec une fiche vide
  rec('differences vide', () => N_dif.getPlanningDifferences({ minageRowsByPost: {}, deblayageRowsByPost: {}, boulonnageRowsByPost: {}, extractionRowsByPost: {}, maintenanceRowsByPost: {}, sectorChiefs: {}, sectorBoutefeus: {}, chantiers, getEmployeeName, duplicatedFromDayData: {} }));

  // ── Registre : 151 registres réels + la planification de la veille ──────────
  const planByDate = new Map(plannings.map((p: any) => [p.date, p]));
  const wagonsTargetOfRegisterDay = 45;
  const newCreateExtraction = (s?: string, e?: string) => N_rows.createEmptyExtraction({ wagonsTargetOfRegisterDay }, s as any, e as any);
  registers.forEach((reg: any) => {
    const prev = new Date(reg.date + 'T12:00:00Z'); prev.setUTCDate(prev.getUTCDate() - 1);
    const plan: any = planByDate.get(prev.toISOString().slice(0, 10));
    for (const p of POSTS) {
      const pk = KEY[p];
      for (const sec of ['', 'Imiter 1', 'Imiter Est']) {
        rec(`createEmpty ${p}`, () => [N_rows.createEmptyMinage(sec), N_rows.createEmptyDeblayage(sec), N_rows.createEmptyBoulonnage(sec), N_rows.createEmptyMaintenance()]);
      }
      rec(`createEmptyExtraction ${p}`, () => [N_rows.createEmptyExtraction({ wagonsTargetOfRegisterDay }), N_rows.createEmptyExtraction({ wagonsTargetOfRegisterDay }, '15:00', '22:00')]);
      rec(`normalizeLoadedExtraction ${reg.date} ${p}`, () => N_rows.normalizeLoadedExtraction({ createEmptyExtraction: newCreateExtraction, wagonsTargetOfRegisterDay }, clone(reg.postes?.[pk]?.extraction || [])));
      rec(`saisieLibre ${p}`, () => N_rows.generateSaisieLibreDefaults({ createEmptyExtraction: newCreateExtraction }, p));
      // Chargement d'un registre enregistré (mapToExcelRowArray)
      const kinds: [string, (s: string) => any][] = [['minage', N_rows.createEmptyMinage], ['deblayage', N_rows.createEmptyDeblayage], ['boulonnage', N_rows.createEmptyBoulonnage], ['extraction', newCreateExtraction], ['maintenance', N_rows.createEmptyMaintenance as any]];
      for (const [k, cr] of kinds) {
        rec(`mapToExcelRowArray ${reg.date} ${p} ${k}`, () => N_fp.mapToExcelRowArray({ chantiers }, clone(reg.postes?.[pk]?.[k] || []), cr));
        // Les lignes « plan » seules (comme une fiche) : passe par la branche sans rowId
        rec(`mapToExcelRowArray-plan ${reg.date} ${p} ${k}`, () => N_fp.mapToExcelRowArray({ chantiers }, clone((reg.postes?.[pk]?.[k] || []).map((w: any) => w.plan)), cr));
      }
      // Pré-remplissage depuis la planification de la veille (chaîne complète de la page, Production.tsx 936-945)
      if (plan?.postes?.[pk]) {
        rec(`preprocess ${reg.date} ${p}`, () => N_rows.preprocessPlannedRows(clone(plan.postes[pk])));
        const pl = N_rows.preprocessPlannedRows(clone(plan.postes[pk]));
        for (const [k, cr] of kinds) {
          rec(`filterReal ${reg.date} ${p} ${k}`, () => N_rows.filterRealPlannedRows(clone(pl[k] || []), k));
          const list = N_rows.filterRealPlannedRows(clone(pl[k] || []), k);
          rec(`generateFromPlan ${reg.date} ${p} ${k}`, () => N_fp.generateFromPlan({ chantiers, wagonsTargetOfRegisterDay }, clone(list), cr, p, k));
        }
      }
    }
    // Contrôles (anomalies) et « standardiser les heures » : getPostState lu sur le registre réel
    const mkState = (sink?: Record<string, any>) => (post: string) => {
      const pk = KEY[post] || 'poste3'; const ps = reg.postes?.[pk] || {};
      const rows: Record<string, any[]> = { minageRows: clone(ps.minage || []), deblayageRows: clone(ps.deblayage || []), boulonnageRows: clone(ps.boulonnage || []), extractionRows: clone(ps.extraction || []), maintenanceRows: clone(ps.maintenance || []) };
      const setter = (k: string) => (v: any) => { if (sink) sink[`${post}.${k}`] = typeof v === 'function' ? v(rows[k]) : v; };
      return { ...rows, setMinageRows: setter('minageRows'), setDeblayageRows: setter('deblayageRows'), setExtractionRows: setter('extractionRows'),
        setBoulonnageRows: setter('boulonnageRows'), setMaintenanceRows: setter('maintenanceRows'),
        chiefMatricule: ps.chiefMatricule, chiefName: ps.chiefName, secondChiefMatricule: ps.secondChiefMatricule, secondChiefName: ps.secondChiefName, sectorChefs: clone(ps.sectorChefs || ps.sectorChiefs || {}) };
    };
    rec(`anomalies ${reg.date}`, () => N_an.calculateAnomalies({ chantiers, getPostState: mkState(), platformSettings }));
    for (const p of POSTS) {
      rec(`standardizeHours ${reg.date} ${p}`, () => { const s: any = {}; N_h.standardizeHours({ getPostState: mkState(s) }, p); return s; });
    }
  });
  // Cas limites : objectif wagons absent/nul (branche de repli), liste vide, ligne presque vide
  const someExt = registers.flatMap((r: any) => POSTS.flatMap(p => (r.postes?.[KEY[p]]?.extraction || []).map((w: any) => w.plan))).filter(Boolean).slice(0, 6);
  const edgeLists: any[] = [
    someExt.map((x: any) => { const y = clone(x); delete y.wagonsTarget; return y; }),
    someExt.map((x: any) => ({ ...clone(x), wagonsTarget: null, wagonsActual: null })),
    [], [{}], [{ chantierName: 'X' }],
  ];
  edgeLists.forEach((list, j) => {
    for (const k of ['extraction', 'minage', 'deblayage']) {
      const cr: (s: string) => any = k === 'extraction' ? newCreateExtraction : k === 'minage' ? N_rows.createEmptyMinage : N_rows.createEmptyDeblayage;
      rec(`generateFromPlan-limite ${j} ${k}`, () => N_fp.generateFromPlan({ chantiers, wagonsTargetOfRegisterDay }, clone(list), cr, 'Poste 2', k));
      rec(`mapToExcelRowArray-limite ${j} ${k}`, () => N_fp.mapToExcelRowArray({ chantiers }, clone(list), cr));
    }
    rec(`normalizeLoadedExtraction-limite ${j}`, () => N_rows.normalizeLoadedExtraction({ createEmptyExtraction: newCreateExtraction, wagonsTargetOfRegisterDay }, clone(list.map((x: any) => ({ rowId: 'r', plan: x, reel: x })))));
  });
  // Objectif wagons différent de 45 (la valeur par défaut doit suivre la dépendance passée)
  rec('defaultExtraction-objectif', () => N_def.getDefaultExtractionRows({ platformSettings: { ...platformSettings, defaultWagonsTarget: 38, wagonsTargetHistory: [] } }, 'Poste 3', '2026-12-01'));
  const out: Record<string, string> = Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, sha(v)]));
  if (process.argv.includes('--update') || !existsSync(GOLDEN)) {
    writeFileSync(GOLDEN, JSON.stringify(out, null, 0) + '\n');
    console.log(`référence écrite : ${Object.keys(out).length} empreintes (${GOLDEN})`); return;
  }
  const ref = JSON.parse(readFileSync(GOLDEN, 'utf8'));
  const diff = Object.keys({ ...ref, ...out }).filter(k => ref[k] !== out[k]);
  assert.equal(diff.length, 0, `écart sur ${diff.length} cas, dont : ${diff.slice(0, 5).join(' | ')}`);
  console.log(`decoupage-etape4 OK (${compared} cas : ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(' · ')})`);
})().catch(e => { console.error('ÉCHEC :', e?.message || e); process.exit(1); });
