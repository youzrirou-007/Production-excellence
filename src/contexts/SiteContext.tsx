import React, { useEffect, useState, useContext } from 'react';
import { db } from '../lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { useAuth } from './AuthContext';

export interface SiteConfig {
  id: string;
  name: string;
  minerai: string;
  type: 'souterrain' | 'ciel_ouvert' | 'autre';
  roche: { coefficient: string; description: string };
  taillant: { diametre: number; type: string };
  secteurs: string[];
  galleryTypes: string[];
  postes: number;
  createdAt?: string;
}

// Cette plateforme Excellence Production est dédiée exclusivement au site SMI Imiter.
// Le site actif est figé volontairement : aucune bascule vers un autre chantier n'est possible.
// Les autres chantiers disposeront de leurs propres applications clonées.
const ACTIVE_SITE_ID = 'SMI';

const SiteContext = React.createContext<{
  activeSiteId: string;
  siteConfig: SiteConfig | null;
  loadingSite: boolean;
}>({
  activeSiteId: ACTIVE_SITE_ID,
  siteConfig: null,
  loadingSite: true,
});

export const SiteProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(null);
  const [loadingSite, setLoadingSite] = useState(true);
  const { user, profile } = useAuth();
  const canReadSite = !!user && !!profile && profile.role !== 'pending';

  useEffect(() => {
    // Les règles Firestore n'autorisent la lecture du site qu'aux comptes validés : on ne s'abonne qu'à ce moment-là,
    // et on se réabonne automatiquement après une connexion ou la validation d'un compte en attente.
    if (!canReadSite) {
      setSiteConfig(null);
      setLoadingSite(false);
      return;
    }
    setLoadingSite(true);
    const unsub = onSnapshot(doc(db, 'sites', ACTIVE_SITE_ID), (snap) => {
      if (snap.exists()) {
        setSiteConfig({ id: snap.id, ...snap.data() } as SiteConfig);
      } else {
        setSiteConfig(null);
      }
      setLoadingSite(false);
    }, () => setLoadingSite(false));
    return () => unsub();
  }, [canReadSite, user?.uid]);

  return (
    <SiteContext.Provider value={{ activeSiteId: ACTIVE_SITE_ID, siteConfig, loadingSite }}>
      {children}
    </SiteContext.Provider>
  );
};

export const useSite = () => useContext(SiteContext);
