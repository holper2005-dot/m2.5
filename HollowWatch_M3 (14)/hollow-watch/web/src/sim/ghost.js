// Deterministic single-ghost AI for M3. All randomness comes from Sim.rng.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const center = r => ({ x: (r.rect[0] + r.rect[2]) / 2, z: (r.rect[1] + r.rect[3]) / 2 });

export function roomAt(world, x, z) {
  return world.rooms.find(r => x >= r.rect[0] && x <= r.rect[2] && z >= r.rect[1] && z <= r.rect[3])?.id || world.rooms[0]?.id;
}
function roomById(world, id) { return world.rooms.find(r => r.id === id); }
function roomGraph(world) {
  const graph = new Map(world.rooms.map(r => [r.id, []]));
  for (const d of world.defs.values()) if (d.type === 'door' && d.passA && d.passB) {
    const a = roomAt(world, ...d.passA), b = roomAt(world, ...d.passB);
    if (a && b && a !== b) { graph.get(a)?.push({ room: b, from: d.passA, to: d.passB }); graph.get(b)?.push({ room: a, from: d.passB, to: d.passA }); }
  }
  return graph;
}
function route(world, from, to) {
  if (from === to) return [];
  const graph = roomGraph(world), q = [from], prev = new Map([[from, null]]);
  while (q.length) {
    const id = q.shift();
    for (const e of graph.get(id) || []) if (!prev.has(e.room)) { prev.set(e.room, { room: id, edge: e }); q.push(e.room); }
  }
  if (!prev.has(to)) return [];
  const edges = []; let cur = to;
  while (cur !== from) { const p = prev.get(cur); edges.push(p.edge); cur = p.room; }
  edges.reverse();
  const points = [];
  for (const e of edges) points.push({ x: e.from[0], z: e.from[1] }, { x: e.to[0], z: e.to[1] });
  const c = center(roomById(world, to)); points.push(c); return points;
}
export function createGhost(world, rng) {
  if (!world.rooms || world.rooms.length === 0) return null;
  const room = rng.pick(world.rooms);
  const p = center(room);
  return { id: 'ghost.main', x: p.x, z: p.z, room: room.id, targetRoom: room.id,
    mode: 'roam', visible: false, speed: 1.05, waypoint: null, route: [],
    modeTimer: 2, eventTimer: 5, huntTimer: 0, cooldown: 0, manifestationTimer: 0,
    lastSeen: { x: p.x, z: p.z }, eventsCount: 0 };
}
function chooseRoom(sim, avoid = null) {
  const choices = sim.world.rooms.filter(r => r.id !== avoid);
  return sim.rng.pick(choices.length ? choices : sim.world.rooms);
}
function setDestination(sim, roomId) {
  const g = sim.ghost; g.targetRoom = roomId;
  g.route = route(sim.world, g.room, roomId);
  if (!g.route.length) { const r = roomById(sim.world, roomId); if (r) g.route = [center(r)]; }
  g.waypoint = g.route.shift() || center(roomById(sim.world, roomId));
}
function moveGhost(sim, dt, target, events) {
  const g = sim.ghost; if (!g.waypoint) return;
  const dx = g.waypoint.x - g.x, dz = g.waypoint.z - g.z, d = Math.hypot(dx, dz);
  if (d < 0.18) {
    g.x = g.waypoint.x; g.z = g.waypoint.z;
    if (g.route.length) g.waypoint = g.route.shift();
    else { g.waypoint = null; g.room = roomAt(sim.world, g.x, g.z); }
    return;
  }
  const speed = g.mode === 'hunt' ? 2.15 : g.speed;
  const step = Math.min(d, speed * dt), nx = g.x + dx / d * step, nz = g.z + dz / d * step;
  // Ghost phases through door leaves, but never through solid walls/furniture.
  const [rx, rz] = sim.world.resolveCircle(nx, nz, 0.20, null);
  if (Math.hypot(rx - g.x, rz - g.z) < 0.002 && g.mode !== 'hunt') {
    g.waypoint = null; g.room = roomAt(sim.world, g.x, g.z);
  } else { g.x = rx; g.z = rz; }
  g.room = roomAt(sim.world, g.x, g.z) || g.room;
}
export function stepGhost(sim, dt, events) {
  const g = sim.ghost; if (!g) return;
  const player = [...sim.players.values()].sort((a,b)=>a.id-b.id)[0];
  if (!player) return;
  const d = dist(g, player);
  g.eventTimer -= dt; g.modeTimer -= dt;
  if (g.manifestationTimer > 0) { g.manifestationTimer = Math.max(0, g.manifestationTimer - dt); if (!g.manifestationTimer) g.visible = false; }

  if (g.mode !== 'hunt' && g.cooldown <= 0 && d < 4.2) {
    g.mode = 'hunt'; g.huntTimer = 9; g.visible = true; g.manifestationTimer = 0;
    g.lastSeen = { x: player.x, z: player.z }; g.eventsCount++;
    events.push({ type: 'ghost_hunt_started', ghost: g.id, tick: sim.tick });
  }
  if (g.mode === 'hunt') {
    g.huntTimer -= dt; g.lastSeen = { x: player.x, z: player.z };
    if (!g.waypoint || g.modeTimer <= 0) { g.waypoint = { x: player.x, z: player.z }; g.modeTimer = 0.35; }
    moveGhost(sim, dt, player, events);
    if (g.huntTimer <= 0 || d < 0.65) {
      g.mode = 'cooldown'; g.cooldown = 7; g.visible = false; g.waypoint = null; g.route = [];
      events.push({ type: 'ghost_hunt_ended', ghost: g.id, tick: sim.tick });
    }
    return;
  }
  if (g.mode === 'cooldown') {
    g.cooldown -= dt;
    if (g.cooldown <= 0) { g.mode = 'roam'; g.modeTimer = 1; }
    return;
  }
  if (g.mode === 'roam') {
    if (!g.waypoint || g.modeTimer <= 0) { const r = chooseRoom(sim, g.room); setDestination(sim, r.id); g.modeTimer = sim.rng.range(5, 9); }
    moveGhost(sim, dt, player, events);
  } else if (g.mode === 'investigate') moveGhost(sim, dt, player, events);

  if (g.eventTimer <= 0) {
    g.eventTimer = sim.rng.range(7, 13); g.visible = true; g.manifestationTimer = 1.4;
    g.eventsCount++;
    const kind = sim.rng.pick(['manifestation', 'whisper', 'object_disturbance', 'light_flicker']);
    events.push({ type: 'paranormal_event', kind, ghost: g.id, room: g.room, tick: sim.tick });
  }
}
export function ghostSnapshot(g) { return g ? { ...g, lastSeen: { ...g.lastSeen }, waypoint: g.waypoint && { ...g.waypoint }, route: g.route.map(p => ({ ...p })) } : null; }
export function restoreGhost(g) { return g ? { ...g, lastSeen: { ...g.lastSeen }, waypoint: g.waypoint && { ...g.waypoint }, route: g.route.map(p => ({ ...p })) } : null; }
