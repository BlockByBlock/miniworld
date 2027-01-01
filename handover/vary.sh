# vary.sh <tag> <python on d> <names> <difficulty> <crypts> <from> [split]; env SEDP = a shell snippet run in the copy, LOO = skills to leave out
S=/tmp/claude-0/s/137143294820/scratchpad; E=/tmp/claude-0/s/137143294820/scratchpad/earth3; W=/home/user/miniworld/.claude/worktrees/agent-a1a2735a825ab88be; D=$E/vary/$1; rm -rf $D; mkdir -p $D/tests; cp -r $W/src $W/package.json $D/; cp -r $W/tests/support $D/tests/
sed -i -e 's/first = \[\] } = {}) {/first = [], ban = [] } = {}) {/' -e 's/const open = hero.tree\[index\].skills$/const open = hero.tree[index].skills.filter(({ id }) => !ban.includes(id))/' $D/src/game/delve-route.js
grep -q 'ban = \[\]' $D/src/game/delve-route.js && grep -q 'ban.includes' $D/src/game/delve-route.js || { echo 'ban patch failed'; exit 1; }
ln -s /home/user/miniworld/node_modules $D/node_modules; ln -s $W/public $D/public
cd $D && { [ -z "$SEDP" ] || eval "$SEDP"; } && python3 - "$2" <<'P' || exit 1
import json,sys
H=['knight','mage','berserker','beastmaster','druid']; d={h:json.load(open(f'src/data/heroes/{h}.json')) for h in H}
def skill(i,h='berserker'): return next(s for b in d[h]['tree'] for s in b['skills'] if s['id']==i)
def ver(i,h='berserker'): return next(v for b in d[h]['tree'] for s in b['skills'] for v in s['versions'] if v['id']==i)['levels'][0]
exec(open("/tmp/claude-0/s/137143294820/scratchpad/earth3/pre.py").read()+"\n"+sys.argv[1])
for h in H: json.dump(d[h],open(f'src/data/heroes/{h}.json','w'))
P
echo "== $1: $(echo "$2" | tail -1)"
if [ -n "$LOO" ]; then taskset -c 0,1 node $E/loo.mjs $D "$3" $4 $5 $6 $LOO; else taskset -c 0,1 node $S/role.mjs $D "$3" $4 $5 $6 $7; fi
