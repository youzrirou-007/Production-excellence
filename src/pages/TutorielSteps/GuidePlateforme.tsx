import React from 'react';
import { YIELD_THRESHOLDS } from '../../lib/yieldClassification';
import { toFixedFr } from '../../lib/formatNumber';
import { Calendar, ClipboardList, ShieldCheck, Unlock, AlertTriangle, RefreshCw, Mail, Lock, Compass, Info, CheckCircle2, Map as MapIcon, LifeBuoy, BookA, ArrowUpRight, Eye, Keyboard, Users } from 'lucide-react';

/** Ouvre une page de la plateforme (même événement que le reste de l'application). */
const goTo = (tab: string) => window.dispatchEvent(new CustomEvent('navigate-to-tab', { detail: { tab } }));

export interface LessonLink { tab: string; label: string }
export interface Problem { msg: string; fix: React.ReactNode }

/** Un guide pas à pas : étapes numérotées, points à retenir, tableau « si vous voyez… » et lien vers la page. */
const Lesson: React.FC<{
  intro: string;
  menu?: string;
  see?: React.ReactNode[];
  steps?: React.ReactNode[];
  notes?: React.ReactNode[];
  problems?: Problem[];
  extra?: React.ReactNode;
  link?: LessonLink;
}> = ({ intro, menu, see, steps, notes, problems, extra, link }) => (
  <div className="space-y-6">
    <p className="text-sm text-slate-600 leading-relaxed font-medium">{intro}</p>

    {(menu || link) && (
      <div className="flex flex-wrap items-center gap-2">
        {menu && (
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900 text-amber-200 text-[11px] font-bold">
            <Compass className="w-3.5 h-3.5" /> Menu : {menu}
          </div>
        )}
        {link && (
          <button
            type="button"
            onClick={() => goTo(link.tab)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#b8860b]/40 bg-white text-[#b8860b] hover:bg-amber-50 text-[11px] font-bold cursor-pointer transition-colors"
          >
            {link.label} <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    )}

    {see && see.length > 0 && (
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
        <p className="text-xs font-black text-slate-800 flex items-center gap-1.5">
          <Eye className="w-4 h-4 text-[#b8860b]" /> Ce que vous voyez
        </p>
        <ul className="space-y-1.5 list-disc pl-5">
          {see.map((v, i) => (
            <li key={i} className="text-[13px] text-slate-700 leading-relaxed font-medium">{v}</li>
          ))}
        </ul>
      </div>
    )}

    {steps && steps.length > 0 && (
      <div className="space-y-3">
        <p className="text-xs font-black text-slate-800">Ce que vous faites</p>
      <ol className="space-y-3">
        {steps.map((st, i) => (
          <li key={i} className="flex gap-3 items-start">
            <span className="w-7 h-7 shrink-0 rounded-full bg-[#b8860b]/10 border border-[#b8860b]/30 text-[#b8860b] text-xs font-black flex items-center justify-center mt-0.5">
              {i + 1}
            </span>
            <div className="text-[13px] text-slate-700 leading-relaxed font-medium">{st}</div>
          </li>
        ))}
      </ol>
      </div>
    )}

    {extra}

    {problems && problems.length > 0 && (
      <div className="border border-rose-200 rounded-2xl overflow-hidden">
        <p className="bg-rose-50 px-4 py-2.5 text-xs font-black text-rose-800 flex items-center gap-1.5">
          <LifeBuoy className="w-4 h-4" /> Si vous voyez ce message
        </p>
        <ul className="divide-y divide-rose-100">
          {problems.map((p, i) => (
            <li key={i} className="px-4 py-3 grid grid-cols-1 sm:grid-cols-5 gap-1.5 sm:gap-4">
              <span className="sm:col-span-2 text-[12.5px] font-bold text-slate-900">{p.msg}</span>
              <span className="sm:col-span-3 text-[12.5px] text-slate-700 leading-relaxed font-medium">{p.fix}</span>
            </li>
          ))}
        </ul>
      </div>
    )}

    {notes && notes.length > 0 && (
      <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 space-y-2">
        <p className="text-xs font-black text-amber-900 flex items-center gap-1.5">
          <Info className="w-4 h-4" /> À retenir
        </p>
        <ul className="space-y-1.5">
          {notes.map((n, i) => (
            <li key={i} className="text-[12.5px] text-amber-950 leading-relaxed font-medium flex gap-2">
              <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{n}</span>
            </li>
          ))}
        </ul>
      </div>
    )}
  </div>
);

const B: React.FC<{ children: React.ReactNode }> = ({ children }) => <strong className="text-slate-900">{children}</strong>;

/** Petit tableau simple (en-têtes + lignes). */
const MiniTable: React.FC<{ head: string[]; rows: React.ReactNode[][] }> = ({ head, rows }) => (
  <div className="overflow-x-auto border border-slate-200 rounded-2xl">
    <table className="w-full text-left text-[12.5px]">
      <thead className="bg-slate-50 text-slate-700">
        <tr>{head.map(h => <th key={h} className="px-4 py-2.5 font-black">{h}</th>)}</tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {rows.map((r, i) => (
          <tr key={i}>{r.map((c, j) => <td key={j} className={`px-4 py-2.5 font-medium ${j === 0 ? 'text-slate-900 font-bold' : 'text-slate-700'}`}>{c}</td>)}</tr>
        ))}
      </tbody>
    </table>
  </div>
);

export interface GuideSection {
  id: string;
  /** Rubrique du sommaire où la leçon apparaît. */
  group: string;
  title: string;
  icon: React.ReactNode;
  /** Leçons à lire en priorité le premier jour. */
  essential?: boolean;
  render: () => React.ReactNode;
}

export const PLATFORM_SECTIONS: GuideSection[] = [
  {
    id: 'journee',
    group: 'Démarrer',
    title: 'Votre journée type',
    icon: <Compass className="w-4 h-4" />,
    essential: true,
    render: () => (
      <Lesson
        intro="HYDROMINES Production sert à préparer le travail, à noter ce qui a vraiment été fait, puis à suivre les écarts. Vous passez presque tout votre temps sur deux pages : la Planification et le Registre Journalier. Ce sont elles qui fournissent les données à toute la plateforme."
        steps={[
          <><B>Planification</B> : vous préparez la fiche du lendemain (qui travaille où, quel métrage, quels explosifs).</>,
          <><B>Registre Journalier</B> : le lendemain, le plan est déjà recopié. Vous corrigez ce qui est différent et vous tapez le métrage réellement fait.</>,
          <><B>Scellement</B> : après la check-list du chef d'équipe, vous scellez le registre. Il devient la référence officielle de la journée.</>,
          <><B>Explications</B> : pour chaque volée ratée ou à rendement faible, vous indiquez la cause.</>,
          <><B>Chaque semaine</B> : vous préparez et validez la rotation des postes, et vous lisez vos messages.</>
        ]}
        notes={[
          "Une fiche de planification datée du jour J prépare le registre du jour J+1.",
          "Seuls les registres scellés comptent dans les analyses et dans le rapport consolidé.",
          "Toutes les dates et heures enregistrées viennent du serveur, jamais de l'horloge de votre ordinateur.",
          "Les leçons marquées « Essentiel » suffisent pour démarrer. Les autres servent de référence."
        ]}
      />
    )
  },
  {
    id: 'menu',
    group: 'Démarrer',
    title: 'Où trouver quoi',
    icon: <MapIcon className="w-4 h-4" />,
    essential: true,
    render: () => (
      <Lesson
        intro="Le menu de gauche est rangé en sections. Voici à quoi sert chaque page que vous allez rencontrer. Les deux premières lignes sont les plus importantes."
        extra={
          <MiniTable
            head={['Page', 'À quoi elle sert']}
            rows={[
              [<>Planification</>, 'Le plan de la journée, poste par poste : qui travaille où, avec quel matériel et quels explosifs. C\'est ici que les données commencent.'],
              [<>Registre Journalier</>, 'Ce qui s\'est vraiment passé. Le plan est déjà recopié : vous corrigez, vous tapez le métrage réel et vous scellez.'],
              [<>Rotation des Postes</>, 'Répartir le personnel entre Poste 1, 2 et 3 chaque semaine.'],
              [<>Explications</>, 'Justifier les volées ratées et les rendements faibles.'],
              [<>Chantiers</>, 'Répertoire des chantiers et leur avancement par rapport à l\'objectif.'],
              [<>Rapport Consolidé</>, 'Synthèse d\'une journée ou d\'un mois, avec export PDF.'],
              [<>Directives & Messages</>, 'Consignes de la Direction et vos réponses.'],
              [<>Volées Ratées</>, 'Liste des volées ratées, remplie automatiquement.'],
              [<>Technique Minière, Formations, Le Mineur Parfait</>, 'Fiches techniques et formation : pour apprendre et réviser.'],
              [<>Analytique et pages d'analyse, Travaux annexes</>, 'Tableaux de bord de performance : lecture seule.']
            ]}
          />
        }
        notes={[
          "Certaines pages (Configuration, Administration, Espace Directeur Technique) ne s'affichent que pour la Direction ou l'administrateur : c'est normal si vous ne les voyez pas.",
          "La cloche en haut de l'écran regroupe vos notifications : demandes de modification ou de descellement, et leurs réponses."
        ]}
      />
    )
  },
  {
    id: 'pl-ouvrir',
    group: 'La Planification',
    title: 'Ouvrir la Planification',
    icon: <Calendar className="w-4 h-4" />,
    essential: true,
    render: () => (
      <Lesson
        intro="La Planification est le plan théorique d'une journée. Elle se prépare la veille du travail. Tout le reste de la plateforme part de cette page."
        menu="Planification"
        link={{ tab: 'planning', label: 'Ouvrir la Planification' }}
        see={[
          <>En haut : la date « Plan théorique du », et les boutons <B>Traces d'audit</B>, <B>Dupliquer J-1</B>, <B>Recharger</B> et <B>Graver</B>.</>,
          <>Cinq onglets : <B>1 · Forage et minage</B>, <B>2 · Déblayage</B>, <B>3 · Travaux annexes</B>, <B>4 · Extraction</B>, <B>5 · Maintenance</B>.</>,
          <>Dans chaque onglet, trois blocs l'un sous l'autre : <B>Poste 1</B> (07h - 14h), <B>Poste 2</B> (15h - 22h) et <B>Poste 3</B> (23h - 06h).</>
        ]}
        steps={[
          <>Cliquez sur <B>Planification</B> dans le menu de gauche.</>,
          <>Choisissez la <B>date</B> de la fiche. Une fiche datée du jour J prépare le registre du jour J+1 : la plateforme l'écrit sous la date.</>,
          <>Cliquez sur l'onglet <B>1 · Forage et minage</B> pour commencer. Passez ensuite aux autres onglets, dans l'ordre.</>
        ]}
        notes={[
          "Si vous changez de date avec des saisies non gravées, la plateforme vous demande confirmation avant de les perdre.",
          "Une fiche d'un mois clôturé est en lecture seule."
        ]}
        problems={[
          { msg: 'Ce mois a été clôturé', fix: 'La fiche est en lecture seule. La réouverture se demande depuis le Registre Journalier (Clôture mensuelle) et la Direction ou le Superadmin l\'approuve.' }
        ]}
      />
    )
  },
  {
    id: 'pl-poste',
    group: 'La Planification',
    title: 'Remplir un poste : chef et boutefeu',
    icon: <Users className="w-4 h-4" />,
    render: () => (
      <Lesson
        intro="Dans l'onglet Forage et minage, chaque poste est coupé par secteur : Imiter 1, Imiter 2, Imiter Est. Pour chaque secteur, vous choisissez d'abord le chef et le boutefeu, puis vous ajoutez les lignes de travail."
        menu="Planification, onglet 1 · Forage et minage"
        steps={[
          <>Repérez le <B>secteur</B> (par exemple Imiter 2) dans le bloc du poste.</>,
          <>Cliquez dans la case du <B>chef</B>. Elle s'appelle « Responsable de secteur » au Poste 1 et « Chef de poste » aux Postes 2 et 3.</>,
          <>Tapez quelques lettres du matricule ou du nom, puis choisissez la personne dans la liste.</>,
          <>Faites pareil pour le <B>Boutefeu</B>. Au Poste 3, il est facultatif.</>,
          <>Cliquez sur <B>+ Ajouter Ligne</B> pour ajouter un chantier de production dans ce secteur.</>,
          <>Pour enlever une ligne, cliquez sur <B>Retirer cette ligne</B>.</>
        ]}
        notes={[
          "Le chef et le boutefeu se choisissent une seule fois par secteur et par poste, pas sur chaque ligne.",
          "Une case verte veut dire « matricule valide ». Une case rouge veut dire « matricule inconnu ou personne inactive »."
        ]}
      />
    )
  },
  {
    id: 'pl-ligne',
    group: 'La Planification',
    title: 'Une ligne de minage',
    icon: <ClipboardList className="w-4 h-4" />,
    essential: true,
    render: () => (
      <Lesson
        intro="Une ligne de minage représente une volée prévue sur un chantier. Vous choisissez peu de choses : la plateforme calcule le reste."
        menu="Planification, onglet 1 · Forage et minage"
        see={[
          <>Les colonnes : <B>Chantier</B>, <B>Mineur (Matricule / Nom)</B>, <B>Aide-Mineur</B>, <B>Section</B>, <B>Type de barre</B>, <B>Métrage planifié</B>, <B>Trous prévus</B>, <B>ANFO (kg)</B>, <B>Tovex (kg)</B>, <B>Amorces</B>.</>
        ]}
        steps={[
          <><B>Chantier</B> : choisissez-le dans la liste. « (Vide) » veut dire « pas de chantier ». La <B>Section</B> (9 m² ou 12 m²) se règle toute seule d'après le chantier.</>,
          <><B>Mineur</B> : cliquez, tapez quelques lettres, choisissez dans la liste.</>,
          <><B>Aide-Mineur</B> : même chose.</>,
          <><B>Type de barre</B> : 1,8 m ou 2,4 m. Le <B>Métrage planifié</B> se remplit selon la barre (1,7 m ou 2,3 m par défaut).</>,
          <>Regardez <B>Trous prévus</B>, <B>ANFO</B>, <B>Tovex</B> et <B>Amorces</B> : ils se calculent tout seuls d'après la section, la barre et le nombre de volées.</>
        ]}
        notes={[
          "Vous ne calculez jamais les explosifs à la main.",
          "Pour changer une valeur d'explosif à la main, faites un double-clic dessus. Un clic sur la valeur modifiée remet le calcul automatique.",
          "Le chantier que vous choisissez ici est celui que le Registre recopiera le lendemain."
        ]}
      />
    )
  },
  {
    id: 'pl-clavier',
    group: 'La Planification',
    title: 'Aller vite avec le clavier',
    icon: <Keyboard className="w-4 h-4" />,
    render: () => (
      <Lesson
        intro="Vous pouvez remplir toute la fiche sans toucher à la souris, comme dans Excel. Cliquez dans une case, puis utilisez ces touches."
        menu="Planification"
        extra={
          <MiniTable
            head={['Touche', 'Ce qui se passe']}
            rows={[
              ['Entrée ou ↓', 'Vous descendez à la ligne suivante, dans la même colonne.'],
              ['↑', 'Vous remontez à la ligne précédente.'],
              ['→ et ←', 'Vous passez à la case suivante ou précédente. Dans une case de texte, cela marche quand le curseur est au bout du texte.'],
              ['Tab et Maj + Tab', 'Case suivante et case précédente.'],
              ['↑ ↓ dans une case de nombre', 'Elles changent le nombre. Pour changer de ligne, ajoutez Maj : Maj + ↑ ou Maj + ↓.'],
              ['↑ ↓ dans une liste de suggestions', 'Elles choisissent une personne dans la liste. Entrée ou Tab valide, Échap ferme la liste.']
            ]}
          />
        }
        notes={[
          "Si la liste de suggestions est ouverte, ↓ et ↑ servent d'abord à choisir dans la liste. Appuyez sur Échap pour la fermer.",
          "Avec Entrée dans une case de personnel, la première personne de la liste est choisie si vous n'avez rien surligné."
        ]}
      />
    )
  },
  {
    id: 'pl-suggestions',
    group: 'La Planification',
    title: 'Les suggestions de personnel',
    icon: <Users className="w-4 h-4" />,
    render: () => (
      <Lesson
        intro="Quand vous cliquez dans une case de personnel, une liste de suggestions s'ouvre tout de suite, sans taper. Elle propose d'abord les personnes qui conviennent le mieux. Vous n'avez presque jamais besoin de chercher."
        menu="Planification"
        extra={
          <div className="space-y-5">
            <div className="space-y-2">
              <p className="text-xs font-black text-slate-800">Quelle fonction est proposée dans chaque case ?</p>
              <MiniTable
                head={['Case', 'Fonction proposée']}
                rows={[
                  ['Chef de poste / Responsable de secteur', 'CHEF'],
                  ['Boutefeu', 'BOUTEFEU'],
                  ['Mineur (forage et boulonnage)', 'MINEUR'],
                  ['Aide-Mineur', 'AIDE_MINEUR'],
                  ['Conducteur (déblayage)', 'CONDUCTEUR_ENGIN'],
                  ['Treuilliste (extraction)', 'TREUILLISTE'],
                  ['Équipiers (extraction)', 'OUVRIER']
                ]}
              />
            </div>
            <div className="space-y-2">
              <p className="text-xs font-black text-slate-800">Dans quel ordre la liste est-elle rangée ?</p>
              <MiniTable
                head={['Rang', 'Qui']}
                rows={[
                  ['1', 'La bonne fonction, dans le même secteur et le même poste.'],
                  ['2', 'La bonne fonction, mais d\'un autre poste ou d\'un autre secteur (« Recherche globale »).'],
                  ['3', 'Les « Alternatives acceptées », pour ne pas rester bloqué.'],
                  ['4', 'Les « Autres profils d\'appui enregistrés ».']
                ]}
              />
            </div>
          </div>
        }
        notes={[
          "Seules les personnes actives sont proposées.",
          "Dans chaque rang, les personnes déjà planifiées ailleurs sur la même fiche passent en dernier, avec une mention. Cela évite de mettre la même personne deux fois.",
          "Vous pouvez aussi taper : le matricule, le nom ou le prénom, dans n'importe quel ordre."
        ]}
        problems={[
          { msg: 'La case devient rouge', fix: 'Le matricule n\'existe pas, ou la personne est inactive. Effacez et choisissez dans la liste.' },
          { msg: 'La personne que je cherche n\'apparaît pas', fix: 'Tapez son nom : la recherche globale la retrouve. Si elle n\'apparaît toujours pas, elle est inactive ou absente de la base du personnel : prévenez la Direction.' }
        ]}
      />
    )
  },
  {
    id: 'pl-valider',
    group: 'La Planification',
    title: 'Dupliquer J-1, Graver, Valider',
    icon: <ShieldCheck className="w-4 h-4" />,
    essential: true,
    render: () => (
      <Lesson
        intro="Quatre boutons en haut de la page font tout le travail d'enregistrement. L'ordre compte : on grave d'abord, on valide ensuite."
        menu="Planification"
        steps={[
          <><B>Dupliquer J-1</B> : recopie la planification complète du jour précédent. Utile quand l'équipe ne change pas. Relisez ensuite chaque ligne.</>,
          <><B>Graver</B> : enregistre la fiche pour de bon. Le bouton affiche « Enregistré ! » quand c'est fait.</>,
          <><B>Valider</B> : ce bouton n'apparaît qu'après avoir gravé. Cliquez dessus quand la fiche est définitive et confirmez.</>,
          <>Une fiche validée affiche « Validée le … par … ».</>,
          <><B>Recharger</B> : reprend la version enregistrée. Ce que vous n'avez pas gravé est perdu : la plateforme le dit et demande confirmation.</>
        ]}
        notes={[
          "Si la page se ferme par accident, un brouillon local est conservé. Un message vous propose de le restaurer. Pensez ensuite à graver.",
          "Une fiche gravée n'est pas encore validée : il reste à cliquer sur Valider.",
          "Traces d'audit montre qui a fait quoi sur la fiche, avec la date et l'heure."
        ]}
        problems={[
          { msg: 'Le bouton Valider n\'apparaît pas', fix: 'La fiche n\'est pas encore gravée. Cliquez sur Graver, puis le bouton Valider apparaît.' },
          { msg: 'Le bouton Graver est grisé', fix: 'La fiche est verrouillée, le mois est clôturé, ou la page charge encore. Voir la leçon suivante.' }
        ]}
      />
    )
  },
  {
    id: 'pl-apres',
    group: 'La Planification',
    title: 'Après la validation : 24 heures',
    icon: <Lock className="w-4 h-4" />,
    render: () => (
      <Lesson
        intro="Une fois la planification validée, vous avez 24 heures pour corriger librement. Après, la fiche se verrouille pour que tout le monde travaille sur le même plan."
        menu="Planification"
        steps={[
          <>Pendant les 24 heures, modifiez normalement, puis cliquez de nouveau sur <B>Graver</B>.</>,
          <>Après 24 heures, un bandeau rouge dit que la fiche est verrouillée. Cliquez sur <B>Demander une modification</B>.</>,
          <>Écrivez le <B>motif</B> : il est obligatoire. Par exemple : « changement de boutefeu au Poste 2, congé de dernière minute ».</>,
          <>Envoyez la demande. La Direction et le Superadmin sont prévenus tout de suite.</>,
          <>Quand la demande est approuvée, vous avez de nouveau 24 heures de modification libre. Vous voyez la réponse dans la cloche.</>
        ]}
        notes={[
          "La Direction voit votre motif : écrivez-le clairement, en une ou deux phrases.",
          "Une demande refusée ou sans réponse ne change pas la fiche."
        ]}
      />
    )
  },
  {
    id: 'rg-ouvrir',
    group: 'Le Registre Journalier',
    title: 'Ouvrir le Registre Journalier',
    icon: <ClipboardList className="w-4 h-4" />,
    essential: true,
    render: () => (
      <Lesson
        intro="Le Registre Journalier est la page où vous notez ce qui s'est vraiment passé. Bonne nouvelle : le plan préparé la veille est déjà recopié dedans. Vous n'avez pas à tout retaper."
        menu="Registre Journalier"
        link={{ tab: 'production', label: 'Ouvrir le Registre Journalier' }}
        see={[
          <>La date « Registre du », et un bandeau qui dit si le registre est <B>Scellé & Gravé</B> ou non.</>,
          <>Cinq onglets : <B>1 · Forage et minage</B>, <B>2 · Déblayage LHD</B>, <B>3 · Travaux annexes</B>, <B>4 · Extraction</B>, <B>5 · Maintenance</B>.</>,
          <>Pour chaque poste, des lignes déjà remplies : le mineur, son aide, la section, la barre, les trous, une volée, l'ANFO, le Tovex et les amorces du plan.</>
        ]}
        steps={[
          <>Cliquez sur <B>Registre Journalier</B> dans le menu de gauche.</>,
          <>Choisissez la <B>date</B> du registre. La planification de la veille se charge automatiquement.</>,
          <>Regardez ce qui est déjà rempli. Vous allez seulement corriger ce qui est différent.</>,
          <>Tapez le <B>métrage réel</B> de chaque volée : c'est la seule case qui ne se remplit pas toute seule.</>
        ]}
        notes={[
          "Le bouton « Aide » en haut de la page ouvre directement ce guide.",
          "Si vous quittez la page avec des saisies non enregistrées, la plateforme vous demande si vous voulez vraiment partir."
        ]}
        problems={[
          { msg: "Pont d'Échange Actif", fix: <>La planification de la veille n'a pas pu se charger. Choisissez la date de la planification (en général la veille), puis cliquez sur <B>Force-Exporter</B>.</> },
          { msg: 'Aucune planification trouvée pour le …', fix: "Il faut d'abord enregistrer la planification de ce jour dans la page Planification." }
        ]}
      />
    )
  },
  {
    id: 'rg-ligne',
    group: 'Le Registre Journalier',
    title: 'Une ligne de minage : quoi corriger',
    icon: <ClipboardList className="w-4 h-4" />,
    essential: true,
    render: () => (
      <Lesson
        intro="Chaque volée occupe deux lignes : la ligne « Plan », qu'on ne touche pas, et la ligne « Réel » (avec un petit crayon), que vous remplissez. Une carte représente exactement une volée."
        menu="Registre Journalier, onglet 1 · Forage et minage"
        see={[
          <>Les colonnes : <B>Type</B>, <B>Mineur (Matricule / Nom)</B>, <B>Aide-Mineur / Assistant</B>, <B>Section</B>, <B>Trous</B>, <B>Trous chargés</B>, <B>Trous vides</B>, <B>Volées</B>, <B>Métrage (m)</B>, <B>ANFO (kg)</B>, <B>Tovex (kg)</B>, <B>Amorces</B> et <B>Rendement & Écart</B>.</>
        ]}
        steps={[
          <>Repérez la ligne <B>Réel</B> (avec le crayon).</>,
          <><B>Mineur</B> et <B>Assistant</B> : ils sont déjà écrits d'après le plan. Si une autre personne a travaillé à sa place, tapez son matricule. La mention « ≠ Plan » apparaît pour vous le rappeler.</>,
          <><B>Trous</B>, <B>Trous chargés</B>, <B>Trous vides</B> : vérifiez. Corrigez seulement si l'équipe a foré autrement.</>,
          <><B>Métrage (m)</B> : tapez le métrage réellement foré. C'est la case la plus importante.</>,
          <><B>ANFO</B>, <B>Tovex</B>, <B>Amorces</B> : ils reprennent le plan. Corrigez si la consommation réelle est différente.</>,
          <>Lisez <B>Rendement & Écart</B> : il se calcule tout seul et vous dit si le tir est dans la norme.</>
        ]}
        notes={[
          "Vous ne tapez jamais l'ANFO, le Tovex ou les amorces d'une volée normale : ils viennent du plan.",
          "Une volée à 0 m n'est pas signalée comme volée ratée tant que vous ne cliquez pas sur V.R.",
          "Si des mètres sont creusés sans aucun explosif déclaré, la plateforme demande une confirmation avant d'enregistrer."
        ]}
      />
    )
  },
  {
    id: 'rg-clavier',
    group: 'Le Registre Journalier',
    title: 'Aller vite avec le clavier',
    icon: <Keyboard className="w-4 h-4" />,
    render: () => (
      <Lesson
        intro="Dans les tableaux du Registre, les flèches marchent comme dans Excel et comme dans la Planification. Cliquez dans une case, puis utilisez ces touches."
        menu="Registre Journalier"
        extra={
          <MiniTable
            head={['Touche', 'Ce qui se passe']}
            rows={[
              ['Entrée ou ↓', 'Vous descendez à la ligne suivante, dans la même colonne.'],
              ['↑', 'Vous remontez à la ligne précédente.'],
              ['→ et ←', 'Vous passez à la case suivante ou précédente. Dans une case de texte, cela marche quand le curseur est au bout du texte.'],
              ['Tab et Maj + Tab', 'Case suivante et case précédente.'],
              ['↑ ↓ dans une case de nombre', 'Elles changent le nombre. Pour changer de ligne, ajoutez Maj : Maj + ↑ ou Maj + ↓.']
            ]}
          />
        }
        notes={[
          "Les lignes « Plan » n'ont pas de case à remplir : le clavier les saute et passe directement à la ligne « Réel » suivante.",
          "Idée simple pour taper les métrages : cliquez sur le premier, tapez, appuyez sur Entrée, tapez le suivant, et ainsi de suite.",
          "Dans une zone de texte (comme la description d'une maintenance), les flèches restent au texte."
        ]}
      />
    )
  },
  {
    id: 'rg-vr',
    group: 'Le Registre Journalier',
    title: 'La volée ratée (V.R)',
    icon: <AlertTriangle className="w-4 h-4" />,
    render: () => (
      <Lesson
        intro="Une volée ratée est un tir qui n'a pas donné l'avancement attendu. Il faut la marquer dans le registre, sinon la plateforme croit seulement qu'une volée n'a pas été renseignée."
        menu="Registre Journalier, onglet 1 · Forage et minage"
        steps={[
          <>Sur la ligne de la volée, cliquez sur le bouton <B>V.R</B>.</>,
          <>La ligne se colore en rouge et tous les chiffres de la volée passent à <B>0</B> (métrage, volées, trous, explosifs).</>,
          <>Tant que V.R est actif, les cases de chiffres restent à 0. Si vous avez cliqué par erreur, cliquez de nouveau sur <B>V.R</B> pour annuler, puis ressaisissez les valeurs.</>,
          <>Après le scellement, ouvrez <B>Explications</B> et indiquez la cause (barre conique cassée, taillant cassé, autre).</>
        ]}
        notes={[
          "Un métrage de 0 m sans V.R n'est pas signalé comme volée ratée.",
          "Une volée ratée se signale vite : cela protège les équipes."
        ]}
      />
    )
  },
  {
    id: 'rg-brouillon',
    group: 'Le Registre Journalier',
    title: 'Brouillon et Pont d\'Échange',
    icon: <RefreshCw className="w-4 h-4" />,
    render: () => (
      <Lesson
        intro="Deux messages peuvent apparaître en haut du Registre. Ils sont là pour vous aider, pas pour vous bloquer."
        menu="Registre Journalier"
        extra={
          <MiniTable
            head={['Message', 'Ce que cela veut dire', 'Ce que vous faites']}
            rows={[
              ['Brouillon détecté', 'Vos saisies non enregistrées ont été gardées sur cet appareil, après une coupure par exemple.', 'Cliquez sur Restaurer pour les retrouver, ou sur Supprimer pour repartir de zéro.'],
              ["Pont d'Échange Actif", 'Le plan de la veille n\'a pas pu être chargé automatiquement.', 'Choisissez la date de la planification, puis cliquez sur Force-Exporter.'],
              ['Brouillon corrompu', 'Le brouillon est illisible.', 'Ressaisissez la journée.']
            ]}
          />
        }
        notes={[
          "Le brouillon n'est pas un enregistrement : pensez à cliquer sur « Graver au Registre SMI » pour enregistrer vraiment.",
          "Un registre déjà scellé n'est jamais remplacé par un import du planning."
        ]}
      />
    )
  },
  {
    id: 'scellement',
    group: 'Le Registre Journalier',
    title: 'Graver, check-list et scellement',
    icon: <ShieldCheck className="w-4 h-4" />,
    essential: true,
    render: () => (
      <Lesson
        intro="Le scellement fige le registre. Avant de sceller, la plateforme ouvre la check-list du chef d'équipe : vous y reportez fidèlement ce que le chef a vérifié et certifié sur le terrain."
        menu="Registre Journalier"
        steps={[
          <>Quand toutes les lignes sont justes, cliquez sur <B>Graver au Registre SMI</B>. La check-list s'ouvre.</>,
          <>Demandez au chef d'équipe, <B>critère par critère</B>, ce qu'il a constaté : alignement des trous, profondeur, bourrage, Tovex au fond, séquence d'amorçage.</>,
          <>Renseignez les <B>5 critères</B> : Conforme ou Non conforme, exactement comme le chef l'a dit.</>,
          <>Cliquez sur <B>Confirmer et Sceller la Feuille</B>. Le bouton reste grisé tant que les 5 critères ne sont pas renseignés.</>,
          <>Le registre passe à l'état <B>Scellé & Gravé</B> : il n'est plus modifiable.</>
        ]}
        notes={[
          "Vous ne cochez rien de votre propre initiative : le contrôle et la certification reviennent au chef d'équipe.",
          "Les matricules saisis doivent exister dans la base du personnel, sinon le scellement est refusé.",
          "Si un collègue scelle le même registre en même temps, rien n'est écrasé : rechargez la page."
        ]}
        problems={[
          { msg: 'Scellement bloqué (Incohérence)', fix: 'Le chef a déclaré les 5 critères conformes, alors que le réalisé est inférieur à 80 % du plan. Revoyez la check-list avec lui : un tir conforme ne donne pas un résultat si faible.' },
          { msg: 'Matricule Inconnu', fix: 'Un matricule n\'existe pas dans la base du personnel. Corrigez-le avant de sceller.' },
          { msg: 'Mois Clôturé', fix: 'Aucune modification n\'est possible sur un mois clôturé.' }
        ]}
      />
    )
  },
  {
    id: 'descellement',
    group: 'Le Registre Journalier',
    title: 'Corriger un registre scellé',
    icon: <Unlock className="w-4 h-4" />,
    render: () => (
      <Lesson
        intro="Une erreur de saisie après le scellement n'est pas une fatalité : la plateforme prévoit le descellement, toujours avec un motif tracé."
        menu="Registre Journalier"
        steps={[
          <>Ouvrez le registre scellé et cliquez sur <B>Desceller le Cahier</B>.</>,
          <>Écrivez le <B>motif</B> (5 caractères au minimum) et confirmez.</>,
          <>Corrigez la saisie, puis scellez de nouveau.</>,
          <>Passé le délai de 48 h, le bouton devient <B>Demander le descellement à la Direction</B>. La demande part dans la cloche de la Direction, qui décide. Vous voyez la réponse dans votre propre cloche.</>
        ]}
        notes={[
          "Le délai de 48 h part du premier scellement et se compte avec l'heure du serveur.",
          "La Direction peut desceller à tout moment.",
          "Un mois clôturé ne peut plus être descellé : plus aucune modification n'est possible.",
          "Chaque descellement est enregistré dans le journal d'audit, avec son motif."
        ]}
        problems={[
          { msg: "Vous n'avez pas l'autorisation de desceller ce registre", fix: 'Le délai de 48 h est dépassé : faites la demande à la Direction.' },
          { msg: 'Ce mois est clôturé', fix: 'Aucun descellement n\'est autorisé. Voir la leçon sur les règles.' }
        ]}
      />
    )
  },
  {
    id: 'onglets',
    group: 'Le Registre Journalier',
    title: 'Les cinq onglets du Registre',
    icon: <ClipboardList className="w-4 h-4" />,
    render: () => (
      <Lesson
        intro="Chaque onglet correspond à une activité de la journée. Voici ce que vous y saisissez, avec les noms des colonnes à l'écran."
        menu="Registre Journalier"
        extra={
          <MiniTable
            head={['Onglet', 'Ce que vous saisissez']}
            rows={[
              ['1 · Forage et minage', 'Mineur, aide-mineur, section, trous, trous chargés et vides, volées, métrage, ANFO, Tovex, amorces. Le « Rendement & Écart » s\'affiche.'],
              ['2 · Déblayage LHD', 'Conducteur, engin assigné, godets, volume (m³), heures, durée. Les colonnes « Norme » et « Écart » comparent au maximum théorique.'],
              ['3 · Travaux annexes', 'Type de travail (boulonnage, soutènement, sondage T28, trou d’ancrage, mise à disposition, relevage et rectification), mineur, aide-mineur, prévu et réalisé, Fait ou Non fait.'],
              ['4 · Extraction', 'Wagons chargés, objectif du poste, écart en pourcentage.'],
              ['5 · Maintenance', 'Matricule et nom du spécialiste, machine concernée, durée (h), description du diagnostic et de la remise en route.']
            ]}
          />
        }
        notes={[
          "Si les godets saisis dépassent le maximum théorique, la plateforme signale un « décalage de déblayage » : vérifiez avec le conducteur.",
          "Les quatre premiers onglets alimentent le Rapport Consolidé. La maintenance sert à garder la trace des interventions."
        ]}
      />
    )
  },
  {
    id: 'ecarts',
    group: 'Les autres pages',
    title: 'Volées ratées et explications',
    icon: <AlertTriangle className="w-4 h-4" />,
    render: () => (
      <Lesson
        intro="Chaque écart doit être expliqué : une volée ratée (V.R) ou une volée à rendement faible. C'est ce qui permet à la Direction de comprendre pourquoi le réalisé s'éloigne du plan."
        menu="Explications, puis Volées Ratées"
        link={{ tab: 'explications', label: 'Ouvrir Explications' }}
        steps={[
          <>Un bandeau dans le Registre Journalier vous indique le nombre d'écarts non expliqués de la journée, avec un lien direct vers « Explications ».</>,
          <>Dans <B>Explications</B>, chaque écart à justifier est ouvert : choisissez la <B>cause</B> dans la liste.</>,
          <>Ajoutez une remarque si nécessaire, puis enregistrez.</>,
          <>Si vous n'avez aucune information, cliquez sur <B>Non justifié</B> plutôt que de laisser la ligne vide.</>,
          <>La page <B>Volées Ratées</B> se remplit toute seule à partir des registres scellés : vous n'y saisissez rien.</>
        ]}
        extra={
          <div className="space-y-5">
            <div className="space-y-2">
              <p className="text-xs font-black text-slate-800">Quand faut-il expliquer ? (seuil « Faible » de l'Administration)</p>
              <MiniTable
                head={['Barre', 'Rendement à expliquer']}
                rows={[
                  ['1,8 m', `${toFixedFr(YIELD_THRESHOLDS['1.8m'].faible, 1)} m ou moins, par volée`],
                  ['2,4 m', `${toFixedFr(YIELD_THRESHOLDS['2.4m'].faible, 1)} m ou moins, par volée`],
                  ['Volée ratée (V.R)', 'toujours, quel que soit le métrage']
                ]}
              />
            </div>
            <div className="space-y-2">
              <p className="text-xs font-black text-slate-800">Comment la Direction classe un rendement (analyses)</p>
              <MiniTable
                head={['Barre', 'Performant', 'Acceptable', 'Faible']}
                rows={(['1.8m', '2.4m'] as const).map(bar => {
                  const t = YIELD_THRESHOLDS[bar];
                  const f = (v: number) => `${toFixedFr(v, 1)} m`;
                  return [bar === '1.8m' ? '1,8 m' : '2,4 m', `${f(t.performant)} et plus`, `entre ${f(t.faible)} et ${f(t.performant)}`, `${f(t.faible)} et moins`];
                })}
              />
              <p className="text-[12px] text-slate-500 font-medium leading-relaxed">C'est la même règle : une volée « Faible » dans les analyses est une volée à expliquer. Les seuils se règlent dans Administration → Paramètres.</p>
            </div>
            <div className="space-y-2">
              <p className="text-xs font-black text-slate-800">Causes proposées dans la liste</p>
              <MiniTable
                head={['Type d\'écart', 'Causes proposées']}
                rows={[
                  ['Volée ratée', 'Barre conique cassée · Taillant cassé · Autre'],
                  ['Rendement faible', 'Non-respect de l\'alignement des trous · Non-respect des méthodes de forage · Autre']
                ]}
              />
            </div>
          </div>
        }
        notes={[
          "Une volée ratée n'est pas une faute à cacher : la signaler vite protège les équipes.",
          "Les écarts non expliqués restent visibles tant qu'ils ne sont pas traités."
        ]}
      />
    )
  },
  {
    id: 'rotation',
    group: 'Les autres pages',
    title: 'Rotation des postes',
    icon: <RefreshCw className="w-4 h-4" />,
    render: () => (
      <Lesson
        intro="Chaque semaine, les équipes changent de poste. La page Rotation des Postes vous permet de répartir le personnel entre les trois postes et de valider la semaine."
        menu="Rotation des Postes"
        link={{ tab: 'rotation', label: 'Ouvrir la Rotation des Postes' }}
        steps={[
          <>Ouvrez la page : la semaine à préparer est indiquée en haut (« Semaine du lundi … »). L'onglet <B>Préparation des équipes</B> est celui où vous travaillez.</>,
          <>Vérifiez la <B>répartition</B> proposée : chaque agent passe au poste suivant (Poste 1 → Poste 2 → Poste 3 → Poste 1). Ajustez-la si besoin.</>,
          <>Contrôlez les <B>points à contrôler</B> signalés par la plateforme (ils ne bloquent pas la validation).</>,
          <>Cliquez sur <B>Valider la rotation</B> : le nombre d'agents concernés est rappelé dans le bouton.</>,
          <>Une fois validée, la page affiche « Validée le … ». Le <B>Tableau officiel</B> montre la rotation de la semaine, et le bouton « Semaine en cours » permet de la consulter.</>
        ]}
        extra={
          <MiniTable
            head={['Poste', 'Horaires']}
            rows={[
              ['Poste 1', '07h – 14h'],
              ['Poste 2', '15h – 22h'],
              ['Poste 3', '23h – 06h']
            ]}
          />
        }
        notes={[
          "Les mécaniciens, électriciens, chaudronniers et boutefeux ne tournent pas automatiquement : ils gardent leur poste, sauf si vous le modifiez.",
          "Une pastille rouge apparaît sur « Rotation des Postes » dans le menu le samedi et le dimanche, et le lundi si la rotation n'a pas été faite.",
          "Un brouillon est conservé tant que la rotation n'est pas validée."
        ]}
      />
    )
  },
  {
    id: 'suivi',
    group: 'Les autres pages',
    title: 'Messages, rapport et chantiers',
    icon: <Mail className="w-4 h-4" />,
    render: () => (
      <Lesson
        intro="Trois pages vous servent à suivre l'activité et à rester en lien avec la Direction."
        steps={[
          <><B>Directives & Messages</B> : les consignes de la Direction arrivent ici. Un point rouge signale un message non lu. Ouvrez-le, puis répondez avec une réponse rapide ou votre propre texte : la Direction voit que vous avez lu et répondu. Les dossiers sont <B>Reçues</B>, <B>Envoyées</B> et <B>Archives</B>.</>,
          <><B>Rapport Consolidé</B> : la synthèse des registres scellés, pour une journée ou pour un mois. Le bouton <B>Télécharger le PDF du jour</B> n'est actif que si le registre du jour est scellé.</>,
          <><B>Chantiers</B> : le répertoire des chantiers et leur avancement par rapport à l'objectif.</>
        ]}
        notes={[
          "Si le rapport consolidé semble incomplet, vérifiez d'abord que tous les registres du jour sont scellés.",
          "Les messages archivés restent consultables dans le dossier Archives."
        ]}
      />
    )
  },
  {
    id: 'rapport',
    group: 'Les autres pages',
    title: 'Rapport Consolidé et chantiers',
    icon: <Mail className="w-4 h-4" />,
    render: () => (
      <Lesson
        intro="Deux pages vous permettent de relire le résultat de vos saisies. Elles ne se remplissent pas à la main : elles reprennent les registres scellés."
        link={{ tab: 'daily_report', label: 'Ouvrir le Rapport Consolidé' }}
        steps={[
          <><B>Rapport Consolidé</B> : choisissez le jour ou le mois. Vous retrouvez, par chantier, les trous forés, volées, métrage, objectif, rendement (m par volée), ANFO, Tovex et amorces, puis le déblayage (volume prévu, volume réalisé, écart) et l'extraction (objectif, réalisé, écart en wagons).</>,
          <>Le bouton <B>Télécharger le PDF du jour</B> ne s'active que si le registre du jour est scellé.</>,
          <><B>Chantiers</B> : le répertoire des chantiers avec leur statut (ouvert ou clôturé), leur métrage et leur avancement. Les graphiques « Réalisé vs Planifié », « Métrage par Secteur » et « État des Chantiers » résument la situation.</>,
          <>Vous pouvez trier les chantiers par métrage réalisé, par avancement, ou par cadence moyenne (m par volée) pour la barre 1,8 m et pour la barre 2,4 m.</>
        ]}
        notes={[
          "Si une journée manque dans le rapport, c'est presque toujours qu'elle n'est pas scellée.",
          "Les cadences des barres 1,8 m et 2,4 m ne sont jamais mélangées."
        ]}
      />
    )
  },
  {
    id: 'blocages',
    group: 'Aide et règles',
    title: 'Quand ça ne marche pas',
    icon: <LifeBuoy className="w-4 h-4" />,
    render: () => (
      <Lesson
        intro="Presque tous les blocages ont une cause simple. Avant d'appeler quelqu'un, repérez ici le message que vous voyez."
        problems={[
          { msg: 'Matricule Inconnu', fix: "Un matricule saisi n'existe pas dans la base du personnel. Corrigez-le ou choisissez l'employé dans la liste." },
          { msg: 'Scellement bloqué (Incohérence)', fix: 'Les 5 critères sont conformes mais le réalisé est inférieur à 80 % du plan. Revoyez la check-list avec le chef d\'équipe.' },
          { msg: 'Registre déjà scellé', fix: 'Un collègue vient de le sceller. Rien n\'a été écrasé : rechargez la page avant de saisir.' },
          { msg: 'Aucune planification trouvée pour le …', fix: 'Enregistrez d\'abord la planification de ce jour.' },
          { msg: "Pont d'Échange Actif", fix: 'Choisissez la date de la planification, puis Force-Exporter.' },
          { msg: 'Brouillon détecté', fix: 'Des saisies non enregistrées ont été retrouvées. Restaurez-les, ou supprimez-les si vous voulez repartir de zéro.' },
          { msg: 'Brouillon corrompu', fix: 'Le brouillon est illisible : ressaisissez la journée.' },
          { msg: 'Planification verrouillée', fix: 'Validée depuis plus de 24 h : demandez une modification à la Direction.' },
          { msg: 'Mois clôturé', fix: 'Le mois est en lecture seule. Une réouverture se demande depuis le Registre Journalier.' },
          { msg: 'Enregistrement refusé par les règles de sécurité', fix: 'Rien n\'a été modifié. Rechargez la page. Si le message revient, prévenez l\'administrateur.' },
          { msg: 'Une page reste vide ou ne se charge pas', fix: 'Vérifiez votre connexion, rechargez la page. Votre brouillon de saisie est conservé sur l\'appareil.' }
        ]}
        notes={[
          "En cas de doute, ne devinez pas : écrivez à la Direction depuis Directives & Messages."
        ]}
      />
    )
  },
  {
    id: 'regles',
    group: 'Aide et règles',
    title: 'Les règles à connaître',
    icon: <Lock className="w-4 h-4" />,
    render: () => (
      <Lesson
        intro="Quelques règles s'appliquent partout dans la plateforme. Les connaître vous évite la plupart des blocages."
        steps={[
          <><B>Mois clôturé</B> : quand la Direction clôture un mois, toutes les pages de ce mois passent en lecture seule (planification, registre, explications).</>,
          <><B>Heure du serveur</B> : l'horodatage d'un scellement, d'une réponse ou d'une validation vient du serveur. Changer l'heure de votre PC ne change rien.</>,
          <><B>Registre scellé</B> : il ne se modifie jamais directement. Il faut le desceller avec un motif.</>,
          <><B>Planification validée</B> : 24 h de modification libre, puis une demande à la Direction.</>,
          <><B>Rôles</B> : le secrétaire et le responsable de chantier saisissent ; la Direction valide, descelle sans délai et approuve les réouvertures de mois ; l'administrateur gère les comptes.</>,
          <><B>Dimanche</B> : le réalisé d'une planification datée d'un dimanche se saisit le lundi. C'est normal.</>
        ]}
        notes={[
          "Seuls les registres scellés comptent dans les analyses et le rapport consolidé."
        ]}
      />
    )
  },
  {
    id: 'glossaire',
    group: 'Aide et règles',
    title: 'Glossaire',
    icon: <BookA className="w-4 h-4" />,
    render: () => (
      <Lesson
        intro="Les mots du terrain et de la plateforme, expliqués simplement."
        extra={
          <MiniTable
            head={['Terme', 'Signification']}
            rows={[
              ['V.R', 'Volée ratée : un tir qui n\'a pas donné l\'avancement attendu.'],
              ['Volée', 'L\'ensemble des trous tirés ensemble, en une fois.'],
              ['Front de taille', 'La face de roche que l\'on creuse.'],
              ['Gabarit', 'La section de la galerie : 9 m² ou 12 m².'],
              ['Barre', 'La barre de forage : 1,8 m ou 2,4 m.'],
              ['Bourrage', 'L\'argile qui ferme le trou après l\'explosif (76 cm).'],
              ['ANFO / Tovex', 'ANFO : explosif en colonne. Tovex : cartouche d\'amorce au fond du trou.'],
              ['Poste 1 / 2 / 3', 'Les trois équipes de la journée : 07h–14h, 15h–22h, 23h–06h.'],
              ['Chef de poste / Responsable de secteur', 'La personne qui dirige l\'équipe d\'un secteur. Au Poste 1, on dit « Responsable de secteur ».'],
              ['Boutefeu', 'La personne qui charge et fait tirer les explosifs.'],
              ['Mineur / Aide-Mineur', 'Le mineur fore. L\'aide-mineur l\'assiste.'],
              ['Conducteur', 'Le conducteur de l\'engin de déblayage (LHD).'],
              ['Treuilliste / Équipiers', 'L\'équipe qui charge et fait monter les wagons à l\'extraction.'],
              ['Section', 'La taille de la galerie : 9 m² ou 12 m².'],
              ['Brouillon', 'Vos saisies gardées sur l\'appareil, pas encore enregistrées.'],
              ["Pont d'Échange", 'Le moyen de recharger le plan de la veille quand il ne s\'est pas chargé seul.'],
              ['LHD', 'Le chargeur qui déblaie la roche abattue.'],
              ['Godet', 'Une charge du LHD. On compte le déblayage en godets.'],
              ['Stérile', 'La roche sans minerai, qui est la plupart du temps ce que vos équipes déblaient.'],
              ['J et J+1', 'Une fiche de planification datée du jour J prépare le registre du jour J+1.'],
              ['Scellé', 'Registre figé : il compte dans les analyses.'],
              ['Gravé', 'Enregistré de façon durable. Ce n\'est pas encore scellé.']
            ]}
          />
        }
      />
    )
  }
];

/** Leçons « métier » sans exercice, rédigées comme les leçons plateforme. */
export const TRADE_PLAIN_SECTIONS: GuideSection[] = [
  {
    id: 'questions',
    group: 'Comprendre le métier',
    title: 'Les questions à poser au chef d\'équipe',
    icon: <ShieldCheck className="w-4 h-4" />,
    render: () => (
      <Lesson
        intro="Vous n'êtes pas au front de taille : c'est le chef d'équipe qui vérifie et certifie. Votre rôle est de lui poser les bonnes questions avant le scellement et de noter fidèlement sa réponse."
        extra={
          <MiniTable
            head={['Critère de la check-list', 'La question à poser']}
            rows={[
              ['1. Alignement et parallélisme des trous', 'Les trous étaient-ils droits et parallèles ?'],
              ['2. Profondeur des trous', 'La profondeur était-elle uniforme pour la barre utilisée (1,8 m ou 2,4 m) ?'],
              ['3. Bourrage', 'Le bourrage faisait-il au moins 76 cm sur tous les trous chargés ?'],
              ['4. Tovex au fond', 'La cartouche de Tovex était-elle bien au fond de chaque trou chargé ?'],
              ['5. Séquence d\'amorçage', 'La séquence de micro-retards était-elle conforme au plan ?']
            ]}
          />
        }
        notes={[
          "Notez « Non conforme » dès que le chef le dit, même si cela explique un mauvais résultat : c'est utile à la Direction.",
          "Si tout est déclaré conforme alors que le réalisé est inférieur à 80 % du plan, la plateforme bloque le scellement : posez de nouveau la question au chef.",
          "Vous ne jugez pas le travail vous-même : vous reportez ce que le chef certifie."
        ]}
      />
    )
  },
  {
    id: 'securite',
    group: 'Comprendre le métier',
    title: 'Sécurité : les rappels',
    icon: <AlertTriangle className="w-4 h-4" />,
    render: () => (
      <Lesson
        intro="Ces rappels reprennent les consignes du cycle de production. Ils concernent d'abord les équipes au fond, mais le secrétaire doit les connaître pour comprendre un incident déclaré."
        steps={[
          <><B>Avant de forer</B> : vérifier le toit et purger les blocs instables.</>,
          <><B>Pendant le chargement</B> : interdiction de fumer, zone balisée strictement.</>,
          <><B>Avant le tir</B> : évacuer la zone, selon la procédure du chantier.</>,
          <><B>Après le tir</B> : arroser le tas pour rabattre les poussières et les gaz avant le déblayage.</>,
          <><B>Extraction</B> : inspection régulière des câbles et des guides de cage.</>
        ]}
        notes={[
          "Un incident ou un accident ne se règle pas dans la plateforme : prévenez d'abord le responsable de chantier, puis tracez-le dans les messages et les explications.",
          "Ces rappels ne remplacent pas les consignes de sécurité officielles du chantier."
        ]}
      />
    )
  }
];
