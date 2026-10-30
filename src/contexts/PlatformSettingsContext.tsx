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
        setSettings(snap.exists() ? (snap.data() as RawSettings) : null);
        setLoaded(true);
      },
      (err) => {
        console.warn('Lecture des réglages de la plateforme impossible :', err);
        setLoaded(true);
      }
    );
    return () => unsub();
  }, [canRead, user?.uid]);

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
