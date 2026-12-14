import {
  world,
  system,
  ItemStack,
  EntityComponentTypes,
  ItemLockMode,
  CommandPermissionLevel,
  CustomCommandStatus
} from "@minecraft/server";
import {
  getState,
  saveState,
  PLAYER_BOOK_KEY,
  BORYA_ENTITY_ID,
  BOOK_ITEM_ID,
  hasFightSkill,
  hasMineSkill,
  clampMeter,
  isAngry
} from "./state.js";
import { LANG } from "./dialogue.js";
import {
  FOOD_VALUES,
  getBoryaContainer,
  getBoryaArmorDefense,
  getBoryaAttackBonus
} from "./gear.js";
import {
  ORE_BLOCKS,
  LOG_BLOCKS,
  HOSTILE_MOBS,
  FIGHT_XP_WEIGHTS,
  NO_FIGHT_XP,
  PASSIVE_PREY,
  findBoryaEntity,
  ensureBoryaSpawned,
  say,
  sayText,
  playBoryaSound,
  syncBoryaBehavior,
  awardFightXp,
  awardMineXp,
  feedBoryaFromBag,
  tickBoryaFast,
  tickBoryaMove,
  tickBoryaSlow,
  recoverBorya,
  setCachedWeather,
  applyKnockback,
  dist,
  noteEyeAnger,
  noteEyeSlit,
  noteEyeCurious,
  noteEyeHappy,
  noteEyeBreak,
  beginOrder
} from "./ai.js";
import {
  openCompanionHub,
  openActionWheel,
  openBoryaWindow,
  openSkillsMenu,
  openChatMenu,
  openActionMenu
} from "./ui.js";

function lockCompanionBook(stack) {
  try { stack.keepOnDeath = true; } catch {}
  try {
    if (ItemLockMode && ItemLockMode.inventory !== undefined) {
      stack.lockMode = ItemLockMode.inventory;
    }
  } catch {}
  return stack;
}

function addCompanionBookToInventory(player) {
  try {
    const inv = player.getComponent(EntityComponentTypes.Inventory)?.container;
    if (!inv) return false;
    const leftover = inv.addItem(lockCompanionBook(new ItemStack(BOOK_ITEM_ID, 1)));
    return !leftover;
  } catch {
    return false;
  }
}

function enforceCompanionBook(player) {
  if (!player || !player.isValid) return;
  let found = false;
  try {
    const inv = player.getComponent(EntityComponentTypes.Inventory)?.container;
    if (inv) {
      for (let i = 0; i < inv.size; i++) {
        const it = inv.getItem(i);
        if (it && it.typeId === BOOK_ITEM_ID) {
          lockCompanionBook(it);
          try { inv.setItem(i, it); } catch {}
          found = true;
          break;
        }
      }
    }
  } catch {}
  if (!found) addCompanionBookToInventory(player);
  player.setDynamicProperty(PLAYER_BOOK_KEY, true);

  try {
    const drops = player.dimension.getEntities({
      type: "minecraft:item",
      location: player.location,
      maxDistance: 24
    });
    for (const ent of drops) {
      if (!ent.isValid || ent.hasTag("borya_book_keep")) continue;
      let stack;
      try {
        stack = ent.getComponent(EntityComponentTypes.Item)?.itemStack;
      } catch {}
      if (stack?.typeId === BOOK_ITEM_ID) {
        try { ent.remove(); } catch {}
      }
    }
  } catch {}
}

function giveCompanionBook(player, force = false) {
  if (!player || !player.isValid) return;
  enforceCompanionBook(player);
  if (force) {
    player.sendMessage("\u00A7aReceived \u00A7eBorya's Guide & Controls\u00A7a! Use it anytime for touch menus.");
  }
}

function handleCommandAction(player, action) {
  if (!player || !player.isValid) return;
  const act = (action || "menu").toLowerCase();
  if (act === "wake") return recoverBorya(player, true);
  if (act === "book") return giveCompanionBook(player, true);
  if (act === "wheel") return openActionWheel(player);
  if (act === "window") return openBoryaWindow(player);
  if (act === "skills") return openSkillsMenu(player);
  if (act === "home") {
    const state = getState();
    const borya = findBoryaEntity(state);
    if (!state.homePos && !state.bedPos) {
      player.sendMessage("\u00A7eNo home or bed assigned for Borya yet.");
      return;
    }
    if (borya) {
      beginOrder(state, { type: "go_home", targetCount: 1, progress: 0, startedTick: system.currentTick });
      state.task = "go_home";
      saveState();
      say(borya, "go_home");
    }
    return;
  }
  if (act === "recall" || act === "come") {
    const state = getState();
    const borya = findBoryaEntity(state);
    if (!borya || !borya.isValid) {
      player.sendMessage("\u00A7eBorya isn't loaded nearby. Use [B] Emergency Wake / Unstuck if lost!");
      return;
    }
    if (borya.dimension.id !== player.dimension.id) {
      player.sendMessage("\u00A7eBorya is in another dimension right now.");
      return;
    }
    beginOrder(state, { type: "recall", targetCount: 1, progress: 0, startedTick: system.currentTick });
    state.task = "recall";
    state.mode = "free";
    syncBoryaBehavior(borya, state);
    saveState();
    say(borya, "mcfriend.recall.done", { cooldownTicks: 200 });
    player.sendMessage("\u00A7aBorya is on his way to you!");
    return;
  }
  if (act === "chat" || act === "talk") return openChatMenu(player);
  if (act === "actions" || act === "action") return openActionMenu(player);
  if (act === "afk") return openCompanionHub(player);
  return openCompanionHub(player);
}

// 1. Register native Bedrock custom slash commands (/borya:wake, /borya:book, etc.)
try {
  system.beforeEvents.startup.subscribe((init) => {
    const reg = init?.customCommandRegistry;
    if (!reg) return;
    const perm = CommandPermissionLevel?.Any ?? 0;
    const defs = [
      { name: "borya:wake", desc: "Emergency wake and teleport Borya safely if stuck", action: "wake" },
      { name: "borya:book", desc: "Re-obtain Borya's Guide & Controls mobile menu book", action: "book" },
      { name: "borya:menu", desc: "Open Borya's Mobile Controls Hub", action: "menu" },
      { name: "borya:window", desc: "Open [H] Borya's Window", action: "window" },
      { name: "borya:skills", desc: "Open [K] Borya's Skills", action: "skills" },
      { name: "borya:home", desc: "Send Borya back to his assigned home/bed", action: "home" },
      { name: "borya:recall", desc: "Call Borya to your side", action: "recall" },
      { name: "borya:chat", desc: "Open Borya's chat / quick questions", action: "chat" },
      { name: "borya:actions", desc: "Open Borya's action wheel", action: "actions" }
    ];
    for (const d of defs) {
      reg.registerCommand(
        {
          name: d.name,
          description: d.desc,
          permissionLevel: perm,
          cheatsRequired: false
        },
        (origin) => {
          const player = origin?.sourceEntity ?? origin?.initiator;
          if (!player || player.typeId !== "minecraft:player") {
            return {
              status: CustomCommandStatus?.Failure ?? 1,
              message: "Run this command as a player."
            };
          }
          system.run(() => handleCommandAction(player, d.action));
          return { status: CustomCommandStatus?.Success ?? 0 };
        }
      );
    }
  });
} catch {}

// 2. Scriptevent handler (/scriptevent borya:wake, /function borya/wake)
system.afterEvents.scriptEventReceive.subscribe((ev) => {
  if (!ev.id.startsWith("borya:")) return;
  const action = ev.id.slice("borya:".length);
  const player = ev.sourceEntity?.typeId === "minecraft:player"
    ? ev.sourceEntity
    : world.getAllPlayers()[0];
  if (player) {
    system.run(() => handleCommandAction(player, action));
  }
});

// 3. Optional chat fallback (!borya wake, !borya book, borya wake)
try {
  world.beforeEvents?.chatSend?.subscribe((ev) => {
    const msg = (ev.message || "").trim().toLowerCase();
    const m = msg.match(/^[!/]?borya(?:\s+(wake|book|menu|window|skills|home|recall|come|chat|talk|actions|action|afk))?$/);
    if (!m) return;
    ev.cancel = true;
    const player = ev.sender;
    const action = m[1] || "menu";
    system.run(() => handleCommandAction(player, action));
  });
} catch {}

// 4. Player spawn: give guide book & spawn Borya automatically
world.afterEvents.playerSpawn.subscribe((ev) => {
  const player = ev.player;
  if (!player || !player.isValid) return;
  system.runTimeout(() => {
    if (!player.isValid) return;
    giveCompanionBook(player, false);
    ensureBoryaSpawned(player);
  }, 20);
});

// 5. Using Borya's Guide & Controls book opens mobile hub
world.afterEvents.itemUse.subscribe((ev) => {
  try {
    const st = getState();
    const b = findBoryaEntity(st);
    const pl = ev.source;
    if (b && pl && pl.isValid && pl.dimension.id === b.dimension.id && dist(b.location, pl.location) <= 6) {
      noteEyeCurious(st, 40);
    }
    if (b && pl && pl.isValid && pl.dimension.id === b.dimension.id && dist(b.location, pl.location) <= 32) {
      rebindOwner(pl);
    }
  } catch {}
  if (ev.itemStack?.typeId !== BOOK_ITEM_ID) return;
  const player = ev.source;
  if (player && player.typeId === "minecraft:player") {
    system.run(() => openCompanionHub(player));
  }
});

// Keep the guide book in the player's inventory even if it is dropped.
system.runInterval(() => {
  for (const player of world.getAllPlayers()) enforceCompanionBook(player);
}, 40);

// 6. Tap on Borya: hand him food if you are holding some, otherwise open the
// [R] Action Wheel (or [H] Window when sneaking).
/**
 * Re-binds the owner to a real player. Called from every nearby interaction
 * (tap, block break, item use) so a stale bot owner is replaced without the
 * player having to know to tap Borya.
 */
function rebindOwner(player) {
  if (!player || !player.isValid) return false;
  const state = getState();
  if (state.ownerId === player.id && state.ownerName === player.name) return false;
  state.ownerId = player.id;
  state.ownerName = player.name;
  saveState();
  return true;
}

world.afterEvents.playerInteractWithEntity.subscribe((ev) => {
  if (ev.target?.typeId !== BORYA_ENTITY_ID) return;
  const player = ev.player;
  if (!player || !player.isValid) return;
  const state = getState();
  const borya = findBoryaEntity(state);
  // Whoever taps Borya becomes the owner: a stale ownerId would otherwise
  // make her follow a disconnected or bot player.
  rebindOwner(player);
  try { noteEyeHappy(state, 60); } catch {}

  // Hand-over path: food in hand and not sneaking feeds Borya right now.
  let held = ev.itemStack;
  if (!held) {
    try {
      const eq = player.getComponent(EntityComponentTypes.Equippable);
      held = eq?.getEquipment("Mainhand");
    } catch {}
  }
  const foodValue = held ? FOOD_VALUES[held.typeId] : 0;
  if (foodValue && !player.isSneaking && borya && borya.isValid) {
    // Take exactly one item out of the player's hand.
    try {
      const eq = player.getComponent(EntityComponentTypes.Equippable);
      const stack = eq?.getEquipment("Mainhand");
      if (stack && stack.typeId === held.typeId) {
        if (stack.amount <= 1) eq.setEquipment("Mainhand", undefined);
        else { stack.amount -= 1; eq.setEquipment("Mainhand", stack); }
      }
    } catch {}
    // At most 2 when starving, 1 otherwise, so a full stack is not eaten at once.
    const bites = state.meters.hunger < 4 ? 2 : 1;
    for (let i = 0; i < bites; i++) {
      state.meters.hunger = clampMeter(state.meters.hunger + foodValue);
      try {
        const hp = borya.getComponent(EntityComponentTypes.Health);
        if (hp) hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + foodValue));
      } catch {}
    }
    playBoryaSound(borya, "minecraft:random.eat");
    say(borya, "hunger_thanks", { cooldownTicks: 20 });
    state.meters.relationship = clampMeter(state.meters.relationship + 0.25);
    try { borya.dimension.spawnParticle("minecraft:heart_particle", borya.location); } catch {}
    saveState();
    return;
  }

  system.run(() => {
    if (player.isSneaking) openBoryaWindow(player);
    else openActionWheel(player);
  });
});


world.afterEvents.playerPlaceBlock.subscribe((ev) => {
  const state = getState();
  if (state.leftForever) return;
  const player = ev.player;
  const borya = findBoryaEntity(state);
  if (!borya || borya.dimension.id !== player.dimension.id) return;
  if (dist(borya.location, ev.block.location) <= 6) {
    try { noteEyeCurious(state, 40); } catch {}
  }
});

// 7. Observe player survival & ore mining
world.afterEvents.playerBreakBlock.subscribe((ev) => {
  const state = getState();
  if (state.leftForever) return;
  const player = ev.player;
  const borya = findBoryaEntity(state);
  if (!borya || borya.dimension.id !== player.dimension.id) return;
  const d = dist(borya.location, ev.block.location);
  if (d > 20) return;
  if (d <= 32) rebindOwner(player);
  if (d <= 6) {
    try { noteEyeCurious(state, 40); } catch {}
  }

  const id = ev.brokenBlockPermutation?.type?.id || "";
  if (LOG_BLOCKS.has(id) || id.includes("stone") || id.includes("planks") || id.includes("cobble")) {
    state.trustActions += 1;
    state.borya.playTicks += 40;
  }

  if (ORE_BLOCKS[id] && d <= 14) {
    state.trustActions += 1;
    if (!state.borya.mineUnlocked) {
      state.borya.mineUnlocked = true;
      if (!hasMineSkill(state, "pick_1")) state.mine.unlocked.push("pick_1");
      state.borya.points += 1;
      playBoryaSound(borya, "borya.skills.riser");
      say(borya, "mine_pickaxe_learned", { cooldownTicks: 20 });
      player.sendMessage("\u00A7a" + (LANG["mcfriend.mine.learned"] || "Borya has learned to use a pickaxe") + " (Mine branch unlocked in [K] Skills!)");
    } else if (!hasMineSkill(state, "pick_1")) {
      state.mine.unlocked.push("pick_1");
    }
    // Java MineProgress "к3": +1 only while the iron pickaxe is not unlocked.
    if (!hasMineSkill(state, "pick_3")) awardMineXp(borya, state, 1);
  }
  saveState();
});

// 8. Beg for a bite when player finishes eating nearby
world.afterEvents.itemCompleteUse.subscribe((ev) => {
  if (ev.source?.typeId !== "minecraft:player") return;
  if (!FOOD_VALUES[ev.itemStack?.typeId]) return;
  const state = getState();
  const borya = findBoryaEntity(state);
  if (!borya || borya.dimension.id !== ev.source.dimension.id) return;
  if (dist(borya.location, ev.source.location) <= 8 && state.meters.hunger < 9.0) {
    say(borya, "hunger_you_eat", { cooldownTicks: 600 });
  }
});

// 9. Weather tracking
world.afterEvents.weatherChange.subscribe((ev) => {
  setCachedWeather(ev.newWeather);
});

// 10. Combat tactics, armor mitigation, & fatal faint protection
world.afterEvents.entityHurt.subscribe((ev) => {
  const state = getState();
  const borya = findBoryaEntity(state);
  if (!borya) return;

  const damager = ev.damageSource?.damagingEntity;
  const hurt = ev.hurtEntity;

  // Borya attacking
  if (damager && damager.id === borya.id && hurt && hurt.isValid) {
    state.meters.energy = clampMeter(state.meters.energy - 0.05);
    const weaponDmg = getBoryaAttackBonus(state);
    let extra = Math.max(0, weaponDmg - 4);

    // Critical Leap
    if (hasFightSkill(state, "jump_crit") && Math.random() < 0.35) {
      extra += 3;
      try {
        applyKnockback(borya, 0, 0, 0, 0.28);
        borya.dimension.spawnParticle("minecraft:critical_hit_emitter", {
          x: hurt.location.x,
          y: hurt.location.y + 1.0,
          z: hurt.location.z
        });
      } catch {}
    }

    if (extra > 0) {
      try { hurt.applyDamage(extra); } catch {}
    }

    // Sweeping Strike
    if (hasFightSkill(state, "sweep")) {
      try {
        const nearby = borya.dimension.getEntities({ location: hurt.location, maxDistance: 3.0 });
        for (const mob of nearby) {
          if (mob.id !== hurt.id && mob.id !== borya.id && HOSTILE_MOBS.has(mob.typeId)) {
            mob.applyDamage(Math.max(2, Math.floor(weaponDmg * 0.5)));
          }
        }
      } catch {}
    }

    // Creeper hit-and-backstep tactic
    if (hurt.typeId === "minecraft:creeper" && hasFightSkill(state, "creeper")) {
      const dx = borya.location.x - hurt.location.x;
      const dz = borya.location.z - hurt.location.z;
      const d = Math.max(0.5, Math.sqrt(dx * dx + dz * dz));
      try {
        applyKnockback(hurt, -dx, -dz, 0.45, 0.15);
        applyKnockback(borya, dx, dz, 0.35, 0.12);
        say(borya, "fight_creeper_hop", { cooldownTicks: 240 });
      } catch {}
    }
    saveState();
    return;
  }

  // Borya taking damage
  if (hurt && hurt.id === borya.id) {
    try { if (ev.damageSource?.damagingEntity?.typeId === "minecraft:player") noteEyeSlit(state, 60); } catch {}
    const cause = ev.damageSource?.cause;
    try { borya.dimension.playSound("borya.hurt", borya.location, { volume: 0.8, pitch: 1.0 }); } catch {}
    if (cause === "projectile") {
      if (hasFightSkill(state, "shield")) {
        say(borya, "fight_shield_arrow", { cooldownTicks: 200 });
        try { borya.addEffect("resistance", 40, { amplifier: 2, showParticles: false }); } catch {}
      } else if (hasFightSkill(state, "skeletons")) {
        say(borya, "fight_dodge", { cooldownTicks: 200 });
        try { borya.addEffect("speed", 60, { amplifier: 1, showParticles: false }); } catch {}
      }
    }

    // Armor mitigation & fatal faint safety
    try {
      const hp = borya.getComponent(EntityComponentTypes.Health);
      if (hp) {
        const armorDef = getBoryaArmorDefense(state);
        if (armorDef > 0 && ev.damage > 0) {
          const mitigated = ev.damage * Math.min(0.6, armorDef * 0.03);
          hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + mitigated));
        }
        if (hp.currentValue <= 2.0 && cause !== "void" && !state.fainted) {
          hp.setCurrentValue(4.0);
          state.fainted = true;
          state.sleeping = false;
          state.activeOrder = null;
          state.task = "faint";
          state.faintStartTick = 0;
          syncBoryaBehavior(borya, state);
          say(borya, "faint_fall", { mad: true, cooldownTicks: 100 });
        }
      }
    } catch {}
    saveState();
  }
});

// 11. Fight XP & Meat-theft tracking on entity death
world.afterEvents.entityDie.subscribe((ev) => {
  const state = getState();
  const borya = findBoryaEntity(state);
  if (!borya) return;

  const dead = ev.deadEntity;
  if (!dead || dead.dimension.id !== borya.dimension.id) return;
  if (dead.id === borya.id) {
    try { dead.dimension.playSound("borya.die", dead.location, { volume: 1.0, pitch: 1.0 }); } catch {}
    return;
  }
  const d = dist(borya.location, dead.location);

  if (HOSTILE_MOBS.has(dead.typeId) && d <= 16 && ev.damageSource?.damagingEntity?.id === borya.id) {
    try { noteEyeHappy(state, 80); } catch {}
    state.trustActions += 1;
    if (state.borya.fightUnlocked) {
      const weight = NO_FIGHT_XP.has(dead.typeId) ? 0 : (FIGHT_XP_WEIGHTS[dead.typeId] ?? 50);
      if (weight > 0) awardFightXp(borya, state, weight);
    } else if (state.trustReady) {
      state.borya.fightUnlocked = true;
      syncBoryaBehavior(borya, state);
      playBoryaSound(borya, "borya.skills.riser");
      sayText(borya, "Borya learned Combat from fighting beside you! Open [K] Skills -> Fight.");
    }
    saveState();
  }

  if (PASSIVE_PREY.has(dead.typeId) && ev.damageSource?.damagingEntity?.id === borya.id) {
    state.lastHuntedPos = { ...dead.location };
    state.lastHuntedTick = system.currentTick;
    saveState();
  }
});

// 12. Periodic AI Loops & Bow Ranged Support
let bowCooldownTick = 0;

system.runInterval(() => {
  const tick = system.currentTick;
  tickBoryaFast(tick);

  // Ranged Bow skill support + Meat Theft detection
  const state = getState();
  const borya = findBoryaEntity(state);
  if (!borya || !borya.isValid || state.fainted || state.sleeping) return;

  // Bow attack if unlocked & holding bow
  if (state.borya.fightUnlocked && hasFightSkill(state, "bow") && state.gear.mainhand === "minecraft:bow" && tick >= bowCooldownTick && !isAngry(state, tick)) {
    try {
      const mobs = borya.dimension.getEntities({ location: borya.location, maxDistance: 14 });
      const target = mobs.find(m => m.isValid && HOSTILE_MOBS.has(m.typeId) && dist(m.location, borya.location) >= 5);
      if (target) {
        const container = getBoryaContainer(borya);
        let arrowSlot = -1;
        if (container) {
          for (let i = 0; i < container.size; i++) {
            const it = container.getItem(i);
            if (it && it.typeId === "minecraft:arrow") { arrowSlot = i; break; }
          }
        }
        if (arrowSlot !== -1) {
          const arrowItem = container.getItem(arrowSlot);
          if (arrowItem.amount <= 1) container.setItem(arrowSlot, undefined);
          else {
            arrowItem.amount -= 1;
            container.setItem(arrowSlot, arrowItem);
          }
          const spawnAt = {
            x: borya.location.x,
            y: borya.location.y + 1.4,
            z: borya.location.z
          };
          const dx = target.location.x - spawnAt.x;
          const dy = (target.location.y + 1.0) - spawnAt.y;
          const dz = target.location.z - spawnAt.z;
          const len = Math.max(0.1, Math.sqrt(dx * dx + dy * dy + dz * dz));
          const arrow = borya.dimension.spawnEntity("minecraft:arrow", spawnAt);
          arrow.applyImpulse({ x: (dx / len) * 2.1, y: (dy / len) * 2.1 + 0.15, z: (dz / len) * 2.1 });
          playBoryaSound(borya, "random.bow");
          bowCooldownTick = tick + 50;
        } else {
          say(borya, "fight_arrows_out", { cooldownTicks: 600 });
        }
      }
    } catch {}
  }

  // Detect if player picked up meat Borya hunted right in front of him
  if (state.lastHuntedPos && tick - state.lastHuntedTick > 10 && tick - state.lastHuntedTick < 120) {
    try {
      const meatLeft = borya.dimension.getEntities({
        type: "minecraft:item",
        location: state.lastHuntedPos,
        maxDistance: 4.0
      });
      if (meatLeft.length === 0) {
        const players = world.getAllPlayers();
        const thief = players.find(p => p.dimension.id === borya.dimension.id && dist(p.location, state.lastHuntedPos) < 4.5);
        if (thief) {
          state.lastHuntedPos = null;
          state.meatStolen = true;
          try { noteEyeAnger(state, 600); } catch {}
          state.meters.relationship = clampMeter(state.meters.relationship - 2.0);
          state.angryUntilTick = tick + 1200;
          syncBoryaBehavior(borya, state);
          say(borya, "hit_back", { mad: true, cooldownTicks: 80 });
          saveState();
        }
      }
    } catch {}
  }
}, 10);

system.runInterval(() => {
  tickBoryaSlow(system.currentTick);
}, 20);

// Smooth 1-tick locomotion: commands, follow catch-up, and bed walking.
// Without this loop Borya only used native pathing, which made commands crawl
// and left him stuck on one-block ledges.
system.runInterval(() => {
  tickBoryaMove(system.currentTick);
}, 1);
