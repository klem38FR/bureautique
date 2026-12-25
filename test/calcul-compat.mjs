// Écrit toutes les formules des tests unitaires dans un xlsx pour les comparer à LibreOffice
import fs from 'fs';import {open,close,shot,blob} from '../tools/t.mjs';
const src=fs.readFileSync(new URL('./calcul-fx.mjs',import.meta.url),'utf8'),F=[...src.matchAll(/f\((['"])((?:\\.|(?!\1).)*)\1;?\s*,/g)].map(m=>m[2].replace(/\\(.)/g,'$1'));
const {page,errors}=await open();await page.click('[data-new=calcul]');await page.waitForTimeout(300);
const n=await page.evaluate(F=>{const C=T.calcul,fx=T.fx;let bad=[];C.act(()=>{const D={A1:'1',A2:'2',A3:'3',A4:'4',A5:'texte',B1:'10',B2:'20',B3:'30',B4:'40',C1:'pomme',C2:'poire',C3:'Pomme',C4:'kiwi',D1:'01/01/2026',D2:'31/01/2026',D3:'15/03/2026',E1:'VRAI',F1:'5',F2:'3',F3:'5',F4:'9'};for(const a in D){const g=fx.parseRg(a,C.book,C.sh);fx.input(C.sh,g.r1,g.c1,D[a])}
 let r=9;for(const t of F){try{fx.input(C.sh,r,9,'='+t);fx.setV(C.sh,r,7,t)}catch(e){bad.push(t+e.message)}r+=6}});return [F.length,bad]},F);
console.log(n);await blob(page,'xlsx','out/calcul/compat.xlsx');console.log(errors);await close();
