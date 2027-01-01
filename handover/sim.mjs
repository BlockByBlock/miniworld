// node sim.mjs <tag> <crypts> <from> [heroic|standard] [ban,ban|none] [paths] : Druid paths with everything and without each, paired
const [tag, crypts, from, difficulty = 'heroic', which = 'none', paths = 'Nature,Predator,Guardian', show = ''] = process.argv.slice(2);
const dir = `/tmp/claude-0/s/137143294820/scratchpad/druid3/v/${tag}`;
const { BUILDS, playAll } = await import(`${dir}/tests/support/crypt-player.mjs`);
const { rolesOf } = await import(`${dir}/tests/support/build-roles.mjs`);
const bans = [null, ...which.split(',').filter((s) => s !== 'none')];
const builds = BUILDS.filter((b) => paths.split(',').includes(b.name));
const runs = Array.from({ length: +crypts }, (_, i) => i + +from).flatMap((seed) => builds.flatMap((b) => bans.map((ban) => ({ ...b, path: b.name, ban, name: `${b.name}${ban ? ` - ${ban}` : ''}`, difficulty, seed, plan: { ...b.plan, ban: ban ? [ban] : [] } }))));
const t = Date.now(); const results = await playAll(runs); const roles = rolesOf(runs, results);
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const sec = (r) => r.fights.reduce((s, f) => s + f.seconds, 0); const hurt = (r) => r.fights.reduce((s, f) => s + f.hurt, 0); const dr = (r) => r.fights.reduce((s, f) => s + f.drafts, 0);
for (const b of [...new Set(builds.map((x) => x.name))]) for (const ban of bans) {
  const n = `${b}${ban ? ` - ${ban}` : ''}`; const r = roles[n];
  const mine = runs.map((run, i) => [run, results[i]]).filter(([run]) => run.name === n);
  let more = '';
  if (ban) {
    const d = mine.map(([run, res]) => { const i = runs.findIndex((o) => o.path === b && !o.ban && o.seed === run.seed && o.plan.version === run.plan.version); return [res, results[i]]; }).filter(([a, c]) => !a.problem && !c.problem);
    const q = d.map(([a, c]) => sec(a) / sec(c) - 1); const se = Math.sqrt(mean(q.map((x) => (x - mean(q)) ** 2)) / q.length);
    more = `time ${(mean(q) * 100).toFixed(1)}% ±${(se * 100).toFixed(1)} hurt ${((mean(d.map(([a]) => hurt(a))) / mean(d.map(([, c]) => hurt(c))) - 1) * 100).toFixed(0)}% drafts ${(mean(d.map(([a]) => dr(a))) - mean(d.map(([, c]) => dr(c)))).toFixed(1)}`;
  }
  const c = (k) => mean(mine.map(([, res]) => res.counts?.[k] ?? 0));
  const vs = [0, 1].map((v) => { const k = runs.map((run, i) => [run, results[i]]).filter(([run]) => run.name === n && run.plan.version === v); return rolesOf(k.map(([a]) => a), k.map(([, a]) => a))[n]; }).map((x) => `${x.boss.toFixed(1)}/${x.crowd.toFixed(1)}`).join(' ');
  console.log(n.padEnd(24), `[${vs}]`, 'boss', r.boss.toFixed(1), 'crowd', r.crowd.toFixed(1), 'hurt', r.hurt.toFixed(2), 'drafts', r.drafts.toFixed(1), `lost ${Math.round(r.lost * r.games)}/${r.games}`, more);
  if (show) console.log('    ', show.split(',').map((k) => `${k} ${c(k).toFixed(2)}`).join(' | '));
}
console.log(difficulty, tag, crypts, 'from', from, ((Date.now() - t) / 1000).toFixed(0), 's');
