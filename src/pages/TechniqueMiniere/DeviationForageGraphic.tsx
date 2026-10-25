import React from 'react';
import { Compass, AlertTriangle, CheckCircle2, ArrowRight } from 'lucide-react';

interface DeviationForageGraphicProps {
  lang?: 'fr' | 'ar';
}

const TEXT = {
  fr: {
    title: 'Pourquoi la Déviation de Foration Crée des Culots ?',
    subtitle: 'Une erreur de 5° à la gueule = 30 à 50 cm d\'écart au fond = Perte d\'avancement',
    badge: 'Ennemi N°1',
    case1Title: '1. Foration Parallèle (90° - Axe Strict)',
    case1Badge: 'Avancement 100% (1,70 m Net)',
    front: 'Front',
    dist30: '30 cm',
    dist30Guaranteed: '30 cm (Parallélisme Garanti)',
    netBreak: 'Arrachement Net 1,70 m (Zéro Culot)',
    case1Text: 'Les fonds de trous restent à la distance nominale (30 cm). L\'onde de choc et l\'énergie des gaz se croisent sur 100% de la longueur forée.',
    case2Title: '2. Foration Déviée (5° d\'écart angulaire)',
    case2Badge: 'Perte 50 cm (Culot Résiduel)',
    dist65: '65 cm (Écart Excessif !)',
    stopAt120: 'Arrêt du Tir à 1,20 m ➔ Culot de 50 cm',
    case2Text: 'Au fond, les trous s\'écartent à plus de 60 cm ! La contrainte tombe sous le seuil de rupture en traction ➔ le tir se fige et crée un culot de 50 cm.',
    ruleLabel: 'Consigne du Foreur :',
    ruleText: 'Contrôler le parallélisme à chaque trou :',
    ruleStrong: 'Barre bien droite = Zéro culot au fond !'
  },
  ar: {
    title: 'لماذا يخلق انحراف الحفر قعوراً متبقية؟',
    subtitle: 'خطأ بزاوية 5° عند الفوهة = تباعد 30 إلى 50 سم في القعر = خسارة في التقدم',
    badge: 'العدو رقم 1',
    case1Title: '1. حفر متوازٍ (90° - محور صارم)',
    case1Badge: 'تقدم 100% (1.70م صافي)',
    front: 'الجبهة',
    dist30: '30 سم',
    dist30Guaranteed: '30 سم (توازٍ مضمون)',
    netBreak: 'استخراج صافٍ 1.70م (صفر قعر متبقٍ)',
    case1Text: 'تبقى قيعان الثقوب على المسافة الاسمية (30 سم). تتقاطع الموجة الصادمة وطاقة الغازات على طول 100% من العمق المحفور.',
    case2Title: '2. حفر منحرف (5° انحراف زاوي)',
    case2Badge: 'خسارة 50 سم (قعر متبقٍ)',
    dist65: '65 سم (تباعد مفرط!)',
    stopAt120: 'توقف التفجير عند 1.20م ➔ قعر متبقٍ بطول 50 سم',
    case2Text: 'في القعر، تتباعد الثقوب لأكثر من 60 سم! ينخفض الإجهاد (Contrainte) دون عتبة كسر الشد (Traction) ➔ يتوقف التفجير ويخلق قعراً متبقياً بطول 50 سم.',
    ruleLabel: 'تعليمة الحفار:',
    ruleText: 'مراقبة التوازي عند كل ثقب:',
    ruleStrong: 'فلوريه (Fleuret) مستقيم تماماً = صفر قعر متبقٍ في القعر!'
  }
};

export const DeviationForageGraphic: React.FC<DeviationForageGraphicProps> = ({ lang = 'fr' }) => {
  const t = TEXT[lang];
  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  return (
    <div className="bg-white border-2 border-slate-300 rounded-2xl p-4 shadow-xl space-y-3 font-sans" dir={dir}>
      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
        <div className="flex items-center gap-2">
          <div className="bg-rose-100 text-rose-800 p-1.5 rounded-lg">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-black uppercase text-slate-900 tracking-wider">
              {t.title}
            </h4>
            <p className="text-[10px] text-slate-600 font-medium">
              {t.subtitle}
            </p>
          </div>
        </div>
        <span className="text-[10px] font-black uppercase tracking-wider bg-rose-100 text-rose-800 px-2 py-0.5 rounded border border-rose-300">
          {t.badge}
        </span>
      </div>

      <div className="flex flex-col gap-3">
        <div className="bg-emerald-50/70 border-2 border-emerald-400 rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-black text-emerald-950 uppercase flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              {t.case1Title}
            </span>
            <span className="text-[10px] font-bold bg-emerald-600 text-white px-2 py-0.5 rounded">
              {t.case1Badge}
            </span>
          </div>

          <div className="w-full h-32 bg-white rounded-lg border border-slate-200 p-1 overflow-hidden relative shadow-inner">
            <svg viewBox="0 0 240 90" className="w-full h-full">
              <line x1="25" y1="10" x2="25" y2="80" stroke="#0f172a" strokeWidth="3.5" />
              <text x="20" y="48" textAnchor="end" className="fill-slate-600 font-black text-[8px]">
                {t.front}
              </text>
              <line x1="25" y1="30" x2="190" y2="30" stroke="#10b981" strokeWidth="3.5" />
              <circle cx="190" cy="30" r="4.5" fill="#059669" />
              <line x1="25" y1="60" x2="190" y2="60" stroke="#10b981" strokeWidth="3.5" />
              <circle cx="190" cy="60" r="4.5" fill="#059669" />
              <line x1="25" y1="35" x2="25" y2="55" stroke="#64748b" strokeWidth="1" strokeDasharray="2,2" />
              <text x="32" y="48" className="fill-slate-700 font-black text-[8px]">{t.dist30}</text>
              <line x1="190" y1="35" x2="190" y2="55" stroke="#059669" strokeWidth="1.5" />
              <text x="195" y="48" className="fill-emerald-800 font-black text-[8px]">{t.dist30Guaranteed}</text>
              <line x1="190" y1="10" x2="190" y2="80" stroke="#10b981" strokeWidth="2.5" strokeDasharray="4,2" />
              <text x="190" y="87" textAnchor="middle" className="fill-emerald-900 font-black text-[8.5px]">
                {t.netBreak}
              </text>
            </svg>
          </div>
          <p className="text-[10.5px] text-slate-700 font-medium leading-tight">
            {t.case1Text}
          </p>
        </div>

        <div className="bg-rose-50/70 border-2 border-rose-400 rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-black text-rose-950 uppercase flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              {t.case2Title}
            </span>
            <span className="text-[10px] font-bold bg-rose-600 text-white px-2 py-0.5 rounded">
              {t.case2Badge}
            </span>
          </div>

          <div className="w-full h-32 bg-white rounded-lg border border-slate-200 p-1 overflow-hidden relative shadow-inner">
            <svg viewBox="0 0 240 90" className="w-full h-full">
              <line x1="25" y1="10" x2="25" y2="80" stroke="#0f172a" strokeWidth="3.5" />
              <text x="20" y="48" textAnchor="end" className="fill-slate-600 font-black text-[8px]">
                {t.front}
              </text>
              <line x1="25" y1="35" x2="190" y2="15" stroke="#ef4444" strokeWidth="3.5" />
              <circle cx="190" cy="15" r="4.5" fill="#dc2626" />
              <line x1="25" y1="55" x2="190" y2="75" stroke="#ef4444" strokeWidth="3.5" />
              <circle cx="190" cy="75" r="4.5" fill="#dc2626" />
              <line x1="190" y1="20" x2="190" y2="70" stroke="#dc2626" strokeWidth="1.5" />
              <text x="195" y="48" className="fill-rose-700 font-black text-[8px]">{t.dist65}</text>
              <line x1="135" y1="10" x2="135" y2="80" stroke="#ef4444" strokeWidth="2.5" strokeDasharray="4,2" />
              <text x="135" y="87" textAnchor="middle" className="fill-rose-900 font-black text-[8.5px]">
                {t.stopAt120}
              </text>
            </svg>
          </div>
          <p className="text-[10.5px] text-slate-700 font-medium leading-tight">
            {t.case2Text}
          </p>
        </div>
      </div>

      <div className="bg-amber-50 border border-amber-300 rounded-xl p-2 flex items-center justify-between text-xs">
        <span className="font-black text-amber-950 uppercase text-[9.5px]">{t.ruleLabel}</span>
        <span className="font-bold text-slate-800 text-[10.5px]">
          {t.ruleText} <strong>{t.ruleStrong}</strong>
        </span>
      </div>
    </div>
  );
};
