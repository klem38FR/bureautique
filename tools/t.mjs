// Aide de test (tel:true = téléphone tactile, avec w:360,h:720). const {page,errors}=await open({cpu:1}); await page.click('[data-new=texte]')
import {createRequire} from 'module';import fs from 'fs';
const {chromium}=createRequire('/home/claude/.npm-global/lib/node_modules/playwright/package.json')('playwright');
const root=new URL('..',import.meta.url).pathname;let b;
export async function open({w=1024,h=480,cpu=1,tel=false}={}){b=await chromium.launch();const c=await b.newContext({viewport:{width:w,height:h},acceptDownloads:true,locale:'fr-FR',...tel?{deviceScaleFactor:2,isMobile:true,hasTouch:true}:{}});const page=await c.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(String(e.stack||e)));page.on('console',m=>m.type()==='error'&&errors.push(m.text()));
 await page.addInitScript(()=>{delete window.showSaveFilePicker;window.showSaveFilePicker=undefined});
 await page.goto('file://'+root+'index.html');await page.waitForSelector('#home:not([hidden]) .top');
 if(cpu>1){const s=await c.newCDPSession(page);await s.send('Emulation.setCPUThrottlingRate',{rate:cpu})}return{page,errors,ctx:c}}
export const close=()=>b.close();
export const shot=(page,p)=>page.screenshot({path:root+'out/'+p});
// Exporte le document courant : await blob(page,'docx','out/texte/x.docx')
export async function blob(page,ext,path){const s=await page.evaluate(async e=>{const x=await T.apps[T.shell.app].exportAs(e),a=new Uint8Array(await new Blob([x]).arrayBuffer());let r='';for(let i=0;i<a.length;i+=8192)r+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(r)},ext);fs.mkdirSync(root+path.split('/').slice(0,-1).join('/'),{recursive:true});fs.writeFileSync(root+path,Buffer.from(s,'base64'));return root+path}
