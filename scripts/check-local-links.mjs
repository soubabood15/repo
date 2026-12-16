import fs from 'node:fs';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
const ignored=new Set(['.git','node_modules','.wrangler','backups','downloads']);
function* files(dir){for(const item of fs.readdirSync(dir,{withFileTypes:true})){if(ignored.has(item.name))continue;const p=path.join(dir,item.name);if(item.isDirectory())yield*files(p);else yield p}}
const missing=[];
function check(file,ref){if(!ref||/^(?:https?:|data:|blob:|mailto:|tel:|#|\/\/)/.test(ref)||/[${}]/.test(ref))return;ref=ref.split(/[?#]/)[0];if(!ref)return;const target=path.resolve(ref.startsWith('/')?root:path.dirname(file),ref.replace(/^\//,''));if(!fs.existsSync(target))missing.push(`${path.relative(root,file)} → ${ref}`)}
for(const file of files(root)){
 const text=fs.readFileSync(file,'utf8');
 if(file.endsWith('.html'))for(const m of text.matchAll(/(?:src|href)=["']([^"']+)["']/g))check(file,m[1]);
 if(/\.(?:js|mjs)$/.test(file))for(const m of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?)["'](\.[^"']+)["']/g))check(file,m[1]);
 if(file.endsWith('.css'))for(const m of text.matchAll(/url\(["']?([^)'"\s]+)["']?\)/g))check(file,m[1]);
}
if(missing.length){console.error(missing.join('\n'));process.exitCode=1}else console.log('Local HTML, stylesheet and module links resolve.');
