# Audit d'accessibilité — lot 9, étape 9.7

- **Date** : 27/11/2026
- **Référentiel** : WCAG 2.2 niveau AA (04-UX-UI §9) ; décision 0021.
- **Outil** : axe-core 4.13 dans Chrome (Playwright), parcours `e2e-api/accessibilite.spec.ts` sur l'API de développement et les comptes du `DemoSeeder`.

## 1. Écrans contrôlés automatiquement

Chaque écran est ouvert avec ses données, à 1 280 px et à 375 px. Il doit être sans violation axe (WCAG 2.0, 2.1 et 2.2, A et AA) et sans défilement horizontal à 375 px.

| Espace | Écrans |
|---|---|
| Public | Connexion, mot de passe oublié |
| CNCGA | Tableau de bord, membres, cotisations, rapports, préoccupations, formations, communications, statistiques, paramètres, mes exports |
| CGA | Tableau de bord, adhérents, inscription, dossier d'un adhérent, échéances, clôture, rapports, factures, préoccupations, formations, communications, cotisation, gestion interne, statistiques, paramètres, mes exports |
| Adhérent | Accueil, obligations, documents, messages, formations, clôture |

## 2. Défauts trouvés et corrigés

| Critère WCAG | Défaut | Écrans | Correction |
|---|---|---|---|
| 4.1.2 / 2.4.3 (axe `aria-hidden-focus`) | Graphiques masqués aux lecteurs d'écran, mais atteignables au clavier (Recharts 3 les rend focalisables par défaut) | Tableau de bord et statistiques du CNCGA, graphiques du rapport | `accessibilityLayer={false}` et `rootTabIndex={-1}` : le dessin sort du parcours clavier ; le tableau des valeurs, réservé aux lecteurs d'écran, reste la version accessible |
| 2.1.1 (axe `scrollable-region-focusable`) | Tableau large à défilement horizontal, inaccessible au clavier sur mobile | Grille des rapports du CNCGA (et 4 autres tableaux larges) | Composant `ScrollRegion` : zone nommée, atteignable au clavier, focus visible |
| 2.5.8 Taille de la cible (axe `target-size`) | Numéros de téléphone du CGA trop petits pour le doigt | Accueil de l'adhérent | Liens d'au moins 24 px de haut, espacés |

**Résultat** : tous les écrans du §1 sont sans violation et sans défilement horizontal à 375 px.

## 3. Contrôles manuels à faire (QA)

axe-core ne couvre qu'une partie des critères WCAG. Avant la recette, sur Chrome et sur un téléphone Android :

- [ ] **Clavier seul** : parcourir connexion → tableau de bord → inscription d'un adhérent → dossier, avec Tab, Maj+Tab, Entrée, Échap. Ordre logique, aucun piège, focus toujours visible, modales fermées par Échap avec le focus rendu au bouton d'origine.
- [ ] **Lecteur d'écran** (NVDA sous Windows, TalkBack sous Android) : titres annoncés, libellés des champs, erreurs de formulaire annoncées, toasts lus, tableaux lus avec leurs en-têtes.
- [ ] **Zoom à 200 %** et texte agrandi : rien de coupé ni de superposé, aucun défilement horizontal hors des tableaux larges.
- [ ] **Contrastes** des états survol, focus et désactivé, et des badges de statut, non mesurés par axe quand l'état n'est pas affiché.
- [ ] **Documents PDF** produits (contrat, attestation, reçu, guides) : lisibilité, ordre de lecture.

Consigner le résultat ici, avec la date et le nom de la personne qui a contrôlé.
