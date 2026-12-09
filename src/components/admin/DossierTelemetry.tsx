import React, { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, orderBy, query, limit, doc as fsDoc, setDoc, arrayUnion, arrayRemove, serverTimestamp } from 'firebase/firestore';
import {
  Activity, Smartphone, Monitor, Tablet, Clock, Eye, Download, FileText, FileSpreadsheet, MousePointerClick,
  Search, ZoomIn, ChevronDown, LogIn, LogOut, EyeOff, Radio, FileDown, Layers, AlertTriangle, UserCheck, Undo2, X,
} from 'lucide-react';
import { db } from '../../lib/firebase';
import {
  buildReport, formatDuration, describeDevice, type TelemetryBatch, type SessionReport, type DocReport, type DeviceReport,
  type MineMarks, type Mark,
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

const MARK_LABEL: Record<Exclude<Mark, null>, string> = { auto: 'interne', device: 'mon appareil', visit: 'ma visite' };
const MarkBadge: React.FC<{ mark: Mark }> = ({ mark }) => mark ? (
  <span className="ml-1.5 text-[10px] font-bold uppercase text-amber-700 bg-amber-50 border border-amber-200 rounded px-1 whitespace-nowrap">{MARK_LABEL[mark]}</span>
) : null;
const MINE_DOC = () => fsDoc(db, 'dossier_telemetry_meta', 'mine');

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
  const [mine, setMine] = useState<MineMarks>({ sids: [], dids: [] });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ text: string; undo?: () => void; error?: boolean } | null>(null);

  useEffect(() => {
    const q = query(collection(db, 'dossier_telemetry'), orderBy('receivedAt', 'desc'), limit(4000));
    return onSnapshot(q, (snap) => {
      const list: TelemetryBatch[] = [];
      snap.forEach((doc) => { const b = toBatch(doc.id, doc.data()); if (b) list.push(b); });
      setBatches(list); setLoading(false); setError('');
    }, (err) => { setError(err?.code === 'permission-denied' ? 'Accès refusé : cet onglet est réservé au super-administrateur.' : 'Lecture impossible pour le moment.'); setLoading(false); });
  }, []);

  // Visites cochées « ce sont mes visites » : un seul document, lu en direct
  useEffect(() => onSnapshot(MINE_DOC(), (snap) => {
    const d = snap.data() as any;
    setMine({ sids: Array.isArray(d?.sids) ? d.sids : [], dids: Array.isArray(d?.dids) ? d.dids : [] });
  }, () => { /* sans le document, rien n'est masqué en plus */ }), []);

  const report = useMemo(() => buildReport(batches, includeInternal, mine), [batches, includeInternal, mine]);
  const shownSids = useMemo(() => new Set(report.sessions.map(s => s.sid)), [report.sessions]);
  const sel = report.sessions.filter(s => selected.has(s.sid));
  const selToMark = sel.filter(s => s.mark === null).map(s => s.sid);
  const selToUnmark = sel.filter(s => s.mark === 'visit').map(s => s.sid);
  const selOther = sel.filter(s => s.mark === 'auto' || s.mark === 'device').length;

  // Une sélection ne garde que les visites encore affichées
  useEffect(() => { setSelected(prev => { const n = new Set([...prev].filter(id => shownSids.has(id))); return n.size === prev.size ? prev : n; }); }, [shownSids]);

  const writeMine = async (field: 'sids' | 'dids', ids: string[], add: boolean) => {
    await setDoc(MINE_DOC(), { [field]: add ? arrayUnion(...ids) : arrayRemove(...ids), updatedAt: serverTimestamp() }, { merge: true });
  };
  const run = async (fn: () => Promise<void>, text: string, undo?: () => Promise<void>) => {
    setSaving(true);
    try {
      await fn();
      setNotice({ text, undo: undo ? () => { setNotice(null); run(undo, 'Annulé.'); } : undefined });
    } catch (e: any) {
      setNotice({ text: e?.code === 'permission-denied'
        ? 'Enregistrement refusé : publiez d’abord la nouvelle règle « dossier_telemetry_meta » dans la console Firestore.'
        : 'Enregistrement impossible pour le moment.', error: true });
    } finally { setSaving(false); }
  };
  const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? 's' : ''}`;
  const markSelected = () => {
    const ids = selToMark; if (!ids.length) return;
    setSelected(new Set());
    run(() => writeMine('sids', ids, true),
      includeInternal ? `${plural(ids.length, 'visite')} marquée${ids.length > 1 ? 's' : ''} comme les vôtres.` : `${plural(ids.length, 'visite')} masquée${ids.length > 1 ? 's' : ''} : marquée${ids.length > 1 ? 's' : ''} comme les vôtres.`,
      () => writeMine('sids', ids, false));
  };
  const unmarkSelected = () => {
    const ids = selToUnmark; if (!ids.length) return;
    setSelected(new Set());
    run(() => writeMine('sids', ids, false), `${plural(ids.length, 'visite')} remise${ids.length > 1 ? 's' : ''} dans les rapports.`, () => writeMine('sids', ids, true));
  };
  const toggleDevice = (d: DeviceReport) => {
    const add = d.mark !== 'device';
    run(() => writeMine('dids', [d.did], add),
      add ? `${d.label} marqué comme votre appareil : toutes ses visites sont masquées.` : `${d.label} n’est plus marqué comme votre appareil.`,
      () => writeMine('dids', [d.did], !add));
  };
  const toggleOne = (sid: string) => setSelected(prev => { const n = new Set(prev); n.has(sid) ? n.delete(sid) : n.add(sid); return n; });
  const allSelected = report.sessions.length > 0 && sel.length === report.sessions.length;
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
        { header: 'Marque', key: 'int', width: 14 },
      ];
      report.sessions.forEach(s => v.addRow({
        date: fmtDay(s.start), in: fmtTime(s.start), out: fmtTime(s.end), active: formatDuration(s.activeMs), dev: s.deviceLabel,
        desc: describeDevice(s.device), src: s.source,
        opened: s.opened.map(id => report.docs.find(d => d.entry.id === id)?.entry.title || id).join(' · '),
        dl: s.downloads.map(id => report.docs.find(d => d.entry.id === id)?.entry.title || id).join(' · '), int: s.mark ? MARK_LABEL[s.mark] : '',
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

      {(sel.length > 0 || notice) && (
        <div className="fixed inset-x-0 bottom-4 z-50 flex justify-center px-3 pointer-events-none">
          {sel.length > 0 ? (
            <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-2xl bg-[#0E2A38] text-white shadow-2xl ring-1 ring-[#B8862B]/40 px-2.5 sm:px-3 py-2.5 max-w-full">
              <span className="text-[12px] font-bold px-1.5 tabular-nums"><span className="sm:hidden">{sel.length} ✓</span><span className="hidden sm:inline">{plural(sel.length, 'visite')} sélectionnée{sel.length > 1 ? 's' : ''}</span></span>
              {selToMark.length > 0 && (
                <button onClick={markSelected} disabled={saving}
                  className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider rounded-xl px-3 py-2 text-slate-950 bg-gradient-to-r from-[#b8860b] to-[#ffd700] disabled:opacity-50 cursor-pointer">
                  <UserCheck className="w-3.5 h-3.5" /> Ce sont mes visites{selToMark.length !== sel.length ? ` (${selToMark.length})` : ''}
                </button>
              )}
              {selToUnmark.length > 0 && (
                <button onClick={unmarkSelected} disabled={saving}
                  className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider rounded-xl px-3 py-2 bg-white/10 hover:bg-white/15 disabled:opacity-50 cursor-pointer">
                  <Undo2 className="w-3.5 h-3.5" /> Ce ne sont pas les miennes{selToUnmark.length !== sel.length ? ` (${selToUnmark.length})` : ''}
                </button>
              )}
              {selOther > 0 && !selToMark.length && !selToUnmark.length && (
                <span className="text-[11px] text-white/70 px-1">Masquées par leur appareil : utilisez la carte de l’appareil.</span>
              )}
              <button onClick={() => setSelected(new Set())} aria-label="Annuler la sélection" className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
          ) : notice && (
            <div className={`pointer-events-auto flex items-center gap-3 rounded-2xl shadow-2xl px-4 py-2.5 text-[12px] font-semibold ${notice.error ? 'bg-red-700 text-white' : 'bg-[#0E2A38] text-white ring-1 ring-[#B8862B]/40'}`}>
              <span>{notice.text}</span>
              {notice.undo && <button onClick={notice.undo} className="text-[#E9C77F] font-black uppercase text-[11px] tracking-wider hover:underline cursor-pointer">Annuler</button>}
              <button onClick={() => setNotice(null)} aria-label="Fermer" className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"><X className="w-3.5 h-3.5" /></button>
            </div>
          )}
        </div>
      )}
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
            <p className="text-[11px] text-slate-500 -mt-3">{plural(totals.internalHidden, 'visite')} à vous masquée{totals.internalHidden > 1 ? 's' : ''} · cochez « Inclure mes visites » pour les revoir.</p>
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
              <Section title="Les visites" sub="La plus récente en premier · cliquez pour voir le parcours · cochez vos propres visites pour les masquer">
                <label className="inline-flex items-center gap-2 text-[11px] font-bold text-slate-500 mb-2.5 cursor-pointer select-none">
                  <input type="checkbox" className="w-4 h-4 accent-[#B8862B] cursor-pointer" checked={allSelected}
                    onChange={() => setSelected(allSelected ? new Set() : new Set(report.sessions.map(s => s.sid)))} />
                  Tout sélectionner
                </label>
                <div className="space-y-2.5">
                  {report.sessions.map(s => (
                    <SessionCard key={s.sid} s={s} open={openSid === s.sid} onToggle={() => setOpenSid(openSid === s.sid ? null : s.sid)}
                      checked={selected.has(s.sid)} onCheck={() => toggleOne(s.sid)} />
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
                  {report.devices.map(d => <DeviceCard key={d.did} d={d} busy={saving} onToggleMine={() => toggleDevice(d)} />)}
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

const SessionCard: React.FC<{ s: SessionReport; open: boolean; onToggle: () => void; checked: boolean; onCheck: () => void }> = ({ s, open, onToggle, checked, onCheck }) => {
  const uniqueOpened = [...new Set(s.opened)];
  return (
    <div className={`rounded-2xl border transition-shadow ${checked ? 'bg-[#FFFBF2] border-[#B8862B] ring-1 ring-[#B8862B]/30' : open ? 'bg-white border-[#B8862B]/50 shadow-md' : 'bg-white border-slate-200 shadow-xs hover:shadow-sm'}`}>
      <div className="flex items-stretch">
      <label className="flex items-center pl-3.5 sm:pl-4 pr-0.5 cursor-pointer" title="Cocher si c’est votre visite">
        <input type="checkbox" checked={checked} onChange={onCheck} className="w-4 h-4 accent-[#B8862B] cursor-pointer" aria-label={`Sélectionner la visite du ${fmtDay(s.start)} à ${fmtTime(s.start).slice(0, 5)}`} />
      </label>
      <button onClick={onToggle} className="flex-1 min-w-0 text-left p-4 sm:p-5 pl-3 sm:pl-3 flex flex-col sm:flex-row sm:items-center gap-3 cursor-pointer">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-10 h-10 rounded-xl bg-[#0E2A38] text-white flex items-center justify-center shrink-0">
            <DeviceIcon type={s.device.type} className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[14px] font-black text-[#0E2A38]">{fmtDay(s.start)} · {fmtTime(s.start).slice(0, 5)}</div>
            <div className="text-[12px] text-slate-500 sm:truncate">
              <b className="text-slate-700">{s.deviceLabel}</b> · {describeDevice(s.device)} · {s.source}
              <MarkBadge mark={s.mark} />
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
      </div>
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

const DeviceCard: React.FC<{ d: DeviceReport; busy: boolean; onToggleMine: () => void }> = ({ d, busy, onToggleMine }) => (
  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-col">
    <div className="flex items-center gap-3">
      <div className="w-10 h-10 rounded-xl bg-[#FBF7EE] border border-[#EDE2C8] flex items-center justify-center">
        <DeviceIcon type={d.device.type} className="w-5 h-5 text-[#8A6418]" />
      </div>
      <div className="min-w-0">
        <div className="text-[14px] font-black text-[#0E2A38]">{d.label}<MarkBadge mark={d.mark} /></div>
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
    {d.mark === 'auto' ? (
      <p className="mt-3 pt-3 border-t border-slate-100 text-[11px] text-slate-400">Marqué automatiquement (ouvert avec ?moi=1).</p>
    ) : (
      <button onClick={onToggleMine} disabled={busy}
        className={`mt-3 pt-3 border-t border-slate-100 inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider disabled:opacity-50 cursor-pointer ${d.mark === 'device' ? 'text-slate-500 hover:text-slate-700' : 'text-[#8A6418] hover:text-[#B8862B]'}`}>
        {d.mark === 'device' ? <><Undo2 className="w-3.5 h-3.5" /> Ce n’est pas mon appareil</> : <><UserCheck className="w-3.5 h-3.5" /> C’est mon appareil</>}
      </button>
    )}
  </div>
);
