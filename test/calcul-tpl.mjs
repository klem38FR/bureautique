// Modèles : ouverture, captures, export xlsx
import {open,close,shot,blob} from '../tools/t.mjs';
const {page,errors}=await open({h:600});
for(const id of ['budget','suivi','devis','planning','notes']){await page.evaluate(id=>T.newDoc('calcul',id),id);await page.waitForTimeout(500);await shot(page,'calcul/tpl-'+id+'.png');
 const bad=await page.evaluate(()=>{const o=[];for(const s of T.calcul.book.sheets)for(const [q,k] of s.ch)for(let i=0;i<256;i++)if(k.v[i] instanceof T.fx.Err)o.push(s.name+'!'+T.fx.addr(((q&4095)<<8)+i,q>>12)+k.v[i]);return o});console.log(id,bad);
 if(id==='suivi'){await page.click('.ca-tabs button:nth-child(2)');await page.waitForTimeout(200);await shot(page,'calcul/tpl-suivi2.png')}
 await blob(page,'xlsx','out/calcul/'+id+'.xlsx')}
console.log(errors);await close();
