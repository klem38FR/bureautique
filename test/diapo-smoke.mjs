// Ouvre chaque modèle, capture, exporte ; node test/diapo-smoke.mjs [modèle...]
import {open,close,shot,blob} from '../tools/t.mjs';
const {page,errors}=await open(), ids=process.argv.slice(2).length?process.argv.slice(2):['projet','cours','pitch','bilan','photos'];
for(const id of ids){await page.evaluate(i=>T.newDoc('diapo',i),id);await page.waitForTimeout(900);await shot(page,'diapo/ui-'+id+'.png');await blob(page,'pptx','out/diapo/'+id+'.pptx');
 await page.evaluate(()=>{const X=T.apps.diapo.x,D=X.D,k=.36,h=document.createElement('div');h.id='sheet';h.style.cssText='position:fixed;inset:0;z-index:999;background:#777;display:flex;flex-wrap:wrap;gap:8px;padding:8px;align-content:flex-start;overflow:hidden';D.slides.forEach((s,i)=>{const w=document.createElement('div');w.style.cssText=`width:${D.w*k}px;height:${D.h*k}px;overflow:hidden`;w.innerHTML=X.slideHtml(s,i,{});w.firstChild.style.transform=`scale(${k})`;h.append(w);X.fitIn(w,s)});document.body.append(h)});
 await page.setViewportSize({width:1420,height:820});await page.waitForTimeout(200);await shot(page,'diapo/sheet-'+id+'.png');await page.evaluate(()=>document.getElementById('sheet').remove());await page.setViewportSize({width:1024,height:480});}
console.log('erreurs:',errors);await close();
