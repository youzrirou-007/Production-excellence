import React from 'react';
import { Clock, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

/**
 * Écran affiché à un compte « pending » : le compte existe, mais aucun accès aux données n'est accordé
 * tant qu'un administrateur ne lui a pas attribué un rôle (page Configuration → Utilisateurs).
 * L'écran disparaît tout seul dès que le rôle est attribué (le profil est écouté en temps réel).
 */
export const PendingApproval: React.FC = () => {
  const { user, profile, logout } = useAuth();

  return (
    <div className="min-h-screen bg-[#0b1220] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-slate-900 border border-amber-900/50 rounded-3xl p-8 shadow-[0_0_50px_rgba(245,158,11,0.10)] text-center relative overflow-hidden">
        <div className="absolute top-0 left-0 w-full h-1.5 bg-gradient-to-r from-amber-600 via-yellow-400 to-amber-600" />

        <div className="flex justify-center mb-6">
          <div className="p-4 bg-amber-950/30 border border-amber-500/30 rounded-full">
            <Clock className="w-12 h-12 text-amber-400" />
          </div>
        </div>

        <h2 className="text-xl font-black text-amber-300 uppercase tracking-tight mb-1">
          Compte en attente de validation
        </h2>
        <p className="text-[10px] font-black text-amber-500/70 uppercase tracking-widest mb-6">
          Sécurité & Administration SMI Excellence
        </p>

        <div className="bg-amber-950/10 border border-amber-500/20 rounded-2xl p-5 mb-8 text-left space-y-3">
          <div className="space-y-1">
            <span className="text-[9px] font-black uppercase text-amber-400 tracking-wider">Compte créé</span>
            <p className="text-xs font-bold text-slate-200">{profile?.name || user?.displayName || 'Utilisateur'}</p>
            <p className="text-[11px] font-semibold text-slate-400">{user?.email}</p>
          </div>
          <p className="text-xs font-semibold text-slate-300 leading-relaxed">
            Votre compte a bien été créé, mais il doit être validé par un administrateur avant que vous puissiez accéder à la plateforme.
            Contactez votre responsable : cet écran se mettra à jour automatiquement dès que votre accès sera activé.
          </p>
          <div className="flex items-center gap-2 text-[10px] font-bold text-emerald-400 uppercase">
            <ShieldCheck className="w-4 h-4" />
            Aucune donnée n'est accessible avant validation
          </div>
        </div>

        <button
          onClick={() => { logout(); }}
          className="w-full flex items-center justify-center gap-2 bg-amber-950/40 hover:bg-amber-900/30 border border-amber-500/30 text-amber-200 font-black uppercase text-xs py-3.5 rounded-xl transition-all cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Se déconnecter
        </button>
      </div>
    </div>
  );
};
