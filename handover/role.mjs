// node role.mjs <repo folder> "<Name,Name|all>" <heroic|standard> <crypts> <from> [split]
const [dir, names, difficulty, seeds, from, split] = process.argv.slice(2);
const { BUILDS, playAll } = await import(`${dir}/tests/support/crypt-player.mjs`);
const { rolesOf } = await import(`${dir}/tests/support/build-roles.mjs`);
const wanted = BUILDS.filter(({ name }) => names === 'all' || names.split(',').includes(name));
const runs = Array.from({ length: +seeds }, (_, i) => i + +from).flatMap((seed) => wanted.map((build) => ({ ...build, name: split ? `${build.name} v${build.plan.version + 1}` : build.name, difficulty, seed })));
const t = Date.now(); const results = await playAll(runs); const roles = rolesOf(runs, results);
for (const [name, r] of Object.entries(roles)) {
  const where = {}; runs.forEach((run, i) => { if (run.name === name && results[i].problem) { const room = /(\w+) in room|in (\w+)|(\w+)$/.exec(results[i].problem); const k = results[i].fights.length ? '' : ''; where[results[i].problem.slice(0, 60)] = (where[results[i].problem.slice(0, 60)] ?? 0) + 1; } });
  console.log(name.padEnd(16), 'boss', r.boss.toFixed(1), `#${r.bossPlace}`, 'crowd', r.crowd.toFixed(1), `#${r.crowdPlace}`, 'hurt', r.hurt.toFixed(1), `#${r.hurtPlace}`, 'drafts', r.drafts.toFixed(1), `lost ${Math.round(r.lost * r.games)}/${r.games}`);
}
console.log(difficulty, seeds, 'crypts from', from, ((Date.now() - t) / 1000).toFixed(0), 's');
