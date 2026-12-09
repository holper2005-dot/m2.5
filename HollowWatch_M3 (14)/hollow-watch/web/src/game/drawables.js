import { doorPose, containerOffset } from '../sim/objects.js';

// Visual description of every interactable + the per-frame model matrices derived from sim state.
const KEY = [
  { min: [-0.07, 0, -0.006], max: [0.05, 0.012, 0.006], mat: 'brass' },
  { min: [0.05, 0, -0.02], max: [0.10, 0.012, 0.02], mat: 'brass' },
  { min: [-0.07, 0, 0.006], max: [-0.04, 0.012, 0.02], mat: 'brass' },
];
const NOTE = [{ min: [-0.1, 0, -0.075], max: [0.1, 0.004, 0.075], mat: 'paper' }];

export function drawableParts(def) {
  switch (def.type) {
    case 'door': {
      const w = def.width;
      return [{ min: [0, 0, -0.025], max: [w, 2.0, 0.025], mat: 'door' },
        { min: [w - 0.14, 0.95, 0.025], max: [w - 0.06, 1.0, 0.06], mat: 'brass' },
        { min: [w - 0.14, 0.95, -0.06], max: [w - 0.06, 1.0, -0.025], mat: 'brass' }];
    }
    case 'item': return def.kind === 'key' ? KEY : NOTE;
    default: return def.parts;               // containers and switches carry their own geometry
  }
}
export const listDrawables = world => [...world.defs].map(([id, def]) => ({ id, parts: drawableParts(def) }));

const models = new Map();
const model = id => { let m = models.get(id); if (!m) { m = new Float32Array(16); models.set(id, m); } m.fill(0); m[5] = 1; m[15] = 1; return m; };

// Returns { id, model, c:[x,y,z], r } or null when the object is not drawn (e.g. in an inventory).
export function drawStateFor(sim, id) {
  const def = sim.world.defs.get(id), st = sim.state.get(id), m = model(id);
  switch (def.type) {
    case 'door': {
      const o = doorPose(def, st.t);
      m[0] = o.ux; m[2] = o.uz; m[8] = -o.uz; m[10] = o.ux; m[12] = def.hinge[0]; m[14] = def.hinge[1];
      return { id, model: m, c: [o.cx, 1.0, o.cz], r: 1.1 };
    }
    case 'container': {
      const o = containerOffset(def, st); m[0] = m[10] = 1; m[12] = o[0]; m[13] = o[1]; m[14] = o[2];
      return { id, model: m, c: [def.ip[0] + o[0], def.ip[1] + o[1], def.ip[2] + o[2]], r: 1.0 };
    }
    case 'switch': m[0] = m[10] = 1; return { id, model: m, c: def.pos, r: 0.3 };
    case 'item': {
      let p = def.pos;
      if (st.loc.startsWith('cont:')) {
        const cd = sim.world.defs.get(st.loc.slice(5)), cs = sim.state.get(st.loc.slice(5));
        if (cs.t < 0.02) return null;
        const o = containerOffset(cd, cs); p = [p[0] + o[0] - cd.slide[0], p[1] + o[1] - cd.slide[1], p[2] + o[2] - cd.slide[2]];
      } else if (st.loc !== 'world') return null;
      const c = Math.cos(def.yaw || 0), s = Math.sin(def.yaw || 0);
      m[0] = c; m[2] = -s; m[8] = s; m[10] = c; m[12] = p[0]; m[13] = p[1]; m[14] = p[2];
      return { id, model: m, c: p, r: 0.3 };
    }
  }
  return null;
}

// M3 apparition: simple low-poly silhouette, positioned by the deterministic simulation.
export const GHOST_DRAWABLE = { id: 'ghost.main', parts: [
  { min: [-0.24, 0.35, -0.13], max: [0.24, 1.48, 0.13], mat: 'plastic' },
  { min: [-0.19, 1.42, -0.18], max: [0.19, 1.80, 0.18], mat: 'plastic' },
  { min: [-0.39, 0.58, -0.10], max: [-0.23, 1.32, 0.10], mat: 'plastic' },
  { min: [0.23, 0.58, -0.10], max: [0.39, 1.32, 0.10], mat: 'plastic' },
] };
export function ghostDrawState(ghost) {
  if (!ghost || !ghost.visible) return null;
  const model = new Float32Array(16); model[0] = model[5] = model[10] = model[15] = 1;
  model[12] = ghost.x; model[13] = 0; model[14] = ghost.z;
  return { id: 'ghost.main', model, c: [ghost.x, 0.9, ghost.z], r: 1.1, glow: 0.45 };
}
