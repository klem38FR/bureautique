// Aller-retour : modèle -> pptx -> import -> pptx, et comparaison du modèle de données
import {open,close,blob} from '../tools/t.mjs';import fs from 'fs';
const {page,errors}=await open();
for(const id of ['projet','cours','pitch','bilan','photos']){
 await page.evaluate(i=>T.newDoc('diapo',i),id);await page.waitForTimeout(500);await blob(page,'pptx','out/diapo/'+id+'.pptx');
 const b=fs.readFileSync('out/diapo/'+id+'.pptx').toString('base64');
 const diff=await page.evaluate(async b=>{const A=T.apps.diapo.x.D,a=Uint8Array.from(atob(b),c=>c.charCodeAt(0)),B=await T.apps.diapo.importFile(new File([a],'x.pptx'),'pptx');const out=[];
  const strip=o=>JSON.stringify(o,(k,v)=>['id','img','k','g','alt','cr','adj'].includes(k)||v===undefined||v===false&&k!=='bu'&&k!=='b'?undefined:v);
  const cmp=(a,b,p)=>{if(typeof a==='number'&&typeof b==='number'){if(Math.abs(a-b)>.6)out.push(p+': '+a+' -> '+b);return}if(a&&b&&typeof a==='object'&&typeof b==='object'){for(const k of new Set([...Object.keys(a),...Object.keys(b)])){if(['id','img','k','alt','g'].includes(k))continue;cmp(a[k],b[k],p+'.'+k)}return}if((a??null)!==(b??null)&&!(a===undefined&&b===false)&&!(a===''&&b===undefined))out.push(p+': '+JSON.stringify(a)?.slice(0,60)+' -> '+JSON.stringify(b)?.slice(0,60))};
  cmp(A.themeId,B.themeId,'theme');cmp(A.decor,B.decor,'decor');cmp(A.footer,B.footer,'footer');cmp(A.slides.length,B.slides.length,'n');A.slides.forEach((s,i)=>cmp({...s},{...B.slides[i]},'s'+(i+1)));return{n:out.length,out:out.slice(0,25),lay:!!B.layouts}},b);
 console.log(id,diff);}
console.log(errors);await close();
