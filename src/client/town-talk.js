// What the people of the village say, and what talking to them starts.
import { playSfx } from '../audio.js';
import { storyStep } from '../game/world-rules.js';
import { kit, state } from './session.js';
import { hideDialogue, showDialogue } from './messages.js';
import { toggleDifficulty } from './options.js';
import { player, setHeroScreenOpen } from './hero.js';
import { updateMinimap } from './building.js';
import { setOut } from './journeys.js';
import { saveCheckpoint } from './checkpoint.js';
import { updateQuestUi } from './goals.js';
import { finishRun } from './endings.js';
import { diagnostics } from './test-hooks.js';

// What people say, by their role and the chapter, when the story does not need
// them right now.
const SMALL_TALK = {
  Hunter: {
    shore: 'The Warden is dead, and still they walk. We have had this the wrong way around, and I am the one who sent you down there.',
    home: 'I told you to end the Warden, and I was wrong. All it ever wanted was its crown back. Thank you for listening better than I did.',
  },
  'Town guard': {
    shore: 'They came as far as the well last night. I will open the coast road as soon as somebody can say where to go. Vale reads old charts.',
    home: 'First quiet morning in a year. I walked the whole wall, and I met nobody at all. Keep that shield, you earned it.',
  },
  Artificer: {
    shore: 'Past the wreckers\' camp, through the palms, and down to the harbor. Elin has the key to the coast road.',
    home: 'It held, then. One clean break, I told you. There are forty roofs to mend, and I have never been so glad of the work.',
  },
};

function readChart(npc) {
  state.chartRead = true;
  showDialogue(
    npc.name,
    'This is half of the Warden\'s crown. Whole, it kept the dead asleep. The chart is Wren\'s, so Wren has the other half. The cross is the Old Harbor. Ask Elin to open the coast road.',
    10000,
    [],
    { chart: true },
  );
  playSfx('earned');
  updateQuestUi();
  updateMinimap(0, true);
  saveCheckpoint();
  diagnostics?.publish(true);
}

export function talkToTownNpc(npc) {
  if (!npc || state.teleporting) return;
  npc.face(player.root.position);
  const step = storyStep(npc.role, state);
  if (step === 'read-chart') {
    readChart(npc);
    return;
  }
  if (step === 'finish') {
    showDialogue(npc.name, `I took it for glory, ${kit.hero.name}, and you gave it back. That is the better story. Come on, there is breakfast.`, 5200);
    finishRun(true);
    return;
  }
  if (step === 'leave') {
    if (state.chapter === 'shore') setOut(npc, 'The Old Harbor, then. Find Wren, and hurry.', 'The gate to the coast road swings open…');
    else setOut(npc, 'It is the Warden who wakes them. Come, I will take you as far as the bell.', 'The hunter opens a trail beneath Ravenrest…');
    return;
  }
  const words = SMALL_TALK[npc.role]?.[state.chapter];
  if (words) {
    showDialogue(npc.name, words, 5200);
    return;
  }
  if (npc.role === 'Town guard') {
    showDialogue(
      npc.name,
      'Wren was the best of us, and nobody has seen them since they went below. Choose who follows: Knight, Mage, Berserker, Beastmaster, or Druid. You can try each of them on the Archery Target.',
      6000,
      [{
        id: 'open-heroes',
        label: 'Choose a hero [K]',
        onClick: () => {
          hideDialogue();
          setHeroScreenOpen(true);
        },
      }],
    );
    return;
  }
  showDialogue(
    npc.name,
    'The dead below carry relics that sharpen your abilities. If they feel tame, turn on Heroic Crypt (+40% foe HP, +60% damage) before Rowan opens the trail.',
    6000,
    [{
      id: 'toggle-heroic',
      label: state.difficulty === 'heroic' ? 'Heroic Crypt: ON' : 'Heroic Crypt: OFF',
      className: state.difficulty === 'heroic' ? 'is-heroic' : '',
      onClick: (button) => {
        toggleDifficulty();
        const heroic = state.difficulty === 'heroic';
        button.textContent = heroic ? 'Heroic Crypt: ON' : 'Heroic Crypt: OFF';
        button.classList.toggle('is-heroic', heroic);
      },
    }],
  );
}
