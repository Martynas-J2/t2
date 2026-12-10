import { createServer } from "node:http";
import { Server } from "socket.io";

// =====================================================================
// Konfigūracija
// =====================================================================
const PORT = Number(process.env.GAME_SERVER_PORT || 3001);
const CORS_ORIGINS = (
  process.env.CORS_ORIGIN || "http://localhost:3000,http://127.0.0.1:3000"
)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const TICK_RATE_MS = 50; // 20 Hz
const WORLD_HALF_SIZE = 60;

const PLAYER_SPEED = 7.5; // vienetai per sekundę
const PLAYER_RESPAWN_DELAY_MS = 5000;
const PLAYER_RESPAWN_POINT = { x: 0, z: 6 }; // turgaus aikštė
const POTION_HP = 60;
const POTION_MP = 40;
const SKILL_MP_COST = 15;
const SKILL_DAMAGE_MULTIPLIER = 1.8;
const MELEE_RANGE = 3.5;
const RANGED_RANGE = 12;
const RANGED_CLASSES = new Set(["Wizard", "Cleric", "Bard"]);

const MONSTER_AGGRO_RANGE = 8;
const MONSTER_ATTACK_RANGE = 1.8;
const MONSTER_ATTACK_COOLDOWN_MS = 1400;
const MONSTER_LEASH_RANGE = 22;
const MONSTER_CHASE_SPEED = 3.2;
const MONSTER_WANDER_SPEED = 2.2;
const MONSTER_RETURN_SPEED = 4;
const MONSTER_RESPAWN_DELAY_MS = 8000;
const AGGRESSIVE_MONSTER_TYPES = new Set(["Wolf", "Skeleton", "Orc", "Golem"]);

const CHAT_MAX_LENGTH = 160;
const CHAT_COOLDOWN_MS = 400;

// Turi sutapti su `src/lib/world-config.ts` (klientas)
const SHOP_ID = "central-market";
const SHOP_POSITION = { x: 5, z: 8 };
const SHOP_INTERACT_RANGE = 4;
const SHOP_ITEMS = {
  "health-potion": { price: 25, maxPerPurchase: 99 },
};

const CLASS_BASE_STATS = {
  Warrior: { maxHp: 180, maxMp: 60 },
  Rogue: { maxHp: 130, maxMp: 90 },
  Wizard: { maxHp: 100, maxMp: 160 },
  Cleric: { maxHp: 125, maxMp: 140 },
  Bard: { maxHp: 115, maxMp: 150 },
};

const MONSTER_SPAWNS = [
  { id: "m1", name: "Miško Goblinas", type: "Goblin", level: 1, spawnX: -10, spawnZ: -10, maxHp: 80 },
  { id: "m2", name: "Miško Goblinas", type: "Goblin", level: 2, spawnX: -14, spawnZ: 10, maxHp: 95 },
  { id: "m3", name: "Pilkas Vilkas", type: "Wolf", level: 3, spawnX: 12, spawnZ: -10, maxHp: 110 },
  { id: "m4", name: "Pilkas Vilkas", type: "Wolf", level: 3, spawnX: 14, spawnZ: 10, maxHp: 110 },
  { id: "m5", name: "Skeletas Karys", type: "Skeleton", level: 5, spawnX: -16, spawnZ: 16, maxHp: 150 },
  { id: "m6", name: "Orkas Plėšikas", type: "Orc", level: 6, spawnX: 16, spawnZ: 16, maxHp: 190 },
  { id: "m7", name: "Akmens Golemas", type: "Golem", level: 8, spawnX: 0, spawnZ: -18, maxHp: 280 },
];

// =====================================================================
// Būsena
// =====================================================================
/** @type {Map<string, any>} */
const players = new Map();

/** @type {Map<string, any>} */
const monsters = new Map();

/** @type {Map<string, NodeJS.Timeout>} žaidėjų atgaivinimo laikmačiai */
const respawnTimers = new Map();

let idCounter = 0;
const nextId = (prefix) => `${prefix}-${Date.now()}-${++idCounter}`;

for (const spawn of MONSTER_SPAWNS) {
  monsters.set(spawn.id, {
    ...spawn,
    x: spawn.spawnX,
    z: spawn.spawnZ,
    targetX: spawn.spawnX,
    targetZ: spawn.spawnZ,
    rotationY: 0,
    hp: spawn.maxHp,
    isDead: false,
    attackTrigger: 0,
    aggroTargetId: null,
    nextAttackAt: 0,
    nextWanderAt: Date.now() + Math.random() * 4000,
  });
}

// =====================================================================
// Pagalbinės funkcijos
// =====================================================================
const clampWorld = (v) => Math.max(-WORLD_HALF_SIZE, Math.min(WORLD_HALF_SIZE, v));
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const isRanged = (player) => RANGED_CLASSES.has(player.charClass);
const attackRange = (player) => (isRanged(player) ? RANGED_RANGE : MELEE_RANGE);

/** Perkelia objektą link taško ne daugiau nei `maxStep`. Grąžina likusį atstumą. */
function stepToward(entity, tx, tz, maxStep) {
  const dx = tx - entity.x;
  const dz = tz - entity.z;
  const dist = Math.hypot(dx, dz);
  if (dist <= 0.05) return 0;
  const step = Math.min(dist, maxStep);
  entity.x += (dx / dist) * step;
  entity.z += (dz / dist) * step;
  entity.rotationY = Math.atan2(dx, dz);
  return dist - step;
}

function emitSystemMessage(text) {
  io.emit("chat:message", {
    id: nextId("msg"),
    sender: "System",
    text,
    type: "system",
  });
}

/** Į klientus siunčiami tik laukai, kurių jiems reikia (be vidinės AI būsenos). */
function publicPlayer(p) {
  return {
    id: p.id,
    name: p.name,
    charClass: p.charClass,
    x: p.x,
    z: p.z,
    targetX: p.targetX,
    targetZ: p.targetZ,
    rotationY: p.rotationY,
    hp: p.hp,
    maxHp: p.maxHp,
    mp: p.mp,
    maxMp: p.maxMp,
    level: p.level,
    xp: p.xp,
    maxXp: p.maxXp,
    potions: p.potions,
    gold: p.gold,
    inventory: p.inventory,
    attackTrigger: p.attackTrigger,
  };
}

function publicMonster(m) {
  return {
    id: m.id,
    name: m.name,
    type: m.type,
    level: m.level,
    x: m.x,
    z: m.z,
    targetX: m.targetX,
    targetZ: m.targetZ,
    rotationY: m.rotationY,
    hp: m.hp,
    maxHp: m.maxHp,
    isDead: m.isDead,
    attackTrigger: m.attackTrigger,
  };
}

// =====================================================================
// Kova
// =====================================================================
function grantXp(player, amount) {
  player.xp += amount;
  let leveledUp = false;
  while (player.xp >= player.maxXp) {
    player.xp -= player.maxXp;
    player.level += 1;
    player.maxXp = player.level * 100;
    player.maxHp += 25;
    player.maxMp += 15;
    player.hp = player.maxHp;
    player.mp = player.maxMp;
    leveledUp = true;
  }
  return leveledUp;
}

function scheduleMonsterRespawn(monster) {
  setTimeout(() => {
    monster.hp = monster.maxHp;
    monster.x = monster.spawnX;
    monster.z = monster.spawnZ;
    monster.targetX = monster.spawnX;
    monster.targetZ = monster.spawnZ;
    monster.isDead = false;
    monster.aggroTargetId = null;
    monster.nextAttackAt = 0;
  }, MONSTER_RESPAWN_DELAY_MS);
}

function executeAttack(socket, player, monster, skillSlot) {
  if (!player || player.hp <= 0 || !monster || monster.isDead) return;

  let damage = 18 + player.level * 4;
  if (skillSlot === 2) {
    if (player.mp < SKILL_MP_COST) {
      socket.emit("combat:log", `Nepakanka MP (reikia ${SKILL_MP_COST} MP)!`);
      return;
    }
    player.mp -= SKILL_MP_COST;
    damage = Math.round(damage * SKILL_DAMAGE_MULTIPLIER);
  }

  player.rotationY = Math.atan2(monster.x - player.x, monster.z - player.z);
  player.attackTrigger += 1;
  // Kiekvienas monstras gina save, net jei pagal tipą yra pasyvus.
  monster.aggroTargetId = player.id;
  monster.hp = Math.max(0, monster.hp - damage);

  socket.emit("combat:log", `Padarei ${damage} žalos (${monster.name})!`);
  io.emit("combat:damage", {
    id: nextId("dmg"),
    monsterId: monster.id,
    x: monster.x,
    z: monster.z,
    damage,
    isSkill: skillSlot === 2,
  });

  if (monster.hp > 0) return;

  monster.isDead = true;
  monster.aggroTargetId = null;
  const gainedXp = monster.level * 35;
  const leveledUp = grantXp(player, gainedXp);

  emitSystemMessage(`${player.name} nugalėjo ${monster.name} (+${gainedXp} XP)!`);
  if (leveledUp) {
    emitSystemMessage(`${player.name} pasiekė ${player.level} lygį!`);
  }
  scheduleMonsterRespawn(monster);
}

function killPlayer(player) {
  player.hp = 0;
  player.pendingAttack = null;
  player.targetX = player.x;
  player.targetZ = player.z;
  emitSystemMessage(`${player.name} žuvo.`);

  const timer = setTimeout(() => {
    respawnTimers.delete(player.id);
    if (!players.has(player.id)) return;
    player.hp = player.maxHp;
    player.mp = player.maxMp;
    player.x = player.targetX = PLAYER_RESPAWN_POINT.x;
    player.z = player.targetZ = PLAYER_RESPAWN_POINT.z;
  }, PLAYER_RESPAWN_DELAY_MS);
  respawnTimers.set(player.id, timer);
}

// =====================================================================
// Serveris
// =====================================================================
const httpServer = createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, players: players.size }));
    return;
  }
  res.writeHead(404);
  res.end();
});

const io = new Server(httpServer, {
  cors: { origin: CORS_ORIGINS, methods: ["GET", "POST"] },
});

io.on("connection", (socket) => {
  console.log(`[server] connected: ${socket.id}`);
  let lastChatAt = 0;

  socket.on("player:join", (payload) => {
    if (players.has(socket.id)) return;
    const { name, charClass } = payload ?? {};
    const safeClass = Object.hasOwn(CLASS_BASE_STATS, charClass) ? charClass : "Warrior";
    const stats = CLASS_BASE_STATS[safeClass];
    const safeName =
      typeof name === "string" && name.trim().length > 0
        ? name.trim().slice(0, 18)
        : `Hero_${socket.id.slice(0, 4)}`;

    const spawnX = (Math.random() - 0.5) * 8;
    const spawnZ = (Math.random() - 0.5) * 8;

    const player = {
      id: socket.id,
      name: safeName,
      charClass: safeClass,
      x: spawnX,
      z: spawnZ,
      targetX: spawnX,
      targetZ: spawnZ,
      rotationY: 0,
      hp: stats.maxHp,
      maxHp: stats.maxHp,
      mp: stats.maxMp,
      maxMp: stats.maxMp,
      level: 1,
      xp: 0,
      maxXp: 100,
      potions: 5,
      gold: 100,
      inventory: {},
      attackTrigger: 0,
      pendingAttack: null,
    };

    players.set(socket.id, player);
    socket.emit("player:self", publicPlayer(player));
    emitSystemMessage(`${safeName} (${safeClass}) prisijungė į Konstantinopolį.`);
  });

  socket.on("player:move", (payload) => {
    const { x, z } = payload ?? {};
    const player = players.get(socket.id);
    if (!player || player.hp <= 0) return;
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    player.pendingAttack = null;
    player.targetX = clampWorld(x);
    player.targetZ = clampWorld(z);
  });

  socket.on("combat:attack", (payload) => {
    const { monsterId, skillSlot: rawSlot } = payload ?? {};
    const skillSlot = rawSlot === 2 ? 2 : 1;
    const player = players.get(socket.id);
    const monster = monsters.get(monsterId);
    if (!player || player.hp <= 0 || !monster || monster.isDead) return;

    const maxRange = attackRange(player);
    const dist = distance(monster, player);

    if (dist > maxRange) {
      // Automatiškai einame link monstro, kol pasiekiame atakos nuotolį
      player.pendingAttack = { monsterId, skillSlot };
      const ratio = (dist - (maxRange - 0.5)) / dist;
      player.targetX = clampWorld(player.x + (monster.x - player.x) * ratio);
      player.targetZ = clampWorld(player.z + (monster.z - player.z) * ratio);
      socket.emit("combat:log", `Eini link ${monster.name}...`);
      return;
    }

    player.pendingAttack = null;
    executeAttack(socket, player, monster, skillSlot);
  });

  socket.on("player:usePotion", () => {
    const player = players.get(socket.id);
    if (!player || player.hp <= 0) return;
    if (player.potions <= 0) {
      socket.emit("combat:log", "Nebeturi eliksyrų!");
      return;
    }
    player.potions -= 1;
    player.hp = Math.min(player.maxHp, player.hp + POTION_HP);
    player.mp = Math.min(player.maxMp, player.mp + POTION_MP);
    socket.emit("combat:log", `Panaudojai eliksyrą (+${POTION_HP} HP, +${POTION_MP} MP).`);
  });

  socket.on("shop:buy", (payload, acknowledge) => {
    const respond = typeof acknowledge === "function" ? acknowledge : () => {};
    const { shopId, itemId, quantity } = payload ?? {};
    const player = players.get(socket.id);
    const item = Object.hasOwn(SHOP_ITEMS, itemId) ? SHOP_ITEMS[itemId] : null;
    const qty = Number(quantity);

    if (!player || player.hp <= 0 || shopId !== SHOP_ID || !item) {
      respond({ success: false, message: "Ši prekė neparduodama." });
      return;
    }
    if (distance(player, SHOP_POSITION) > SHOP_INTERACT_RANGE) {
      respond({ success: false, message: "Prieik arčiau prekybininko." });
      return;
    }
    if (!Number.isInteger(qty) || qty < 1 || qty > item.maxPerPurchase) {
      respond({ success: false, message: "Netinkamas prekių kiekis." });
      return;
    }

    const total = item.price * qty;
    if (player.gold < total) {
      respond({ success: false, message: "Nepakanka aukso." });
      return;
    }

    player.gold -= total;
    player.potions += qty;
    player.inventory[itemId] = (player.inventory[itemId] || 0) + qty;
    respond({ success: true });
  });

  socket.on("chat:send", (text) => {
    const player = players.get(socket.id);
    if (!player || typeof text !== "string") return;
    const now = Date.now();
    if (now - lastChatAt < CHAT_COOLDOWN_MS) return;
    const clean = text.trim().slice(0, CHAT_MAX_LENGTH);
    if (!clean) return;
    lastChatAt = now;
    io.emit("chat:message", {
      id: nextId("msg"),
      sender: player.name,
      text: clean,
      type: "all",
    });
  });

  socket.on("disconnect", () => {
    const player = players.get(socket.id);
    if (player) {
      players.delete(socket.id);
      clearTimeout(respawnTimers.get(socket.id));
      respawnTimers.delete(socket.id);
      emitSystemMessage(`${player.name} atsijungė.`);
    }
    console.log(`[server] disconnected: ${socket.id}`);
  });
});

// =====================================================================
// Žaidimo ciklas
// =====================================================================
function updatePlayer(player, dt) {
  if (player.hp <= 0) return;

  const remaining = stepToward(player, player.targetX, player.targetZ, PLAYER_SPEED * dt);
  if (remaining === 0) {
    player.x = player.targetX;
    player.z = player.targetZ;
  }

  if (!player.pendingAttack) return;
  const { monsterId, skillSlot } = player.pendingAttack;
  const monster = monsters.get(monsterId);
  if (!monster || monster.isDead) {
    player.pendingAttack = null;
    return;
  }
  if (distance(monster, player) <= attackRange(player)) {
    player.pendingAttack = null;
    player.targetX = player.x;
    player.targetZ = player.z;
    const socket = io.sockets.sockets.get(player.id);
    if (socket) executeAttack(socket, player, monster, skillSlot);
  }
}

function findNearestTarget(monster) {
  let nearest = null;
  let nearestDist = MONSTER_AGGRO_RANGE;
  for (const player of players.values()) {
    if (player.hp <= 0) continue;
    const d = distance(player, monster);
    if (d < nearestDist) {
      nearestDist = d;
      nearest = player;
    }
  }
  return nearest;
}

function updateMonster(monster, dt, now) {
  if (monster.isDead) return;

  const leashDist = Math.hypot(monster.x - monster.spawnX, monster.z - monster.spawnZ);

  // Per toli nuo gimimo vietos – grįžtame ir atgauname gyvybes
  if (leashDist > MONSTER_LEASH_RANGE) {
    monster.aggroTargetId = null;
    monster.targetX = monster.spawnX;
    monster.targetZ = monster.spawnZ;
    stepToward(monster, monster.spawnX, monster.spawnZ, MONSTER_RETURN_SPEED * dt);
    monster.hp = monster.maxHp;
    return;
  }

  let target = monster.aggroTargetId ? players.get(monster.aggroTargetId) : null;
  if (!target || target.hp <= 0) {
    target = null;
    monster.aggroTargetId = null;
  }
  if (!target && AGGRESSIVE_MONSTER_TYPES.has(monster.type)) {
    target = findNearestTarget(monster);
    if (target) monster.aggroTargetId = target.id;
  }

  if (target) {
    const dist = distance(target, monster);
    monster.rotationY = Math.atan2(target.x - monster.x, target.z - monster.z);

    if (dist > MONSTER_ATTACK_RANGE) {
      const step = Math.min(dist - MONSTER_ATTACK_RANGE, MONSTER_CHASE_SPEED * dt);
      monster.x += ((target.x - monster.x) / dist) * step;
      monster.z += ((target.z - monster.z) / dist) * step;
      monster.targetX = target.x;
      monster.targetZ = target.z;
    } else if (now >= monster.nextAttackAt) {
      const damage = Math.max(4, Math.round(monster.level * 2.5));
      target.hp = Math.max(0, target.hp - damage);
      target.rotationY = Math.atan2(monster.x - target.x, monster.z - target.z);
      monster.attackTrigger += 1;
      monster.nextAttackAt = now + MONSTER_ATTACK_COOLDOWN_MS;

      io.emit("combat:damage", {
        id: nextId("dmg"),
        playerId: target.id,
        x: target.x,
        z: target.z,
        damage,
      });
      io.sockets.sockets
        .get(target.id)
        ?.emit("combat:log", `${monster.name} tau smogė už ${damage} žalos!`);

      if (target.hp === 0) {
        monster.aggroTargetId = null;
        killPlayer(target);
      }
    }
    return;
  }

  // Be taikinio – klajojame aplink gimimo vietą
  if (now >= monster.nextWanderAt) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 2 + Math.random() * 5;
    monster.targetX = clampWorld(monster.spawnX + Math.cos(angle) * radius);
    monster.targetZ = clampWorld(monster.spawnZ + Math.sin(angle) * radius);
    monster.nextWanderAt = now + 3000 + Math.random() * 4000;
  }
  stepToward(monster, monster.targetX, monster.targetZ, MONSTER_WANDER_SPEED * dt);
}

const tickTimer = setInterval(() => {
  const dt = TICK_RATE_MS / 1000;
  const now = Date.now();

  for (const player of players.values()) updatePlayer(player, dt);
  for (const monster of monsters.values()) updateMonster(monster, dt, now);

  if (players.size > 0) {
    io.emit("world:state", {
      players: Array.from(players.values(), publicPlayer),
      monsters: Array.from(monsters.values(), publicMonster),
    });
  }
}, TICK_RATE_MS);

httpServer.listen(PORT, () => {
  console.log(`[MMORPG Server] Listening on http://localhost:${PORT}`);
  console.log(`[MMORPG Server] Allowed origins: ${CORS_ORIGINS.join(", ")}`);
});

function shutdown() {
  clearInterval(tickTimer);
  io.close(() => process.exit(0));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
