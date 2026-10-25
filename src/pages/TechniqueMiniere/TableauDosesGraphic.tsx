import React from 'react';
import { Table, Flame, CheckCircle2, ShieldAlert } from 'lucide-react';

interface TableauDosesGraphicProps {
  lang?: 'fr' | 'ar';
}

const TEXT = {
  fr: {
    title: 'Guide Rapide des Doses d\'Explosif par Trou (Front 1,70 m)',
    subtitle: 'Tableau pratique pour le boutefeu : Doses TOVEX, colonne ANFO et longueur d\'argile',
    badge: 'Zéro Gâchis',
    colZone: 'Zone du Front', colAmorce: 'Amorce TOVEX (Fond)', colAnfo: 'Colonne ANFO', colBourrage: 'Bourrage Argile', colRegle: 'Règle Clé',
    rowBouchon: 'Bouchon (D0)', bouchonCart: '2 Cartouches (200g)', bouchonAnfo: '1,15-1,20 m (Dense)', bouchonBourrage: '50 à 55 cm', bouchonRegle: 'Double dose pour broyer le cœur',
    rowReins: 'Reins (G1 à G4)', reinsCart: '1 Cartouche (100g)', reinsAnfo: '1,10 m (Normal)', reinsBourrage: '60 cm', reinsRegle: 'Pousse la roche vers le vide',
    rowVoute: 'Voûte & Murs', vouteCart: '1 Cartouche (100g)', vouteAnfo: '0,95 m (Allégé)', vouteBourrage: '75 cm', vouteRegle: 'Préserve le toit (pas d\'éboulement)',
    rowRadier: 'Radier (Sol)', radierCart: '1 Cartouche (100g)', radierAnfo: '1,10 m (Bien tassé)', radierBourrage: '60 cm', radierRegle: 'Plonger de 3° à 5° vers le bas',
    resultLabel: 'Résultat Boutefeu :',
    resultText: 'Bon dosage + Bourrage bien tassé = 100% de la volée arrachée net et zéro gaspillage d\'explosif !'
  },
  ar: {
    title: 'دليل سريع لجرعات المتفجرات لكل ثقب (جبهة 1.70م)',
    subtitle: 'جدول عملي للمفجّر (Boutefeu): جرعات TOVEX، عمود الأنفو، وطول الطين',
    badge: 'صفر هدر',
    colZone: 'منطقة الجبهة', colAmorce: 'تلقيم TOVEX (القعر)', colAnfo: 'عمود الأنفو', colBourrage: 'حشو الطين', colRegle: 'القاعدة الأساسية',
    rowBouchon: 'البوشون (D0)', bouchonCart: 'خرطوشتان (200غ)', bouchonAnfo: '1.15-1.20 م (كثيف)', bouchonBourrage: '50-55 سم', bouchonRegle: 'جرعة مضاعفة لسحق القلب',
    rowReins: 'الجوانب (من G1 إلى G4)', reinsCart: 'خرطوشة واحدة (100غ)', reinsAnfo: '1.10 م (عادي)', reinsBourrage: '60 سم', reinsRegle: 'يدفع الصخر نحو الفراغ',
    rowVoute: 'السقف والجدران', vouteCart: 'خرطوشة واحدة (100غ)', vouteAnfo: '0.95 م (مخفف)', vouteBourrage: '75 سم', vouteRegle: 'يحافظ على السقف (دون انهيار)',
    rowRadier: 'الأرضية (Radier)', radierCart: 'خرطوشة واحدة (100غ)', radierAnfo: '1.10 م (جيد الدك)', radierBourrage: '60 سم', radierRegle: 'الميلان من 3° إلى 5° نحو الأسفل',
    resultLabel: 'نتيجة المفجّر (Boutefeu):',
    resultText: 'جرعة صحيحة + حشو جيد الدك = 100% من الوجبة مستخرجة صافية وصفر هدر للمتفجرات!'
  }
};

export const TableauDosesGraphic: React.FC<TableauDosesGraphicProps> = ({ lang = 'fr' }) => {
  const t = TEXT[lang];
  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  return (
    <div className="bg-white border-2 border-slate-300 rounded-2xl p-4 shadow-xl space-y-3 font-sans" dir={dir}>
      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
        <div className="flex items-center gap-2">
          <div className="bg-amber-100 text-amber-800 p-1.5 rounded-lg">
            <Flame className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-black uppercase text-slate-900 tracking-wider">{t.title}</h4>
            <p className="text-[10px] text-slate-600 font-medium">{t.subtitle}</p>
          </div>
        </div>
        <span className="text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded border border-emerald-300">
          {t.badge}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="bg-slate-100 border-b border-slate-300 text-slate-800 text-[10px] font-black uppercase">
              <th className="p-2">{t.colZone}</th>
              <th className="p-2">{t.colAmorce}</th>
              <th className="p-2">{t.colAnfo}</th>
              <th className="p-2">{t.colBourrage}</th>
              <th className="p-2">{t.colRegle}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-[10.5px]">
            <tr className="bg-rose-50/50 hover:bg-rose-50">
              <td className="p-2 font-black text-rose-900 flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-600"></span>
                {t.rowBouchon}
              </td>
              <td className="p-2 font-bold text-rose-700">{t.bouchonCart}</td>
              <td className="p-2 font-medium text-slate-800">{t.bouchonAnfo}</td>
              <td className="p-2 font-bold text-slate-900">{t.bouchonBourrage}</td>
              <td className="p-2 text-slate-600">{t.bouchonRegle}</td>
            </tr>
            <tr className="bg-amber-50/50 hover:bg-amber-50">
              <td className="p-2 font-black text-amber-900 flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
                {t.rowReins}
              </td>
              <td className="p-2 font-bold text-amber-700">{t.reinsCart}</td>
              <td className="p-2 font-medium text-slate-800">{t.reinsAnfo}</td>
              <td className="p-2 font-bold text-slate-900">{t.reinsBourrage}</td>
              <td className="p-2 text-slate-600">{t.reinsRegle}</td>
            </tr>
            <tr className="bg-blue-50/50 hover:bg-blue-50">
              <td className="p-2 font-black text-blue-900 flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-500"></span>
                {t.rowVoute}
              </td>
              <td className="p-2 font-bold text-blue-700">{t.vouteCart}</td>
              <td className="p-2 font-medium text-slate-800">{t.vouteAnfo}</td>
              <td className="p-2 font-bold text-slate-900">{t.vouteBourrage}</td>
              <td className="p-2 text-slate-600">{t.vouteRegle}</td>
            </tr>
            <tr className="bg-emerald-50/50 hover:bg-emerald-50">
              <td className="p-2 font-black text-emerald-900 flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600"></span>
                {t.rowRadier}
              </td>
              <td className="p-2 font-bold text-emerald-700">{t.radierCart}</td>
              <td className="p-2 font-medium text-slate-800">{t.radierAnfo}</td>
              <td className="p-2 font-bold text-slate-900">{t.radierBourrage}</td>
              <td className="p-2 text-slate-600">{t.radierRegle}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-2 flex items-center justify-between text-xs">
        <span className="font-black text-emerald-950 uppercase text-[9.5px]">{t.resultLabel}</span>
        <span className="font-bold text-emerald-900 text-[10.5px]">{t.resultText}</span>
      </div>
    </div>
  );
};
