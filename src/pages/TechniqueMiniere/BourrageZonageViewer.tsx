import React from 'react';
import { Target, Layers, ShieldCheck, Compass } from 'lucide-react';

interface BourrageZonageViewerProps {
  lang?: 'fr' | 'ar';
}

const TEXT = {
  fr: {
    title: 'Répartition Spatiale du Bourrage sur le Front',
    subtitle: 'Zonage géomécanique : Bouchon vs Abattage vs Voûte & Parements',
    badge: 'Zonage 3D',
    vides: 'VIDES',
    l1Name: '1. Bouchon (0 ms)', l1Lb: 'Lb = 50 à 55 cm', l1Sub: 'Charge max 1,15 m',
    l3Name: '3. Voûte & Parements', l3Lb: 'Lb = 70 à 75 cm', l3Sub: 'Protection du profil',
    l2Name: '2. Abattage / Reins', l2Lb: 'Lb = 60 cm (16 × D)', l2Sub: 'Standard SMI optimal',
    z1Name: '1. Bouchon (50-55 cm)', z1Label: 'Zéro surface libre latérale :',
    z1Text: 'Nécessite une concentration d\'énergie maximale au fond pour pulvériser le cylindre central.',
    z2Name: '2. Abattage (60 cm)', z2Label: 'Dégagement facilité :',
    z2Text: 'La roche est cisaillée vers le vide créé par le bouchon. Confinement optimal sans gaspillage d\'explosif.',
    z3Name: '3. Voûte/Contour (70-75 cm)', z3Label: 'Sécurité du toit :',
    z3Text: 'Bourrage allongé et charge allégée pour éviter d\'ébranler les épontes et éliminer les chutes de blocs.'
  },
  ar: {
    title: 'التوزيع المكاني للحشو على الجبهة',
    subtitle: 'التقسيم الجيوميكانيكي (Géomécanique): البوشون مقابل التفجير مقابل السقف والجوانب',
    badge: 'تقسيم ثلاثي الأبعاد',
    vides: 'فارغة',
    l1Name: '1. البوشون (0 مللي ثانية)', l1Lb: 'Lb = 50 إلى 55 سم', l1Sub: 'شحنة قصوى 1.15م',
    l3Name: '3. السقف والجوانب', l3Lb: 'Lb = 70 إلى 75 سم', l3Sub: 'حماية المقطع',
    l2Name: '2. التفجير الرئيسي', l2Lb: 'Lb = 60 سم (16 × D)', l2Sub: 'معياري أمثل لـSMI',
    z1Name: '1. البوشون (50-55 سم)', z1Label: 'صفر سطح حر جانبي:',
    z1Text: 'يتطلب تركيزاً أقصى للطاقة في القعر لسحق الأسطوانة المركزية.',
    z2Name: '2. التفجير (60 سم)', z2Label: 'تحرر سهل:',
    z2Text: 'يُقص الصخر نحو الفراغ الذي أحدثه البوشون. حصر أمثل دون هدر للمتفجرات.',
    z3Name: '3. السقف/المحيط (70-75 سم)', z3Label: 'سلامة السقف:',
    z3Text: 'حشو ممدد وشحنة مخففة لتفادي زعزعة الجدران الجانبية والقضاء على سقوط الكتل.'
  }
};

export const BourrageZonageViewer: React.FC<BourrageZonageViewerProps> = ({ lang = 'fr' }) => {
  const t = TEXT[lang];
  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  return (
    <div className="bg-white border-2 border-amber-500/50 rounded-2xl p-4 shadow-xl space-y-3.5 font-sans" dir={dir}>
      <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="bg-amber-100 text-amber-800 p-1.5 rounded-lg">
            <Compass className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-black uppercase text-slate-900 tracking-wider">{t.title}</h4>
            <p className="text-[10px] text-slate-600 font-medium">{t.subtitle}</p>
          </div>
        </div>
        <span className="text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 px-2 py-0.8 rounded-md border border-amber-300">
          {t.badge}
        </span>
      </div>

      <div className="w-full h-52 bg-white rounded-xl border border-slate-200 overflow-hidden relative shadow-inner flex items-center justify-center p-1">
        <svg viewBox="0 0 540 220" className="w-full h-full">
          <rect width="540" height="220" fill="#f8fafc" />
          <path d="M 120 195 L 120 100 Q 120 20 270 20 Q 420 20 420 100 L 420 195 Z" fill="#ffffff" stroke="#64748b" strokeWidth="3" />
          <path d="M 120 195 L 120 100 Q 120 20 270 20 Q 420 20 420 100 L 420 195 L 380 195 L 380 105 Q 380 50 270 50 Q 160 50 160 105 L 160 195 Z" fill="#eff6ff" stroke="#3b82f6" strokeWidth="1.5" strokeDasharray="4,3" opacity="0.85" />
          <path d="M 160 195 L 160 105 Q 160 50 270 50 Q 380 50 380 105 L 380 195 Z" fill="#fffbeb" stroke="#f59e0b" strokeWidth="1.5" opacity="0.9" />
          <circle cx="270" cy="120" r="42" fill="#fef2f2" stroke="#ef4444" strokeWidth="2" />
          <circle cx="270" cy="120" r="16" fill="#1e293b" stroke="#f59e0b" strokeWidth="2" />
          <text x="270" y="124" textAnchor="middle" className="fill-amber-400 font-mono font-black text-[9px]">{t.vides}</text>
          <circle cx="245" cy="100" r="5" fill="#ef4444" />
          <circle cx="295" cy="100" r="5" fill="#ef4444" />
          <circle cx="245" cy="140" r="5" fill="#ef4444" />
          <circle cx="295" cy="140" r="5" fill="#ef4444" />
          <circle cx="205" cy="85" r="5" fill="#f59e0b" />
          <circle cx="335" cy="85" r="5" fill="#f59e0b" />
          <circle cx="200" cy="145" r="5" fill="#f59e0b" />
          <circle cx="340" cy="145" r="5" fill="#f59e0b" />
          <circle cx="270" cy="180" r="5" fill="#f59e0b" />
          <circle cx="140" cy="110" r="5" fill="#3b82f6" />
          <circle cx="140" cy="165" r="5" fill="#3b82f6" />
          <circle cx="400" cy="110" r="5" fill="#3b82f6" />
          <circle cx="400" cy="165" r="5" fill="#3b82f6" />
          <circle cx="200" cy="40" r="5" fill="#3b82f6" />
          <circle cx="270" cy="30" r="5" fill="#3b82f6" />
          <circle cx="340" cy="40" r="5" fill="#3b82f6" />
          <g>
            <line x1="270" y1="120" x2="80" y2="70" stroke="#ef4444" strokeWidth="1.5" />
            <circle cx="80" cy="70" r="3" fill="#ef4444" />
            <rect x="15" y="48" width="105" height="42" rx="6" fill="#ffffff" stroke="#ef4444" strokeWidth="1.5" />
            <text x="67" y="63" textAnchor="middle" className="fill-rose-950 font-black text-[9px] uppercase">{t.l1Name}</text>
            <text x="67" y="75" textAnchor="middle" className="fill-rose-700 font-mono font-black text-[10px]">{t.l1Lb}</text>
            <text x="67" y="85" textAnchor="middle" className="fill-slate-600 font-medium text-[7.5px]">{t.l1Sub}</text>
          </g>
          <g>
            <line x1="375" y1="35" x2="445" y2="40" stroke="#3b82f6" strokeWidth="1.5" />
            <circle cx="445" cy="40" r="3" fill="#3b82f6" />
            <rect x="420" y="20" width="108" height="42" rx="6" fill="#ffffff" stroke="#3b82f6" strokeWidth="1.5" />
            <text x="474" y="35" textAnchor="middle" className="fill-blue-950 font-black text-[9px] uppercase">{t.l3Name}</text>
            <text x="474" y="47" textAnchor="middle" className="fill-blue-700 font-mono font-black text-[10px]">{t.l3Lb}</text>
            <text x="474" y="57" textAnchor="middle" className="fill-slate-600 font-medium text-[7.5px]">{t.l3Sub}</text>
          </g>
          <g>
            <line x1="340" y1="145" x2="435" y2="135" stroke="#f59e0b" strokeWidth="1.5" />
            <circle cx="435" cy="135" r="3" fill="#f59e0b" />
            <rect x="420" y="115" width="108" height="42" rx="6" fill="#ffffff" stroke="#f59e0b" strokeWidth="1.5" />
            <text x="474" y="130" textAnchor="middle" className="fill-amber-950 font-black text-[9px] uppercase">{t.l2Name}</text>
            <text x="474" y="142" textAnchor="middle" className="fill-amber-700 font-mono font-black text-[10px]">{t.l2Lb}</text>
            <text x="474" y="152" textAnchor="middle" className="fill-slate-600 font-medium text-[7.5px]">{t.l2Sub}</text>
          </g>
        </svg>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
        <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-2.5 space-y-1">
          <div className="flex items-center gap-1 text-rose-900 font-black text-[11px]">
            <Target className="w-3.5 h-3.5 text-rose-600" />
            <span>{t.z1Name}</span>
          </div>
          <p className="text-[10px] text-rose-950 leading-tight">
            <strong>{t.z1Label}</strong> {t.z1Text}
          </p>
        </div>
        <div className="bg-amber-50/70 border border-amber-300 rounded-xl p-2.5 space-y-1">
          <div className="flex items-center gap-1 text-amber-900 font-black text-[11px]">
            <Layers className="w-3.5 h-3.5 text-amber-600" />
            <span>{t.z2Name}</span>
          </div>
          <p className="text-[10px] text-amber-950 leading-tight">
            <strong>{t.z2Label}</strong> {t.z2Text}
          </p>
        </div>
        <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-2.5 space-y-1">
          <div className="flex items-center gap-1 text-blue-900 font-black text-[11px]">
            <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
            <span>{t.z3Name}</span>
          </div>
          <p className="text-[10px] text-blue-950 leading-tight">
            <strong>{t.z3Label}</strong> {t.z3Text}
          </p>
        </div>
      </div>
    </div>
  );
};
