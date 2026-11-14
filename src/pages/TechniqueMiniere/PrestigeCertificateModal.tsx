import React, { useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Award, 
  ShieldCheck, 
  Download, 
  Printer, 
  X, 
  CheckCircle2, 
  Sparkles, 
  QrCode,
  Calendar,
  User,
  FileCheck
} from 'lucide-react';
import { playSuccessChime, playUiClick } from '../../utils/audioFeedback';

interface PrestigeCertificateModalProps {
  isOpen: boolean;
  onClose: () => void;
  userName?: string;
  userEmail?: string;
  formationTitle?: string;
  scorePercent?: number;
  validationDate?: string;
  certificateId?: string;
  // Alternative/convenience props used in other components
  moduleName?: string;
  gabarit?: string;
  initialScore?: number;
}

export const PrestigeCertificateModal: React.FC<PrestigeCertificateModalProps> = ({
  isOpen,
  onClose,
  userName = 'Artificier / Foreur Qualifié',
  userEmail,
  formationTitle,
  scorePercent,
  validationDate,
  certificateId,
  moduleName,
  gabarit,
  initialScore
}) => {
  const certificateRef = useRef<HTMLDivElement>(null);

  if (!isOpen) return null;

  const effectiveTitle = formationTitle || moduleName || `Standard Gabarit ${gabarit?.toUpperCase() || 'SMI'}`;
  const effectiveScore = scorePercent ?? initialScore ?? 100;
  const effectiveDate = validationDate || new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
  const effectiveCertId = certificateId || `SMI-CERT-${Date.now().toString(36).toUpperCase()}`;

  const handlePrint = () => {
    playUiClick();
    window.print();
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, scale: 0.92, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95 }}
          transition={{ type: 'spring', damping: 25, stiffness: 300 }}
          className="relative w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-auto"
        >
          {/* Top action bar */}
          <div className="flex items-center justify-between px-6 py-4 bg-slate-50 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <span className="p-1.5 bg-amber-100 text-amber-800 rounded-lg">
                <Award className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                  Certificat d'Excellence — Technique Minière & Abattage
                </h3>
                <span className="text-[10px] text-slate-500 font-bold">
                  Édition Haute Précision • N° {certificateId}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handlePrint}
                className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-black rounded-xl flex items-center gap-1.5 cursor-pointer transition-all shadow-sm"
              >
                <Printer className="w-3.5 h-3.5" /> Imprimer / PDF
              </button>
              <button
                onClick={() => { playUiClick(); onClose(); }}
                className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* CERTIFICATE PRINTABLE CANVAS (100% PURE WHITE & GOLD FRAME) */}
          <div className="p-8 sm:p-12 bg-white flex items-center justify-center">
            <div 
              ref={certificateRef}
              className="relative w-full bg-white border-[6px] border-amber-500/80 p-8 sm:p-12 rounded-2xl shadow-sm space-y-6 text-center select-none"
              style={{
                backgroundImage: `
                  radial-gradient(circle at 10% 10%, rgba(245, 158, 11, 0.03) 0%, transparent 50%),
                  radial-gradient(circle at 90% 90%, rgba(30, 58, 138, 0.03) 0%, transparent 50%)
                `
              }}
            >
              {/* Corner Ornamental Flourishes */}
              <div className="absolute top-2 left-2 w-10 h-10 border-t-2 border-l-2 border-amber-600"></div>
              <div className="absolute top-2 right-2 w-10 h-10 border-t-2 border-r-2 border-amber-600"></div>
              <div className="absolute bottom-2 left-2 w-10 h-10 border-b-2 border-l-2 border-amber-600"></div>
              <div className="absolute bottom-2 right-2 w-10 h-10 border-b-2 border-r-2 border-amber-600"></div>

              {/* Header Logo & Emblem */}
              <div className="flex flex-col items-center justify-center space-y-2">
                <div className="w-16 h-16 rounded-2xl bg-amber-50 border-2 border-amber-400 flex items-center justify-center text-amber-700 shadow-inner">
                  <Award className="w-9 h-9" />
                </div>
                <span className="text-[11px] font-black uppercase tracking-[0.25em] text-slate-400">
                  INGÉNIERIE MINIÈRE & GÉOTECHNIQUE · CAS : ROCHES SMI
                </span>
                <h1 className="text-2xl sm:text-4xl font-black text-slate-900 tracking-tight">
                  ATTESTATION D'ACCRÉDITATION
                </h1>
                <div className="w-24 h-1 bg-gradient-to-r from-amber-400 via-amber-600 to-amber-400 rounded-full mx-auto"></div>
              </div>

              {/* Recipient details */}
              <div className="space-y-3 max-w-2xl mx-auto py-2">
                <p className="text-xs sm:text-sm font-semibold text-slate-500 uppercase tracking-widest">
                  Ce document officiel certifie que
                </p>
                <div className="py-2 border-b-2 border-slate-200">
                  <h2 className="text-xl sm:text-3xl font-black text-blue-950 tracking-tight">
                    {userName || 'Ingénieur / Technicien d\'Abattage'}
                  </h2>
                  {userEmail && <p className="text-xs text-slate-400 font-bold mt-0.5">{userEmail}</p>}
                </div>
                <p className="text-xs sm:text-sm text-slate-600 font-medium leading-relaxed">
                  a complété avec succès l'ensemble du cycle d'évaluation géotechnique, de sécurité pyrotechnique et de modélisation du plan de tir pour :
                </p>
                <h3 className="text-base sm:text-xl font-black text-slate-900 bg-amber-50/60 py-2.5 px-4 rounded-xl border border-amber-200">
                  {effectiveTitle}
                </h3>
              </div>

              {/* Metrics & Badges Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 max-w-2xl mx-auto">
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <span className="text-[9px] font-black uppercase text-slate-400 block">Score Validé</span>
                  <span className="text-lg font-black text-emerald-700">{effectiveScore}% Conforme</span>
                </div>
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <span className="text-[9px] font-black uppercase text-slate-400 block">Section Norme</span>
                  <span className="text-lg font-black text-slate-800">9 m² & 12 m²</span>
                </div>
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <span className="text-[9px] font-black uppercase text-slate-400 block">Perforateur</span>
                  <span className="text-lg font-black text-slate-800">Montabert T23</span>
                </div>
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <span className="text-[9px] font-black uppercase text-slate-400 block">Date d'Émission</span>
                  <span className="text-lg font-black text-slate-800">{effectiveDate}</span>
                </div>
              </div>

              {/* Signatures & 3D Gold Seal Area */}
              <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-6 max-w-2xl mx-auto text-left">
                {/* Left signature */}
                <div className="space-y-1 text-center sm:text-left">
                  <span className="text-[9px] font-black uppercase text-slate-400 block">
                    Validation Technique & Pédagogique
                  </span>
                  <div className="font-serif italic font-black text-base text-slate-800 tracking-wider">
                    Expert Conseil Minier Indépendant
                  </div>
                  <div className="flex items-center gap-1 text-[9px] font-bold text-emerald-700">
                    <CheckCircle2 className="w-3 h-3" /> Signature Numérique Validée
                  </div>
                </div>

                {/* 3D Gold Seal Badge in center/right */}
                <div className="flex items-center gap-3 bg-amber-500/10 border-2 border-amber-500/40 px-4 py-2 rounded-2xl">
                  <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-amber-600 via-amber-400 to-amber-300 flex items-center justify-center text-white shadow-md">
                    <ShieldCheck className="w-6 h-6" />
                  </div>
                  <div>
                    <span className="text-[10px] font-black uppercase text-amber-900 block">Sceau d'Excellence</span>
                    <span className="text-[9px] font-bold text-amber-700">Sécurité & Rendement ≥ 98%</span>
                  </div>
                </div>

                {/* QR Code Validation */}
                <div className="text-center sm:text-right flex flex-col items-center sm:items-end">
                  <div className="p-1 bg-white border border-slate-300 rounded-lg shadow-inner">
                    <QrCode className="w-9 h-9 text-slate-800" />
                  </div>
                  <span className="text-[8px] font-mono text-slate-400 uppercase mt-0.5">
                    ID: {effectiveCertId.slice(0, 12)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
