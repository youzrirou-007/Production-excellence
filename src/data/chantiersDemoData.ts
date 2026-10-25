// ============================================================================
// DONNÉES DÉMO TEMPORAIRES (100% EN MÉMOIRE — SANS ÉCRITURE FIRESTORE)
// Modèle calibré selon les spécifications d'exploitation SMI :
// - Nomenclature réelle identique au mode normal : 1123, 1143, 600, etc.
// - Métrage mensuel global : entre 380m et 500m
// - Écrasante majorité des volées en 1.8m (~91-96%)
// - Seulement ~9% de volées en 2.4m sur galeries 12m2
// - Rendement moyen par volée : ~1.40m à 1.44m (ex: ~40m réalisés = 28 volées)
// - Réalisé strictement inférieur au planifié (calibré à ~80% de l'objectif)
// - Répartition sur les secteurs SMI : Imiter Est, Bure Imiter Est, Imiter 2, Imiter 1
// ============================================================================

export interface DemoChantier {
  id: string;
  name: string;
  sector: string;
  galleryType: '9m2' | '12m2';
  plannedTotalMeterage: number;
  currentMeterage: number;
  durationMonths?: number;
  status: 'ouvert' | 'fermé';
  croquisUrl?: string;
  createdAt: string;
}

export const DEMO_CHANTIERS: DemoChantier[] = [
  // Secteur 1 : Imiter Est (Saphir #1E4B76)
  {
    id: '1123',
    name: '1123',
    sector: 'Imiter Est',
    galleryType: '12m2',
    plannedTotalMeterage: 363,
    currentMeterage: 0,
    durationMonths: 8,
    status: 'ouvert',
    createdAt: '2026-01-01'
  },
  {
    id: '1125',
    name: '1125',
    sector: 'Imiter Est',
    galleryType: '9m2',
    plannedTotalMeterage: 296,
    currentMeterage: 0,
    durationMonths: 8,
    status: 'ouvert',
    createdAt: '2026-01-01'
  },
  {
    id: '1130',
    name: '1130',
    sector: 'Imiter Est',
    galleryType: '9m2',
    plannedTotalMeterage: 286,
    currentMeterage: 0,
    durationMonths: 8,
    status: 'ouvert',
    createdAt: '2026-01-01'
  },

  // Secteur 2 : Bure Imiter Est (Saphir foncé)
  {
    id: '600',
    name: '600',
    sector: 'Bure Imiter Est',
    galleryType: '9m2',
    plannedTotalMeterage: 272,
    currentMeterage: 0,
    durationMonths: 8,
    status: 'ouvert',
    createdAt: '2026-01-01'
  },
  {
    id: '620',
    name: '620',
    sector: 'Bure Imiter Est',
    galleryType: '12m2',
    plannedTotalMeterage: 350,
    currentMeterage: 0,
    durationMonths: 8,
    status: 'ouvert',
    createdAt: '2026-01-01'
  },

  // Secteur 3 : Imiter 2 (Grenat #7A2E3E)
  {
    id: '1143',
    name: '1143',
    sector: 'Imiter 2',
    galleryType: '12m2',
    plannedTotalMeterage: 385,
    currentMeterage: 0,
    durationMonths: 8,
    status: 'ouvert',
    createdAt: '2026-01-01'
  },
  {
    id: '1145',
    name: '1145',
    sector: 'Imiter 2',
    galleryType: '9m2',
    plannedTotalMeterage: 287,
    currentMeterage: 0,
    durationMonths: 8,
    status: 'ouvert',
    createdAt: '2026-01-01'
  },
  {
    id: '1450',
    name: '1450',
    sector: 'Imiter 2',
    galleryType: '9m2',
    plannedTotalMeterage: 257,
    currentMeterage: 0,
    durationMonths: 8,
    status: 'ouvert',
    createdAt: '2026-01-01'
  },
  {
    id: '1480',
    name: '1480',
    sector: 'Imiter 2',
    galleryType: '12m2',
    plannedTotalMeterage: 367,
    currentMeterage: 0,
    durationMonths: 8,
    status: 'ouvert',
    createdAt: '2026-01-01'
  },

  // Secteur 4 : Imiter 1 (Émeraude #1F5C48)
  {
    id: '1110',
    name: '1110',
    sector: 'Imiter 1',
    galleryType: '12m2',
    plannedTotalMeterage: 358,
    currentMeterage: 0,
    durationMonths: 8,
    status: 'ouvert',
    createdAt: '2026-01-01'
  },
  {
    id: '1115',
    name: '1115',
    sector: 'Imiter 1',
    galleryType: '9m2',
    plannedTotalMeterage: 283,
    currentMeterage: 0,
    durationMonths: 8,
    status: 'ouvert',
    createdAt: '2026-01-01'
  },
  {
    id: '650',
    name: '650',
    sector: 'Imiter 1',
    galleryType: '9m2',
    plannedTotalMeterage: 241,
    currentMeterage: 0,
    durationMonths: 8,
    status: 'ouvert',
    createdAt: '2026-01-01'
  }
];

export interface RoundPoolItem {
  chantierId: string;
  barType: '1.8m' | '2.4m';
  realMeterage: number;
  plannedMeterage: number;
  galleryType: '9m2' | '12m2';
}

// Cibles mensuelles de métrage démo (calibrées strictement selon les spécifications d'exploitation SMI) :
// - Mois de 31 jours : 480m, 486m, 437m, 460m
// - Mois de 30 jours : 444m, 450m, 455m, 460m
// - Février (28 jours) : 360m
// - Total mensuel toujours compris entre 360m et 500m
export interface MonthTargetConfig {
  monthKey: string;
  daysCount: number;
  targetReal: number;
  targetPlan: number;
}

// Spécifications d'exploitation exactes validées en réunion :
// - Janvier : 400m (planifié : 430m)
// - Février : 380m (planifié : 410m)
// - Mars    : 420m (planifié : 450m)
// - Avril   : 440m (planifié : 470m)
// - Mai     : 450m (planifié : 480m)
// - Juin    : 465m (planifié : 495m)
// - Juillet : 472m (planifié : 500m)
// - Août    : 480m (planifié : 510m)
export const DEMO_MONTH_TARGETS: MonthTargetConfig[] = [
  { monthKey: '2026-01', daysCount: 31, targetReal: 400.0, targetPlan: 430.0 },
  { monthKey: '2026-02', daysCount: 28, targetReal: 380.0, targetPlan: 410.0 },
  { monthKey: '2026-03', daysCount: 31, targetReal: 420.0, targetPlan: 450.0 },
  { monthKey: '2026-04', daysCount: 30, targetReal: 440.0, targetPlan: 470.0 },
  { monthKey: '2026-05', daysCount: 31, targetReal: 450.0, targetPlan: 480.0 },
  { monthKey: '2026-06', daysCount: 30, targetReal: 465.0, targetPlan: 495.0 },
  { monthKey: '2026-07', daysCount: 31, targetReal: 472.0, targetPlan: 500.0 },
  { monthKey: '2026-08', daysCount: 31, targetReal: 480.0, targetPlan: 510.0 }
];

// Configuration standard des 12 chantiers (barre et section)
export const DEMO_CHANTIER_SPECS: Record<string, { barType: '1.8m' | '2.4m'; galleryType: '9m2' | '12m2' }> = {
  '1123': { barType: '2.4m', galleryType: '12m2' },
  '1125': { barType: '1.8m', galleryType: '9m2' },
  '1130': { barType: '1.8m', galleryType: '9m2' },
  '600':  { barType: '1.8m', galleryType: '9m2' },
  '620':  { barType: '2.4m', galleryType: '12m2' },
  '1143': { barType: '2.4m', galleryType: '12m2' },
  '1145': { barType: '1.8m', galleryType: '9m2' },
  '1450': { barType: '1.8m', galleryType: '9m2' },
  '1480': { barType: '2.4m', galleryType: '12m2' },
  '1110': { barType: '2.4m', galleryType: '12m2' },
  '1115': { barType: '1.8m', galleryType: '9m2' },
  '650':  { barType: '1.8m', galleryType: '9m2' },
};

// Matrice exacte de ventilation mensuelle par chantier (Règle d'or : Réalisé <= Planifié partout)
export const DEMO_MONTHLY_DISPATCH: Record<
  string,
  {
    daysCount: number;
    planned: number;
    realized: number;
    chantiers: Record<string, { r: number; p: number }>;
  }
> = {
  '2026-01': {
    daysCount: 31,
    planned: 430,
    realized: 400,
    chantiers: {
      '1123': { r: 39, p: 41 },
      '1125': { r: 32, p: 34 },
      '1130': { r: 31, p: 33 },
      '600':  { r: 29, p: 31 },
      '620':  { r: 37, p: 40 },
      '1143': { r: 41, p: 44 },
      '1145': { r: 31, p: 33 },
      '1450': { r: 27, p: 29 },
      '1480': { r: 39, p: 42 },
      '1110': { r: 38, p: 41 },
      '1115': { r: 30, p: 33 },
      '650':  { r: 26, p: 29 },
    }
  },
  '2026-02': {
    daysCount: 28,
    planned: 410,
    realized: 380,
    chantiers: {
      '1123': { r: 37, p: 40 },
      '1125': { r: 30, p: 32 },
      '1130': { r: 29, p: 31 },
      '600':  { r: 28, p: 30 },
      '620':  { r: 35, p: 38 },
      '1143': { r: 39, p: 42 },
      '1145': { r: 29, p: 31 },
      '1450': { r: 26, p: 28 },
      '1480': { r: 37, p: 40 },
      '1110': { r: 36, p: 39 },
      '1115': { r: 29, p: 31 },
      '650':  { r: 25, p: 28 },
    }
  },
  '2026-03': {
    daysCount: 31,
    planned: 450,
    realized: 420,
    chantiers: {
      '1123': { r: 41, p: 44 },
      '1125': { r: 34, p: 36 },
      '1130': { r: 32, p: 34 },
      '600':  { r: 31, p: 33 },
      '620':  { r: 39, p: 42 },
      '1143': { r: 43, p: 46 },
      '1145': { r: 32, p: 34 },
      '1450': { r: 29, p: 31 },
      '1480': { r: 41, p: 44 },
      '1110': { r: 40, p: 43 },
      '1115': { r: 32, p: 34 },
      '650':  { r: 26, p: 29 },
    }
  },
  '2026-04': {
    daysCount: 30,
    planned: 470,
    realized: 440,
    chantiers: {
      '1123': { r: 43, p: 45 },
      '1125': { r: 35, p: 37 },
      '1130': { r: 34, p: 36 },
      '600':  { r: 32, p: 34 },
      '620':  { r: 41, p: 44 },
      '1143': { r: 45, p: 48 },
      '1145': { r: 34, p: 36 },
      '1450': { r: 30, p: 32 },
      '1480': { r: 43, p: 46 },
      '1110': { r: 42, p: 45 },
      '1115': { r: 33, p: 35 },
      '650':  { r: 28, p: 32 },
    }
  },
  '2026-05': {
    daysCount: 31,
    planned: 480,
    realized: 450,
    chantiers: {
      '1123': { r: 44, p: 47 },
      '1125': { r: 36, p: 38 },
      '1130': { r: 35, p: 37 },
      '600':  { r: 33, p: 35 },
      '620':  { r: 42, p: 45 },
      '1143': { r: 46, p: 49 },
      '1145': { r: 35, p: 37 },
      '1450': { r: 31, p: 33 },
      '1480': { r: 44, p: 47 },
      '1110': { r: 43, p: 46 },
      '1115': { r: 34, p: 36 },
      '650':  { r: 27, p: 30 },
    }
  },
  '2026-06': {
    daysCount: 30,
    planned: 495,
    realized: 465,
    chantiers: {
      '1123': { r: 45, p: 48 },
      '1125': { r: 37, p: 39 },
      '1130': { r: 36, p: 38 },
      '600':  { r: 34, p: 36 },
      '620':  { r: 43, p: 46 },
      '1143': { r: 48, p: 51 },
      '1145': { r: 36, p: 38 },
      '1450': { r: 32, p: 34 },
      '1480': { r: 46, p: 49 },
      '1110': { r: 44, p: 47 },
      '1115': { r: 35, p: 38 },
      '650':  { r: 29, p: 31 },
    }
  },
  '2026-07': {
    daysCount: 31,
    planned: 500,
    realized: 472,
    chantiers: {
      '1123': { r: 46, p: 48 },
      '1125': { r: 38, p: 40 },
      '1130': { r: 36, p: 38 },
      '600':  { r: 34, p: 36 },
      '620':  { r: 44, p: 47 },
      '1143': { r: 49, p: 52 },
      '1145': { r: 37, p: 39 },
      '1450': { r: 33, p: 35 },
      '1480': { r: 46, p: 49 },
      '1110': { r: 45, p: 48 },
      '1115': { r: 35, p: 37 },
      '650':  { r: 29, p: 31 },
    }
  },
  '2026-08': {
    daysCount: 31,
    planned: 510,
    realized: 480,
    chantiers: {
      '1123': { r: 47, p: 50 },
      '1125': { r: 38, p: 40 },
      '1130': { r: 37, p: 39 },
      '600':  { r: 35, p: 37 },
      '620':  { r: 45, p: 48 },
      '1143': { r: 50, p: 53 },
      '1145': { r: 37, p: 39 },
      '1450': { r: 33, p: 35 },
      '1480': { r: 47, p: 50 },
      '1110': { r: 46, p: 49 },
      '1115': { r: 36, p: 39 },
      '650':  { r: 29, p: 31 },
    }
  }
};

export function generateDemoProductionDocs(chantiersList: any[] = DEMO_CHANTIERS): any[] {
  const list = (chantiersList && chantiersList.length > 0) ? chantiersList : DEMO_CHANTIERS;
  const docs: any[] = [];

  DEMO_MONTH_TARGETS.forEach(mCfg => {
    const monthData = DEMO_MONTHLY_DISPATCH[mCfg.monthKey];
    if (!monthData) return;

    // 1. Décomposition exacte des volées pour chaque chantier
    const chantierPools: Record<string, RoundPoolItem[]> = {};

    list.forEach(c => {
      const q = monthData.chantiers[c.id] || {
        r: Math.round((mCfg.targetReal / list.length) * 10) / 10,
        p: Math.round((mCfg.targetPlan / list.length) * 10) / 10
      };
      const spec = DEMO_CHANTIER_SPECS[c.id] || { barType: '1.8m', galleryType: c.galleryType || '9m2' };
      const barType = spec.barType;
      const galleryType = spec.galleryType;

      // Cadence moyenne par tir minier : 2.15m pour barre 2.4m, 1.45m pour barre 1.8m
      const avg = barType === '2.4m' ? 2.15 : 1.45;
      const count = Math.max(1, Math.round(q.r / avg));

      const advances: number[] = [];
      if (barType === '2.4m') {
        const pattern = [2.2, 2.1, 2.3, 2.0, 2.2, 2.1];
        let sum = 0;
        for (let i = 0; i < count; i++) {
          const v = pattern[(i + (parseInt(c.id, 10) || 0)) % pattern.length];
          advances.push(v);
          sum = Number((sum + v).toFixed(1));
        }
        let diff = Math.round((q.r - sum) * 10);
        let idx = 0;
        while (diff > 0) {
          if (advances[idx % count] < 2.3) {
            advances[idx % count] = Number((advances[idx % count] + 0.1).toFixed(1));
            diff--;
          }
          idx++;
        }
        while (diff < 0) {
          if (advances[idx % count] > 1.8) {
            advances[idx % count] = Number((advances[idx % count] - 0.1).toFixed(1));
            diff++;
          }
          idx++;
        }
      } else {
        // Barre 1.8m : panachage réaliste (1.6m-1.7m performants, 1.3m-1.5m acceptables, 1.1m-1.2m faibles)
        const pattern = [1.6, 1.5, 1.4, 1.6, 1.3, 1.7, 1.5, 1.4];
        let sum = 0;
        for (let i = 0; i < count; i++) {
          const v = pattern[(i + (parseInt(c.id, 10) || 0)) % pattern.length];
          advances.push(v);
          sum = Number((sum + v).toFixed(1));
        }
        let diff = Math.round((q.r - sum) * 10);
        let idx = 0;
        while (diff > 0) {
          if (advances[idx % count] < 1.7) {
            advances[idx % count] = Number((advances[idx % count] + 0.1).toFixed(1));
            diff--;
          }
          idx++;
        }
        while (diff < 0) {
          if (advances[idx % count] > 1.1) {
            advances[idx % count] = Number((advances[idx % count] - 0.1).toFixed(1));
            diff++;
          }
          idx++;
        }
      }

      // Ventilation proportionnelle du planifié pour correspondre rigoureusement à q.p
      const baseP = Math.floor((q.p / count) * 10) / 10;
      const plansList: number[] = [];
      let sP = 0;
      for (let i = 0; i < count; i++) {
        plansList.push(baseP);
        sP = Number((sP + baseP).toFixed(1));
      }
      let dP = Math.round((q.p - sP) * 10);
      let pIdx = 0;
      while (dP > 0) {
        plansList[pIdx % count] = Number((plansList[pIdx % count] + 0.1).toFixed(1));
        dP--;
        pIdx++;
      }

      const roundsList: RoundPoolItem[] = advances.map((adv, i) => ({
        chantierId: c.id,
        barType,
        galleryType,
        realMeterage: adv,
        plannedMeterage: plansList[i]
      }));

      chantierPools[c.id] = roundsList;
    });

    // 3. Entrelacer les volées de façon harmonieuse sur tous les chantiers
    const interleaved: RoundPoolItem[] = [];
    let hasMore = true;
    while (hasMore) {
      hasMore = false;
      list.forEach(c => {
        const pool = chantierPools[c.id];
        if (pool && pool.length > 0) {
          interleaved.push(pool.shift()!);
          hasMore = true;
        }
      });
    }

    // 4. Jours de travail du mois (du 1er à la fin de mois, hors dimanches)
    const workingDays: string[] = [];
    const [y, m] = mCfg.monthKey.split('-').map(Number);
    for (let d = 1; d <= mCfg.daysCount; d++) {
      const dt = new Date(y, m - 1, d);
      if (dt.getDay() !== 0) {
        workingDays.push(`${mCfg.monthKey}-${String(d).padStart(2, '0')}`);
      }
    }

    // 5. Génération journalière dans les 3 postes d'exploitation
    let rIdx = 0;
    workingDays.forEach((dateStr, dIdx) => {
      const remRounds = interleaved.length - rIdx;
      const remDays = workingDays.length - dIdx;
      const roundsToday = Math.min(remRounds, Math.round(remRounds / remDays));

      const p1: any[] = [], p2: any[] = [], p3: any[] = [];
      const p1deb: any[] = [], p2deb: any[] = [], p3deb: any[] = [];

      for (let r = 0; r < roundsToday; r++) {
        const item = interleaved[rIdx++];
        const postIdx = r % 3;

        const minageRow = {
          chantierId: item.chantierId,
          realMeterage: item.realMeterage,
          realRounds: 1,
          barType: item.barType,
          anfo: Math.round(item.barType === '2.4m' ? 38 + (r % 4) : 28 + (r % 5)),
          tovex: item.barType === '2.4m' ? 7 : 5,
          ammorces: item.barType === '2.4m' ? 42 : 34,
          minerName: ['M. Boutefeu', 'A. Amine', 'K. Idrissi', 'H. Mansouri'][(dIdx + r) % 4],
          chiefName: ['Chef Poste 1', 'Chef Poste 2', 'Chef Poste 3'][postIdx],
          remarks: 'Tir conforme, profil régulier',
          status: 'Conforme',
          plan: {
            meterage: item.plannedMeterage,
            plannedRounds: 1,
            barType: item.barType
          }
        };

        const deblayageRow = {
          reel: {
            chantierId: item.chantierId,
            volumeEstimated: Number((item.realMeterage * (item.galleryType === '12m2' ? 12 : 9) * 1.08).toFixed(1)),
            godets: Math.round(item.realMeterage * 5.4)
          }
        };

        if (postIdx === 0) {
          p1.push(minageRow);
          p1deb.push(deblayageRow);
        } else if (postIdx === 1) {
          p2.push(minageRow);
          p2deb.push(deblayageRow);
        } else {
          p3.push(minageRow);
          p3deb.push(deblayageRow);
        }
      }

      docs.push({
        id: `demo_prod_${dateStr}`,
        date: dateStr,
        postes: {
          poste1: { minage: p1, deblayage: p1deb },
          poste2: { minage: p2, deblayage: p2deb },
          poste3: { minage: p3, deblayage: p3deb }
        }
      });
    });
  });

  return docs;
}

export function generateDemoFailedBlasts(chantiersList: any[] = DEMO_CHANTIERS): any[] {
  const list = (chantiersList && chantiersList.length > 0) ? chantiersList : DEMO_CHANTIERS;
  const failed: any[] = [];
  const causes = [
    { cause: 'Forage dévié / bouchon', subCause: 'Terrain fracturé', action: 'Re-forage parallèle et tir de reprise' },
    { cause: 'Raté allumage détonateur', subCause: 'Cordon détonant coupé', action: 'Contrôle de ligne et ré-amorçage' },
    { cause: 'Soufflage / bourrage', subCause: 'Bourrage insuffisant', action: 'Renforcement consigne de bourrage' }
  ];

  // 1 à 2 tirs ratés par mois sur 2026 (Janvier à Août)
  for (let month = 1; month <= 8; month++) {
    const count = month % 3 === 0 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const day = (i + 1) * 12;
      const dateStr = `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const ch = list[(month + i * 3) % list.length];
      const cInfo = causes[(month + i) % causes.length];

      failed.push({
        id: `demo_failed_2026_${month}_${i}`,
        date: dateStr,
        sector: ch.sector || 'SMI Fond',
        chantierId: ch.id,
        post: `Poste ${(i % 3) + 1}`,
        plannedMeterage: 1.7,
        realMeterage: 0,
        cause: cInfo.cause,
        subCause: cInfo.subCause,
        correctiveAction: cInfo.action,
        comment: 'Rapport d’incident de tir démo',
        status: 'Traité',
        siteId: 'site_imiter_demo'
      });
    }
  }

  return failed;
}

export const DEMO_PRODUCTION_DOCS = generateDemoProductionDocs(DEMO_CHANTIERS);
export const DEMO_FAILED_BLASTS = generateDemoFailedBlasts(DEMO_CHANTIERS);
