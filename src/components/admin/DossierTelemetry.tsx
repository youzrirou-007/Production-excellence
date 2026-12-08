import React, { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, orderBy, query, limit } from 'firebase/firestore';
import {
  Activity, Smartphone, Monitor, Tablet, Clock, Eye, Download, FileText, FileSpreadsheet, MousePointerClick,
  Search, ZoomIn, ChevronDown, LogIn, LogOut, EyeOff, Radio, FileDown, Layers, AlertTriangle,
} from 'lucide-react';
import { db } from '../../lib/firebase';
import {
  buildReport, formatDuration, describeDevice, type TelemetryBatch, type SessionReport, type DocReport, type DeviceReport,
} from '../../lib/dossierTelemetry';

// Onglet « Télémétrie » (super-administrateur seul) : ce que les visiteurs du dossier public
// /hydrosmi-8-december/ ont vu, lu et téléchargé. Données : collection « dossier_telemetry ».

const DOSSIER_URL = 'https://production-hydromines.web.app/hydrosmi-8-december/';
const GOLD = '#B8862B';

const fmtDay = (t: number) => { const x = new Date(t).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }); return x.charAt(0).toUpperCase() + x.slice(1); };
const fmtTime = (t: number) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const fmtShort = (t: number) => new Date(t).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

function since(t: number): string {
  if (!t) return '—';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'à l’instant';
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `il y a ${h} h`;
  return fmtShort(t);
}

function DeviceIcon({ type, className }: { type?: string; className?: string }) {
  if (type === 'téléphone') return <Smartphone className={className} />;
  if (type === 'tablette') return <Tablet className={className} />;
  return <Monitor className={className} />;
}

const LINE_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  login: LogIn, logout: LogOut, eye: Eye, file: Layers, page: FileText, zoom: ZoomIn, sheet: FileSpreadsheet,
  search: Search, download: Download, click: MousePointerClick, scroll: ChevronDown, hide: EyeOff, show: Eye, error: AlertTriangle,
};

function toBatch(id: string, d: any): TelemetryBatch | null {
  if (!d || !Array.isArray(d.events) || typeof d.sid !== 'string') return null;
  return {
    id, dossier: d.dossier || '', sid: d.sid, did: d.did || 'inconnu', internal: !!d.internal, page: d.page === 'voir' ? 'voir' : 'index',
    doc: d.doc || '', seq: Number(d.seq) || 0, dev: d.dev || {}, ref: d.ref || '', clientAt: Number(d.clientAt) || 0,
    receivedAt: d.receivedAt?.toMillis ? d.receivedAt.toMillis() : null,
    events: d.events
      .filter((e: any) => e && typeof e.t === 'number' && typeof e.k === 'string')
      .map((e: any) => ({ t: e.t, k: e.k, d: String(e.d ?? ''), n: Number(e.n) || 0 })),
  };
}

export const DossierTelemetry: React.FC = () => {
  const [batches, setBatches] = useState<TelemetryBatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [includeInternal, setIncludeInternal] = useState(false);
  const [openSid, setOpenSid] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const q = query(collection(db, 'dossier_telemetry'), orderBy('receivedAt', 'desc'), limit(4000));
    return onSnapshot(q, (snap) => {
      const list: TelemetryBatch[] = [];
      snap.forEach((doc) => { const b = toBatch(doc.id, doc.data()); if (b) list.push(b); });
      setBatches(list); setLoading(false); setError('');
    }, (err) => { setError(err?.code === 'permission-denied' ? 'Accès refusé : cet onglet est réservé au super-administrateur.' : 'Lecture impossible pour le moment.'); setLoading(false); });
  }, []);

  const report = useMemo(() => buildReport(batches, includeInternal), [batches, includeInternal]);
  const { totals } = report;
  const activeDocs = report.docs.filter(d => d.opens || d.downloads).sort((a, b) => b.activeMs - a.activeMs || b.opens - a.opens);
  const quietDocs = report.docs.filter(d => !d.opens && !d.downloads);

  const exportExcel = async () => {
    setExporting(true);
    try {
      const ExcelJS = (await import('exceljs')).default;
      const wb = new ExcelJS.Workbook();
      wb.creator = 'HYDROSMI';
      const head = (ws: any) => {
        const r = ws.getRow(1);
        r.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        r.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0E2A38' } };
        r.alignment = { vertical: 'middle' }; r.height = 22;
        ws.views = [{ state: 'frozen', ySplit: 1 }];
      };
      const v = wb.addWorksheet('Visites');
      v.columns = [
        { header: 'Date', key: 'date', width: 26 }, { header: 'Entrée', key: 'in', width: 11 }, { header: 'Sortie', key: 'out', width: 11 },
        { header: 'Lecture active', key: 'active', width: 15 }, { header: 'Appareil', key: 'dev', width: 12 }, { header: 'Description', key: 'desc', width: 34 },
        { header: 'Provenance', key: 'src', width: 28 }, { header: 'Aperçus ouverts', key: 'opened', width: 60 }, { header: 'Téléchargements', key: 'dl', width: 60 },
        { header: 'Interne', key: 'int', width: 9 },
      ];
      report.sessions.forEach(s => v.addRow({
        date: fmtDay(s.start), in: fmtTime(s.start), out: fmtTime(s.end), active: formatDuration(s.activeMs), dev: s.deviceLabel,
        desc: describeDevice(s.device), src: s.source,
        opened: s.opened.map(id => report.docs.find(d => d.entry.id === id)?.entry.title || id).join(' · '),
        dl: s.downloads.map(id => report.docs.find(d => d.entry.id === id)?.entry.title || id).join(' · '), int: s.internal ? 'oui' : '',
      }));
      head(v);
      const d = wb.addWorksheet('Documents');
      d.columns = [
        { header: 'Document', key: 't', width: 50 }, { header: 'Type', key: 'ty', width: 8 }, { header: 'Aperçus', key: 'o', width: 10 },
        { header: 'Téléchargements', key: 'dl', width: 16 }, { header: 'Lecture active', key: 'a', width: 15 }, { header: 'Pages vues', key: 'p', width: 12 },
        { header: 'Pages les plus lues', key: 'top', width: 46 }, { header: 'Recherches', key: 'q', width: 30 }, { header: 'Dernière consultation', key: 'l', width: 22 },
      ];
      report.docs.forEach(r => d.addRow({
        t: r.entry.title, ty: r.entry.type === 'pdf' ? 'PDF' : 'Excel', o: r.opens, dl: r.downloads, a: r.activeMs ? formatDuration(r.activeMs) : '',
        p: r.entry.pages ? `${r.pagesSeen} / ${r.entry.pages}` : '', top: topPages(r, 5), q: r.searches.join(' · '),
        l: r.lastAt ? fmtShort(r.lastAt) : '',
      }));
      head(d);
      const j = wb.addWorksheet('Journal');
      j.columns = [{ header: 'Visite', key: 'v', width: 26 }, { header: 'Appareil', key: 'a', width: 12 }, { header: 'Heure', key: 'h', width: 11 }, { header: 'Action', key: 'x', width: 80 }];
      report.sessions.forEach(s => s.journal.forEach(l => j.addRow({ v: fmtDay(s.start), a: s.deviceLabel, h: fmtTime(l.t), x: l.text })));
      head(j);
      const buf = await wb.xlsx.writeBuffer();
      const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      const a = document.createElement('a'); a.href = url; a.download = `Telemetrie_dossier_HYDROSMI_${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    } finally { setExporting(false); }
  };

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 py-6 space-y-6">
      {/* En-tête */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="h-1 bg-gradient-to-r from-[#0E2A38] via-[#B8862B] to-[#ffd700]" />
        <div className="p-5 sm:p-6 flex flex-col md:flex-row md:items-center gap-4 justify-between">
          <div>
            <div className="text-[10px] font-black uppercase tracking-[0.22em]" style={{ color: GOLD }}>Dossier HYDROSMI · 8 décembre</div>
            <h2 className="text-xl sm:text-2xl font-black text-[#0E2A38] mt-1 leading-tight">Ce que les visiteurs ont vu, lu et téléchargé</h2>
            <a href={DOSSIER_URL} target="_blank" rel="noreferrer" className="text-[12px] text-slate-500 hover:text-[#8A6418] mt-1 inline-block">production-hydromines.web.app/hydrosmi-8-december</a>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2.5 py-1">
              <Radio className="w-3 h-3" /> En direct
            </span>
            <label className="inline-flex items-center gap-2 text-[11px] font-bold text-slate-600 bg-slate-50 border border-slate-200 rounded-full px-3 py-1.5 cursor-pointer select-none">
              <input type="checkbox" checked={includeInternal} onChange={e => setIncludeInternal(e.target.checked)} className="accent-[#B8862B]" />
              Inclure mes visites
            </label>
            <button onClick={exportExcel} disabled={exporting || !report.sessions.length}
              className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider rounded-xl px-3.5 py-2 text-slate-950 bg-gradient-to-r from-[#b8860b] to-[#ffd700] shadow-sm disabled:opacity-40 cursor-pointer">
              <FileDown className="w-3.5 h-3.5" /> {exporting ? 'Export…' : 'Exporter (Excel)'}
            </button>
          </div>
        </div>
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 text-red-800 text-[13px] font-semibold p-4">{error}</div>}
      {loading && <div className="py-16 text-center text-[11px] font-bold uppercase tracking-widest text-slate-400">Chargement de la télémétrie…</div>}

      {!loading && !error && (
        <>
          {/* Chiffres clés */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <Kpi icon={Activity} label="Visites" value={String(totals.visits)} />
            <Kpi icon={Monitor} label="Appareils" value={String(totals.devices)} />
            <Kpi icon={Clock} label="Lecture active" value={formatDuration(totals.activeMs)} />
            <Kpi icon={Eye} label="Aperçus ouverts" value={String(totals.opens)} />
            <Kpi icon={Download} label="Téléchargements" value={String(totals.downloads)} />
            <Kpi icon={Radio} label="Dernière activité" value={since(totals.lastAt)} small />
          </div>
          {!includeInternal && totals.internalHidden > 0 && (
            <p className="text-[11px] text-slate-500 -mt-3">{totals.internalHidden} visite{totals.internalHidden > 1 ? 's' : ''} de votre appareil masquée{totals.internalHidden > 1 ? 's' : ''}.</p>
          )}

          {!report.sessions.length ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <Activity className="w-8 h-8 mx-auto text-slate-300" />
              <p className="text-[14px] font-bold text-slate-700 mt-3">Aucune visite pour l’instant.</p>
              <p className="text-[12px] text-slate-500 mt-1 max-w-md mx-auto leading-relaxed">
                Ouvrez une fois le dossier avec <code className="bg-slate-100 px-1 rounded">?moi=1</code> à la fin de l’adresse :
                vos propres visites seront marquées « interne » et masquées de ces rapports.
              </p>
            </div>
          ) : (
            <>
              {/* Visites */}
              <Section title="Les visites" sub="La plus récente en premier · cliquez pour voir le parcours complet">
                <div className="space-y-2.5">
                  {report.sessions.map(s => (
                    <SessionCard key={s.sid} s={s} open={openSid === s.sid} onToggle={() => setOpenSid(openSid === s.sid ? null : s.sid)} />
                  ))}
                </div>
              </Section>

              {/* Documents */}
              <Section title="Les documents" sub="Classés par temps de lecture">
                <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                  {activeDocs.map((d, i) => <DocRow key={d.entry.id} d={d} first={i === 0} />)}
                  {!activeDocs.length && <div className="p-5 text-[13px] text-slate-500">Aucun document ouvert pour l’instant.</div>}
                </div>
                {quietDocs.length > 0 && (
                  <p className="text-[11.5px] text-slate-500 mt-2.5 leading-relaxed">
                    <b className="text-slate-600">Pas encore ouverts :</b> {quietDocs.map(d => d.entry.title).join(' · ')}
                  </p>
                )}
              </Section>

              {/* Appareils */}
              <Section title="Les appareils" sub="Un même appareil garde son numéro d’une visite à l’autre">
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {report.devices.map(d => <DeviceCard key={d.did} d={d} />)}
                </div>
              </Section>

              <p className="text-[11px] text-slate-400 leading-relaxed">
                Lecture active : temps passé avec l’onglet au premier plan (une absence de plus de 30 s n’est pas comptée).
                Aucune adresse IP ni aucun nom ne sont enregistrés.
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
};

function topPages(d: DocReport, n: number): string {
  return Object.entries(d.pageMs).sort((a, b) => b[1] - a[1]).slice(0, n)
    .map(([p, ms]) => `p. ${p} (${formatDuration(ms)})`).join(' · ');
}

const Kpi: React.FC<{ icon: React.ComponentType<{ className?: string }>; label: string; value: string; small?: boolean }> = ({ icon: Icon, label, value, small }) => (
  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
    <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-slate-500"><Icon className="w-3.5 h-3.5 text-[#B8862B]" />{label}</div>
    <div className={`mt-1.5 font-black text-[#0E2A38] tabular-nums leading-tight whitespace-nowrap ${small ? 'text-[15px]' : 'text-[22px]'}`}>{value}</div>
  </div>
);

const Section: React.FC<{ title: string; sub?: string; children: React.ReactNode }> = ({ title, sub, children }) => (
  <section>
    <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-3 border-b-2 border-[#0E2A38] pb-1.5 mb-3">
      <h3 className="text-[11px] font-black uppercase tracking-[0.2em] whitespace-nowrap" style={{ color: GOLD }}>{title}</h3>
      {sub && <span className="text-[11px] text-slate-500 sm:text-right">{sub}</span>}
    </div>
    {children}
  </section>
);

const SessionCard: React.FC<{ s: SessionReport; open: boolean; onToggle: () => void }> = ({ s, open, onToggle }) => {
  const uniqueOpened = [...new Set(s.opened)];
  return (
    <div className={`rounded-2xl border bg-white transition-shadow ${open ? 'border-[#B8862B]/50 shadow-md' : 'border-slate-200 shadow-xs hover:shadow-sm'}`}>
      <button onClick={onToggle} className="w-full text-left p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-3 cursor-pointer">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-10 h-10 rounded-xl bg-[#0E2A38] text-white flex items-center justify-center shrink-0">
            <DeviceIcon type={s.device.type} className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[14px] font-black text-[#0E2A38]">{fmtDay(s.start)} · {fmtTime(s.start).slice(0, 5)}</div>
            <div className="text-[12px] text-slate-500 sm:truncate">
              <b className="text-slate-700">{s.deviceLabel}</b> · {describeDevice(s.device)} · {s.source}
              {s.internal && <span className="ml-1.5 text-[10px] font-bold uppercase text-amber-700 bg-amber-50 border border-amber-200 rounded px-1">interne</span>}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap sm:justify-end">
          <Chip icon={Clock} text={formatDuration(s.activeMs)} strong />
          <Chip icon={Eye} text={`${uniqueOpened.length} aperçu${uniqueOpened.length > 1 ? 's' : ''}`} />
          <Chip icon={Download} text={`${s.downloads.length} téléch.`} />
          <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </div>
      </button>
      {open && (
        <div className="border-t border-slate-100 px-4 sm:px-5 py-4">
          <div className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400 mb-2">
            Parcours · de {fmtTime(s.start)} à {fmtTime(s.end)}
          </div>
          <ol className="relative border-l-2 border-[#E9DDC4] ml-2 space-y-2.5">
            {s.journal.map((l, i) => {
              const Icon = LINE_ICON[l.icon] || Activity;
              const strong = l.icon === 'download' || l.icon === 'eye';
              return (
                <li key={i} className="ml-4">
                  <span className={`absolute -left-[9px] w-4 h-4 rounded-full flex items-center justify-center ${strong ? 'bg-[#B8862B]' : 'bg-white border-2 border-[#E9DDC4]'}`}>
                    <Icon className={`w-2.5 h-2.5 ${strong ? 'text-white' : 'text-slate-500'}`} />
                  </span>
                  <span className="text-[11px] font-mono text-slate-400 mr-2 tabular-nums">{fmtTime(l.t)}</span>
                  <span className={`text-[13px] ${strong ? 'font-bold text-[#0E2A38]' : 'text-slate-700'}`}>{l.text}</span>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );
};

const Chip: React.FC<{ icon: React.ComponentType<{ className?: string }>; text: string; strong?: boolean }> = ({ icon: Icon, text, strong }) => (
  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold tabular-nums ${strong ? 'bg-[#FBF7EE] text-[#8A6418] border border-[#EDE2C8]' : 'bg-slate-50 text-slate-600 border border-slate-200'}`}>
    <Icon className="w-3 h-3" />{text}
  </span>
);

const DocRow: React.FC<{ d: DocReport; first: boolean }> = ({ d, first }) => {
  const Icon = d.entry.type === 'pdf' ? FileText : FileSpreadsheet;
  const pct = d.entry.pages ? Math.round(d.pagesSeen / d.entry.pages * 100) : 0;
  const tp = topPages(d, 3);
  return (
    <div className={`p-4 sm:px-5 flex flex-col md:flex-row md:items-center gap-3 ${first ? '' : 'border-t border-slate-100'}`}>
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <Icon className={`w-5 h-5 shrink-0 ${d.entry.type === 'pdf' ? 'text-red-700' : 'text-emerald-700'}`} />
        <div className="min-w-0">
          <div className="text-[13.5px] font-bold text-[#0E2A38] leading-snug">{d.entry.title}</div>
          <div className="text-[11.5px] text-slate-500 mt-0.5">
            {d.lastAt ? `Dernière consultation ${since(d.lastAt)}` : ''}
            {tp && <> · Plus lues : {tp}</>}
            {d.sheets.length > 0 && <> · Feuilles : {d.sheets.join(', ')}</>}
            {d.searches.length > 0 && <> · Recherches : « {d.searches.join(' », « ')} »</>}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2 flex-wrap md:justify-end">
        <Chip icon={Clock} text={d.activeMs ? formatDuration(d.activeMs) : '—'} strong />
        <Chip icon={Eye} text={String(d.opens)} />
        <Chip icon={Download} text={String(d.downloads)} />
        {d.entry.pages > 0 && (
          <span className="inline-flex items-center gap-2 text-[11px] font-bold text-slate-600 tabular-nums">
            <span className="w-16 h-1.5 rounded-full bg-slate-100 overflow-hidden"><span className="block h-full rounded-full" style={{ width: `${pct}%`, background: GOLD }} /></span>
            {d.pagesSeen}/{d.entry.pages} p.
          </span>
        )}
      </div>
    </div>
  );
};

const DeviceCard: React.FC<{ d: DeviceReport }> = ({ d }) => (
  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
    <div className="flex items-center gap-3">
      <div className="w-10 h-10 rounded-xl bg-[#FBF7EE] border border-[#EDE2C8] flex items-center justify-center">
        <DeviceIcon type={d.device.type} className="w-5 h-5 text-[#8A6418]" />
      </div>
      <div className="min-w-0">
        <div className="text-[14px] font-black text-[#0E2A38]">{d.label}{d.internal && <span className="ml-1.5 text-[10px] font-bold uppercase text-amber-700">interne</span>}</div>
        <div className="text-[12px] text-slate-500 truncate">{describeDevice(d.device)}</div>
      </div>
    </div>
    <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 mt-3 text-[11.5px]">
      <dt className="text-slate-400">Visites</dt><dd className="font-bold text-slate-700 tabular-nums">{d.visits}</dd>
      <dt className="text-slate-400">Lecture active</dt><dd className="font-bold text-slate-700 tabular-nums">{formatDuration(d.activeMs)}</dd>
      <dt className="text-slate-400">Première visite</dt><dd className="font-bold text-slate-700">{fmtShort(d.firstAt)}</dd>
      <dt className="text-slate-400">Dernière visite</dt><dd className="font-bold text-slate-700">{fmtShort(d.lastAt)}</dd>
      <dt className="text-slate-400">Écran</dt><dd className="font-bold text-slate-700 tabular-nums">{d.device.sw && d.device.sh ? `${d.device.sw} × ${d.device.sh}` : '—'}</dd>
      <dt className="text-slate-400">Langue · fuseau</dt><dd className="font-bold text-slate-700 truncate">{[d.device.lang, d.device.tz].filter(Boolean).join(' · ') || '—'}</dd>
    </dl>
  </div>
);
