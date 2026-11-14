import React, { useEffect, useRef, useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import logoImg from '../assets/images/excellence_logo.png';
import {
  aggregateBoulonnage,
  buildBoulonnageWorkbook,
  BoulonnageLine,
  ChantierInfoMap,
  LogoData,
} from '../lib/boulonnageReport';
import { serverNow } from '../lib/serverClock';
import { formatDateTimeFr } from '../lib/approvals';

/**
 * Bouton « Excel mensuel » de la page Boulonnage.
 * Le fichier contient exactement la période affichée à l'écran : dates, chantiers, boulons posés
 * (et grillage en m²). Aucun nom de mineur ni d'aide-mineur.
 */
interface Props {
  lines: BoulonnageLine[];
  chantierInfo: ChantierInfoMap;
  periodLine: string;
  periodShort: string;
  statusLine: string;
  provisional: boolean;
  unsealedDates: string[];
  fileLabel: string;       // ex. « Octobre 2026 » ou « Octobre 2026 (mois calendaire) »
  disabled?: boolean;
}

export const BoulonnageExcelButton: React.FC<Props> = ({
  lines,
  chantierInfo,
  periodLine,
  periodShort,
  statusLine,
  provisional,
  unsealedDates,
  fileLabel,
  disabled,
}) => {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);

  const flash = (text: string) => {
    setMessage(text);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMessage(null), 7000);
  };

  const exportToExcel = async () => {
    if (busy) return;
    const report = aggregateBoulonnage(lines, chantierInfo);
    if (report.detail.length === 0) {
      flash('Aucun boulon posé sur cette période : rien à exporter.');
      return;
    }
    setBusy(true);
    try {
      const ExcelJS = (await import('exceljs')).default;

      // Logo (même fichier que l'export de planification)
      let logo: LogoData | null = null;
      try {
        const response = await fetch(logoImg);
        if (response.ok) {
          const blob = await response.blob();
          const isJpeg = blob.type.includes('jpeg') || blob.type.includes('jpg');
          logo = { buffer: await blob.arrayBuffer(), extension: isJpeg ? 'jpeg' : 'png' };
        }
      } catch (e) {
        console.warn('Logo indisponible pour l\'export Excel :', e);
      }

      const workbook = buildBoulonnageWorkbook(
        ExcelJS,
        report,
        {
          periodLine,
          periodShort,
          statusLine,
          generatedLabel: formatDateTimeFr(serverNow()),
          provisional,
          unsealedDates,
        },
        logo
      );

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Hydromines - boulonnage ${fileLabel}.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (e) {
      console.error('Échec de l\'export Excel du boulonnage :', e);
      flash('Une erreur est survenue lors de la génération du fichier Excel.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={exportToExcel}
        disabled={disabled || busy}
        className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-extrabold px-4 py-2 rounded-xl text-[10px] uppercase tracking-wider flex items-center gap-2 transition-all shadow-sm active:translate-y-px cursor-pointer"
        title="Télécharger le rapport mensuel des boulons posés (Excel : dates, chantiers, nombre de boulons)"
      >
        <FileSpreadsheet className="w-4 h-4 text-white" />
        <span>{busy ? 'Génération…' : 'Télécharger l\'Excel'}</span>
      </button>
      {message && <span className="text-[10px] font-bold text-amber-700">{message}</span>}
    </div>
  );
};
