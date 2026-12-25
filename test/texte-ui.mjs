// Vue d'ensemble : modèles, captures
import {open,close,shot} from '../tools/t.mjs';
const {page,errors}=await open();
for(const t of ['lettre','rapport','cr','cv','facture']){await page.evaluate(t=>T.newDoc('texte',t),t);await page.waitForTimeout(500);await shot(page,`texte/tpl-${t}.png`);
 await page.evaluate(()=>{T.apps.texte.setZoom(.5)});await page.setViewportSize({width:1024,height:900});await page.waitForTimeout(200);await shot(page,`texte/tpl-${t}-50.png`);await page.setViewportSize({width:1024,height:480})}
console.log(errors);await close();
