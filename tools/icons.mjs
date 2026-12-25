// Génère js/icons.js depuis les listes icons/*.txt (noms Lucide en kebab-case, un par ligne)
import fs from 'fs';import {createRequire} from 'module';
const R=createRequire('/home/claude/.npm-global/lib/node_modules/react-icons/package.json');
const lu=R('react-icons/lu'),{renderToStaticMarkup}=R('react-dom/server'),React=R('react');
const root=new URL('..',import.meta.url).pathname,out={},bad=[];
for(const f of fs.readdirSync(root+'icons').filter(f=>f.endsWith('.txt')))for(const n of fs.readFileSync(root+'icons/'+f,'utf8').split(/\s+/).filter(Boolean)){
 const k='Lu'+n.split('-').map(s=>s[0].toUpperCase()+s.slice(1)).join('');
 if(!lu[k]){bad.push(f+': '+n);continue}
 out[n]=renderToStaticMarkup(React.createElement(lu[k])).replace(/^<svg[^>]*>|<\/svg>$/g,'');
}
fs.writeFileSync(root+'js/icons.js','/* Icônes Lucide (licence ISC), générées par tools/icons.mjs */\nwindow.T_ICONS='+JSON.stringify(out,null,0).replace(/","/g,'",\n"')+';\n');
console.log(Object.keys(out).length+' icônes',bad.length?'INCONNUES: '+bad.join(', '):'');
if(process.argv[2]==='find')console.log(Object.keys(lu).filter(k=>k.toLowerCase().includes(process.argv[3].toLowerCase())).join(' '));
