// What the first-row skills of a Knight do for the two ways to fight they do not belong to.
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { skillText } from '../src/game/heroes.js';
import {
  findSkill, levelsUpTo, normalizeLearned, skillAs, VERSION_LEVEL,
} from '../src/game/skill-tree.js';
import {
  arena, foe, heroes, lost,
} from './support/arena.mjs';

const hero = heroes.roster.knight;
const [duelist, bastion, paladin] = hero.tree;
const tank = (x, z, fields) => foe(x, z, { hp: 1e6, maxHp: 1e6, ...fields });
const about = (value, wanted, message) => assert.ok(Math.abs(value - wanted) <= Math.max(1, wanted * 0.04), `${message ?? 'got'} ${value} instead of ${wanted}`);

// Enough in two skills of its own to go on leading, whatever is learned besides.
const full = (id, version) => [id, id, `${id}.${version}`];
const OWN = {
  Duelist: [...full('parry', 'every_other_hit'), ...full('duel', 'arch_enemies')],
  Bastion: [...full('thick_plates', 'thicker_plates'), ...full('coiled_spring', 'tight_spring')],
  Paladin: [...full('blinding', 'like_the_sun'), ...full('wide_pillar', 'wider_pillar')],
};
function mixed(branch, entry, level = entry.includes('.') ? 3 : 1) {
  const [id, version] = entry.split('.');
  const skill = findSkill(hero, id);
  const learned = [...OWN[branch], ...levelsUpTo(skill, level, skill.versions.find((one) => one.id === version))];
  assert.deepEqual(normalizeLearned(hero, learned), learned);
  return { heroId: 'knight', learned };
}
const plain = (branch) => ({ heroId: 'knight', learned: OWN[branch] });

function swing(fight, target, times = 1) {
  for (let index = 0; index < times; index += 1) {
    fight.state.actionCooldowns.attack = 0;
    assert.equal(fight.use('attack', target), 'used');
    fight.pass(0.6);
  }
}
function parry(fight, attacker, info = {}) {
  fight.state.actionCooldowns.interrupt = 0;
  assert.equal(fight.use('interrupt'), 'used');
  fight.combat.hurt('hero', 10, { attacker, ...info });
}
const move = (fight, id) => fight.kit.chain.find((one) => one.id === id) ?? fight.kit.loaned[id];

test('Knight: six skills of the first row do something in all three ways to fight, at every level, in words', () => {
  const six = {
    wide_pillar: [bastion, duelist], blinding: [bastion, duelist], first_light: [bastion, duelist], coiled_spring: [paladin, duelist], heavy_hands: [paladin, duelist], three_stabs: [bastion, paladin],
  };
  for (const [id, branches] of Object.entries(six)) {
    for (const branch of branches) {
      const skill = skillAs(findSkill(hero, id), branch);
      assert.equal(skill.leads, branch, `${id} for ${branch.name}`);
      for (const version of skill.versions) {
        const words = Array.from({ length: VERSION_LEVEL }, (_, index) => skillText(heroes, hero, skill, { level: index + 1, version }));
        assert.equal(new Set(words).size, VERSION_LEVEL, `${id} for ${branch.name}: ${words.join(' / ')}`);
        assert.ok(words.every((text) => !/[{}]/.test(text)), words.join(' / '));
      }
    }
  }
  assert.deepEqual(['wide_pillar', 'blinding', 'first_light', 'three_stabs'].map((id) => findSkill(hero, id).name), ['Strong Faith', 'Shine', 'Grand Entrance', 'Three Strikes']);
});

test('Strong Faith: the pillar of a Paladin hits harder from the first level', () => {
  const pillar = (...learned) => move(arena({ heroId: 'knight', learned }, []), 'pillar').damage;
  about(pillar('wide_pillar'), pillar('blinding') * 1.15);
  assert.ok(pillar('wide_pillar', 'wide_pillar') > pillar('wide_pillar'));
});

test('Strong Faith: a Slam hits harder and heals, up to so much of all health', () => {
  const slam = (choice, count) => {
    const row = Array.from({ length: count }, (_, index) => tank(index - 1, 2));
    const fight = arena(choice, row, { playerHp: 10 });
    fight.state.combat.force = 1;
    swing(fight, row[0]);
    return { fight, dealt: lost(row[0]), healed: fight.state.playerHp - 10 };
  };
  const before = slam(plain('Bastion'), 1);
  const one = slam(mixed('Bastion', 'wide_pillar'), 1);
  const { pct, mendPct, most } = one.fight.kit.style.faith;
  about(one.dealt, before.dealt * (1 + pct));
  about(one.healed, one.dealt * mendPct);
  const crowd = slam(mixed('Bastion', 'wide_pillar'), 5);
  assert.equal(crowd.healed, Math.round(crowd.fight.state.playerMaxHp * most), 'no more than that');
});

test('Strong Faith: a Perfect Blow hits harder and heals, and nobody else', () => {
  const perfect = (choice) => {
    const row = [tank(0, 2), tank(1, 2)];
    const fight = arena(choice, row);
    swing(fight, row[0], 2);
    const [first, second] = row.map(lost);
    fight.state.playerHp = 10;
    swing(fight, row[0]);
    return { fight, dealt: lost(row[0]) - first, other: lost(row[1]) - second, healed: fight.state.playerHp - 10 };
  };
  const before = perfect(plain('Duelist'));
  const after = perfect(mixed('Duelist', 'wide_pillar'));
  const { pct, mendPct } = after.fight.kit.style.faith;
  about(after.dealt, before.dealt * (1 + pct));
  about(after.healed, after.dealt * mendPct);
  assert.equal(after.other, 0);
});

// How many of so many blows of this enemy reach the hero.
function reached(fight, attacker, blows = 100) {
  const before = fight.count('hero-hit');
  for (let blow = 0; blow < blows; blow += 1) {
    fight.state.playerHp = fight.state.playerMaxHp;
    fight.combat.hurt('hero', 10, { attacker });
  }
  return fight.count('hero-hit') - before;
}

test('Shine: whoever is slammed cannot see well for a while', () => {
  const target = tank(0, 2);
  const fight = arena(mixed('Bastion', 'blinding.gift_of_light'), [target]);
  const { chance, seconds } = fight.kit.style.dazzle;
  assert.equal(reached(fight, target), 100);
  fight.state.combat.force = 1;
  swing(fight, target);
  const through = reached(fight, target);
  about(through, 100 * (1 - chance));
  const misses = fight.count('blinded');
  fight.state.playerHp = 10;
  while (fight.count('blinded') === misses) fight.combat.hurt('hero', 1, { attacker: target });
  assert.ok(fight.events.some(({ type, source }) => type === 'hero-healed' && source === 'Shine'), 'every miss heals a little');
  fight.pass(seconds);
  assert.equal(reached(fight, target), 100);
});

test('Shine: a parry in time dazzles everyone near, and what meets a raised sword is never a miss', () => {
  const [near, beside, far] = [tank(0, 2), tank(3, 3), tank(0, 20)];
  const fight = arena(mixed('Duelist', 'blinding.like_the_sun'), [near, beside, far]);
  parry(fight, near);
  assert.deepEqual(Object.keys(fight.state.combat.dazzled), [near.id, beside.id]);
  for (let blow = 0; blow < 20; blow += 1) {
    const { reward } = fight.state.combat;
    parry(fight, beside);
    assert.ok(fight.state.combat.reward >= reward && fight.state.combat.turned);
  }
  assert.equal(fight.count('blinded'), 0);
  fight.pass(1);
  assert.ok(reached(fight, beside) < 70);
  assert.ok(fight.count('blinded') > 0);
});

test('Grand Entrance: harder for the first seconds of every fight', () => {
  for (const branch of ['Duelist', 'Bastion']) {
    const target = tank(0, 2);
    const fight = arena(mixed(branch, 'first_light'), [target]);
    const { pct, seconds } = fight.kit.style.entrance;
    // The first move of the chain, with no duel and an empty shield.
    const blow = () => {
      Object.assign(fight.state.combat, { step: 0, streak: 0, streakId: null, force: 0 });
      const before = lost(target);
      fight.state.actionCooldowns.attack = 0;
      fight.use('attack', target);
      return lost(target) - before;
    };
    target.awake = true;
    fight.pass(0.1);
    assert.equal(fight.count('grand-entrance'), 1);
    const early = blow();
    fight.pass(seconds);
    const late = blow();
    about(early, late * (1 + pct), branch);
    assert.equal(fight.count('grand-entrance'), 1, 'once in a fight');
    target.awake = false;
    fight.pass(0.1);
    target.awake = true;
    fight.pass(0.1);
    assert.equal(fight.count('grand-entrance'), 2, 'and again in the next');
  }
});

test('Coiled Spring: the light of a Paladin fills faster, is fed by a crowd, and holds on', () => {
  const lit = (choice) => {
    const target = tank(0, 2, { awake: true });
    const fight = arena(choice, [target]);
    fight.combat.tick(0.05);
    swing(fight, target);
    return fight;
  };
  const before = lit(plain('Paladin')).state.combat.light;
  const faster = lit(mixed('Paladin', 'coiled_spring'));
  about(faster.state.combat.light * 100, before * (1 + faster.kit.style.light.faster) * 100);
  const crowd = lit(mixed('Paladin', 'coiled_spring.tight_spring'));
  const { light } = crowd.state.combat;
  crowd.pass(1);
  about((crowd.state.combat.light - light) * 100, crowd.kit.style.light.crowd * 100);
  const keeps = lit(mixed('Paladin', 'coiled_spring.springs_back'));
  keeps.state.combat.light = 1;
  const held = keeps.state.combat.light;
  keeps.combat.hurtFoe(tank(0, 9), 0, { source: 'trap' });
  while (keeps.count('hero-hit') === 0) keeps.combat.hurt('hero', 1, { attacker: tank(0, 9) });
  const { loses, keeps: kept } = keeps.kit.style.light;
  about((held - keeps.state.combat.light) * 100, loses * (1 - kept) * 100);
});

test('Coiled Spring: a stab or a slash brings an extra Perfect Blow now and then', () => {
  for (const entry of ['coiled_spring', 'coiled_spring.tight_spring', 'coiled_spring.springs_back']) {
    const target = tank(0, 2, { awake: true });
    const fight = arena(mixed('Duelist', entry), [target]);
    swing(fight, target, 100);
    const moves = fight.events.filter(({ type }) => type === 'released').map(({ ability }) => ability.id);
    const quick = moves.filter((id) => id !== 'perfect').length;
    const extra = moves.filter((id) => id === 'perfect').length - Math.floor(quick / 2);
    const { chance } = fight.kit.style.spring;
    assert.ok(extra >= quick * chance * 0.7, `${entry}: ${extra} extra blows after ${quick}`);
    assert.ok(fight.count('sprung') > 0);
  }
});

test('Heavy Hands: a Paladin hits harder with key 1 the more light there is, added to what the light gives', () => {
  for (const light of [0, 0.5, 1]) {
    const hit = (choice) => {
      const target = tank(0, 2);
      const fight = arena(choice, [target]);
      Object.assign(fight.state.combat, { light, glow: 5 });
      fight.state.actionCooldowns.attack = 0;
      fight.use('attack', target);
      return { fight, dealt: lost(target) };
    };
    const before = hit(plain('Paladin'));
    const after = hit(mixed('Paladin', 'heavy_hands'));
    const { pct } = after.fight.kit.style.heavy;
    const given = before.fight.kit.style.light.harderPct;
    about(after.dealt, before.dealt * (1 + light * (given + pct)) / (1 + light * given), `with ${light}`);
  }
  assert.equal(arena(mixed('Paladin', 'heavy_hands.wide_swing'), []).kit.chain[0].arcDegrees, 220);
});

test('Heavy Hands: what a good parry earns hits harder, whichever it is, and nothing else does', () => {
  for (const use of ['perfect', 'spellBreaker', 'shieldSlam']) {
    const hit = (choice) => {
      const target = tank(0, 2, { pendingEnemyAttack: { kind: 'cast', remaining: 5, interruptible: true } });
      const fight = arena(choice, [target]);
      fight.combat.pickUse(use);
      parry(fight, target);
      const before = lost(target);
      swing(fight, target);
      const earned = lost(target) - before;
      swing(fight, target);
      return { fight, earned, after: lost(target) - before - earned };
    };
    const before = hit(plain('Duelist'));
    const after = hit(mixed('Duelist', 'heavy_hands'));
    about(after.earned, before.earned * (1 + after.fight.kit.style.heavy.pct), use);
    assert.equal(after.after, before.after, use);

    const row = [tank(0, 2, { pendingEnemyAttack: { kind: 'cast', remaining: 5, interruptible: true } }), tank(1, 2), tank(0, -2)];
    // Without a duel, which only counts against the one enemy.
    const skill = findSkill(hero, 'heavy_hands');
    const wide = arena({ heroId: 'knight', learned: [...full('parry', 'every_other_hit'), ...levelsUpTo(skill, 3, skill.versions[1])] }, row);
    wide.combat.pickUse(use);
    parry(wide, row[0]);
    const struck = lost(row[0]);
    swing(wide, row[0]);
    about(lost(row[1]), lost(row[0]) - struck, `${use}, for the one beside`);
    assert.equal(lost(row[2]), 0, 'nobody behind');
  }
});

test('Three Strikes: the first bash and the first swing become three quick ones', () => {
  for (const [branch, id, second] of [['Bastion', 'bash1', 'bash2'], ['Paladin', 'swing1', 'swing2']]) {
    const strikes = (choice) => {
      const target = tank(0, 2);
      const fight = arena(choice, [target]);
      swing(fight, target);
      const first = lost(target);
      swing(fight, target);
      return { fight, first, second: lost(target) - first };
    };
    const before = strikes(plain(branch));
    const three = strikes(mixed(branch, 'three_stabs'));
    assert.equal(move(three.fight, id).flurry.count, 3);
    assert.ok(Math.abs(three.first / before.first - 1.35) < 0.07, `${branch}: ${three.first} for ${before.first}`);
    assert.equal(three.second, before.second);
    assert.equal(move(arena(mixed(branch, 'three_stabs.six_stabs'), []), id).flurry.count, 6);
    const both = arena(mixed(branch, 'three_stabs.three_slashes'), []);
    assert.deepEqual([id, second].map((one) => move(both, one).flurry.count), [3, 3]);
  }
});

test('Three Strikes: to the light and to the marks they are one hit, and the shield echoes its share once', () => {
  const swung = (choice) => {
    const target = tank(0, 2);
    const fight = arena(choice, [target]);
    swing(fight, target);
    return [fight.state.combat.light, target.guilt];
  };
  const marked = (...entry) => ({ heroId: 'knight', learned: [...OWN.Paladin, 'judgement', ...entry] });
  assert.deepEqual(swung(marked('three_stabs')), swung(marked()));

  const echoed = (choice) => {
    const target = tank(0, 2);
    const fight = arena(choice, [target]);
    fight.state.combat.force = 0.9;
    swing(fight, target);
    const all = lost(target);
    const blows = move(fight, 'bash1');
    return all / (blows.damage * (blows.flurry?.count ?? 1));
  };
  about(echoed(mixed('Bastion', 'three_stabs')) * 100, echoed(plain('Bastion')) * 100);
});

test('Three Strikes: the later ones go on to somebody else when the first has fallen', () => {
  const [weak, next] = [tank(0, 2, { hp: 1, maxHp: 1 }), tank(1, 2)];
  const fight = arena(mixed('Paladin', 'three_stabs'), [weak, next]);
  swing(fight, weak);
  assert.ok(weak.dead);
  assert.ok(lost(next) >= 3 * Math.round(move(fight, 'swing1').damage));
});
