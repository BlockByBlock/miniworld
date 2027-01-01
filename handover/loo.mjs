// node loo.mjs <dir> <Path> <difficulty> <crypts> <from> <skill,skill> : with everything and without each, per version set, paired by crypt
const [dir, name, difficulty, seeds, from, which] = process.argv.slice(2);
const { BUILDS, playAll } = await import(`${dir}/tests/support/crypt-player.mjs`);
const { rolesOf } = await import(`${dir}/tests/support/build-roles.mjs`);
const bans = [null, ...which.split(',').filter((s) => s !== 'none')];
const builds = BUILDS.filter((b) => b.name === name);
const runs = Array.from({ length: +seeds }, (_, i) => i + +from).flatMap((seed) => bans.flatMap((ban) => builds.map((b) => ({ ...b, ban, v: b.plan.version, difficulty, seed, plan: { ...b.plan, ban: ban ? ban.split('+') : [] } }))));
const t = Date.now(); const results = await playAll(runs);
const sum = (r, f) => r.fights.reduce((s, x) => s + x[f], 0);
const base = new Map(); runs.forEach((run, i) => { if (!run.ban) base.set(`${run.seed}/${run.v}`, results[i]); });
for (const v of ['both', 0, 1]) for (const ban of bans) {
  const at = runs.map((run, i) => i).filter((i) => runs[i].ban === ban && (v === 'both' || runs[i].v === v));
  const r = rolesOf(at.map((i) => ({ ...runs[i], name: 'x' })), at.map((i) => results[i])).x;
  // Time and health against the same crypt with everything, when both were won.
  const pairs = at.map((i) => [results[i], base.get(`${runs[i].seed}/${runs[i].v}`)]).filter(([a, b]) => !a.problem && !b.problem);
  const pct = (f) => { const a = pairs.reduce((s, [x]) => s + sum(x, f), 0); const b = pairs.reduce((s, [, x]) => s + sum(x, f), 0); return `${((a / b - 1) * 100).toFixed(0).padStart(4)}%`; };
  console.log(`${v === 'both' ? 'both' : `v${v + 1}  `} ${(ban ? `- ${ban}` : 'all').padEnd(14)} boss ${r.boss.toFixed(1)} crowd ${r.crowd.toFixed(1)} hurt ${r.hurt.toFixed(1)} drafts ${r.drafts.toFixed(1)} lost ${Math.round(r.lost * r.games)}/${r.games}${ban ? `  time ${pct('seconds')} hurt ${pct('hurt')}` : ''}`);
}
console.log(difficulty, seeds, 'crypts from', from, ((Date.now() - t) / 1000).toFixed(0), 's');
