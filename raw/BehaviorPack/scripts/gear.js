import { ItemStack, EquipmentSlot, EntityComponentTypes, world, system } from "@minecraft/server";
import {
  BOOK_ITEM_ID,
  getSwordTierLimit,
  getArmorTierLimit,
  getPickaxeTierLimit,
  getToolTierLimit,
  hasFightSkill,
  saveState
} from "./state.js";

// Tier scale: 1=Wood, 2=Stone/Gold, 3=Iron, 4=Diamond, 5=Netherite
export const SWORD_TIERS = {
  "minecraft:wooden_sword": { tier: 1, tag: "деревянный", damage: 4 },
  "minecraft:stone_sword": { tier: 2, tag: "каменный", damage: 5 },
  "minecraft:golden_sword": { tier: 3, tag: "золотой", damage: 4 },
  "minecraft:iron_sword": { tier: 3, tag: "железный", damage: 6 },
  "minecraft:diamond_sword": { tier: 4, tag: "алмазный", damage: 7 },
  "minecraft:netherite_sword": { tier: 5, tag: "незеритовый", damage: 8 }
};

export const PICKAXE_TIERS = {
  "minecraft:wooden_pickaxe": { tier: 1, name: "Wooden Pickaxe" },
  "minecraft:stone_pickaxe": { tier: 2, name: "Stone Pickaxe" },
  "minecraft:golden_pickaxe": { tier: 2, name: "Gold Pickaxe" },
  "minecraft:iron_pickaxe": { tier: 3, name: "Iron Pickaxe" },
  "minecraft:diamond_pickaxe": { tier: 4, name: "Diamond Pickaxe" },
  "minecraft:netherite_pickaxe": { tier: 5, name: "Netherite Pickaxe" }
};

export const AXE_TIERS = {
  "minecraft:wooden_axe": 1,
  "minecraft:stone_axe": 2,
  "minecraft:golden_axe": 2,
  "minecraft:iron_axe": 3,
  "minecraft:diamond_axe": 4,
  "minecraft:netherite_axe": 5
};

export const SHOVEL_TIERS = {
  "minecraft:wooden_shovel": 1,
  "minecraft:stone_shovel": 2,
  "minecraft:golden_shovel": 2,
  "minecraft:iron_shovel": 3,
  "minecraft:diamond_shovel": 4,
  "minecraft:netherite_shovel": 5
};

export const HOE_TIERS = {
  "minecraft:wooden_hoe": 1,
  "minecraft:stone_hoe": 2,
  "minecraft:golden_hoe": 2,
  "minecraft:iron_hoe": 3,
  "minecraft:diamond_hoe": 4,
  "minecraft:netherite_hoe": 5
};

export const ARMOR_ITEMS = {
  "minecraft:leather_helmet": { slot: EquipmentSlot.Head, tier: 1, tag: "кожаная", def: 1 },
  "minecraft:leather_chestplate": { slot: EquipmentSlot.Chest, tier: 1, tag: "кожаная", def: 3 },
  "minecraft:leather_leggings": { slot: EquipmentSlot.Legs, tier: 1, tag: "кожаная", def: 2 },
  "minecraft:leather_boots": { slot: EquipmentSlot.Feet, tier: 1, tag: "кожаная", def: 1 },

  "minecraft:chainmail_helmet": { slot: EquipmentSlot.Head, tier: 1, tag: "кольчужная", def: 2 },
  "minecraft:chainmail_chestplate": { slot: EquipmentSlot.Chest, tier: 1, tag: "кольчужная", def: 5 },
  "minecraft:chainmail_leggings": { slot: EquipmentSlot.Legs, tier: 1, tag: "кольчужная", def: 4 },
  "minecraft:chainmail_boots": { slot: EquipmentSlot.Feet, tier: 1, tag: "кольчужная", def: 1 },

  "minecraft:golden_helmet": { slot: EquipmentSlot.Head, tier: 2, tag: "золотая", def: 2 },
  "minecraft:golden_chestplate": { slot: EquipmentSlot.Chest, tier: 2, tag: "золотая", def: 5 },
  "minecraft:golden_leggings": { slot: EquipmentSlot.Legs, tier: 2, tag: "золотая", def: 3 },
  "minecraft:golden_boots": { slot: EquipmentSlot.Feet, tier: 2, tag: "золотая", def: 1 },

  "minecraft:iron_helmet": { slot: EquipmentSlot.Head, tier: 2, tag: "железная", def: 2 },
  "minecraft:iron_chestplate": { slot: EquipmentSlot.Chest, tier: 2, tag: "железная", def: 6 },
  "minecraft:iron_leggings": { slot: EquipmentSlot.Legs, tier: 2, tag: "железная", def: 5 },
  "minecraft:iron_boots": { slot: EquipmentSlot.Feet, tier: 2, tag: "железная", def: 2 },

  "minecraft:diamond_helmet": { slot: EquipmentSlot.Head, tier: 3, tag: "алмазная", def: 3 },
  "minecraft:diamond_chestplate": { slot: EquipmentSlot.Chest, tier: 3, tag: "алмазная", def: 8 },
  "minecraft:diamond_leggings": { slot: EquipmentSlot.Legs, tier: 3, tag: "алмазная", def: 6 },
  "minecraft:diamond_boots": { slot: EquipmentSlot.Feet, tier: 3, tag: "алмазная", def: 3 },

  "minecraft:netherite_helmet": { slot: EquipmentSlot.Head, tier: 4, tag: "незеритовая", def: 3 },
  "minecraft:netherite_chestplate": { slot: EquipmentSlot.Chest, tier: 4, tag: "незеритовая", def: 8 },
  "minecraft:netherite_leggings": { slot: EquipmentSlot.Legs, tier: 4, tag: "незеритовая", def: 6 },
  "minecraft:netherite_boots": { slot: EquipmentSlot.Feet, tier: 4, tag: "незеритовая", def: 3 }
};

export const FOOD_VALUES = {
  "minecraft:cooked_beef": 4.0,
  "minecraft:cooked_porkchop": 4.0,
  "minecraft:cooked_mutton": 3.0,
  "minecraft:cooked_chicken": 3.0,
  "minecraft:cooked_salmon": 3.0,
  "minecraft:cooked_cod": 2.5,
  "minecraft:cooked_rabbit": 2.5,
  "minecraft:baked_potato": 2.5,
  "minecraft:bread": 2.5,
  "minecraft:golden_carrot": 3.5,
  "minecraft:golden_apple": 3.0,
  "minecraft:enchanted_golden_apple": 4.0,
  "minecraft:apple": 2.0,
  "minecraft:carrot": 1.5,
  "minecraft:sweet_berries": 1.0,
  "minecraft:glow_berries": 1.0,
  "minecraft:melon_slice": 1.0,
  "minecraft:beef": 1.5,
  "minecraft:porkchop": 1.5,
  "minecraft:mutton": 1.2,
  "minecraft:chicken": 1.2,
  "minecraft:rabbit": 1.5,
  "minecraft:cod": 1.2,
  "minecraft:salmon": 1.2,
  "minecraft:pumpkin_pie": 4.0,
  "minecraft:cookie": 1.0
};

export const ORE_ITEMS = new Set([
  "minecraft:coal",
  "minecraft:raw_iron",
  "minecraft:raw_copper",
  "minecraft:raw_gold",
  "minecraft:iron_ingot",
  "minecraft:gold_ingot",
  "minecraft:copper_ingot",
  "minecraft:diamond",
  "minecraft:emerald",
  "minecraft:lapis_lazuli",
  "minecraft:redstone",
  "minecraft:quartz",
  "minecraft:amethyst_shard",
  "minecraft:ancient_debris"
]);

export const BUILDING_BLOCKS = new Set([
  "minecraft:cobblestone",
  "minecraft:cobbled_deepslate",
  "minecraft:dirt",
  "minecraft:stone",
  "minecraft:oak_planks",
  "minecraft:spruce_planks",
  "minecraft:birch_planks",
  "minecraft:sandstone",
  "minecraft:netherrack"
]);

export const LOG_ITEMS = new Set([
  "minecraft:oak_log",
  "minecraft:spruce_log",
  "minecraft:birch_log",
  "minecraft:jungle_log",
  "minecraft:acacia_log",
  "minecraft:dark_oak_log",
  "minecraft:mangrove_log",
  "minecraft:cherry_log",
  "minecraft:pale_oak_log"
]);

export function formatItemName(typeId) {
  if (!typeId) return "None";
  return typeId
    .replace(/^minecraft:/, "")
    .replace(/^borya:/, "")
    .split("_")
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/**
 * Checks whether Borya can accept and use the given item according to his unlocked skills.
 * Returns { allowed, category, reasonKey, tag, langKey }
 */
export function evaluateItemPermission(state, typeId) {
  if (!typeId) return { allowed: false, category: "unknown" };

  if (typeId === BOOK_ITEM_ID) {
    return { allowed: false, category: "book", reasonKey: "book_keep" };
  }

  if (SWORD_TIERS[typeId]) {
    const info = SWORD_TIERS[typeId];
    const limit = getSwordTierLimit(state);
    if (!state.borya.fightUnlocked || limit < info.tier) {
      return {
        allowed: false,
        category: "sword",
        reasonKey: "fight_gear_too_good",
        tag: info.tag,
        langKey: "mcfriend.gear.no_sword"
      };
    }
    return { allowed: true, category: "sword", slot: EquipmentSlot.Mainhand };
  }

  if (PICKAXE_TIERS[typeId]) {
    const info = PICKAXE_TIERS[typeId];
    const limit = getPickaxeTierLimit(state);
    if (!state.borya.mineUnlocked) {
      return {
        allowed: false,
        category: "pickaxe",
        reasonKey: "mine_pickaxe_ask",
        vars: { pickaxe: info.name },
        langKey: "mcfriend.gear.no_pickaxe_branch"
      };
    }
    if (limit < info.tier) {
      return {
        allowed: false,
        category: "pickaxe",
        reasonKey: "gift_pickaxe_too_good",
        vars: { pickaxe: info.name },
        langKey: limit === 0 ? "mcfriend.gear.no_pickaxe_learn" : "mcfriend.gear.no_pickaxe"
      };
    }
    return { allowed: true, category: "pickaxe", slot: EquipmentSlot.Mainhand };
  }

  if (AXE_TIERS[typeId]) {
    const tier = AXE_TIERS[typeId];
    if (getToolTierLimit(state) < tier) {
      return {
        allowed: false,
        category: "axe",
        reasonKey: "gift_axe_too_good",
        langKey: "mcfriend.gear.no_axe"
      };
    }
    return { allowed: true, category: "axe", slot: EquipmentSlot.Mainhand };
  }

  if (SHOVEL_TIERS[typeId]) {
    const tier = SHOVEL_TIERS[typeId];
    if (getToolTierLimit(state) < tier) {
      return {
        allowed: false,
        category: "shovel",
        reasonKey: "gift_shovel_too_good",
        langKey: "mcfriend.gear.no_shovel"
      };
    }
    return { allowed: true, category: "shovel", slot: EquipmentSlot.Mainhand };
  }

  if (HOE_TIERS[typeId]) {
    const tier = HOE_TIERS[typeId];
    if (getToolTierLimit(state) < tier) {
      return {
        allowed: false,
        category: "hoe",
        reasonKey: "gift_hoe_too_good",
        langKey: "mcfriend.gear.no_hoe"
      };
    }
    return { allowed: true, category: "hoe", slot: EquipmentSlot.Mainhand };
  }

  if (ARMOR_ITEMS[typeId]) {
    const info = ARMOR_ITEMS[typeId];
    const limit = getArmorTierLimit(state);
    if (!state.borya.fightUnlocked || limit < info.tier) {
      return {
        allowed: false,
        category: "armor",
        reasonKey: "fight_gear_too_good",
        tag: info.tag,
        langKey: "mcfriend.gear.no_armor"
      };
    }
    return { allowed: true, category: "armor", slot: info.slot };
  }

  if (typeId === "minecraft:bow") {
    if (!state.borya.fightUnlocked || !hasFightSkill(state, "bow")) {
      return {
        allowed: false,
        category: "bow",
        reasonKey: "fight_gear_too_good",
        tag: "лук",
        langKey: "mcfriend.gear.no_bow"
      };
    }
    return { allowed: true, category: "bow", slot: EquipmentSlot.Mainhand };
  }

  if (typeId === "minecraft:shield") {
    if (!state.borya.fightUnlocked || !hasFightSkill(state, "shield")) {
      return {
        allowed: false,
        category: "shield",
        reasonKey: "fight_gear_too_good",
        tag: "щит",
        langKey: "mcfriend.gear.no_shield"
      };
    }
    return { allowed: true, category: "shield", slot: EquipmentSlot.Offhand };
  }

  if (FOOD_VALUES[typeId]) return { allowed: true, category: "food" };
  if (ORE_ITEMS.has(typeId)) return { allowed: true, category: "ore" };
  if (LOG_ITEMS.has(typeId) || BUILDING_BLOCKS.has(typeId) || typeId === "minecraft:arrow" || typeId === "minecraft:torch" || typeId === "minecraft:coal" || typeId === "minecraft:stick") {
    return { allowed: true, category: "supply" };
  }

  // General gifts/valuables (accept if useful, otherwise still allow stowing in bag)
  return { allowed: true, category: "gift" };
}

export function getBoryaContainer(borya) {
  try {
    const inv = borya?.getComponent(EntityComponentTypes.Inventory);
    return inv?.container || null;
  } catch {
    return null;
  }
}

export function syncEquipmentVisual(borya, state) {
  if (!borya || !borya.isValid) return;
  const equip = (() => {
    try { return borya.getComponent(EntityComponentTypes.Equippable); } catch { return null; }
  })();

  const slotMap = [
    ["mainhand", EquipmentSlot.Mainhand, "slot.weapon.mainhand"],
    ["offhand", EquipmentSlot.Offhand, "slot.weapon.offhand"],
    ["head", EquipmentSlot.Head, "slot.armor.head"],
    ["chest", EquipmentSlot.Chest, "slot.armor.chest"],
    ["legs", EquipmentSlot.Legs, "slot.armor.legs"],
    ["feet", EquipmentSlot.Feet, "slot.armor.feet"]
  ];

  for (const [key, eqSlot, cmdSlot] of slotMap) {
    const itemId = state.gear[key];
    let equipped = false;
    if (equip) {
      try {
        equipped = equip.setEquipment(eqSlot, itemId ? new ItemStack(itemId, 1) : undefined);
      } catch {
        equipped = false;
      }
    }
    if (!equipped) {
      try {
        if (itemId) borya.runCommand(`replaceitem entity @s ${cmdSlot} 0 ${itemId} 1`);
        else borya.runCommand(`replaceitem entity @s ${cmdSlot} 0 air 0`);
      } catch {}
    }
  }

  // Client-side holding pose (the right arm holds the item forward).
  try {
    borya.setProperty("borya:holding", Boolean(state.gear.mainhand));
  } catch {}
}

export function countItemInBag(borya, predicate) {
  const container = getBoryaContainer(borya);
  if (!container) return 0;
  let total = 0;
  for (let i = 0; i < container.size; i++) {
    const item = container.getItem(i);
    if (item && predicate(item)) total += item.amount;
  }
  return total;
}

export function refreshBagSummary(borya, state) {
  const container = getBoryaContainer(borya);
  if (!container) return;
  let oreCount = 0;
  let blockCount = 0;
  for (let i = 0; i < container.size; i++) {
    const item = container.getItem(i);
    if (!item) continue;
    if (ORE_ITEMS.has(item.typeId)) oreCount += item.amount;
    if (BUILDING_BLOCKS.has(item.typeId)) blockCount += item.amount;
  }
  state.oreBagCount = oreCount;
  state.blocksCount = blockCount;
}

export function addItemToBorya(borya, state, itemStack) {
  const perm = evaluateItemPermission(state, itemStack.typeId);
  if (!perm.allowed) return { accepted: false, perm };

  // Auto-equip if better armor/weapon/shield/bow
  const slotKeyMap = {
    [EquipmentSlot.Mainhand]: "mainhand",
    [EquipmentSlot.Offhand]: "offhand",
    [EquipmentSlot.Head]: "head",
    [EquipmentSlot.Chest]: "chest",
    [EquipmentSlot.Legs]: "legs",
    [EquipmentSlot.Feet]: "feet"
  };

  if (perm.slot && slotKeyMap[perm.slot]) {
    const key = slotKeyMap[perm.slot];
    const currentId = state.gear[key];
    const getTier = (id) => {
      if (!id) return 0;
      if (SWORD_TIERS[id]) return SWORD_TIERS[id].tier;
      if (PICKAXE_TIERS[id]) return PICKAXE_TIERS[id].tier;
      if (AXE_TIERS[id]) return AXE_TIERS[id];
      if (ARMOR_ITEMS[id]) return ARMOR_ITEMS[id].tier;
      return 1;
    };
    const shouldSwap = !currentId || getTier(itemStack.typeId) > getTier(currentId);
    if (shouldSwap) {
      if (currentId) {
        const container = getBoryaContainer(borya);
        if (container) container.addItem(new ItemStack(currentId, 1));
      }
      state.gear[key] = itemStack.typeId;
      syncEquipmentVisual(borya, state);
      refreshBagSummary(borya, state);
      saveState();
      return { accepted: true, equipped: true, perm };
    }
  }

  const container = getBoryaContainer(borya);
  if (container) {
    const leftover = container.addItem(itemStack.clone());
    refreshBagSummary(borya, state);
    saveState();
    if (!leftover) return { accepted: true, equipped: false, perm };
    return { accepted: false, bagFull: true, perm };
  }
  return { accepted: false, bagFull: true, perm };
}

export function getBoryaArmorDefense(state) {
  let def = 0;
  for (const key of ["head", "chest", "legs", "feet"]) {
    const id = state.gear[key];
    if (id && ARMOR_ITEMS[id]) def += ARMOR_ITEMS[id].def;
  }
  return def;
}

export function getBoryaAttackBonus(state) {
  const main = state.gear.mainhand;
  if (main && SWORD_TIERS[main]) return SWORD_TIERS[main].damage;
  if (main && AXE_TIERS[main]) return 2 + AXE_TIERS[main];
  if (main && PICKAXE_TIERS[main]) return 1 + PICKAXE_TIERS[main].tier;
  return 2; // bare paws
}

export function getNeededItemsSummary(borya, state) {
  const needs = [];
  const foodCount = countItemInBag(borya, it => Boolean(FOOD_VALUES[it.typeId]));
  if (foodCount === 0 && state.meters.hunger < 7) needs.push("Food");
  if (state.borya.fightUnlocked) {
    if (!state.gear.mainhand && getSwordTierLimit(state) > 0) needs.push("Sword");
    if (!state.gear.chest && getArmorTierLimit(state) > 0) needs.push("Armor");
    if (hasFightSkill(state, "shield") && !state.gear.offhand) needs.push("Shield");
  }
  if (state.borya.mineUnlocked && getPickaxeTierLimit(state) > 0) {
    const hasPick = PICKAXE_TIERS[state.gear.mainhand] || countItemInBag(borya, it => Boolean(PICKAXE_TIERS[it.typeId])) > 0;
    if (!hasPick) needs.push("Pickaxe");
  }
  if (!state.bedPos) needs.push("Assigned Bed");
  return needs;
}

const PLANKS_BY_LOG = {
  "minecraft:oak_log": "minecraft:oak_planks",
  "minecraft:spruce_log": "minecraft:spruce_planks",
  "minecraft:birch_log": "minecraft:birch_planks",
  "minecraft:jungle_log": "minecraft:jungle_planks",
  "minecraft:acacia_log": "minecraft:acacia_planks",
  "minecraft:dark_oak_log": "minecraft:dark_oak_planks",
  "minecraft:mangrove_log": "minecraft:mangrove_planks",
  "minecraft:cherry_log": "minecraft:cherry_planks",
  "minecraft:pale_oak_log": "minecraft:pale_oak_planks"
};

function firstBagItem(container, predicate) {
  if (!container) return null;
  for (let i = 0; i < container.size; i++) {
    const it = container.getItem(i);
    if (it && predicate(it)) return it;
  }
  return null;
}

export function takeBagMatching(container, predicate, needed) {
  if (!container) return false;
  let remaining = needed;
  for (let i = 0; i < container.size && remaining > 0; i++) {
    const it = container.getItem(i);
    if (!it || !predicate(it)) continue;
    const take = Math.min(it.amount, remaining);
    if (it.amount <= take) container.setItem(i, undefined);
    else {
      it.amount -= take;
      container.setItem(i, it);
    }
    remaining -= take;
  }
  return remaining === 0;
}

export function addBagItem(borya, container, itemId, amount = 1) {
  if (!container) return;
  const leftover = container.addItem(new ItemStack(itemId, amount));
  if (leftover) {
    try { borya.dimension.spawnItem(leftover, borya.location); } catch {}
  }
}

function getOnlineOwner(state) {
  const players = world.getAllPlayers();
  if (players.length === 0) return null;
  return players.find(p => p.id === state.ownerId) || players[0];
}

function giveItemToOwner(owner, itemId, amount = 1) {
  if (!owner || !owner.isValid) return false;
  const inv = owner.getComponent(EntityComponentTypes.Inventory)?.container;
  if (inv) {
    const leftover = inv.addItem(new ItemStack(itemId, amount));
    if (leftover) {
      try { owner.dimension.spawnItem(leftover, owner.location); } catch {}
    }
    return true;
  }
  try { owner.dimension.spawnItem(new ItemStack(itemId, amount), owner.location); } catch {}
  return true;
}

const CRAFTING_TABLE_ID = "minecraft:crafting_table";

const CRAFT_RECIPES = {
  "minecraft:wooden_pickaxe": { planks: 3, sticks: 2 },
  "minecraft:stone_pickaxe": { cobble: 3, sticks: 2 },
  "minecraft:iron_pickaxe": { iron: 3, sticks: 2 },
  "minecraft:wooden_sword": { planks: 2, sticks: 1 },
  "minecraft:stone_sword": { cobble: 2, sticks: 1 },
  "minecraft:iron_sword": { iron: 2, sticks: 1 },
  "minecraft:wooden_axe": { planks: 3, sticks: 2 },
  "minecraft:stone_axe": { cobble: 3, sticks: 2 },
  "minecraft:iron_axe": { iron: 3, sticks: 2 },
  "minecraft:iron_chestplate": { iron: 8 }
};

function getCraftCounts(borya) {
  return {
    logs: countItemInBag(borya, it => LOG_ITEMS.has(it.typeId)),
    planks: countItemInBag(borya, it => it.typeId.endsWith("_planks")),
    sticks: countItemInBag(borya, it => it.typeId === "minecraft:stick"),
    cobble: countItemInBag(borya, it => it.typeId === "minecraft:cobblestone" || it.typeId === "minecraft:cobbled_deepslate"),
    iron: countItemInBag(borya, it => it.typeId === "minecraft:iron_ingot" || it.typeId === "minecraft:raw_iron")
  };
}

function canCraftGoal(c, recipe, hasTable) {
  if (!recipe) return false;
  if (!hasTable && c.planks < 4) return false;
  const planksAvailable = hasTable ? c.planks : c.planks - 4;
  if ((recipe.planks || 0) > planksAvailable) return false;
  if ((recipe.sticks || 0) > c.sticks) return false;
  if ((recipe.cobble || 0) > c.cobble) return false;
  if ((recipe.iron || 0) > c.iron) return false;
  return true;
}

export function hasCraftingTableItem(borya) {
  return countItemInBag(borya, it => it.typeId === CRAFTING_TABLE_ID) > 0;
}

export function ensureCraftingTableItem(borya, state, sayFn) {
  if (hasCraftingTableItem(borya)) return true;
  const container = getBoryaContainer(borya);
  if (!container) return false;
  const planks = countItemInBag(borya, it => it.typeId.endsWith("_planks"));
  if (planks < 4) return false;
  if (!takeBagMatching(container, it => it.typeId.endsWith("_planks"), 4)) return false;
  addBagItem(borya, container, CRAFTING_TABLE_ID, 1);
  refreshBagSummary(borya, state);
  saveState();
  sayFn?.("craft_table_item", { cooldownTicks: 300 });
  return true;
}

/**
 * Picks the next sensible workshop goal. Reserves 4 planks for a crafting table
 * when Borya does not already carry one.
 */
export function chooseCraftGoal(borya, state) {
  const c = getCraftCounts(borya);
  const hasTable = hasCraftingTableItem(borya);
  const can = recipe => canCraftGoal(c, recipe, hasTable);

  const main = state.gear.mainhand;
  const hasPick = Boolean(PICKAXE_TIERS[main]) || countItemInBag(borya, it => Boolean(PICKAXE_TIERS[it.typeId])) > 0;
  const hasSword = Boolean(SWORD_TIERS[main]) || countItemInBag(borya, it => Boolean(SWORD_TIERS[it.typeId])) > 0;
  const hasAxe = Boolean(AXE_TIERS[main]) || countItemInBag(borya, it => Boolean(AXE_TIERS[it.typeId])) > 0;

  if (state.borya.gatheringUnlocked) {
    if (!hasPick && state.borya.mineUnlocked) {
      const pickLimit = getPickaxeTierLimit(state);
      if (pickLimit >= 3 && can(CRAFT_RECIPES["minecraft:iron_pickaxe"])) {
        return { itemId: "minecraft:iron_pickaxe", source: "self" };
      }
      if (pickLimit >= 2 && can(CRAFT_RECIPES["minecraft:stone_pickaxe"])) {
        return { itemId: "minecraft:stone_pickaxe", source: "self" };
      }
      if (getToolTierLimit(state) >= 1 && can(CRAFT_RECIPES["minecraft:wooden_pickaxe"])) {
        return { itemId: "minecraft:wooden_pickaxe", source: "self" };
      }
    }

    const swordLimit = getSwordTierLimit(state);
    if (!hasSword && state.borya.fightUnlocked) {
      if (swordLimit >= 3 && can(CRAFT_RECIPES["minecraft:iron_sword"])) {
        return { itemId: "minecraft:iron_sword", source: "self" };
      }
      if (swordLimit >= 2 && can(CRAFT_RECIPES["minecraft:stone_sword"])) {
        return { itemId: "minecraft:stone_sword", source: "self" };
      }
      if (swordLimit >= 1 && can(CRAFT_RECIPES["minecraft:wooden_sword"])) {
        return { itemId: "minecraft:wooden_sword", source: "self" };
      }
    }

    const toolLimit = getToolTierLimit(state);
    if (!hasAxe) {
      if (toolLimit >= 3 && can(CRAFT_RECIPES["minecraft:iron_axe"])) {
        return { itemId: "minecraft:iron_axe", source: "self" };
      }
      if (toolLimit >= 2 && can(CRAFT_RECIPES["minecraft:stone_axe"])) {
        return { itemId: "minecraft:stone_axe", source: "self" };
      }
      if (toolLimit >= 1 && can(CRAFT_RECIPES["minecraft:wooden_axe"])) {
        return { itemId: "minecraft:wooden_axe", source: "self" };
      }
    }

    if (!state.gear.chest && state.borya.fightUnlocked &&
        getArmorTierLimit(state) >= 2 && can(CRAFT_RECIPES["minecraft:iron_chestplate"])) {
      return { itemId: "minecraft:iron_chestplate", source: "self" };
    }
  }

  const owner = getOnlineOwner(state);
  const now = system.currentTick;
  let lastGift = state.lastCraftGiftTick ?? -9999;
  if (lastGift > now) lastGift = -9999;
  if (owner && owner.isValid && owner.dimension.id === borya.dimension.id) {
    const gx = owner.location.x - borya.location.x;
    const gz = owner.location.z - borya.location.z;
    if (gx * gx + gz * gz <= 256 && now - lastGift >= 1800) {
      if (can(CRAFT_RECIPES["minecraft:stone_pickaxe"])) {
        return { itemId: "minecraft:stone_pickaxe", source: "gift" };
      }
      if (can(CRAFT_RECIPES["minecraft:wooden_pickaxe"])) {
        return { itemId: "minecraft:wooden_pickaxe", source: "gift" };
      }
    }
  }
  return null;
}

/**
 * Consumes recipe materials and creates the finished item at the table.
 * Gifts are handed to the player; self gear is equipped or stowed.
 */
export function craftGoalAtTable(borya, state, itemId, owner = null) {
  const recipe = CRAFT_RECIPES[itemId];
  if (!recipe) return false;
  const container = getBoryaContainer(borya);
  if (!container) return false;

  const c = getCraftCounts(borya);
  if (!canCraftGoal(c, recipe, true)) return false;

  const takePlanks = n => takeBagMatching(container, it => it.typeId.endsWith("_planks"), n);
  const takeSticks = n => takeBagMatching(container, it => it.typeId === "minecraft:stick", n);
  const takeCobble = n => takeBagMatching(container, it => it.typeId === "minecraft:cobblestone" || it.typeId === "minecraft:cobbled_deepslate", n);
  const takeIron = n => takeBagMatching(container, it => it.typeId === "minecraft:iron_ingot" || it.typeId === "minecraft:raw_iron", n);

  if (recipe.planks && !takePlanks(recipe.planks)) return false;
  if (recipe.sticks && !takeSticks(recipe.sticks)) return false;
  if (recipe.cobble && !takeCobble(recipe.cobble)) return false;
  if (recipe.iron && !takeIron(recipe.iron)) return false;

  let gaveToOwner = false;
  if (owner && owner.isValid) gaveToOwner = giveItemToOwner(owner, itemId, 1);
  if (!gaveToOwner) {
    const res = addItemToBorya(borya, state, new ItemStack(itemId, 1));
    if (!res.accepted) addBagItem(borya, container, itemId, 1);
  }

  refreshBagSummary(borya, state);
  saveState();
  return true;
}

/**
 * Workshop routine: turns logs into planks, planks into sticks, then starts a
 * scripted crafting-table session so tools are made at a real placed table.
 */
export function runAutonomousCrafting(borya, state, sayFn) {
  if (state.activeOrder) return false;
  const container = getBoryaContainer(borya);
  if (!container) return false;

  const counts = () => ({
    logs: countItemInBag(borya, it => LOG_ITEMS.has(it.typeId)),
    planks: countItemInBag(borya, it => it.typeId.endsWith("_planks")),
    sticks: countItemInBag(borya, it => it.typeId === "minecraft:stick"),
    cobble: countItemInBag(borya, it => it.typeId === "minecraft:cobblestone" || it.typeId === "minecraft:cobbled_deepslate"),
    iron: countItemInBag(borya, it => it.typeId === "minecraft:iron_ingot" || it.typeId === "minecraft:raw_iron")
  });

  const takePlanks = n => takeBagMatching(container, it => it.typeId.endsWith("_planks"), n);
  const takeSticks = n => takeBagMatching(container, it => it.typeId === "minecraft:stick", n);
  const takeCobble = n => takeBagMatching(container, it => it.typeId === "minecraft:cobblestone" || it.typeId === "minecraft:cobbled_deepslate", n);
  const takeIron = n => takeBagMatching(container, it => it.typeId === "minecraft:iron_ingot" || it.typeId === "minecraft:raw_iron", n);

  const hasPick = Boolean(PICKAXE_TIERS[state.gear.mainhand]) || countItemInBag(borya, it => Boolean(PICKAXE_TIERS[it.typeId])) > 0;
  const hasSword = Boolean(SWORD_TIERS[state.gear.mainhand]) || countItemInBag(borya, it => Boolean(SWORD_TIERS[it.typeId])) > 0;
  const hasAxe = Boolean(AXE_TIERS[state.gear.mainhand]) || countItemInBag(borya, it => Boolean(AXE_TIERS[it.typeId])) > 0;

  const owner = getOnlineOwner(state);
  const now = system.currentTick;
  let lastGift = state.lastCraftGiftTick ?? -9999;
  if (lastGift > now) lastGift = -9999;

  const craftSelfPick = () => {
    const c = counts();
    if (c.iron >= 3 && c.sticks >= 2 && getPickaxeTierLimit(state) >= 3 && takeIron(3) && takeSticks(2)) {
      addBagItem(borya, container, "minecraft:iron_pickaxe", 1);
      sayFn("iron_made", { vars: { item: "Iron Pickaxe" }, cooldownTicks: 240 });
      return true;
    }
    if (c.cobble >= 3 && c.sticks >= 2 && getPickaxeTierLimit(state) >= 2 && takeCobble(3) && takeSticks(2)) {
      addBagItem(borya, container, "minecraft:stone_pickaxe", 1);
      sayFn("stone_made", { vars: { item: "Stone Pickaxe" }, cooldownTicks: 240 });
      return true;
    }
    if (c.planks >= 3 && c.sticks >= 2 && getToolTierLimit(state) >= 1 && takePlanks(3) && takeSticks(2)) {
      addBagItem(borya, container, "minecraft:wooden_pickaxe", 1);
      sayFn("tools_made", { vars: { item: "Wooden Pickaxe" }, cooldownTicks: 240 });
      return true;
    }
    return false;
  };

  const craftSelfSword = () => {
    const c = counts();
    if (c.iron >= 2 && c.sticks >= 1 && getSwordTierLimit(state) >= 3 && takeIron(2) && takeSticks(1)) {
      addBagItem(borya, container, "minecraft:iron_sword", 1);
      sayFn("iron_made", { vars: { item: "Iron Sword" }, cooldownTicks: 240 });
      return true;
    }
    if (c.cobble >= 2 && c.sticks >= 1 && getSwordTierLimit(state) >= 2 && takeCobble(2) && takeSticks(1)) {
      addBagItem(borya, container, "minecraft:stone_sword", 1);
      sayFn("stone_made", { vars: { item: "Stone Sword" }, cooldownTicks: 240 });
      return true;
    }
    if (c.planks >= 2 && c.sticks >= 1 && getSwordTierLimit(state) >= 1 && takePlanks(2) && takeSticks(1)) {
      addBagItem(borya, container, "minecraft:wooden_sword", 1);
      sayFn("tools_made", { vars: { item: "Wooden Sword" }, cooldownTicks: 240 });
      return true;
    }
    return false;
  };

  const craftSelfAxe = () => {
    const c = counts();
    if (c.iron >= 3 && c.sticks >= 2 && getToolTierLimit(state) >= 3 && takeIron(3) && takeSticks(2)) {
      addBagItem(borya, container, "minecraft:iron_axe", 1);
      sayFn("iron_made", { vars: { item: "Iron Axe" }, cooldownTicks: 240 });
      return true;
    }
    if (c.cobble >= 3 && c.sticks >= 2 && getToolTierLimit(state) >= 2 && takeCobble(3) && takeSticks(2)) {
      addBagItem(borya, container, "minecraft:stone_axe", 1);
      sayFn("stone_made", { vars: { item: "Stone Axe" }, cooldownTicks: 240 });
      return true;
    }
    if (c.planks >= 3 && c.sticks >= 2 && getToolTierLimit(state) >= 1 && takePlanks(3) && takeSticks(2)) {
      addBagItem(borya, container, "minecraft:wooden_axe", 1);
      sayFn("tools_made", { vars: { item: "Wooden Axe" }, cooldownTicks: 240 });
      return true;
    }
    return false;
  };

  const craftSelfArmor = () => {
    if (state.gear.chest) return false;
    const c = counts();
    if (c.iron >= 8 && getArmorTierLimit(state) >= 2 && takeIron(8)) {
      state.gear.chest = "minecraft:iron_chestplate";
      syncEquipmentVisual(borya, state);
      sayFn("iron_made", { vars: { item: "Iron Chestplate" }, cooldownTicks: 240 });
      return true;
    }
    return false;
  };

  const craftGiftForPlayer = () => {
    if (!owner || !owner.isValid) return false;
    if (now - lastGift < 1800) return false;
    const gx = owner.location.x - borya.location.x;
    const gz = owner.location.z - borya.location.z;
    if (owner.dimension.id !== borya.dimension.id || gx * gx + gz * gz > 256) return false;
    const c = counts();
    let itemId = null;
    let itemName = null;
    if (c.cobble >= 3 && c.sticks >= 2 && takeCobble(3) && takeSticks(2)) {
      itemId = "minecraft:stone_pickaxe";
      itemName = "Stone Pickaxe";
    } else if (c.planks >= 3 && c.sticks >= 2 && takePlanks(3) && takeSticks(2)) {
      itemId = "minecraft:wooden_pickaxe";
      itemName = "Wooden Pickaxe";
    }
    if (!itemId) return false;
    giveItemToOwner(owner, itemId, 1);
    state.lastCraftGiftTick = now;
    lastGift = now;
    sayFn("craft_gift_player", { vars: { item: itemName }, cooldownTicks: 400 });
    return true;
  };

  let actions = 0;
  while (actions < 5) {
    const c = counts();

    // 1. Logs -> planks
    if (c.logs > 0 && c.planks < 12) {
      const log = firstBagItem(container, it => LOG_ITEMS.has(it.typeId));
      if (log) {
        const logId = log.typeId;
        if (takeBagMatching(container, it => it.typeId === logId, 1)) {
          addBagItem(borya, container, PLANKS_BY_LOG[logId] || "minecraft:oak_planks", 4);
          sayFn("craft_planks", { cooldownTicks: 240 });
          actions += 1;
          continue;
        }
      }
    }

    // 2. Planks -> sticks (keep enough planks for the table and tool heads)
    if (c.sticks < 2 && c.planks >= 5) {
      if (takePlanks(2)) {
        addBagItem(borya, container, "minecraft:stick", 4);
        sayFn("craft_sticks", { cooldownTicks: 240 });
        actions += 1;
        continue;
      }
    }
    break;
  }

  const goal = chooseCraftGoal(borya, state);
  if (!goal) {
    if (actions > 0) {
      refreshBagSummary(borya, state);
      saveState();
    }
    return actions > 0;
  }

  if (!ensureCraftingTableItem(borya, state, sayFn)) {
    if (actions > 0) {
      refreshBagSummary(borya, state);
      saveState();
    }
    return actions > 0;
  }

  state.activeOrder = {
    type: "craft_item",
    itemId: goal.itemId,
    source: goal.source,
    stage: "place",
    startedTick: system.currentTick,
    tablePos: null,
    actionTick: 0
  };
  state.task = "craft_item";
  saveState();
  return true;
}
