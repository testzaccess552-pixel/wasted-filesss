import { world, system } from "@minecraft/server";

export const STATE_KEY = "borya:state_v1";
export const PLAYER_BOOK_KEY = "borya:got_book_v1";
export const BORYA_ENTITY_ID = "borya:borya";
export const BORYA_TAG = "borya_companion";
export const BOOK_ITEM_ID = "borya:companion_book";

// Fight XP thresholds per level from FightProgress.java:
// ЗОМБИ_НА_УРОВЕНЬ[level] * 6
export const FIGHT_XP_THRESHOLDS = [12, 18, 24, 30, 36, 48, 66, 90, 120, 162, 216, 282, 378, 504, 672];
// Mine XP thresholds per level from MineProgress.java
export const MINE_XP_THRESHOLDS = [30, 40, 54, 72, 96, 128, 170, 226, 300];

export const TASK_LABELS = {
  idle: "Doing nothing",
  at_home: "At home",
  follow: "Following you",
  chop_wood: "Chopping wood for you",
  go_mining: "Mining ore",
  find_food: "Looking for food",
  sleep: "Sleeping",
  go_home: "Heading home",
  deliver_loot: "Handing over supplies",
  fight: "Fighting",
  faint: "Passed out",
  hiding_rain: "Taking shelter from rain",
  watching: "Watching you survive",
  gathering: "Crafting gear for himself",
  craft_item: "Crafting at a table",
  angry: "Grumbling at you",
  left: "Left permanently",
  // Phase 2 tasks
  recall: "Coming back to you",
  chat: "Talking with you",
  action: "Carrying out your order",
  scout: "Looking around",
  afk: "Keeping watch while you rest"
};

export const FIGHT_SKILLS = [
  { id: "sword_1", name: "Wooden Sword", req: null, desc: "Borya learns to use a wooden sword." },
  { id: "sword_2", name: "Stone Sword", req: "sword_1", desc: "Borya learns to use a stone sword." },
  { id: "sword_3", name: "Iron & Gold Sword", req: "sword_2", desc: "Borya learns to use iron and gold swords." },
  { id: "sword_4", name: "Diamond Sword", req: "sword_3", desc: "Borya learns to use a diamond sword." },
  { id: "sword_5", name: "Netherite Sword", req: "sword_4", desc: "Borya learns to use a netherite sword." },
  { id: "armor_1", name: "Leather & Chainmail Armor", req: "sword_1", desc: "Borya learns to wear leather and chainmail armor." },
  { id: "armor_2", name: "Iron & Gold Armor", req: "armor_1", desc: "Borya learns to wear iron and gold armor." },
  { id: "armor_3", name: "Diamond Armor", req: "armor_2", desc: "Borya learns to wear diamond armor." },
  { id: "armor_4", name: "Netherite Armor", req: "armor_3", desc: "Borya learns to wear netherite armor." },
  { id: "bow", name: "Bow", req: "sword_2", desc: "Borya learns to shoot a bow." },
  { id: "shield", name: "Shield", req: "armor_1", desc: "Borya learns to block with a shield." },
  { id: "sweep", name: "Sweeping Strike", req: "sword_3", desc: "Borya learns sweeping attacks that hit all nearby mobs." },
  { id: "jump_crit", name: "Critical Leap", req: "sword_2", desc: "Borya learns to perform critical jump strikes." },
  { id: "skeletons", name: "Skeletons", req: "bow", desc: "Borya learns to dodge skeleton arrows." },
  { id: "creeper", name: "Creeper", req: "sword_3", desc: "Borya learns hit-and-backstep tactics to defeat creepers safely." }
];

export const MINE_SKILLS = [
  { id: "pick_1", name: "Wooden Pickaxe", req: null, auto: true, desc: "Unlocks automatically while mining with you." },
  { id: "pick_2", name: "Stone & Gold Pickaxe", req: "pick_1", desc: "Borya learns to use stone and gold pickaxes." },
  { id: "pick_3", name: "Iron Pickaxe", req: "pick_2", desc: "Borya learns to use an iron pickaxe." },
  { id: "pick_4", name: "Diamond Pickaxe", req: "pick_3", desc: "Borya learns to use a diamond pickaxe." },
  { id: "pick_5", name: "Netherite Pickaxe", req: "pick_4", desc: "Borya learns to use a netherite pickaxe." },
  { id: "fortune_1", name: "Fortune I", req: "pick_2", desc: "Borya learns to occasionally mine extra ore from a block." },
  { id: "fortune_2", name: "Fortune II", req: "fortune_1", desc: "Borya gets extra ore from blocks more often." },
  { id: "fortune_3", name: "Fortune III", req: "fortune_2", desc: "Borya gets extra ore from blocks even more often." },
  { id: "mine_alone", name: "Goes Mining Alone", req: "pick_3", desc: "Borya learns to go mining alone or when asked." },
  { id: "finds", name: "Finds", req: "mine_alone", desc: "Borya brings rare finds from mines: enchanted books, golden apples, and music discs." }
];

export function createDefaultState() {
  return {
    version: 1,
    entityId: null,
    seatEntityId: null,
    ownerId: null,
    ownerName: null,
    spawnedOnce: false,
    leftForever: false,
    metPlayer: false,

    // Early observation / trust gate (Java: Borya watches first)
    trustTicks: 0,
    trustActions: 0,
    trustReady: false,

    // Mode & current task
    mode: "follow", // "follow" | "free" | "sit"
    task: "watching",
    lastKnownPos: null,
    lastKnownDim: "minecraft:overworld",

    // Home & Bed
    homePos: null,
    homeDim: "minecraft:overworld",
    bedPos: null,
    bedDim: "minecraft:overworld",

    // Core Meters (0..10)
    meters: {
      hunger: 10.0,
      energy: 10.0,
      relationship: 5.0,
      attention: 0.0
    },
    tired: false,
    fainted: false,
    sleeping: false,
    sleepStartTick: 0,
    faintStartTick: 0,

    // Phase 2: face expression, stance and AFK awareness
    expression: 0, // 0 normal, 1 blink, 2 happy, 3 angry, 4 sleepy, 5 curious
    // Eye-state system (Bedrock PNG eye overlay)
    eye: 0,
    eyeTarget: 0,
    eyeQueued: -1,
    eyeTransitioning: false,
    eyeBlinkUntil: 0,
    eyeLastChangeTick: -9999,
    eyePending: -1,
    eyePendingSince: 0,
    eyeAngryUntil: 0,
    eyeStarstruckUntil: 0,
    eyeHappyUntil: 0,
    eyeLastSeenItem: null,
    eyeLastSeenItemTick: -9999,
    eyeSlitTargetId: null,
    eyeSadUntil: 0,
    eyeJustWokeUntil: 0,
    eyeNextIdleBlink: 0,
    eyeIdleReturn: 0,
    lastOwnerSeenTick: 0,
    eyeSlitUntil: 0,
    eyeCuriousUntil: 0,
    eyeCuriousCooldownUntil: 0,
    eyeHitCount: 0,
    eyeHitTick: -9999,
    eyeStableCandidate: 0,
    eyeStableSince: 0,
    eyeBlinkStart: 0,
    eyeLookActive: false,
    eyeSaccadeDir: 0,
    eyeSaccadeUntil: 0,
    eyeNextSaccade: 0,
    crouching: false,
    afk: false,
    afkSinceTick: -9999,
    lastIdleTalkTick: -9999,

    // Anger / incident states
    walledCount: 0,
    lastWalledTick: -9999,
    angryUntilTick: -1,
    meatStolen: false,
    lastHuntedPos: null,
    lastHuntedTick: -9999,

    // Contextual question waiting for [R] reply
    pendingQuestion: null, // { id, prompt, yesLabel, noLabel, createdTick }
    answeredQuestions: [],

    // Task progress
    activeOrder: null, // { type, targetCount, progress, startedTick, durationTicks, loot }
    oreBagCount: 0,
    lastCraftGiftTick: -9999,

    // Equipped gear & block stockpile mirrors
    gear: {
      mainhand: null,
      offhand: null,
      head: null,
      chest: null,
      legs: null,
      feet: null
    },
    blocksCount: 0,

    // Borya Main Milestone Branch
    borya: {
      playTicks: 0,
      points: 0,
      toolsTier: 1, // 1=Wooden, 2=Stone/Gold, 3=Iron, 4=Diamond, 5=Netherite
      fightUnlocked: false,
      mineUnlocked: false,
      gatheringUnlocked: false
    },

    // Fight Skill Branch
    fight: {
      level: 0,
      xp: 0,
      points: 0,
      unlocked: []
    },

    // Mine Skill Branch
    mine: {
      level: 0,
      xp: 0,
      points: 0,
      unlocked: []
    },

    // Cooldowns & diagnostics
    cooldowns: {},
    marks: []
  };
}

// Absolute tick fields saved by a previous session are meaningless after a
// restart: system.currentTick resets to 0, so any saved "future" timestamp
// silently blocks its subsystem (dialogue cooldowns, eye state machine, AFK).
// Defaults of 0 mean "expired"; sentinel fields keep their -9999 form.
const LOAD_TICK_DEFAULTS = {
  lastOwnerSeenTick: 0,
  lastIdleTalkTick: -9999,
  lastWalledTick: -9999,
  lastHuntedTick: -9999,
  lastCraftGiftTick: -9999,
  afkSinceTick: -9999,
  sleepStartTick: 0,
  faintStartTick: 0,
  angryUntilTick: -1,
  eyeBlinkStart: 0,
  eyeBlinkUntil: 0,
  eyeNextIdleBlink: 0,
  eyeLastChangeTick: 0,
  eyeStableSince: 0,
  eyeStableCandidate: 0,
  eyeAngryUntil: 0,
  eyeStarstruckUntil: 0,
  eyeHappyUntil: 0,
  eyeSadUntil: 0,
  eyeSlitUntil: 0,
  eyeCuriousUntil: 0,
  eyeCuriousCooldownUntil: 0,
  eyeJustWokeUntil: 0,
  eyePendingSince: 0,
  eyeHitTick: 0
};

function sanitiseLoadedState(s) {
  const now = system.currentTick;
  const bad = v => typeof v !== "number" || !isFinite(v) || v < 0 || v > now;

  // Cooldowns are per-session by nature - drop them all.
  s.cooldowns = {};

  for (const [key, def] of Object.entries(LOAD_TICK_DEFAULTS)) {
    if (s[key] === undefined || bad(s[key])) s[key] = def;
  }

  // A mid-blink save would otherwise freeze processEyeTransition forever.
  s.eyeTransitioning = false;
  s.eyeQueued = -1;
  s.eyePending = -1;
  s.eyeIdleReturn = 0;
  s.eyeTarget = typeof s.eye === "number" ? s.eye : 0;

  // AFK never survives a restart.
  s.afk = false;

  // A stale owner (the dev-server bot, or an id that no longer exists) would
  // re-capture Borya on every restart: drop it so getOwnerPlayer can pick the
  // real nearby player on the very first tick.
  const ownerName = typeof s.ownerName === "string" ? s.ownerName : "";
  const ownerId = typeof s.ownerId === "string" ? s.ownerId : "";
  let staleOwner = !ownerId || /bot/i.test(ownerName);
  if (!staleOwner) {
    try {
      const online = world.getAllPlayers();
      if (online.length > 0 && !online.some(p => p.id === ownerId)) staleOwner = true;
    } catch {}
  }
  if (staleOwner) {
    s.ownerId = null;
    s.ownerName = null;
  }

  if (s.pendingQuestion && typeof s.pendingQuestion === "object") {
    if (bad(s.pendingQuestion.createdTick)) s.pendingQuestion.createdTick = now;
  }
  return s;
}

let cachedState = null;

export function getState() {
  if (cachedState) return cachedState;
  try {
    const raw = world.getDynamicProperty(STATE_KEY);
    if (typeof raw === "string" && raw.length > 0) {
      const parsed = JSON.parse(raw);
      const def = createDefaultState();
      cachedState = {
        ...def,
        ...parsed,
        meters: { ...def.meters, ...(parsed.meters || {}) },
        gear: { ...def.gear, ...(parsed.gear || {}) },
        borya: { ...def.borya, ...(parsed.borya || {}) },
        fight: { ...def.fight, ...(parsed.fight || {}) },
        mine: { ...def.mine, ...(parsed.mine || {}) },
        cooldowns: parsed.cooldowns || {},
        marks: Array.isArray(parsed.marks) ? parsed.marks : [],
        answeredQuestions: Array.isArray(parsed.answeredQuestions) ? parsed.answeredQuestions : []
      };
      sanitiseLoadedState(cachedState);
      return cachedState;
    }
  } catch (e) {
    // Fallback to clean state if corrupted
  }
  cachedState = createDefaultState();
  return cachedState;
}

export function saveState() {
  if (!cachedState) return;
  try {
    // Keep marks bounded
    if (cachedState.marks.length > 20) {
      cachedState.marks = cachedState.marks.slice(-20);
    }
    world.setDynamicProperty(STATE_KEY, JSON.stringify(cachedState));
  } catch (e) {
    // Ignore transient save errors
  }
}

export function hasFightSkill(state, skillId) {
  return state.fight.unlocked.includes(skillId);
}

export function hasMineSkill(state, skillId) {
  return state.mine.unlocked.includes(skillId);
}

export function getSwordTierLimit(state) {
  let tier = 0;
  for (let i = 1; i <= 5; i++) {
    if (hasFightSkill(state, `sword_${i}`)) tier = i;
  }
  return tier;
}

export function getArmorTierLimit(state) {
  let tier = 0;
  for (let i = 1; i <= 4; i++) {
    if (hasFightSkill(state, `armor_${i}`)) tier = i;
  }
  return tier;
}

export function getPickaxeTierLimit(state) {
  let tier = 0;
  for (let i = 1; i <= 5; i++) {
    if (hasMineSkill(state, `pick_${i}`)) tier = i;
  }
  return tier;
}

export function getToolTierLimit(state) {
  return state.borya.toolsTier || 1;
}

export function formatBar(value, max = 10, width = 10) {
  const clamped = Math.max(0, Math.min(max, value));
  const filled = Math.round((clamped / max) * width);
  return "\u00A7a" + "|".repeat(filled) + "\u00A77" + "|".repeat(width - filled) + "\u00A7r";
}

export function clampMeter(v) {
  return Math.max(0, Math.min(10, Math.round(v * 100) / 100));
}

export function isAngry(state, currentTick) {
  return state.meatStolen || (state.angryUntilTick > currentTick);
}
