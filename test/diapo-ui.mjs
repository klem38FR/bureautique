// Interactions réelles : saisie, mise en forme, objets, tableau, annulation, vues
import {open,close,shot} from '../tools/t.mjs';
const {page,errors}=await open();let bad=0;const ok=(c,m,x='')=>{if(!c)bad++;console.log(c?'ok  ':'KO  ',m,c?'':JSON.stringify(x))};
const D=()=>page.evaluate(()=>{const X=T.apps.diapo.x;return{D:{...X.D,theme:undefined},cur:X.cur,sel:X.sel,ed:!!X.ed}});const S=async()=>{const d=await D();return d.D.slides[d.cur]};const k=s=>page.keyboard.press(s),w=t=>page.waitForTimeout(t);
const fl=()=>page.evaluate(()=>{T.apps.diapo.serialize()});
const ctr=async s=>{const b=await page.locator(s).first().boundingBox();return[b.x+b.width/2,b.y+b.height/2]};
await page.click('[data-new=diapo]');await w(400);await shot(page,'diapo/t-vierge.png');
await page.mouse.click(...await ctr('.di-s .ob:nth-of-type(3)'));await w(50);ok((await D()).ed,'clic sur un espace réservé : saisie');
await page.keyboard.type('Bonjour le monde');await fl();let s=await S();ok(JSON.stringify(s.objs[0].p)==='[{"r":[{"t":"Bonjour le monde"}]}]'||JSON.stringify(s.objs[1].p).includes('Bonjour'),'texte saisi',s.objs);
await k('Control+Shift+ArrowLeft');await k('Control+b');await fl();s=await S();let o=s.objs.find(o=>JSON.stringify(o.p||'').includes('Bonjour'));ok(o.p[0].r.length===2&&o.p[0].r[1].t==='monde'&&o.p[0].r[1].b===false,'gras inversé sur le mot sélectionné',o.p);
await k('End');await k('Enter');await page.keyboard.type('Ligne deux');await k('Shift+Enter');await page.keyboard.type('suite');await fl();s=await S();o=s.objs.find(o=>JSON.stringify(o.p||'').includes('Bonjour'));ok(o.p.length===2&&o.p[1].r.map(r=>r.t).join('')==='Ligne deux\nsuite','paragraphe et saut de ligne',o.p);
await k('Home');await k('Backspace');await fl();s=await S();o=s.objs.find(o=>JSON.stringify(o.p||'').includes('Bonjour'));ok(o.p[1].r.map(r=>r.t).join('')==='Ligne deuxsuite','suppression du saut',o.p);
await k('Control+z');await w(30);await k('Control+z');await w(30);await k('Control+z');await w(30);await shot(page,'diapo/t-saisie.png');for(let i=0;i<12;i++)await k('Control+z');await fl();s=await S();ok(s.objs.every(o=>!o.p?.length||!o.p[0].r.length),'tout annulé',s.objs);for(let i=0;i<15;i++)await k('Control+y');await fl();s=await S();ok(JSON.stringify(s.objs).includes('deuxsuite'),'tout rétabli',s.objs);
await k('Escape');await k('Escape');await k('Control+m');await w(80);let d=await D();ok(d.D.slides.length===2&&d.cur===1&&d.D.slides[1].layout==='content','nouvelle diapo',d.cur);
await page.mouse.click(...await ctr('.di-s .ob >> nth=0'));await page.keyboard.type('Titre deux');await k('Control+Enter');await page.keyboard.type('Un');await k('Enter');await k('Tab');await page.keyboard.type('Sous un');await k('Enter');await k('Shift+Tab');await page.keyboard.type('Deux');await k('Enter');await page.keyboard.type('1. Numéro');await fl();s=await S();ok(JSON.stringify(s.objs[1].p.map(p=>[p.l||0,p.r.map(r=>r.t).join('')]))==='[[0,"Un"],[1,"Sous un"],[0,"Deux"],[0,"1. Numéro"]]','puces à niveaux',s.objs[1].p);await shot(page,'diapo/t-puces.png');
await k('Control+a');await page.keyboard.type('Remplacé');await fl();s=await S();ok(s.objs[1].p.length===1&&s.objs[1].p[0].r[0].t==='Remplacé','sélection sur plusieurs paragraphes remplacée',s.objs[1].p);await k('Control+z');
await k('Escape');await k('Escape');
// formes
await page.evaluate(()=>T.tab('insertion'));await w(60);await page.click('#tools [title="Formes"]');await page.click('.pop [title="Ellipse"]');const sb=await page.locator('.di-wr').boundingBox();const P=(x,y)=>[sb.x+x*sb.width,sb.y+y*sb.height];
await page.mouse.move(...P(.6,.5));await page.mouse.down();await page.mouse.move(...P(.8,.8),{steps:5});await page.mouse.up();await w(60);d=await D();s=await S();o=s.objs.at(-1);ok(o.geom==='ellipse'&&Math.abs(o.x-768)<4&&Math.abs(o.w-256)<6,'forme tracée',o);
await page.mouse.move(...P(.7,.65));await page.mouse.down();await page.mouse.move(...P(.5,.6),{steps:6});await page.mouse.up();await w(60);s=await S();let o2=s.objs.at(-1);ok(Math.abs(o2.x-(o.x-256))<12,'déplacée',o2);
await k('Control+d');await w(60);s=await S();ok(s.objs.length===4,'dupliquée');await k('ArrowRight');await k('ArrowRight');s=await S();ok(s.objs[3].x-s.objs[2].x===36,'flèches',[s.objs[3].x,s.objs[2].x]);
await page.mouse.click(...P(.05,.95));await page.mouse.move(...P(.3,.3));
await page.evaluate(()=>{const X=T.apps.diapo.x;X.select(X.S().objs.slice(2).map(o=>o.id))});await k('Control+g');await w(60);s=await S();ok(s.objs[2].g&&s.objs[2].g===s.objs[3].g,'groupées');
const h=await page.locator('.di-h.se').boundingBox();await page.mouse.move(h.x+5,h.y+5);await page.mouse.down();await page.mouse.move(h.x+45,h.y+45,{steps:5});await page.mouse.up();await w(60);let s2=await S();ok(s2.objs[2].w>s.objs[2].w*1.1,'groupe redimensionné',[s.objs[2].w,s2.objs[2].w]);
const r=await page.locator('.di-h.rot').boundingBox();await page.mouse.move(r.x+5,r.y+5);await page.mouse.down();await page.mouse.move(r.x+80,r.y+30,{steps:5});await page.mouse.up();await w(60);s2=await S();ok(s2.objs[2].rot>5,'groupe pivoté',s2.objs[2].rot);await shot(page,'diapo/t-groupe.png');
await k('Delete');s=await S();ok(s.objs.length===2,'supprimé');
// tableau
await page.click('#tools [title="Tableau"]');await page.click('.di-grid button:nth-child(20)');await w(80);await page.keyboard.type('A1');await k('Tab');await page.keyboard.type('B1');await k('Shift+Tab');await page.keyboard.type('X');await fl();s=await S();o=s.objs.find(o=>o.type==='table');ok(o.cells.length===3&&o.cols.length===4&&o.cells[0][0].p[0].r[0].t==='X'&&o.cells[0][1].p[0].r[0].t==='B1','tableau : saisie et Tab',o.cells[0]);
await k('Escape');const c1=await page.locator('.di-s td >> nth=4').boundingBox(),c2=await page.locator('.di-s td >> nth=9').boundingBox();await page.mouse.move(c1.x+10,c1.y+8);await page.mouse.down();await page.mouse.move(c2.x+20,c2.y+8,{steps:6});await page.mouse.up();await w(150);await shot(page,'diapo/t-tableau.png');await page.evaluate(()=>{T.tab('tableau')});await w(80);await page.click('#tools [title="Fusionner les cellules sélectionnées"]');await w(60);s=await S();o=s.objs.find(o=>o.type==='table');ok(o.cells[1][0].cs===2&&o.cells[1][0].rs===2&&o.cells[2][1].m===1,'fusion',o.cells[1]);
await page.evaluate(()=>{T.tab('tableau')});await w(60);await page.click('#tools [title="Ajouter"]');await page.click('.menu >> text=Ligne en dessous');await w(60);s=await S();o=s.objs.find(o=>o.type==='table');ok(o.rows.length===4,'ligne ajoutée',o.rows);
// disposition
await page.evaluate(()=>{T.apps.diapo.x.select([])});await page.evaluate(()=>T.tab('accueil'));await w(60);await page.click('#tools [title^="Nouvelle diapo ou autre"]');await w(80);await shot(page,'diapo/t-dispo.png');await page.click('text=Changer cette diapo');await page.click('.di-lay [title="Deux contenus"]');await w(80);s=await S();ok(s.layout==='two'&&s.objs.some(o=>o.type==='table')&&JSON.stringify(s).includes('Titre deux'),'disposition changée sans perte',s);await shot(page,'diapo/t-deux.png');
// vues
await page.evaluate(()=>T.apps.diapo.x.setView('plan'));await w(500);await shot(page,'diapo/t-plan.png');await page.evaluate(()=>T.apps.diapo.x.setView('sort'));await w(300);await shot(page,'diapo/t-trieuse.png');await page.evaluate(()=>T.apps.diapo.x.setView('normal'));
// glisser une vignette
const t2=await page.locator('.di-t[data-i="1"] .di-tb').boundingBox(),t1=await page.locator('.di-t[data-i="0"] .di-tb').boundingBox();await page.mouse.move(t2.x+30,t2.y+30);await page.mouse.down();await page.mouse.move(t1.x+30,t1.y+4,{steps:6});await page.mouse.up();await w(100);d=await D();ok(d.D.slides[0].layout==='two'&&d.cur===0,'vignette déplacée',d.cur);
// copier-coller
await page.evaluate(()=>{const X=T.apps.diapo.x;T.apps.diapo.focus();X.select([X.S().objs.find(o=>o.type==='table').id])});await k('Control+c');await k('PageDown');await k('Control+v');await w(200);s=await S();ok(s.objs.some(o=>o.type==='table'),'tableau collé sur une autre diapo',s.objs);
await k('Control+Shift+f');await w(400);await shot(page,'diapo/t-format.png');
console.log(bad?bad+' ECHECS':'TOUT OK',errors);await close();
