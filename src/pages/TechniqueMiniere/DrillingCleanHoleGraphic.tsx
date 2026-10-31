import React from 'react';
import { CheckCircle2, AlertTriangle, Wind, Zap, ArrowRight, ShieldAlert } from 'lucide-react';

interface DrillingCleanHoleGraphicProps {
  mode?: 'interactive' | 'static';
  lang?: 'fr' | 'ar';
}

const TEXT = {
  fr: {
    title: 'Forage, Parallélisme & Nettoyage à l\'Air',
    subtitle: 'Comparatif simultané : Forage propre vs Forage dévié',
    badge: 'Air Comprimé 6 Bars',
    c1Title: '1. Trou Parfait : Parallèle & Soufflé à la Canne (6 Bars)',
    c1Badge: 'FOND 100% SEC',
    c1Svg1: 'FORATION RECTILIGNE = 1,70 m (Tolérance déviation < 1°)',
    c1Svg2: 'CANNE D\'AIR 6 BARS (JUSQU\'AU FOND)',
    c1Svg3: 'Boues expulsées ✅',
    c1Svg4: 'SEC',
    c1Text1: '✅ Contact direct entre l\'amorce TOVEX et le fond de trou',
    c1Text2: 'Zéro désensibilisation de l\'ANFO',
    c2Title: '2. Erreur Critique : Trous Déviés (> 1°) & Boue Résiduelle',
    c2Badge: 'RISQUE DE CULOT MAJEUR',
    c2Svg1: '💥 CONFLIT',
    c2Svg2: 'Déviation > 2° (Croisement au fond)',
    c2Svg3: 'BOUE & EAU',
    c2Svg4: '❌ Résultat : L\'amorce se noie dans la boue, le bouchon fuse et la volée est ratée !',
    c2Text1: '❌ Bouchon bloqué, énergie étouffée par l\'eau',
    c2Text2: 'Interdiction formelle de charger un trou non soufflé',
    ruleLabel: 'Règle de Chantier :',
    ruleText: 'Alignement visé comme des rails de train • Soufflage complet fond → gueule',
    rulePressure: 'Pression min : 6 bars'
  },
  ar: {
    title: 'الحفر، التوازي، والتنظيف بالهواء',
    subtitle: 'مقارنة مباشرة: حفر نظيف مقابل حفر منحرف',
    badge: 'هواء مضغوط 6 بار',
    c1Title: '1. ثقب مثالي: متوازٍ ومنفوخ بأنبوب النفخ (Canne d\'air) (6 بار)',
    c1Badge: 'القعر جاف 100%',
    c1Svg1: 'حفر مستقيم = 1.70م (هامش الانحراف < 1°)',
    c1Svg2: 'أنبوب الهواء 6 بار (Canne d\'air حتى القعر)',
    c1Svg3: 'الوحل مطرود ✅',
    c1Svg4: 'جاف',
    c1Text1: '✅ تلامس مباشر بين تلقيم TOVEX وقعر الثقب',
    c1Text2: 'صفر إزالة لحساسية الأنفو',
    c2Title: '2. خطأ حرج: ثقوب منحرفة (> 1°) ووحل متبقٍ',
    c2Badge: 'خطر قعر متبقٍ كبير',
    c2Svg1: '💥 تصادم',
    c2Svg2: 'انحراف > 2° (تقاطع في القعر)',
    c2Svg3: 'وحل وماء',
    c2Svg4: '❌ النتيجة: يغرق التلقيم في الوحل، يفشل البوشون، وتفشل الوجبة بأكملها!',
    c2Text1: '❌ بوشون معطل، طاقة مخنوقة بالماء',
    c2Text2: 'منع صارم لتعبئة ثقب لم يُنفخ',
    ruleLabel: 'قاعدة الورش:',
    ruleText: 'محاذاة مستهدفة مستقيمة • نفخ كامل من القعر إلى الفوهة',
    rulePressure: 'الحد الأدنى للضغط: 6 بار'
  }
};

export const DrillingCleanHoleGraphic: React.FC<DrillingCleanHoleGraphicProps> = ({ lang = 'fr' }) => {
  const t = TEXT[lang];
  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  return (
    <div className="bg-white border-2 border-amber-500/50 rounded-2xl p-4 shadow-xl space-y-3.5" dir={dir}>
      <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="bg-blue-100 text-blue-800 p-1.5 rounded-lg">
            <Wind className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-black uppercase text-slate-900 tracking-wider">{t.title}</h4>
            <p className="text-[10px] text-slate-700 font-medium">{t.subtitle}</p>
          </div>
        </div>
        <span className="text-[10px] font-black uppercase tracking-wider bg-blue-100 text-blue-900 px-2.5 py-1 rounded-md border border-blue-300">
          {t.badge}
        </span>
      </div>

      <div className="bg-slate-50 border-2 border-emerald-400/80 rounded-xl p-3 space-y-2 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-black text-emerald-800 uppercase tracking-wide">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{t.c1Title}</span>
          </div>
          <span className="text-[10px] font-black font-mono bg-emerald-600 text-white px-2 py-0.5 rounded">
            {t.c1Badge}
          </span>
        </div>

        <div className="w-full h-28 bg-white rounded-lg border border-slate-200 overflow-hidden relative shadow-inner flex items-center justify-center">
          <svg viewBox="0 0 540 130" className="w-full h-full">
            <rect width="540" height="130" fill="#f8fafc" />
            <rect x="50" y="32" width="430" height="66" fill="#0f172a" rx="4" />
            <line x1="50" y1="32" x2="50" y2="98" stroke="#f59e0b" strokeWidth="4" />
            <line x1="50" y1="20" x2="480" y2="20" stroke="#64748b" strokeWidth="1" strokeDasharray="3,2" />
            <circle cx="50" cy="20" r="2.5" fill="#f59e0b" />
            <circle cx="480" cy="20" r="2.5" fill="#f59e0b" />
            <text x="265" y="16" textAnchor="middle" className="fill-slate-800 font-mono font-bold text-[9px]">
              {t.c1Svg1}
            </text>
            <rect x="20" y="58" width="370" height="14" fill="#3b82f6" stroke="#93c5fd" strokeWidth="1" rx="2" />
            <text x="170" y="69" className="fill-white font-black text-[8px] uppercase tracking-wider">
              {t.c1Svg2}
            </text>
            <polygon points="390,53 410,65 390,77" fill="#60a5fa" />
            <g>
              <circle cx="420" cy="65" r="3.5" fill="#38bdf8" />
              <circle cx="440" cy="55" r="3" fill="#38bdf8" />
              <circle cx="445" cy="75" r="3" fill="#38bdf8" />
              <path d="M 400 48 Q 440 40 470 30" fill="none" stroke="#d97706" strokeWidth="2.5" strokeDasharray="3,2" />
              <path d="M 400 82 Q 440 90 470 100" fill="none" stroke="#d97706" strokeWidth="2.5" strokeDasharray="3,2" />
              <text x="495" y="115" textAnchor="middle" className="fill-emerald-800 font-bold text-[9px]">
                {t.c1Svg3}
              </text>
            </g>
            <rect x="54" y="36" width="35" height="58" fill="#10b981" opacity="0.3" rx="3" />
            <text x="71" y="69" textAnchor="middle" className="fill-emerald-300 font-black text-[8.5px]">
              {t.c1Svg4}
            </text>
          </svg>
        </div>

        <div className="flex items-center justify-between text-[11px] text-emerald-900 font-medium px-1">
          <span>{t.c1Text1}</span>
          <span className="font-bold">{t.c1Text2}</span>
        </div>
      </div>

      <div className="bg-slate-50 border-2 border-rose-400/80 rounded-xl p-3 space-y-2 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-black text-rose-800 uppercase tracking-wide">
            <AlertTriangle className="w-4 h-4 text-rose-600" />
            <span>{t.c2Title}</span>
          </div>
          <span className="text-[10px] font-black font-mono bg-rose-600 text-white px-2 py-0.5 rounded">
            {t.c2Badge}
          </span>
        </div>

        <div className="w-full h-28 bg-white rounded-lg border border-slate-200 overflow-hidden relative shadow-inner flex items-center justify-center">
          <svg viewBox="0 0 540 130" className="w-full h-full">
            <rect width="540" height="130" fill="#f8fafc" />
            <g transform="translate(30, 5)">
              <path d="M 430 20 L 70 50 L 70 65 L 430 35 Z" fill="#1e1b4b" stroke="#f43f5e" strokeWidth="1.5" />
              <path d="M 430 90 L 70 55 L 70 70 L 430 105 Z" fill="#1e1b4b" stroke="#f43f5e" strokeWidth="1.5" />
              <circle cx="70" cy="60" r="18" fill="#ef4444" opacity="0.3" />
              <circle cx="70" cy="60" r="12" fill="#f43f5e" />
              <text x="70" y="64" textAnchor="middle" className="fill-white font-black text-[8px]">
                {t.c2Svg1}
              </text>
              <path d="M 380 28 Q 400 55 380 95" fill="none" stroke="#fbbf24" strokeWidth="1.5" strokeDasharray="3,2" />
              <text x="360" y="63" textAnchor="end" className="fill-amber-900 font-mono font-bold text-[9px]">
                {t.c2Svg2}
              </text>
              <rect x="110" y="48" width="40" height="25" fill="#78350f" opacity="0.8" rx="2" />
              <text x="130" y="64" textAnchor="middle" className="fill-amber-200 font-bold text-[8px]">
                {t.c2Svg3}
              </text>
              <text x="260" y="112" textAnchor="middle" className="fill-rose-700 font-black text-[9px] uppercase tracking-wide">
                {t.c2Svg4}
              </text>
            </g>
          </svg>
        </div>

        <div className="flex items-center justify-between text-[11px] text-rose-900 font-medium px-1">
          <span>{t.c2Text1}</span>
          <span className="font-bold">{t.c2Text2}</span>
        </div>
      </div>

      <div className="bg-blue-50 border border-blue-200 rounded-xl p-2.5 flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-black text-blue-950 uppercase text-[10px]">{t.ruleLabel}</span>
          <span className="font-bold text-blue-900">{t.ruleText}</span>
        </div>
        <span className="font-mono font-black text-slate-800 text-[11px]">{t.rulePressure}</span>
      </div>
    </div>
  );
};
