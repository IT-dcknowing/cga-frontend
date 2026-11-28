# Guides utilisateurs (étape 9.8)

Un guide court par espace, pour les utilisateurs finaux :

| Source | Public |
|---|---|
| `guide-cncga.html` | Présidente et agents du CNCGA |
| `guide-cga.html` | Gérant et agents d'un CGA |
| `guide-adherent.html` | Adhérents (espace mobile) |
| `guide-plateforme.html` | Administrateur de la plateforme (équipe technique) |

## Mettre à jour un guide

1. Modifier le fichier HTML. Les guides ne décrivent que ce qui est livré : ajouter une section quand un écran arrive (bancabilité, Compta Flow, accès support…).
2. Régénérer les PDF avec LibreOffice :

   ```powershell
   $env:LIBREOFFICE_BIN = "C:\chemin\vers\LibreOffice\program\soffice.com"   # sinon « soffice » du PATH
   npm run guides:pdf
   ```

   Les PDF sont écrits dans `docs/guides/pdf/`.
