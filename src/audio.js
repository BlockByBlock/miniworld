// WebAudio presentation layer: a tiny synth for game sound effects.
// Recipes live in SFX_RECIPES (data, not branches); the rest of the app only
// ever calls initAudio(), playSfx(name), and the setMuted/isMuted toggle.

let audioContext = null;
let noiseBuffer = null;
let muted = false;

export function setMuted(value) {
  muted = Boolean(value);
}

export function isMuted() {
  return muted;
}

export function initAudio() {
  if (!audioContext) {
    const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContextClass) return;
    // A browser may refuse, and the game goes on without a sound.
    try {
      audioContext = new AudioContextClass();
    } catch {
      return;
    }
    noiseBuffer = audioContext.createBuffer(1, Math.floor(audioContext.sampleRate * 0.35), audioContext.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
  }
  if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
}

function playTone({ frequency = 220, endFrequency = frequency, duration = 0.12, gain = 0.035, type = 'sine' } = {}) {
  if (!audioContext || audioContext.state !== 'running') return;
  const now = audioContext.currentTime;
  const oscillator = audioContext.createOscillator();
  const volume = audioContext.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, now);
  oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), now + duration);
  volume.gain.setValueAtTime(gain, now);
  volume.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  oscillator.connect(volume).connect(audioContext.destination);
  oscillator.start(now);
  oscillator.stop(now + duration);
}

function playNoise({ duration = 0.08, gain = 0.025, frequency = 900 } = {}) {
  if (!audioContext || audioContext.state !== 'running' || !noiseBuffer) return;
  const now = audioContext.currentTime;
  const source = audioContext.createBufferSource();
  const filter = audioContext.createBiquadFilter();
  const volume = audioContext.createGain();
  source.buffer = noiseBuffer;
  // Some sounds are longer than the noise.
  source.loop = true;
  filter.type = 'lowpass';
  filter.frequency.value = frequency;
  volume.gain.setValueAtTime(gain, now);
  volume.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  source.connect(filter).connect(volume).connect(audioContext.destination);
  source.start(now);
  source.stop(now + duration);
}

// Synth recipes per effect name: each entry is a list of playNoise/playTone
// parameter sets, played in order. Adding a sound is data, not a branch.
export const SFX_RECIPES = {
  sword: [
    { noise: { duration: 0.09, gain: 0.035, frequency: 1800 } },
    { tone: { frequency: 210, endFrequency: 105, duration: 0.1, gain: 0.018, type: 'triangle' } },
  ],
  'cast-fire': [{ tone: { frequency: 180, endFrequency: 520, duration: 0.24, gain: 0.018, type: 'sawtooth' } }],
  'fire-launch': [{ noise: { duration: 0.08, gain: 0.018, frequency: 1800 } }],
  'fire-impact': [
    { noise: { duration: 0.16, gain: 0.03, frequency: 1200 } },
    { tone: { frequency: 260, endFrequency: 90, duration: 0.18, gain: 0.022, type: 'triangle' } },
  ],
  'cast-frost': [{ tone: { frequency: 420, endFrequency: 980, duration: 0.3, gain: 0.018, type: 'sine' } }],
  'frost-launch': [{ tone: { frequency: 960, endFrequency: 620, duration: 0.12, gain: 0.014, type: 'triangle' } }],
  'frost-impact': [
    { tone: { frequency: 1080, endFrequency: 260, duration: 0.24, gain: 0.022, type: 'sine' } },
    { noise: { duration: 0.1, gain: 0.018, frequency: 2400 } },
  ],
  'spear-launch': [
    { tone: { frequency: 1240, endFrequency: 480, duration: 0.18, gain: 0.022, type: 'triangle' } },
    { noise: { duration: 0.12, gain: 0.024, frequency: 3000 } },
  ],
  'iceBall-launch': [
    { tone: { frequency: 520, endFrequency: 1180, duration: 0.24, gain: 0.022, type: 'triangle' } },
    { noise: { duration: 0.2, gain: 0.026, frequency: 2200 } },
  ],
  'iceBall-impact': [
    { noise: { duration: 0.08, gain: 0.034, frequency: 3200 } },
    { tone: { frequency: 1480, endFrequency: 420, duration: 0.16, gain: 0.024, type: 'sine' } },
  ],
  'spear-impact': [
    { noise: { duration: 0.1, gain: 0.036, frequency: 2800 } },
    { tone: { frequency: 620, endFrequency: 130, duration: 0.2, gain: 0.03, type: 'triangle' } },
  ],
  splinter: [{ tone: { frequency: 1760, endFrequency: 1320, duration: 0.07, gain: 0.012, type: 'triangle' } }],
  blizzard: [
    { noise: { duration: 0.34, gain: 0.04, frequency: 1500 } },
    { tone: { frequency: 880, endFrequency: 240, duration: 0.7, gain: 0.022, type: 'sine' } },
    { tone: { frequency: 196, endFrequency: 392, duration: 0.6, gain: 0.02, type: 'triangle' } },
  ],
  'fireball-launch': [
    { noise: { duration: 0.18, gain: 0.034, frequency: 1000 } },
    { tone: { frequency: 150, endFrequency: 320, duration: 0.2, gain: 0.022, type: 'sawtooth' } },
  ],
  'fireball-impact': [
    { noise: { duration: 0.28, gain: 0.05, frequency: 820 } },
    { tone: { frequency: 170, endFrequency: 48, duration: 0.32, gain: 0.038, type: 'triangle' } },
  ],
  'flames-blown': [
    { noise: { duration: 0.32, gain: 0.05, frequency: 620 } },
    { tone: { frequency: 110, endFrequency: 36, duration: 0.42, gain: 0.044, type: 'sawtooth' } },
  ],
  wildfire: [
    { noise: { duration: 0.26, gain: 0.03, frequency: 540 } },
    { tone: { frequency: 90, endFrequency: 150, duration: 0.24, gain: 0.018, type: 'sawtooth' } },
  ],
  breath: [
    { noise: { duration: 0.34, gain: 0.044, frequency: 700 } },
    { tone: { frequency: 74, endFrequency: 96, duration: 0.4, gain: 0.026, type: 'sawtooth' } },
  ],
  'meteor-call': [
    { noise: { duration: 0.34, gain: 0.03, frequency: 420 } },
    { tone: { frequency: 540, endFrequency: 90, duration: 0.6, gain: 0.024, type: 'sine' } },
  ],
  'cast-pulse': [{ tone: { frequency: 340, endFrequency: 860, duration: 0.2, gain: 0.014, type: 'sine' } }],
  'pulse-launch': [{ tone: { frequency: 720, endFrequency: 1180, duration: 0.09, gain: 0.014, type: 'triangle' } }],
  'pulse-impact': [
    { tone: { frequency: 940, endFrequency: 320, duration: 0.16, gain: 0.022, type: 'sine' } },
    { noise: { duration: 0.06, gain: 0.016, frequency: 2000 } },
  ],
  // Rising instead of falling away: a blow played backward.
  rewind: [
    { tone: { frequency: 110, endFrequency: 1240, duration: 0.24, gain: 0.03, type: 'sawtooth' } },
    { tone: { frequency: 220, endFrequency: 1660, duration: 0.3, gain: 0.02, type: 'sine' } },
    { noise: { duration: 0.2, gain: 0.034, frequency: 1800 } },
  ],
  tomorrow: [
    { tone: { frequency: 440, endFrequency: 1760, duration: 0.34, gain: 0.024, type: 'triangle' } },
    { tone: { frequency: 660, endFrequency: 2640, duration: 0.44, gain: 0.016, type: 'sine' } },
  ],
  'seconds-later': [
    { tone: { frequency: 60, endFrequency: 980, duration: 0.6, gain: 0.034, type: 'sawtooth' } },
    { tone: { frequency: 1320, endFrequency: 660, duration: 0.7, gain: 0.02, type: 'sine' } },
  ],
  'self-fades': [{ tone: { frequency: 780, endFrequency: 260, duration: 0.3, gain: 0.018, type: 'sine' } }],
  'cast-heal': [{ tone: { frequency: 260, endFrequency: 640, duration: 0.32, gain: 0.018, type: 'sine' } }],
  'heal-impact': [{ tone: { frequency: 520, endFrequency: 860, duration: 0.24, gain: 0.02, type: 'sine' } }],
  'dome-closes': [
    { tone: { frequency: 420, endFrequency: 1320, duration: 0.36, gain: 0.024, type: 'triangle' } },
    { noise: { duration: 0.22, gain: 0.022, frequency: 2800 } },
  ],
  'ward-impact': [{ tone: { frequency: 360, endFrequency: 180, duration: 0.24, gain: 0.022, type: 'triangle' } }],
  hurt: [
    { noise: { duration: 0.13, gain: 0.045, frequency: 520 } },
    { tone: { frequency: 120, endFrequency: 70, duration: 0.16, gain: 0.03, type: 'square' } },
  ],
  pickup: [{ tone: { frequency: 410, endFrequency: 760, duration: 0.16, gain: 0.026, type: 'sine' } }],
  drop: [{ tone: { frequency: 420, endFrequency: 210, duration: 0.16, gain: 0.024, type: 'triangle' } }],
  equip: [{ tone: { frequency: 270, endFrequency: 430, duration: 0.14, gain: 0.025, type: 'triangle' } }],
  room: [{ tone: { frequency: 130, endFrequency: 190, duration: 0.3, gain: 0.012, type: 'sine' } }],
  step: [{ noise: { duration: 0.045, gain: 0.012, frequency: 260 } }],
  chest: [{ tone: { frequency: 330, endFrequency: 660, duration: 0.22, gain: 0.027, type: 'triangle' } }],
  'warden-phase': [
    { noise: { duration: 0.28, gain: 0.035, frequency: 420 } },
    { tone: { frequency: 92, endFrequency: 38, duration: 0.5, gain: 0.032, type: 'sawtooth' } },
    { tone: { frequency: 180, endFrequency: 72, duration: 0.36, gain: 0.022, type: 'triangle' } },
  ],
  interrupt: [
    { tone: { frequency: 660, endFrequency: 1180, duration: 0.16, gain: 0.026, type: 'triangle' } },
    { tone: { frequency: 990, endFrequency: 1480, duration: 0.22, gain: 0.018, type: 'sine' } },
  ],
  practice: [
    { noise: { duration: 0.06, gain: 0.028, frequency: 920 } },
    { tone: { frequency: 170, endFrequency: 95, duration: 0.09, gain: 0.02, type: 'triangle' } },
  ],
  'hero-chosen': [
    { tone: { frequency: 330, endFrequency: 660, duration: 0.22, gain: 0.028, type: 'triangle' } },
    { tone: { frequency: 660, endFrequency: 990, duration: 0.26, gain: 0.02, type: 'sine' } },
  ],
  earned: [
    { tone: { frequency: 440, endFrequency: 880, duration: 0.24, gain: 0.026, type: 'triangle' } },
    { tone: { frequency: 660, endFrequency: 1320, duration: 0.3, gain: 0.018, type: 'sine' } },
  ],
  axe: [
    { noise: { duration: 0.16, gain: 0.045, frequency: 900 } },
    { tone: { frequency: 130, endFrequency: 58, duration: 0.18, gain: 0.03, type: 'triangle' } },
  ],
  bash: [
    { noise: { duration: 0.08, gain: 0.045, frequency: 1300 } },
    { tone: { frequency: 300, endFrequency: 120, duration: 0.12, gain: 0.03, type: 'square' } },
  ],
  frenzy: [
    { noise: { duration: 0.3, gain: 0.03, frequency: 500 } },
    { tone: { frequency: 90, endFrequency: 210, duration: 0.36, gain: 0.034, type: 'sawtooth' } },
  ],
  howl: [
    { tone: { frequency: 260, endFrequency: 520, duration: 0.32, gain: 0.03, type: 'sine' } },
    { tone: { frequency: 392, endFrequency: 640, duration: 0.42, gain: 0.016, type: 'triangle' } },
  ],
  bite: [
    { noise: { duration: 0.06, gain: 0.03, frequency: 1500 } },
    { tone: { frequency: 180, endFrequency: 90, duration: 0.08, gain: 0.02, type: 'square' } },
  ],
  'arrow-launch': [{ noise: { duration: 0.07, gain: 0.026, frequency: 2600 } }],
  'arrow-impact': [
    { noise: { duration: 0.06, gain: 0.03, frequency: 1700 } },
    { tone: { frequency: 240, endFrequency: 130, duration: 0.08, gain: 0.016, type: 'triangle' } },
  ],
  'beast-down': [{ tone: { frequency: 300, endFrequency: 110, duration: 0.4, gain: 0.026, type: 'sine' } }],
  whirlwind: [
    { noise: { duration: 0.22, gain: 0.04, frequency: 1600 } },
    { tone: { frequency: 240, endFrequency: 110, duration: 0.24, gain: 0.026, type: 'sawtooth' } },
  ],
  'glacial-nova': [
    { noise: { duration: 0.16, gain: 0.03, frequency: 2600 } },
    { tone: { frequency: 1120, endFrequency: 260, duration: 0.32, gain: 0.028, type: 'sine' } },
    { tone: { frequency: 740, endFrequency: 420, duration: 0.26, gain: 0.018, type: 'triangle' } },
  ],
  shatter: [
    { noise: { duration: 0.12, gain: 0.036, frequency: 3200 } },
    { tone: { frequency: 1380, endFrequency: 540, duration: 0.16, gain: 0.026, type: 'triangle' } },
  ],
  'blade-rush': [
    { noise: { duration: 0.2, gain: 0.044, frequency: 2200 } },
    { tone: { frequency: 520, endFrequency: 150, duration: 0.2, gain: 0.02, type: 'sawtooth' } },
  ],
  'shield-wall': [
    { noise: { duration: 0.1, gain: 0.05, frequency: 700 } },
    { tone: { frequency: 196, endFrequency: 98, duration: 0.34, gain: 0.034, type: 'triangle' } },
    { tone: { frequency: 392, endFrequency: 294, duration: 0.4, gain: 0.016, type: 'sine' } },
  ],
  meteor: [
    { noise: { duration: 0.18, gain: 0.036, frequency: 620 } },
    { tone: { frequency: 170, endFrequency: 48, duration: 0.24, gain: 0.03, type: 'triangle' } },
  ],
  'ward-burst': [
    { noise: { duration: 0.2, gain: 0.04, frequency: 1100 } },
    { tone: { frequency: 620, endFrequency: 140, duration: 0.3, gain: 0.028, type: 'triangle' } },
  ],
  blood: [
    { noise: { duration: 0.16, gain: 0.045, frequency: 620 } },
    { tone: { frequency: 190, endFrequency: 60, duration: 0.18, gain: 0.026, type: 'sawtooth' } },
  ],
  fed: [
    { tone: { frequency: 98, endFrequency: 196, duration: 0.5, gain: 0.04, type: 'sawtooth' } },
    { tone: { frequency: 147, endFrequency: 294, duration: 0.55, gain: 0.024, type: 'triangle' } },
  ],
  // A blade that bites into a body, and one with everything behind it.
  'axe-lands': [
    { noise: { duration: 0.07, gain: 0.034, frequency: 900 } },
    { tone: { frequency: 170, endFrequency: 80, duration: 0.09, gain: 0.024, type: 'triangle' } },
  ],
  skull: [
    { noise: { duration: 0.12, gain: 0.07, frequency: 1500 } },
    { tone: { frequency: 130, endFrequency: 42, duration: 0.3, gain: 0.06, type: 'triangle' } },
    { tone: { frequency: 720, endFrequency: 240, duration: 0.12, gain: 0.02, type: 'square' } },
  ],
  'axes-home': [
    { noise: { duration: 0.28, gain: 0.05, frequency: 1700 } },
    { tone: { frequency: 160, endFrequency: 430, duration: 0.26, gain: 0.026, type: 'triangle' } },
  ],
  caught: [
    { noise: { duration: 0.05, gain: 0.04, frequency: 2300 } },
    { tone: { frequency: 300, endFrequency: 220, duration: 0.12, gain: 0.026, type: 'triangle' } },
  ],
  tremor: [
    { noise: { duration: 0.05, gain: 0.026, frequency: 700 } },
    { tone: { frequency: 150, endFrequency: 110, duration: 0.08, gain: 0.018, type: 'triangle' } },
  ],
  'tremor-full': [
    { noise: { duration: 0.16, gain: 0.036, frequency: 480 } },
    { tone: { frequency: 98, endFrequency: 147, duration: 0.3, gain: 0.034, type: 'triangle' } },
  ],
  boulder: [
    { noise: { duration: 0.35, gain: 0.06, frequency: 300 } },
    { tone: { frequency: 66, endFrequency: 44, duration: 0.7, gain: 0.05, type: 'sawtooth' } },
  ],
  'thrown-axe': [
    { noise: { duration: 0.24, gain: 0.04, frequency: 1150 } },
    { tone: { frequency: 210, endFrequency: 140, duration: 0.26, gain: 0.024, type: 'triangle' } },
  ],
  earthsplitter: [
    { noise: { duration: 0.35, gain: 0.055, frequency: 360 } },
    { tone: { frequency: 82, endFrequency: 34, duration: 0.46, gain: 0.04, type: 'sawtooth' } },
  ],
  alpha: [
    { tone: { frequency: 150, endFrequency: 330, duration: 0.5, gain: 0.036, type: 'sawtooth' } },
    { tone: { frequency: 98, endFrequency: 65, duration: 0.7, gain: 0.034, type: 'triangle' } },
    { noise: { duration: 0.34, gain: 0.036, frequency: 420 } },
  ],
  'huge-bite': [
    { noise: { duration: 0.12, gain: 0.05, frequency: 900 } },
    { tone: { frequency: 110, endFrequency: 48, duration: 0.18, gain: 0.034, type: 'square' } },
  ],
  stampede: [
    { noise: { duration: 0.34, gain: 0.06, frequency: 240 } },
    { tone: { frequency: 72, endFrequency: 44, duration: 1.1, gain: 0.05, type: 'triangle' } },
    { tone: { frequency: 58, endFrequency: 92, duration: 0.8, gain: 0.03, type: 'square' } },
  ],
  trampled: [
    { noise: { duration: 0.1, gain: 0.044, frequency: 420 } },
    { tone: { frequency: 104, endFrequency: 42, duration: 0.14, gain: 0.032, type: 'triangle' } },
  ],
  // The sky splits, and it rolls on for a while.
  thunder: [
    { noise: { duration: 0.08, gain: 0.07, frequency: 3600 } },
    { noise: { duration: 0.7, gain: 0.05, frequency: 220 } },
    { tone: { frequency: 90, endFrequency: 34, duration: 0.6, gain: 0.04, type: 'sawtooth' } },
  ],
  spark: [
    { noise: { duration: 0.06, gain: 0.034, frequency: 4200 } },
    { tone: { frequency: 1500, endFrequency: 420, duration: 0.08, gain: 0.014, type: 'square' } },
  ],
  charged: [
    { tone: { frequency: 330, endFrequency: 1320, duration: 0.22, gain: 0.018, type: 'triangle' } },
    { noise: { duration: 0.12, gain: 0.02, frequency: 4200 } },
  ],
  // Water breaks open, and something heavy comes with it.
  'shark-rises': [
    { noise: { duration: 0.34, gain: 0.052, frequency: 900 } },
    { tone: { frequency: 62, endFrequency: 190, duration: 0.24, gain: 0.044, type: 'sawtooth' } },
  ],
  'shark-bite': [
    { noise: { duration: 0.07, gain: 0.052, frequency: 1900 } },
    { tone: { frequency: 180, endFrequency: 52, duration: 0.14, gain: 0.04, type: 'triangle' } },
  ],
  swallowed: [
    { tone: { frequency: 260, endFrequency: 44, duration: 0.34, gain: 0.05, type: 'sine' } },
    { noise: { duration: 0.22, gain: 0.04, frequency: 420 } },
  ],
  torpedo: [
    { noise: { duration: 0.42, gain: 0.05, frequency: 1300 } },
    { tone: { frequency: 420, endFrequency: 70, duration: 0.36, gain: 0.034, type: 'sawtooth' } },
  ],
  'ray-glides': [
    { tone: { frequency: 120, endFrequency: 240, duration: 0.7, gain: 0.03, type: 'sine' } },
    { noise: { duration: 0.6, gain: 0.02, frequency: 1600 } },
  ],
  'storm-ray': [
    { tone: { frequency: 58, endFrequency: 116, duration: 1.1, gain: 0.05, type: 'sawtooth' } },
    { tone: { frequency: 232, endFrequency: 174, duration: 1.3, gain: 0.022, type: 'sine' } },
    { noise: { duration: 0.9, gain: 0.04, frequency: 520 } },
  ],
  dolphin: [
    { tone: { frequency: 1700, endFrequency: 2600, duration: 0.09, gain: 0.01, type: 'sine' } },
    { tone: { frequency: 2300, endFrequency: 1500, duration: 0.16, gain: 0.01, type: 'sine' } },
  ],
  'small-splash': [
    { noise: { duration: 0.18, gain: 0.032, frequency: 1500 } },
    { tone: { frequency: 300, endFrequency: 120, duration: 0.1, gain: 0.014, type: 'sine' } },
  ],
  overload: [
    { noise: { duration: 0.16, gain: 0.05, frequency: 3000 } },
    { tone: { frequency: 900, endFrequency: 60, duration: 0.24, gain: 0.034, type: 'sawtooth' } },
  ],
  trident: [
    { noise: { duration: 0.1, gain: 0.07, frequency: 3400 } },
    { noise: { duration: 0.6, gain: 0.05, frequency: 300 } },
    { tone: { frequency: 140, endFrequency: 36, duration: 0.5, gain: 0.056, type: 'triangle' } },
    { tone: { frequency: 988, endFrequency: 740, duration: 0.5, gain: 0.014, type: 'sine' } },
  ],
  'big-bolt': [
    { noise: { duration: 0.12, gain: 0.056, frequency: 1500 } },
    { tone: { frequency: 220, endFrequency: 62, duration: 0.22, gain: 0.044, type: 'sawtooth' } },
  ],
  'bolt-lands': [
    { noise: { duration: 0.07, gain: 0.044, frequency: 2100 } },
    { tone: { frequency: 330, endFrequency: 120, duration: 0.1, gain: 0.024, type: 'triangle' } },
  ],
  // Each step clicks like a wheel that is wound up, and then it catches.
  aimed: [{ tone: { frequency: 1320, endFrequency: 1540, duration: 0.05, gain: 0.014, type: 'triangle' } }],
  'wide-open': [
    { tone: { frequency: 880, endFrequency: 1320, duration: 0.16, gain: 0.026, type: 'triangle' } },
    { tone: { frequency: 1760, endFrequency: 1760, duration: 0.24, gain: 0.012, type: 'sine' } },
  ],
  'weak-spot': [
    { noise: { duration: 0.1, gain: 0.07, frequency: 2600 } },
    { noise: { duration: 0.34, gain: 0.05, frequency: 300 } },
    { tone: { frequency: 260, endFrequency: 44, duration: 0.36, gain: 0.056, type: 'triangle' } },
  ],
  straw: [
    { noise: { duration: 0.2, gain: 0.04, frequency: 3600 } },
    { noise: { duration: 0.12, gain: 0.03, frequency: 900 } },
  ],
  smoke: [
    { noise: { duration: 0.34, gain: 0.05, frequency: 520 } },
    { noise: { duration: 0.08, gain: 0.04, frequency: 2400 } },
  ],
  'hop-back': [{ noise: { duration: 0.14, gain: 0.034, frequency: 760 } }],
  headshot: [
    { noise: { duration: 0.06, gain: 0.05, frequency: 2800 } },
    { tone: { frequency: 1180, endFrequency: 590, duration: 0.2, gain: 0.022, type: 'triangle' } },
  ],
  'bow-lands': [
    { noise: { duration: 0.22, gain: 0.054, frequency: 360 } },
    { tone: { frequency: 110, endFrequency: 46, duration: 0.3, gain: 0.042, type: 'triangle' } },
    { tone: { frequency: 520, endFrequency: 392, duration: 0.3, gain: 0.014, type: 'square' } },
  ],
  // A blade that rings, and somebody who will not try again.
  perfect: [
    { noise: { duration: 0.06, gain: 0.05, frequency: 3600 } },
    { tone: { frequency: 1180, endFrequency: 1120, duration: 0.42, gain: 0.022, type: 'triangle' } },
    { tone: { frequency: 150, endFrequency: 58, duration: 0.2, gain: 0.046, type: 'triangle' } },
  ],
  parry: [
    { noise: { duration: 0.05, gain: 0.036, frequency: 4200 } },
    { tone: { frequency: 1560, endFrequency: 1420, duration: 0.2, gain: 0.016, type: 'triangle' } },
  ],
  // Steel goes up, and what it sounds like when it was there in time.
  'sword-up': [
    { noise: { duration: 0.1, gain: 0.024, frequency: 2600 } },
    { tone: { frequency: 620, endFrequency: 980, duration: 0.1, gain: 0.014, type: 'triangle' } },
  ],
  'spell-breaker': [
    { noise: { duration: 0.16, gain: 0.05, frequency: 3200 } },
    { tone: { frequency: 1240, endFrequency: 210, duration: 0.24, gain: 0.03, type: 'sawtooth' } },
  ],
  'good-parry': [
    { noise: { duration: 0.07, gain: 0.06, frequency: 3800 } },
    { tone: { frequency: 1760, endFrequency: 1740, duration: 0.55, gain: 0.03, type: 'triangle' } },
    { tone: { frequency: 2637, endFrequency: 2620, duration: 0.45, gain: 0.014, type: 'sine' } },
    { tone: { frequency: 190, endFrequency: 70, duration: 0.18, gain: 0.05, type: 'triangle' } },
  ],
  moment: [
    { tone: { frequency: 392, endFrequency: 392, duration: 0.7, gain: 0.024, type: 'sine' } },
    { tone: { frequency: 588, endFrequency: 588, duration: 0.8, gain: 0.02, type: 'sine' } },
    { tone: { frequency: 784, endFrequency: 1176, duration: 0.6, gain: 0.014, type: 'triangle' } },
  ],
  giant: [
    { noise: { duration: 0.4, gain: 0.05, frequency: 420 } },
    { tone: { frequency: 58, endFrequency: 98, duration: 0.8, gain: 0.055, type: 'sawtooth' } },
    { tone: { frequency: 294, endFrequency: 288, duration: 0.7, gain: 0.02, type: 'triangle' } },
  ],
  pillar: [
    { noise: { duration: 0.24, gain: 0.036, frequency: 2200 } },
    { tone: { frequency: 660, endFrequency: 330, duration: 0.4, gain: 0.026, type: 'sine' } },
    { tone: { frequency: 990, endFrequency: 990, duration: 0.5, gain: 0.01, type: 'sine' } },
  ],
  light: [
    { tone: { frequency: 523, endFrequency: 784, duration: 0.3, gain: 0.018, type: 'sine' } },
  ],
  'light-hammer': [
    { noise: { duration: 0.4, gain: 0.04, frequency: 900 } },
    { tone: { frequency: 130, endFrequency: 260, duration: 0.5, gain: 0.034, type: 'triangle' } },
    { tone: { frequency: 520, endFrequency: 780, duration: 0.4, gain: 0.012, type: 'sine' } },
  ],
  sanctuary: [
    { tone: { frequency: 262, endFrequency: 262, duration: 1.2, gain: 0.026, type: 'sine' } },
    { tone: { frequency: 392, endFrequency: 392, duration: 1.2, gain: 0.02, type: 'sine' } },
    { tone: { frequency: 659, endFrequency: 659, duration: 1, gain: 0.012, type: 'sine' } },
  ],
  // What enemies and the crypt itself do.
  growl: [
    { noise: { duration: 0.5, gain: 0.04, frequency: 300 } },
    { tone: { frequency: 88, endFrequency: 52, duration: 0.6, gain: 0.036, type: 'sawtooth' } },
    { tone: { frequency: 131, endFrequency: 70, duration: 0.5, gain: 0.018, type: 'square' } },
  ],
  crash: [
    { noise: { duration: 0.26, gain: 0.055, frequency: 380 } },
    { tone: { frequency: 96, endFrequency: 36, duration: 0.34, gain: 0.04, type: 'triangle' } },
  ],
  charge: [
    { noise: { duration: 0.3, gain: 0.05, frequency: 700 } },
    { tone: { frequency: 120, endFrequency: 260, duration: 0.2, gain: 0.026, type: 'sawtooth' } },
  ],
  lance: [
    { noise: { duration: 0.18, gain: 0.044, frequency: 1900 } },
    { tone: { frequency: 460, endFrequency: 120, duration: 0.24, gain: 0.026, type: 'sawtooth' } },
  ],
  toll: [
    { tone: { frequency: 220, endFrequency: 214, duration: 0.9, gain: 0.034, type: 'sine' } },
    { tone: { frequency: 523, endFrequency: 512, duration: 0.6, gain: 0.014, type: 'sine' } },
    { noise: { duration: 0.2, gain: 0.03, frequency: 500 } },
  ],
  erupt: [
    { noise: { duration: 0.18, gain: 0.04, frequency: 760 } },
    { tone: { frequency: 150, endFrequency: 62, duration: 0.26, gain: 0.028, type: 'triangle' } },
  ],
  blaze: [
    { noise: { duration: 0.3, gain: 0.046, frequency: 1100 } },
    { tone: { frequency: 90, endFrequency: 190, duration: 0.3, gain: 0.022, type: 'sawtooth' } },
  ],
  grasp: [
    { noise: { duration: 0.12, gain: 0.03, frequency: 2100 } },
    { tone: { frequency: 620, endFrequency: 180, duration: 0.3, gain: 0.02, type: 'sine' } },
  ],
  ghost: [
    { tone: { frequency: 380, endFrequency: 720, duration: 0.32, gain: 0.018, type: 'sine' } },
    { tone: { frequency: 570, endFrequency: 300, duration: 0.4, gain: 0.012, type: 'sine' } },
  ],
  spikes: [
    { noise: { duration: 0.09, gain: 0.044, frequency: 3000 } },
    { tone: { frequency: 880, endFrequency: 420, duration: 0.12, gain: 0.018, type: 'square' } },
  ],
  splash: [
    { noise: { duration: 0.34, gain: 0.05, frequency: 1500 } },
    { tone: { frequency: 300, endFrequency: 90, duration: 0.28, gain: 0.018, type: 'sine' } },
  ],
  rise: [
    { noise: { duration: 0.35, gain: 0.034, frequency: 340 } },
    { tone: { frequency: 70, endFrequency: 150, duration: 0.42, gain: 0.026, type: 'triangle' } },
  ],
  stagger: [
    { tone: { frequency: 520, endFrequency: 260, duration: 0.34, gain: 0.022, type: 'triangle' } },
    { noise: { duration: 0.16, gain: 0.04, frequency: 480 } },
  ],
  'shield-struck': [
    { noise: { duration: 0.07, gain: 0.034, frequency: 1500 } },
    { tone: { frequency: 440, endFrequency: 330, duration: 0.16, gain: 0.02, type: 'triangle' } },
  ],
  stairs: [
    { noise: { duration: 0.5, gain: 0.03, frequency: 420 } },
    { tone: { frequency: 147, endFrequency: 294, duration: 0.7, gain: 0.02, type: 'sine' } },
  ],
  // The captain's bell, from far away.
  'ships-bell': [
    { tone: { frequency: 147, endFrequency: 143, duration: 3, gain: 0.034, type: 'sine' } },
    { tone: { frequency: 349, endFrequency: 341, duration: 2, gain: 0.014, type: 'sine' } },
  ],
  bell: [
    { tone: { frequency: 196, endFrequency: 194, duration: 2.6, gain: 0.05, type: 'sine' } },
    { tone: { frequency: 466, endFrequency: 462, duration: 1.8, gain: 0.022, type: 'sine' } },
    { tone: { frequency: 784, endFrequency: 776, duration: 1.1, gain: 0.012, type: 'triangle' } },
    { noise: { duration: 0.06, gain: 0.03, frequency: 2400 } },
  ],
  // The world holds its breath, and then something enormous lands.
  ultimate: [
    { tone: { frequency: 52, endFrequency: 210, duration: 1.1, gain: 0.06, type: 'sawtooth' } },
    { tone: { frequency: 220, endFrequency: 880, duration: 1.2, gain: 0.026, type: 'sine' } },
    { noise: { duration: 0.35, gain: 0.03, frequency: 700 } },
  ],
  // --- a Druid ---
  'cast-hedge': [{ tone: { frequency: 150, endFrequency: 84, duration: 0.22, gain: 0.02, type: 'sawtooth' } }],
  'cast-thorn': [{ tone: { frequency: 280, endFrequency: 620, duration: 0.16, gain: 0.013, type: 'triangle' } }],
  'thorn-launch': [{ noise: { duration: 0.08, gain: 0.024, frequency: 2200 } }],
  'thorn-impact': [
    { noise: { duration: 0.07, gain: 0.03, frequency: 1300 } },
    { tone: { frequency: 210, endFrequency: 110, duration: 0.09, gain: 0.018, type: 'triangle' } },
  ],
  brambles: [
    { noise: { duration: 0.22, gain: 0.04, frequency: 1100 } },
    { tone: { frequency: 150, endFrequency: 70, duration: 0.24, gain: 0.03, type: 'triangle' } },
  ],
  roots: [
    { noise: { duration: 0.34, gain: 0.05, frequency: 620 } },
    { tone: { frequency: 92, endFrequency: 46, duration: 0.42, gain: 0.05, type: 'triangle' } },
  ],
  // Wood that creaks as it grows, and shuts.
  hedge: [
    { tone: { frequency: 118, endFrequency: 210, duration: 0.3, gain: 0.03, type: 'sawtooth' } },
    { noise: { duration: 0.12, gain: 0.05, frequency: 1500 } },
    { tone: { frequency: 78, endFrequency: 44, duration: 0.5, gain: 0.05, type: 'triangle' } },
  ],
  grove: [
    { tone: { frequency: 392, endFrequency: 523, duration: 0.5, gain: 0.024, type: 'sine' } },
    { tone: { frequency: 587, endFrequency: 784, duration: 0.7, gain: 0.02, type: 'triangle' } },
    { noise: { duration: 0.3, gain: 0.018, frequency: 1600 } },
  ],
  'change-shape': [
    { tone: { frequency: 150, endFrequency: 340, duration: 0.28, gain: 0.032, type: 'triangle' } },
    { noise: { duration: 0.26, gain: 0.036, frequency: 900 } },
  ],
  'wolf-bite': [
    { noise: { duration: 0.07, gain: 0.042, frequency: 1500 } },
    { tone: { frequency: 190, endFrequency: 90, duration: 0.1, gain: 0.026, type: 'square' } },
  ],
  fangs: [
    { noise: { duration: 0.16, gain: 0.07, frequency: 900 } },
    { tone: { frequency: 160, endFrequency: 48, duration: 0.26, gain: 0.06, type: 'sawtooth' } },
  ],
  claws: [
    { noise: { duration: 0.06, gain: 0.04, frequency: 2600 } },
    { tone: { frequency: 420, endFrequency: 180, duration: 0.07, gain: 0.018, type: 'sawtooth' } },
  ],
  'tail-swipe': [
    { noise: { duration: 0.24, gain: 0.06, frequency: 700 } },
    { tone: { frequency: 170, endFrequency: 60, duration: 0.3, gain: 0.05, type: 'triangle' } },
  ],
  'pin-down': [
    { noise: { duration: 0.14, gain: 0.06, frequency: 460 } },
    { tone: { frequency: 240, endFrequency: 70, duration: 0.24, gain: 0.044, type: 'sawtooth' } },
  ],
  'rex-roar': [
    { tone: { frequency: 110, endFrequency: 44, duration: 1.3, gain: 0.12, type: 'sawtooth' } },
    { noise: { duration: 1.1, gain: 0.08, frequency: 420 } },
  ],
  'critical-bite': [
    { noise: { duration: 0.12, gain: 0.1, frequency: 2200 } },
    { tone: { frequency: 220, endFrequency: 36, duration: 0.6, gain: 0.12, type: 'sawtooth' } },
    { tone: { frequency: 880, endFrequency: 440, duration: 0.3, gain: 0.04, type: 'triangle' } },
  ],
  devour: [
    { noise: { duration: 0.16, gain: 0.09, frequency: 800 } },
    { tone: { frequency: 130, endFrequency: 40, duration: 0.5, gain: 0.09, type: 'sawtooth' } },
  ],
  'horn-slam': [
    { tone: { frequency: 120, endFrequency: 30, duration: 0.5, gain: 0.1, type: 'sine' } },
    { noise: { duration: 0.45, gain: 0.07, frequency: 260 } },
  ],
  'three-horns': [
    { tone: { frequency: 260, endFrequency: 120, duration: 0.12, gain: 0.05, type: 'triangle' } },
    { noise: { duration: 0.1, gain: 0.05, frequency: 900 } },
  ],
  'crest-breaks': [
    { tone: { frequency: 620, endFrequency: 1240, duration: 0.18, gain: 0.05, type: 'triangle' } },
    { noise: { duration: 0.12, gain: 0.03, frequency: 2600 } },
  ],
  'blood-plates': [
    { tone: { frequency: 72, endFrequency: 58, duration: 0.18, gain: 0.1, type: 'sine' } },
    { tone: { frequency: 180, endFrequency: 320, duration: 0.6, gain: 0.05, type: 'triangle' } },
    { noise: { duration: 0.2, gain: 0.05, frequency: 1400 } },
  ],
  'primal-challenge': [
    { tone: { frequency: 110, endFrequency: 26, duration: 0.7, gain: 0.12, type: 'sine' } },
    { tone: { frequency: 300, endFrequency: 80, duration: 0.24, gain: 0.05, type: 'sawtooth' } },
    { noise: { duration: 0.4, gain: 0.09, frequency: 420 } },
  ],
  impale: [
    { tone: { frequency: 420, endFrequency: 140, duration: 0.2, gain: 0.06, type: 'sawtooth' } },
    { noise: { duration: 0.22, gain: 0.07, frequency: 800 } },
  ],
  'egg-hatches': [
    { noise: { duration: 0.06, gain: 0.08, frequency: 2600 } },
    { noise: { duration: 0.3, gain: 0.07, frequency: 1300 } },
    { tone: { frequency: 330, endFrequency: 990, duration: 0.7, gain: 0.05, type: 'triangle' } },
    { tone: { frequency: 660, endFrequency: 1320, duration: 0.9, gain: 0.03, type: 'sine' } },
  ],
  'egg-cracks': [
    { noise: { duration: 0.05, gain: 0.06, frequency: 3200 } },
    { tone: { frequency: 120, endFrequency: 70, duration: 0.16, gain: 0.06, type: 'sine' } },
    { tone: { frequency: 520, endFrequency: 780, duration: 0.22, gain: 0.04, type: 'triangle' } },
  ],
  'hoof-stomp': [
    { tone: { frequency: 90, endFrequency: 34, duration: 0.42, gain: 0.1, type: 'sine' } },
    { noise: { duration: 0.24, gain: 0.07, frequency: 340 } },
  ],
  headbutt: [
    { noise: { duration: 0.09, gain: 0.05, frequency: 520 } },
    { tone: { frequency: 120, endFrequency: 54, duration: 0.16, gain: 0.042, type: 'triangle' } },
  ],
  'horn-rush': [
    { noise: { duration: 0.32, gain: 0.06, frequency: 380 } },
    { tone: { frequency: 84, endFrequency: 40, duration: 0.42, gain: 0.06, type: 'triangle' } },
  ],
  // The Rogue.
  dagger: [
    { noise: { duration: 0.05, gain: 0.03, frequency: 2800 } },
    { tone: { frequency: 520, endFrequency: 260, duration: 0.06, gain: 0.014, type: 'triangle' } },
  ],
  'cheap-steal': [
    { noise: { duration: 0.07, gain: 0.045, frequency: 900 } },
    { tone: { frequency: 300, endFrequency: 90, duration: 0.14, gain: 0.036, type: 'triangle' } },
  ],
  nightshade: [
    { noise: { duration: 0.09, gain: 0.034, frequency: 3200 } },
    { tone: { frequency: 240, endFrequency: 120, duration: 0.3, gain: 0.02, type: 'sine' } },
  ],
  'rising-spin': [
    { noise: { duration: 0.22, gain: 0.036, frequency: 2000 } },
    { tone: { frequency: 420, endFrequency: 980, duration: 0.24, gain: 0.018, type: 'sine' } },
  ],
  waltz: [
    { tone: { frequency: 660, endFrequency: 990, duration: 0.18, gain: 0.02, type: 'sine' } },
    { tone: { frequency: 880, endFrequency: 1320, duration: 0.3, gain: 0.014, type: 'triangle' } },
    { noise: { duration: 0.2, gain: 0.024, frequency: 2200 } },
  ],
  lotus: [
    { tone: { frequency: 740, endFrequency: 1108, duration: 0.34, gain: 0.018, type: 'sine' } },
    { tone: { frequency: 1480, endFrequency: 1760, duration: 0.2, gain: 0.008, type: 'triangle' } },
  ],
  slipped: [
    { noise: { duration: 0.1, gain: 0.022, frequency: 1700 } },
  ],
  backstab: [
    { noise: { duration: 0.07, gain: 0.04, frequency: 2400 } },
    { tone: { frequency: 180, endFrequency: 62, duration: 0.2, gain: 0.04, type: 'triangle' } },
  ],
  shade: [
    { tone: { frequency: 150, endFrequency: 90, duration: 0.3, gain: 0.018, type: 'sine' } },
    { noise: { duration: 0.16, gain: 0.012, frequency: 500 } },
  ],
  'shade-bursts': [
    { noise: { duration: 0.18, gain: 0.034, frequency: 700 } },
    { tone: { frequency: 200, endFrequency: 60, duration: 0.26, gain: 0.03, type: 'triangle' } },
  ],
  'shadow-realm': [
    { tone: { frequency: 90, endFrequency: 260, duration: 0.5, gain: 0.036, type: 'sine' } },
    { noise: { duration: 0.34, gain: 0.026, frequency: 620 } },
  ],
  'dark-end': [
    { tone: { frequency: 70, endFrequency: 28, duration: 0.7, gain: 0.08, type: 'sine' } },
    { tone: { frequency: 260, endFrequency: 52, duration: 0.3, gain: 0.034, type: 'sawtooth' } },
    { noise: { duration: 0.3, gain: 0.05, frequency: 800 } },
  ],
  vanish: [
    { noise: { duration: 0.3, gain: 0.032, frequency: 1100 } },
    { tone: { frequency: 520, endFrequency: 130, duration: 0.34, gain: 0.018, type: 'sine' } },
  ],
  'savage-blow': [
    { noise: { duration: 0.06, gain: 0.04, frequency: 3400 } },
    { tone: { frequency: 880, endFrequency: 330, duration: 0.09, gain: 0.022, type: 'sawtooth' } },
  ],
  critical: [
    { tone: { frequency: 1240, endFrequency: 620, duration: 0.09, gain: 0.022, type: 'triangle' } },
    { noise: { duration: 0.05, gain: 0.03, frequency: 3600 } },
  ],
  assassinate: [
    { noise: { duration: 0.05, gain: 0.05, frequency: 4200 } },
    { tone: { frequency: 1760, endFrequency: 220, duration: 0.16, gain: 0.026, type: 'triangle' } },
    { tone: { frequency: 110, endFrequency: 36, duration: 0.4, gain: 0.07, type: 'sine' } },
  ],
  'bomb-drops': [
    { tone: { frequency: 620, endFrequency: 410, duration: 0.05, gain: 0.014, type: 'triangle' } },
    { tone: { frequency: 310, endFrequency: 260, duration: 0.07, gain: 0.01, type: 'sine' } },
  ],
  bomb: [
    { noise: { duration: 0.24, gain: 0.06, frequency: 900 } },
    { tone: { frequency: 130, endFrequency: 38, duration: 0.34, gain: 0.06, type: 'sine' } },
  ],
  'many-bombs': [
    { noise: { duration: 0.35, gain: 0.1, frequency: 1100 } },
    { tone: { frequency: 110, endFrequency: 26, duration: 0.8, gain: 0.11, type: 'sine' } },
    { tone: { frequency: 190, endFrequency: 50, duration: 0.4, gain: 0.05, type: 'triangle' } },
  ],
  'ultimate-hit': [
    { tone: { frequency: 96, endFrequency: 24, duration: 1.4, gain: 0.12, type: 'sine' } },
    { tone: { frequency: 150, endFrequency: 40, duration: 0.6, gain: 0.05, type: 'triangle' } },
    { noise: { duration: 0.35, gain: 0.1, frequency: 1400 } },
  ],
  'ultimate-ready': [
    { tone: { frequency: 523, endFrequency: 523, duration: 0.25, gain: 0.026, type: 'triangle' } },
    { tone: { frequency: 784, endFrequency: 1175, duration: 0.6, gain: 0.024, type: 'sine' } },
  ],
  'time-tick': [
    { tone: { frequency: 1300, endFrequency: 900, duration: 0.05, gain: 0.03, type: 'square' } },
    { tone: { frequency: 220, endFrequency: 180, duration: 0.18, gain: 0.02, type: 'triangle' } },
  ],
  horn: [
    { tone: { frequency: 146, endFrequency: 196, duration: 1.3, gain: 0.05, type: 'sawtooth' } },
    { tone: { frequency: 293, endFrequency: 392, duration: 1.3, gain: 0.02, type: 'triangle' } },
  ],
  'gravity-well': [
    { tone: { frequency: 300, endFrequency: 46, duration: 0.9, gain: 0.034, type: 'sine' } },
    { noise: { duration: 0.8, gain: 0.018, frequency: 420 } },
  ],
  collapse: [
    { tone: { frequency: 70, endFrequency: 34, duration: 0.55, gain: 0.05, type: 'sine' } },
    { noise: { duration: 0.35, gain: 0.04, frequency: 900 } },
  ],
  'level-up': [
    { tone: { frequency: 392, endFrequency: 392, duration: 0.2, gain: 0.024, type: 'triangle' } },
    { tone: { frequency: 523, endFrequency: 784, duration: 0.4, gain: 0.026, type: 'triangle' } },
    { tone: { frequency: 784, endFrequency: 1568, duration: 0.55, gain: 0.018, type: 'sine' } },
  ],
};

export function playSfx(name) {
  if (muted || !audioContext || audioContext.state !== 'running') return;
  for (const recipe of SFX_RECIPES[name] ?? []) {
    if (recipe.noise) playNoise(recipe.noise);
    if (recipe.tone) playTone(recipe.tone);
  }
}
