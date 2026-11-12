import React from 'react';
import { LayoutGrid, Target, Sparkles, Shield, ArrowDown } from 'lucide-react';

interface FamillesTrousGraphicProps {
  lang?: 'fr' | 'ar';
}

const TEXT = {
  fr: {
    title: 'Les 4 Familles de Trous du Gabarit (Code Couleur Terrain)',
    subtitle: 'Chaque zone a un rôle précis : créer le vide, élargir, profiler ou caler le sol',
    badge: 'Repère Visuel',
    f1Name: '1. Bouchon Brûlé',
    f1Badge: 'D0 (0 ms) • 6 chargés (2 TOVEX 200g) + 3 vides',
    f1RoleLabel: 'Rôle Critique :',
    f1RoleText: 'Pulvériser et découper la fenêtre libre centrale de 60×60 cm pour permettre le déconfinement de toute la volée.',
    f2Name: '2. Reins & Abattage',
    f2Badge: 'G1 à G4 (+25 à +100 ms) • 16 trous d\'expansion',
    f2RoleLabel: 'Rôle d\'Expansion :',
    f2RoleText: 'Élargir progressivement la cavité vers la fenêtre ouverte en 4 prismes successifs (1 TOVEX + 0,79 m ANFO).',
    f3Name: '3. Profilage & Voûte',
    f3Badge: 'D5 & D6 (Derniers Délais) • 6 parements + 3 voûte',
    f3RoleLabel: 'Rôle Géotechnique :',
    f3RoleText: 'Découper un contour lisse et auto-portant sans hors-profil ni ébranlement du massif encaissant.',
    f4Name: '4. Radier (Sole de Roulage)',
    f4Badge: 'D5 (Piqué 3°-5°) • 4 trous de sole inclinés',
    f4RoleLabel: 'Rôle de Nivellement :',
    f4RoleText: 'Forage piqué vers le bas pour soulever le marinage et garantir un radier plan sans buttes pour les chargeuses.'
  },
  ar: {
    title: 'العائلات الأربع لثقوب النموذج (Gabarit) (ترميز الألوان الميداني)',
    subtitle: 'لكل منطقة دور محدد: خلق الفراغ، التوسيع، التشكيل، أو تثبيت الأرضية',
    badge: 'علامة بصرية',
    f1Name: '1. البوشون المحروق',
    f1Badge: 'D0 (0 مللي ثانية) • 6 معبأة (2 TOVEX 200غ) + 3 فارغة',
    f1RoleLabel: 'الدور الحاسم:',
    f1RoleText: 'سحق وقطع النافذة الحرة المركزية 60×60 سم للسماح بفك حصر الوجبة بأكملها.',
    f2Name: '2. الجوانب والتفجير',
    f2Badge: 'من G1 إلى G4 (+25 إلى +100 مللي ثانية) • 16 ثقب توسع',
    f2RoleLabel: 'دور التوسع:',
    f2RoleText: 'توسيع التجويف تدريجياً نحو النافذة المفتوحة عبر 4 منشورات (Prismes) متتالية (TOVEX واحد + 0.79م أنفو).',
    f3Name: '3. التشكيل والسقف',
    f3Badge: 'D5 وD6 (آخر التأخيرات) • 6 جوانب + 3 سقف',
    f3RoleLabel: 'الدور الجيوتقني:',
    f3RoleText: 'قطع محيط أملس وذاتي الدعم دون تجاوز للمقطع أو زعزعة للكتلة الصخرية المحيطة.',
    f4Name: '4. الأرضية (أرضية السير)',
    f4Badge: 'D5 (ميلان 3°-5°) • 4 ثقوب أرضية مائلة',
    f4RoleLabel: 'دور التسوية:',
    f4RoleText: 'حفر مائل نحو الأسفل لرفع مخلفات الشحن (Marinage) وضمان أرضية مستوية دون نتوءات لعبور الشاحنات.'
  }
};

export const FamillesTrousGraphic: React.FC<FamillesTrousGraphicProps> = ({ lang = 'fr' }) => {
  const t = TEXT[lang];
  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  return (
    <div className="bg-white border-2 border-slate-300 rounded-2xl p-4 shadow-xl space-y-3 font-sans" dir={dir}>
      {/* En-tête de la carte */}
      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
        <div className="flex items-center gap-2">
          <div className="bg-indigo-100 text-indigo-800 p-1.5 rounded-lg">
            <LayoutGrid className="w-4 h-4" />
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
        <span className="text-[10px] font-black uppercase tracking-wider bg-slate-100 text-slate-800 px-2 py-0.5 rounded border border-slate-300">
          {t.badge}
        </span>
      </div>

      {/* 4 Cartes Familles en Disposition Verticale (1 Ligne par Famille) */}
      <div className="flex flex-col gap-2.5">
        {/* 1. LE BOUCHON (ROUGE) */}
        <div className="bg-rose-50/90 border-2 border-rose-400 rounded-xl p-3 space-y-1.5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase text-rose-950 flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-rose-600 inline-block shadow-sm"></span>
              {t.f1Name}
            </span>
            <span className="text-[9.5px] font-mono font-black bg-rose-600 text-white px-2 py-0.5 rounded shadow-xs">
              {t.f1Badge}
            </span>
          </div>
          <p className="text-[10.5px] text-slate-700 font-medium leading-relaxed bg-white/85 p-2 rounded-lg border border-rose-200/60">
            <strong>{t.f1RoleLabel}</strong> {t.f1RoleText}
          </p>
        </div>

        {/* 2. LES REINS / ABATTAGE (ORANGE/AMBRE) */}
        <div className="bg-amber-50/90 border-2 border-amber-400 rounded-xl p-3 space-y-1.5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase text-amber-950 flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-amber-500 inline-block shadow-sm"></span>
              {t.f2Name}
            </span>
            <span className="text-[9.5px] font-mono font-black bg-amber-600 text-white px-2 py-0.5 rounded shadow-xs">
              {t.f2Badge}
            </span>
          </div>
          <p className="text-[10.5px] text-slate-700 font-medium leading-relaxed bg-white/85 p-2 rounded-lg border border-amber-200/60">
            <strong>{t.f2RoleLabel}</strong> {t.f2RoleText}
          </p>
        </div>

        {/* 3. LE CONTOUR / VOÛTE (BLEU) */}
        <div className="bg-blue-50/90 border-2 border-blue-400 rounded-xl p-3 space-y-1.5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase text-blue-950 flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-blue-500 inline-block shadow-sm"></span>
              {t.f3Name}
            </span>
            <span className="text-[9.5px] font-mono font-black bg-blue-600 text-white px-2 py-0.5 rounded shadow-xs">
              {t.f3Badge}
            </span>
          </div>
          <p className="text-[10.5px] text-slate-700 font-medium leading-relaxed bg-white/85 p-2 rounded-lg border border-blue-200/60">
            <strong>{t.f3RoleLabel}</strong> {t.f3RoleText}
          </p>
        </div>

        {/* 4. LE RADIER (VERT ÉMERAUDE) */}
        <div className="bg-emerald-50/90 border-2 border-emerald-400 rounded-xl p-3 space-y-1.5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase text-emerald-950 flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-emerald-600 inline-block shadow-sm"></span>
              {t.f4Name}
            </span>
            <span className="text-[9.5px] font-mono font-black bg-emerald-600 text-white px-2 py-0.5 rounded shadow-xs">
              {t.f4Badge}
            </span>
          </div>
          <p className="text-[10.5px] text-slate-700 font-medium leading-relaxed bg-white/85 p-2 rounded-lg border border-emerald-200/60">
            <strong>{t.f4RoleLabel}</strong> {t.f4RoleText}
          </p>
        </div>
      </div>
    </div>
  );
};
