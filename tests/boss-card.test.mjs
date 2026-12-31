import { strict as assert } from 'node:assert';
import test from 'node:test';
import { CARD_SECONDS, UNSKIPPED_SECONDS, colorOf, createBossCard } from '../src/ui/boss-card.js';
import { WORLD_DATA } from '../src/world-data.js';

const ALL = CARD_SECONDS.in + CARD_SECONDS.hold + CARD_SECONDS.out;
const FOE = { id: 'crypt:0', profileKey: 'warden', name: 'Crypt Warden', title: 'keeper of the dead', color: '#c44743' };

function deal() {
  const classes = new Set(['is-hidden']);
  const styles = {};
  const root = {
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      toggle: (name, isOn) => (isOn ? classes.add(name) : classes.delete(name)),
    },
    style: { setProperty: (name, value) => { styles[name] = value; } },
  };
  const [name, title, loaded, pictures] = [{}, {}, [], []];
  const card = createBossCard({
    root, name, title, picture: (src) => pictures.push(src), pictureOf: ({ profileKey }) => `/${profileKey}.webp`, load: (src) => loaded.push(src),
  });
  return { card, classes, styles, name, title, loaded, pictures };
}

test('the card of a boss says who it is, and is gone after about a second', () => {
  const { card, classes, styles, name, title, loaded, pictures } = deal();
  card.prepare([FOE]);
  assert.deepEqual([loaded, pictures, card.isOpen()], [['/warden.webp'], [], false], 'its picture is there before anybody needs it');
  card.show(FOE);
  assert.ok(card.isOpen() && !classes.has('is-hidden'));
  assert.deepEqual([name.textContent, title.textContent, styles['--boss-color'], pictures], ['Crypt Warden', 'keeper of the dead', '#c44743', ['/warden.webp']]);
  card.update(CARD_SECONDS.in + CARD_SECONDS.hold - 0.01);
  assert.equal(classes.has('is-leaving'), false);
  card.update(0.02);
  assert.ok(classes.has('is-leaving') && card.isOpen());
  card.update(CARD_SECONDS.out);
  assert.ok(!card.isOpen() && classes.has('is-hidden'));
  assert.ok(ALL >= 1 && ALL <= 1.3);
});

test('nobody is introduced twice in a run, and everybody again in the next', () => {
  const { card, classes } = deal();
  card.show(FOE);
  card.update(ALL);
  card.show(FOE);
  assert.equal(card.isOpen(), false);
  card.show({ ...FOE, id: 'crypt:1' });
  assert.equal(card.isOpen(), true, 'somebody else');
  card.update(ALL - 0.05);
  card.prepare([FOE]);
  assert.equal(card.isOpen(), false);
  card.show(FOE);
  assert.ok(card.isOpen() && !classes.has('is-leaving'), 'and it starts from the beginning');
});

test('a key ends the card early, but not the one somebody was pressing when they ran in', () => {
  const { card } = deal();
  card.skip();
  card.show(FOE);
  card.skip();
  assert.equal(card.isOpen(), true);
  card.update(UNSKIPPED_SECONDS);
  card.skip();
  assert.equal(card.isOpen(), false);
});

test('every boss has a color of its own', () => {
  for (const [key, { boss, moves }] of Object.entries(WORLD_DATA.enemyProfiles)) if (boss) assert.match(colorOf({ moves }), /^#[0-9a-f]{6}$/, key);
  assert.equal(colorOf({ moves: [{}, { color: '#c8ccd8' }, { color: '#ff8a3c' }] }), '#ff8a3c');
  assert.equal(colorOf({ moves: [{}] }), '#e2b45a');
});
