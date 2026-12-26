# Bureautique - contrat commun aux trois outils

Suite bureautique **hors ligne**, ouverte en `file://` depuis un dossier (index.html). Interface en français. Un seul outil en mémoire à la fois.

## Machine cible (contrainte dure)
Eee PC : Intel Atom 1,6 GHz, **1 Go de RAM au total**, écran **1024x600** (environ 1024x480 utiles), Windows 7.
Navigateurs : **Chrome 109 et Firefox 115**. INTERDITS : `light-dark()`, `color-mix()`, imbrication CSS, `:has()`, container queries, `Object.groupBy`, `Promise.withResolvers`, `Set.prototype.union`, modules ES (cassés en file://), `fetch` de fichiers locaux, workers à partir de fichiers. Aucun accès réseau, aucune police en ligne, aucune bibliothèque ajoutée (seul JSZip via `await T.zip()`).
Performance :
- pas d'animation, d'ombre floue, de filter, de backdrop-filter, de transition ;
- frappe et sélection : travail minimal par touche (viser < 5 ms sur cette machine de dev), le reste différé avec T.debounce ou requestIdleCallback ;
- pas de layout thrashing, pas de reconstruction complète du DOM quand un élément change ; virtualiser les longues listes ;
- pas d'écouteurs, minuteries ou gros objets laissés après `unmount()` (les écouteurs sur document/window doivent être retirés) ;
- annulation bornée en mémoire (différences plutôt que copies complètes ; images partagées par référence, jamais dupliquées dans l'historique) ;
- cible : `js/<outil>.js` <= 130 Ko non minifié, lisible, sans doublon avec le socle. Import/export volumineux possible dans un second fichier `js/<outil>-io.js` chargé à la demande par `T.load`.

## Style : minimaliste
Une barre de 32 px (Fichier, onglets, nom, annuler, rétablir, recherche, enregistrer), UNE ligne d'outils de 36 px, l'espace de travail, une barre d'état de 23 px. 3 à 5 onglets par outil, libellés d'un mot ; surtout des icônes seules avec `tip`. Les fonctions avancées vont dans des menus, dialogues (`T.dialog`, `T.form`) ou le volet (`T.pane`), jamais dans une deuxième barre. Ce qui ne tient pas passe tout seul dans « ... ».
Utiliser les variables CSS du socle (--bg --panel --panel2 --line --ink --ink2 --hover --app --soft) et ses classes (.btn .in .c .row .note .menu). Tout CSS d'outil est préfixé par `.texte`, `.calcul` ou `.diapo` (la racine porte cette classe) ; éléments ajoutés au volet/dialogue : préfixe de classe `tx-`, `ca-` ou `di-`. Le document reste blanc.
Vocabulaire commun obligatoire : onglets « Accueil », « Insertion », puis propres à l'outil, « Affichage » en dernier ; contextuels (Tableau, Image, Forme, Graphique) avec `when`. Dans Accueil, ordre des groupes : Presse-papiers (coller, couper, copier, reproduire la mise en forme), Police (police, taille, G, I, S, barré, couleur du texte, surlignage/remplissage), Alignement, puis spécifique. Icônes communes : clipboard-paste scissors copy paintbrush bold italic underline strikethrough baseline (couleur du texte) highlighter (surlignage) paint-bucket (remplissage) text-align-start text-align-center text-align-end text-align-justify image table-2 chart-column shapes link search. Jamais de tiret cadratin dans les textes (trait d'union). Pas d'emoji.

## Fichiers
Lire `js/core.js`, `js/shell.js`, `js/charts.js`, `js/shapes.js`, `css/suite.css` AVANT d'écrire. Ne PAS les modifier (sauf bug bloquant avéré : le signaler dans le compte rendu final, sans corriger). Chaque agent n'écrit que : `js/<id>.js`, `js/<id>-io.js`, `css/<id>.css`, `icons/<id>.txt` (noms Lucide), `test/<id>*.mjs`, `out/<id>/`.
Icônes : ajouter les noms dans `icons/<id>.txt` puis `NODE_PATH=/home/claude/.npm-global/lib/node_modules node tools/icons.mjs` (recherche : `... tools/icons.mjs find align`).

## Un outil = un script classique dans un bloc `{ ... }`
```js
{
const app = {
  id:'texte',                       // 'texte' | 'calcul' | 'diapo'
  root:null,                        // posé par le châssis
  formats:[{ext:'docx',label:'Document Word',mime:'...'}, ...],   // le premier = Ctrl+S
  zoom:1, setZoom(z){}, fit(){},    // fit facultatif
  ribbon:[{id,label,when?,groups:[{label,when?,controls:[...]}]}],
  shortcuts:[{keys:'Ctrl+B',label:'Gras',run(){}}],   // format 'Ctrl+Alt+Maj+X' ; sans run = documentation seule
  mount(root){}, unmount(){},       // construire / tout libérer
  newDoc(tpl){ return data },       // tpl = null (vierge) ou un id de modèle listé dans T.shell.TPL (js/shell.js). Contenu français crédible et utile, prêt à remplir.
  load(data){}, serialize(){ return data },  // data = objet clonable (IndexedDB), images en dataURL
  async exportAs(ext){ return Blob }, async importFile(file, ext){ return data }, // peut être appelé avant mount
  undo(){}, redo(){}, canUndo(){}, canRedo(){},
  focus(){}, resize(){},            // resize : le volet s'est ouvert/fermé (écouter aussi window resize)
  async receive(payload){},         // insère un contenu envoyé par un autre outil
  print(){}, themeId(){ return 'trame' }, fileItems(){ return [items de menu] } // facultatifs
};
T.register(app);
}
```
Contrôles d'outils : voir `ctl` dans shell.js. Services : `T.changed()` après chaque modification (déclenche copie auto + rafraîchissement), `T.refresh()` quand la sélection change (regroupé par image), `T.status([...])`, `T.pane`, `T.popover`, `T.menu(ancre ou {x,y}, items)`, `T.dialog`, `T.form`, `T.confirm`, `T.toast`, `T.paletteEl`, `T.shapesEl`, `T.pickImage`, `T.loadImage`, `T.cleanHtml` (obligatoire sur tout HTML externe), `T.chart.*`, `T.shape*`, `T.fonts/fontCss/fontName/fontSizes`, `T.themes`, `T.xesc`, `T.zip/zipBlob`.
Les boutons d'outils ne prennent pas le focus, mais les champs (taille de police, dialogues) oui : mémoriser la sélection.
Sécurité : tout texte venu d'un fichier passe par textContent ou T.esc avant innerHTML.

## Échanges
À la copie : placer aussi une charge utile dans `T.setClip(payload)` ; au collage, lire `clipboardData` (le bouton Coller utilise T.clip, sinon `navigator.clipboard.read?.()` dans un try, sinon toast « Utilisez Ctrl+V »). Chaque outil a dans Insertion un menu « Envoyer » (icône send) avec `T.sendTo('diapo'|'texte'|'calcul', payload)` quand c'est pertinent. `receive` accepte tous les types décrits au-dessus de `T.setClip` dans shell.js.

## Fichiers Office
Écrits à la main (OOXML + JSZip), valides pour Word/Excel/PowerPoint : ordre des éléments conforme au schéma, [Content_Types], relations, docProps. Graphiques natifs via `T.chart.xml`. Import tolérant (ne jamais planter ; ignorer l'inconnu). Aller-retour export -> import fidèle.

## Tests
`tools/t.mjs` : `import {open,close,shot,blob} from '../tools/t.mjs'`. Lancer un seul navigateur à la fois (2 coeurs partagés par trois agents). Valider les fichiers produits : `soffice --headless -env:UserInstallation=file:///tmp/lo-<id> --convert-to pdf`, puis pdftoppm et REGARDER l'image ; relire avec python-docx/openpyxl/python-pptx ; ouvrir aussi un fichier créé par ces bibliothèques. Tester à 1024x480, avec un gros document et `cpu:12` (CPU ralenti 12x) en mesurant la latence. Ne jamais appuyer sur un test qui passe sans avoir vérifié à l'écran.

## Ajouts (module PDF et PWA)
Bureautique est UN logiciel à quatre modules : Texte, Calcul, Diapo, PDF. Il tourne en `file://` ET en https comme PWA (sw.js met tout en cache). `T.store.list()` ne renvoie que les métadonnées ; `T.store.putFile/getFile(docId, nom, blob)` garde les gros binaires immuables hors de la copie automatique.

## Ajouts (téléphone, partage, numérisation)
- `T.m` (largeur de 700 px au plus) et `T.tc` (pointeur tactile), classes `m` et `tc` sur `<html>`. Sur téléphone : barre haute de 48 px (menu, nom, annuler, rétablir, partager, enregistrer), puis en bas état, ligne d'outils défilante et onglets. Le bouton à droite des outils ouvre tous les outils de l'onglet avec leur nom (`label`, sinon `tip` jusqu'au premier « : »). `T.popover`/`T.menu` deviennent des feuilles, `T.dialog` se cale en bas.
- Cibles tactiles d'au moins 44 px, champs à 16 px. Un appui choisit, un glissement fait défiler ; seul l'objet déjà choisi se déplace au doigt. Un outil peut fournir `abort()` : geste en cours abandonné quand un second doigt se pose (le pincement est géré par le châssis).
- `T.shareDoc(ext)` et `T.shareFile(blob, nom, mime)` : partage système. `T.scan(fichiers?)` : numérisation (`js/scan.js`), pages reçues par `T.apps.pdf.addScans`.
- L'application s'appelait Trame : la base IndexedDB `trame`, les clés `trame*`, l'identifiant de thème `trame` et la lecture des styles « Trame » dans les fichiers Office sont gardés pour ne perdre aucun document.
