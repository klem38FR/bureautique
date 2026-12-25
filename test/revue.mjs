import {open,close,shot,blob} from '../tools/t.mjs';import {execSync} from 'child_process';
const {page,errors}=await open();const EX={texte:'docx',calcul:'xlsx',diapo:'pptx'};
for(const id of Object.keys(EX))for(const tpl of await page.evaluate(i=>[null,...T.shell.TPL[i].map(x=>x[0])],id)){await page.evaluate(([i,t])=>T.newDoc(i,t),[id,tpl]);await page.waitForTimeout(900);await shot(page,`rev-${id}-${tpl||'vierge'}.png`);await blob(page,EX[id],`out/rev/${id}-${tpl||'vierge'}.${EX[id]}`)}
console.log('erreurs',errors);await close();
