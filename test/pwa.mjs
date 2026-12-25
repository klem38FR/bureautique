import {createRequire} from 'module';import {spawn} from 'child_process';
const {chromium}=createRequire('/home/claude/.npm-global/lib/node_modules/playwright/package.json')('playwright');
const srv=spawn('python3',['-m','http.server','8137','-d','/tmp/site'],{stdio:'ignore'});await new Promise(r=>setTimeout(r,1200));
const b=await chromium.launch(),c=await b.newContext({viewport:{width:1024,height:480}}),p=await c.newPage(),err=[];p.on('pageerror',e=>err.push(String(e)));
await p.goto('http://localhost:8137/bureautique/');await p.evaluate(()=>navigator.serviceWorker.ready);await p.waitForTimeout(6000);
const s=await c.newCDPSession(p);console.log('installable:',JSON.stringify((await s.send('Page.getInstallabilityErrors')).installabilityErrors),'manifeste:',JSON.stringify((await s.send('Page.getAppManifest')).errors));
srv.kill();await new Promise(r=>setTimeout(r,300));
await p.reload();console.log('hors ligne, accueil:',await p.locator('#home h2').allTextContents());
for(const id of ['texte','calcul','diapo','pdf']){try{await p.evaluate(()=>T.home());await p.click(`[data-new=${id}]`,{timeout:4000});await p.waitForSelector('.app.'+id,{timeout:15000});await p.waitForTimeout(500);console.log('hors ligne',id,'ok')}catch(e){console.log('hors ligne',id,'KO',e.message.split('\n')[0])}}
console.log(err);await b.close();
