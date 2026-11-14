import React from 'react';
import {
  POSTES, POSTE_HOURS, plural, contrePuitsSitesOf, engineOptionsFor, getRoleLabel, isBureMember, isContrePuitsMember, resolveContrePuitsSite,
  type Board, type CellData, type ParcCell, type PersonLite, type Poste, type RotationConfig, type RotationSector, type WeekPlan,
} from '../lib/rotation';

/**
 * Tableau officiel à l'écran : secteurs (Imiter 1 / Imiter 2 / Imiter Est) puis Parc Hydromines.
 * Tout le monde y est affiché (jamais de limite à 4 ouvriers) et l'on choisit directement :
 * l'engin de chaque conducteur, le pompiste de chaque point de pompage, le poste et l'emplacement des équipes spéciales.
 */

interface Props {
  board: Board;
  people: PersonLite[];
  plan: WeekPlan;
  config: RotationConfig;
  /** Vue lecture seule (semaine en cours). */
  readOnly: boolean;
  /** Rotation validée : on ne déplace plus les postes (donc plus les équipes spéciales). */
  postsLocked: boolean;
  onEngine: (personId: string, engine: string) => void;
  onPump: (pointId: string, pompisteId: string, cellPompisteIds: string[]) => void;
  onExtractionPost: (post: Poste) => void;
  onContrePuitsPost: (post: Poste) => void;
  onContrePuitsSite: (siteId: string) => void;
}

const SECTOR_STYLE: Record<RotationSector, { band: string; text: string; border: string }> = {
  'Imiter 1': { band: 'bg-sky-50', text: 'text-sky-800', border: 'border-sky-200' },
  'Imiter 2': { band: 'bg-violet-50', text: 'text-violet-800', border: 'border-violet-200' },
  'Imiter Est': { band: 'bg-teal-50', text: 'text-teal-800', border: 'border-teal-200' },
};

const selectCls = 'bg-white border border-slate-300 rounded-md px-1.5 py-1 text-xs font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-sky-600 cursor-pointer max-w-full disabled:bg-slate-100 disabled:cursor-not-allowed';

const Person: React.FC<{ p: PersonLite; role?: boolean }> = ({ p, role }) => (
  <span className="leading-snug">
    <span className="font-extrabold text-slate-900 uppercase">{p.nom || '—'}</span>{' '}
    <span className="font-semibold text-slate-700">{p.prenom}</span>
    {p.matricule && <span className="text-slate-400 font-mono text-[10px]">{' '}({p.matricule})</span>}
    {role && <span className="text-slate-500 text-[10px]"> · {getRoleLabel(p.fonction)}</span>}
  </span>
);

const Todo: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="inline-block bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold px-1.5 py-0.5 rounded">{children}</span>
);

const Dash: React.FC = () => <span className="text-slate-300 font-extrabold">—</span>;

const PosteCell: React.FC<{ post: Poste; count?: number }> = ({ post, count }) => (
  <td className="px-3 py-3 text-center align-middle whitespace-nowrap bg-slate-50 border-r border-slate-200">
    <div className="text-xs font-black text-slate-900 uppercase tracking-wide">{post}</div>
    <div className="text-[10px] text-slate-500 font-bold">{POSTE_HOURS[post]}</div>
    {count !== undefined && <div className="text-[10px] text-slate-400 font-mono font-bold mt-0.5">{plural(count, 'personne')}</div>}
  </td>
);

/* ───────── Équipes spéciales (poste et emplacement de la semaine) ───────── */

const TeamsPanel: React.FC<Props> = ({ people, plan, config, readOnly, postsLocked, onExtractionPost, onContrePuitsPost, onContrePuitsSite }) => {
  const bureCount = people.filter(isBureMember).length;
  const cpCount = people.filter(isContrePuitsMember).length;
  const sites = contrePuitsSitesOf(config);
  const site = resolveContrePuitsSite(plan, config);
  const postSelect = (value: Poste, onChange: (p: Poste) => void, label: string) => (
    <select value={value} disabled={readOnly || postsLocked} onChange={e => onChange(e.target.value as Poste)} className={selectCls} aria-label={label}>
      {POSTES.map(po => (<option key={po} value={po}>{po}</option>))}
    </select>
  );
  return (
    <div className="border border-teal-200 bg-teal-50/40 rounded-xl px-4 py-3">
      <div className="text-xs font-black uppercase tracking-wider text-teal-900 mb-2">Équipes spéciales de la semaine</div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="bg-white border border-teal-100 rounded-lg p-3 space-y-1.5">
          <div className="text-[11px] font-black uppercase tracking-wide text-slate-800">Extraction — BURE N340 · Imiter Est</div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-600">
            <span>Poste :</span>
            {postSelect(plan.extractionPost, onExtractionPost, "Poste de l'équipe d'extraction BURE N340")}
            <span className="text-slate-400">{plural(bureCount, 'membre')} (treuillistes et ouvriers du secteur Imiter Est)</span>
          </div>
        </div>
        <div className="bg-white border border-teal-100 rounded-lg p-3 space-y-1.5">
          <div className="text-[11px] font-black uppercase tracking-wide text-slate-800">Pompage et extraction contre-puits</div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-600">
            <span>Poste :</span>
            {postSelect(plan.contrePuitsPost, onContrePuitsPost, "Poste de l'équipe contre-puits")}
            <span>Emplacement :</span>
            <select value={site.id} disabled={readOnly} onChange={e => onContrePuitsSite(e.target.value)} className={selectCls} aria-label="Emplacement de l'équipe contre-puits">
              {sites.map(s => (<option key={s.id} value={s.id}>{s.sector === 'Imiter Est' ? s.label : `${s.sector} · ${s.label}`}</option>))}
            </select>
            <span className="text-slate-400">{plural(cpCount, 'membre')} (treuillistes et ouvriers du secteur Imiter 2)</span>
          </div>
        </div>
      </div>
      {(postsLocked && !readOnly) && (
        <p className="text-[11px] text-slate-500 font-semibold mt-2">Rotation validée : les postes des équipes sont verrouillés, l'emplacement contre-puits reste modifiable.</p>
      )}
    </div>
  );
};

/* ───────── Secteur ───────── */

interface Col { key: string; title: string; sub?: string; min: string; render: (c: CellData, post: Poste) => React.ReactNode }

const SectorTable: React.FC<Props & { sector: RotationSector }> = (props) => {
  const { board, people, plan, config, readOnly, sector, onEngine, onPump } = props;
  const sb = board.sectors.find(s => s.sector === sector)!;
  const st = SECTOR_STYLE[sector];
  const th = 'px-3 py-2 text-left text-[10px] uppercase tracking-wider font-extrabold text-slate-600 border-r border-slate-200 last:border-r-0';
  const site = resolveContrePuitsSite(plan, config);
  const cells = POSTES.map(p => sb.cells[p]);
  const hasPump = cells.some(c => c.pompage.length > 0 || c.pompistesSansPoint.length > 0);
  const hasBure = sector === 'Imiter Est';
  const hasCp = site.sector === sector;
  const hasAutres = cells.some(c => c.autres.length > 0);

  const list = (l: PersonLite[]) => (l.length > 0 ? l.map(p => (<div key={p.id}><Person p={p} /></div>)) : <Dash />);

  const renderConducteurs = (c: CellData) => (
    <div className="space-y-1.5">
      {c.conducteurs.length === 0 && <span className="text-slate-400 italic">Aucun conducteur</span>}
      {c.conducteurs.map(({ person, engine }) => {
        const options = readOnly ? [] : engineOptionsFor(person, people, plan, config);
        const stale = !!engine && !options.includes(engine);
        return (
          <div key={person.id} className="flex flex-wrap items-center justify-between gap-1.5 border-b border-dotted border-slate-200 pb-1.5 last:border-b-0 last:pb-0">
            <Person p={person} />
            {readOnly ? (
              <span className="font-black text-slate-900 text-xs">{engine || <Todo>Engin à préciser</Todo>}</span>
            ) : (
              <select
                value={engine}
                onChange={e => onEngine(person.id, e.target.value)}
                className={`${selectCls} w-28 text-center uppercase ${stale ? 'border-rose-400 bg-rose-50 text-rose-800' : ''}`}
                aria-label={`Engin de ${person.nom} ${person.prenom}`}
              >
                <option value="">Pas d'engin</option>
                {stale && <option value={engine}>{engine} (à revoir)</option>}
                {options.map(e => (<option key={e} value={e}>{e}</option>))}
              </select>
            )}
          </div>
        );
      })}
    </div>
  );

  const renderPompage = (c: CellData) => {
    const pompistes = [...c.pompage.map(s => s.pompiste).filter((p): p is PersonLite => !!p), ...c.pompistesSansPoint];
    const ids = pompistes.map(p => p.id);
    if (c.pompage.length === 0 && c.pompistesSansPoint.length === 0) return <Dash />;
    return (
      <div className="space-y-1.5">
        {c.pompage.map(slot => (
          <div key={slot.point.id} className="bg-slate-50 border border-slate-200 rounded-md px-2 py-1">
            <div className="text-[10px] font-extrabold text-slate-500 uppercase">{slot.point.label}</div>
            {readOnly || pompistes.length <= 1 ? (
              slot.pompiste ? <Person p={slot.pompiste} /> : <Todo>À pourvoir</Todo>
            ) : (
              <select
                value={slot.pompiste?.id || ''}
                onChange={e => e.target.value && onPump(slot.point.id, e.target.value, ids)}
                className={selectCls}
                aria-label={`Pompiste du point ${slot.point.label}`}
              >
                {!slot.pompiste && <option value="">À pourvoir</option>}
                {pompistes.map(p => (<option key={p.id} value={p.id}>{p.nom} {p.prenom}</option>))}
              </select>
            )}
          </div>
        ))}
        {c.pompistesSansPoint.map(p => (
          <div key={p.id} className="text-[11px] text-rose-700"><span className="font-bold">Sans point : </span><Person p={p} /></div>
        ))}
      </div>
    );
  };

  const teamCell = (members: PersonLite[] | null, emptyHint: string) => {
    if (members === null) return <Dash />;
    if (members.length === 0) return <Todo>{emptyHint}</Todo>;
    return <div className="bg-teal-50/60 border border-teal-100 rounded-md p-2 space-y-0.5">{members.map(p => (<div key={p.id}><Person p={p} /></div>))}</div>;
  };

  const cols: Col[] = [
    { key: 'chef', title: 'Chef de poste', min: 'min-w-[150px]', render: c => (c.chefs.length > 0 ? c.chefs.map(ch => (<div key={ch.id}><Person p={ch} /></div>)) : <Todo>À pourvoir</Todo>) },
    { key: 'min', title: 'Mineurs', min: 'min-w-[190px]', render: c => list(c.mineurs) },
    { key: 'aid', title: 'Aides mineurs', min: 'min-w-[190px]', render: c => list(c.aides) },
    { key: 'cond', title: "Conducteurs d'engins", min: 'min-w-[240px]', render: renderConducteurs },
  ];
  if (hasPump) cols.push({ key: 'pump', title: 'Pompage', min: 'min-w-[170px]', render: renderPompage });
  if (hasBure) cols.push({ key: 'bure', title: "Équipe d'extraction", sub: 'BURE N340 · Imiter Est', min: 'min-w-[200px]', render: c => teamCell(c.bure, 'Aucun membre (Imiter Est)') });
  if (hasCp) cols.push({ key: 'cp', title: 'Pompage et extraction contre-puits', sub: site.label, min: 'min-w-[210px]', render: c => teamCell(c.contrePuits ? c.contrePuits.people : null, 'Aucun membre (Imiter 2)') });
  if (hasAutres) {
    cols.push({
      key: 'autres', title: 'Autres', min: 'min-w-[190px]',
      render: c => (c.autres.length > 0 ? c.autres.map(o => (<div key={o.id}><Person p={o} role /></div>)) : <Dash />),
    });
  }

  return (
    <div className={`border ${st.border} bg-white shadow-xs rounded-xl overflow-hidden`}>
      <div className={`px-4 py-2 ${st.band} border-b ${st.border}`}>
        <span className={`text-xs font-black uppercase tracking-wider ${st.text}`}>Secteur : {sector}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200">
              <th className={`${th} text-center w-24`}>Poste</th>
              {cols.map(c => (
                <th key={c.key} className={th}>
                  {c.title}
                  {c.sub && <div className="text-teal-700 normal-case tracking-normal font-bold">{c.sub}</div>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {POSTES.map(post => {
              const c = sb.cells[post];
              return (
                <tr key={post} className="align-top">
                  <PosteCell post={post} count={c.count} />
                  {cols.map(col => (
                    <td key={col.key} className={`px-3 py-2.5 border-r border-slate-200 last:border-r-0 ${col.min}`}>{col.render(c, post)}</td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ───────── Parc Hydromines ───────── */

const ParcTable: React.FC<{ board: Board }> = ({ board }) => {
  const th = 'px-3 py-2 text-left text-[10px] uppercase tracking-wider font-extrabold text-slate-600 border-r border-slate-200 last:border-r-0';
  const list = (l: PersonLite[], role = false) =>
    l.length === 0 ? <Dash /> : l.map(p => (<div key={p.id}><Person p={p} role={role} /></div>));
  return (
    <div className="border border-amber-200 bg-white shadow-xs rounded-xl overflow-hidden">
      <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-3 flex-wrap">
        <span className="text-xs font-black uppercase tracking-wider text-amber-900">Parc Hydromines (hors secteur)</span>
        <span className="text-[10px] font-bold text-amber-800">Mécaniciens, électriciens, chaudronniers, boutefeux et agents dont le secteur n'est pas Imiter 1, 2 ou Est</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200">
              <th className={`${th} text-center w-24`}>Poste</th>
              <th className={th}>Mécaniciens</th>
              <th className={th}>Électriciens</th>
              <th className={th}>Chaudronniers</th>
              <th className={th}>Boutefeux</th>
              <th className={th}>Autres (hors secteur)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {POSTES.map(post => {
              const c: ParcCell = board.parc[post];
              return (
                <tr key={post} className="align-top">
                  <PosteCell post={post} count={c.count} />
                  <td className="px-3 py-2.5 border-r border-slate-200 min-w-[150px]">{list(c.mecaniciens)}</td>
                  <td className="px-3 py-2.5 border-r border-slate-200 min-w-[150px]">{list(c.electriciens)}</td>
                  <td className="px-3 py-2.5 border-r border-slate-200 min-w-[150px]">{list(c.chaudronniers)}</td>
                  <td className="px-3 py-2.5 border-r border-slate-200 min-w-[150px]">{list(c.boutefeux)}</td>
                  <td className="px-3 py-2.5 min-w-[190px]">{list(c.autres, true)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const RotationBoardTables: React.FC<Props> = (props) => (
  <div className="space-y-5">
    <TeamsPanel {...props} />
    <SectorTable {...props} sector="Imiter 1" />
    <SectorTable {...props} sector="Imiter 2" />
    <SectorTable {...props} sector="Imiter Est" />
    <ParcTable board={props.board} />
    {props.board.sansPoste.length > 0 && (
      <div className="border border-slate-200 bg-slate-50 rounded-xl px-4 py-3 text-xs">
        <span className="font-black uppercase text-slate-600 tracking-wider">Sans poste cette semaine : </span>
        {props.board.sansPoste.map((p, i) => (<React.Fragment key={p.id}>{i > 0 ? ' · ' : ''}<Person p={p} role /></React.Fragment>))}
      </div>
    )}
  </div>
);
