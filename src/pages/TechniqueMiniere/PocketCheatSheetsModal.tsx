import React, { useState } from 'react';
import jsPDF from 'jspdf';
import { 
  BookOpen, Download, X, Flame, ShieldAlert, Layers, 
  Ruler, Clock, Wind, Zap, CheckCircle2, Copy, Check
} from 'lucide-react';
import { playSuccessChime, playUiClick } from '../../utils/audioFeedback';

export interface CheatSheetItem {
  id: string;
  category: 'bourrage' | 'securite' | 'delais' | 'explosifs' | 'langefors';
  title: string;
  formulaOrValue: string;
  description: string;
  keyPoints: string[];
  normReference: string;
  badge: string;
}

const CHEAT_SHEETS_DATA: CheatSheetItem[] = [
  {
    id: 'bourrage_76',
    category: 'bourrage',
    title: 'Formule Universelle du Bourrage Étanche',
    formulaOrValue: 'Lb = 20 × D = 76 cm',
    badge: 'CONFINEMENT DE TIR',
    description: 'Le bourrage inerte bloque la détente des gaz et évite l\'effet canon (blow-out). Il assure la transmission intégrale de l\'onde de choc dans le massif.',
    keyPoints: [
      'Pour taillant Ø 38 mm : Lb = 20 × 0.038 m = 0.76 m (76 cm).',
      'Matériau préconisé : Argile compactée en boudins ou gravillons fins 2-4 mm.',
      'Règle d\'or : Ne jamais bourrer avec de la poussière sèche ou des débris anguleux.',
      'Un sous-bourrage réduit le rendement d\'avancement de 30% à 40%.'
    ],
    normReference: 'Standard Technique Forage & Abattage SMI'
  },
  {
    id: 'misfires_20cm',
    category: 'securite',
    title: 'Règle Vitale des Culots de Trous (Misfires)',
    formulaOrValue: 'Distance de Sécurité ≥ 20 cm',
    badge: 'SÉCURITÉ STRICTE',
    description: 'Interdiction formelle et absolue de pointer un taillant à moins de 20 cm d\'un fond de trou résiduel de la volée précédente pouvant contenir de l\'explosif non détoné.',
    keyPoints: [
      'Arrosage abondant du front pour déceler tous les fonds de trous.',
      'Marquage immédiat à la peinture ROUGE FLUO indélébile.',
      'Interdiction absolue d\'utiliser un fleuret pour déboucher un culot.',
      'Traitement : Prévenir le chef d\'équipe pour neutralisation selon le protocole de déminage.'
    ],
    normReference: 'Règlement Général des Mines & QHSE SMI'
  },
  {
    id: 'micro_delays',
    category: 'delais',
    title: 'Table des Micro-Retards Nonel SMI',
    formulaOrValue: 'D0(0ms) → G1(25ms) → G2(50ms) → G3(75ms) → G4(100ms) → Voûte(125ms)',
    badge: 'PYROTECHNIE DE PRÉCISION',
    description: 'L\'échelonnement milliseconde crée successivement les faces libres d\'expansion sans superposition d\'ondes de vibration.',
    keyPoints: [
      'D0 (0 ms) : 6 trous chargés du bouchon central (déconfinement initial).',
      'G1 (25 ms) : 4 trous du 1er carré d\'expansion.',
      'G2 (50 ms) : 4 trous du 2ème carré d\'expansion.',
      'G3 (75 ms) : Trous de liaison intermédiaire.',
      'G4 (100 ms) : Radier (sole) et parements.',
      'D5 (125 ms) : Voûte (lissage) pour profilage doux.'
    ],
    normReference: 'Plan de Tir SMI — Standard Galerie 12m² & 9m²'
  },
  {
    id: 'aerage_gaz',
    category: 'securite',
    title: 'Aérage & Seuils Limites des Gaz de Tir',
    formulaOrValue: 'Q ≥ 3 m³/s | CO ≤ 20 ppm | NO₂ ≤ 3 ppm',
    badge: 'SANTÉ & VENTILATION',
    description: 'Purger intégralement les vapeurs nitreuses (fumées rousses toxiques) et le monoxyde de carbone avant toute autorisation d\'accès.',
    keyPoints: [
      'Débit minimum en bout de canard : 3.0 m³/s à moins de 15m du front.',
      'Temps de purge minimum post-tir : 30 minutes obligatoires.',
      'Mesure multigaz 4 canaux avant franchissement du barrage d\'interdiction.',
      'Humidification permanente pour abattre les poussières de silice alvéolaire.'
    ],
    normReference: 'Protocole Aérage Secondaire Imiter'
  },
  {
    id: 'anfo_tovex',
    category: 'explosifs',
    title: 'Couplage Énergétique TOVEX + ANFO (Amorçage de Fond)',
    formulaOrValue: 'TOVEX (4800 m/s) + ANFO (3200-3600 m/s)',
    badge: 'CHIMIE ÉNERGÉTIQUE',
    description: 'L\'hydrogel TOVEX sert de relais haute pression pour détoner l\'ANFO (nitrate-fioul) avec une vitesse d\'onde de choc optimale.',
    keyPoints: [
      '1 cartouche TOVEX 100g en fond de trou pour trous de découpe.',
      '2 cartouches TOVEX (200g) pour les 6 trous du bouchon central.',
      'Colonne de charge : ANFO chargé pneumatiquement sous 4 à 6 bar.',
      'Densité en trou : TOVEX 1.18 g/cm³ | ANFO 0.80 g/cm³ (vrac) / 0.95 g/cm³ (injecté pneumatique 5 bar).'
    ],
    normReference: 'Fiche Technique Fournisseur & Direction Minière'
  },
  {
    id: 'langefors_formula',
    category: 'langefors',
    title: 'Formule Suédoise de Langefors (Burden Maximal)',
    formulaOrValue: 'B₁ = 1.5 × ∅vide  |  Bmax = 33 × D × √(s/c)',
    badge: 'INGÉNIERIE LANGEFORS',
    description: 'Calcul géométrique du premier carré d\'ouverture du bouchon suédois à trous vides centraux multiples.',
    keyPoints: [
      'Le premier carré ne doit jamais dépasser 1.5 fois le diamètre du vide équivalent.',
      'Trous de vide centraux : 3 trous Ø 38 mm côte à côte (SMI) ou 6 trous vides (Intl).',
      'Ratio de déconfinement volume roche / volume vide ≤ 2.0.',
      'Tolérance de forage : Parallélisme rigoureux avec déviation < 1.5%.'
    ],
    normReference: 'The Modern Technique of Rock Blasting (Langefors-Kihlström 1963)'
  }
];

export const PocketCheatSheetsModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
}> = ({ isOpen, onClose }) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  if (!isOpen) return null;

  const filteredSheets = CHEAT_SHEETS_DATA.filter(
    sheet => selectedCategory === 'all' || sheet.category === selectedCategory
  );

  const handleCopyFormula = (id: string, text: string) => {
    playUiClick();
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleDownloadPdfCheatSheet = () => {
    playUiClick();
    setIsExporting(true);
    try {
      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      const width = doc.internal.pageSize.getWidth();
      
      // Background and Title
      doc.setFillColor(248, 250, 252);
      doc.rect(0, 0, width, 297, 'F');

      // Top Gold Accent Header
      doc.setFillColor(245, 158, 11);
      doc.rect(0, 0, width, 14, 'F');
      
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text("SOCIÉTÉ MÉTALLURGIQUE D'IMITER (SMI) — FICHE MÉMO DE POCHE", width / 2, 9, { align: 'center' });

      doc.setFontSize(18);
      doc.setTextColor(15, 23, 42);
      doc.text("FORMULES & STANDARDS TECHNIQUES DE FOND", 14, 28);

      doc.setFontSize(9);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
      doc.text("Document officiel de référence pour chefs d'équipe, boutefeux et foreurs.", 14, 34);

      let currentY = 44;

      CHEAT_SHEETS_DATA.forEach((item, index) => {
        if (currentY > 260) {
          doc.addPage();
          currentY = 20;
        }

        // Card Box
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.5);
        doc.roundedRect(14, currentY, width - 28, 34, 3, 3, 'FD');

        // Badge
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(217, 119, 6);
        doc.text(item.badge, 20, currentY + 7);

        // Title
        doc.setFontSize(11);
        doc.setTextColor(15, 23, 42);
        doc.text(item.title, 20, currentY + 13);

        // Formula / Value
        doc.setFont('courier', 'bold');
        doc.setFontSize(10.5);
        doc.setTextColor(2, 132, 199);
        doc.text(item.formulaOrValue, 20, currentY + 20);

        // Keypoints summary
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(71, 85, 105);
        doc.text(`• ${item.keyPoints[0]}`, 20, currentY + 26);
        doc.text(`• ${item.keyPoints[1]}`, 20, currentY + 30);

        currentY += 38;
      });

      // Footer
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text("Direction Technique Minière SMI — Homologation & Règle de l'Art", width / 2, 290, { align: 'center' });

      doc.save(`Fiche_Memo_Poche_SMI_${new Date().toISOString().slice(0, 10)}.pdf`);
      playSuccessChime();
    } catch (err) {
      console.error('Erreur export PDF fiches', err);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[10000] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border-2 border-amber-500/40 rounded-3xl max-w-4xl w-full text-white shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        
        {/* Header */}
        <div className="p-5 sm:p-6 border-b border-slate-800 bg-slate-950/80 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-amber-500/20 rounded-2xl border border-amber-400/40">
              <BookOpen className="w-6 h-6 text-amber-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-400">AIDE-MÉMOIRE TERRAIN</span>
                <span className="text-[9px] bg-slate-800 px-2 py-0.5 rounded text-slate-300 font-mono">NORMES OFFICIELLES SMI</span>
              </div>
              <h3 className="text-lg font-black text-white">Fiches Mémos & Formules de Poche</h3>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleDownloadPdfCheatSheet}
              disabled={isExporting}
              className="px-3.5 py-2 bg-gradient-to-r from-amber-500 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl flex items-center gap-1.5 shadow-md transition-all cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {isExporting ? 'Génération...' : 'Imprimer / PDF'}
            </button>
            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Categories Bar */}
        <div className="p-3 bg-slate-950 border-b border-slate-800 flex items-center gap-2 overflow-x-auto">
          {[
            { id: 'all', label: 'Toutes les Fiches (6)' },
            { id: 'bourrage', label: '🧱 Bourrage & Confinement' },
            { id: 'securite', label: '🛡️ Culots & Sécurité' },
            { id: 'delais', label: '⏱️ Micro-Retards Nonel' },
            { id: 'explosifs', label: '💣 Chimie ANFO / TOVEX' },
            { id: 'langefors', label: '📐 Formules Langefors' },
          ].map(cat => (
            <button
              key={cat.id}
              onClick={() => {
                playUiClick();
                setSelectedCategory(cat.id);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider whitespace-nowrap transition-all cursor-pointer ${
                selectedCategory === cat.id
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'bg-slate-800/80 text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Sheets Grid */}
        <div className="p-6 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredSheets.map((item) => (
            <div
              key={item.id}
              className="p-5 rounded-2xl bg-slate-950 border border-slate-800 hover:border-amber-400/50 transition-all space-y-3.5 flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-amber-500/10 text-amber-300 border border-amber-500/30">
                    {item.badge}
                  </span>
                  <span className="text-[10px] text-slate-500 font-semibold">{item.normReference}</span>
                </div>

                <h4 className="text-base font-black text-white">{item.title}</h4>

                {/* Formula Highlight box */}
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-700/80 flex items-center justify-between">
                  <span className="font-mono text-sm sm:text-base font-black text-amber-300 tracking-wide">
                    {item.formulaOrValue}
                  </span>
                  <button
                    onClick={() => handleCopyFormula(item.id, item.formulaOrValue)}
                    className="p-1.5 text-slate-400 hover:text-amber-300 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
                    title="Copier la formule"
                  >
                    {copiedId === item.id ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>

                <p className="text-xs text-slate-300 font-medium leading-relaxed">
                  {item.description}
                </p>
              </div>

              {/* Key Bullet points */}
              <div className="space-y-1.5 border-t border-slate-800/80 pt-3 text-xs text-slate-400">
                {item.keyPoints.map((pt, pIdx) => (
                  <div key={pIdx} className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-amber-400/90 mt-0.5 flex-shrink-0" />
                    <span className="leading-tight text-slate-300">{pt}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <span>Standards certifiés conformes au standard opérationnel SMI Imiter.</span>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl text-xs transition-colors cursor-pointer"
          >
            Fermer
          </button>
        </div>

      </div>
    </div>
  );
};
