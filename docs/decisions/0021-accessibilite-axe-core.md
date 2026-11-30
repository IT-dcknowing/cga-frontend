# 0021 — Accessibilité (étape 9.7) : contrôle automatique par axe-core

- **Statut** : acceptée — ajout de la dépendance confirmé par le porteur du projet le 27/11/2026
- **Date** : 27/11/2026
- **Étape** : 06-IMPLEMENTATION-PLAN, Lot 9, étape 9.7 (frontend)
- **Références** : 04-UX-UI §5.2 (mobile) et §9 (accessibilité) ; 02-TRD §5.1, §6.7 (A03 : toute nouvelle dépendance passe par une décision) ; plan, étape 9.7 (contrôle WCAG AA des écrans principaux, finitions responsive).

> Numérotation : suite du registre `docs/decisions/` de l'ancien monorepo (0019 : boutons « Exporter » ; 0020 : sécurité du lot 9, dépôt backend).

## Décision

1. **Nouvelle dépendance de développement** : `@axe-core/playwright` (et `axe-core`, qu'il installe). Elle sert seulement aux parcours de test et n'est jamais livrée aux utilisateurs. `npm audit` reste à 0 faille.
2. **Parcours `e2e-api/accessibilite.spec.ts`** sur l'API réelle (comptes du `DemoSeeder`). Il ouvre les écrans principaux de chaque espace (publics, CNCGA, CGA, dossier d'un adhérent, espace adhérent) avec leurs données, puis :
   - applique les règles axe-core WCAG 2.0, 2.1 et 2.2, niveaux A et AA, sur ordinateur (1 280 px) et à 375 px ;
   - vérifie l'absence de défilement horizontal à 375 px.
   Il s'arrête sur toute violation, avec la liste des écrans, des règles et des éléments en cause.
3. **Contrôles manuels** en complément, axe-core ne couvrant qu'une partie des critères WCAG : navigation au clavier, focus visible, lecteur d'écran (NVDA), zoom à 200 %. Leur résultat est consigné dans `docs/accessibilite/audit-lot9.md`.

## Pourquoi un navigateur réel

Dans les tests Vitest (jsdom), il n'y a ni mise en page ni styles calculés : axe-core ne peut pas y mesurer les contrastes, l'un des défauts les plus fréquents. Le parcours Playwright, dans Chrome, le permet.
