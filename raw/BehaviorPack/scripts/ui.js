import { world, system, ItemStack, EntityComponentTypes } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import {
  getState,
  saveState,
  TASK_LABELS,
  FIGHT_SKILLS,
  MINE_SKILLS,
  FIGHT_XP_THRESHOLDS,
  MINE_XP_THRESHOLDS,
  hasFightSkill,
  hasMineSkill,
  getPickaxeTierLimit,
  formatBar,
  clampMeter,
  isAngry
} from "./state.js";
import { pickDialogue, LANG } from "./dialogue.js";
import {
  ORE_ITEMS,
  PICKAXE_TIERS,
  addItemToBorya,
  getBoryaContainer,
  countItemInBag,
  refreshBagSummary,
  getNeededItemsSummary,
  formatItemName,
  runAutonomousCrafting
} from "./gear.js";
import {
  findBoryaEntity,
  ensureBoryaSpawned,
  say,
  sayText,
  playBoryaSound,
  syncBoryaBehavior,
  feedBoryaFromBag,
  recoverBorya,
  isRaining,
  isUnderground,
  giftReaction,
  dist,
  noteEyeGift,
  beginOrder
} from "./ai.js";

const EARLY_TRUST_REFUSALS = [
  "Do something yourself first.",
  "Just got here and already asking?",
  "Play on your own for a couple minutes.",
  "Start on your own, favors can wait.",
  "Borya will watch how you do first.",
  "You're the boss here, so start first.",
  "Got hands? Go ahead and start.",
  "Show how it's done first.",
  "You first, then Borya."
];

const openUiLocks = new Set();

/**
 * Phase 2 — the twelve questions Borya can answer.
 */
const CHAT_QA = [
  { q: "Who are you?", a: "I'm Borya. I came with you, so I stay with you." },
  { q: "What are you doing right now?", a: "Following you and keeping an eye on the dark." },
  { q: "Do you get tired?", a: "I do. When my energy runs out I get sleepy and I need rest." },
  { q: "Are you hungry?", a: "Always a little. Drop me some meat and I'll be happy." },
  { q: "What do you do when I sleep?", a: "I keep watch. Nothing gets past me." },
  { q: "Can you mine?", a: "Give me a pickaxe and I'll dig every vein I find." },
  { q: "Can you build?", a: "Planks and stone, yes. Give me materials and I'll build it." },
  { q: "Are you afraid of the dark?", a: "I was. Now I'll follow you down if you ask." },
  { q: "What do you like most?", a: "Being useful. And being petted. Don't tell anyone." },
  { q: "Why do you follow me?", a: "Because you showed me you can handle yourself. I like that." },
  { q: "Will you leave me?", a: "Only if you wall me in. Twice. Don't try it." },
  { q: "How do you feel about me?", a: "Honestly? Better than most. Keep it that way." }
];

async function showExclusive(player, form) {
  if (openUiLocks.has(player.id)) return { canceled: true };
  openUiLocks.add(player.id);
  try {
    return await form.show(player);
  } finally {
    openUiLocks.delete(player.id);
  }
}

function getPlayerMainhand(player) {
  try {
    const inv = player.getComponent(EntityComponentTypes.Inventory);
    if (!inv || !inv.container) return { item: null, slot: player.selectedSlotIndex, container: null };
    const slot = player.selectedSlotIndex ?? 0;
    return { item: inv.container.getItem(slot) || null, slot, container: inv.container };
  } catch {
    return { item: null, slot: 0, container: null };
  }
}

function findAimedOrNearbyBed(player) {
  try {
    const hit = player.getBlockFromViewDirection({ maxDistance: 6 });
    if (hit?.block && hit.block.typeId.includes("bed")) {
      return hit.block;
    }
  } catch {}

  // Mobile-friendly fallback: check bed within 3 blocks around player
  const dim = player.dimension;
  const px = Math.floor(player.location.x);
  const py = Math.floor(player.location.y);
  const pz = Math.floor(player.location.z);
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      for (let dy = -1; dy <= 2; dy++) {
        try {
          const b = dim.getBlock({ x: px + dx, y: py + dy, z: pz + dz });
          if (b && b.typeId.includes("bed")) return b;
        } catch {}
      }
    }
  }
  return null;
}

function spawnHearts(borya, count = 5) {
  if (!borya || !borya.isValid) return;
  const loc = borya.location;
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 0.35 + Math.random() * 0.5;
    try {
      borya.dimension.spawnParticle("minecraft:heart_particle", {
        x: loc.x + Math.cos(angle) * radius,
        y: loc.y + 1.3 + Math.random() * 0.5,
        z: loc.z + Math.sin(angle) * radius
      });
    } catch {}
  }
}

function petBorya(player, state, borya) {
  if (!borya || !borya.isValid || borya.dimension.id !== player.dimension.id) {
    player.sendMessage("\u00A7eBorya isn't nearby right now.");
    return false;
  }
  if (dist(borya.location, player.location) > 6) {
    say(borya, "pet_too_far", { cooldownTicks: 120 });
    return false;
  }
  state.meters.relationship = clampMeter(state.meters.relationship + 0.45);
  state.borya.playTicks += 20;
  saveState();
  say(borya, "pet_thanks", { cooldownTicks: 120 });
  playBoryaSound(borya, "borya.skills.purr");
  spawnHearts(borya, 6);
  return true;
}

function apologizeToBorya(player, state, borya) {
  if (!borya || !borya.isValid || borya.dimension.id !== player.dimension.id) {
    player.sendMessage("\u00A7eBorya isn't nearby right now.");
    return false;
  }
  if (dist(borya.location, player.location) > 8) {
    say(borya, "pet_too_far", { cooldownTicks: 120 });
    return false;
  }
  const wasAngry = isAngry(state, system.currentTick) || state.angryUntilTick > system.currentTick || state.meatStolen;
  state.angryUntilTick = 0;
  state.meatStolen = false;
  state.meters.relationship = clampMeter(state.meters.relationship + (wasAngry ? 2.0 : 0.25));
  saveState();
  say(borya, wasAngry ? "apology_accept" : "apology_not_angry", { cooldownTicks: 180 });
  playBoryaSound(borya, "borya.skills.purr");
  spawnHearts(borya, wasAngry ? 4 : 2);
  return true;
}

export async function openCompanionHub(player) {
  const state = getState();
  const borya = findBoryaEntity(state) || ensureBoryaSpawned(player);
  const distLabel = borya && borya.dimension.id === player.dimension.id
    ? `${Math.round(dist(player.location, borya.location))} blocks away`
    : state.leftForever ? "Left permanently" : "Out of range";

  const body =
    `\u00A7lStatus:\u00A7r ${TASK_LABELS[state.task] || state.task} (${distLabel})\n` +
    `\u00A7lHunger:\u00A7r ${formatBar(state.meters.hunger)} (${state.meters.hunger.toFixed(1)}/10)\n` +
    `\u00A7lEnergy:\u00A7r ${formatBar(state.meters.energy)} (${state.meters.energy.toFixed(1)}/10)\n` +
    (state.pendingQuestion ? `\n\u00A7e* Borya is waiting for your answer in [R] Action Wheel!\u00A7r` : "");

  const form = new ActionFormData()
    .title("Borya's Guide & Controls")
    .body(body)
    .button("[R] Action Wheel\nCommands, Gifts & Bed", "textures/items/companion_book")
    .button("[H] Borya's Window\nStats, Location & Bag", "textures/items/minecart_chest")
    .button("[K] Borya's Skills\nBorya, Fight & Mine Trees", "textures/items/experience_bottle")
    .button("[B] Emergency Wake / Unstuck\nRecover Borya or Mark Issue", "textures/items/ender_pearl")
    .button("How to Play (Mobile Guide)", "textures/items/book_normal")
    .button("Apologize to Borya\nSay sorry and calm him down", "textures/items/cookie")
    .button("Pet Borya\nShow affection (heart particles)", "textures/items/bone");

  const res = await showExclusive(player, form);
  if (res.canceled) return;

  if (res.selection === 0) return openActionWheel(player);
  if (res.selection === 1) return openBoryaWindow(player);
  if (res.selection === 2) return openSkillsMenu(player);
  if (res.selection === 3) return openRecoveryMenu(player);
  if (res.selection === 4) return openHowToPlay(player);
  if (res.selection === 5) {
    apologizeToBorya(player, state, borya);
    return openCompanionHub(player);
  }
  if (res.selection === 6) {
    petBorya(player, state, borya);
    return openCompanionHub(player);
  }
}

async function openHowToPlay(player) {
  const text =
    "\u00A7e=== Borya Mobile Companion Guide ===\u00A7r\n\n" +
    "\u00A7l• Getting Started:\u00A7r Borya watches you survive (chop wood, mine stone, build shelter) before obeying orders.\n\n" +
    "\u00A7l• Quick Touch Controls:\u00A7r\n" +
    "  - Use this \u00A7bGuide Book\u00A7r anytime to open all menus.\n" +
    "  - \u00A7aTap Borya\u00A7r to open the [R] Action Wheel.\n" +
    "  - \u00A7aSneak + Tap Borya\u00A7r to open [H] Borya's Window & Bag.\n\n" +
    "\u00A7l• Giving Items:\u00A7r Drop items in front of Borya OR hold an item and choose \u00A7e'This is for you'\u00A7r. He politely returns gear above his skill tier!\n\n" +
    "\u00A7l• Bed & Night:\u00A7r Stand near or look at a bed and pick \u00A7e'This is your bed'\u00A7r. Don't wall Borya in alone or steal meat he hunted!\n\n" +
    "\u00A7l• Commands:\u00A7r /borya:wake, /borya:book, /borya:menu, /function borya/wake";

  const form = new ActionFormData()
    .title("Borya — Mobile Guide")
    .body(text)
    .button("Back to Hub");
  const res = await showExclusive(player, form);
  if (!res.canceled) return openCompanionHub(player);
}

export async function openActionWheel(player) {
  const state = getState();
  const borya = findBoryaEntity(state);
  if (state.leftForever) {
    player.sendMessage("\u00A7cBorya has left this world permanently.");
    return;
  }

  const nearby = borya && borya.isValid && borya.dimension.id === player.dimension.id && dist(borya.location, player.location) <= 18;
  const tick = system.currentTick;

  const actions = [];
  const form = new ActionFormData()
    .title("[R] Borya's Action Wheel");

  let header = borya
    ? `Task: ${TASK_LABELS[state.task] || state.task}`
    : "Borya is currently far away or unloaded.";

  if (state.pendingQuestion) {
    header = `\u00A7eBorya asks: ${state.pendingQuestion.prompt}\u00A7r`;
    form.button(`\u00A7a${state.pendingQuestion.yesLabel || "Let's go"}`, "textures/items/emerald");
    actions.push("answer_yes");
    form.button(`\u00A7c${state.pendingQuestion.noLabel || "No"}`, "textures/items/redstone_dust");
    actions.push("answer_no");
  }

  form.body(header);

  if (state.fainted || state.sleeping) {
    form.button("Wake Borya Up", "textures/items/feather");
    actions.push("wake_up");
  }

  const isFollowing = state.mode === "follow";
  form.button(isFollowing ? "Stop following me" : "Follow me", "textures/items/lead");
  actions.push("toggle_follow");

  form.button(state.mode === "sit" ? "Stand up / Follow me" : "Sit / Stay here", "textures/items/bed_red");
  actions.push("toggle_stay");

  form.button("Go home", "textures/items/door_wood");
  actions.push("go_home");

  form.button("Recall Borya\n(Bring him back to you)", "textures/items/ender_pearl");
  actions.push("recall");

  form.button("Chat with Borya\n(Ask him 12 questions)", "textures/items/book_normal");
  actions.push("chat");

  form.button("Actions\n(5 things Borya can do)", "textures/items/iron_axe");
  actions.push("action_menu");

  form.button("Ask Borya...\n(Chop wood / Go mining / Find food)", "textures/items/iron_pickaxe");
  actions.push("ask_submenu");

  const held = getPlayerMainhand(player).item;
  const heldLabel = held ? `This is for you\n(Give ${formatItemName(held.typeId)})` : "This is for you\n(Hold an item first)";
  form.button(heldLabel, "textures/items/apple");
  actions.push("give_held");

  form.button("This is your bed\n(Look at or stand near a bed)", "textures/items/bed_red");
  actions.push("assign_bed");

  form.button(`Give me the ore (${state.oreBagCount} in bag)`, "textures/items/raw_iron");
  actions.push("give_ore");

  form.button("Open [H] Borya's Window");
  actions.push("open_window");

  const res = await showExclusive(player, form);
  if (res.canceled) return;

  const choice = actions[res.selection];
  if (!choice) return;

  if (choice === "open_window") return openBoryaWindow(player);

  if (choice === "answer_yes" || choice === "answer_no") {
    const q = state.pendingQuestion;
    state.pendingQuestion = null;
    if (q?.id === "mine_invite") {
      if (choice === "answer_yes") {
        state.borya.mineUnlocked = true;
        if (!hasMineSkill(state, "pick_1")) state.mine.unlocked.push("pick_1");
        state.borya.points += 1;
        playBoryaSound(borya, "borya.skills.riser");
        say(borya, "ask_mine_day_yes");
        player.sendMessage("\u00A7aBorya unlocked Mine branch & Wooden Pickaxe! Check [K] Skills -> Mine.");
      } else {
        say(borya, "ask_mine_day_no");
      }
    }
    saveState();
    return;
  }

  if (!borya || !borya.isValid) {
    player.sendMessage("\u00A7eBorya isn't loaded nearby. Use [B] Emergency Wake / Unstuck if lost!");
    return;
  }

  if (choice === "wake_up") {
    recoverBorya(player, false);
    return;
  }

  if (choice === "assign_bed") {
    const bedBlock = findAimedOrNearbyBed(player);
    if (!bedBlock) {
      player.sendMessage("\u00A7eLook directly at a bed (or stand next to it) and pick 'This is your bed'.");
      return;
    }
    const bedCoord = { x: bedBlock.location.x, y: bedBlock.location.y, z: bedBlock.location.z };
    if (state.bedPos && state.bedPos.x === bedCoord.x && state.bedPos.y === bedCoord.y && state.bedPos.z === bedCoord.z) {
      player.sendMessage("\u00A7eIt's already his bed.");
      return;
    }
    state.bedPos = bedCoord;
    state.bedDim = bedBlock.dimension.id;
    state.homePos = { ...bedCoord };
    state.homeDim = bedBlock.dimension.id;
    saveState();
    say(borya, "bed_new");
    player.sendMessage(`\u00A7aAssigned Borya's bed & home at X:${bedCoord.x} Y:${bedCoord.y} Z:${bedCoord.z}.`);
    return;
  }

  if (!nearby && choice !== "go_home" && choice !== "toggle_follow" && choice !== "recall") {
    player.sendMessage("\u00A7eWalk closer to Borya first!");
    return;
  }

  if (!state.trustReady && (choice === "toggle_follow" || choice === "ask_submenu" || choice === "go_home")) {
    const line = EARLY_TRUST_REFUSALS[Math.floor(Math.random() * EARLY_TRUST_REFUSALS.length)];
    sayText(borya, line);
    return;
  }

  if (choice === "toggle_follow") {
    if (state.mode === "follow") {
      state.mode = "free";
      state.activeOrder = null;
      state.task = "idle";
      syncBoryaBehavior(borya, state);
      saveState();
      sayText(borya, "Got it, I'll roam freely nearby.");
    } else {
      if (isAngry(state, tick)) {
        say(borya, "angry_refuse", { mad: true });
        return;
      }
      if (state.tired) {
        say(borya, "tired_follow");
        return;
      }
      if (player.location.y < 52 && !state.borya.mineUnlocked) {
        sayText(borya, LANG["mcfriend.follow.mine"] || "Borya is afraid of the dark and won't go into mines yet.");
        return;
      }
      state.mode = "follow";
      state.activeOrder = null;
      state.task = "follow";
      syncBoryaBehavior(borya, state);
      saveState();
      say(borya, "follow_me");
    }
    return;
  }

  if (choice === "toggle_stay") {
    if (state.mode === "sit") {
      state.mode = "follow";
      state.task = "follow";
      syncBoryaBehavior(borya, state);
      saveState();
      say(borya, "follow_me", { cooldownTicks: 200 });
    } else {
      state.mode = "sit";
      state.activeOrder = null;
      state.task = "idle";
      syncBoryaBehavior(borya, state);
      saveState();
      say(borya, "sit_down", { cooldownTicks: 200 });
    }
    return;
  }

  if (choice === "recall") {
    beginOrder(state, { type: "recall", targetCount: 1, progress: 0, startedTick: tick });
    state.task = "recall";
    state.mode = "free";
    syncBoryaBehavior(borya, state);
    saveState();
    say(borya, "mcfriend.recall.done", { cooldownTicks: 300 });
    player.sendMessage("\u00A7aBorya is on his way to you!");
    return;
  }

  if (choice === "chat") return openChatMenu(player, borya, state);

  if (choice === "action_menu") return openActionMenu(player, borya, state);

  if (choice === "go_home") {
    if (!state.homePos && !state.bedPos) {
      say(borya, "no_home");
      player.sendMessage("\u00A7eNo home set! Assign Borya's bed first.");
      return;
    }
    beginOrder(state, { type: "go_home", targetCount: 1, progress: 0, startedTick: tick });
    state.task = "go_home";
    saveState();
    say(borya, "go_home");
    return;
  }

  if (choice === "give_ore") {
    const container = getBoryaContainer(borya);
    const pInv = player.getComponent(EntityComponentTypes.Inventory)?.container;
    if (!container || !pInv) return;
    let moved = 0;
    for (let i = 0; i < container.size; i++) {
      const it = container.getItem(i);
      if (!it || !ORE_ITEMS.has(it.typeId)) continue;
      moved += it.amount;
      const leftover = pInv.addItem(it.clone());
      if (leftover) player.dimension.spawnItem(leftover, player.location);
      container.setItem(i, undefined);
    }
    refreshBagSummary(borya, state);
    saveState();
    if (moved === 0) {
      player.sendMessage("\u00A7eBorya has no ore right now.");
    } else {
      say(borya, "mine_ore_give");
      player.sendMessage(`\u00A7aBorya handed you ${moved} ore!`);
    }
    return;
  }

  if (choice === "give_held") {
    const { item, slot, container } = getPlayerMainhand(player);
    if (!item || !container) {
      player.sendMessage("\u00A7eHold an item in your main hand first, then pick 'This is for you'.");
      return;
    }
    const single = item.clone();
    single.amount = 1;
    const resAdd = addItemToBorya(borya, state, single);
    if (!resAdd.accepted) {
      if (resAdd.bagFull) {
        say(borya, "gift_full");
      } else if (resAdd.perm?.reasonKey) {
        say(borya, resAdd.perm.reasonKey, { tag: resAdd.perm.tag, vars: resAdd.perm.vars, cooldownTicks: 10 });
        if (resAdd.perm.langKey && LANG[resAdd.perm.langKey]) {
          player.sendMessage("\u00A7e" + LANG[resAdd.perm.langKey]);
        }
      }
      return;
    }

    if (item.amount <= 1) container.setItem(slot, undefined);
    else {
      item.amount -= 1;
      container.setItem(slot, item);
    }
    if (resAdd.equipped) {
      say(borya, "fight_gear_got", { cooldownTicks: 10 });
    } else {
      const reaction = giftReaction(item.typeId);
      try { noteEyeGift(state, item.typeId); } catch {}
      say(borya, reaction.key, { ...reaction.opts, cooldownTicks: 10 });
    }
    return;
  }

  if (choice === "ask_submenu") {
    return openAskSubmenu(player, borya, state);
  }
}

async function openAskSubmenu(player, borya, state) {
  const tick = system.currentTick;
  const form = new ActionFormData()
    .title("Ask Borya...")
    .body("Choose a task for Borya:")
    .button("Chop some wood\n(Gathers nearby logs)", "textures/items/iron_axe")
    .button("Go mining\n(Mines exposed nearby ores)", "textures/items/iron_pickaxe")
    .button("Find some food\n(Hunts nearby livestock)", "textures/items/beef_cooked")
    .button("Back");

  const res = await showExclusive(player, form);
  if (res.canceled || res.selection === 3) return openActionWheel(player);

  if (isAngry(state, tick)) {
    say(borya, "angry_refuse", { mad: true });
    return;
  }
  if (state.tired) {
    say(borya, "tired");
    player.sendMessage("\u00A7eBorya is tired and needs rest first.");
    return;
  }

  if (res.selection === 0) {
    if (isRaining(borya.dimension)) {
      say(borya, "wood_rain_refuse");
      player.sendMessage("\u00A7eIt's raining! Borya will wait until the rain stops.");
      return;
    }
    state.mode = "free";
    beginOrder(state, { type: "chop_wood", targetCount: 48, progress: 0, startedTick: tick, durationTicks: 1800, loot: {} });
    state.task = "chop_wood";
    syncBoryaBehavior(borya, state);
    saveState();
    say(borya, "wood_start");
    return;
  }

  if (res.selection === 1) {
    if (!state.borya.mineUnlocked) {
      player.sendMessage("\u00A7eBorya hasn't learned the Mine branch yet! Take him underground and mine ore near him.");
      return;
    }
    const pickCount = countItemInBag(borya, it => Boolean(PICKAXE_TIERS[it.typeId])) + (PICKAXE_TIERS[state.gear.mainhand] ? 1 : 0);
    if (pickCount === 0 && getPickaxeTierLimit(state) === 0) {
      player.sendMessage("\u00A7eBorya has no pickaxe skill yet.");
      return;
    }
    if (pickCount === 0) {
      player.sendMessage("\u00A7eBorya has no pickaxe! Give him a pickaxe first.");
      return;
    }
    state.mode = "free";
    beginOrder(state, { type: "go_mining", targetCount: 24, progress: 0, startedTick: tick, durationTicks: 2400, loot: {} });
    state.task = "go_mining";
    syncBoryaBehavior(borya, state);
    saveState();
    say(borya, "mine_solo_go");
    return;
  }

  if (res.selection === 2) {
    if (isRaining(borya.dimension)) {
      say(borya, "hunger_fetch_rain");
      return;
    }
    state.mode = "free";
    beginOrder(state, { type: "find_food", targetCount: 1, progress: 0, startedTick: tick });
    state.task = "find_food";
    syncBoryaBehavior(borya, state);
    saveState();
    say(borya, "hunger_go");
  }
}

export async function openBoryaWindow(player) {
  const state = getState();
  const borya = findBoryaEntity(state);
  const pos = borya ? borya.location : state.lastKnownPos;
  const dim = borya ? borya.dimension.id : state.lastKnownDim;

  let locLine = "Unknown";
  if (pos) {
    const dimName = dim.replace("minecraft:", "");
    const dStr = borya && borya.dimension.id === player.dimension.id
      ? (dist(borya.location, player.location) < 3 ? "Right next to you" : `${Math.round(dist(borya.location, player.location))} blocks away`)
      : `In ${dimName}`;
    const caveTag = borya && isUnderground(borya) ? " [Underground]" : "";
    locLine = `${dStr}${caveTag} (X:${Math.floor(pos.x)} Y:${Math.floor(pos.y)} Z:${Math.floor(pos.z)})`;
  }

  let hpVal = 20;
  let hpMax = 20;
  if (borya) {
    try {
      const hp = borya.getComponent(EntityComponentTypes.Health);
      if (hp) {
        hpVal = Math.round(hp.currentValue);
        hpMax = Math.round(hp.effectiveMax);
      }
      refreshBagSummary(borya, state);
    } catch {}
  }

  const needs = borya ? getNeededItemsSummary(borya, state) : [];
  const bedInfo = state.bedPos
    ? `X:${state.bedPos.x} Y:${state.bedPos.y} Z:${state.bedPos.z}`
    : "Not assigned";

  const body =
    `\u00A7lLocation:\u00A7r ${locLine}\n` +
    `\u00A7lDoing:\u00A7r ${TASK_LABELS[state.task] || state.task}\n` +
    `\u00A7lHealth:\u00A7r ${formatBar(hpVal / 2, 10)} (${hpVal}/${hpMax})\n` +
    `\u00A7lHunger:\u00A7r ${formatBar(state.meters.hunger)} (${state.meters.hunger.toFixed(1)}/10)\n` +
    `\u00A7lEnergy:\u00A7r ${formatBar(state.meters.energy)} (${state.meters.energy.toFixed(1)}/10)\n` +
    `\u00A7lTrust/Bond:\u00A7r ${formatBar(state.meters.relationship)} (${state.meters.relationship.toFixed(1)}/10)\n\n` +
    `\u00A7lEquipped Gear:\u00A7r\n` +
    `  Main: ${formatItemName(state.gear.mainhand)} | Off: ${formatItemName(state.gear.offhand)}\n` +
    `  Armor: ${formatItemName(state.gear.head)}, ${formatItemName(state.gear.chest)}, ${formatItemName(state.gear.legs)}, ${formatItemName(state.gear.feet)}\n\n` +
    `\u00A7lBlocks:\u00A7r ${state.blocksCount}  |  \u00A7lOres:\u00A7r ${state.oreBagCount}  |  \u00A7lBed:\u00A7r ${bedInfo}\n` +
    `\u00A7lHe needs:\u00A7r ${needs.length ? needs.join(", ") : "Nothing right now!"}`;

  const form = new ActionFormData()
    .title("[H] Borya's Window")
    .body(body)
    .button("Manage Inventory / Transfer Items", "textures/items/minecart_chest")
    .button("Feed Borya from His Bag", "textures/items/beef_cooked")
    .button("Open [R] Action Wheel")
    .button("Open [K] Skills");

  const res = await showExclusive(player, form);
  if (res.canceled) return;
  if (res.selection === 0) return openInventoryTransfer(player);
  if (res.selection === 1) {
    if (borya && feedBoryaFromBag(borya, state)) {
      player.sendMessage("\u00A7aBorya ate from his bag!");
    } else {
      player.sendMessage("\u00A7eBorya doesn't have any food in his bag.");
    }
    return openBoryaWindow(player);
  }
  if (res.selection === 2) return openActionWheel(player);
  if (res.selection === 3) return openSkillsMenu(player);
}

async function openInventoryTransfer(player) {
  const state = getState();
  const borya = findBoryaEntity(state);
  if (!borya) {
    player.sendMessage("\u00A7eBorya must be loaded nearby to access his backpack.");
    return;
  }
  const container = getBoryaContainer(borya);
  if (!container) return;

  const form = new ActionFormData()
    .title("Borya's Backpack")
    .body("Tap an action or item below to transfer:")
    .button("\u00A7a+ Give Item from Your Inventory\u00A7r", "textures/items/emerald");

  const bagEntries = [];
  for (let i = 0; i < container.size; i++) {
    const it = container.getItem(i);
    if (it) bagEntries.push({ slot: i, item: it });
  }
  for (const entry of bagEntries) {
    form.button(`Take: ${formatItemName(entry.item.typeId)} x${entry.item.amount}`);
  }
  form.button("Back to Borya's Window");

  const res = await showExclusive(player, form);
  if (res.canceled) return;
  if (res.selection === 0) return openGiveFromInventory(player, borya, state);
  if (res.selection === bagEntries.length + 1) return openBoryaWindow(player);

  const picked = bagEntries[res.selection - 1];
  if (picked) {
    const pInv = player.getComponent(EntityComponentTypes.Inventory)?.container;
    if (pInv) {
      const leftover = pInv.addItem(picked.item.clone());
      if (leftover) container.setItem(picked.slot, leftover);
      else container.setItem(picked.slot, undefined);
      refreshBagSummary(borya, state);
      saveState();
      player.sendMessage(`\u00A7aTook ${formatItemName(picked.item.typeId)} from Borya.`);
    }
  }
  return openInventoryTransfer(player);
}

async function openGiveFromInventory(player, borya, state) {
  const pInv = player.getComponent(EntityComponentTypes.Inventory)?.container;
  if (!pInv) return;

  const entries = [];
  for (let i = 0; i < pInv.size; i++) {
    const it = pInv.getItem(i);
    if (it && it.typeId !== "borya:companion_book") {
      entries.push({ slot: i, item: it });
    }
  }

  const form = new ActionFormData()
    .title("Give Item to Borya")
    .body(entries.length ? "Tap an item from your inventory to give to Borya:" : "Your inventory has no transferable items.");

  for (const e of entries) {
    form.button(`${formatItemName(e.item.typeId)} x${e.item.amount}`);
  }
  form.button("Back");

  const res = await showExclusive(player, form);
  if (res.canceled || res.selection === entries.length) return openInventoryTransfer(player);

  const chosen = entries[res.selection];
  if (chosen) {
    const resAdd = addItemToBorya(borya, state, chosen.item);
    if (!resAdd.accepted) {
      if (resAdd.bagFull) {
        say(borya, "gift_full");
      } else if (resAdd.perm?.reasonKey) {
        say(borya, resAdd.perm.reasonKey, { tag: resAdd.perm.tag, vars: resAdd.perm.vars, cooldownTicks: 10 });
        if (resAdd.perm.langKey && LANG[resAdd.perm.langKey]) {
          player.sendMessage("\u00A7e" + LANG[resAdd.perm.langKey]);
        }
      }
    } else {
      pInv.setItem(chosen.slot, undefined);
      try { noteEyeGift(state, chosen.item.typeId); } catch {}
      player.sendMessage(`\u00A7aGave ${formatItemName(chosen.item.typeId)} to Borya!`);
    }
  }
  return openInventoryTransfer(player);
}

export async function openSkillsMenu(player) {
  const state = getState();
  const form = new ActionFormData()
    .title("[K] Borya's Skills")
    .body(
      `\u00A7lBorya Milestones:\u00A7r Tools Tier ${state.borya.toolsTier}/5\n` +
      `\u00A7lFight:\u00A7r Lvl ${state.fight.level} (${state.fight.points} pts available)\n` +
      `\u00A7lMine:\u00A7r Lvl ${state.mine.level} (${state.mine.points} pts available)`
    )
    .button(`Borya Branch\n(Core Milestones)`, "textures/items/companion_book")
    .button(`Fight Branch (${state.fight.points} pts)\nSwords, Armor, Bow, Tactics`, "textures/items/diamond_sword")
    .button(`Mine Branch (${state.mine.points} pts)\nPickaxes, Fortune, Solo Mining`, "textures/items/diamond_pickaxe")
    .button("\u00A78Animal Husbandry (Locked)\nUnlocks in a future update", "textures/items/wheat")
    .button("\u00A78Gardening (Locked)\nUnlocks in a future update", "textures/items/iron_hoe")
    .button("\u00A78Friendship (Locked)\nUnlocks in a future update", "textures/items/apple_golden");

  const res = await showExclusive(player, form);
  if (res.canceled) return;
  if (res.selection === 0) return openBoryaBranch(player);
  if (res.selection === 1) return openFightBranch(player);
  if (res.selection === 2) return openMineBranch(player);

  // Locked branches
  const lockedNames = ["", "", "", "Animal Husbandry", "Gardening", "Friendship"];
  const lockForm = new ActionFormData()
    .title(`${lockedNames[res.selection]} (Locked)`)
    .body("This skill tab is locked for a future update, just like in the Java Beta.")
    .button("Back to Skills");
  const r2 = await showExclusive(player, lockForm);
  if (!r2.canceled) return openSkillsMenu(player);
}

async function openBoryaBranch(player) {
  const state = getState();
  const tierNames = ["", "Wooden", "Stone & Gold", "Iron", "Diamond", "Netherite"];
  const body =
    "Core milestones unlock naturally by playing together:\n\n" +
    `\u00A7a[Unlocked]\u00A7r Tools — Current Tier: \u00A7e${tierNames[state.borya.toolsTier]}\u00A7r\n` +
    `${state.borya.fightUnlocked ? "\u00A7a[Unlocked]" : "\u00A77[Locked]"}\u00A7r Fight — Unlocks combat & Fight branch\n` +
    `${state.borya.mineUnlocked ? "\u00A7a[Unlocked]" : "\u00A77[Locked]"}\u00A7r Mine — Lets Borya follow underground & opens Mine branch\n` +
    `${state.borya.gatheringUnlocked ? "\u00A7a[Unlocked]" : "\u00A77[Locked]"}\u00A7r Gathering — Crafts basic gear & tools on his own\n\n` +
    "\u00A78[?] Agility — Still deciding what goes here (WIP)\n" +
    "\u00A78[?] Stamina — Still deciding what goes here (WIP)\n" +
    "\u00A78[?] Bag — Still deciding what goes here (WIP)\u00A7r";

  const form = new ActionFormData()
    .title("Borya Milestone Branch")
    .body(body)
    .button("Back to Skills");
  const res = await showExclusive(player, form);
  if (!res.canceled) return openSkillsMenu(player);
}

async function openFightBranch(player) {
  const state = getState();
  if (!state.borya.fightUnlocked) {
    const locked = new ActionFormData()
      .title("Fight Branch (Locked)")
      .body("Borya hasn't unlocked combat yet! Fight mobs alongside Borya or keep surviving together to unlock the Fight branch.")
      .button("Back to Skills");
    const r = await showExclusive(player, locked);
    if (!r.canceled) return openSkillsMenu(player);
    return;
  }

  const nextNeed = FIGHT_XP_THRESHOLDS[state.fight.level] ?? "MAX";
  const form = new ActionFormData()
    .title("Fight Skills")
    .body(`Combat Level: \u00A7e${state.fight.level}\u00A7r  |  XP: ${state.fight.xp}/${nextNeed}\nSkill Points Available: \u00A7a${state.fight.points}\u00A7r`);

  for (const sk of FIGHT_SKILLS) {
    const owned = hasFightSkill(state, sk.id);
    const reqMet = !sk.req || hasFightSkill(state, sk.req);
    const status = owned ? "\u00A7a[Unlocked]\u00A7r" : (reqMet && state.fight.points > 0 ? "\u00A7e[Buy: 1 pt]\u00A7r" : reqMet ? "\u00A77[Needs 1 pt]\u00A7r" : "\u00A78[Locked]\u00A7r");
    form.button(`${status} ${sk.name}`);
  }
  form.button("Back to Skills");

  const res = await showExclusive(player, form);
  if (res.canceled || res.selection === FIGHT_SKILLS.length) return openSkillsMenu(player);

  const chosen = FIGHT_SKILLS[res.selection];
  const borya = findBoryaEntity(state);
  if (hasFightSkill(state, chosen.id)) {
    player.sendMessage(`\u00A7a${chosen.name} is already unlocked: ${chosen.desc}`);
  } else if (chosen.req && !hasFightSkill(state, chosen.req)) {
    const reqName = FIGHT_SKILLS.find(s => s.id === chosen.req)?.name || chosen.req;
    player.sendMessage(`\u00A7cRequires skill: «${reqName}» first.`);
  } else if (state.fight.points <= 0) {
    player.sendMessage("\u00A7eNot enough Fight skill points! Defeat hostile mobs with Borya.");
  } else {
    state.fight.points -= 1;
    state.fight.unlocked.push(chosen.id);
    saveState();
    if (borya) {
      syncBoryaBehavior(borya, state);
      playBoryaSound(borya, "borya.skills.purr");
    }
    player.sendMessage(`\u00A7aUnlocked Fight Skill: \u00A7e${chosen.name}\u00A7a! (${chosen.desc})`);
  }
  return openFightBranch(player);
}

async function openMineBranch(player) {
  const state = getState();
  if (!state.borya.mineUnlocked) {
    const locked = new ActionFormData()
      .title("Mine Branch (Locked)")
      .body("Take Borya underground and mine ore where he can watch you! Once he learns (or asks you via [R]), the Mine branch opens.")
      .button("Back to Skills");
    const r = await showExclusive(player, locked);
    if (!r.canceled) return openSkillsMenu(player);
    return;
  }

  const nextNeed = MINE_XP_THRESHOLDS[state.mine.level] ?? "MAX";
  const form = new ActionFormData()
    .title("Mine Skills")
    .body(`Mine Level: \u00A7e${state.mine.level}\u00A7r  |  XP: ${state.mine.xp}/${nextNeed}\nSkill Points Available: \u00A7a${state.mine.points}\u00A7r`);

  for (const sk of MINE_SKILLS) {
    const owned = hasMineSkill(state, sk.id);
    const reqMet = !sk.req || hasMineSkill(state, sk.req);
    const status = owned ? "\u00A7a[Unlocked]\u00A7r" : sk.auto ? "\u00A77[Auto in mine]\u00A7r" : (reqMet && state.mine.points > 0 ? "\u00A7e[Buy: 1 pt]\u00A7r" : reqMet ? "\u00A77[Needs 1 pt]\u00A7r" : "\u00A78[Locked]\u00A7r");
    form.button(`${status} ${sk.name}`);
  }
  form.button("Back to Skills");

  const res = await showExclusive(player, form);
  if (res.canceled || res.selection === MINE_SKILLS.length) return openSkillsMenu(player);

  const chosen = MINE_SKILLS[res.selection];
  const borya = findBoryaEntity(state);
  if (hasMineSkill(state, chosen.id)) {
    player.sendMessage(`\u00A7a${chosen.name} is already unlocked: ${chosen.desc}`);
  } else if (chosen.auto) {
    player.sendMessage("\u00A7eWooden Pickaxe unlocks automatically while mining underground with Borya!");
  } else if (chosen.req && !hasMineSkill(state, chosen.req)) {
    const reqName = MINE_SKILLS.find(s => s.id === chosen.req)?.name || chosen.req;
    player.sendMessage(`\u00A7cRequires skill: «${reqName}» first.`);
  } else if (state.mine.points <= 0) {
    player.sendMessage("\u00A7eNot enough Mine skill points! Mine ores together underground.");
  } else {
    state.mine.points -= 1;
    state.mine.unlocked.push(chosen.id);
    saveState();
    if (borya) playBoryaSound(borya, "borya.skills.purr");
    player.sendMessage(`\u00A7aUnlocked Mine Skill: \u00A7e${chosen.name}\u00A7a! (${chosen.desc})`);
  }
  return openMineBranch(player);
}

async function openRecoveryMenu(player) {
  const state = getState();
  const form = new ActionFormData()
    .title("[B] Recovery & Diagnostics")
    .body("Unfreeze Borya if stuck or mark a diagnostic snapshot.")
    .button("Wake & Teleport Borya to Me\n(Same as /borya:wake)", "textures/items/ender_pearl")
    .button("Wake Borya in Place\n(Unfreeze without teleport)", "textures/items/feather")
    .button("Mark Something Odd\n(Save diagnostic world snapshot)", "textures/items/book_writable")
    .button("Back");

  const res = await showExclusive(player, form);
  if (res.canceled || res.selection === 3) return openCompanionHub(player);

  if (res.selection === 0) {
    recoverBorya(player, true);
    return;
  }
  if (res.selection === 1) {
    recoverBorya(player, false);
    return;
  }
  if (res.selection === 2) {
    const modal = new ModalFormData()
      .title("Mark Something Odd")
      .textField("What happened?", "Describe odd pathing or behavior (optional)", { defaultValue: "" });
    const mRes = await showExclusive(player, modal);
    if (mRes.canceled) return;
    const note = String(mRes.formValues?.[0] || "").trim();
    const borya = findBoryaEntity(state);
    state.marks.push({
      tick: system.currentTick,
      note,
      task: state.task,
      mode: state.mode,
      boryaPos: borya ? borya.location : state.lastKnownPos,
      playerPos: player.location,
      meters: { ...state.meters }
    });
    saveState();
    player.sendMessage(`\u00A7aMark #${state.marks.length} saved${note ? `: "${note}"` : ""}.`);
  }
}

/**
 * Phase 2 — chat menu: 12 questions Borya answers in character.
 */
export async function openChatMenu(player, borya, state) {
  state = state || getState();
  borya = borya || findBoryaEntity(state);
  if (!borya || !borya.isValid) {
    player.sendMessage("\u00A7eBorya isn't loaded nearby. Use [B] Emergency Wake / Unstuck if lost!");
    return;
  }
  const form = new ActionFormData()
    .title("Chat with Borya")
    .body("Pick a question. Borya answers in his own words.");

  for (const qa of CHAT_QA) form.button(qa.q);
  form.button("Back to Action Wheel");

  const res = await showExclusive(player, form);
  if (res.canceled) return;
  if (res.selection === CHAT_QA.length) return openActionWheel(player);

  const qa = CHAT_QA[res.selection];
  if (!qa) return;

  sayText(borya, qa.a, { cooldownKey: `chat_${res.selection}` });

  const answer = new ActionFormData()
    .title(qa.q)
    .body(`\u00A7eBorya:\u00A7r ${qa.a}`)
    .button("Ask another question")
    .button("Back to Action Wheel");

  const r2 = await showExclusive(player, answer);
  if (r2.canceled) return;
  if (r2.selection === 0) return openChatMenu(player, borya, state);
  return openActionWheel(player);
}

/**
 * Phase 2 — action menu: five things Borya can do right now.
 */
export async function openActionMenu(player, borya, state) {
  state = state || getState();
  borya = borya || findBoryaEntity(state);
  const tick = system.currentTick;
  const form = new ActionFormData()
    .title("Actions")
    .body("Pick one of five actions. Borya carries it out immediately.")
    .button("1. Come back to me", "textures/items/ender_pearl")
    .button("2. Chop wood", "textures/items/iron_axe")
    .button("3. Mine ore", "textures/items/iron_pickaxe")
    .button("4. Find food", "textures/items/beef_cooked")
    .button("5. Craft tools at a table", "textures/items/crafting_table")
    .button("Back to Action Wheel");

  const res = await showExclusive(player, form);
  if (res.canceled) return;
  if (res.selection === 5) return openActionWheel(player);

  if (!borya || !borya.isValid) {
    player.sendMessage("\u00A7eBorya isn't loaded nearby. Use [B] Emergency Wake / Unstuck if lost!");
    return;
  }

  if (!state.trustReady) {
    const line = EARLY_TRUST_REFUSALS[Math.floor(Math.random() * EARLY_TRUST_REFUSALS.length)];
    sayText(borya, line);
    return;
  }
  if (isAngry(state, tick)) {
    say(borya, "angry_refuse", { mad: true });
    return;
  }
  if (state.tired) {
    say(borya, "tired");
    player.sendMessage("\u00A7eBorya is tired and needs rest first.");
    return;
  }

  if (res.selection === 0) {
    beginOrder(state, { type: "recall", targetCount: 1, progress: 0, startedTick: tick });
    state.task = "recall";
    state.mode = "free";
    syncBoryaBehavior(borya, state);
    saveState();
    say(borya, "mcfriend.recall.done", { cooldownTicks: 300 });
    player.sendMessage("\u00A7aBorya is on his way to you!");
    return;
  }

  if (res.selection === 1) {
    if (isRaining(borya.dimension)) {
      say(borya, "wood_rain_refuse");
      player.sendMessage("\u00A7eIt's raining! Borya will wait until the rain stops.");
      return;
    }
    state.mode = "free";
    beginOrder(state, { type: "chop_wood", targetCount: 48, progress: 0, startedTick: tick, durationTicks: 1800, loot: {} });
    state.task = "chop_wood";
    syncBoryaBehavior(borya, state);
    saveState();
    say(borya, "wood_start");
    return;
  }

  if (res.selection === 2) {
    if (!state.borya.mineUnlocked) {
      player.sendMessage("\u00A7eBorya hasn't learned the Mine branch yet! Take him underground and mine ore near him.");
      return;
    }
    const pickCount = countItemInBag(borya, it => Boolean(PICKAXE_TIERS[it.typeId])) + (PICKAXE_TIERS[state.gear.mainhand] ? 1 : 0);
    if (pickCount === 0) {
      player.sendMessage("\u00A7eBorya has no pickaxe! Give him a pickaxe first.");
      return;
    }
    state.mode = "free";
    beginOrder(state, { type: "go_mining", targetCount: 24, progress: 0, startedTick: tick, durationTicks: 2400, loot: {} });
    state.task = "go_mining";
    syncBoryaBehavior(borya, state);
    saveState();
    say(borya, "mine_solo_go");
    return;
  }

  if (res.selection === 3) {
    if (isRaining(borya.dimension)) {
      say(borya, "hunger_fetch_rain");
      return;
    }
    state.mode = "free";
    beginOrder(state, { type: "find_food", targetCount: 1, progress: 0, startedTick: tick });
    state.task = "find_food";
    syncBoryaBehavior(borya, state);
    saveState();
    say(borya, "hunger_go");
    return;
  }

  if (res.selection === 4) {
    const started = runAutonomousCrafting(borya, state, (k, o) => say(borya, k, o));
    if (started) {
      state.task = "craft_item";
      saveState();
      player.sendMessage("\u00A7aBorya is heading to his workshop!");
    } else {
      player.sendMessage("\u00A7eBorya doesn't have the materials for that yet.");
    }
  }
}
