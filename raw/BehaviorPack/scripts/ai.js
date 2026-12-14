import { world, system, ItemStack, EntityComponentTypes, EquipmentSlot, BlockPermutation } from "@minecraft/server";
import {
  getState,
  saveState,
  BORYA_ENTITY_ID,
  BORYA_TAG,
  BOOK_ITEM_ID,
  FIGHT_XP_THRESHOLDS,
  MINE_XP_THRESHOLDS,
  hasFightSkill,
  hasMineSkill,
  getPickaxeTierLimit,
  clampMeter,
  isAngry
} from "./state.js";
import { pickDialogue, LANG } from "./dialogue.js";
import {
  FOOD_VALUES,
  LOG_ITEMS,
  BUILDING_BLOCKS,
  evaluateItemPermission,
  addItemToBorya,
  getBoryaContainer,
  refreshBagSummary,
  syncEquipmentVisual,
  runAutonomousCrafting,
  craftGoalAtTable,
  addBagItem,
  takeBagMatching,
  formatItemName
} from "./gear.js";
import {
  ACTION_COSTS,
  BaritonePathFinder,
  hasLineOfSight,
  isStandable
} from "./pathfinding.js";

const DIMENSIONS = ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"];

export const ORE_BLOCKS = {
  "minecraft:coal_ore": { name: "Coal", tier: 1, drop: "minecraft:coal" },
  "minecraft:deepslate_coal_ore": { name: "Coal", tier: 1, drop: "minecraft:coal" },
  "minecraft:copper_ore": { name: "Copper", tier: 2, drop: "minecraft:raw_copper" },
  "minecraft:deepslate_copper_ore": { name: "Copper", tier: 2, drop: "minecraft:raw_copper" },
  "minecraft:iron_ore": { name: "Iron", tier: 2, drop: "minecraft:raw_iron" },
  "minecraft:deepslate_iron_ore": { name: "Iron", tier: 2, drop: "minecraft:raw_iron" },
  "minecraft:gold_ore": { name: "Gold", tier: 3, drop: "minecraft:raw_gold" },
  "minecraft:deepslate_gold_ore": { name: "Gold", tier: 3, drop: "minecraft:raw_gold" },
  "minecraft:lapis_ore": { name: "Lapis Lazuli", tier: 2, drop: "minecraft:lapis_lazuli" },
  "minecraft:deepslate_lapis_ore": { name: "Lapis Lazuli", tier: 2, drop: "minecraft:lapis_lazuli" },
  "minecraft:redstone_ore": { name: "Redstone", tier: 3, drop: "minecraft:redstone" },
  "minecraft:deepslate_redstone_ore": { name: "Redstone", tier: 3, drop: "minecraft:redstone" },
  "minecraft:lit_redstone_ore": { name: "Redstone", tier: 3, drop: "minecraft:redstone" },
  "minecraft:lit_deepslate_redstone_ore": { name: "Redstone", tier: 3, drop: "minecraft:redstone" },
  "minecraft:diamond_ore": { name: "Diamond", tier: 3, drop: "minecraft:diamond" },
  "minecraft:deepslate_diamond_ore": { name: "Diamond", tier: 3, drop: "minecraft:diamond" },
  "minecraft:emerald_ore": { name: "Emerald", tier: 3, drop: "minecraft:emerald" },
  "minecraft:deepslate_emerald_ore": { name: "Emerald", tier: 3, drop: "minecraft:emerald" }
};

const TIER_PICKAXE_NAMES = {
  1: "Wooden Pickaxe",
  2: "Stone Pickaxe",
  3: "Iron Pickaxe",
  4: "Diamond Pickaxe",
  5: "Netherite Pickaxe"
};

export const PASSIVE_PREY = new Set([
  "minecraft:cow",
  "minecraft:pig",
  "minecraft:sheep",
  "minecraft:chicken",
  "minecraft:rabbit"
]);

export const HOSTILE_MOBS = new Set([
  "minecraft:zombie",
  "minecraft:skeleton",
  "minecraft:spider",
  "minecraft:cave_spider",
  "minecraft:creeper",
  "minecraft:husk",
  "minecraft:stray",
  "minecraft:drowned",
  "minecraft:pillager",
  "minecraft:witch",
  "minecraft:slime",
  "minecraft:bogged"
]);

export const LOG_BLOCKS = new Set([...LOG_ITEMS]);

// Fight XP per kill: the mob WEIGHT from FightProgress.java, not a flat 1.
// Anything hostile that is not listed here is worth 50.
export const FIGHT_XP_WEIGHTS = {
  "minecraft:zombie": 6, "minecraft:husk": 6, "minecraft:drowned": 6,
  "minecraft:zombie_baby": 8,
  "minecraft:skeleton": 6, "minecraft:stray": 6, "minecraft:bogged": 6,
  "minecraft:cave_spider": 8,
  "minecraft:spider": 4, "minecraft:wolf": 4,
  "minecraft:slime": 2,
  "minecraft:silverfish": 2, "minecraft:endermite": 2, "minecraft:goat": 2,
  "minecraft:witch": 16, "minecraft:polar_bear": 16, "minecraft:guardian": 16,
  "minecraft:zombified_piglin": 16, "minecraft:vex": 16,
  "minecraft:vindicator": 30, "minecraft:enderman": 30, "minecraft:evoker": 30,
  "minecraft:iron_golem": 5
};
// Never worth fighting: no XP even if one dies nearby.
export const NO_FIGHT_XP = new Set([
  "minecraft:bee", "minecraft:warden", "minecraft:wither",
  "minecraft:ender_dragon", "minecraft:elder_guardian", "minecraft:phantom"
]);

// ---------------------------------------------------------------------------
// Issue 7: block hardness + tool speed tables for progressive, tool-scaled mining
// ---------------------------------------------------------------------------
const BLOCK_HARDNESS = {
  "minecraft:dirt": 0.5, "minecraft:grass_block": 0.6, "minecraft:sand": 0.5,
  "minecraft:red_sand": 0.5, "minecraft:gravel": 0.6, "minecraft:clay": 0.6,
  "minecraft:snow": 0.2, "minecraft:snow_layer": 0.1, "minecraft:netherrack": 0.4,
  "minecraft:soul_sand": 0.5, "minecraft:soul_soil": 0.5, "minecraft:end_stone": 3.0,
  "minecraft:stone": 1.5, "minecraft:cobblestone": 2.0, "minecraft:deepslate": 3.0,
  "minecraft:cobbled_deepslate": 3.5, "minecraft:andesite": 1.5, "minecraft:diorite": 1.5,
  "minecraft:granite": 1.5, "minecraft:tuff": 1.5, "minecraft:calcite": 0.75,
  "minecraft:basalt": 1.25, "minecraft:blackstone": 1.5, "minecraft:obsidian": 50.0,
  "minecraft:coal_ore": 3.0, "minecraft:deepslate_coal_ore": 4.5,
  "minecraft:copper_ore": 3.0, "minecraft:deepslate_copper_ore": 4.5,
  "minecraft:iron_ore": 3.0, "minecraft:deepslate_iron_ore": 4.5,
  "minecraft:gold_ore": 3.0, "minecraft:deepslate_gold_ore": 4.5,
  "minecraft:lapis_ore": 3.0, "minecraft:deepslate_lapis_ore": 4.5,
  "minecraft:redstone_ore": 3.0, "minecraft:deepslate_redstone_ore": 4.5,
  "minecraft:diamond_ore": 3.0, "minecraft:deepslate_diamond_ore": 4.5,
  "minecraft:emerald_ore": 3.0, "minecraft:deepslate_emerald_ore": 4.5
};
const TOOL_SPEED_MATERIALS = [
  ["netherite_", 9.0], ["diamond_", 8.0], ["golden_", 12.0],
  ["iron_", 6.0], ["stone_", 4.0], ["wooden_", 2.0]
];

function getToolSpeedMultiplier(itemId) {
  if (!itemId) return 1.0;
  for (const [prefix, speed] of TOOL_SPEED_MATERIALS) {
    if (itemId.includes(prefix)) return speed;
  }
  return 1.0;
}

function getMiningHardness(typeId) {
  if (!typeId) return 1.5;
  if (BLOCK_HARDNESS[typeId] !== undefined) return BLOCK_HARDNESS[typeId];
  if (typeId.includes("_log") || typeId.includes("_wood")) return 2.0;
  if (typeId.includes("_ore")) return 3.0;
  if (typeId.includes("deepslate")) return 3.0;
  if (typeId.includes("stone") || typeId.includes("_planks")) return 1.5;
  return 1.5;
}

function deductToolDurability(borya, state) {
  const id = state.gear.mainhand;
  if (!id) return;
  try {
    const container = getBoryaContainer(borya);
    if (!container) return;
    for (let i = 0; i < container.size; i++) {
      const it = container.getItem(i);
      if (!it || it.typeId !== id) continue;
      const dur = it.getComponent("minecraft:durability");
      if (dur) {
        const damage = (dur.damage || 0) + 1;
        if (damage >= dur.maxDurability) {
          container.setItem(i, undefined);
          state.gear.mainhand = null;
          
        } else {
          dur.damage = damage;
          container.setItem(i, it);
        }
      }
      break;
    }
  } catch {}
}

// Java reference (WalkerEntity.applySpeed / ticksPerBlock):
//   ticksPerBlock(a) = 1 / (2.158 * a * a)
//   run  a = 0.3606 -> 3.5638 ticks/block -> 0.28060 blocks/tick (5.612 b/s)
//   walk a = 0.3163 -> 4.6319 ticks/block -> 0.21591 blocks/tick (4.318 b/s)
// Borya therefore moves exactly like a player in the Java version.
const SCRIPT_WALK_SPEED = 0.21591;
const SCRIPT_SPRINT_SPEED = 0.2806;
const SCRIPT_COMMAND_SPEED = 0.21591;

// Crouching is exactly half of whatever pace is active. This is the ONLY place
// the crouch multiplier is applied; component groups must not halve it too.
const CROUCH_SPEED_MULT = 0.5;
function crouchSpeed (state, speed) {
  return state && state.crouching ? speed * CROUCH_SPEED_MULT : speed;
}

const VALUABLE_GIFT_TAGS = {
  "minecraft:totem_of_undying": "totem",
  "minecraft:netherite_ingot": "netherite",
  "minecraft:ancient_debris": "netherite",
  "minecraft:diamond": "diamond",
  "minecraft:emerald": "emerald",
  "minecraft:elytra": "elytra",
  "minecraft:heart_of_the_sea": "heart of the sea"
};

const BREAKABLE_NATURAL = new Set([
  "minecraft:dirt", "minecraft:grass_block", "minecraft:podzol", "minecraft:mycelium",
  "minecraft:sand", "minecraft:red_sand", "minecraft:gravel", "minecraft:clay",
  "minecraft:snow", "minecraft:snow_layer", "minecraft:netherrack",
  "minecraft:soul_sand", "minecraft:soul_soil", "minecraft:end_stone",
  "minecraft:andesite", "minecraft:diorite", "minecraft:granite", "minecraft:tuff",
  "minecraft:calcite", "minecraft:basalt", "minecraft:blackstone", "minecraft:magma"
]);

const PILLAR_FALLBACK = [
  "minecraft:cobblestone", "minecraft:dirt", "minecraft:cobbled_deepslate",
  "minecraft:oak_planks", "minecraft:spruce_planks", "minecraft:birch_planks",
  "minecraft:stone", "minecraft:netherrack"
];

let weatherState = "Clear";
let lastModeKey = "";
let lastSprintFlag = false;
let lastPaceKey = "";
let lastCombatKey = "";
let detourSign = 1;
let detourUntilTick = 0;
let lastBridgeTick = -9999;
let lastStepSoundTick = -9999;
let lastSprintHopTick = -9999;
let lastRotateTick = -9999;
let manualMoveMode = false;
let manualStallTicks = 0;

/** Hand movement control back to the native AI (never leave set_manual dangling). */
function releaseManualMove(borya) {
  if (!manualMoveMode) return;
  manualMoveMode = false;
  manualStallTicks = 0;
  try { borya.triggerEvent("borya:set_follow"); } catch {}
}

const stuckTracker = {
  x: 0, y: 0, z: 0,
  count: 0,
  lastBreakTick: -9999,
  lastPillarTick: -9999,
  initialized: false
};

export function setCachedWeather(w) {
  weatherState = w;
}

export function isRaining(dim) {
  try {
    if (dim?.id === "minecraft:overworld" && typeof dim.getWeather === "function") {
      const w = dim.getWeather();
      return w === "Rain" || w === "Thunder";
    }
  } catch {}
  return weatherState === "Rain" || weatherState === "Thunder";
}

export function distSq(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

export function dist(a, b) {
  return Math.sqrt(distSq(a, b));
}

export function findBoryaEntity(state) {
  if (state.leftForever) return null;
  if (state.entityId) {
    try {
      const byId = world.getEntity(state.entityId);
      if (byId && byId.isValid && byId.typeId === BORYA_ENTITY_ID) {
        state.lastKnownDim = byId.dimension.id;
        state.lastKnownPos = {
          x: Math.floor(byId.location.x),
          y: Math.floor(byId.location.y),
          z: Math.floor(byId.location.z)
        };
        return byId;
      }
    } catch {}
  }

  const dimsToTry = state.lastKnownDim
    ? [state.lastKnownDim, ...DIMENSIONS.filter(d => d !== state.lastKnownDim)]
    : DIMENSIONS;

  for (const dimId of dimsToTry) {
    try {
      const dim = world.getDimension(dimId);
      const list = dim.getEntities({ type: BORYA_ENTITY_ID, tags: [BORYA_TAG] });
      if (list.length > 0) {
        for (let i = 1; i < list.length; i++) {
          try { list[i].remove(); } catch {}
        }
        const b = list[0];
        state.entityId = b.id;
        state.lastKnownDim = b.dimension.id;
        state.lastKnownPos = {
          x: Math.floor(b.location.x),
          y: Math.floor(b.location.y),
          z: Math.floor(b.location.z)
        };
        return b;
      }
    } catch {}
  }
  return null;
}

export function getOwnerPlayer(state, borya = null) {
  const players = world.getAllPlayers();
  if (players.length === 0) return null;
  const recorded = state.ownerId ? players.find(p => p.id === state.ownerId) : null;
  const ref = borya && borya.isValid ? borya : null;
  if (!ref) return recorded || players[0];

  let here, dim;
  try {
    dim = ref.dimension;
    here = ref.location;
  } catch {
    return recorded || players[0];
  }
  const distanceTo = p => {
    try {
      if (p.dimension.id !== dim.id) return Infinity;
      const l = p.location;
      return Math.hypot(l.x - here.x, l.y - here.y, l.z - here.z);
    } catch {
      return Infinity;
    }
  };

  // 1. Same-dimension players, preferring the 128-block neighbourhood.
  const sameDim = players
    .map(p => ({ p, d: distanceTo(p) }))
    .filter(e => isFinite(e.d));
  const near = sameDim.filter(e => e.d <= 128);
  const pool = near.length > 0 ? near : sameDim;
  if (pool.length === 0) {
    // 4. No one in Borya's dimension: keep the recorded owner if connected.
    return recorded || players[0];
  }

  // 2. The recorded owner wins only while genuinely close (64 blocks).
  if (recorded) {
    const rec = pool.find(e => e.p.id === recorded.id);
    if (rec && rec.d <= 64) return recorded;
  }

  // 3. Otherwise the nearest player in the pool.
  pool.sort((a, b) => a.d - b.d);
  return pool[0].p;
}

export function playBoryaSound(borya, soundId) {
  if (!borya || !borya.isValid) return;
  try {
    borya.dimension.playSound(soundId, borya.location, { volume: 1.0, pitch: 1.0 });
  } catch {}
}

export function sayText(borya, text, opts = {}) {
  if (!text) return;
  const state = getState();
  const tick = system.currentTick;
  const cdKey = opts.cooldownKey || null;
  const cooldownTicks = opts.cooldownTicks ?? 60;
  if (cdKey && state.cooldowns[cdKey] && tick < state.cooldowns[cdKey]) return;
  if (cdKey) state.cooldowns[cdKey] = tick + cooldownTicks;

  // Broadcast: everyone within 32 blocks, else everyone in the dimension.
  let targets = [];
  try {
    const near = borya && borya.isValid
      ? borya.dimension.getPlayers({ location: borya.location, maxDistance: 32 })
      : [];
    targets = near.length > 0
      ? near
      : (borya && borya.isValid ? borya.dimension.getPlayers() : world.getAllPlayers());
  } catch {
    const owner = getOwnerPlayer(state, borya);
    targets = owner ? [owner] : world.getAllPlayers();
  }
  const prefix = opts.mad ? "\u00A7c[Borya] \u00A7r" : "\u00A7e[Borya] \u00A7r";

  for (const p of targets) {
    try {
      p.sendMessage(prefix + text);
      if (opts.actionbar !== false) {
        // Task 4: never stomp the actionbar while the player holds the Guide Book.
        let holdingBook = false;
        try {
          const inv = p.getComponent(EntityComponentTypes.Inventory);
          const selected = inv?.container?.getItem(p.selectedSlotIndex);
          holdingBook = selected?.typeId === BOOK_ITEM_ID;
        } catch {}
        if (!holdingBook) {
          p.onScreenDisplay.setActionBar((opts.mad ? "\u00A7c" : "\u00A76") + "Borya: \u00A7f" + text);
        }
      }
    } catch {}
  }

  if (borya && !opts.silent) {
    playBoryaSound(borya, opts.sound || (opts.mad ? "borya.mad" : "borya.calm"));
  }
}

export function say(borya, dialogueKey, opts = {}) {
  const text = pickDialogue(dialogueKey, opts);
  if (!text) return false;
  sayText(borya, text, { ...opts, cooldownKey: opts.cooldownKey || dialogueKey });
  return true;
}

const SEAT_ID = "borya:seat";

/** True while Borya is mounted on anything (seat or another ride). */
export function isRiding(borya) {
  if (!borya || !borya.isValid) return false;
  try {
    const riding = borya.getComponent("minecraft:riding");
    if (riding && riding.entityRidingOn) return true;
  } catch {}
  return false;
}

function findSeat(borya, state) {
  if (state.seatEntityId) {
    try {
      const ent = world.getEntity(state.seatEntityId);
      if (ent && ent.isValid) return ent;
    } catch {}
    state.seatEntityId = null;
  }
  try {
    const list = borya.dimension.getEntities({ type: SEAT_ID, location: borya.location, maxDistance: 4 });
    if (list.length) return list[0];
  } catch {}
  return null;
}

/** Puts Borya on an invisible seat so the native riding pose can play. */
export function mountSeat(borya, state) {
  if (!borya || !borya.isValid) return false;
  if (isRiding(borya)) return true;
  try {
    let seat = findSeat(borya, state);
    if (!seat) {
      seat = borya.dimension.spawnEntity(SEAT_ID, borya.location);
      state.seatEntityId = seat.id;
    }
    // ponytail: -0.5 from the 1.0.27 test; go to -0.4 if Borya still sits too low.
    try {
      seat.teleport({ x: borya.location.x, y: borya.location.y - 0.5, z: borya.location.z });
    } catch {}
    borya.runCommand(`ride @s start_riding @e[type=borya:seat,c=1]`);
    saveState();
    return true;
  } catch (err) {
    console.warn(`[Borya] seat mount failed: ${err}`);
    return false;
  }
}

/** Dismounts Borya and destroys the stored seat. Safe to call every tick. */
export function unmountSeat(borya, state) {
  if (!borya || !borya.isValid) return;
  if (!isRiding(borya) && !state.seatEntityId) return;
  try { borya.runCommand(`ride @s stop_riding`); } catch {}
  let seat = null;
  if (state.seatEntityId) {
    try {
      seat = world.getEntity(state.seatEntityId);
    } catch {}
    state.seatEntityId = null;
  }
  try { if (seat && seat.isValid) seat.remove(); } catch {}
}

/** Kills seats that lost their rider (slow-loop sweep). */
export function sweepOrphanSeats(state) {
  const ownId = state && state.seatEntityId ? state.seatEntityId : null;
  try {
    for (const dimId of DIMENSIONS) {
      const dim = world.getDimension(dimId);
      for (const seat of dim.getEntities({ type: SEAT_ID })) {
        if (ownId && seat.id === ownId) continue;
        try { seat.remove(); } catch {}
      }
    }
  } catch {}
}

/**
 * Keeps the seat in sync with the real state every slow tick: seated only in
 * stay mode with no order, never while sleeping, fainted or in another mode.
 */
export function reconcileSeat(borya, state) {
  if (!borya || !borya.isValid) return;
  const wantSeat = state.mode === "sit" && !state.activeOrder &&
                   !state.sleeping && !state.fainted;
  const riding = isRiding(borya);
  if (wantSeat && !riding) {
    if (state.seatEntityId) { unmountSeat(borya, state); }
    mountSeat(borya, state);
  } else if (!wantSeat && (riding || state.seatEntityId)) {
    unmountSeat(borya, state);
  }
}

export function syncBoryaBehavior(borya, state, force = false) {
  if (!borya || !borya.isValid) return;
  // Stay mode is the only state that seats Borya; everything else stands him up.
  reconcileSeat(borya, state);
  try {
    const modeKey = state.fainted
      ? "faint"
      : state.sleeping
      ? "sleep"
      : state.activeOrder
      ? "command"
      : `${state.mode}|${state.tired ? "tired" : "ok"}`;

    if (force || modeKey !== lastModeKey) {
      lastModeKey = modeKey;
      lastSprintFlag = false;
      if (state.fainted) {
        borya.triggerEvent("borya:set_faint");
      } else if (state.sleeping) {
        borya.triggerEvent("borya:set_sleep");
      } else if (state.activeOrder) {
        borya.triggerEvent("borya:set_command");
      } else if (state.mode === "sit") {
        borya.triggerEvent("borya:set_stay");
      } else if (state.mode === "free") {
        borya.triggerEvent("borya:set_free");
      } else {
        borya.triggerEvent("borya:set_follow");
      }

      if (!state.fainted && !state.sleeping) {
        if (state.tired) borya.triggerEvent("borya:set_tired");
        else borya.triggerEvent("borya:clear_tired");
      }
    }

    const combatKey = `${state.borya.fightUnlocked && !isAngry(state, system.currentTick)}|${hasFightSkill(state, "creeper")}`;
    if (force || combatKey !== lastCombatKey) {
      lastCombatKey = combatKey;
      if (state.borya.fightUnlocked && !isAngry(state, system.currentTick)) {
        borya.triggerEvent("borya:enable_combat");
      } else {
        borya.triggerEvent("borya:disable_combat");
      }
      if (hasFightSkill(state, "creeper")) {
        borya.triggerEvent("borya:allow_creeper");
      } else {
        borya.triggerEvent("borya:avoid_creeper");
      }
    }
  } catch {}
}

export function findSafeSpotNear(dim, pos) {
  const bx = Math.floor(pos.x);
  const by = Math.floor(pos.y);
  const bz = Math.floor(pos.z);
  const offsets = [
    [2, 0], [-2, 0], [0, 2], [0, -2],
    [3, 1], [-3, -1], [1, -3], [-1, 3], [0, 0]
  ];
  for (const [ox, oz] of offsets) {
    for (let dy = 2; dy >= -3; dy--) {
      try {
        const feet = dim.getBlock({ x: bx + ox, y: by + dy, z: bz + oz });
        const head = dim.getBlock({ x: bx + ox, y: by + dy + 1, z: bz + oz });
        const above = dim.getBlock({ x: bx + ox, y: by + dy + 2, z: bz + oz });
        const ground = dim.getBlock({ x: bx + ox, y: by + dy - 1, z: bz + oz });
        // Task 2: never park inside a tree / under leaves.
        if (above && (above.isSolid || above.typeId.includes("leaves"))) continue;
        if (feet && head && ground && !feet.isSolid && !head.isSolid && ground.isSolid && !feet.isLiquid) {
          return { x: bx + ox + 0.5, y: by + dy, z: bz + oz + 0.5 };
        }
      } catch {}
    }
  }
  return { x: pos.x + 1.5, y: pos.y + 0.5, z: pos.z + 1.5 };
}

/**
 * Issue 4: safe landing spot 3 blocks behind the player's facing direction on
 * solid ground, so a long-range rescue teleports gently instead of ejecting.
 */
export function findGroundBehindPlayer(player, back = 3.0) {
  const dim = player.dimension;
  let dir = { x: 0, z: 1 };
  try {
    const v = player.getViewDirection();
    const len = Math.hypot(v.x, v.z) || 1;
    dir = { x: v.x / len, z: v.z / len };
  } catch {}
  const tx = Math.floor(player.location.x - dir.x * back);
  const tz = Math.floor(player.location.z - dir.z * back);
  const ty = Math.floor(player.location.y);
  for (let dy = 2; dy >= -5; dy--) {
    try {
      const feet = dim.getBlock({ x: tx, y: ty + dy, z: tz });
      const head = dim.getBlock({ x: tx, y: ty + dy + 1, z: tz });
      const above = dim.getBlock({ x: tx, y: ty + dy + 2, z: tz });
      const ground = dim.getBlock({ x: tx, y: ty + dy - 1, z: tz });
      if (above && (above.isSolid || above.typeId.includes("leaves"))) continue;
      if (feet && head && ground && !feet.isSolid && !head.isSolid && ground.isSolid && !feet.isLiquid) {
        return { x: tx + 0.5, y: ty + dy, z: tz + 0.5 };
      }
    } catch {}
  }
  return findSafeSpotNear(dim, player.location);
}

export function ensureBoryaSpawned(player) {
  const state = getState();
  if (state.leftForever) return null;

  if (!state.ownerId) {
    state.ownerId = player.id;
    state.ownerName = player.name;
  }

  let borya = findBoryaEntity(state);
  if (borya) {
    try {
      const tame = borya.getComponent(EntityComponentTypes.Tameable);
      if (tame && !tame.isTamed) tame.tame(player);
    } catch {}
    syncBoryaBehavior(borya, state, true);
    syncEquipmentVisual(borya, state);
    return borya;
  }

  if (state.spawnedOnce && state.lastKnownPos) {
    return null;
  }

  try {
    const spawnPos = findSafeSpotNear(player.dimension, player.location);
    borya = player.dimension.spawnEntity(BORYA_ENTITY_ID, spawnPos);
    borya.addTag(BORYA_TAG);
    borya.nameTag = "Borya";
    try {
      const tame = borya.getComponent(EntityComponentTypes.Tameable);
      if (tame) tame.tame(player);
    } catch {}

    state.entityId = borya.id;
    state.spawnedOnce = true;
    state.lastKnownDim = borya.dimension.id;
    state.lastKnownPos = {
      x: Math.floor(spawnPos.x),
      y: Math.floor(spawnPos.y),
      z: Math.floor(spawnPos.z)
    };
    syncBoryaBehavior(borya, state, true);
    saveState();

    if (!state.metPlayer) {
      state.metPlayer = true;
      system.runTimeout(() => {
        const b = findBoryaEntity(getState());
        say(b, "first_meet", { cooldownTicks: 20 });
      }, 30);
    }
    return borya;
  } catch {
    return null;
  }
}

export function isUnderground(borya) {
  try {
    const dim = borya.dimension;
    const loc = borya.location;
    if (loc.y < 54) return true;
    const bx = Math.floor(loc.x);
    const by = Math.floor(loc.y);
    const bz = Math.floor(loc.z);
    for (let dy = 2; dy <= 10; dy++) {
      const blk = dim.getBlock({ x: bx, y: by + dy, z: bz });
      if (blk && blk.isSolid && !LOG_BLOCKS.has(blk.typeId) && !blk.typeId.includes("leaves")) {
        return true;
      }
    }
  } catch {}
  return false;
}

function isPassable(blk) {
  return blk && (!blk.isSolid || blk.typeId.includes("door") || blk.typeId.includes("carpet") || blk.typeId.includes("snow_layer"));
}

/**
 * Picks a thank-you line that matches the item actually received, so Borya no
 * longer announces "totem / netherite / diamond" when handed dirt or sticks.
 */
export function giftReaction(typeId) {
  if (!typeId) return { key: "gift_item", opts: { vars: { item: "that" } } };
  const FLOWER = /(_flower|tulip|rose|orchid|daisy|poppy|dandelion|allium|aster|bluet|cornflower|lily|lilac|peony|sunflower|azalea|torchflower|pitcher)/;
  if (FLOWER.test(typeId)) {
    return { key: "flower_gift", opts: { vars: { item: formatItemName(typeId) } } };
  }
  if (typeId === "minecraft:enchanted_golden_apple") {
    return { key: "hunger_golden_given", opts: {} };
  }
  const tag = VALUABLE_GIFT_TAGS[typeId];
  if (tag) return { key: "gift_valuable", opts: { tag, vars: { item: formatItemName(typeId) } } };
  if (FOOD_VALUES[typeId]) return { key: "hunger_thanks", opts: {} };
  return { key: "gift_item", opts: { vars: { item: formatItemName(typeId) } } };
}


function isBreakableByBorya(typeId) {
  if (!typeId || typeId === "minecraft:air") return false;
  if (
    typeId.includes("bedrock") || typeId.includes("barrier") ||
    typeId.includes("command_block") || typeId.includes("chest") ||
    typeId.includes("shulker") || typeId.includes("spawner") ||
    typeId.includes("portal") || typeId.includes("water") ||
    typeId.includes("lava") || typeId.includes("beacon")
  ) return false;
  if (BREAKABLE_NATURAL.has(typeId)) return true;
  if (typeId.includes("_log") || typeId.includes("_wood") || typeId.includes("leaves")) return true;
  if (typeId.includes("_ore") || typeId.includes("deepslate")) return true;
  if (typeId.includes("stone") || typeId.includes("_planks")) return true;
  return false;
}

function blockDropFor(typeId) {
  if (ORE_BLOCKS[typeId]) return ORE_BLOCKS[typeId].drop;
  if (LOG_ITEMS.has(typeId) || BUILDING_BLOCKS.has(typeId)) return typeId;
  if (typeId === "minecraft:stone") return "minecraft:cobblestone";
  if (typeId === "minecraft:grass_block") return "minecraft:dirt";
  if (typeId.includes("_log")) return typeId;
  return null;
}

function giveGathered(borya, state, typeId, amount) {
  if (!typeId || amount <= 0) return;
  try {
    const container = getBoryaContainer(borya);
    const stack = new ItemStack(typeId, amount);
    if (container) {
      const leftover = container.addItem(stack);
      if (leftover) {
        try { borya.dimension.spawnItem(leftover, borya.location); } catch {}
      }
    } else {
      try { borya.dimension.spawnItem(stack, borya.location); } catch {}
    }
    refreshBagSummary(borya, state);
  } catch {}
}

function addLoot(order, typeId, amount = 1) {
  if (!order) return;
  order.loot = order.loot || {};
  order.loot[typeId] = (order.loot[typeId] || 0) + amount;
}

const IMPACT_TICK = 3;
function breakBlockAt(borya, state, pos, trackOrder) {
  try {
    const blk = borya.dimension.getBlock(pos);
    if (!blk || !isBreakableByBorya(blk.typeId)) return false;
    // Strict reach: never break a block Borya cannot touch.
    const center = { x: pos.x + 0.5, y: pos.y + 0.5, z: pos.z + 0.5 };
    if (dist(borya.location, center) > REACH_HARD) return false;
    const typeId = blk.typeId;
    const dim = borya.dimension;
    const drop = blockDropFor(typeId);
    if (state.gear.mainhand) showHeldItem(borya, state.gear.mainhand);
    flashAction(borya, 1, SWING_TICKS);
    // Break on the swing's impact frame, re-checking reach right before removal.
    system.runTimeout(() => {
      try {
        if (!borya || !borya.isValid) return;
        const still = dim.getBlock(pos);
        if (!still || still.typeId !== typeId) return;
        if (dist(borya.location, center) > REACH_HARD) return;
        dim.setBlockType(pos, "minecraft:air");
        dim.playSound("dig.stone", pos, { volume: 0.7, pitch: 1.0 });
        if (drop) {
          giveGathered(borya, state, drop, 1);
          if (trackOrder) addLoot(trackOrder, drop, 1);
        }
        state.meters.energy = clampMeter(state.meters.energy - 0.03);
      } catch {}
    }, IMPACT_TICK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Plays one player-like swing against a block: arm animation, dig sound and a
 * block-hit particle. Used for the repeated 5-tick break / place / use cycles.
 */
export function playSwingFeedback(borya, pos, soundId = "dig.stone", pitch = 1.0) {
  if (!borya || !borya.isValid) return;
  try {
    borya.dimension.playSound(soundId, pos, { volume: 0.7, pitch });
  } catch {}
  const candidates = [
    "minecraft:block_destruct",
    "minecraft:basic_crit_particle",
    "minecraft:critical_hit_emitter"
  ];
  for (const id of candidates) {
    try {
      borya.dimension.spawnParticle(id, {
        x: pos.x + 0.5,
        y: pos.y + 0.5,
        z: pos.z + 0.5
      });
      break;
    } catch {}
  }
}

/**
 * Puts the right tool for a job into Borya's hand: he keeps his equipped tool
 * when it already fits, otherwise he takes a matching tool from his bag.
 */
function equipToolForTask(borya, state, kind) {
  const container = getBoryaContainer(borya);
  if (!container) return null;
  const isTool = id => {
    if (!id) return false;
    if (kind === "axe") return id.includes("_axe");
    if (kind === "pickaxe") return id.includes("_pickaxe");
    if (kind === "shovel" || kind === "spade") return id.includes("_shovel");
    if (kind === "sword") return id.includes("_sword");
    if (kind === "hoe") return id.includes("_hoe");
    if (kind === "bow") return id === "minecraft:bow";
    if (kind && kind.startsWith("minecraft:")) return id === kind;
    return id.includes("_pickaxe") || id.includes("_axe") || id.includes("_shovel") || id.includes("_sword");
  };
  if (isTool(state.gear.mainhand)) return state.gear.mainhand;
  for (let i = 0; i < container.size; i++) {
    const it = container.getItem(i);
    if (!it || !isTool(it.typeId)) continue;
    const id = it.typeId;
    takeBagMatching(container, x => x.typeId === id, 1);
    state.gear.mainhand = id;
    showHeldItem(borya, id);
    refreshBagSummary(borya, state);
    saveState();
    return id;
  }
  return null;
}

/**
 * Player-like break cycle: Borya swings every 5 ticks until the block gives
 * way. `opts.onBreak` performs the real break and the rewards.
 * Returns true on the tick the block actually breaks.
 */
/**
 * Turns Borya toward a block centre. Uses Entity.lookAt when the API supports
 * it, otherwise falls back to a direct yaw. Returns false only when both fail.
 */
function faceTarget(borya, targetPos) {
  if (!borya || !borya.isValid || !targetPos) return false;
  const center = { x: targetPos.x + 0.5, y: targetPos.y + 0.5, z: targetPos.z + 0.5 };
  // lookAt is the only call that feeds query.target_*_rotation, which drives the
  // layered head_turn animation. Keep re-applying it every tick it is called.
  try {
    borya.lookAt(center);
  } catch {}
  // Also aim the body, so the block stays in view when lookAt is unavailable.
  try {
    const loc = borya.location;
    const dx = center.x - loc.x;
    const dy = center.y - (loc.y + 1.4);
    const dz = center.z - loc.z;
    const horiz = Math.sqrt(dx * dx + dz * dz);
    const yaw = (Math.atan2(-dx, dz) * 180) / Math.PI;
    const pitch = -(Math.atan2(dy, horiz) * 180) / Math.PI;
    borya.setRotation({ x: Math.max(-90, Math.min(90, pitch)), y: yaw });
    return true;
  } catch (err) {
    console.warn(`[Borya] could not face ${JSON.stringify(targetPos)}: ${err}`);
    return false;
  }
}

function runBreakCycle(borya, state, order, targetPos, tick, opts = {}) {
  // Approach first: do not swing until the block is within reach.
  const inReach = approachTarget(borya, state, targetPos, tick);
  if (!inReach) return false;

  const swing = order.swing;
  const same = Boolean(
    swing &&
    swing.pos &&
    swing.pos.x === targetPos.x &&
    swing.pos.y === targetPos.y &&
    swing.pos.z === targetPos.z
  );

  if (!same) {
    const tool = opts.toolKind ? equipToolForTask(borya, state, opts.toolKind) : null;
    const held = tool || opts.holdItem;
    try { borya.triggerEvent('borya:set_manual'); } catch {}
    order.swing = { pos: { ...targetPos }, tick, count: 0, tool: held || state.gear.mainhand };
    if (held) showHeldItem(borya, held);
    faceTarget(borya, targetPos);
    // One tick so the head tracks before the arm swings.
    system.runTimeout(() => {
      if (!borya || !borya.isValid) return;
      flashAction(borya, 1, SWING_TICKS);
      playSwingFeedback(borya, targetPos, opts.sound || "dig.stone", opts.pitch ?? 1.0);
    }, 1);
    return false;
  }

  // The target disappeared (someone else mined it) — drop the cycle.
  try {
    const blk = borya.dimension.getBlock(targetPos);
    const stillThere = blk && (
      opts.expectType === "ore" ? Boolean(ORE_BLOCKS[blk.typeId])
        : opts.expectType === "log" ? LOG_BLOCKS.has(blk.typeId)
        : opts.expectType ? blk.typeId === opts.expectType
        : true
    );
    if (!stillThere) {
      order.swing = null;
      return false;
    }
  } catch {}

  if (tick - swing.tick < SWING_INTERVAL) return false;
  swing.tick = tick;
  swing.count += 1;
  faceTarget(borya, targetPos);
  system.runTimeout(() => {
    if (!borya || !borya.isValid) return;
    flashAction(borya, 1, SWING_TICKS);
    playSwingFeedback(borya, targetPos, opts.sound || "dig.stone", opts.pitch ?? 1.0);
  }, 1);

  // Issue 7: number of swings scales with block hardness and the equipped tool.
  let needed = opts.swings || SWINGS_TO_BREAK;
  if (opts.hardness && opts.hardness > 0) {
    const toolSpeed = getToolSpeedMultiplier(swing.tool);
    const ticksRequired = Math.max(4, Math.ceil((opts.hardness * 30) / toolSpeed));
    needed = Math.max(2, Math.ceil(ticksRequired / SWING_INTERVAL));
  }
  if (swing.count < needed) return false;
  order.swing = null;
  if (typeof opts.onBreak === "function") opts.onBreak();
  return true;
}

/**
 * Breaks a blocking block in front of Borya so he can squeeze through.
 */
const stuckBreakSwings = new Map();
function tryBreakAround(borya, state, tick, targetPos) {
  if (state.fainted || state.sleeping) return false;
  if (tick - stuckTracker.lastBreakTick < 10) return false;

  const loc = borya.location;
  const dim = borya.dimension;
  let dx = 0;
  let dz = 0;
  if (targetPos) {
    dx = targetPos.x - loc.x;
    dz = targetPos.z - loc.z;
  }
  let len = Math.sqrt(dx * dx + dz * dz);
  if (len < 0.01) {
    try {
      const rot = borya.getRotation();
      const rad = (rot.y * Math.PI) / 180;
      dx = -Math.sin(rad);
      dz = Math.cos(rad);
      len = 1;
    } catch {
      dx = 0;
      dz = 1;
      len = 1;
    }
  }
  const nx = dx / len;
  const nz = dz / len;
  const bx = Math.floor(loc.x);
  const by = Math.floor(loc.y + 0.1);
  const bz = Math.floor(loc.z);

  const candidates = [];
  for (const ahead of [1.0, 0.6]) {
    const fx = Math.floor(loc.x + nx * ahead);
    const fz = Math.floor(loc.z + nz * ahead);
    candidates.push({ x: fx, y: by, z: fz });
    candidates.push({ x: fx, y: by + 1, z: fz });
  }
  candidates.push({ x: bx, y: by + 2, z: bz });
  candidates.push({ x: bx, y: by + 1, z: bz });

  let broken = 0;
  for (const p of candidates) {
    if (broken >= 2) break;
    if (targetPos && p.x === targetPos.x && p.y === targetPos.y && p.z === targetPos.z) continue;
    try {
      const blk = dim.getBlock(p);
      if (!blk || !isBreakableByBorya(blk.typeId)) continue;
      const key = Math.floor(p.x) + ',' + Math.floor(p.y) + ',' + Math.floor(p.z);
      const sw = (stuckBreakSwings.get(key) || 0) + 1;
      stuckBreakSwings.set(key, sw);
      flashAction(borya, 1, SWING_TICKS);
      playSwingFeedback(borya, p, 'dig.stone', 1.0);
      if (sw < SWINGS_TO_BREAK) continue;
      stuckBreakSwings.delete(key);
      if (breakBlockAt(borya, state, p, state.activeOrder)) broken += 1;
    } catch {}
  }

  if (broken > 0) {
    stuckTracker.lastBreakTick = tick;
    stuckTracker.count = 0;
    say(borya, "stuck_dig", { cooldownTicks: 150 });
    saveState();
    return true;
  }
  return false;
}

function trackStuck(borya, state, tick, targetPos) {
  const loc = borya.location;
  if (!stuckTracker.initialized) {
    stuckTracker.x = loc.x;
    stuckTracker.y = loc.y;
    stuckTracker.z = loc.z;
    stuckTracker.initialized = true;
    return;
  }
  const dx = loc.x - stuckTracker.x;
  const dy = loc.y - stuckTracker.y;
  const dz = loc.z - stuckTracker.z;
  // Vertical progress counts too, so being pinned against a wall or stuck on
  // a pillar is detected as well (Phase 2 Fix 1).
  const moved = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (moved < 0.15) {
    stuckTracker.count += 1;
  } else {
    stuckTracker.count = 0;
    stuckTracker.x = loc.x;
    stuckTracker.y = loc.y;
    stuckTracker.z = loc.z;
  }
  if (stuckTracker.count >= 15) {
    // 15-tick stuck detection: throw the cached route away so the next
    // approach recomputes a detour instead of freezing.
    clearPath();
    tryBreakAround(borya, state, tick, targetPos);
    stuckTracker.count = 0;
    stuckTracker.x = loc.x;
    stuckTracker.y = loc.y;
    stuckTracker.z = loc.z;
  }
}

// Strict reach limits (Phase 2 Fix 1).
// REACH_HARD   - Borya may never touch a target farther away than this.
// REACH_APPROACH - the A* goal radius: Borya paths to a stand cell this close.
const REACH_HARD = 2.8;
const REACH_APPROACH = 2.4;
// Kept for backwards compatibility with older call sites.
const REACH_DISTANCE = REACH_HARD;

// Swing cadence for break / place / use actions (5 ticks like a player swing).
const SWING_INTERVAL = 5;
// Swings needed before a block gives way (scaled by hardness below).
const SWINGS_TO_BREAK = 3;

const UNPLACEABLE_TARGETS = new Set([
  "minecraft:water", "minecraft:flowing_water",
  "minecraft:lava", "minecraft:flowing_lava"
]);
const badPlacementTypes = new Set();

function getBlockSafe(dim, pos) {
  try { return dim.getBlock(pos); } catch { return undefined; }
}

function isReplaceableBlock(block) {
  return Boolean(block) && !block.isSolid && !UNPLACEABLE_TARGETS.has(block.typeId);
}

function findPlaceableStack(borya, forTypeId = null) {
  const container = getBoryaContainer(borya);
  if (!container) return null;
  const seen = new Set();
  const candidates = [];

  for (let i = 0; i < container.size; i++) {
    const it = container.getItem(i);
    if (!it) continue;
    const id = it.typeId;
    if (id === BOOK_ITEM_ID || seen.has(id)) continue;
    if (forTypeId ? id !== forTypeId : id === "minecraft:crafting_table") continue;
    if (!forTypeId && badPlacementTypes.has(id)) continue;
    try {
      if (!BlockPermutation.resolve(id)) continue;
    } catch {
      continue;
    }
    seen.add(id);
    if (forTypeId) return { id };
    let priority = 3;
    if (BUILDING_BLOCKS.has(id) || PILLAR_FALLBACK.includes(id)) priority = 1;
    else if (LOG_ITEMS.has(id)) priority = 2;
    candidates.push({ id, priority });
  }

  candidates.sort((a, b) => a.priority - b.priority);
  return candidates[0] || null;
}

/**
 * True when the block cell would intersect Borya's own body.
 * Borya's collision box is 0.6 x 1.75, matching entities/borya.behavior.json.
 */
function blocksBorya(borya, pos) {
  try {
    const loc = borya.location;
    const half = 0.3;
    const minX = loc.x - half;
    const maxX = loc.x + half;
    const minY = loc.y;
    const maxY = loc.y + 1.75;
    const minZ = loc.z - half;
    const maxZ = loc.z + half;
    const bx = pos.x;
    const by = pos.y;
    const bz = pos.z;
    return (
      maxX > bx && minX < bx + 1 &&
      maxY > by && minY < by + 1 &&
      maxZ > bz && minZ < bz + 1
    );
  } catch {
    return false;
  }
}

// Task 3: reason code of the last placement attempt (for in-game debugging).
export let lastPlacementReason = "none";
const PLACEMENT_DEBUG = true;
const placementLogged = new Set();
function placementFail(code, typeId, extra = "") {
  lastPlacementReason = code;
  if (PLACEMENT_DEBUG) {
    const key = code + "|" + typeId;
    if (!placementLogged.has(key)) {
      placementLogged.add(key);
      try { console.warn("[Borya placement] " + code + " for " + typeId + (extra ? " :: " + extra : "")); } catch {}
    }
  }
  return false;
}

function boryaCardinal(borya) {
  try {
    const v = borya.getViewDirection();
    if (Math.abs(v.x) > Math.abs(v.z)) return v.x > 0 ? "east" : "west";
    return v.z > 0 ? "south" : "north";
  } catch {
    return "north";
  }
}

/**
 * Task 3: the single placement pipeline.
 * Floors coordinates, enforces 3.8 reach and an AABB self-overlap test,
 * validates replaceable + support, resolves directional permutations with a
 * cardinal -> facing_direction -> bare fallback, verifies the result, and
 * consumes from Borya's real storage through one shared consume function.
 */
export function placeBlockAsBorya(borya, state, pos, typeId, mustBeSolid = true, requireSupport = true) {
  if (!borya || !borya.isValid || !typeId) return placementFail("no-borya", typeId);
  const dim = borya.dimension;
  const bx = Math.floor(pos.x);
  const by = Math.floor(pos.y);
  const bz = Math.floor(pos.z);
  const cell = { x: bx, y: by, z: bz };

  let target;
  try { target = dim.getBlock(cell); } catch { return placementFail("getblock-threw", typeId); }
  if (!target) return placementFail("no-target", typeId);
  if (!isReplaceableBlock(target)) return placementFail("not-replaceable", typeId);

  if (requireSupport) {
    let support;
    try { support = dim.getBlock({ x: bx, y: by - 1, z: bz }); } catch { support = undefined; }
    if (!support || !support.isSolid) return placementFail("no-support", typeId);
  }

  const center = { x: bx + 0.5, y: by + 0.5, z: bz + 0.5 };
  if (dist(borya.location, center) > 3.8) {
    // Out of reach: walk toward the spot before giving up.
    try { approachTarget(borya, state, pos, system.currentTick); } catch {}
    if (dist(borya.location, center) > 3.8) return placementFail("reach", typeId, `d=${dist(borya.location, center).toFixed(2)}`);
  }

  // AABB self-overlap: only matters when the block lands at Borya's feet level.
  const loc = borya.location;
  const dx = loc.x - center.x;
  const dz = loc.z - center.z;
  const feetY = Math.floor(loc.y);
  const yOverlap = by === feetY && loc.y < by + 1 && loc.y + 1.75 > by;
  if (by === feetY && Math.abs(dx) < 0.8 && Math.abs(dz) < 0.8 && yOverlap) return placementFail("self-overlap", typeId);

  // One shared consume function bound to Borya's REAL storage.
  // Container first; if the item is not there, fall back to the equipped gear.
  const container = getBoryaContainer(borya);
  const gearSlotOf = tid =>
    state && state.gear && state.gear.mainhand === tid ? "mainhand"
      : state && state.gear && state.gear.offhand === tid ? "offhand"
      : null;
  const consumeItemFn = (tid, dryRun = false) => {
    if (container) {
      for (let i = 0; i < container.size; i++) {
        const it = container.getItem(i);
        if (!it || it.typeId !== tid) continue;
        if (dryRun) return true;
        if (it.amount <= 1) container.setItem(i, undefined);
        else { it.amount -= 1; container.setItem(i, it); }
        refreshBagSummary(borya, state);
        return true;
      }
    }
    const slot = gearSlotOf(tid);
    if (slot) {
      if (dryRun) return true;
      state.gear[slot] = undefined;
      try { syncEquipmentVisual(borya, state); } catch {}
      return true;
    }
    return false;
  };
  if (!consumeItemFn(typeId, true)) {
    return placementFail("no-item", typeId, `container=${container ? container.size : "null"} main=${state && state.gear ? state.gear.mainhand : "?"}`);
  }

  const cardinal = boryaCardinal(borya);
  const fd = cardinal === "north" ? 2 : cardinal === "south" ? 3 : cardinal === "west" ? 4 : 5;
  const attempts = [
    { "minecraft:cardinal_direction": cardinal },
    { "facing_direction": fd },
    {}
  ];
  let permutation = null;
  for (const states of attempts) {
    try {
      permutation = BlockPermutation.resolve(typeId, states);
      if (permutation) break;
    } catch { permutation = null; }
  }
  if (!permutation) return placementFail("no-permutation", typeId);

  // Simulated-player placement: face the spot, place, then swing one tick later
  // so the head has visibly tracked before the arm moves.
  faceTarget(borya, pos);
  showHeldItem(borya, typeId);

  let placed = false;
  try {
    if (typeof target.setPermutation === "function") {
      target.setPermutation(permutation);
      placed = true;
    }
  } catch { placed = false; }
  if (!placed) {
    try { dim.setBlockType(cell, typeId); placed = true; } catch { return placementFail("set-failed", typeId); }
  }

  let after;
  try { after = dim.getBlock(cell); } catch { after = undefined; }
  if (!after || after.typeId !== typeId || (mustBeSolid && !after.isSolid)) {
    try { dim.setBlockType(cell, "minecraft:air"); } catch {}
    badPlacementTypes.add(typeId);
    return placementFail("post-check", typeId);
  }

  if (!consumeItemFn(typeId, false)) {
    try { dim.setBlockType(cell, "minecraft:air"); } catch {}
    return placementFail("consume-failed", typeId);
  }

  try { dim.playSound("dig.stone", center, { volume: 0.7, pitch: 1.1 }); } catch {}
  // Swing after the placement, one tick after faceTarget, so the look is visible.
  system.runTimeout(() => {
    if (!borya || !borya.isValid) return;
    flashAction(borya, 2, SWING_TICKS);
    playSwingFeedback(borya, cell, "random.wood_click", 1.0);
  }, 1);
  saveState();
  lastPlacementReason = "ok";
  return true;
}

// Backwards-compatible wrapper used by the existing order code.
function placeBlockFromBag(borya, state, pos, typeId, mustBeSolid = true) {
  return placeBlockAsBorya(borya, state, pos, typeId, mustBeSolid, true);
}

/**
 * Issue 6: bridge placement for chasms. No support requirement (the void has
 * none), everything else goes through the shared pipeline.
 */
function placeBridgeAt(borya, pos, typeId) {
  return placeBlockAsBorya(borya, getState(), pos, typeId, true, false);
}

function setActionProperty(borya, value) {
  try { borya.setProperty("borya:action", value); } catch {}
}

const SWING_TICKS = 5;
// Per-entity swing queue so borya:action always returns to 0 between swings.
// Without it, a periodic swing keeps invalidating the reset timeout and the
// one-shot animation plays once and freezes.
const swingQueue = new Map(); // id -> { swinging: bool, pending: bool, value: number, ticks: number }

function flashAction(borya, value, ticks = SWING_TICKS) {
  if (!borya || !borya.isValid) return;
  let q = swingQueue.get(borya.id);
  if (!q) { q = { swinging: false, pending: false, value, ticks }; swingQueue.set(borya.id, q); }
  q.value = value;
  q.ticks = ticks;
  if (q.swinging) { q.pending = true; return; }
  q.swinging = true;
  q.pending = false;
  setActionProperty(borya, q.value);
  system.runTimeout(() => {
    const cur = swingQueue.get(borya.id);
    if (!cur) return;
    try {
      if (borya && borya.isValid) setActionProperty(borya, 0);
    } catch {}
    cur.swinging = false;
    if (cur.pending) {
      cur.pending = false;
      system.runTimeout(() => flashAction(borya, cur.value, cur.ticks), 1);
    }
  }, ticks);
}

function showHeldItem(borya, itemId) {
  if (!itemId) return;
  let equipped = false;
  try {
    const equippable = borya.getComponent(EntityComponentTypes.Equippable);
    if (equippable) equipped = equippable.setEquipment(EquipmentSlot.Mainhand, new ItemStack(itemId, 1));
  } catch {}
  if (!equipped) {
    try { borya.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${itemId} 1`); } catch {}
  }
}

/**
 * Builds a visible step beside Borya toward an out-of-reach target. Never
 * teleports or levitates him; he must walk/jump onto the placed block.
 */
function tryBuildReachStep(borya, state, targetPos, tick) {
  if (state.fainted || state.sleeping) return false;
  if (tick - stuckTracker.lastPillarTick < 12) return false;

  const loc = borya.location;
  const dim = borya.dimension;
  const bx = Math.floor(loc.x);
  const by = Math.floor(loc.y + 0.05);
  const bz = Math.floor(loc.z);
  if (targetPos.y < by - 0.5) return false;

  const dx = targetPos.x - loc.x;
  const dz = targetPos.z - loc.z;
  const len = Math.sqrt(dx * dx + dz * dz) || 1;
  const dirs = [];
  if (len > 0.3) {
    dirs.push([Math.round(dx / len), 0], [0, Math.round(dz / len)]);
  }
  dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);

  for (const [sx, sz] of dirs) {
    if (sx === 0 && sz === 0) continue;
    const cx = bx + sx;
    const cz = bz + sz;
    if (cx === bx && cz === bz) continue;

    const lower = getBlockSafe(dim, { x: cx, y: by, z: cz });
    const upper = getBlockSafe(dim, { x: cx, y: by + 1, z: cz });
    const support = getBlockSafe(dim, { x: cx, y: by - 1, z: cz });
    if (!isReplaceableBlock(lower) || !isReplaceableBlock(upper)) continue;
    if (!support || !support.isSolid) continue;

    const material = findPlaceableStack(borya);
    if (!material) return false;

    showHeldItem(borya, material.id);
    if (!placeBlockFromBag(borya, state, { x: cx, y: by, z: cz }, material.id, true)) continue;

    const step = { x: cx + 0.5, y: by + 1, z: cz + 0.5 };
    stuckTracker.lastPillarTick = tick;
    if (state.activeOrder) state.activeOrder.pillarUses = (state.activeOrder.pillarUses || 0) + 1;
    flashAction(borya, 2, SWING_TICKS);
    try { dim.playSound("dig.stone", step, { volume: 0.7, pitch: 1.1 }); } catch {}
    say(borya, "reach_step", { cooldownTicks: 240 });
    steerToward(borya, step, SCRIPT_COMMAND_SPEED);
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Phase 2: Baritone-inspired navigation service (A* + hazard penalties)
// ---------------------------------------------------------------------------
const pathState = {
  targetKey: null,
  path: null,
  index: 0,
  finder: null
};

function clearPath() {
  pathState.targetKey = null;
  pathState.path = null;
  pathState.index = 0;
  pathState.finder = null;
}

/**
 * Part 2 #5: evaluate the A* search inside system.runJob so it is capped at
 * 50-80 node expansions per tick instead of stalling the 50 ms server tick.
 * Falls back to a synchronous budgeted step when runJob is unavailable.
 */
function stepFinderInJob(finder, budget = 64, maxExpansions = 320) {
  let expansions = 0;
  const job = function* () {
    while (expansions < maxExpansions && !finder.exhausted) {
      const path = finder.step(budget);
      expansions += budget;
      if (path) return path;
      yield;
    }
    return null;
  };
  try {
    if (typeof system.runJob === "function") {
      system.runJob(job());
      return null;
    }
  } catch {}
  let path = null;
  let guard = 0;
  while (!path && guard < 5 && !finder.exhausted) {
    path = finder.step(budget);
    guard += 1;
  }
  return path;
}

function posKey(pos) {
  return `${Math.floor(pos.x)},${Math.floor(pos.y)},${Math.floor(pos.z)}`;
}

/**
 * Walks Borya to a position where he can physically touch `targetPos`.
 * Uses straight steering when the target is visible and the A* service when
 * something is in the way. Returns true when the target is within reach.
 */
export function approachTarget(borya, state, targetPos, tick, speed = SCRIPT_COMMAND_SPEED) {
  if (!borya || !borya.isValid || !targetPos) return false;
  speed = crouchSpeed(state, speed);
  const dim = borya.dimension;
  const center = { x: targetPos.x + 0.5, y: targetPos.y + 0.5, z: targetPos.z + 0.5 };
  const d = dist(borya.location, center);
  if (d <= REACH_HARD) {
    clearPath();
    faceTarget(borya, targetPos);
    return true;
  }

  // Fast path: the target is visible, so walk straight at it.
  if (hasLineOfSight(dim, borya.location, center)) {
    clearPath();
    faceTarget(borya, targetPos);
    trackStuck(borya, state, tick, center);
    steerToward(borya, center, speed);
    return false;
  }

  const key = posKey(targetPos);
  if (pathState.targetKey !== key || !pathState.path) {
    pathState.targetKey = key;
    pathState.path = null;
    pathState.index = 0;
    pathState.finder = new BaritonePathFinder(
      dim,
      borya.location,
      (node) => {
        const c = { x: node.x + 0.5, y: node.y + 0.5, z: node.z + 0.5 };
        return dist(c, center) <= REACH_APPROACH;
      },
      { goalPos: { x: targetPos.x, y: targetPos.y, z: targetPos.z }, allowParkour: true }
    );
  }

  if (!pathState.path) {
    pathState.path = stepFinderInJob(pathState.finder, 64);
    if (!pathState.path) {
      if (pathState.finder.exhausted) {
        // No route at all: fall back to direct steering so he keeps trying.
        clearPath();
        trackStuck(borya, state, tick, center);
        steerToward(borya, center, speed);
      } else {
        // Path still computing: keep facing and nudging toward the target.
        faceTarget(borya, targetPos);
        steerToward(borya, center, speed);
      }
      return false;
    }
  }

  const node = pathState.path[pathState.index];
  if (!node) {
    clearPath();
    return false;
  }
  const waypoint = { x: node.x + 0.5, y: node.y, z: node.z + 0.5 };
  if (dist(borya.location, waypoint) < 0.5) {
    pathState.index += 1;
    if (pathState.index >= pathState.path.length) clearPath();
    return false;
  }
  trackStuck(borya, state, tick, center);
  faceTarget(borya, targetPos);
  steerToward(borya, waypoint, speed);
  return false;
}

/**
 * A* navigation used by the long-distance orders (recall, scout, crafting
 * approach, delivery). Returns the next waypoint centre or null.
 */
export function pathStepToward(borya, state, targetPos, tick, speed = SCRIPT_COMMAND_SPEED) {
  if (!borya || !borya.isValid || !targetPos) return null;
  speed = crouchSpeed(state, speed);
  const dim = borya.dimension;
  const center = { x: targetPos.x + 0.5, y: targetPos.y + 0.5, z: targetPos.z + 0.5 };
  if (dist(borya.location, center) <= REACH_HARD) {
    clearPath();
    return null;
  }

  const key = posKey(targetPos);
  if (pathState.targetKey !== key || !pathState.path) {
    pathState.targetKey = key;
    pathState.path = null;
    pathState.index = 0;
    pathState.finder = new BaritonePathFinder(
      dim,
      borya.location,
      (node) => {
        const c = { x: node.x + 0.5, y: node.y + 0.5, z: node.z + 0.5 };
        return dist(c, center) <= REACH_APPROACH;
      },
      { goalPos: { x: targetPos.x, y: targetPos.y, z: targetPos.z }, allowParkour: true }
    );
  }

  if (!pathState.path) {
    pathState.path = stepFinderInJob(pathState.finder, 64);
    if (!pathState.path) {
      if (pathState.finder.exhausted) {
        clearPath();
        trackStuck(borya, state, tick, center);
        steerToward(borya, center, speed);
      }
      return null;
    }
  }

  const node = pathState.path[pathState.index];
  if (!node) {
    clearPath();
    return null;
  }
  const waypoint = { x: node.x + 0.5, y: node.y, z: node.z + 0.5 };
  if (dist(borya.location, waypoint) < 0.5) {
    pathState.index += 1;
    if (pathState.index >= pathState.path.length) clearPath();
    return null;
  }
  trackStuck(borya, state, tick, center);
  steerToward(borya, waypoint, speed);
  return waypoint;
}

function takeLootFromBag(borya, loot) {
  const taken = {};
  const container = getBoryaContainer(borya);
  if (!container) return taken;
  for (const [id, want] of Object.entries(loot || {})) {
    let remaining = want;
    for (let i = 0; i < container.size && remaining > 0; i++) {
      const it = container.getItem(i);
      if (!it || it.typeId !== id) continue;
      const take = Math.min(it.amount, remaining);
      if (it.amount <= take) container.setItem(i, undefined);
      else {
        it.amount -= take;
        container.setItem(i, it);
      }
      remaining -= take;
      taken[id] = (taken[id] || 0) + take;
    }
  }
  return taken;
}

function handLootToPlayer(borya, state, owner, loot) {
  const taken = takeLootFromBag(borya, loot);
  const pInv = owner.getComponent(EntityComponentTypes.Inventory)?.container;
  let moved = 0;
  for (const [id, amount] of Object.entries(taken)) {
    if (amount <= 0) continue;
    moved += amount;
    if (pInv) {
      const leftover = pInv.addItem(new ItemStack(id, amount));
      if (leftover) {
        try { owner.dimension.spawnItem(leftover, owner.location); } catch {}
      }
    } else {
      try { owner.dimension.spawnItem(new ItemStack(id, amount), owner.location); } catch {}
    }
  }
  refreshBagSummary(borya, state);
  saveState();
  return moved;
}

function dropLoot(borya, state, loot) {
  const taken = takeLootFromBag(borya, loot);
  for (const [id, amount] of Object.entries(taken)) {
    if (amount <= 0) continue;
    try {
      const ent = borya.dimension.spawnItem(new ItemStack(id, amount), borya.location);
      try { ent.addTag("borya_gift_drop"); } catch {}
    } catch {}
  }
  refreshBagSummary(borya, state);
  saveState();
  return Object.values(taken).reduce((a, b) => a + b, 0);
}

function beginDelivery(borya, state, order, tick, source) {
  const loot = order.loot || {};
  if (Object.keys(loot).length === 0) {
    finishOrder(borya, state, "idle");
    if (source === "chop_wood") say(borya, "wood_none", { cooldownTicks: 60 });
    else if (source === "go_mining") sayText(borya, "I didn't find anything worth bringing back.", { cooldownKey: "mine_none_deliver" });
    return;
  }
  beginOrder(state, { type: "deliver_loot", targetCount: 1, progress: 0, startedTick: tick, loot, source });
  state.task = "deliver_loot";
  syncBoryaBehavior(borya, state);
  saveState();
  say(borya, "deliver_loot", { cooldownTicks: 60 });
}

/**
 * Per-tick steering driver for scripted movement, follow catch-up and ledge recovery.
 * Holds horizontal velocity at the exact requested player-matching speed
 * (walk ~0.22, sprint ~0.29 blocks/tick), hops 1-block ledges, and slides around
 * 2-block walls/trunks. Velocity is corrected with a delta instead of being wiped,
 * so Borya keeps momentum and never feels sluggish.
 */
export function applyKnockback(entity, dirX, dirZ, hSpeed = 0.2, vJump = 0) {
  if (!entity || !entity.isValid) return;
  const len = Math.sqrt(dirX * dirX + dirZ * dirZ) || 1;
  const nx = dirX / len;
  const nz = dirZ / len;
  const hs = Math.min(0.34, Math.max(0.0, hSpeed));
  let vel = { x: 0, y: 0, z: 0 };
  try { vel = entity.getVelocity(); } catch {}
  const hx = hs > 0 ? nx * hs - vel.x : 0;
  const hz = hs > 0 ? nz * hs - vel.z : 0;
  try {
    entity.applyImpulse({
      x: hx,
      y: Math.max(0, vJump - vel.y),
      z: hz
    });
  } catch {}
}

export function steerToward(entity, targetPos, speed = SCRIPT_SPRINT_SPEED) {
  if (!entity || !entity.isValid) return;
  const loc = entity.location;
  const dx = targetPos.x - loc.x;
  const dz = targetPos.z - loc.z;
  const horiz = Math.sqrt(dx * dx + dz * dz);
  if (horiz < 0.3) return;

  let nx = dx / horiz;
  let nz = dz / horiz;
  const dim = entity.dimension;

  let vel = { x: 0, y: 0, z: 0 };
  try { vel = entity.getVelocity(); } catch {}
  const by = Math.floor(loc.y + 0.5);

  let grounded = false;
  try {
    const ground = dim.getBlock({ x: Math.floor(loc.x), y: Math.floor(loc.y - 0.05), z: Math.floor(loc.z) });
    grounded = Boolean(ground && ground.isSolid);
  } catch {}
  const canJump = grounded && vel.y < 0.08;

  let shouldJump = false;
  let obstacleAhead = false;
  let wallAhead = false;
  let gapAhead = false;
  let gapDeep = false;
  const tick = system.currentTick;

  try {
    // Probe the ground in front of us (two samples catch step edges reliably).
    for (const ahead of [0.6, 1.15]) {
      const fx = Math.floor(loc.x + nx * ahead);
      const fz = Math.floor(loc.z + nz * ahead);
      const foot = dim.getBlock({ x: fx, y: by, z: fz });
      const lower = dim.getBlock({ x: fx, y: by + 1, z: fz });
      const upper = dim.getBlock({ x: fx, y: by + 2, z: fz });
      const floorBelow = dim.getBlock({ x: fx, y: by - 1, z: fz });
      const floorFarBelow = dim.getBlock({ x: fx, y: by - 3, z: fz });

      if (foot && foot.isSolid && !isPassable(foot)) {
        if (isPassable(lower) && isPassable(upper)) obstacleAhead = true;
        else wallAhead = true;
        break;
      }
      // A missing walkable floor directly ahead means a ledge/gap.
      if (!floorBelow || (!floorBelow.isSolid && !floorBelow.isLiquid)) {
        gapAhead = true;
        const far2 = dim.getBlock({ x: Math.floor(loc.x + nx * 2.0), y: by - 1, z: Math.floor(loc.z + nz * 2.0) });
        if ((!far2 || (!far2.isSolid && !far2.isLiquid)) && (!floorFarBelow || (!floorFarBelow.isSolid && !floorFarBelow.isLiquid))) {
          gapDeep = true;
        }
        break;
      }
    }

    if (obstacleAhead) {
      // One-block step: hop cleanly while grounded.
      if (canJump) shouldJump = true;
    } else if (wallAhead) {
      // Two-block wall/trunk: choose the clearer side for a few ticks and slide around.
      if (tick > detourUntilTick) {
        const lx = -nz;
        const lz = nx;
        const leftFoot = dim.getBlock({ x: Math.floor(loc.x + lx * 0.9), y: by, z: Math.floor(loc.z + lz * 0.9) });
        const leftHead = dim.getBlock({ x: Math.floor(loc.x + lx * 0.9), y: by + 1, z: Math.floor(loc.z + lz * 0.9) });
        const rightFoot = dim.getBlock({ x: Math.floor(loc.x - lx * 0.9), y: by, z: Math.floor(loc.z - lz * 0.9) });
        const rightHead = dim.getBlock({ x: Math.floor(loc.x - lx * 0.9), y: by + 1, z: Math.floor(loc.z - lz * 0.9) });
        const leftClear = isPassable(leftFoot) && isPassable(leftHead);
        const rightClear = isPassable(rightFoot) && isPassable(rightHead);
        detourSign = leftClear && !rightClear ? 1 : !leftClear && rightClear ? -1 : (detourSign || 1);
        detourUntilTick = tick + 18;
      }
      const sx = -nz * detourSign;
      const sz = nx * detourSign;
      nx = sx * 0.92 + nx * 0.08;
      nz = sz * 0.92 + nz * 0.08;
      const nLen = Math.sqrt(nx * nx + nz * nz) || 1;
      nx /= nLen;
      nz /= nLen;

      // Also hop if the side path steps up one block.
      const sFoot = dim.getBlock({ x: Math.floor(loc.x + nx * 0.8), y: by, z: Math.floor(loc.z + nz * 0.8) });
      const sHead = dim.getBlock({ x: Math.floor(loc.x + nx * 0.8), y: by + 1, z: Math.floor(loc.z + nz * 0.8) });
      if (sFoot && sFoot.isSolid && isPassable(sHead) && canJump) shouldJump = true;
    } else if (gapAhead) {
      // Issue 6: parkour-jump small gaps, otherwise bridge a deep chasm.
      if (!gapDeep && canJump) {
        shouldJump = true;
      } else if (gapDeep && grounded && tick - lastBridgeTick >= 6) {
        const material = findPlaceableStack(entity);
        const bridgePos = { x: Math.floor(loc.x + nx * 1.0), y: Math.floor(loc.y) - 1, z: Math.floor(loc.z + nz * 1.0) };
        if (material && placeBridgeAt(entity, bridgePos, material.id)) {
          lastBridgeTick = tick;
          showHeldItem(entity, material.id);
        }
      }
    } else if (targetPos.y > loc.y + 0.6 && horiz < 2.5 && canJump) {
      shouldJump = true;
    }
  } catch {}

  // Task 2: do not overwrite head/body rotation every tick. Nudge the body
  // toward the heading at most every 4 ticks when the delta is significant,
  // so minecraft:lookat can lead turns with the head first.
  try {
    const yaw = (Math.atan2(-nx, nz) * 180) / Math.PI;
    const cur = entity.getRotation().y;
    const delta = ((yaw - cur + 540) % 360) - 180;
    if (Math.abs(delta) > 8 && tick - lastRotateTick >= 4) {
      lastRotateTick = tick;
      entity.setRotation({ x: 0, y: cur + delta * 0.6 });
    }
  } catch {}

  // Task 2: shared knockback helper (also clamps horizontal speed to 0.34).
  applyKnockback(entity, nx, nz, speed, shouldJump ? 0.34 : 0);

  // Issue 3: player-like footstep feedback while walking on the ground.
  if (grounded && horiz > 0.3 && tick - lastStepSoundTick >= 12) {
    lastStepSoundTick = tick;
    try { entity.dimension.playSound("borya.step", entity.location, { volume: 0.5, pitch: 1.0 }); } catch {}
  }
}

export function awardFightXp(borya, state, amount) {
  if (!state.borya.fightUnlocked) return;
  state.fight.xp += amount;
  let leveled = false;
  while (state.fight.level < FIGHT_XP_THRESHOLDS.length) {
    const need = FIGHT_XP_THRESHOLDS[state.fight.level];
    if (state.fight.xp < need) break;
    state.fight.xp -= need;
    state.fight.level += 1;
    state.fight.points += 1;
    leveled = true;
  }
  if (leveled) {
    playBoryaSound(borya, "borya.skills.purr");
    sayText(borya, `Borya reached Combat Level ${state.fight.level}! (+1 Fight Skill Point in [K] Skills)`, {
      cooldownKey: "fight_lvl_" + state.fight.level,
      silent: true
    });
  }
  saveState();
}

export function awardMineXp(borya, state, amount) {
  if (!state.borya.mineUnlocked) return;
  state.mine.xp += amount;
  let leveled = false;
  while (state.mine.level < MINE_XP_THRESHOLDS.length) {
    const need = MINE_XP_THRESHOLDS[state.mine.level];
    if (state.mine.xp < need) break;
    state.mine.xp -= need;
    state.mine.level += 1;
    state.mine.points += 1;
    leveled = true;
  }
  if (leveled) {
    playBoryaSound(borya, "borya.skills.purr");
    sayText(borya, `Borya reached Mine Level ${state.mine.level}! (+1 Mine Skill Point in [K] Skills)`, {
      cooldownKey: "mine_lvl_" + state.mine.level,
      silent: true
    });
  }
  saveState();
}

export function checkBoryaMilestones(borya, state) {
  const pts = state.borya.playTicks;
  const tActs = state.trustActions;

  if (!state.trustReady && (pts >= 1200 || tActs >= 4)) {
    state.trustReady = true;
    sayText(borya, "Alright, I see you can handle yourself! Use your Guide Book whenever you want my help.", {
      cooldownKey: "trust_ready"
    });
  }

  if (!state.borya.fightUnlocked && (pts >= 1800 || tActs >= 8)) {
    state.borya.fightUnlocked = true;
    playBoryaSound(borya, "borya.skills.riser");
    sayText(borya, "Borya unlocked Combat! Open [K] Skills -> Fight to teach him swords and armor.", {
      cooldownKey: "unlock_fight",
      silent: true
    });
    syncBoryaBehavior(borya, state);
  }

  if (!state.borya.gatheringUnlocked && (pts >= 3600 || tActs >= 14)) {
    state.borya.gatheringUnlocked = true;
    playBoryaSound(borya, "borya.skills.purr");
    sayText(borya, "Borya unlocked Gathering! He can now craft basic tools and iron gear on his own.", {
      cooldownKey: "unlock_gathering",
      silent: true
    });
  }

  const expectedTools =
    pts >= 18000 ? 5 :
    pts >= 10800 ? 4 :
    pts >= 5400 ? 3 :
    pts >= 2400 ? 2 : 1;

  if (expectedTools > state.borya.toolsTier) {
    state.borya.toolsTier = expectedTools;
    const names = ["", "Wooden", "Stone & Gold", "Iron", "Diamond", "Netherite"];
    playBoryaSound(borya, "borya.skills.purr");
    sayText(borya, `Borya's Tools milestone advanced to ${names[expectedTools]}!`, {
      cooldownKey: "tools_tier_" + expectedTools,
      silent: true
    });
  }
}

export function handleBoryaDroppedItems(borya, state, tick) {
  if (!borya || !borya.isValid || state.fainted || state.sleeping) return;
  let items = [];
  try {
    items = borya.dimension.getEntities({
      type: "minecraft:item",
      location: borya.location,
      maxDistance: 3.0
    });
  } catch {
    return;
  }

  const owner = getOwnerPlayer(state);
  for (const ent of items) {
    if (!ent.isValid) continue;
    if (ent.hasTag("borya_rejected") || ent.hasTag("borya_gift_drop")) continue;
    let stack;
    try {
      const itemComp = ent.getComponent(EntityComponentTypes.Item);
      stack = itemComp?.itemStack;
    } catch {}
    if (!stack) continue;

    if (stack.typeId === BOOK_ITEM_ID) {
      try { ent.remove(); } catch {}
      continue;
    }

    const res = addItemToBorya(borya, state, stack);
    if (!res.accepted) {
      if (res.bagFull) {
        say(borya, "gift_full", { cooldownTicks: 120 });
        ent.addTag("borya_rejected");
        continue;
      }
      ent.addTag("borya_rejected");
      if (owner && owner.isValid && owner.dimension.id === borya.dimension.id) {
        const dx = owner.location.x - ent.location.x;
        const dz = owner.location.z - ent.location.z;
        const d = Math.max(0.5, Math.sqrt(dx * dx + dz * dz));
        try {
          applyKnockback(ent, dx, dz, 0.35, 0.25);
        } catch {}
      }
      if (res.perm?.reasonKey) {
        say(borya, res.perm.reasonKey, {
          tag: res.perm.tag,
          vars: res.perm.vars,
          mad: false,
          cooldownTicks: 80
        });
      } else if (res.perm?.langKey && LANG[res.perm.langKey]) {
        sayText(borya, LANG[res.perm.langKey], { cooldownKey: res.perm.langKey });
      }
      continue;
    }

    const typeId = stack.typeId;
    try { ent.remove(); } catch {}
    try { noteEyeGift(state, typeId); } catch {}

    if (FOOD_VALUES[typeId]) {
      if (state.meatStolen) {
        state.meatStolen = false;
        state.meters.relationship = clampMeter(state.meters.relationship + 1.5);
        sayText(borya, "Okay, okay... I forgive you for taking my meat. Thanks for sharing!", {
          cooldownKey: "forgive_meat"
        });
      } else {
        say(borya, "hunger_thanks", { cooldownTicks: 60 });
      }
      if (state.meters.hunger < 8.5) {
        feedBoryaFromBag(borya, state);
      }
      // Just handed over: eat it now instead of letting it sit in the bag.
      // One bite normally, two when starving, so a whole stack is never eaten.
      const maxBites = state.meters.hunger < 4 ? 2 : 1;
      for (let bite = 0; bite < maxBites; bite++) {
        if (!feedBoryaFromBag(borya, state)) break;
      }
    } else if (res.perm.category === "pickaxe") {
      say(borya, "gift_pickaxe_thanks", { cooldownTicks: 60 });
    } else if (res.perm.category === "axe") {
      say(borya, "gift_axe_thanks", { cooldownTicks: 60 });
    } else if (res.perm.category === "sword" || res.perm.category === "armor" || res.perm.category === "bow" || res.perm.category === "shield") {
      say(borya, "fight_gear_got", { cooldownTicks: 60 });
    } else {
      const reaction = giftReaction(typeId);
      say(borya, reaction.key, { ...reaction.opts, cooldownTicks: 80 });
    }
    state.meters.relationship = clampMeter(state.meters.relationship + 0.25);
    saveState();
  }
}

export function feedBoryaFromBag(borya, state) {
  const container = getBoryaContainer(borya);
  if (!container) return false;
  let bestIdx = -1;
  let bestVal = 0;
  for (let i = 0; i < container.size; i++) {
    const it = container.getItem(i);
    if (!it) continue;
    const val = FOOD_VALUES[it.typeId] || 0;
    if (val > bestVal) {
      bestVal = val;
      bestIdx = i;
    }
  }
  if (bestIdx === -1) return false;

  const chosen = container.getItem(bestIdx);
  if (chosen.amount <= 1) container.setItem(bestIdx, undefined);
  else {
    chosen.amount -= 1;
    container.setItem(bestIdx, chosen);
  }
  state.meters.hunger = clampMeter(state.meters.hunger + bestVal);
  try {
    const hp = borya.getComponent(EntityComponentTypes.Health);
    if (hp) hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + bestVal));
  } catch {}
  playBoryaSound(borya, "minecraft:random.eat");
  refreshBagSummary(borya, state);
  saveState();
  return true;
}

function findNearestBlock(dim, center, yRadius, xzRadius, predicate) {
  const cx = Math.floor(center.x);
  const cy = Math.floor(center.y);
  const cz = Math.floor(center.z);
  const maxR = Math.min(xzRadius, 9);
  const maxY = Math.min(yRadius, 4);
  for (let r = 1; r <= maxR; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        for (let dy = -maxY; dy <= maxY; dy++) {
          const pos = { x: cx + dx, y: cy + dy, z: cz + dz };
          try {
            const blk = dim.getBlock(pos);
            if (blk && predicate(blk, pos)) {
              return { block: blk, pos };
            }
          } catch {}
        }
      }
    }
  }
  return null;
}

function finishOrder(borya, state, newTask = "idle") {
  state.activeOrder = null;
  state.task = newTask;
  syncBoryaBehavior(borya, state);
  saveState();
}

/**
 * Starts an order. An active order is never "resting", so AFK is cleared here
 * and the watcher's still-timer restarts from the order's first tick.
 */
export function beginOrder(state, order) {
  state.activeOrder = { ...order, startedTick: order.startedTick ?? system.currentTick };
  state.afk = false;
  state.afkSinceTick = -9999;
  return state.activeOrder;
}

/**
 * Finds a spot for the crafting table that Borya can really use: the cell and
 * the cell above must be free, the ground must be solid, and there must be a
 * standable cell nearby with a clear line of sight to the table.
 */
function findCraftTableSpot(borya) {
  const loc = borya.location;
  const dim = borya.dimension;
  const bx = Math.floor(loc.x);
  const by = Math.floor(loc.y);
  const bz = Math.floor(loc.z);
  const rings = [];
  for (let radius = 1.2; radius <= 3.0; radius += 0.4) {
    for (let a = 0; a < 360; a += 12) {
      rings.push([bx + Math.round(Math.cos(a * Math.PI / 180) * radius),
                  bz + Math.round(Math.sin(a * Math.PI / 180) * radius)]);
    }
  }
  for (const [cx,cz] of rings) {
    for (const dy of [-1,0,1]) {
      const pos={x:cx,y:by+dy,z:cz};
      const lower=getBlockSafe(dim,pos);
      const upper=getBlockSafe(dim,{x:cx,y:by+dy+1,z:cz});
      const support=getBlockSafe(dim,{x:cx,y:by+dy-1,z:cz});
      if(!isReplaceableBlock(lower) || !isReplaceableBlock(upper)) continue;
      if(!support || !support.isSolid) continue;
      const center={x:cx+0.5,y:by+dy+0.5,z:cz+0.5};
      // AABB overlap check: Borya is 0.6 x 1.8
      const dx=Math.abs(loc.x-center.x), dz=Math.abs(loc.z-center.z);
      const yOverlap = loc.y < (by+dy+1) && (loc.y+1.8) > (by+dy);
      if(dx<0.8 && dz<0.8 && yOverlap) continue;
      return pos;
    }
  }
  if (typeof lastPlacementReason !== 'undefined') {
    try { console.warn('[Borya craft] no spot; lastPlacementReason=' + lastPlacementReason); } catch {}
  }
  return null;
}

function putCraftingTableBack(borya, state) {
  const container = getBoryaContainer(borya);
  if (container) addBagItem(borya, container, "minecraft:crafting_table", 1);
  else {
    try { borya.dimension.spawnItem(new ItemStack("minecraft:crafting_table", 1), borya.location); } catch {}
  }
  refreshBagSummary(borya, state);
}

function cancelCraftingOrder(borya, state, order) {
  if (!order?.tablePos) return;
  try {
    const table = borya.dimension.getBlock(order.tablePos);
    if (table && table.typeId === "minecraft:crafting_table") {
      borya.dimension.setBlockType(order.tablePos, "minecraft:air");
      try { borya.dimension.playSound("dig.wood", order.tablePos, { volume: 0.7, pitch: 1.0 }); } catch {}
      putCraftingTableBack(borya, state);
    }
  } catch {}
}

function stepCraftingOrder(borya, state, order, tick) {
  const dim = borya.dimension;
  state.task = "craft_item";

  if (tick - order.startedTick > 600) {
    cancelCraftingOrder(borya, state, order);
    say(borya, "craft_table_fail", { cooldownTicks: 300 });
    finishOrder(borya, state, "idle");
    return;
  }

  if (order.stage === "place") {
    const spot = findCraftTableSpot(borya);
    if (!spot) {
      say(borya, "craft_no_room", { cooldownTicks: 300 });
      finishOrder(borya, state, "idle");
      return;
    }
    showHeldItem(borya, "minecraft:crafting_table");
    if (!placeBlockFromBag(borya, state, spot, "minecraft:crafting_table", true)) {
      sayText(borya, "Placement failed: " + lastPlacementReason, { cooldownKey: "craft_place_fail" });
      say(borya, "craft_table_fail", { cooldownTicks: 300 });
      finishOrder(borya, state, "idle");
      return;
    }
    order.tablePos = spot;
    order.stage = "go";
    order.actionTick = tick;
    flashAction(borya, 2, SWING_TICKS);
    playSwingFeedback(borya, spot, "random.wood_click", 1.0);
    say(borya, "craft_table_place", { cooldownTicks: 180 });
    return;
  }

  if (!order.tablePos) {
    finishOrder(borya, state, "idle");
    return;
  }

  let table = null;
  try { table = dim.getBlock(order.tablePos); } catch {}
  if (!table || table.typeId !== "minecraft:crafting_table") {
    say(borya, "craft_table_fail", { cooldownTicks: 300 });
    finishOrder(borya, state, "idle");
    return;
  }

  const tableCenter = {
    x: order.tablePos.x + 0.5,
    y: order.tablePos.y + 1,
    z: order.tablePos.z + 0.5
  };

  if (order.stage === "go") {
    // Walk to the table using the A* service when the way is blocked.
    if (dist(borya.location, tableCenter) > 1.8) {
      const waypoint = pathStepToward(borya, state, order.tablePos, tick, SCRIPT_COMMAND_SPEED);
      if (!waypoint) {
        trackStuck(borya, state, tick, tableCenter);
        steerToward(borya, tableCenter, SCRIPT_COMMAND_SPEED);
      }
      return;
    }
    order.stage = "use";
    order.actionTick = tick;
    order.useCount = 0;
    return;
  }

  if (order.stage === "use") {
    // A real crafting session takes time: 40-60 ticks of hand work.
    const useTicks = 50;
    if (tick - order.actionTick < useTicks) {
      if (tick - (order.swingTick ?? order.actionTick) >= SWING_INTERVAL) {
        order.swingTick = tick;
        order.useCount = (order.useCount || 0) + 1;
        showHeldItem(borya, "minecraft:crafting_table");
        flashAction(borya, 3, SWING_TICKS);
        playSwingFeedback(borya, order.tablePos, "random.wood_click", 1.0);
      }
      return;
    }
    order.stage = "craft";
    order.actionTick = tick;
    return;
  }

  if (order.stage === "craft") {
    if (tick - order.actionTick < 15) return;
    const owner = order.source === "gift" ? getOwnerPlayer(state) : null;
    const ok = craftGoalAtTable(borya, state, order.itemId, owner);
    if (ok) {
      if (order.source === "gift") state.lastCraftGiftTick = tick;
      say(borya, order.source === "gift" ? "craft_gift_player" : "crafted_item", {
        vars: { item: formatItemName(order.itemId) },
        cooldownTicks: 300
      });
    } else {
      say(borya, "craft_table_fail", { cooldownTicks: 300 });
    }
    order.stage = "break";
    order.actionTick = tick;
    order.breakSwings = 0;
    return;
  }

  if (order.stage === "break") {
    // Physically break the table with repeated swings, then take it back.
    if (tick - order.actionTick < SWING_INTERVAL) return;
    order.actionTick = tick;
    order.breakSwings = (order.breakSwings || 0) + 1;
    flashAction(borya, 1, SWING_TICKS);
    playSwingFeedback(borya, order.tablePos, "dig.wood", 1.0);
    if (order.breakSwings < SWINGS_TO_BREAK) return;
    try {
      const finalTable = dim.getBlock(order.tablePos);
      if (finalTable && finalTable.typeId === "minecraft:crafting_table") {
        dim.setBlockType(order.tablePos, "minecraft:air");
        try { dim.playSound("dig.wood", order.tablePos, { volume: 0.8, pitch: 1.0 }); } catch {}
        putCraftingTableBack(borya, state);
      }
    } catch {}
    finishOrder(borya, state, "idle");
    return;
  }

  finishOrder(borya, state, "idle");
}

const ORDER_TIMEOUT_TICKS = {
  go_mining: 2400,
  chop_wood: 2400,
  recall: 1600,
  go_home: 1600,
  deliver_loot: 1600,
  find_food: 1600,
  craft_item: 1600
};

function stepActiveOrder(borya, state, tick) {
  const order = state.activeOrder;
  if (!order) return;

  // Hard timeout per order type: a stuck path or missing target must not pin
  // Borya in one place forever.
  const limit = ORDER_TIMEOUT_TICKS[order.type];
  if (limit && tick - (order.startedTick ?? tick) > limit) {
    if (order.type === "craft_item") cancelCraftingOrder(borya, state, order);
    if (order.loot) dropLoot(borya, state, order.loot);
    finishOrder(borya, state, "idle");
    say(borya, "out_of_reach", { cooldownTicks: 300 });
    return;
  }

  if (state.fainted || state.sleeping || isAngry(state, tick)) {
    if (order.type === "craft_item") cancelCraftingOrder(borya, state, order);
    finishOrder(borya, state, state.fainted ? "faint" : state.sleeping ? "sleep" : "angry");
    return;
  }

  syncBoryaBehavior(borya, state);

  const dim = borya.dimension;
  const loc = borya.location;

  if (order.type === "craft_item") {
    stepCraftingOrder(borya, state, order, tick);
    return;
  }

  if (order.type === "deliver_loot") {
    state.task = "deliver_loot";
    const owner = getOwnerPlayer(state);
    if (!owner || !owner.isValid || owner.dimension.id !== dim.id) {
      dropLoot(borya, state, order.loot);
      finishOrder(borya, state, "idle");
      say(borya, "loot_dropped", { cooldownTicks: 80 });
      return;
    }
    if (dist(loc, owner.location) > 2.6) {
      if (tick - order.startedTick > 1600) {
        dropLoot(borya, state, order.loot);
        finishOrder(borya, state, "idle");
        say(borya, "loot_dropped", { cooldownTicks: 80 });
        return;
      }
      trackStuck(borya, state, tick, owner.location);
      steerToward(borya, owner.location, SCRIPT_COMMAND_SPEED);
      return;
    }
    const moved = handLootToPlayer(borya, state, owner, order.loot);
    const summary = Object.keys(order.loot || {}).map(formatItemName).slice(0, 3).join(", ") || "supplies";
    state.mode = "follow";
    finishOrder(borya, state, "idle");
    say(borya, "loot_handoff", { vars: { item: summary }, cooldownTicks: 80 });
    if (moved > 0) {
      try { owner.sendMessage(`\u00A7aBorya handed you ${moved} item${moved === 1 ? "" : "s"}!`); } catch {}
    }
    return;
  }

  if (order.type === "recall") {
    const owner = getOwnerPlayer(state);
    if (!owner || !owner.isValid || owner.dimension.id !== dim.id) {
      finishOrder(borya, state, "idle");
      say(borya, "mcfriend.recall.failed", { cooldownTicks: 300 });
      return;
    }
    state.task = "recall";
    const dOwner = dist(loc, owner.location);
    if (dOwner <= 2.4) {
      state.mode = "follow";
      finishOrder(borya, state, "idle");
      say(borya, "mcfriend.recall.done", { cooldownTicks: 200 });
      return;
    }
    if (tick - order.startedTick > 1600) {
      finishOrder(borya, state, "idle");
      say(borya, "mcfriend.recall.failed", { cooldownTicks: 300 });
      return;
    }
    // Walk back with the A* service so he does not get stuck on the way.
    const waypoint = pathStepToward(borya, state, owner.location, tick, SCRIPT_COMMAND_SPEED);
    if (!waypoint) {
      trackStuck(borya, state, tick, owner.location);
      steerToward(borya, owner.location, SCRIPT_COMMAND_SPEED);
    }
    return;
  }

  if (order.type === "go_home") {
    const target = state.bedPos || state.homePos;
    if (!target || dim.id !== (state.bedPos ? state.bedDim : state.homeDim)) {
      finishOrder(borya, state, "idle");
      say(borya, "no_home");
      return;
    }
    state.task = "go_home";
    const d = dist(loc, target);
    if (d <= 2.4) {
      state.mode = "free";
      finishOrder(borya, state, "at_home");
      say(borya, "home_done");
      return;
    }
    if (d > 48 && tick - order.startedTick > 80) {
      const safe = findSafeSpotNear(dim, target);
      try { borya.teleport(safe); } catch {}
      state.mode = "free";
      finishOrder(borya, state, "at_home");
      say(borya, "home_done");
      return;
    }
    trackStuck(borya, state, tick, target);
    steerToward(borya, target, SCRIPT_COMMAND_SPEED);
    return;
  }

  if (order.type === "chop_wood") {
    if (isRaining(dim)) {
      if (order.progress > 0) { beginDelivery(borya, state, order, tick, "chop_wood"); return; }
      say(borya, "wood_rain_stop");
      finishOrder(borya, state, "hiding_rain");
      return;
    }
    if (state.tired) {
      if (order.progress > 0) { beginDelivery(borya, state, order, tick, "chop_wood"); return; }
      say(borya, "wood_tired_stop");
      finishOrder(borya, state, "idle");
      return;
    }
    state.task = "chop_wood";
    const chopDeadline = order.durationTicks || 2400;
    if (tick - order.startedTick >= chopDeadline) {
      beginDelivery(borya, state, order, tick, "chop_wood");
      return;
    }

    // Re-use cached targetPos unless null/stale or broken
    let targetPos = order.targetPos;
    if (targetPos) {
      try {
        const cur = dim.getBlock(targetPos);
        if (!cur || !LOG_BLOCKS.has(cur.typeId)) targetPos = null;
      } catch {
        targetPos = null;
      }
    }
    if (!targetPos) {
      if (order.lastScanTick && tick - order.lastScanTick < 10) return;
      order.lastScanTick = tick;
      const found = findNearestBlock(dim, loc, 4, 9, b => LOG_BLOCKS.has(b.typeId));
      if (!found) {
        if (order.progress > 0) { beginDelivery(borya, state, order, tick, "chop_wood"); return; }
        say(borya, "wood_none", { cooldownTicks: 60 });
        finishOrder(borya, state, "idle");
        return;
      }
      targetPos = found.pos;
      order.targetPos = targetPos;
    }

    const centerTarget = { x: targetPos.x + 0.5, y: targetPos.y, z: targetPos.z + 0.5 };
    if (!approachTarget(borya, state, targetPos, tick)) {
      say(borya, "out_of_reach", { cooldownTicks: 600 });
      if (tryBuildReachStep(borya, state, centerTarget, tick)) return;
      return;
    }

    const broke = runBreakCycle(borya, state, order, targetPos, tick, {
      holdItem: state.gear.mainhand,
      toolKind: "axe",
      expectType: "log",
      sound: "dig.wood",
      hardness: getMiningHardness(getBlockSafe(dim, targetPos)?.typeId),
      onBreak: () => {
        try {
          const blk = dim.getBlock(targetPos);
          if (blk && LOG_BLOCKS.has(blk.typeId)) {
            const logId = blk.typeId;
            blk.setType("minecraft:air");
            deductToolDurability(borya, state);
            const container = getBoryaContainer(borya);
            if (container) container.addItem(new ItemStack(logId, 1));
            else dim.spawnItem(new ItemStack(logId, 1), targetPos);
            addLoot(order, logId, 1);
            state.meters.energy = clampMeter(state.meters.energy - 0.12);
            state.borya.playTicks += 40;
            order.progress += 1;
          }
        } catch {}
      }
    });
    if (!broke) return;
    order.targetPos = null;

    if (order.progress >= order.targetCount || tick - order.startedTick >= chopDeadline) {
      beginDelivery(borya, state, order, tick, "chop_wood");
    }
    return;
  }

  if (order.type === "go_mining") {
    if (state.tired) {
      if (order.progress > 0) { beginDelivery(borya, state, order, tick, "go_mining"); return; }
      say(borya, "mine_tired_stop");
      finishOrder(borya, state, "idle");
      return;
    }
    state.task = "go_mining";
    const mineDeadline = order.durationTicks || 2400;
    if (tick - order.startedTick >= mineDeadline) {
      beginDelivery(borya, state, order, tick, "go_mining");
      return;
    }
    const pickTier = getPickaxeTierLimit(state);

    let targetPos = order.targetPos;
    if (targetPos) {
      try {
        const cur = dim.getBlock(targetPos);
        const ore = cur ? ORE_BLOCKS[cur.typeId] : null;
        if (!ore || ore.tier > pickTier) targetPos = null;
      } catch {
        targetPos = null;
      }
    }
    if (!targetPos) {
      if (order.lastScanTick && tick - order.lastScanTick < 10) return;
      order.lastScanTick = tick;
      const found = findNearestBlock(dim, loc, 4, 8, b => {
        const ore = ORE_BLOCKS[b.typeId];
        return ore && ore.tier <= pickTier;
      });
      if (!found) {
        if (order.progress > 0) { beginDelivery(borya, state, order, tick, "go_mining"); return; }
        sayText(borya, "I don't see any ores I can mine right here — lead me closer to a vein!", {
          cooldownKey: "mine_no_vein"
        });
        finishOrder(borya, state, "idle");
        return;
      }
      // Lava safety check around ore
      const dirs = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
      for (const [dx, dy, dz] of dirs) {
        try {
          const adj = dim.getBlock({ x: found.pos.x + dx, y: found.pos.y + dy, z: found.pos.z + dz });
          if (adj && adj.typeId.includes("lava")) {
            say(borya, "mine_ore_lava_near", { vars: { ore: ORE_BLOCKS[found.block.typeId].name, where: "right beside it" } });
            finishOrder(borya, state, "idle");
            return;
          }
        } catch {}
      }
      targetPos = found.pos;
      order.targetPos = targetPos;
    }

    const centerTarget = { x: targetPos.x + 0.5, y: targetPos.y, z: targetPos.z + 0.5 };
    if (!approachTarget(borya, state, targetPos, tick)) {
      say(borya, "out_of_reach", { cooldownTicks: 600 });
      if (tryBuildReachStep(borya, state, centerTarget, tick)) return;
      return;
    }

    const broke = runBreakCycle(borya, state, order, targetPos, tick, {
      holdItem: state.gear.mainhand,
      toolKind: "pickaxe",
      expectType: "ore",
      sound: "dig.stone",
      hardness: getMiningHardness(getBlockSafe(dim, targetPos)?.typeId),
      onBreak: () => {
        try {
          const blk = dim.getBlock(targetPos);
          const oreInfo = blk ? ORE_BLOCKS[blk.typeId] : null;
          if (blk && oreInfo) {
            blk.setType("minecraft:air");
            deductToolDurability(borya, state);

            let dropCount = 1;
            const fChance = hasMineSkill(state, "fortune_3") ? 0.55
              : hasMineSkill(state, "fortune_2") ? 0.38
              : hasMineSkill(state, "fortune_1") ? 0.22 : 0;
            if (Math.random() < fChance) dropCount += 1;

            const container = getBoryaContainer(borya);
            if (container) container.addItem(new ItemStack(oreInfo.drop, dropCount));
            else dim.spawnItem(new ItemStack(oreInfo.drop, dropCount), targetPos);
            addLoot(order, oreInfo.drop, dropCount);

            if (hasMineSkill(state, "finds") && Math.random() < 0.08 && container) {
              const treasures = ["minecraft:golden_apple", "minecraft:amethyst_shard", "minecraft:music_disc_cat", "minecraft:name_tag"];
              const pick = treasures[Math.floor(Math.random() * treasures.length)];
              container.addItem(new ItemStack(pick, 1));
              addLoot(order, pick, 1);
              sayText(borya, `Look what I found in the rock: ${formatItemName(pick)}!`, { cooldownKey: "mine_find_rare" });
            }

            state.meters.energy = clampMeter(state.meters.energy - 0.16);
            refreshBagSummary(borya, state);
            awardMineXp(borya, state, 1);
            order.progress += 1;
          }
        } catch {}
      }
    });
    if (!broke) {
      // A swing cycle that never breaks the ore means the target is unreachable
      // or invalid: give up after 3 in a row instead of standing there forever.
      order.failedSwings = (order.failedSwings || 0) + 1;
      if (order.failedSwings >= 3) {
        sayText(borya, "I can't get a clean swing at that ore. Let's find another spot.", {
          cooldownKey: "mine_give_up"
        });
        finishOrder(borya, state, "idle");
      }
      return;
    }
    order.failedSwings = 0;
    order.targetPos = null;

    if (order.progress >= order.targetCount || tick - order.startedTick >= mineDeadline) {
      beginDelivery(borya, state, order, tick, "go_mining");
    }
    return;
  }

  if (order.type === "find_food") {
    state.task = "find_food";
    let prey = null;
    if (order.preyId) {
      try {
        const candidate = world.getEntity(order.preyId);
        if (candidate && candidate.isValid && candidate.dimension.id === dim.id) prey = candidate;
      } catch {}
    }
    if (!prey) {
      try {
        const animals = dim.getEntities({ location: loc, maxDistance: 16 });
        prey = animals.find(e => e.isValid && PASSIVE_PREY.has(e.typeId));
        if (prey) order.preyId = prey.id;
      } catch {}
    }
    if (!prey) {
      say(borya, "hunger_around_empty");
      finishOrder(borya, state, "idle");
      return;
    }
    if (dist(loc, prey.location) > 2.3) {
      trackStuck(borya, state, tick, prey.location);
      steerToward(borya, prey.location, SCRIPT_COMMAND_SPEED);
      return;
    }
    try {
      state.lastHuntedPos = { ...prey.location };
      state.lastHuntedTick = tick;
      prey.applyDamage(20, { cause: "entityAttack", damagingEntity: borya });
      dim.playSound("mob.cat.hiss", loc, { volume: 0.8, pitch: 1.2 });
    } catch {}
    state.meters.energy = clampMeter(state.meters.energy - 0.18);
    finishOrder(borya, state, "idle");
    say(borya, "hunger_hunt");
  }
}

/**
 * Per-tick smooth movement loop for active orders, bed walking, and follow catch-up.
 */
export function tickBoryaMove(tick) {
  const state = getState();
  if (state.leftForever) return;
  const borya = findBoryaEntity(state);
  if (!borya) return;
  processEyeTransition(borya, state, tick);

  if (state.activeOrder) {
    stepActiveOrder(borya, state, tick);
    return;
  }

  // Walking to assigned bed when sleepy/night
  if (state.sleeping && state.bedPos && borya.dimension.id === state.bedDim) {
    const dBed = dist(borya.location, state.bedPos);
    if (dBed > 2.0 && dBed < 24) {
      const bedTarget = { x: state.bedPos.x + 0.5, y: state.bedPos.y, z: state.bedPos.z + 0.5 };
      trackStuck(borya, state, tick, bedTarget);
      steerToward(borya, bedTarget, SCRIPT_WALK_SPEED);
    }
    return;
  }

  // In Follow mode: drive at the player's real walk/sprint speed so Borya never
  // falls behind, while native pathfinding still handles tight spaces up close.
  if (state.mode === "follow" && !state.fainted && !state.sleeping && !state.tired && !isAngry(state, tick)) {
    const owner = getOwnerPlayer(state, borya);
    if (!owner || !owner.isValid || owner.dimension.id !== borya.dimension.id) {
      // Unreachable owner: never leave borya:set_manual active with no steering.
      releaseManualMove(borya);
      return;
    }
    if (owner.location.y < 52 && !state.borya.mineUnlocked) {
      releaseManualMove(borya);
      return;
    }
    if (dist(borya.location, owner.location) > 48) {
      releaseManualMove(borya);
    }

    const dOwner = dist(borya.location, owner.location);
    if (dOwner <= 2.2) return;

    let ownerVel = { x: 0, y: 0, z: 0 };
    try { ownerVel = owner.getVelocity(); } catch {}
    const ownerSpeed = Math.sqrt(ownerVel.x * ownerVel.x + ownerVel.z * ownerVel.z);
    const wantSprint = Boolean(owner.isSprinting) || ownerSpeed > 0.24 || dOwner > 8.0;

    if (wantSprint !== lastSprintFlag) {
      lastSprintFlag = wantSprint;
      if (!state.crouching) {
        try {
          borya.triggerEvent(wantSprint ? "borya:set_sprint" : "borya:clear_sprint");
        } catch {}
      }
    }

    // Issue 4: distance-capped pacing so native follow never hyper-sprints.
    // Skipped while crouching so borya:pose_crouch keeps the halved speed, and
    // the pace keys are cleared so the right pace re-applies the tick after the
    // crouch ends.
    if (state.crouching) {
      lastPaceKey = "";
      lastSprintFlag = false;
    } else if (dOwner <= 10 && lastPaceKey !== "walk") {
      lastPaceKey = "walk";
      try { borya.triggerEvent("borya:set_speed_walk"); } catch {}
    } else if (dOwner > 10 && dOwner <= 25 && lastPaceKey !== "jog") {
      lastPaceKey = "jog";
      try { borya.triggerEvent("borya:set_speed_jog"); } catch {}
    }

    // Issue 3: human-like sprint-jump rhythm across open ground while catching up.
    if (wantSprint && dOwner >= 10 && dOwner <= 25 && tick - lastSprintHopTick >= 16) {
      try {
        const below = borya.dimension.getBlock({
          x: Math.floor(borya.location.x),
          y: Math.floor(borya.location.y - 0.1),
          z: Math.floor(borya.location.z)
        });
        const head = borya.dimension.getBlock({
          x: Math.floor(borya.location.x),
          y: Math.floor(borya.location.y) + 2,
          z: Math.floor(borya.location.z)
        });
        if (below && below.isSolid && (!head || !head.isSolid)) {
          applyKnockback(borya, 0, 0, 0, 0.42);
          lastSprintHopTick = tick;
        }
      } catch {}
    }

    // Match player speed, but never exceed player-sprint pace while catching up.
    let speed = wantSprint ? SCRIPT_SPRINT_SPEED : SCRIPT_WALK_SPEED;
    if (dOwner > 6.0) speed = Math.min(SCRIPT_SPRINT_SPEED, speed + Math.min(0.02, (dOwner - 6.0) * 0.002));
    speed = crouchSpeed(state, speed);

    // Lead the moving player slightly so Borya keeps pace instead of lagging.
    const leadX = owner.location.x + ownerVel.x * 3.5;
    const leadZ = owner.location.z + ownerVel.z * 3.5;

    let boryaVel = { x: 0, y: 0, z: 0 };
    try { boryaVel = borya.getVelocity(); } catch {}
    const boryaHorizSpeed = Math.sqrt(boryaVel.x * boryaVel.x + boryaVel.z * boryaVel.z);

    // Break a path through if native follow stalls while returning to you.
    if (dOwner > 2.5) trackStuck(borya, state, tick, owner.location);

    // Let native follow_owner do the navigation up close, but take over with
    // scripted steering when Borya must catch up, sprint, or is stuck on a step.
    const stalled = boryaHorizSpeed < 0.08;

    // Task 2: while the script steers manually, gate native follow_owner /
    // random_stroll off; restore native AI once Borya is close (hysteresis).
    // manualStallTicks is the escape hatch: no steering for 40 ticks in a row
    // means the manual mode is stuck, so hand control back to native AI.
    const needManual = (wantSprint && dOwner > 4.0) || dOwner > 7.0;
    const steered = (wantSprint && dOwner > 4.0) || dOwner > 7.0 || (stalled && dOwner > 2.5);
    if (!manualMoveMode && needManual) {
      manualMoveMode = true;
      manualStallTicks = 0;
      try { borya.triggerEvent("borya:set_manual"); } catch {}
    } else if (manualMoveMode && dOwner < 3.5) {
      releaseManualMove(borya);
    } else if (manualMoveMode) {
      manualStallTicks = steered ? 0 : manualStallTicks + 1;
      if (manualStallTicks >= 40) releaseManualMove(borya);
    }

    if ((wantSprint && dOwner > 4.0) || dOwner > 7.0 || (stalled && dOwner > 2.5)) {
      steerToward(borya, { x: leadX, y: owner.location.y, z: leadZ }, speed);
    }
  }
}


// ---------------------------------------------------------------------------
// Eye-state system: one evaluator + one transition gate (no recursive timers).
// ---------------------------------------------------------------------------
export const EYE_NORMAL = 0;
export const EYE_BLINK1 = 1;
export const EYE_BLINK2 = 2;
export const EYE_BLINK3 = 3;
export const EYE_HALF_LIDDED = 4;
export const EYE_SLIT = 5;
export const EYE_LOOK_LEFT = 6;
export const EYE_LOOK_RIGHT = 7;
export const EYE_UP = 8;
export const EYE_DOWN = 9;
export const EYE_STARSTRUCK = 10;
export const EYE_HAPPY = 11;
export const EYE_ANGRY = 12;
export const EYE_SAD = 13;
export const EYE_CURIOUS = 14;
export const EYE_CLOSED = 15;

const EYE_COOL_ITEMS = new Set([
  "minecraft:enchanted_golden_apple", "minecraft:golden_apple", "minecraft:diamond",
  "minecraft:emerald", "minecraft:amethyst_shard", "minecraft:netherite_scrap",
  "minecraft:netherite_ingot", "minecraft:echo_shard", "minecraft:totem_of_undying",
  "minecraft:name_tag", "minecraft:enchanted_book", "minecraft:cake",
  "minecraft:honey_bottle", "minecraft:heart_of_the_sea"
]);

let lastEyeWritten = -1;
let lastEyeWrittenId = null;
let lastEyeWriteTick = -9999;
let eyeWriteRetry = false;
function writeEye(borya, state, value, force = false) {
  if (lastEyeWrittenId !== borya.id) { lastEyeWrittenId = borya.id; lastEyeWritten = -1; lastEyeWriteTick = -9999; }
  const tick = system.currentTick;
  const retry = eyeWriteRetry;
  if (!force && !retry && lastEyeWritten === value && tick - lastEyeWriteTick < 20) return;
  try {
    borya.setProperty("borya:eye", value);
    lastEyeWritten = value;
    lastEyeWriteTick = tick;
    eyeWriteRetry = false;
  } catch {
    // Property writes can fail transiently (entity unloading mid-tick);
    // keep the frame so the next tick re-applies it instead of freezing.
    eyeWriteRetry = true;
  }
}
function startEyeTransition(borya, state, tick, target, idle = false) {
  state.eyeTransitioning = true;
  state.eyeTarget = target;
  state.eyeQueued = -1;
  state.eyeBlinkStart = tick;
  state.eyeBlinkUntil = tick + 6;
  state.eyePending = target;
  state.eyePendingSince = tick;
  state.eyeLastChangeTick = tick;
  state.eye = EYE_BLINK1;
  writeEye(borya, state, EYE_BLINK1, true);
  if (idle) state.eyeIdleReturn = target;
}
export function requestEye(borya, state, target) {
  const tick = system.currentTick;
  if (target === state.eye && !state.eyeTransitioning) return;
  if (target === state.eyeQueued) return;
  if (state.eyeTransitioning) {
    state.eyeQueued = target;
    return;
  }
  startEyeTransition(borya, state, tick, target);
}
function processEyeTransition(borya, state, tick) {
  if (!state.eyeTransitioning) return;
  const elapsed = tick - state.eyeBlinkStart;
  // Saved mid-blink across a restart (eyeBlinkStart from another session) or a
  // stale start: finish the transition instead of rendering a frozen frame.
  if (!isFinite(elapsed) || elapsed < 0 || elapsed > 20) {
    const final = state.eyeQueued >= 0 ? state.eyeQueued : (state.eyeTarget ?? EYE_NORMAL);
    state.eyeTransitioning = false;
    state.eyeQueued = -1;
    state.eye = final;
    state.eyeLastChangeTick = tick;
    state.eyeNextIdleBlink = tick + 30;
    writeEye(borya, state, final, true);
    return;
  }
  let frame;
  if (elapsed <= 0) frame = EYE_BLINK1;
  else if (elapsed <= 1) frame = EYE_BLINK2;
  else if (elapsed <= 3) frame = EYE_BLINK3;
  else if (elapsed <= 4) frame = EYE_BLINK2;
  else if (elapsed <= 5) frame = EYE_BLINK1;
  else {
    const final = state.eyeQueued >= 0 ? state.eyeQueued : state.eyeTarget;
    state.eyeTransitioning = false;
    state.eyeQueued = -1;
    state.eye = final;
    state.eyeLastChangeTick = tick;
    state.eyeNextIdleBlink = Math.max(state.eyeNextIdleBlink || 0, tick + 30);
    writeEye(borya, state, final, true);
    return;
  }
  state.eye = frame;
  writeEye(borya, state, frame, true);
}

// Event hooks (main.js / ui.js only report; ai.js decides).
const FLOWERS = /(_flower|tulip|rose|orchid|daisy|poppy|dandelion|allium|aster|bluet|cornflower|lily|lilac|peony|sunflower|azalea|torchflower|pitcher)/;
export function noteEyeAnger(state, ticks = 200) {
  state.eyeAngryUntil = system.currentTick + ticks;
}
export function noteEyeSlit(state, ticks = 60) {
  const now = system.currentTick;
  if (now - (state.eyeHitTick || -9999) <= 200) {
    state.eyeHitCount = (state.eyeHitCount || 0) + 1;
  } else {
    state.eyeHitCount = 1;
  }
  state.eyeHitTick = now;
  if (state.eyeHitCount >= 2) {
    state.eyeAngryUntil = now + 200;
    state.eyeHitCount = 0;
  } else {
    state.eyeSlitUntil = now + ticks;
  }
}
export function noteEyeCurious(state, ticks = 40) {
  const now = system.currentTick;
  if ((state.eyeCuriousCooldownUntil || 0) > now) return;
  state.eyeCuriousUntil = now + ticks;
  state.eyeCuriousCooldownUntil = now + 300 + Math.floor(Math.random() * 300); // 15-30s
}
export function noteEyeGift(state, typeId) {
  const id = typeId || "";
  const now = system.currentTick;
  if (id === "minecraft:totem_of_undying" || id === "minecraft:netherite_ingot" ||
      id === "minecraft:netherite_scrap" || id === "minecraft:elytra" ||
      id === "minecraft:heart_of_the_sea") {
    state.eyeStarstruckUntil = now + 60;
  } else if (id === "minecraft:enchanted_golden_apple" || FLOWERS.test(id)) {
    state.eyeHappyUntil = now + 120;
  } else {
    state.eyeHappyUntil = now + 100;
  }
}
export function noteEyeHappy(state, ticks = 100) {
  state.eyeHappyUntil = system.currentTick + ticks;
}
export function noteEyeBreak(state, ticks = 40) {
  noteEyeCurious(state, ticks);
}
export function noteEyeSad(state, ticks = 100) {
  state.eyeSadUntil = system.currentTick + ticks;
}
function scanFrontHostile(borya, radius) {
  try {
    const list = borya.dimension.getEntities({
      location: borya.location, maxDistance: radius, families: ["monster"]
    }).slice(0, 8);
    if (!list.length) return null;
    let view = { x: 0, z: 1 };
    try {
      const v = borya.getViewDirection();
      const len = Math.hypot(v.x, v.z) || 1;
      view = { x: v.x / len, z: v.z / len };
    } catch {}
    for (const m of list) {
      const dx = m.location.x - borya.location.x;
      const dz = m.location.z - borya.location.z;
      const d = Math.hypot(dx, dz) || 1;
      if ((view.x * dx + view.z * dz) / d > 0.5) return m;
    }
    return null;
  } catch {
    return null;
  }
}

export function evaluateEye(borya, state, tick) {
  if (!borya || !borya.isValid) return;

  const owner = getOwnerPlayer(state);
  if (owner && owner.isValid) state.lastOwnerSeenTick = tick;
  const health = (() => {
    try {
      const h = borya.getComponent(EntityComponentTypes.Health);
      return h ? (h.currentValue / h.effectiveMax) : 1;
    } catch { return 1; }
  })();

  let candidate = EYE_NORMAL;
  let isEvent = false;

  if (state.sleeping || state.fainted) {
    candidate = EYE_CLOSED;
  } else if (tick < state.eyeAngryUntil ||
             (state.meters.relationship < 2 && tick >= state.eyeStarstruckUntil && tick >= state.eyeHappyUntil)) {
    candidate = EYE_ANGRY;
  } else if (tick < state.eyeSlitUntil) {
    candidate = EYE_SLIT;
  } else if (tick < state.eyeStarstruckUntil) {
    candidate = EYE_STARSTRUCK;
    isEvent = true;
  } else if (tick < state.eyeHappyUntil) {
    candidate = EYE_HAPPY;
    isEvent = true;
  } else {
    let sad = health < 0.4;
    if (!sad && state.meters.hunger < 3) sad = true;
    if (!sad && state.meters.relationship < 3) sad = true;
    if (!sad && tick < state.eyeSadUntil) sad = true;
    if (!sad && owner && owner.isValid && tick - (state.lastOwnerSeenTick || 0) > 1200) sad = true;

    if (sad) {
      candidate = EYE_SAD;
    } else if (tick < state.eyeCuriousUntil) {
      candidate = EYE_CURIOUS;
      isEvent = true;
    } else if (state.tired || state.meters.energy < 3 || tick < state.eyeJustWokeUntil) {
      candidate = EYE_HALF_LIDDED;
    } else {
      candidate = EYE_NORMAL;
    }
  }

  // Idle blink in any stable state (including NORMAL), never while closed/blinking.
  const stable = !state.eyeTransitioning && state.eye !== EYE_CLOSED &&
                 (state.eye > EYE_BLINK3 || state.eye === EYE_NORMAL);
  if (stable && candidate === state.eye && tick >= (state.eyeNextIdleBlink || 0)) {
    state.eyeNextIdleBlink = Math.max(state.eyeNextIdleBlink || 0, tick + 50 + Math.floor(Math.random() * 40));
    startEyeTransition(borya, state, tick, state.eye, true);
    return;
  }

  if (candidate === state.eye) {
    state.eyeStableSince = tick;
    state.eyeStableCandidate = candidate;
    return;
  }

  // Immediate for events/closed; otherwise require stability + min dwell.
  if (isEvent || candidate === EYE_CLOSED) {
    requestEye(borya, state, candidate);
    state.eyeStableSince = tick;
    state.eyeStableCandidate = candidate;
    return;
  }
  if (state.eyeStableCandidate !== candidate) {
    state.eyeStableCandidate = candidate;
    state.eyeStableSince = tick;
    return;
  }
  const dwellOk = tick - state.eyeLastChangeTick >= 40;
  const stableOk = tick - state.eyeStableSince >= 10;
  if (dwellOk && stableOk) {
    requestEye(borya, state, candidate);
  }
}

export function tickBoryaFast(tick) {
  const state = getState();
  if (state.leftForever) return;
  const borya = findBoryaEntity(state);
  const owner = getOwnerPlayer(state, borya);

  if (!borya) {
    if (owner && !state.spawnedOnce) {
      ensureBoryaSpawned(owner);
    }
    return;
  }

  if (tick % 20 === 0) {
    handleBoryaDroppedItems(borya, state, tick);
  }
  if (tick % 10 === 0) {
    evaluateEye(borya, state, tick);
  }
  if (tick % 20 === 0) {
    writeEye(borya, state, state.eye, true);
  }

  // Phase 2: notice when the player stops moving for a while.
  tickAfkWatch(borya, state, tick);

  // Water rescue / fainting drowning
  try {
    const blk = borya.dimension.getBlock({
      x: Math.floor(borya.location.x),
      y: Math.floor(borya.location.y),
      z: Math.floor(borya.location.z)
    });
    if (blk && blk.typeId.includes("water")) {
      if (state.fainted) {
        sayText(borya, LANG["mcfriend.faint.water"] || "Borya fainted in the water! Pull him out or he will drown!", {
          mad: true,
          cooldownKey: "faint_water",
          cooldownTicks: 100
        });
        borya.applyDamage(1);
      } else {
        say(borya, "water_in", { cooldownTicks: 240 });
        applyKnockback(borya, 0, 0, 0, 0.16);
      }
    }
  } catch {}

  if (state.activeOrder || state.sleeping) return;

  // Follow mode safety & cave gating
  if (state.mode === "follow" && !state.fainted && owner && owner.isValid) {
    if (owner.dimension.id !== borya.dimension.id) {
      if (state.borya.mineUnlocked) {
        const safe = findSafeSpotNear(owner.dimension, owner.location);
        try { borya.teleport(safe, { dimension: owner.dimension }); } catch {}
      }
      return;
    }

    const dOwner = dist(borya.location, owner.location);
    const ownerUnderground = owner.location.y < 52;
    if (ownerUnderground && !state.borya.mineUnlocked) {
      state.task = "watching";
      if (dOwner > 14 && dOwner < 40) {
        sayText(borya, LANG["mcfriend.follow.mine"] || "Borya is afraid of the dark and won't go into mines yet.", {
          cooldownKey: "afraid_mine",
          cooldownTicks: 300
        });
      }
      return;
    }

    if (dOwner > 26) {
      if (state.tired) {
        say(borya, "tired_follow", { cooldownTicks: 240 });
      } else if (!isAngry(state, tick)) {
        // Issue 4: gentle rescue teleport 3 blocks behind the player's facing,
        // onto solid ground, never straight into the player's hitbox.
        const safe = findGroundBehindPlayer(owner, 3.0);
        try { borya.teleport(safe, { dimension: owner.dimension }); } catch {}
      }
    } else if (dOwner > 3.5 && !state.tired && !isAngry(state, tick)) {
      state.task = "follow";
    }
  }
}

function checkWallingTrap(borya, state, owner, tick) {
  if (state.sleeping || state.fainted || state.leftForever) return;
  const dim = borya.dimension;
  const bx = Math.floor(borya.location.x);
  const by = Math.floor(borya.location.y);
  const bz = Math.floor(borya.location.z);
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  let blockedSides = 0;
  for (const [dx, dz] of dirs) {
    try {
      const f = dim.getBlock({ x: bx + dx, y: by, z: bz + dz });
      const h = dim.getBlock({ x: bx + dx, y: by + 1, z: bz + dz });
      if ((f && f.isSolid) || (h && h.isSolid)) blockedSides++;
    } catch {}
  }
  let roofSolid = false;
  try {
    const r = dim.getBlock({ x: bx, y: by + 2, z: bz });
    roofSolid = Boolean(r && r.isSolid);
  } catch {}

  if (blockedSides === 4 && roofSolid) {
    if (owner && owner.isValid && owner.dimension.id === dim.id && dist(owner.location, borya.location) <= 4.0) {
      say(borya, "walled_shelter", { cooldownTicks: 300 });
      return;
    }
    if (tick - state.lastWalledTick < 400) return;
    state.lastWalledTick = tick;
    state.walledCount += 1;
    state.meters.relationship = clampMeter(state.meters.relationship - 2.0);
    state.angryUntilTick = tick + 600;
    try { noteEyeAnger(state, 600); } catch {}
    if (state.walledCount === 1) {
      say(borya, "walled_warn", { mad: true, cooldownTicks: 40 });
      if (owner) owner.sendMessage("\u00A7c" + (LANG["mcfriend.walled.warn"] || "Warning: wall Borya in one more time and he will leave you forever."));
    } else if (state.walledCount >= 2) {
      say(borya, "walled_leave", { mad: true, cooldownTicks: 20 });
      if (owner) owner.sendMessage("\u00A74" + (LANG["mcfriend.walled.left"] || "You crossed the line. Borya has left you forever."));
      state.leftForever = true;
      state.task = "left";
      saveState();
      try { borya.remove(); } catch {}
    }
    saveState();
  }
}

function scanUndergroundEnvironment(borya, state, owner, tick) {
  if (!isUnderground(borya)) return;
  try {
    borya.addEffect("night_vision", 300, { showParticles: false });
  } catch {}

  const dim = borya.dimension;
  const loc = borya.location;
  const pickLimit = getPickaxeTierLimit(state);

  const bx = Math.floor(loc.x);
  const by = Math.floor(loc.y);
  const bz = Math.floor(loc.z);
  for (let dy = 2; dy <= 5; dy++) {
    try {
      const up = dim.getBlock({ x: bx, y: by + dy, z: bz });
      if (!up) continue;
      if (up.typeId.includes("lava") || up.typeId === "minecraft:gravel" || up.typeId === "minecraft:sand") {
        say(borya, "mine_danger_signs", { cooldownTicks: 400 });
        break;
      }
    } catch {}
  }

  if (tick % 100 === 0) {
    const oreHit = findNearestBlock(dim, loc, 2, 3, b => Boolean(ORE_BLOCKS[b.typeId]));
    if (oreHit) {
      const info = ORE_BLOCKS[oreHit.block.typeId];
      if (info.tier > pickLimit) {
        say(borya, "mine_ore_cant_pickaxe", {
          vars: {
            ore: info.name,
            where: "nearby",
            pickaxe: TIER_PICKAXE_NAMES[info.tier] || "better pickaxe"
          },
          cooldownTicks: 300
        });
      } else {
        say(borya, "mine_ore_seen", {
          vars: { ore: info.name, where: "right here" },
          cooldownTicks: 320
        });
      }
    }
  }

  if (!state.borya.mineUnlocked && owner && dist(loc, owner.location) < 10 && !state.pendingQuestion && state.trustReady) {
    state.pendingQuestion = {
      id: "mine_invite",
      prompt: "Borya wants to learn to mine ore with you!",
      yesLabel: "Let's go",
      noLabel: "No",
      createdTick: tick
    };
    say(borya, "ask_mine_day", { cooldownTicks: 600 });
    saveState();
  }
}

// ---------------------------------------------------------------------------
// Phase 2: expressions, stance, glance, AFK awareness and idle chatter
// ---------------------------------------------------------------------------
export const EXPRESSION_NORMAL = 0;
export const EXPRESSION_BLINK = 1; // legacy value kept for saved states; nothing schedules it
export const EXPRESSION_HAPPY = 2;
export const EXPRESSION_ANGRY = 3;
export const EXPRESSION_SLEEPY = 4;
export const EXPRESSION_CURIOUS = 5;

const vibeState = {
  expression: EXPRESSION_NORMAL,
  crouchUntil: 0,
  crouchApplied: false
};

const afkState = {
  lastPos: null,
  lastMoveTick: 0
};

function setPropertySafe(entity, key, value) {
  try { entity.setProperty(key, value); } catch {}
}

// Crouch route: true = native sneaking controller only, false = custom borya:crouch animation.
// Native sneaking is a player animation (body "0.5 - this", legs [0,-3.1,3.9]); it does not fit a mob rig.
const NATIVE_CROUCH = false;

let expressionHold = 0;

export function setExpression(borya, value, ticks = 200) {
  vibeState.expression = value;
  setPropertySafe(borya, "borya:expression", value);
  expressionHold = ticks;
}

export function getExpression() {
  return vibeState.expression;
}

/**
 * Ambient behaviour: blinks, idle glances, short natural crouches and the
 * matching face expression. Runs with the slow (20-tick) loop.
 */
export function tickAmbience(borya, state, tick) {
  if (!borya || !borya.isValid) return;
  const owner = getOwnerPlayer(state, borya);
  const sitting = state.mode === "sit" || isRiding(borya);
  const busy = Boolean(state.activeOrder) || state.fainted || state.sleeping || sitting;

  // --- stance -----------------------------------------------------------
  // Random ambient crouch only drives the custom animation; isSneaking is reserved for owner-sneak follow.
  if (!busy && tick >= vibeState.crouchUntil && Math.random() < 0.12) {
    vibeState.crouchUntil = tick + 30 + Math.floor(Math.random() * 40);
  }
  const crouching = !busy && tick < vibeState.crouchUntil;
  state.crouching = crouching;
  // Crouch: property drives animation.borya.crouch (native route via isSneaking is off by default).
  const crouchProp = NATIVE_CROUCH ? 0 : (crouching ? 1 : 0);
  setPropertySafe(borya, "borya:crouch", crouchProp);
  // Speed while crouching is owned by the script (crouchSpeed): the pose group
  // only carries the pose, so pace/sprint events are suppressed instead.
  if (crouching) {
    try { borya.triggerEvent("borya:set_crouch"); } catch {}
  } else if (vibeState.crouchApplied) {
    try { borya.triggerEvent("borya:clear_crouch"); } catch {}
    // Re-apply the correct pace on the first tick after the crouch ends.
    lastPaceKey = "";
    lastSprintFlag = false;
  }
  vibeState.crouchApplied = crouching;

  // --- expression -------------------------------------------------------
  let expr = EXPRESSION_NORMAL;
  if (state.fainted) expr = EXPRESSION_SLEEPY;
  else if (state.sleeping || state.tired) expr = EXPRESSION_SLEEPY;
  else if (isAngry(state, tick)) expr = EXPRESSION_ANGRY;
  else if (state.meters.relationship >= 6) expr = EXPRESSION_HAPPY;
  else if (
    owner && owner.isValid &&
    owner.dimension.id === borya.dimension.id &&
    dist(owner.location, borya.location) < 4
  ) expr = EXPRESSION_CURIOUS;

  if (expressionHold > 0) {
    expressionHold -= 20;
    expr = vibeState.expression;
  }

  vibeState.expression = expr;
  state.expression = expr;
  setPropertySafe(borya, "borya:expression", expr);
}

/**
 * Watches the owner for long stretches of standing still (AFK) and tells
 * Borya to keep watch.
 */
export function tickAfkWatch(borya, state, tick) {
  if (!borya || !borya.isValid) return;
  if (tick % 5 !== 0) return;
  // Resolve the owner here: the nearest real player wins over a stale bot id.
  const owner = getOwnerPlayer(state, borya);
  if (!owner || !owner.isValid) return;
  try {
    if (owner.dimension.id !== borya.dimension.id) {
      afkState.lastPos = null;
      return;
    }
  } catch {
    return;
  }
  // Working, not resting: an order or a walk to the player is not AFK.
  if (state.activeOrder) {
    if (state.afk) {
      state.afk = false;
      state.afkSinceTick = -9999;
    }
    afkState.lastPos = { x: owner.location.x, y: owner.location.y, z: owner.location.z };
    afkState.lastMoveTick = tick;
    return;
  }

  if (!afkState.lastPos) {
    afkState.lastPos = { x: owner.location.x, y: owner.location.y, z: owner.location.z };
    afkState.lastMoveTick = tick;
    return;
  }
  if (dist(owner.location, afkState.lastPos) > 0.4) {
    afkState.lastPos = { x: owner.location.x, y: owner.location.y, z: owner.location.z };
    afkState.lastMoveTick = tick;
    if (state.afk) {
      state.afk = false;
      state.afkSinceTick = -9999;
      saveState();
      say(borya, "mcfriend.afk.back", { cooldownTicks: 600 });
    }
    return;
  }
  if (!state.afk && tick - afkState.lastMoveTick > 1200) {
    state.afk = true;
    state.afkSinceTick = tick;
    saveState();
    say(borya, "mcfriend.afk.player", { cooldownTicks: 900 });
  }
}

// Eye-state dialogue hook: rate-limited, only when the eye state is stable.
const EYE_POOL_NAMES = [
  'eye_normal', 'eye_blink1', 'eye_blink2', 'eye_blink3', 'eye_half_lidded', 'eye_slit',
  'eye_look_left', 'eye_look_right', 'eye_up', 'eye_down', 'eye_starstruck', 'eye_happy',
  'eye_angry', 'eye_sad', 'eye_curious', 'eye_closed'
];
let lastEyeCommentTick = -9999;
export function maybeEyeComment(borya, state, tick) {
  if (!borya || !borya.isValid) return;
  if (state.fainted || state.sleeping) return;
  if (state.eyeTransitioning) return;
  if (state.eye === EYE_BLINK1 || state.eye === EYE_BLINK2 || state.eye === EYE_BLINK3 || state.eye === EYE_CLOSED) return;
  if (tick - (state.eyeStableSince || 0) < 60) return;
  if (tick - lastEyeCommentTick < 600 + Math.floor(Math.random() * 300)) return;
  lastEyeCommentTick = tick;
  const useCurrent = Math.random() < 0.7;
  const key = useCurrent ? EYE_POOL_NAMES[state.eye] : 'eye_normal';
  say(borya, key, { cooldownTicks: 1, silent: true });
}

export function tickBoryaSlow(tick) {
  const state = getState();
  if (state.leftForever) return;
  const borya = findBoryaEntity(state);
  if (!borya) return;
  const owner = getOwnerPlayer(state, borya);
  if (tick % 60 === 0) syncEquipmentVisual(borya, state);
  // Phase 2: face expression, stance and glances.
  tickAmbience(borya, state, tick);
  maybeEyeComment(borya, state, tick);
  // Gates the native look_at_target controller so faceTarget/lookAt survive while Borya works.
  // Mining is excluded: the head must keep aiming at the block being mined.
  const mining = Boolean(state.activeOrder) && /mine|chop/.test(state.activeOrder?.type || "");
  setPropertySafe(borya, "borya:busy", state.activeOrder && !mining ? 1 : 0);
  reconcileSeat(borya, state);
  if (tick % 100 === 0) sweepOrphanSeats(state);

  state.trustTicks += 20;
  state.borya.playTicks += 20;
  checkBoryaMilestones(borya, state);

  const isBusy = Boolean(state.activeOrder) || state.mode === "follow";
  state.meters.hunger = clampMeter(state.meters.hunger - (isBusy ? 0.015 : 0.008));

  if (state.fainted) {
    state.meters.energy = clampMeter(state.meters.energy + 0.045);
    state.task = "faint";
    if (!state.faintStartTick) state.faintStartTick = tick;
    const faintTicks = tick - (state.faintStartTick || tick);
    if (faintTicks >= 200 && state.meters.energy >= 4.0 && state.meters.hunger >= 2.0) {
      state.fainted = false;
      state.faintStartTick = 0;
      state.tired = false;
      state.task = "idle";
      syncBoryaBehavior(borya, state);
      state.eyeJustWokeUntil = system.currentTick + 120;
      say(borya, "woke_faint");
    }
  } else if (state.sleeping) {
    state.meters.energy = clampMeter(state.meters.energy + 0.22);
    state.task = "sleep";
    const tod = world.getTimeOfDay();
    const isDay = tod >= 0 && tod < 12000;
    const sleptTicks = tick - (state.sleepStartTick || tick);
    if (!state.sleepStartTick) state.sleepStartTick = tick;
    if (isDay && state.meters.energy >= 10.0 && sleptTicks >= 300) {
      state.sleeping = false;
      state.sleepStartTick = 0;
      state.tired = false;
      state.task = "idle";
      syncBoryaBehavior(borya, state);
      state.eyeJustWokeUntil = system.currentTick + 120;
      say(borya, "morning", { cooldownTicks: 600 });
    }
  } else {
    state.meters.energy = clampMeter(
      state.meters.energy + (isBusy ? -0.022 : 0.025)
    );
  }

  if (!state.fainted && state.meters.hunger <= 4.5) {
    const ate = feedBoryaFromBag(borya, state);
    if (!ate && state.meters.hunger <= 2.2) {
      say(borya, "hunger_ask", { cooldownTicks: 360 });
    }
  }

  if (!state.tired && state.meters.energy <= 1.0 && !state.fainted && !state.sleeping) {
    state.tired = true;
    syncBoryaBehavior(borya, state);
    say(borya, "tired", { cooldownTicks: 300 });
  } else if (state.tired && state.meters.energy >= 5.0) {
    state.tired = false;
    syncBoryaBehavior(borya, state);
  }

  if (!state.fainted && (state.meters.energy <= 0.05 || state.meters.hunger <= 0.05)) {
    state.fainted = true;
    state.sleeping = false;
    state.activeOrder = null;
    state.task = "faint";
    state.faintStartTick = 0;
    syncBoryaBehavior(borya, state);
    say(borya, "faint_fall", { cooldownTicks: 120 });
    if (owner) owner.sendMessage("\u00A7c" + (LANG["mcfriend.faint"] || "Borya fainted, he needs rest."));
  }

  const tod = world.getTimeOfDay();
  const isNight = tod >= 12500 && tod <= 23500;
  if (!state.fainted && !state.sleeping && !state.activeOrder) {
    if ((isNight || state.tired) && state.bedPos && borya.dimension.id === state.bedDim) {
      if (dist(borya.location, state.bedPos) <= 22 && !isAngry(state, tick)) {
        state.sleeping = true;
        state.sleepStartTick = tick;
        state.task = "sleep";
        syncBoryaBehavior(borya, state);
        say(borya, "goodnight", { cooldownTicks: 600 });
      }
    } else if (isNight && !state.bedPos && state.trustReady) {
      say(borya, "ask_bed_wanted", { cooldownTicks: 1200 });
    }
  }

  if (!state.fainted && !state.sleeping && isRaining(borya.dimension)) {
    say(borya, "rain_start", { cooldownTicks: 600 });
  }

  if (tick % 40 === 0) {
    checkWallingTrap(borya, state, owner, tick);
  }

  if (!state.fainted && !state.sleeping) {
    scanUndergroundEnvironment(borya, state, owner, tick);
  }

  if (tick % 600 === 0 && !state.fainted && !state.sleeping && !state.activeOrder) {
    runAutonomousCrafting(borya, state, (k, o) => say(borya, k, o));
  }

  if (tick % 900 === 0 && !state.fainted && !state.sleeping && !state.activeOrder && owner) {
    if (isAngry(state, tick)) {
      say(borya, "angry_refuse", { mad: true, cooldownTicks: 240 });
    } else if (!state.borya.mineUnlocked && state.trustReady && !state.pendingQuestion && tod < 12000 && Math.random() < 0.45) {
      state.pendingQuestion = {
        id: "mine_invite",
        prompt: "Wanna take Borya to a mine today?",
        yesLabel: "Let's go",
        noLabel: "No",
        createdTick: tick
      };
      say(borya, "ask_mine_day", { cooldownTicks: 600 });
    } else {
      say(borya, "thought", { cooldownTicks: 600 });
    }
  }

  if (tick % 400 === 0 && !state.fainted && !state.sleeping && !state.activeOrder && state.trustReady && !isAngry(state, tick)) {
    if (tick - (state.lastIdleTalkTick ?? -9999) > 400) {
      state.lastIdleTalkTick = tick;
      say(borya, "mcfriend.idle", { cooldownTicks: 200 });
    }
  }

  if (!state.fainted && !state.sleeping && !state.activeOrder) {
    const ownerDist = owner && owner.isValid && borya.isValid &&
      owner.dimension.id === borya.dimension.id
      ? dist(owner.location, borya.location) : Infinity;
    // "afk" is only truthful while the watched player is the one Borya can
    // actually see; otherwise she is following or merely watching.
    const afkOwnerNearby = ownerDist <= 64;
    if (isAngry(state, tick)) state.task = "angry";
    else if (state.afk && afkOwnerNearby) state.task = "afk";
    else if (state.mode === "follow" && ownerDist <= 32) state.task = "follow";
    else if (state.mode === "follow") state.task = isFinite(ownerDist) ? "follow" : "watching";
    else if (!state.trustReady) state.task = "watching";
    else if (state.homePos && dist(borya.location, state.homePos) <= 10) state.task = "at_home";
    else state.task = "idle";
  }

  if (tick % 100 === 0) {
    saveState();
  }
}

export function recoverBorya(player, teleportToPlayer = true) {
  const state = getState();
  if (state.leftForever) {
    player.sendMessage("\u00A7cBorya left this world permanently after being walled in repeatedly.");
    return false;
  }

  let borya = findBoryaEntity(state);
  if (!borya) {
    const spot = findSafeSpotNear(player.dimension, player.location);
    try {
      borya = player.dimension.spawnEntity(BORYA_ENTITY_ID, spot);
      borya.addTag(BORYA_TAG);
      borya.nameTag = "Borya";
      const tame = borya.getComponent(EntityComponentTypes.Tameable);
      if (tame) tame.tame(player);
      state.entityId = borya.id;
      state.spawnedOnce = true;
    } catch {
      player.sendMessage("\u00A7cCould not wake or summon Borya right here.");
      return false;
    }
  }

  const wasSleepingOrFainted = state.fainted || state.sleeping;
  state.fainted = false;
  state.sleeping = false;
  state.tired = false;
  state.activeOrder = null;
  state.angryUntilTick = -1;
  state.meatStolen = false;
  state.mode = "follow";
  state.task = "follow";
  state.meters.energy = Math.max(state.meters.energy, 6.0);
  state.meters.hunger = Math.max(state.meters.hunger, 5.0);

  if (teleportToPlayer) {
    const safe = findSafeSpotNear(player.dimension, player.location);
    try {
      borya.teleport(safe, { dimension: player.dimension });
    } catch {}
  }

  syncBoryaBehavior(borya, state, true);
  syncEquipmentVisual(borya, state);
  saveState();

  playBoryaSound(borya, "borya.calm");
  player.sendMessage(
    wasSleepingOrFainted
      ? "\u00A7a" + (LANG["mcfriend.wake"] || "Borya woke up and is beside you!")
      : "\u00A7aBorya is unstuck and following you!"
  );
  return true;
}
