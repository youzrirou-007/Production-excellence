import React from 'react';
import { CheckCircle2, ShieldAlert, Scale, Layers, HelpCircle, ArrowRight } from 'lucide-react';

interface BourrageDiagramViewerProps {
  diameterMm?: number;
  holeDepthM?: number;
  lang?: 'fr' | 'ar';
}

const TEXT = {
  fr: {
    title: 'Formule Scientifique du Bourrage : Lb = Kb × D (Langefors & Konya)',
    subtitle: 'Adaptation exacte à la géomécanique du massif & Standard SMI Imiter',
    badge: 'Standard SMI : 76 cm (20 × D)',
    baremeLabel: 'Barème Universel selon la Dureté & la Résistance de la Roche (UCS) :',
    baremeSub: 'Trou Ø 38 mm • Profondeur 1,70 m',
    r1Name: '1. Roche Très Dure', r1Mpa: '> 150 MPa', r1Rock: 'Quartzite, Ignimbrite dense', r1Lb: 'Lb = 14 à 16 × D', r1Val: '55 à 60 cm',
    r2Badge: 'CAS SMI IMITER', r2Name: '2. Roche Dure/Moyenne', r2Mpa: '80-150 MPa', r2Rock: 'Grès quartzitique, Schiste noir dur', r2Lb: 'Lb = 20 × D (38 mm)', r2Val: '76 cm (0,76 m)',
    r3Name: '3. Roche Tendre/Fracturée', r3Mpa: '< 50 MPa', r3Rock: 'Terrains broyés, Pélites altérées', r3Lb: 'Lb = 20 à 25 × D', r3Val: '76 à 95 cm',
    c1Title: '1. Bonne Pratique SMI : Bourrage 76 cm (20 × D) & Charge 0,79 m',
    c1Badge: '10 000 BARS CONFINÉS (Colonne ANFO) • AVANCEMENT 100%',
    tovex: 'TOVEX', amorce: 'Amorce',
    colonne: 'COLONNE EXPLOSIVE UTILE (0,79 m)', colonneSub: 'ANFO + TOVEX • Énergie décuplée',
    argile: 'ARGILE COMPACTÉE', argileLb: 'Lb = 76 cm (20 × D)',
    c1Text1: '✅ Volume d\'explosif maximalisé (0,79 m) + Pression de 10 000 bars scellée',
    c1Text2: 'Avancement net 1,70 m sans culot',
    c2Title: '2. Erreur Critique : Trou Non Bourré (Coup de Canon & Souffle Arrière)',
    c2Badge: '90% DE PRESSION ÉVAPORÉE',
    anfoExpulse: 'ANFO EXPULSÉ DANS LA GALERIE SANS CONFINEMENT',
    souffle: '💥 SOUFFLE',
    c2Alert: '❌ Résultat : Pas de fracturation du massif, câbles arrachés, volée manquée et culots résiduels !',
    c2Text1: '❌ Éjection violente des gaz vers les installations et la ventilation',
    c2Text2: 'Interdiction formelle de tirer sans bourrage',
    ruleLabel: 'Règle Géomécanique SMI :',
    ruleFormula: 'Lb = 20 × D = 20 × 38 mm = ',
    ruleResult: '76 cm (0,76 m)',
    ruleClay: ' d\'argile',
    ruleFoot: 'Fouloir antistatique en bois • 0,79 m de colonne active'
  },
  ar: {
    title: 'المعادلة العلمية للحشو: Lb = Kb × D (لانجيفورس وكونيا)',
    subtitle: 'تكيّف دقيق مع الجيوميكانيكا للكتلة الصخرية والمعيار الخاص بـSMI إيميتر',
    badge: 'معيار SMI: 76 سم (20 × D)',
    baremeLabel: 'الجدول العالمي حسب صلابة ومقاومة الصخر (UCS):',
    baremeSub: 'ثقب Ø 38 ملم • عمق 1.70م',
    r1Name: '1. صخر شديد الصلابة', r1Mpa: '> 150 ميجاباسكال', r1Rock: 'كوارتزيت (Quartzite)، إنييمبريت (Ignimbrite) كثيف', r1Lb: 'Lb = 14 إلى 16 × D', r1Val: '55 إلى 60 سم',
    r2Badge: 'حالة SMI إيميتر', r2Name: '2. صخر صلب/متوسط', r2Mpa: '80-150 ميجاباسكال', r2Rock: 'حجر رملي كوارتزي (Grès Quartzitique)، شيست (Schiste) أسود صلب', r2Lb: 'Lb = 20 × D (38 ملم)', r2Val: '76 سم (0.76م)',
    r3Name: '3. صخر طري/متشقق', r3Mpa: '< 50 ميجاباسكال', r3Rock: 'صخور مسحوقة، صخور طينية (Pélites) متآكلة', r3Lb: 'Lb = 20 إلى 25 × D', r3Val: '76 إلى 95 سم',
    c1Title: '1. الممارسة الجيدة لـSMI: حشو 76 سم (20 × D) وشحنة 0.79م',
    c1Badge: '10000 بار محصورة (عمود الأنفو) • تقدم 100%',
    tovex: 'TOVEX', amorce: 'تلقيم',
    colonne: 'العمود المتفجر المفيد (0.79م)', colonneSub: 'أنفو + TOVEX • طاقة مضاعفة',
    argile: 'طين مضغوط', argileLb: 'Lb = 76 سم (20 × D)',
    c1Text1: '✅ حجم متفجر أقصى (0.79م) + ضغط 10000 بار محصور',
    c1Text2: 'تقدم صافٍ 1.70م دون قعر متبقٍ',
    c2Title: '2. خطأ حرج: ثقب غير محشو (طلقة مدفع وانفجار خلفي)',
    c2Badge: '90% من الضغط متبخر',
    anfoExpulse: 'أنفو مقذوف في الرواق دون حصر',
    souffle: '💥 انفجار',
    c2Alert: '❌ النتيجة: لا تشقيق للكتلة الصخرية، أسلاك ممزقة، وجبة فاشلة وقعور متبقية!',
    c2Text1: '❌ قذف عنيف للغازات نحو المنشآت والتهوية',
    c2Text2: 'منع صارم للتفجير دون حشو',
    ruleLabel: 'القاعدة الجيوميكانيكية لـSMI:',
    ruleFormula: 'Lb = 20 × D = 20 × 38 ملم = ',
    ruleResult: '76 سم (0.76م)',
    ruleClay: ' من الطين',
    ruleFoot: 'عصا دك خشبية (Fouloir Bois) مضادة للكهرباء الساكنة • 0.79م من العمود النشط'
  }
};

export const BourrageDiagramViewer: React.FC<BourrageDiagramViewerProps> = ({
  diameterMm = 38,
  holeDepthM = 1.70,
  lang = 'fr'
}) => {
  const t = TEXT[lang];
  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  return (
    <div className="bg-white border-2 border-amber-500/50 rounded-2xl p-4 shadow-xl space-y-3.5 font-sans" dir={dir}>
      <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="bg-amber-100 text-amber-800 p-1.5 rounded-lg">
            <Scale className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-black uppercase text-slate-900 tracking-wider">{t.title}</h4>
            <p className="text-[10px] text-slate-600 font-medium">{t.subtitle}</p>
          </div>
        </div>
        <span className="text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 px-2.5 py-1 rounded-md border border-emerald-300">
          {t.badge}
        </span>
      </div>

      <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 shadow-sm space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-black text-slate-800">
          <span className="flex items-center gap-1 text-amber-700">
            <Layers className="w-3.5 h-3.5 text-amber-600" />
            {t.baremeLabel}
          </span>
          <span className="text-[10px] text-slate-500 font-mono">{t.baremeSub}</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
          <div className="bg-white p-2 rounded-lg border border-slate-200 shadow-xs space-y-0.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900 text-[11px]">{t.r1Name}</span>
              <span className="font-mono text-[10px] bg-slate-100 text-slate-700 px-1.5 py-0.2 rounded font-bold">{t.r1Mpa}</span>
            </div>
            <p className="text-[10px] text-slate-600">{t.r1Rock}</p>
            <div className="pt-0.5 font-mono text-[11px] font-extrabold text-blue-700 flex justify-between">
              <span>{t.r1Lb}</span>
              <span className="bg-blue-50 px-1 rounded text-blue-900">{t.r1Val}</span>
            </div>
          </div>

          <div className="bg-amber-50/80 p-2 rounded-lg border-2 border-amber-400 shadow-xs space-y-0.5 relative">
            <span className="absolute -top-2 right-2 bg-amber-500 text-slate-950 font-black text-[8px] uppercase px-1.5 py-0.2 rounded shadow-xs">
              {t.r2Badge}
            </span>
            <div className="flex items-center justify-between">
              <span className="font-black text-amber-950 text-[11px]">{t.r2Name}</span>
              <span className="font-mono text-[10px] bg-amber-200 text-amber-900 px-1.5 py-0.2 rounded font-bold">{t.r2Mpa}</span>
            </div>
            <p className="text-[10px] text-amber-800">{t.r2Rock}</p>
            <div className="pt-0.5 font-mono text-[11px] font-black text-amber-950 flex justify-between">
              <span>{t.r2Lb}</span>
              <span className="bg-amber-400 text-slate-950 px-1 rounded font-extrabold">{t.r2Val}</span>
            </div>
          </div>

          <div className="bg-white p-2 rounded-lg border border-slate-200 shadow-xs space-y-0.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900 text-[11px]">{t.r3Name}</span>
              <span className="font-mono text-[10px] bg-slate-100 text-slate-700 px-1.5 py-0.2 rounded font-bold">{t.r3Mpa}</span>
            </div>
            <p className="text-[10px] text-slate-600">{t.r3Rock}</p>
            <div className="pt-0.5 font-mono text-[11px] font-extrabold text-orange-700 flex justify-between">
              <span>{t.r3Lb}</span>
              <span className="bg-orange-50 px-1 rounded text-orange-900">{t.r3Val}</span>
            </div>
          </div>
        </div>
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
            <g stroke="#10b981" strokeWidth="2" strokeDasharray="4,2" opacity="0.85">
              <line x1="90" y1="20" x2="130" y2="5" />
              <line x1="180" y1="18" x2="220" y2="4" />
              <line x1="280" y1="20" x2="320" y2="5" />
              <line x1="90" y1="110" x2="130" y2="125" />
              <line x1="180" y1="112" x2="220" y2="126" />
              <line x1="280" y1="110" x2="320" y2="125" />
            </g>
            <rect x="30" y="32" width="480" height="66" fill="#0f172a" rx="4" />
            <line x1="30" y1="32" x2="30" y2="98" stroke="#f59e0b" strokeWidth="4" />
            <rect x="38" y="38" width="68" height="54" fill="#ea580c" rx="3" stroke="#fed7aa" strokeWidth="1" />
            <text x="72" y="62" textAnchor="middle" className="fill-white font-black text-[9px] uppercase tracking-wider">{t.tovex}</text>
            <text x="72" y="76" textAnchor="middle" className="fill-amber-200 font-mono font-bold text-[8px]">{t.amorce}</text>
            <path d="M 72 65 Q 280 45 505 65" fill="none" stroke="#facc15" strokeWidth="2.5" />
            <rect x="108" y="36" width="242" height="58" fill="#f59e0b" opacity="0.9" />
            {Array.from({ length: 14 }).map((_, i) => (
              <circle key={i} cx={118 + (i * 17)} cy={46 + ((i % 3) * 18)} r="2" fill="#fff" opacity="0.9" />
            ))}
            <text x="229" y="62" textAnchor="middle" className="fill-slate-950 font-black text-[10px] uppercase tracking-widest">{t.colonne}</text>
            <text x="229" y="76" textAnchor="middle" className="fill-slate-900 font-bold text-[8.5px]">{t.colonneSub}</text>
            <rect x="350" y="36" width="156" height="58" fill="#78350f" stroke="#b45309" strokeWidth="1.5" />
            <line x1="390" y1="36" x2="390" y2="94" stroke="#92400e" strokeWidth="1.5" strokeDasharray="3,2" />
            <line x1="430" y1="36" x2="430" y2="94" stroke="#92400e" strokeWidth="1.5" strokeDasharray="3,2" />
            <line x1="470" y1="36" x2="470" y2="94" stroke="#92400e" strokeWidth="1.5" strokeDasharray="3,2" />
            <text x="428" y="61" textAnchor="middle" className="fill-amber-300 font-black text-[9.5px] uppercase tracking-wider">{t.argile}</text>
            <text x="428" y="76" textAnchor="middle" className="fill-white font-mono font-black text-[9px]">{t.argileLb}</text>
            <g stroke="#10b981" strokeWidth="2.5" fill="#10b981">
              <path d="M 180 28 L 180 12" />
              <polygon points="180,8 176,15 184,15" />
              <path d="M 270 28 L 270 12" />
              <polygon points="270,8 266,15 274,15" />
              <path d="M 180 102 L 180 118" />
              <polygon points="180,122 176,115 184,115" />
              <path d="M 270 102 L 270 118" />
              <polygon points="270,122 266,115 274,115" />
            </g>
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
            <ShieldAlert className="w-4 h-4 text-rose-600" />
            <span>{t.c2Title}</span>
          </div>
          <span className="text-[10px] font-black font-mono bg-rose-600 text-white px-2 py-0.5 rounded">
            {t.c2Badge}
          </span>
        </div>

        <div className="w-full h-28 bg-white rounded-lg border border-slate-200 overflow-hidden relative shadow-inner flex items-center justify-center">
          <svg viewBox="0 0 540 130" className="w-full h-full">
            <rect width="540" height="130" fill="#f8fafc" />
            <rect x="30" y="32" width="440" height="66" fill="#0f172a" rx="4" />
            <line x1="30" y1="32" x2="30" y2="98" stroke="#ef4444" strokeWidth="4" />
            <rect x="38" y="38" width="68" height="54" fill="#ea580c" rx="3" opacity="0.6" />
            <text x="72" y="68" textAnchor="middle" className="fill-white font-black text-[9px] uppercase">{t.tovex}</text>
            <rect x="108" y="36" width="350" height="58" fill="#f59e0b" opacity="0.45" />
            <text x="280" y="68" textAnchor="middle" className="fill-rose-700 font-black text-[10px] uppercase tracking-widest">{t.anfoExpulse}</text>
            <g>
              <polygon points="460,32 538,10 538,120 460,98" fill="#ef4444" opacity="0.85" />
              <line x1="440" y1="65" x2="535" y2="65" stroke="#fef08a" strokeWidth="4" strokeDasharray="6,3" />
              <text x="498" y="69" textAnchor="middle" className="fill-white font-black text-[9px] uppercase tracking-wider">{t.souffle}</text>
            </g>
            <text x="240" y="118" textAnchor="middle" className="fill-rose-700 font-black text-[9.5px]">{t.c2Alert}</text>
          </svg>
        </div>

        <div className="flex items-center justify-between text-[11px] text-rose-900 font-medium px-1">
          <span>{t.c2Text1}</span>
          <span className="font-bold">{t.c2Text2}</span>
        </div>
      </div>

      <div className="bg-amber-50 border border-amber-300 rounded-xl p-2.5 flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-black text-amber-900 uppercase text-[10px]">{t.ruleLabel}</span>
          <span className="font-mono font-black text-amber-950">
            {t.ruleFormula}<span className="bg-amber-400 px-1.5 py-0.5 rounded text-black font-extrabold">{t.ruleResult}</span>{t.ruleClay}
          </span>
        </div>
        <span className="font-bold text-slate-800 text-[11px]">{t.ruleFoot}</span>
      </div>
    </div>
  );
};
