import React from 'react';
import { Target, DoorOpen, Sparkles, CheckCircle2, ArrowRight } from 'lucide-react';

interface BouchonFenetreGraphicProps {
  lang?: 'fr' | 'ar';
}

const TEXT = {
  fr: {
    title: 'Principe Visuel du Bouchon : Création de la "Fenêtre Ouverte"',
    subtitle: 'Pourquoi le centre doit sortir en 1er pour que le reste de la volée sorte',
    badge: 'Avancement 100%',
    e1Title: '1. Au Départ : Roche Bloquée sans Issue', e1Badge: '0 à 25 ms (D0)',
    e1Svg: '3 VIDES', e1Band: '💥 6 trous chargés pulvérisent la roche et l\'éjectent vers les 3 trous vides',
    e1Text: 'Dans la roche confinée sans issue latérale, les 6 trous chargés à double dose TOVEX (200g) broient la roche et s\'évacuent dans le volume des 3 trous vides centraux.',
    e2Title: '2. Résultat : Fenêtre Libre & Décompression Totale', e2Badge: '50 à 150 ms (G1 à Voûte)',
    e2Svg1: 'FENÊTRE LIBRE', e2Svg2: '60 × 60 cm (VIDE)',
    e2Band: '✅ Toute la volée s\'effondre facilement et librement vers le centre',
    e2Text: 'Grâce à cette fenêtre centrale ouverte de 60×60 cm, les 29 trous suivants (Reins G1-G4, Parements, Radier, Voûte) se déconfinent sans résistance vers le vide.',
    ruleLabel: 'Règle du Maître Boutefeu :',
    ruleText: 'Si le bouchon s\'ouvre à 100% ➔ La volée entière est réussie à 100% sans aucun culot !'
  },
  ar: {
    title: 'المبدأ البصري للبوشون: خلق "النافذة المفتوحة"',
    subtitle: 'لماذا يجب أن يخرج المركز أولاً حتى تخرج بقية الوجبة',
    badge: 'تقدم 100%',
    e1Title: '1. البداية: صخر محاصر دون مخرج', e1Badge: '0 إلى 25 مللي ثانية (D0)',
    e1Svg: '3 فارغة', e1Band: '💥 6 ثقوب معبأة تسحق الصخر وتقذفه نحو الثقوب الفارغة الثلاثة',
    e1Text: 'في الصخر المحصور دون مخرج جانبي، تسحق الثقوب الستة المعبأة بجرعة TOVEX مزدوجة (200غ) الصخر وتُفرغه في حجم الثقوب الفارغة المركزية الثلاثة.',
    e2Title: '2. النتيجة: نافذة حرة وتخفيف كامل للضغط', e2Badge: '50 إلى 150 مللي ثانية (من G1 إلى السقف)',
    e2Svg1: 'نافذة حرة', e2Svg2: '60 × 60 سم (فارغة)',
    e2Band: '✅ تنهار الوجبة بأكملها بسهولة وحرية نحو المركز',
    e2Text: 'بفضل هذه النافذة المركزية المفتوحة 60×60 سم، تتحرر الثقوب الـ29 التالية (الجوانب G1-G4، الجوانب Parements، الأرضية، السقف) دون مقاومة نحو الفراغ.',
    ruleLabel: 'قاعدة المفجّر الخبير:',
    ruleText: 'إذا انفتح البوشون بنسبة 100% ➔ تنجح الوجبة بأكملها بنسبة 100% دون أي قعر متبقٍ!'
  }
};

export const BouchonFenetreGraphic: React.FC<BouchonFenetreGraphicProps> = ({ lang = 'fr' }) => {
  const t = TEXT[lang];
  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  return (
    <div className="bg-white border-2 border-amber-500/50 rounded-2xl p-4 shadow-xl space-y-3.5 font-sans" dir={dir}>
      <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="bg-amber-100 text-amber-800 p-1.5 rounded-lg">
            <DoorOpen className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-black uppercase text-slate-900 tracking-wider">{t.title}</h4>
            <p className="text-[10px] text-slate-600 font-medium">{t.subtitle}</p>
          </div>
        </div>
        <span className="text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 px-2 py-0.8 rounded-md border border-emerald-300">
          {t.badge}
        </span>
      </div>

      <div className="flex flex-col gap-3.5">
        <div className="bg-slate-50 border-2 border-rose-400/80 rounded-xl p-3.5 space-y-2 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-rose-900 uppercase">{t.e1Title}</span>
            <span className="text-[10px] font-mono font-bold bg-rose-600 text-white px-2 py-0.5 rounded">{t.e1Badge}</span>
          </div>
          <div className="w-full h-32 bg-white rounded-lg border border-slate-200 overflow-hidden relative flex items-center justify-center p-1 shadow-inner">
            <svg viewBox="0 0 260 105" className="w-full h-full">
              <rect width="260" height="105" fill="#f1f5f9" />
              <rect x="15" y="10" width="230" height="85" fill="#334155" rx="6" />
              <circle cx="120" cy="52" r="10" fill="#0f172a" stroke="#f59e0b" strokeWidth="2.5" strokeDasharray="3,2" />
              <circle cx="130" cy="52" r="10" fill="#0f172a" stroke="#f59e0b" strokeWidth="2.5" strokeDasharray="3,2" />
              <circle cx="140" cy="52" r="10" fill="#0f172a" stroke="#f59e0b" strokeWidth="2.5" strokeDasharray="3,2" />
              <text x="130" y="55" textAnchor="middle" className="fill-amber-400 font-black text-[7.5px]">{t.e1Svg}</text>
              <circle cx="100" cy="32" r="5" fill="#ef4444" />
              <circle cx="130" cy="28" r="5" fill="#ef4444" />
              <circle cx="160" cy="32" r="5" fill="#ef4444" />
              <circle cx="100" cy="72" r="5" fill="#ef4444" />
              <circle cx="130" cy="76" r="5" fill="#ef4444" />
              <circle cx="160" cy="72" r="5" fill="#ef4444" />
              <g stroke="#facc15" strokeWidth="2" fill="#facc15">
                <path d="M 106 38 L 118 46" />
                <path d="M 130 34 L 130 42" />
                <path d="M 154 38 L 142 46" />
                <path d="M 106 66 L 118 58" />
                <path d="M 130 70 L 130 62" />
                <path d="M 154 66 L 142 58" />
              </g>
            </svg>
          </div>
          <div className="bg-rose-100/90 border border-rose-300 px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 text-rose-950 text-[10.5px] font-black">
            <span>{t.e1Band}</span>
          </div>
          <p className="text-[11px] text-slate-700 font-medium leading-tight">{t.e1Text}</p>
        </div>

        <div className="bg-slate-50 border-2 border-emerald-400/80 rounded-xl p-3.5 space-y-2 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-emerald-900 uppercase">{t.e2Title}</span>
            <span className="text-[10px] font-mono font-bold bg-emerald-600 text-white px-2 py-0.5 rounded">{t.e2Badge}</span>
          </div>
          <div className="w-full h-32 bg-white rounded-lg border border-slate-200 overflow-hidden relative flex items-center justify-center p-1 shadow-inner">
            <svg viewBox="0 0 260 105" className="w-full h-full">
              <rect width="260" height="105" fill="#f1f5f9" />
              <rect x="15" y="10" width="230" height="85" fill="#334155" rx="6" />
              <rect x="90" y="22" width="80" height="60" fill="#ffffff" stroke="#10b981" strokeWidth="3" rx="5" />
              <text x="130" y="48" textAnchor="middle" className="fill-emerald-800 font-black text-[10px] uppercase">{t.e2Svg1}</text>
              <text x="130" y="62" textAnchor="middle" className="fill-emerald-600 font-bold text-[8.5px]">{t.e2Svg2}</text>
              <circle cx="45" cy="52" r="5" fill="#f59e0b" />
              <circle cx="215" cy="52" r="5" fill="#f59e0b" />
              <circle cx="130" cy="18" r="5" fill="#3b82f6" />
              <circle cx="130" cy="86" r="5" fill="#10b981" />
              <g stroke="#10b981" strokeWidth="2.5">
                <line x1="55" y1="52" x2="85" y2="52" />
                <line x1="205" y1="52" x2="175" y2="52" />
                <line x1="130" y1="24" x2="130" y2="33" />
                <line x1="130" y1="80" x2="130" y2="71" />
              </g>
            </svg>
          </div>
          <div className="bg-emerald-100/90 border border-emerald-300 px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 text-emerald-950 text-[10.5px] font-black">
            <span>{t.e2Band}</span>
          </div>
          <p className="text-[11px] text-slate-700 font-medium leading-tight">{t.e2Text}</p>
        </div>
      </div>

      <div className="bg-amber-50 border border-amber-300 rounded-xl p-2.5 flex items-center justify-between text-xs">
        <span className="font-black text-amber-950 uppercase text-[10px]">{t.ruleLabel}</span>
        <span className="font-bold text-slate-800 text-[11px]">{t.ruleText}</span>
      </div>
    </div>
  );
};
