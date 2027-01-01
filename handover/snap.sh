# snap.sh <tag> [python that edits d and may use skill(id), ver(id), sed] : a copy of the worktree to simulate
S=/tmp/claude-0/s/137143294820/scratchpad/druid3; T=$S/v/$1; W=/home/user/miniworld/.claude/worktrees/agent-a0f8f4c691e1df38d
rm -rf $T; mkdir -p $T/tests; cp -r $W/src $W/package.json $T/; cp -r $W/tests/support $T/tests/; ln -s /home/user/miniworld/node_modules $T/node_modules; ln -s $W/public $T/public
cd $T && python3 - "$2" <<'P'
import json,sys
d=json.load(open('src/data/heroes/druid.json')); sh=json.load(open('src/data/heroes/shared.json'))
S=[s for b in d['tree'] for s in b['skills']]
def skill(i): return next(s for s in S if s['id']==i)
def ver(i): return next(v for s in S for v in s['versions'] if v['id']==i)['levels'][0]
def sub(f,a,b):
  t=open(f).read(); assert a in t,(f,a); open(f,'w').write(t.replace(a,b))
sub('src/game/delve-route.js','first = [] } = {}) {','first = [], ban = [] } = {}) {')
sub('src/game/delve-route.js','const open = hero.tree[index].skills\n','const open = hero.tree[index].skills.filter(({ id }) => !ban.includes(id))\n')
sub('src/game/game-core.js','    emit(type, payload) {\n','    emit(type, payload) {\n      const N = globalThis.__n; if (N) { N[type] = (N[type] ?? 0) + 1; if (type === "hero-healed") N["heal " + payload.source] = (N["heal " + payload.source] ?? 0) + payload.amount / kit.humanMaxHp; if (type === "enemy-hit") { const k = `hit ${payload.ability?.name ?? payload.source}`; N[k] = (N[k] ?? 0) + payload.amount; } }\n')
sub('tests/support/crypt-player.mjs','  const core = createGameCore({ seed });','  globalThis.__n = {};\n  const core = createGameCore({ seed });')
sub('tests/support/crypt-player.mjs','    seconds: elapsed,','    counts: globalThis.__n, seconds: elapsed,')
exec(sys.argv[1])
json.dump(d,open('src/data/heroes/druid.json','w')); json.dump(sh,open('src/data/heroes/shared.json','w'))
P
