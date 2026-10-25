import React from 'react';
import { ShieldCheck, AlertTriangle, Sparkles, CheckCircle2 } from 'lucide-react';

interface BourrageNonelArgileViewerProps {
  lang?: 'fr' | 'ar';
}

const TEXT = {
  fr: {
    title: 'Argile Plastique, Tube Nonel & Gestuelle Boutefeu',
    subtitle: 'Adhérence en trou ascendant (+20°) & Protection anti-pincement',
    badge: 'Zéro Raté de Tir',
    roof: 'Toit de la galerie (Voûte)',
    tovex: 'TOVEX',
    anfo: 'ANFO COMPRIMÉ (1,10 m)',
    clay: 'ARGILE PLASTIQUE AUTO-ADHÉRENTE (70-75 cm)',
    nonelOk: '✅ Tube Nonel Plaqué & Tendu',
    nonelSub: 'Aucun pincement ni écrasement lors du bourrage',
    fouloir: '🪵 Fouloir Bois Antistatique',
    fouloirSub: 'Interdiction des barres en métal',
    r1Title: '1. Rôle de l\'Argile Plastique',
    r1Text: 'Dans les trous ascendants de voûte (+15° à +30°), le sable s\'écoule. L\'argile compactée adhère aux parois et garantit un bouchon hermétique à 100%.',
    r2Title: '2. Danger : Pincement Nonel',
    r2Text: 'Un tube Nonel écrasé ou sectionné par l\'outil de bourrage coupe la propagation de l\'onde de choc ➔ Raté de tir & Culot chargé mortel !',
    r3Title: '3. Fouloir Bois Obligatoire',
    r3Text: 'Tassement progressif boudin par boudin (15 cm) à l\'aide d\'une perche en bois ou plastique antistatique. Barre à mine en acier formellement proscrite.'
  },
  ar: {
    title: 'الطين اللدن، أنبوب Nonel، وحركات المفجّر',
    subtitle: 'الالتصاق في الثقب الصاعد (+20°) والحماية من الانحصار',
    badge: 'صفر رمية فاشلة',
    roof: 'سقف الرواق (Voûte)',
    tovex: 'TOVEX',
    anfo: 'أنفو مضغوط (1.10م)',
    clay: 'طين لدن ذاتي الالتصاق (70-75 سم)',
    nonelOk: '✅ أنبوب Nonel ملتصق ومشدود',
    nonelSub: 'دون أي انحصار أو سحق أثناء الحشو',
    fouloir: '🪵 عصا دك خشبية (Fouloir Bois) مضادة للكهرباء الساكنة',
    fouloirSub: 'منع القطع أو العوارض المعدنية (Barres métalliques)',
    r1Title: '1. دور الطين اللدن',
    r1Text: 'في ثقوب السقف الصاعدة (+15° إلى +30°)، ينسكب الرمل. يلتصق الطين المضغوط بالجدران ويضمن إغلاقاً محكماً بنسبة 100%.',
    r2Title: '2. خطر: انحصار أنبوب Nonel',
    r2Text: 'أنبوب Nonel مسحوق أو مقطوع بأداة الحشو يقطع انتشار الموجة الصادمة ➔ رمية فاشلة وقعر محمّل مميت!',
    r3Title: '3. عصا الدك الخشبية (Fouloir) إلزامية',
    r3Text: 'دك تدريجي إصبعاً بإصبع (15 سم) باستعمال عصا خشبية أو بلاستيكية مضادة للكهرباء الساكنة. العصي والقطع المعدنية الفولاذية (Barre à mine) ممنوعة منعاً باتاً.'
  }
};

export const BourrageNonelArgileViewer: React.FC<BourrageNonelArgileViewerProps> = ({ lang = 'fr' }) => {
  const t = TEXT[lang];
  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  return (
    <div className="bg-white border-2 border-amber-500/50 rounded-2xl p-4 shadow-xl space-y-3.5 font-sans" dir={dir}>
      <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="bg-amber-100 text-amber-800 p-1.5 rounded-lg">
            <Sparkles className="w-4 h-4" />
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

      <div className="w-full h-44 bg-white rounded-xl border border-slate-200 overflow-hidden relative shadow-inner flex items-center justify-center p-1">
        <svg viewBox="0 0 540 180" className="w-full h-full">
          <rect width="540" height="180" fill="#f8fafc" />
          <line x1="20" y1="165" x2="520" y2="135" stroke="#94a3b8" strokeWidth="2" strokeDasharray="4,4" />
          <text x="70" y="175" className="fill-slate-600 font-bold text-[9px] uppercase">{t.roof}</text>
          <g transform="translate(30, 140) rotate(-14)">
            <rect x="0" y="0" width="480" height="42" fill="#0f172a" rx="3" />
            <line x1="0" y1="0" x2="0" y2="42" stroke="#f59e0b" strokeWidth="3" />
            <rect x="6" y="5" width="55" height="32" fill="#ea580c" rx="2" />
            <text x="33" y="24" textAnchor="middle" className="fill-white font-black text-[8px]">{t.tovex}</text>
            <rect x="65" y="4" width="220" height="34" fill="#f59e0b" opacity="0.9" />
            <text x="175" y="23" textAnchor="middle" className="fill-slate-950 font-black text-[9px] uppercase tracking-wider">{t.anfo}</text>
            <rect x="290" y="4" width="180" height="34" fill="#78350f" stroke="#b45309" strokeWidth="1" />
            <line x1="335" y1="4" x2="335" y2="38" stroke="#92400e" strokeWidth="1.5" strokeDasharray="3,2" />
            <line x1="380" y1="4" x2="380" y2="38" stroke="#92400e" strokeWidth="1.5" strokeDasharray="3,2" />
            <line x1="425" y1="4" x2="425" y2="38" stroke="#92400e" strokeWidth="1.5" strokeDasharray="3,2" />
            <text x="380" y="23" textAnchor="middle" className="fill-amber-200 font-black text-[8.5px] uppercase">{t.clay}</text>
            <path d="M 33 21 Q 250 8 475 8" fill="none" stroke="#facc15" strokeWidth="2.5" />
            <rect x="475" y="10" width="80" height="22" fill="#d97706" rx="2" stroke="#78350f" strokeWidth="1" />
            <line x1="475" y1="21" x2="555" y2="21" stroke="#92400e" strokeWidth="1" strokeDasharray="4,2" />
          </g>
          <g>
            <rect x="270" y="8" width="250" height="38" rx="6" fill="#ffffff" stroke="#10b981" strokeWidth="1.5" />
            <text x="395" y="23" textAnchor="middle" className="fill-emerald-900 font-black text-[9px] uppercase">{t.nonelOk}</text>
            <text x="395" y="36" textAnchor="middle" className="fill-slate-600 font-medium text-[8px]">{t.nonelSub}</text>
          </g>
          <g>
            <rect x="360" y="80" width="165" height="34" rx="6" fill="#ffffff" stroke="#d97706" strokeWidth="1.5" />
            <text x="442" y="94" textAnchor="middle" className="fill-amber-950 font-black text-[8.5px] uppercase">{t.fouloir}</text>
            <text x="442" y="105" textAnchor="middle" className="fill-slate-600 font-medium text-[7.5px]">{t.fouloirSub}</text>
          </g>
        </svg>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-2.5 space-y-1">
          <div className="flex items-center gap-1.5 text-amber-950 font-black text-[10.5px]">
            <CheckCircle2 className="w-3.5 h-3.5 text-amber-600" />
            <span>{t.r1Title}</span>
          </div>
          <p className="text-[10px] text-slate-700 leading-tight">{t.r1Text}</p>
        </div>
        <div className="bg-rose-50 border border-rose-300 rounded-xl p-2.5 space-y-1">
          <div className="flex items-center gap-1.5 text-rose-950 font-black text-[10.5px]">
            <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
            <span>{t.r2Title}</span>
          </div>
          <p className="text-[10px] text-slate-700 leading-tight">{t.r2Text}</p>
        </div>
        <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-2.5 space-y-1">
          <div className="flex items-center gap-1.5 text-emerald-950 font-black text-[10.5px]">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>{t.r3Title}</span>
          </div>
          <p className="text-[10px] text-slate-700 leading-tight">{t.r3Text}</p>
        </div>
      </div>
    </div>
  );
};
