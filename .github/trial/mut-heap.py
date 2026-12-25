# one fault at a time in src/daemon/heap.mjs: does the given test file notice? (python3 mut-heap.py <test file>)
import subprocess,sys
p='src/daemon/heap.mjs'; s=open(p).read(); T='now()' if 'now() - last' in s and 'performance.now() - last' not in s else 'performance.now()'
M={'no quiet time':(f' || {T} - last < quietMs',''),'while a command runs':('commands > 0 || ',''),'while in the middle':('if (!inUse()) return true;','return true;'),
'no new quiet time after the middle':(f"    last = {T};\n    return false;","    return false;"),'waiting commands count':('if (WAITING.has(op)) return run();',''),'more than once':('done = true;',''),
'a command starts no new time':(f'commands--; last = {T};','commands--;'),'never again after a command':('last = '+T+'; done = false;','last = '+T+';'),'no limit for an answer':("late = setTimeout(() => no(new Error(`no answer in ${answerMs} ms`)), answerMs);",""),
'held too long is not said':('if (ms > mostMs)','if (false)'),'a small room too':('if (room() < ROOM_WORTH) return;',''),'half the quiet time':('< quietMs','< quietMs / 2')}
for k,(a,b) in M.items():
    if s.count(a)!=1: print(f'  {k}: not made ({s.count(a)})'); continue
    open(p,'w').write(s.replace(a,b))
    try: r=subprocess.run(['node','--test',sys.argv[1]],capture_output=True,timeout=60).returncode
    except subprocess.TimeoutExpired: r='no end'
    print(f"  {k}: {'NOT NOTICED' if r==0 else 'noticed'}")
open(p,'w').write(s)
