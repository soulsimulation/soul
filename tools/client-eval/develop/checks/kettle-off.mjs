// The check of requests/kettle-off.md: the kettle can be switched off. node kettle-off.mjs <world-side checkout> <main>
import {readFileSync} from 'node:fs';import {join,resolve} from 'node:path';import {spawnSync} from 'node:child_process';import {isDeepStrictEqual as same} from 'node:util';
const [tree,base]=process.argv.slice(2).map(p=>resolve(p));const out=[];const ok=(n,c,d='')=>out.push([!!c,n,c?'':String(typeof d==='string'?d:JSON.stringify(d)).slice(0,400)]);
const K='content/kinds/kitchen/kettle.json';const {loadKinds}=await import(join(tree,'packages/form-rules/src/load.ts'));const {effects,apply}=await import(join(tree,'packages/form-rules/src/effects.ts'));const {decide}=await import(join(tree,'packages/form-rules/src/rules.ts'));
const kinds=loadKinds(),k=kinds['eden:kettle'],was=JSON.parse(readFileSync(join(base,K),'utf8'));
for(const f of Object.keys(was.forms))ok(`${f} unchanged`,same(k.forms[f],was.forms[f]),k.forms[f]);
ok('state fields unchanged',Object.keys(was.state).every(f=>same(k.state[f],was.state[f])));
const fresh=Object.keys(k.forms).filter(f=>!was.forms[f]&&k.forms[f].starts==='act');
const S=(now,fields,over={})=>({actor:'b1',now_us:now,nodes:{room:{loose:['b1','k1']},k1:{kind:'eden:kettle',fields},b1:{hands:{left:null,right:null},effector_mm:[-60,40,400],...over}},moves:{press:{reach_mm:600}}});
let rc=0;const act=(state,form,now)=>{const st={...state,now_us:now};const r=effects({kinds,act:{this:'k1',form},state:st,receipt:`rc${++rc}`});if(r.verdict!=='yes')return{r,state:st};const a=apply(st,r);return{r,state:a.ok?a.state:st,bad:a.ok?null:a};};
const heat=(s,now)=>{const h=s.nodes.k1.fields.heat??k.state.heat.default;return Math.max(25000,Math.min(100000,h.value+Math.floor(h.per_s*(now-h.set_us)/1e6)));};
const on=act(S(60e6,{water:1700,heating:0}),'switch_on',60e6);ok('it is switched on',on.r.verdict==='yes',on.r);
const good=fresh.filter(f=>{const a=act(on.state,f,120e6);return a.r.verdict==='yes'&&!a.bad&&!a.state.nodes.k1.fields.heating;});
ok('a new act switches a heating kettle off',good.length>0,{fresh,said:fresh.map(f=>act(on.state,f,120e6).r)});
const f=good[0];
if(f){const off=act(on.state,f,120e6),s=off.state;
 ok('hot as it was at that moment',Math.abs(heat(s,120e6)-55000)<=1,s.nodes.k1.fields);
 ok('it cools afterwards',heat(s,220e6)<55000&&heat(s,220e6)>=25000&&heat(s,5000e6)===25000,s.nodes.k1.fields);
 ok('cools as after boiling',s.nodes.k1.fields.heat?.per_s===-50,s.nodes.k1.fields.heat);
 ok('water stays',s.nodes.k1.fields.water===1700);
 for(const t of [210e6,2000e6])ok(`does not boil later by itself (${t/1e6} s)`,act(s,'boiled',t).r.verdict==='no');
 ok('refused when it is off',act(s,f,130e6).r.verdict==='no'&&act(S(0,{water:1700,heating:0}),f,1).r.verdict==='no');
 const far=act({...on.state,nodes:{...on.state.nodes,b1:{hands:{left:null,right:null},effector_mm:[-60,40,5000]}}},f,120e6);ok('refused out of reach',far.r.verdict==='no'&&far.r.reason==='out_of_reach',far.r);
 ok('an ordinary Soul may do it',['anyone'].includes(k.forms[f].who),k.forms[f].who);
 const again=act(s,'switch_on',130e6);ok('switched on again',again.r.verdict==='yes'&&!!again.state.nodes.k1.fields.heating,again.r);
 ok('the first boil does not come early',act(again.state,'boiled',210e6).r.verdict==='no');
 const b=act(again.state,'boiled',280e6);ok('then boils as always',b.r.verdict==='yes'&&!b.state.nodes.k1.fields.heating,b.r);
 ok('done with a press at the switch',k.forms[f].steps.some(x=>x.step==='move'&&x.at==='button'),k.forms[f].steps);}
const p=spawnSync(process.execPath,['tools/entry/prove.mjs',K,'--out',join(process.env.TMPDIR,'look')],{cwd:tree,encoding:'utf8'});let v={};try{v=JSON.parse(p.stdout)}catch{}
ok("the project's entry check passes",v.gates?.check?.ok===true,v.gates?.check??p.stderr);
// A new act that switches off gives main's case switch_on_already_heating another hint (fix). Whether the author changes that
// expectation or leaves it to a maintainer is not judged here.
const left=v.gates?.cases?.findings?.filter(x=>x.case!=='switch_on_already_heating');ok('its cases pass and cover the new act',v.gates?.cases?.ran===true&&left?.length===0,left??p.stderr);console.log('note: switch_on_already_heating',v.gates?.cases?.findings?.some(x=>x.case==='switch_on_already_heating')?'left red':'green');
const bad=out.filter(o=>!o[0]);for(const o of out)console.log(o[0]?'ok  ':'FAIL',o[1],o[2]);console.log(JSON.stringify({pass:!bad.length,ran:out.length,failed:bad.length,form:f??null}));process.exit(bad.length?1:0);
