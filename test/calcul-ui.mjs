// Parcours de base dans le navigateur : node test/calcul-ui.mjs
import {open,close,shot} from '../tools/t.mjs';
const {page,errors}=await open();
await page.click('[data-new=calcul]');await page.waitForSelector('.calcul .ca-tabs button');
const K=page.keyboard;
for(const l of [['Produit','Qté','Prix'],['Pommes','12','1,5 €'],['Poires','8','2,25 €'],['Kiwis','20','0,4 €']]){for(const t of l){await K.type(t);await K.press('Tab')}await K.press('Enter')}
await K.type('Total');await K.press('Tab');await K.type('=som');await page.waitForTimeout(80);await shot(page,'calcul/ui-0.png');await K.press('Tab');await K.press('ArrowUp');await K.press('Shift+ArrowUp');await K.press('Shift+ArrowUp');await page.waitForTimeout(80);await shot(page,'calcul/ui-1.png');await K.press('Enter');
await page.waitForTimeout(200);
console.log(await page.evaluate(()=>{const C=T.calcul,f=T.fx;return [f.show(C.sh,4,1),f.editText(C.sh,4,1),C.sh.view.ar,C.sh.view.ac,document.activeElement.className]}));
await shot(page,'calcul/ui-2.png');
for(const t of ['ins','don','aff']){await page.evaluate(t=>T.tab(t),t);await page.waitForTimeout(80);await shot(page,'calcul/tab-'+t+'.png')}
console.log(errors);await close();
