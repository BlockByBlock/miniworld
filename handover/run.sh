# run.sh <tag> "<py edit>" crypts from difficulty bans paths show
S=/tmp/claude-0/s/137143294820/scratchpad/druid3; cd $S; bash snap.sh $1 "$2" || exit 1; echo "== $1: $2" >> log.txt
taskset -c 0,1 node sim.mjs $1 $3 $4 $5 ${6:-none} ${7:-Nature,Predator,Guardian} "${8:-changed-form,tree-grows,strikes-along,heal Healing Grove,companion-down,hit Thorn,hit Crushing Roots,hit Bite,hit Headbutt}" 2>&1 | tee -a log.txt
