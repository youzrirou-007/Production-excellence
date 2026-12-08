/* Dossier HYDROSMI — liste des documents partagés. Pour ajouter un document : déposer le fichier dans f/,
   sa miniature (PDF) dans t/, puis ajouter une ligne ici. */
window.DOSSIER = {
  base: '/hydrosmi-8-december/',
  date: '8 décembre 2026',
  groups: [
    { id: 'presentations', title: 'Les présentations HYDROSMI', sub: 'Comment la plateforme travaille : contrôles, corrections, traçabilité, données et réglages.', docs: [
      { id: 'zero', type: 'pdf', file: 'Zero_ligne_fausse_HYDROSMI.pdf', thumb: 'Zero_ligne_fausse_HYDROSMI.jpg', title: 'Zéro ligne fausse', desc: 'L’intelligence de HYDROSMI : les contrôles qui empêchent une ligne fausse d’entrer dans les données.', pages: 8 },
      { id: 'circuit', type: 'pdf', file: 'Circuit_dune_correction_HYDROSMI.pdf', thumb: 'Circuit_dune_correction_HYDROSMI.jpg', title: 'Circuit d’une correction', desc: 'Une correction suivie de la saisie à la validation : qui la fait, dans quel délai, qui valide, et son effet sur le total du mois.', pages: 10 },
      { id: 'tracabilite', type: 'pdf', file: 'Tracabilite_des_operations_HYDROSMI.pdf', thumb: 'Tracabilite_des_operations_HYDROSMI.jpg', title: 'La traçabilité des opérations', desc: 'Chaque action est enregistrée : qui, quand, pourquoi, avant et après.', pages: 6 },
      { id: 'base', type: 'pdf', file: 'Base_de_donnees_HYDROSMI.pdf', thumb: 'Base_de_donnees_HYDROSMI.jpg', title: 'La base de données HYDROSMI', desc: 'Ce que Google garantit, les permissions de chaque rôle, et ce qui sera activé avant la mise en production.', pages: 8 },
      { id: 'reglages', type: 'pdf', file: 'Reglages_de_la_plateforme_et_des_seuils_HYDROSMI.pdf', thumb: 'Reglages_de_la_plateforme_et_des_seuils_HYDROSMI.jpg', title: 'Les réglages de la plateforme et des seuils', desc: 'Chaque réglage de l’Administration, avec la capture de l’écran réel.', pages: 12 }
    ]},
    { id: 'analyses', title: 'Les analyses du suivi SMI', sub: 'Le fichier ACTIVITÉ HYDROMINES SMI, du 1er juillet au 30 novembre 2026.', docs: [
      { id: 'analyse', type: 'pdf', file: 'Analyse_ACTIVITE_HYDROMINES_SMI.pdf', thumb: 'Analyse_ACTIVITE_HYDROMINES_SMI.jpg', title: 'Analyse du suivi ACTIVITÉ HYDROMINES SMI', desc: '1 767 lignes passées au crible, cinq rapports mensuels, juillet → novembre 2026.', pages: 43 },
      { id: 'lignes', type: 'pdf', file: 'Toutes_les_lignes_a_corriger_SMI.pdf', thumb: 'Toutes_les_lignes_a_corriger_SMI.jpg', title: 'Toutes les lignes à corriger', desc: '99 points à corriger, dont les 40 prioritaires et les deux doublons ; suivi du 8 décembre.', pages: 11 },
      { id: 'corrections', type: 'pdf', file: 'Corrections_de_novembre_avant_apres_SMI.pdf', thumb: 'Corrections_de_novembre_avant_apres_SMI.jpg', title: 'Les corrections de novembre, avant et après', desc: 'Chaque modification du suivi entre le 2 et le 7 décembre, avec son auteur.', pages: 8 },
      { id: 'samedis', type: 'pdf', file: 'Pattern_des_samedis_SMI_novembre_2026.pdf', thumb: 'Pattern_des_samedis_SMI_novembre_2026.jpg', title: 'Le pattern des samedis', desc: 'En novembre, une volée sur trois rate le samedi, contre une sur dix les autres jours.', pages: 9 }
    ]},
    { id: 'classeurs', title: 'Les classeurs de travail', sub: 'Les fichiers Excel, consultables en ligne feuille par feuille.', docs: [
      { id: 'xl-novembre', type: 'xlsx', file: 'Lignes_de_novembre_a_corriger_SMI.xlsx', thumb: 'x-novembre.jpg', title: 'Lignes de novembre à corriger', desc: 'Les points de novembre ligne par ligne, avec leur suivi au 6 et au 8 décembre.' },
      { id: 'xl-40', type: 'xlsx', file: '40_points_a_verifier_SMI.xlsx', thumb: 'x-40.jpg', title: 'Les 40 points à vérifier', desc: 'Les lignes à erreur forte, de juillet à novembre.' },
      { id: 'xl-ratees', type: 'xlsx', file: 'Analyse_des_volees_ratees_SMI_novembre_2026.xlsx', thumb: 'x-ratees.jpg', title: 'Les volées ratées de novembre', desc: 'Le tableau de bord des 42 volées ratées : causes, postes, chantiers et patterns.' },
      { id: 'xl-data', type: 'xlsx', file: 'DATA_HYDROMINES_2_decembre_2026.xlsx', thumb: 'x-data.jpg', title: 'DATA HYDROMINES', desc: 'Les totaux par mois, par secteur et par type d’opération (copie du 2 décembre).' }
    ]},
    { id: 'suivi', title: 'Le suivi SMI, pour vérification', sub: 'Les deux versions du fichier Google Sheets comparées dans « Les corrections de novembre ».', docs: [
      { id: 'xl-act5', type: 'xlsx', file: 'ACTIVITE_HYDROMINES_SMI_5_decembre_2026.xlsx', thumb: 'x-act.jpg', title: 'ACTIVITÉ HYDROMINES SMI · version du 5 décembre', desc: 'Le suivi SMI avant les modifications du 7 décembre.' },
      { id: 'xl-act8', type: 'xlsx', file: 'ACTIVITE_HYDROMINES_SMI_8_decembre_2026.xlsx', thumb: 'x-act.jpg', title: 'ACTIVITÉ HYDROMINES SMI · version du 8 décembre', desc: 'La version la plus récente du suivi SMI.' }
    ]}
  ]
};
window.DOSSIER.find = function (id) {
  for (const g of window.DOSSIER.groups) for (const d of g.docs) if (d.id === id) return Object.assign({ group: g.title }, d);
  return null;
};
