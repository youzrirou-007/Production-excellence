import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from './AuthContext';
import {
  WagonsTargetSettings,
  getWagonsTargetForDate,
  getWagonsTargetForRegisterDate,
  retargetWagonsOnCopy as retargetOnCopy,
} from '../lib/wagonsTarget';
import { setYieldThresholds, setYieldThresholdsByBar } from '../lib/yieldClassification';
import { setAdvances, setBarsByType, setSectionsByType, setTheoreticalExplosives, toAdvanceSettingsMap } from '../lib/operationTypes';
import { setPlannedBoltsDefault } from '../lib/annexPlanRow';
import { setExplosifsTolerancePct } from '../lib/explosifsDeviation';
import { setFreeWindowHours } from '../lib/operationalDelays';
import { setReportSiteName } from '../lib/reportBranding';

type RawSettings = (WagonsTargetSettings & Record<string, any>) | null;

interface PlatformSettingsContextValue {
  /** Document brut `settings/platform` (null tant qu'il n'est pas lu ou s'il n'existe pas). */
  settings: RawSettings;
  loaded: boolean;
  /** Objectif de wagons par poste pour une DATE DE PLANNING (sans date : valeur en vigueur aujourd'hui). */
  wagonsTargetFor: (planDate?: string) => number;
  /** Objectif de wagons par poste pour une DATE DE REGISTRE (= planning de la veille). */
  wagonsTargetForRegister: (registerDate?: string) => number;
  /** Cible d'une ligne copiée d'une date de planning vers une autre (voir lib/wagonsTarget.ts). */
  retargetWagonsOnCopy: (rowTarget: number, sourcePlanDate: string, destPlanDate: string) => number;
}

const defaultValue: PlatformSettingsContextValue = {
  settings: null,
  loaded: false,
  wagonsTargetFor: (d) => getWagonsTargetForDate(null, d),
  wagonsTargetForRegister: (d) => getWagonsTargetForRegisterDate(null, d),
  retargetWagonsOnCopy: (rowTarget, s, d) => retargetOnCopy(null, rowTarget, s, d),
};

const PlatformSettingsContext = createContext<PlatformSettingsContextValue>(defaultValue);

export const usePlatformSettings = () => useContext(PlatformSettingsContext);

export const PlatformSettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, profile } = useAuth();
  const [settings, setSettings] = useState<RawSettings>(null);
  const [loaded, setLoaded] = useState(false);
  // Ancien document des avancées 1,8 / 2,4 m (repli de `settings/platform.advances`)
  const [opConfig, setOpConfig] = useState<Record<string, any> | null>(null);
  // Les règles Firestore n'autorisent la lecture des réglages qu'aux comptes validés
  const canRead = !!user && !!profile && profile.role !== 'pending';

  useEffect(() => {
    if (!canRead) {
      setSettings(null);
      setLoaded(false);
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'settings', 'platform'),
      (snap) => {
        const data = snap.exists() ? (snap.data() as RawSettings) : null;
        setSettings(data);
        // Hydrate les modules « source de vérité » avec la config Superadmin. Repli = valeurs par défaut des
        // modules si le champ est absent. Les pages liront la nouvelle valeur au prochain rendu.
        setYieldThresholds((data as any)?.yieldThresholds);
        setExplosifsTolerancePct((data as any)?.explosifsTolerancePct);
        setFreeWindowHours((data as any)?.freeWindowHours);
        setReportSiteName((data as any)?.reportSiteName);
        // Types d'avancement, barres, seuils des barres de cheminée et explosifs théoriques (Administration)
        setBarsByType((data as any)?.barsByType || null);
        setSectionsByType((data as any)?.sectionsByType || null); // sections par type (Administration)
        setYieldThresholdsByBar((data as any)?.yieldThresholdsByBar || null);
        setTheoreticalExplosives((data as any)?.theoreticalExplosives || null);
        setPlannedBoltsDefault((data as any)?.plannedBoltsPerPost); // norme de boulons par poste (Administration)
        setLoaded(true);
      },
      (err) => {
        console.warn('Lecture des réglages de la plateforme impossible :', err);
        setLoaded(true);
      }
    );
    const unsubOp = onSnapshot(
      doc(db, 'platform_settings', 'config'),
      (snap) => setOpConfig(snap.exists() ? (snap.data() as any) : null),
      (err) => console.warn('Lecture des avancées (platform_settings/config) impossible :', err)
    );
    return () => { unsub(); unsubOp(); };
  }, [canRead, user?.uid]);

  // Avancée par barre : `settings/platform.advances`, repli `platform_settings/config` (1,8 / 2,4 m)
  useEffect(() => { setAdvances(toAdvanceSettingsMap(settings, opConfig)); }, [settings, opConfig]);

  const wagonsTargetFor = useCallback((planDate?: string) => getWagonsTargetForDate(settings, planDate), [settings]);
  const wagonsTargetForRegister = useCallback((registerDate?: string) => getWagonsTargetForRegisterDate(settings, registerDate), [settings]);
  const retargetWagonsOnCopy = useCallback(
    (rowTarget: number, sourcePlanDate: string, destPlanDate: string) => retargetOnCopy(settings, rowTarget, sourcePlanDate, destPlanDate),
    [settings]
  );

  const value = useMemo(
    () => ({ settings, loaded, wagonsTargetFor, wagonsTargetForRegister, retargetWagonsOnCopy }),
    [settings, loaded, wagonsTargetFor, wagonsTargetForRegister, retargetWagonsOnCopy]
  );

  return <PlatformSettingsContext.Provider value={value}>{children}</PlatformSettingsContext.Provider>;
};
