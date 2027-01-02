// Everything that is data and not code, put together from the files beside this one.
// src/world-data.js checks it, and is where the game reads it from.
import assets from './assets.json' with { type: 'json' };
import assetDeps from './asset-deps.json' with { type: 'json' };
import enemyProfiles from './enemies.json' with { type: 'json' };
import beastmaster from './heroes/beastmaster.json' with { type: 'json' };
import berserker from './heroes/berserker.json' with { type: 'json' };
import druid from './heroes/druid.json' with { type: 'json' };
import knight from './heroes/knight.json' with { type: 'json' };
import mage from './heroes/mage.json' with { type: 'json' };
import rogue from './heroes/rogue.json' with { type: 'json' };
import heroes from './heroes/shared.json' with { type: 'json' };
import guide from './guide.json' with { type: 'json' };
import items from './items.json' with { type: 'json' };
import map from './map.json' with { type: 'json' };
import rules from './rules.json' with { type: 'json' };
import tales from './tales.json' with { type: 'json' };
import town from './village.json' with { type: 'json' };

export default {
  ...rules,
  ...map,
  assets,
  assetDeps,
  items,
  enemyProfiles,
  town,
  tales,
  guide,
  // The hero screen shows them in this order.
  heroes: { ...heroes, roster: { knight, mage, berserker, beastmaster, druid, rogue } },
};
