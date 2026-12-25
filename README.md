# Trame

Suite bureautique légère, en français, qui fonctionne **hors ligne** dans le navigateur. Un seul logiciel, quatre modules :

| Module | Lit | Enregistre |
|---|---|---|
| Texte | docx, html, txt, md | docx, html, txt, md, PDF (impression) |
| Calcul | xlsx, csv, tsv | xlsx, csv, PDF (impression) |
| Diapo | pptx | pptx, png, PDF (impression) |
| PDF | pdf | pdf, txt, png |

Vos documents ne quittent pas votre ordinateur : il n'y a ni compte, ni serveur, ni statistiques.

## Utiliser

- **En ligne** : ouvrir l'adresse GitHub Pages du dépôt, puis « Installer » dans le menu du navigateur (Chrome ou Edge). Après la première visite, l'application marche sans réseau.
- **Sans installation** : télécharger le dépôt (Code > Download ZIP), décompresser, ouvrir `index.html`.

Navigateurs visés : Chrome ou Edge 109 et suivants, Firefox 115 et suivants. Conçu pour des machines modestes (processeur Atom, 1 Go de mémoire, écran 1024x600).

Enregistrez vos fichiers : la copie de travail automatique reste dans le navigateur et disparaît si vous en effacez les données.

## Mettre en ligne

Settings > Pages > Deploy from a branch > `main` / `(root)`.

## Développer

Pas d'étape de compilation : `index.html` charge `js/` et `css/`. Chaque module est chargé à la demande. Après une modification, lancer `node tools/build.mjs .` : il régénère `sw.js` (version du cache). Les règles communes sont dans `CONTRAT.md`.

## Composants tiers

JSZip (MIT ou GPLv3), pdf.js (Apache 2.0), pdf-lib (MIT), icônes Lucide (ISC). Licences dans `vendor/`.
