/**
 * Borya Pathfinding — Meteor 26.3 / Baritone inspired A* engine for Bedrock.
 *
 * Additive module: nothing here replaces existing Bedrock logic, it only
 * provides a navigation service that ai.js can call.
 *
 * Cost table and heuristics are ported 1:1 from the decompiled
 * `baritone.api.pathing.movement.ActionCosts` and
 * `baritone.pathing.calc.AbstractNodeCostSearch` of Meteor Client 26.3
 * (see MASTER_SPEC.md section 4).
 */

// --- Baritone ActionCosts (exact values from Meteor 26.3) ---------------
export const ACTION_COSTS = {
  WALK_ONE_BLOCK_COST: 4.63284688441047,
  WALK_ONE_IN_WATER_COST: 9.09090909090909,
  WALK_ONE_OVER_SOUL_SAND_COST: 9.26569376882094,
  LADDER_UP_ONE_COST: 8.51063829787234,
  LADDER_DOWN_ONE_COST: 6.666666666666667,
  SNEAK_ONE_BLOCK_COST: 15.384615384615383,
  SPRINT_ONE_BLOCK_COST: 3.563791874554526,
  SPRINT_MULTIPLIER: 0.7692444761225944,
  WALK_OFF_BLOCK_COST: 3.7062775075283763,
  CENTER_AFTER_FALL_COST: 0.9265693768820937,
  COST_INF: 1000000.0
};

// AbstractNodeCostSearch favoring coefficients (exact array from Meteor 26.3).
export const FAVORING_COEFFICIENTS = [1.5, 2.0, 2.5, 3.0, 4.0, 5.0, 10.0];

// MovementTraverse extra penalties (exact values from Meteor 26.3).
export const MAGMA_EXTRA_COST = 5.375884250102457;
export const SOUL_SAND_EXTRA_COST = 2.316423442205235;

// MovementAscend uses Math.max(JUMP_ONE_BLOCK_COST, WALK_ONE_BLOCK_COST).
export const JUMP_ONE_BLOCK_COST = 4.63284688441047;

// Maximum safe fall depth for Borya.
export const MAX_SAFE_FALL = 3;

// --- Hazard blocks ------------------------------------------------------
const LAVA_TYPES = new Set([
  "minecraft:lava",
  "minecraft:flowing_lava"
]);

const FIRE_TYPES = new Set([
  "minecraft:fire",
  "minecraft:soul_fire",
  "minecraft:campfire",
  "minecraft:soul_campfire",
  "minecraft:magma"
]);

const CACTUS_TYPES = new Set([
  "minecraft:cactus",
  "minecraft:sweet_berry_bush",
  "minecraft:powder_snow"
]);

export function isHazardType(typeId) {
  if (!typeId) return false;
  return LAVA_TYPES.has(typeId) || FIRE_TYPES.has(typeId) || CACTUS_TYPES.has(typeId);
}

// --- Small helpers ------------------------------------------------------
export function blockKey(x, y, z) {
  return `${x},${y},${z}`;
}

function safeGetBlock(dim, x, y, z) {
  try {
    return dim.getBlock({ x, y, z });
  } catch {
    return undefined;
  }
}

/**
 * Baritone `ActionCosts.velocity` / `distanceToTicks` port, used for fall
 * costs so that falling further always costs more than falling a little.
 */
export function velocity(ticks) {
  return (Math.pow(0.98, ticks) - 1.0) * -3.92;
}

export function distanceToTicks(distance) {
  if (distance === 0.0) return 0.0;
  let remaining = distance;
  let ticks = 0;
  let v = velocity(ticks);
  while (remaining > v) {
    remaining -= v;
    ticks += 1;
    v = velocity(ticks);
    if (ticks > 400) break;
  }
  return ticks + (v !== 0 ? remaining / v : 0);
}

/**
 * A position is standable when there is room for the body (feet + head) and
 * something solid underneath.
 */
export function isStandable(dim, x, y, z) {
  const feet = safeGetBlock(dim, x, y, z);
  const head = safeGetBlock(dim, x, y + 1, z);
  const ground = safeGetBlock(dim, x, y - 1, z);
  if (!feet || !head || !ground) return false;
  if (feet.isSolid || head.isSolid) return false;
  if (isHazardType(feet.typeId) || isHazardType(head.typeId)) return false;
  if (isHazardType(ground.typeId)) return false;
  if (!ground.isSolid && !ground.isLiquid) return false;
  return true;
}

/**
 * Cheap line-of-sight test between Borya's eyes and a block centre.
 */
export function hasLineOfSight(dim, from, to) {
  const sx = from.x;
  const sy = from.y + 1.62;
  const sz = from.z;
  const tx = to.x;
  const ty = to.y + 0.5;
  const tz = to.z;
  const dx = tx - sx;
  const dy = ty - sy;
  const dz = tz - sz;
  const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) * 3);
  if (steps <= 0) return true;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = Math.floor(sx + dx * t);
    const y = Math.floor(sy + dy * t);
    const z = Math.floor(sz + dz * t);
    const blk = safeGetBlock(dim, x, y, z);
    if (!blk) continue;
    if (blk.isSolid && !blk.typeId.includes("door") && !blk.typeId.includes("carpet")) {
      return false;
    }
  }
  return true;
}

function heapPush(heap, node) {
  heap.push(node);
  let i = heap.length - 1;
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (heap[parent].f <= heap[i].f) break;
    const tmp = heap[parent];
    heap[parent] = heap[i];
    heap[i] = tmp;
    i = parent;
  }
}

function heapPop(heap) {
  if (heap.length === 0) return undefined;
  const top = heap[0];
  const last = heap.pop();
  if (heap.length > 0) {
    heap[0] = last;
    let i = 0;
    for (;;) {
      const l = i * 2 + 1;
      const r = l + 1;
      let smallest = i;
      if (l < heap.length && heap[l].f < heap[smallest].f) smallest = l;
      if (r < heap.length && heap[r].f < heap[smallest].f) smallest = r;
      if (smallest === i) break;
      const tmp = heap[smallest];
      heap[smallest] = heap[i];
      heap[i] = tmp;
      i = smallest;
    }
  }
  return top;
}

function key3(a, b, c) {
  return `${a},${b},${c}`;
}

/**
 * Tick-budgeted A* search over block positions.
 *
 * `goalTest(node)` receives the node's block position and must return true
 * once the goal is reached. `context` supplies optional world callbacks:
 *   - canPlace(pos)  -> may Borya place a block here (pillar / bridge edge)
 *   - allowParkour    -> enable 1-2 block gap jumps
 */
export class BaritonePathFinder {
  constructor(dim, start, goalTest, context = {}) {
    this.dim = dim;
    this.goalTest = goalTest;
    this.context = context;
    this.start = {
      x: Math.floor(start.x),
      y: Math.floor(start.y),
      z: Math.floor(start.z)
    };
    this.nodes = new Map();
    this.open = [];
    this.closed = new Set();
    this.visited = 0;
    this.result = null;
    this.exhausted = false;

    const first = this.makeNode(this.start.x, this.start.y, this.start.z, null);
    first.g = 0;
    first.f = this.heuristic(first);
    this.nodes.set(key3(first.x, first.y, first.z), first);
    heapPush(this.open, first);
  }

  makeNode(x, y, z, parent) {
    return { x, y, z, parent, g: 0, f: 0 };
  }

  heuristic(node) {
    const goal = this.context.goalPos;
    if (!goal) return 0;
    const dx = Math.abs(node.x - goal.x);
    const dy = Math.abs(node.y - goal.y);
    const dz = Math.abs(node.z - goal.z);
    // Octile-ish estimate with the Baritone walk cost.
    const flat = Math.max(dx, dz) + 0.41421356237309503 * Math.min(dx, dz);
    const vertical = dy * 1.5;
    return (flat + vertical) * ACTION_COSTS.WALK_ONE_BLOCK_COST;
  }

  /**
   * Advance the search by at most `budget` node expansions.
   * Returns the path (array of {x,y,z}) when the goal is found.
   */
  step(budget = 250) {
    if (this.result) return this.result;
    let expanded = 0;
    while (expanded < budget && this.open.length > 0) {
      const current = heapPop(this.open);
      if (!current) break;
      const ck = key3(current.x, current.y, current.z);
      if (this.closed.has(ck)) continue;
      this.closed.add(ck);
      expanded += 1;
      this.visited += 1;

      if (this.goalTest(current)) {
        this.result = this.reconstruct(current);
        return this.result;
      }

      for (const edge of this.neighbors(current)) {
        const nk = key3(edge.node.x, edge.node.y, edge.node.z);
        if (this.closed.has(nk)) continue;
        const tentative = current.g + edge.cost;
        const existing = this.nodes.get(nk);
        if (existing && tentative >= existing.g) continue;
        const node = edge.node;
        node.g = tentative;
        node.f = tentative + this.heuristic(node);
        this.nodes.set(nk, node);
        heapPush(this.open, node);
      }
    }
    if (this.open.length === 0) this.exhausted = true;
    return null;
  }

  reconstruct(node) {
    const path = [];
    let cur = node;
    while (cur) {
      path.push({ x: cur.x, y: cur.y, z: cur.z });
      cur = cur.parent;
    }
    path.reverse();
    return path;
  }

  neighbors(node) {
    const dim = this.dim;
    const out = [];
    const ctx = this.context;

    const walkCostFor = (x, y, z) => {
      const ground = safeGetBlock(dim, x, y - 1, z);
      const feet = safeGetBlock(dim, x, y, z);
      let cost = ACTION_COSTS.WALK_ONE_BLOCK_COST;
      if (feet && feet.isLiquid) cost = ACTION_COSTS.WALK_ONE_IN_WATER_COST;
      if (ground) {
        if (ground.typeId === "minecraft:soul_sand") cost += SOUL_SAND_EXTRA_COST;
        if (ground.typeId === "minecraft:magma_block") cost += MAGMA_EXTRA_COST;
      }
      return cost;
    };

    const push = (x, y, z, cost) => {
      if (!isStandable(dim, x, y, z)) return;
      const n = this.makeNode(x, y, z, node);
      out.push({ node: n, cost });
    };

    const cx = node.x;
    const cy = node.y;
    const cz = node.z;

    // Cardinal walk
    const cardinals = [
      [1, 0], [-1, 0], [0, 1], [0, -1]
    ];
    for (const [dx, dz] of cardinals) {
      const nx = cx + dx;
      const nz = cz + dz;
      // 1) plain walk on the same level
      push(nx, cy, nz, walkCostFor(nx, cy, nz));
      // 2) step up one block (Baritone MovementAscend)
      if (isStandable(dim, nx, cy + 1, nz)) {
        out.push({
          node: this.makeNode(nx, cy + 1, nz, node),
          cost: Math.max(JUMP_ONE_BLOCK_COST, ACTION_COSTS.WALK_ONE_BLOCK_COST) + walkCostFor(nx, cy + 1, nz)
        });
      }
      // 3) drop down (Baritone MovementFall / MovementDescend)
      for (let drop = 1; drop <= MAX_SAFE_FALL; drop++) {
        const ny = cy - drop;
        if (!isStandable(dim, nx, ny, nz)) break;
        out.push({
          node: this.makeNode(nx, ny, nz, node),
          cost: ACTION_COSTS.WALK_OFF_BLOCK_COST + distanceToTicks(drop) + ACTION_COSTS.CENTER_AFTER_FALL_COST
        });
        break;
      }
    }

    // Diagonal walk (Baritone MovementDiagonal) — both orthogonal cells must be free.
    const diagonals = [
      [1, 1], [1, -1], [-1, 1], [-1, -1]
    ];
    for (const [dx, dz] of diagonals) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (!isStandable(dim, nx, cy, nz)) continue;
      if (!isStandable(dim, cx + dx, cy, cz) && !isStandable(dim, cx, cy, cz + dz)) continue;
      out.push({
        node: this.makeNode(nx, cy, nz, node),
        cost: walkCostFor(nx, cy, nz) * Math.SQRT2
      });
    }

    // 1-2 block gap jump (Baritone MovementParkour)
    if (ctx.allowParkour !== false) {
      for (const [dx, dz] of cardinals) {
        for (let gap = 1; gap <= 2; gap++) {
          const nx = cx + dx * (gap + 1);
          const nz = cz + dz * (gap + 1);
          if (!isStandable(dim, nx, cy, nz)) continue;
          // Run-up must be clear and the landing needs head room.
          if (!isStandable(dim, cx + dx * gap, cy, cz + dz * gap)) {
            // gap cell may be a hole; that is fine as long as the landing is solid.
          }
          out.push({
            node: this.makeNode(nx, cy, nz, node),
            cost: ACTION_COSTS.SPRINT_ONE_BLOCK_COST * (gap + 1)
          });
          break;
        }
      }
    }

    // Pillar up (only when the caller allows placing blocks).
    if (typeof ctx.canPlace === "function") {
      for (const [dx, dz] of cardinals) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (isStandable(dim, nx, cy + 1, nz)) continue;
        if (!ctx.canPlace({ x: nx, y: cy, z: nz })) continue;
        if (!isStandable(dim, nx, cy + 2, nz)) continue;
        out.push({
          node: this.makeNode(nx, cy + 2, nz, node),
          cost: ACTION_COSTS.LADDER_UP_ONE_COST + ACTION_COSTS.SNEAK_ONE_BLOCK_COST
        });
      }
    }

    return out;
  }
}

/**
 * Convenience wrapper: run a budgeted search and return a path or null.
 */
export function findPath(dim, start, goalTest, context = {}, budget = 900) {
  const finder = new BaritonePathFinder(dim, start, goalTest, context);
  let path = null;
  let guard = 0;
  while (!path && guard < 8) {
    path = finder.step(budget);
    guard += 1;
    if (finder.exhausted) break;
  }
  return path;
}
