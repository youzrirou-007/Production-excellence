import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, User as FirebaseUser, signInWithPopup, GoogleAuthProvider, signOut } from 'firebase/auth';
import { auth, db } from '../lib/firebase';
import { serverIso } from '../lib/serverClock';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';

interface UserProfile {
  role: 'pending' | 'secretary' | 'responsible' | 'direction' | 'admin';
  siteIds: string[];
  name: string;
}

interface AuthContextType {
  user: FirebaseUser | null;
  profile: UserProfile | null;
  loading: boolean;
  signIn: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        setProfile(null);
        setLoading(false);
      }
    });
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const isAdminEmail = user.email?.toLowerCase() === 'youzrirou@gmail.com';

    const unsubProfile = onSnapshot(
      doc(db, 'users', user.uid),
      async (docSnap) => {
        if (cancelled) return;
        const fromCache = docSnap.metadata.fromCache;
        if (docSnap.exists()) {
          const data = docSnap.data() as UserProfile;
          if (isAdminEmail && data.role !== 'admin') {
            try {
              await setDoc(doc(db, 'users', user.uid), { role: 'admin' }, { merge: true });
              if (!cancelled) setProfile({ ...data, role: 'admin' });
            } catch (err) {
              console.error('Failed to upgrade existing profile to admin', err);
              if (!cancelled) setProfile(data);
            } finally {
              if (!cancelled) setLoading(false);
            }
          } else {
            setProfile(data);
            setLoading(false);
          }
          return;
        }

        // Document absent : on ne crée le profil qu'une fois la réponse du SERVEUR reçue. Un « document absent » lu depuis le cache
        // local (hors ligne, premier chargement) ne prouve rien : créer un profil « pending » à ce moment-là écraserait au retour de
        // la connexion le vrai profil (et son rôle).
        if (fromCache) return;

        try {
          // Un nouveau compte (hors super-administrateur) est « pending » : AUCUN accès aux données tant qu'un administrateur
          // ne lui a pas attribué un rôle dans Configuration.
          await setDoc(doc(db, 'users', user.uid), {
            role: isAdminEmail ? 'admin' : 'pending',
            siteIds: ['SMI'],
            name: user.displayName || user.email?.split('@')[0] || 'Utilisateur',
            email: user.email || null,
            createdAt: serverIso()
          });
        } catch (err) {
          console.error('Bootstrapping profile failed', err);
          if (!cancelled) {
            setProfile(null);
            setLoading(false);
          }
        }
      },
      (err) => {
        // Lecture refusée ou erreur réseau : sans ce rappel, l'écran de chargement restait bloqué indéfiniment.
        console.error('Profile listener failed', err);
        if (!cancelled) {
          setProfile(null);
          setLoading(false);
        }
      }
    );
    return () => {
      cancelled = true;
      unsubProfile();
    };
  }, [user]);

  const signIn = async () => {
    const provider = new GoogleAuthProvider();
    await signInWithPopup(auth, provider);
  };

  const logout = async () => {
    await signOut(auth);
  };

  return (
    <AuthContext.Provider value={{ user, profile, loading, signIn, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};
