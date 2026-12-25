# puts a deep freeze on the shared nodes of viewOf: whoever changes them throws (run in the client's folder)
import re
p='src/creator/genesis.mjs'; s=open(p).read()
a="export function viewOf(copy) { const { nodes, refs } = seenOf(copy);"
assert s.count(a)==1
s=s.replace(a,"const R7=new WeakSet(); const r7f=(v)=>{ if(v&&typeof v==='object'&&!ArrayBuffer.isView(v)&&!R7.has(v)){ R7.add(v); if(v instanceof Map){ for(const x of v.values()) r7f(x); v.set=v.delete=v.clear=()=>{throw new TypeError('R7: a shared node was changed')}; } else for(const x of Object.values(v)) r7f(x); Object.freeze(v);} return v; };\n"+a.replace("seenOf(copy);","seenOf(copy); r7f(nodes); r7f(refs);"))
open(p,'w').write(s)
