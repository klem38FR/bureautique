// Assemble l'application dans un dossier publiable : node tools/build.mjs <destination>
import fs from 'fs';import path from 'path';import {createHash} from 'crypto';
const root=new URL('..',import.meta.url).pathname,out=path.resolve(process.argv[2]);
const files=['index.html','manifest.webmanifest',...['css','js','vendor','img'].flatMap(d=>fs.readdirSync(root+d,{recursive:true}).filter(f=>fs.statSync(root+d+'/'+f).isFile()).map(f=>d+'/'+f))].sort();
const h=createHash('sha256');
for(const f of files){const b=fs.readFileSync(root+f);h.update(f).update(b);fs.mkdirSync(path.dirname(out+'/'+f),{recursive:true});if(path.resolve(root)!==out)fs.writeFileSync(out+'/'+f,b)}
const sw=fs.readFileSync(root+'tools/sw.modele.js','utf8');h.update(sw);const v=h.digest('hex').slice(0,12);
fs.writeFileSync(out+'/sw.js',sw.replace('__VERSION__',v).replace('__FICHIERS__',JSON.stringify(['./',...files.filter(f=>!/LICENCE/.test(f))],null,1)));
fs.writeFileSync(out+'/.nojekyll','');
console.log(v,files.length+' fichiers',(files.reduce((a,f)=>a+fs.statSync(root+f).size,0)/1024).toFixed(0)+' Ko');
