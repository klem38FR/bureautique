// Édition : frappe, listes, formats, tableaux, historique
import {open,close,shot} from '../tools/t.mjs';
const {page,errors}=await open();let ko=0;
const H=()=>page.evaluate(()=>T.apps.texte.serialize().b.join('')),k=(...a)=>a.reduce((p,x)=>p.then(()=>page.keyboard.press(x)),Promise.resolve()),ty=s=>page.keyboard.type(s);
const is=(n,a,b)=>{const ok=b instanceof RegExp?b.test(a):a===b;if(!ok){ko++;console.log('ECHEC',n,'\n  obtenu ',a,'\n  attendu',String(b))}};
const neuf=async()=>{await page.evaluate(()=>T.newDoc('texte'));await page.waitForTimeout(80)};
const undoAll=async()=>{for(let i=0;i<60&&await page.evaluate(()=>T.apps.texte.canUndo());i++)await k('Control+z')};
const redoAll=async()=>{for(let i=0;i<60&&await page.evaluate(()=>T.apps.texte.canRedo());i++)await k('Control+y')};
await neuf();await ty('Bonjour ');await k('Control+b');await ty('gras');await k('Control+b');await ty(' fin');
is('gras',await H(),'<p>Bonjour <span style="font-weight:700;">gras</span> fin</p>');
await k('Enter');await ty('- un');await k('Enter');await ty('deux');await k('Tab');
is('liste',await H(),/<p data-l="d" data-li="1">un<\/p><p data-l="d" data-li="1">deux\t<\/p>$/);
await k('Backspace','Home','Tab');is('niveau',await H(),/data-lv="1">deux<\/p>$/);
await k('End','Enter','Enter','Enter');is('sortie liste',await H(),/deux<\/p><p><br><\/p>$/);
await ty('1. a');await k('Enter');await ty('b');is('num',await page.evaluate(()=>[...document.querySelectorAll('.tx-doc p[data-l=n]')].map(p=>p.dataset.n).join()),'1.,2.');
const h1=await H();await undoAll();is('annuler tout',await H(),'<p><br></p>');await redoAll();is('rétablir tout',await H(),h1);
await neuf();await ty('Premier paragraphe');await k('Enter');await ty('Second paragraphe');await k('Enter');await ty('Troisième');
await k('Control+a','Control+e');is('centrer',(await H()).match(/text-align:center/g)?.length,3);await k('Control+z');is('annuler centrer',/center/.test(await H()),false);
await k('Control+a','Delete');is('tout effacer',await H(),'<p><br></p>');await k('Control+z');is('retour',await H(),'<p>Premier paragraphe</p><p>Second paragraphe</p><p>Troisième</p>');
await k('Control+Home','Shift+ArrowRight','Shift+ArrowDown');await ty('X');is('remplacer multi',await H(),/^<p>X/);await k('Control+z');
await k('Control+Home','ArrowDown','Home','Backspace');is('fusion',await H(),'<p>Premier paragrapheSecond paragraphe</p><p>Troisième</p>');await k('Enter');is('scission',await H(),'<p>Premier paragraphe</p><p>Second paragraphe</p><p>Troisième</p>');
await k('ArrowUp','End','Delete');is('suppr fin',await H(),/^<p>Premier paragrapheSecond/);await k('Control+z');
await k('Control+Alt+1');is('titre1',await H(),/class="h1"/);await k('End','Enter');await ty('suite');is('après titre',await H(),/<\/p><p>suite<\/p>/);
await neuf();await ty('Il dit "bonjour" : l\'eau... voir www.exemple.fr ok');is('auto',await H(),'<p>Il dit «&nbsp;bonjour&nbsp;»&nbsp;: l’eau… voir <a href="https://www.exemple.fr">www.exemple.fr</a> ok</p>');
await k('Control+z','Control+z');
// tableau
await neuf();await page.click('#bar .tabs button:nth-child(2)');await page.waitForTimeout(60);await page.click('#tools button:has-text("Tableau")');await page.click('.tx-grid button[data-i="22"]');await page.waitForTimeout(80);
await ty('Nom');await k('Tab');await ty('Âge');await k('Tab');await ty('Ville');await k('Tab');await ty('Zoé');await k('Tab');await ty('9');await k('Tab','Tab');await ty('Ali');await k('Tab');await ty('41');await k('Tab','Tab');
is('Tab ajoute une ligne',await page.evaluate(()=>document.querySelectorAll('.tx-doc tr').length),4);
const cell=async(r,c)=>{const b=await page.evaluate(([r,c])=>{const q=document.querySelector('.tx-doc table').rows[r].cells[c].getBoundingClientRect();return[q.x+8,q.y+q.height/2]},[r,c]);return b};
const sel=async(a,b)=>{const p=await cell(...a),q=await cell(...b);await page.mouse.move(...p);await page.mouse.down();await page.mouse.move(q[0]+30,q[1],{steps:4});await page.mouse.up();await page.waitForTimeout(120)};
await sel([1,0],[2,1]);await shot(page,'texte/cellules.png');const btn=async t=>{await page.click(`#tools button[title^="${t}"]`,{timeout:3000});await page.waitForTimeout(90)};await btn('Fusionner');is('fusion cellules',await H(),/colspan="2" rowspan="2"><p>Zoé<\/p><p>9<\/p><p>Ali<\/p><p>41<\/p>/);
await btn('Ajouter une colonne');await btn('Ajouter une ligne');await btn('Fractionner');await page.waitForTimeout(60);const g=await page.evaluate(()=>[...document.querySelector('.tx-doc table').rows].map(r=>[...r.cells].reduce((a,c)=>a+c.colSpan,0)).join());is('grille',g,'4,4,1,4,4');
await undoAll();is('annuler tableau',await H(),'<p><br></p>');await redoAll();
await sel([1,1],[1,1]);
for(const [m,n] of [['Supprimer les colonnes','3,3,1,3,3'],['Supprimer les lignes','3,3,3']]){await btn('Insérer ou supprimer');await page.click(`.menu button:has-text("${m}")`);is(m,await page.evaluate(()=>[...document.querySelector('.tx-doc table').rows].map(r=>[...r.cells].reduce((a,c)=>a+c.colSpan,0)).join()),n)}
await shot(page,'texte/tableau.png');
// largeur de colonne
const w0=await page.evaluate(()=>document.querySelector('.tx-doc col').style.width),c0=await page.evaluate(()=>{const q=document.querySelector('.tx-doc td').getBoundingClientRect();return[q.right,q.y+8]});await page.mouse.move(c0[0]-20,c0[1]);await page.mouse.move(...c0);await page.mouse.down();await page.mouse.move(c0[0]+40,c0[1]);await page.mouse.up();is('largeur col',(await page.evaluate(()=>parseFloat(document.querySelector('.tx-doc col').style.width)))-parseFloat(w0),40);
// recherche et remplacement
await neuf();await ty('Été chaud. Un ete froid. ÉTÉ.');await k('Control+h');await page.waitForTimeout(80);await page.fill('#pane input >> nth=0','ete');await page.fill('#pane input >> nth=1','hiver');await page.waitForTimeout(260);await shot(page,'texte/recherche.png');await page.click('#pane button:has-text("Tout remplacer")');is('remplacer',await H(),'<p>hiver chaud. Un hiver froid. hiver.</p>');
// casse, exposant, couleur, reproduire
await page.click('.tx-doc p');await k('Control+a','Shift+F3');is('casse',await H(),/HIVER CHAUD/);await k('Control+=');is('indice',await H(),/<sub>/);await k('Control+Space');is('effacer',/<sub>/.test(await H()),false);
await k('Control+f');await page.waitForTimeout(50);await k('Escape');
// case à cocher
await neuf();await ty('[] tâche');const b=await page.evaluate(()=>{const q=document.querySelector('.tx-doc p').getBoundingClientRect();return[q.left-12,q.top+8]});await page.mouse.click(...b);is('coche',await H(),/data-ck="1"/);
// objets
await page.evaluate(async()=>{const c=document.createElement('canvas');c.width=300;c.height=200;const x=c.getContext('2d');x.fillStyle='#c33';x.fillRect(0,0,300,200);await T.apps.texte.receive({kind:'image',src:c.toDataURL(),w:300,h:200})});await page.waitForTimeout(150);await shot(page,'texte/image.png');
is('onglet image',await page.evaluate(()=>T.shell.tab),'img');const se=await page.evaluate(()=>{const q=document.querySelector('.tx-frame .se').getBoundingClientRect();return[q.x+5,q.y+5]});await page.mouse.move(...se);await page.mouse.down();await page.mouse.move(se[0]-100,se[1]-60);await page.mouse.up();is('taille image',await H(),/width: ?2[0-9]{2}px/);
await k('Delete');is('suppr image',/<img/.test(await H()),false);await k('Control+z');is('retour image',/<img/.test(await H()),true);is('image rendue',await page.evaluate(()=>document.querySelector('.tx-doc img').naturalWidth),300);
// copier / coller interne
await k('Control+a','Control+c','Control+End','Control+v');is('collage',(await H()).match(/<img/g).length,2);
await page.waitForTimeout(400);console.log(ko?ko+' échecs':'tout est bon',errors);await close();
