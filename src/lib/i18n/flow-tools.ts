/** Libellés de l'écran « Suivi des adhérents » (`/cga/suivi-adherents`), repris dans `fr.flowTools`. */
export const flowToolsFr = {
  cardTitle: 'Accès aux outils Flow par dossier',
  caption: 'Adhérents actifs et accès à leurs outils Flow',
  search: 'Rechercher un adhérent',
  searchPlaceholder: 'Raison sociale, NCC, n° d’adhésion…',
  columns: {
    number: 'N° d’adhésion',
    companyName: 'Adhérent',
    regime: 'Régime',
  },
  apps: {
    sellflow: 'Sell Flow',
    comptaflow: 'Compta Flow',
    rhflow: 'RH Flow',
    legalflow: 'Legal Flow',
  },
  open: 'Accéder',
  openLabel: (app: string, company: string) => `Accéder à ${app} — ${company}`,
  noAccount: (app: string) => `Ce dossier n’a pas encore de compte ${app}.`,
  linkError: (app: string) =>
    `Le lien vers ${app} n’a pas pu être obtenu : réessayez dans un instant ou contactez l’administrateur de la plateforme.`,
  legalPending: 'Legal Flow n’est pas encore relié à CGA Connect.',
  note: 'Chaque dossier ouvre son espace Sell Flow (ventes), Compta Flow (comptabilité) ou RH Flow (paie) dans un nouvel onglet, par un lien d’accès que l’application délivre. Un bouton grisé signale un dossier sans compte dans l’application. Legal Flow (juridique) n’est pas encore relié.',
  empty: 'Aucun adhérent actif pour le moment.',
  noMatch: 'Aucun adhérent actif ne correspond à la recherche.',
  loadError: 'La liste des adhérents n’a pas pu être chargée.',
};
