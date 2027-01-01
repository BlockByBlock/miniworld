import * as THREE from 'three';
import { CRYPT_STEPS, DELVE_STEPS } from './game/delve-route.js';
import { isInterruptibleAttack } from './game/world-rules.js';
import { DUNGEON_ACTOR_PADDING } from './movement-contracts.js';
import { createCryptProfile, waitForProfileTarget } from './optimization-contracts.js';
import { WORLD_DATA } from './world-data.js';

// Opt-in browser diagnostics for ?e2e pages: published state snapshots, the
// keyboard smoke, the fast functional checkpoint, the __cryptRun profiling
// route, and window.__cryptTest. `game` exposes the internals they drive;
// `player`, `townNpcs`, and `renderingPaused` are getters, because the game sets them later.
export function installDiagnostics(game) {
  const {
    app,
    state,
    camera,
    zoneRenderGroups,
    enemies,
    lootDrops,
    objective,
    objectiveDetail,
    countLivingEnemies,
    runObjectivesComplete,
    isOpened,
    updateZoneVisibility,
    enterDungeon,
    talkToTownNpc,
    updateProgression,
    moveActorWithinMap,
    createLootVisual,
    nearestLootDrop,
    updateLootDrops,
    findGate,
    clearEnemies,
    openGate,
    interact,
    clearInputState,
  } = game;
  const movementDirection = new THREE.Vector3();
  const cameraForward = new THREE.Vector3();

  const e2eState = {
    activeDiagnostic: null,
    routeUsed: false,
    errors: [],
    smoke: null,
    lastResult: null,
    fastGateTransitions: 0,
  };
  let e2eStatus = null;

  // `onlyHere` leaves out enemies in other rooms, for a player who looks often.
  function e2eSnapshot({ onlyHere = false } = {}) {
    return {
      mode: state.mode,
      chapter: state.chapter,
      chartRead: state.chartRead,
      zoneId: state.currentZoneId,
      roomId: state.currentRoomId,
      position: game.player
        ? { x: game.player.root.position.x, y: game.player.root.position.y, z: game.player.root.position.z }
        : null,
      playerHp: state.playerHp,
      playerMaxHp: state.playerMaxHp,
      difficulty: state.difficulty,
      hero: game.getHeroState(),
      companions: state.companions.map((companion) => ({
        uid: companion.uid,
        kind: companion.kind,
        hp: companion.hp,
        maxHp: companion.maxHp,
        down: companion.down,
        x: companion.actor.root.position.x,
        z: companion.actor.root.position.z,
      })),
      // Where Rowan is, as long as anybody can see them in the crypt.
      guide: game.getGuide(),
      charge: state.combat.charge,
      ultimate: state.combat.ultimate && { ...state.combat.ultimate },
      seals: { ...state.seals },
      archiveKey: state.archiveKey,
      seed: state.seed,
      chests: state.chests.map((chest) => ({
        id: chest.id,
        roomId: chest.roomId,
        kind: chest.kind,
        opened: chest.opened,
      })),
      gates: state.gates.map((gate) => ({
        corridorId: gate.corridorId,
        open: gate.open,
        fromRoomId: gate.fromRoomId,
        toRoomId: gate.toRoomId,
      })),
      enemies: enemies.filter(({ roomId }) => !onlyHere || roomId === state.currentRoomId).map((enemy) => ({
        id: enemy.id,
        name: enemy.name,
        roomId: enemy.roomId,
        dead: enemy.dead,
        dormant: enemy.dormant,
        called: enemy.calledBy !== null,
        boss: enemy.boss,
        champion: enemy.champion,
        hp: enemy.hp,
        maxHp: enemy.maxHp,
        shield: enemy.shield,
        phase: enemy.phase,
        awake: enemy.awake,
        frozen: enemy.frozenTimer > 0,
        cold: enemy.cold,
        stunned: enemy.stunTimer > 0,
        burning: enemy.burnTimer > 0,
        isCasting: isInterruptibleAttack(enemy.pendingEnemyAttack),
        x: enemy.root.position.x,
        z: enemy.root.position.z,
      })),
      livingEnemies: countLivingEnemies(),
      // What a Duelist goes by, see createDuelist().
      swings: game.getSwings(),
      parryWait: state.actionCooldowns.interrupt,
      reward: state.combat.reward,
      picked: state.combat.picked,
      threats: game.getThreats().map(({ label, damage, remaining, shapes, byBoss }) => ({ label, damage, remaining, shapes, byBoss })),
      gear: structuredClone(state.gear),
      drafts: state.drafts,
      loot: lootDrops.map(({ itemId, value, collected, discarded, position: { x, z } }) => ({ itemId, value, collected, discarded, x, z })),
      objectives: {
        complete: runObjectivesComplete(),
        title: objective.textContent,
        detail: objectiveDetail.textContent,
      },
      finished: state.finished,
      failed: state.failed,
      interactionCount: state.interactionCount,
      lastInteraction: state.lastInteraction,
      windowRuntimeErrors: [...e2eState.errors],
    };
  }

  let lastPublishAt = -Infinity;
  let isWatched = true;
  function publishE2eSnapshot(force = false) {
    if (!e2eStatus || !isWatched) return;
    // Interface ticks call this every frame; serialize at most every 100 ms
    // unless a caller forces it (results, errors, readiness flips).
    const now = performance.now();
    if (!force && now - lastPublishAt < 100) return;
    lastPublishAt = now;
    const snapshot = e2eSnapshot();
    const serialized = JSON.stringify(snapshot);
    app.dataset.gameReady = String(state.loaded);
    app.dataset.e2eSnapshot = serialized;
    app.dataset.e2eResult = e2eState.lastResult ? JSON.stringify(e2eState.lastResult) : '';
    app.dataset.e2eErrors = JSON.stringify(e2eState.errors);
    e2eStatus.value = serialized;
    e2eStatus.textContent = serialized;
  }

  function sampleKeyboardSmokeMovement() {
    const smoke = e2eState.smoke;
    if (!smoke || !game.player) return;
    const position = game.player.root.position;
    if (smoke.sampleMode !== state.mode) {
      smoke.sampleMode = state.mode;
      smoke.sample = { x: position.x, z: position.z };
      return;
    }
    const dx = position.x - smoke.sample.x;
    const dz = position.z - smoke.sample.z;
    const distance = Math.hypot(dx, dz);
    if (distance > 0.0001) {
      smoke.pathDistance += distance;
      smoke.forwardTravel += dx * smoke.cameraForward.x + dz * smoke.cameraForward.z;
    }
    smoke.sample = { x: position.x, z: position.z };
  }

  function setE2eResult(result) {
    e2eState.lastResult = result;
    publishE2eSnapshot(true);
  }

  e2eStatus = document.createElement('output');
  e2eStatus.id = 'e2e-status';
  e2eStatus.hidden = true;
  e2eStatus.setAttribute('aria-label', 'End-to-end test state');
  app.append(e2eStatus);
  window.addEventListener('error', (event) => {
    e2eState.errors.push(event.error?.message ?? event.message ?? 'runtime error');
    publishE2eSnapshot(true);
  });
  window.addEventListener('unhandledrejection', (event) => {
    e2eState.errors.push(String(event.reason?.message ?? event.reason ?? 'unhandled rejection'));
    publishE2eSnapshot(true);
  });

  // --- Profiling instrumentation (opt in through __cryptRun) ---
  window.__cryptProfile = null;
  window.__cryptDone = false;
  window.__cryptError = null;
  window.__cryptMark = (label) => {
    const profile = window.__cryptProfile;
    if (profile?.active) profile.marks.push({ t: performance.now(), label });
  };

  function diagnosticBlockReason() {
    if (!state.loaded) return 'Wait for the game to finish loading.';
    if (game.renderingPaused) return 'Wait for the graphics context to recover.';
    if (e2eState.activeDiagnostic) return 'Another diagnostic is already running.';
    if (e2eState.routeUsed || state.mode !== 'town' || state.teleporting) {
      return 'Reload the page to start a diagnostic from town.';
    }
    return '';
  }

  window.__cryptRun = async (instant = false) => {
    const blocked = diagnosticBlockReason();
    if (blocked) throw new Error(blocked);
    e2eState.activeDiagnostic = 'profile';
    e2eState.routeUsed = true;
    const profile = window.__cryptProfile ??= createCryptProfile();
    profile.frames.length = 0;
    profile.zones.length = 0;
    profile.marks.length = 0;
    profile.active = true;
    window.__cryptDone = false;
    window.__cryptError = null;
    const wait = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));
    // Around the furniture, as a player walks.
    const walkTo = (x, z, threshold = 0.4) => waitForProfileTarget({
      x,
      z,
      setTarget: (target) => { window.__cryptWalkTarget = target && { ...target, around: true }; },
      getPosition: () => game.player.root.position,
      wait,
      threshold,
    });
    const clearProfileRoom = () => clearEnemies((enemy) => enemy.roomId === state.currentRoomId);
    let roomId = null;
    const play = {
      talkTo: async ({ role }) => {
        const npc = game.townNpcs.find((candidate) => candidate.role === role);
        if (!instant) await walkTo(npc.root.position.x, npc.root.position.z);
        window.__cryptMark(`town:at-${npc.id ?? role}`);
        talkToTownNpc(npc);
        window.__cryptWalkTarget = null;
      },
      // Someone opens the way. Whatever lies there may still have to be built.
      tick: async () => {
        for (let tries = 0; state.mode === 'town' && tries < 200; tries += 1) await wait(100);
        if (state.mode !== 'dungeon') throw new Error('Profile route did not leave the village.');
        window.__cryptMark(`${state.chapter}:entered`);
      },
      openGate: async ({ corridorId }) => {
        const gate = findGate(corridorId);
        await walkTo(gate.position.x, gate.position.z, 1.2);
        openGate(gate);
        if (!gate.open) throw new Error(`Profile route could not open ${corridorId}.`);
        await wait(100);
      },
      moveTo: ({ x, z }) => walkTo(x, z),
      clearRoom: async () => clearProfileRoom(),
      fight: async () => clearProfileRoom(),
      interact: async () => {
        interact();
        await wait(100);
      },
    };
    try {
      window.__cryptMark('route:start');
      for (const step of DELVE_STEPS) {
        if (step.champion) continue;
        await play[step.type](step);
        if (state.finished) break;
        if (state.currentRoomId === roomId || state.mode !== 'dungeon') continue;
        roomId = state.currentRoomId;
        window.__cryptMark(`room:${roomId}`);
        // Lets the lights and the first frames of the room settle.
        await wait(800);
      }
    } catch (error) {
      window.__cryptError = error instanceof Error ? error.message : String(error);
      throw error;
    } finally {
      profile.active = false;
      window.__cryptDone = true;
      window.__cryptWalkTarget = null;
      e2eState.activeDiagnostic = null;
    }
  };

  // Auto-walk hook: when a profile target exists, the game's player update
  // calls this first and skips its keyboard movement for the frame.
  function autoWalk(delta) {
    const target = window.__cryptWalkTarget;
    const player = game.player;
    if (!target || !player || player.dead || player.attackLock > 0) return false;
    movementDirection.set(target.x - player.root.position.x, 0, target.z - player.root.position.z);
    const distance = movementDirection.length();
    if (distance <= 0.25) return false;
    if (target.around) {
      state.started = true;
      state.combatStarted = true;
      return game.walkToward(target, 0.25, player.speed * delta * 1.15, true);
    }
    movementDirection.normalize();
    const step = player.speed * delta * 1.15;
    moveActorWithinMap(player, movementDirection.x * step, movementDirection.z * step, DUNGEON_ACTOR_PADDING);
    player.faceDirection(movementDirection);
    player.play(['running', 'walking']);
    state.started = true;
    state.combatStarted = true;
    sampleKeyboardSmokeMovement();
    return true;
  }

  // --- Fast functional-checkpoint surface (opt in through ?e2e) ---
  // Not a performance instrument: it bypasses animation time. Use __cryptRun
  // for any timing/frame measurement.
  const placeAt = (x, z) => {
    if (!game.player) throw new Error('World not built yet.');
    game.clearClickMove?.();
    game.player.root.position.x = x;
    game.player.root.position.z = z;
    updateProgression();
    publishE2eSnapshot(true);
  };
  const clearAllEnemies = () => clearEnemies();
  const openFastGate = (corridorId) => {
    const gate = findGate(corridorId);
    if (!gate) throw new Error(`No gate for ${corridorId}.`);
    openGate(gate);
    if (!gate.open) throw new Error(`Fast route could not open ${corridorId}.`);
  };
  const runFastCheckpoint = async () => {
    const blocked = diagnosticBlockReason();
    if (blocked) throw new Error(blocked);
    e2eState.activeDiagnostic = 'fast-checkpoint';
    e2eState.routeUsed = true;
    setE2eResult(null);
    const startedAt = performance.now();
    e2eState.fastGateTransitions = 0;
    try {
      enterDungeon();
      state.started = true;
      clearAllEnemies();
      const lootDrop = createLootVisual({ itemId: 'healingDraft' }, game.player.root.position);
      const lootGroup = zoneRenderGroups.get(lootDrop.zoneId);
      const lootPhase = lootDrop.phase;
      updateZoneVisibility('hub', true);
      updateLootDrops(0.1);
      const lootHidden = lootDrop.root.parent === lootGroup
        && !lootGroup.visible && lootDrop.phase === lootPhase && nearestLootDrop(2) === null;
      updateZoneVisibility('entrance', true);
      updateLootDrops(0.1);
      const lootRevealed = lootGroup.visible && lootDrop.phase !== lootPhase && nearestLootDrop(2) === lootDrop;
      interact();

      const gateCount = state.gates.length;
      let gatesOpened = 0;
      let tooEarly = null;
      let learned = false;
      const { skills } = WORLD_DATA.heroes.roster[state.heroId].tree[0];
      const [firstSkill, lastSkill] = [skills[0], skills.at(-1)];
      const play = {
        openGate({ corridorId }) {
          openFastGate(corridorId);
          gatesOpened += 1;
        },
        moveTo: ({ x, z }) => placeAt(x, z),
        interact({ kind, id }) {
          interact();
          if (state.lastInteraction?.kind !== kind || state.lastInteraction.id !== id) throw new Error(`Fast route could not use ${id}.`);
          if (id !== 'west-seal') return;
          tooEarly = game.learnSkill(lastSkill.id).reason;
          learned = game.learnSkill(firstSkill.id).ok;
        },
      };
      for (const step of CRYPT_STEPS) play[step.type]?.(step);
      await new Promise((resolve) => window.requestAnimationFrame(resolve));
      await new Promise((resolve) => window.requestAnimationFrame(resolve));
      const snapshot = e2eSnapshot();
      const requiredChestIds = ['west-seal', 'east-seal', 'archive-key', 'warden-spoils'];
      const assertions = {
        cameHome: snapshot.mode === 'town' && snapshot.chapter === 'shore' && !snapshot.finished && !snapshot.failed,
        seals: snapshot.seals.west && snapshot.seals.east,
        archiveKey: snapshot.archiveKey,
        requiredChests: requiredChestIds.every((id) => isOpened(id)),
        skillLearned: tooEarly === 'needs-row' && learned && state.learned.includes(firstSkill.id),
        lootHidden,
        lootRevealed,
        lootCollected: lootDrop.collected && lootDrop.root.parent === null,
        // Those chests, the loot, and the stairs.
        interacted: snapshot.interactionCount === requiredChestIds.length + 2,
        gateTraversal: gatesOpened > gateCount && e2eState.fastGateTransitions === gatesOpened
          && snapshot.gates.every((gate) => !gate.open),
        // The shore is still ahead.
        objectives: !snapshot.objectives.complete,
      };
      setE2eResult({
        kind: 'fast-functional-checkpoint',
        pass: Object.values(assertions).every(Boolean),
        durationMs: Math.round(performance.now() - startedAt),
        assertions,
        snapshot,
      });
    } catch (error) {
      setE2eResult({
        kind: 'fast-functional-checkpoint',
        pass: false,
        durationMs: Math.round(performance.now() - startedAt),
        error: error instanceof Error ? error.message : String(error),
        snapshot: e2eSnapshot(),
      });
    } finally {
      e2eState.activeDiagnostic = null;
    }
  };
  const startKeyboardSmoke = () => {
    const blocked = diagnosticBlockReason();
    if (blocked) throw new Error(blocked);
    e2eState.activeDiagnostic = 'keyboard-smoke';
    clearInputState();
    const rowan = game.townNpcs.find((npc) => npc.role === 'Hunter');
    if (rowan) game.player.root.position.copy(rowan.root.position);
    state.lastInteraction = null;
    camera.getWorldDirection(cameraForward);
    cameraForward.y = 0;
    cameraForward.normalize();
    e2eState.smoke = {
      startedAt: performance.now(),
      cameraForward: { x: cameraForward.x, z: cameraForward.z },
      interactionBefore: state.interactionCount,
      lastInteractionBefore: state.lastInteraction,
      errorsBefore: e2eState.errors.length,
      sampleMode: state.mode,
      sample: { x: game.player.root.position.x, z: game.player.root.position.z },
      pathDistance: 0,
      forwardTravel: 0,
    };
    setE2eResult(null);
  };
  const finishKeyboardSmoke = () => {
    if (e2eState.activeDiagnostic && e2eState.activeDiagnostic !== 'keyboard-smoke') return;
    const smoke = e2eState.smoke;
    if (!smoke) {
      setE2eResult({ kind: 'keyboard-smoke', pass: false, error: 'Smoke was not started.' });
      return;
    }
    e2eState.smoke = null;
    e2eState.activeDiagnostic = null;
    const distance = smoke.pathDistance;
    const forwardDot = distance > 0.001 ? smoke.forwardTravel / distance : 0;
    const assertions = {
      cameraRelativeW: distance > 0.1 && forwardDot > 0.55,
      interacted: state.interactionCount > smoke.interactionBefore
        && state.lastInteraction !== smoke.lastInteractionBefore
        && state.lastInteraction?.kind === 'npc',
      windowRuntimeErrors: e2eState.errors.length === smoke.errorsBefore,
    };
    setE2eResult({
      kind: 'keyboard-smoke',
      pass: Object.values(assertions).every(Boolean),
      durationMs: Math.round(performance.now() - smoke.startedAt),
      assertions,
      errorSources: ['window.error', 'unhandledrejection'],
      movement: { distance, forwardDot },
      snapshot: e2eSnapshot(),
    });
  };

  const panel = document.createElement('section');
  panel.id = 'e2e-controls';
  panel.setAttribute('aria-label', 'Browser validation controls');
  panel.style.cssText = 'position:fixed;left:8px;top:8px;z-index:9999;display:flex;gap:4px;';
  const addCommand = (command, label, handler) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.e2eCommand = command;
    button.textContent = label;
    button.addEventListener('click', async () => {
      if (e2eState.activeDiagnostic
        && (command !== 'smoke-finish' || e2eState.activeDiagnostic !== 'keyboard-smoke')) return;
      try {
        await handler();
      } catch (error) {
        setE2eResult({ kind: command, pass: false, error: error instanceof Error ? error.message : String(error), snapshot: e2eSnapshot() });
      }
      publishE2eSnapshot(true);
    });
    panel.append(button);
  };
  addCommand('smoke-start', 'Start keyboard smoke', startKeyboardSmoke);
  addCommand('smoke-finish', 'Finish keyboard smoke', finishKeyboardSmoke);
  addCommand('fast-checkpoint', 'Run fast checkpoint', runFastCheckpoint);
  app.append(panel);

  // How long each step of building the crypt held up the village.
  const buildSteps = [];

  window.__cryptTest = {
    snapshot: e2eSnapshot,
    getBuildSteps: () => buildSteps,
    // Preparing a picture takes longer than the rest of a frame. Tests that only
    // walk and fight do without, but nothing can be clicked in the scene then. They
    // ask for a snapshot when they need one, so none is published either.
    closeEyes() {
      game.getRenderer().render = () => {};
      isWatched = false;
    },
    whereabouts: () => ({
      mode: state.mode,
      position: { x: game.player.root.position.x, z: game.player.root.position.z },
      roomId: state.currentRoomId,
      finished: state.finished,
      failed: state.failed,
    }),
    canStand: (x, z, padding) => game.isWalkable(x, z, padding),
    renderMetrics: () => game.getRenderMetrics?.() ?? null,
    getSettings: () => game.getSettings?.() ?? null,
    updateSetting: (patch) => game.updateSetting?.(patch),
    getRunStats: () => game.getRunStats?.() ?? null,
    getDeathRecap: () => game.getDeathRecap?.() ?? [],
    getPracticeSummary: () => game.getPracticeSummary?.() ?? null,
    selectTownDummy: () => game.selectTownDummy?.(),
    selectEnemyByName: (name) => game.selectEnemyByName?.(name) ?? false,
    selectEnemyById: (id) => game.selectEnemyById(id),
    isClickMoving: () => game.isClickMoving?.() ?? false,
    useAction(action) { game.useAction?.(action); },
    // For tests that only want to watch a fight.
    restoreHero: () => { state.playerHp = state.playerMaxHp; },
    damagePlayer(amount, sourceName, options) { game.damagePlayer?.(amount, sourceName, options); },
    damageBeasts: (amount) => game.damageBeasts(amount),
    woundBoss: (share) => game.woundBoss(share),
    // As if the hero had fought long enough for their ultimate.
    fillCharge() { state.combat.charge = 1; },
    // Answers nothing: a test would get a copy of the whole scene, which takes seconds.
    createLootAtPlayer(itemId = 'healingDraft', value = WORLD_DATA.items[itemId].min) { createLootVisual({ itemId, value }, game.player.root.position); },
    // Where on the screen an item or a chest is, for tests that point the mouse at it.
    whereIs(id) {
      const { root } = state.chests.find((chest) => chest.id === id) ?? lootDrops.find((drop) => drop.itemId === id && !drop.collected);
      const { x, y } = root.getWorldPosition(new THREE.Vector3()).setY(0.4).project(camera);
      return { x: (x * 0.5 + 0.5) * window.innerWidth, y: (-y * 0.5 + 0.5) * window.innerHeight };
    },
    openHeroScreen: () => game.setHeroScreenOpen(true),
    closeHeroScreen: () => game.setHeroScreenOpen(false),
    setHero: (heroId) => game.setHero(heroId),
    learnSkill: (skillId) => game.learnSkill(skillId),
    unlockUltimate: (ultimateId) => game.unlockUltimate(ultimateId),
    setDifficulty: (difficultyId) => game.setDifficulty?.(difficultyId),
    talkToNpcByRole: (role) => {
      const npc = game.townNpcs.find((candidate) => candidate.role === role);
      if (npc) talkToTownNpc(npc);
      return Boolean(npc);
    },
    enterDungeon,
    placeAt,
    clearRoom() {
      clearEnemies((enemy) => enemy.roomId === state.currentRoomId);
    },
    restoreShade: () => game.restoreShade(),
    openGateById(corridorId) {
      const gate = findGate(corridorId);
      if (!gate) throw new Error(`No gate for ${corridorId}.`);
      openGate(gate);
      return gate.open;
    },
  };

  return {
    noteBuildStep: (milliseconds) => buildSteps.push(milliseconds),
    publish: publishE2eSnapshot,
    onGateTraversal() {
      e2eState.fastGateTransitions += 1;
    },
    sampleMovement: sampleKeyboardSmokeMovement,
    autoWalk,
  };
}
