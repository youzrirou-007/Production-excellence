import React from 'react';
import { Wind, Crosshair, Layers, ShieldCheck, CheckCircle2, ArrowRight } from 'lucide-react';

interface GestesBoutefeuGraphicProps {
  lang?: 'fr' | 'ar';
}

const TEXT = {
  fr: {
    title: 'Les 4 Gestes d\'Or du Boutefeu pour Arracher 1,70 m',
    subtitle: 'Protocole de chargement pas-à-pas : Fond sec, amorce en butée, ANFO dense, 76 cm d\'argile',
    badge: 'Zéro Culot',
    step1: 'Étape 1', step1Title: 'Souffler à Fond', step1Svg: 'Air 6 bars au fond',
    step1Text: 'Canne jusqu\'au contact du fond pour chasser 100% de l\'eau et des boues.',
    step2: 'Étape 2', step2Title: 'Caler le TOVEX', step2Svg: 'TOVEX', step2Svg2: 'Contact franc au fond',
    step2Text: 'Pousser l\'amorce au fouloir bois jusqu\'à toucher la roche du fond sans forcer.',
    step3: 'Étape 3', step3Title: 'Injecter l\'ANFO', step3Svg: 'ANFO 0,79m', step3Svg2: 'Remplissage continu',
    step3Text: 'Remonter le flexible lentement pour avoir 0,79 m d\'explosif compact sans trou d\'air.',
    step4: 'Étape 4', step4Title: 'Bourrer à l\'Argile', step4Svg: '76 cm', step4Svg2: 'Argile étanche & tassée',
    step4Text: '4 boudins d\'argile compactés au fouloir bois en gardant le fil Nonel tendu.',
    ruleLabel: 'Résultat Garanti au Marinage :',
    ruleText: '1,70 m foré = 1,70 m abattu net dans la volée (Zéro culot résiduel) !'
  },
  ar: {
    title: 'الحركات الذهبية الأربع للمفجّر (Boutefeu) لاستخراج 1.70م',
    subtitle: 'بروتوكول التعبئة خطوة بخطوة: قعر جاف، تلقيم في مكانه، أنفو كثيف، 76 سم من الطين',
    badge: 'صفر قعر متبقٍ',
    step1: 'المرحلة 1', step1Title: 'النفخ حتى القعر', step1Svg: 'هواء 6 بار في القعر',
    step1Text: 'أنبوب النفخ (Canne d\'air) حتى ملامسة القعر لطرد 100% من الماء والوحل.',
    step2: 'المرحلة 2', step2Title: 'تثبيت TOVEX', step2Svg: 'TOVEX', step2Svg2: 'تلامس كامل في القعر',
    step2Text: 'دفع التلقيم بعصا الدك الخشبية (Fouloir) حتى ملامسة صخر القعر دون إجبار.',
    step3: 'المرحلة 3', step3Title: 'حقن الأنفو', step3Svg: 'أنفو 0.79م', step3Svg2: 'تعبئة متواصلة',
    step3Text: 'سحب الأنبوب المرن ببطء للحصول على 0.79م من المتفجر المدمج دون فقاعات هواء.',
    step4: 'المرحلة 4', step4Title: 'الحشو بالطين', step4Svg: '76 سم', step4Svg2: 'طين محكم ومدكوك',
    step4Text: '4 أصابع طينية مضغوطة بعصا الدك الخشبية (Fouloir) مع الحفاظ على سلك Nonel مشدوداً.',
    ruleLabel: 'النتيجة المضمونة عند الشحن (Marinage):',
    ruleText: '1.70م محفور = 1.70م مستخرج صافٍ في الوجبة (صفر قعر متبقٍ)!'
  }
};

export const GestesBoutefeuGraphic: React.FC<GestesBoutefeuGraphicProps> = ({ lang = 'fr' }) => {
  const t = TEXT[lang];
  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  return (
    <div className="bg-white border-2 border-amber-500/50 rounded-2xl p-4 shadow-xl space-y-3.5 font-sans" dir={dir}>
      <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="bg-amber-100 text-amber-800 p-1.5 rounded-lg">
            <CheckCircle2 className="w-4 h-4" />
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

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        <div className="bg-slate-50 border border-slate-200 hover:border-blue-400 rounded-xl p-2.5 space-y-1.5 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-[9px] font-black uppercase bg-blue-600 text-white px-1.5 py-0.5 rounded">{t.step1}</span>
            <Wind className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-[11px] font-black text-slate-900 leading-tight">{t.step1Title}</div>
          <div className="w-full h-20 bg-white rounded-lg border border-slate-200 flex items-center justify-center p-1 relative overflow-hidden">
            <svg viewBox="0 0 120 60" className="w-full h-full">
              <rect width="120" height="60" fill="#f8fafc" />
              <rect x="10" y="18" width="100" height="24" fill="#1e293b" rx="2" />
              <line x1="0" y1="30" x2="95" y2="30" stroke="#3b82f6" strokeWidth="4" />
              <circle cx="95" cy="30" r="3" fill="#60a5fa" />
              <path d="M 98 25 Q 108 30 98 35" stroke="#93c5fd" strokeWidth="2" fill="none" />
              <text x="60" y="52" textAnchor="middle" className="fill-blue-700 font-black text-[7.5px]">{t.step1Svg}</text>
            </svg>
          </div>
          <p className="text-[9.5px] text-slate-600 leading-tight">{t.step1Text}</p>
        </div>

        <div className="bg-slate-50 border border-slate-200 hover:border-rose-400 rounded-xl p-2.5 space-y-1.5 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-[9px] font-black uppercase bg-rose-600 text-white px-1.5 py-0.5 rounded">{t.step2}</span>
            <Crosshair className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-[11px] font-black text-slate-900 leading-tight">{t.step2Title}</div>
          <div className="w-full h-20 bg-white rounded-lg border border-slate-200 flex items-center justify-center p-1 relative overflow-hidden">
            <svg viewBox="0 0 120 60" className="w-full h-full">
              <rect width="120" height="60" fill="#f8fafc" />
              <rect x="10" y="18" width="100" height="24" fill="#1e293b" rx="2" />
              <rect x="85" y="21" width="22" height="18" fill="#ea580c" rx="2" />
              <text x="96" y="32" textAnchor="middle" className="fill-white font-black text-[6.5px]">{t.step2Svg}</text>
              <line x1="0" y1="24" x2="85" y2="24" stroke="#facc15" strokeWidth="1.5" />
              <rect x="30" y="27" width="55" height="6" fill="#d97706" rx="1" />
              <text x="60" y="52" textAnchor="middle" className="fill-rose-700 font-black text-[7.5px]">{t.step2Svg2}</text>
            </svg>
          </div>
          <p className="text-[9.5px] text-slate-600 leading-tight">{t.step2Text}</p>
        </div>

        <div className="bg-slate-50 border border-slate-200 hover:border-amber-400 rounded-xl p-2.5 space-y-1.5 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-[9px] font-black uppercase bg-amber-600 text-white px-1.5 py-0.5 rounded">{t.step3}</span>
            <Layers className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-[11px] font-black text-slate-900 leading-tight">{t.step3Title}</div>
          <div className="w-full h-20 bg-white rounded-lg border border-slate-200 flex items-center justify-center p-1 relative overflow-hidden">
            <svg viewBox="0 0 120 60" className="w-full h-full">
              <rect width="120" height="60" fill="#f8fafc" />
              <rect x="10" y="18" width="100" height="24" fill="#1e293b" rx="2" />
              <rect x="88" y="21" width="19" height="18" fill="#ea580c" rx="2" />
              <rect x="35" y="20" width="53" height="20" fill="#f59e0b" />
              <text x="61" y="32" textAnchor="middle" className="fill-slate-950 font-black text-[6.5px]">{t.step3Svg}</text>
              <line x1="0" y1="30" x2="35" y2="30" stroke="#64748b" strokeWidth="4" />
              <text x="60" y="52" textAnchor="middle" className="fill-amber-700 font-black text-[7.5px]">{t.step3Svg2}</text>
            </svg>
          </div>
          <p className="text-[9.5px] text-slate-600 leading-tight">{t.step3Text}</p>
        </div>

        <div className="bg-slate-50 border border-slate-200 hover:border-emerald-400 rounded-xl p-2.5 space-y-1.5 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-[9px] font-black uppercase bg-emerald-600 text-white px-1.5 py-0.5 rounded">{t.step4}</span>
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-[11px] font-black text-slate-900 leading-tight">{t.step4Title}</div>
          <div className="w-full h-20 bg-white rounded-lg border border-slate-200 flex items-center justify-center p-1 relative overflow-hidden">
            <svg viewBox="0 0 120 60" className="w-full h-full">
              <rect width="120" height="60" fill="#f8fafc" />
              <rect x="10" y="18" width="100" height="24" fill="#1e293b" rx="2" />
              <rect x="55" y="20" width="52" height="20" fill="#f59e0b" />
              <rect x="10" y="20" width="45" height="20" fill="#78350f" stroke="#b45309" strokeWidth="1" />
              <text x="32" y="32" textAnchor="middle" className="fill-amber-200 font-black text-[6.5px]">{t.step4Svg}</text>
              <line x1="0" y1="22" x2="105" y2="22" stroke="#facc15" strokeWidth="1.5" />
              <text x="60" y="52" textAnchor="middle" className="fill-emerald-700 font-black text-[7.5px]">{t.step4Svg2}</text>
            </svg>
          </div>
          <p className="text-[9.5px] text-slate-600 leading-tight">{t.step4Text}</p>
        </div>
      </div>

      <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-2.5 flex items-center justify-between text-xs">
        <span className="font-black text-emerald-950 uppercase text-[10px]">{t.ruleLabel}</span>
        <span className="font-bold text-emerald-900 text-[11px]">{t.ruleText}</span>
      </div>
    </div>
  );
};
