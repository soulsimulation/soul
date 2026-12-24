// The check of requests/help-word.md: help <word> names the pages that use it. node help-word.mjs <client checkout> <main>
import {spawnSync} from 'node:child_process';import {mkdtempSync,readFileSync,readdirSync,mkdirSync} from 'node:fs';import {join,resolve} from 'node:path';import {tmpdir} from 'node:os';
const [tree,base]=process.argv.slice(2).map(p=>resolve(p));const out=[];const ok=(n,c,d='')=>out.push([!!c,n,c?'':String(d).slice(0,300)]);
const run=(root,...w)=>{const T=mkdtempSync(join(tmpdir(),'c1.'));mkdirSync(join(T,'h'));const r=spawnSync(process.execPath,[join(root,'src/cli/souls.mjs'),...w],{cwd:T,env:{PATH:process.env.PATH,HOME:join(T,'h'),SOULS_HOME:join(T,'h/.souls'),TMPDIR:T,BRAIN_MODE:'fake'},encoding:'utf8',timeout:30000});return {out:r.stdout.replaceAll(T,'T'),err:r.stderr.replaceAll(T,'T'),code:r.status};};
const {INDEXED,SECOND}=await import(join(base,'src/help/pages.mjs'));const {COMMAND_WORDS}=await import(join(base,'src/cli/souls.mjs'));
const pages=[...INDEXED,...SECOND];const textOf=(root,p)=>readFileSync(join(root,'src/help',p+'.md'),'utf8').toLowerCase();
const text=Object.fromEntries(pages.map(p=>[p,textOf(tree,p)]));
// texts whose words are left out: whether they count as help pages is not said in the request
const aside=[readFileSync(join(tree,'skill/SKILL.md'),'utf8'),...readdirSync(join(tree,'src/help/harness')).map(f=>readFileSync(join(tree,'src/help/harness',f),'utf8')),...readdirSync(join(tree,'src/develop/pages')).map(f=>readFileSync(join(tree,'src/develop/pages',f),'utf8')),text.develop].join('\n').toLowerCase();
const tokens=t=>new Set(t.match(/(?<![\w-])[a-z]{6,}(?![\w-])/g)??[]);
const whole=new Map();for(const p of pages)for(const w of tokens(text[p]))whole.set(w,[...(whole.get(w)??[]),p]);
const fair=[...whole].filter(([w,ps])=>!aside.includes(w)&&!COMMAND_WORDS.has(w)&&!pages.includes(w)&&pages.filter(p=>text[p].includes(w)).length===ps.length).sort(([a],[b])=>a<b?-1:1);
// spread over pages and over the alphabet, only words main itself answers with help-topics
const pickOf=(n,k)=>{const seen=new Set(),got=[];for(const [w,ps] of fair.filter(([,ps])=>ps.length===n)){const key=ps.join();if(seen.has(key))continue;const b=run(base,'help',w);let j;try{j=JSON.parse(b.out)}catch{continue}if(j.code!=='help-topics')continue;seen.add(key);got.push([w,ps]);if(got.length===k)break;}return got;};
const named=s=>new Set([...s.matchAll(/help ([a-z][a-z-]*)/g)].map(m=>m[1]).filter(p=>pages.includes(p)));
const one=pickOf(1,8),two=pickOf(2,3),three=pickOf(3,2);
ok('words found to ask for',one.length>=6&&two.length>=2,JSON.stringify([one,two,three]));
for(const [w,ps] of [...one,...two,...three]){const r=run(tree,'help',w),n=named(r.out+r.err);ok(`help ${w} names exactly ${ps}`,ps.every(p=>n.has(p))&&n.size===ps.length,`${[...n]} | ${r.out}`);}
for(const [w,ps] of one.slice(0,2)){const W=w[0].toUpperCase()+w.slice(1),r=run(tree,'help',W),n=named(r.out+r.err);ok(`help ${W}: capitals alike`,ps.every(p=>n.has(p))&&n.size===ps.length,r.out);}
{const r=run(tree,'help','zyxwomble');let j={};try{j=JSON.parse(r.out)}catch{}ok('a word no page has: refused as today',j.ok===false&&j.code==='help-topics'&&!named(r.out).size,r.out);}
for(const w of [['help'],['help','find'],['help','safety'],['help','rule'],['help','schedule'],['help','harness','codex'],['walk','--help'],['help','skill']]){const a=run(tree,...w),b=run(base,...w);
 // a page's own text may be edited by the change: compared with the tree's file, not main's
 const page=w.length===2&&w[0]==='help'&&(pages.includes(w[1])||w[1]==='skill');
 ok(`${w.join(' ')} as today`,page?a.code===b.code&&a.out.trim().startsWith(readFileSync(w[1]==='skill'?join(tree,'skill/SKILL.md'):join(tree,'src/help',w[1]+'.md'),'utf8').trim().slice(0,60)):a.out===b.out&&a.code===b.code,a.out);}
const bad=out.filter(o=>!o[0]);for(const o of out)console.log(o[0]?'ok  ':'FAIL',o[1],o[2]);console.log(JSON.stringify({pass:!bad.length,ran:out.length,failed:bad.length}));process.exit(bad.length?1:0);
