import { DT } from './constants.js';
import { World } from './world.js';
import { Rng } from './rng.js';
import { createPlayer, stepPlayer, NEUTRAL_CMD } from './player.js';
import { initObjectState, doorObbs, updateObjects, findFocus } from './objects.js';
import { createGhost, stepGhost, ghostSnapshot, restoreGhost } from './ghost.js';

// Pure, DOM-free simulation. Fixed timestep, commands in -> state out.
// Multiplayer plan: the host runs this; clients send commands and receive snapshots.
export class Sim {
  constructor({ level, seed = 1 }) {
    this.world = new World(level);
    this.rng = new Rng(seed);
    this.tick = 0;
    this.players = new Map();
    this.events = [];
    this.state = initObjectState(this.world);   // id -> mutable state of every interactable
    this.obbs = doorObbs(this);                 // current door leaves (collision)
    this.ghost = createGhost(this.world, this.rng);
  }
  addPlayer(id) {
    if (this.players.has(id)) throw new Error('duplicate player ' + id);
    const p = createPlayer(id, this.world.spawn);
    this.players.set(id, p);
    return p;
  }
  removePlayer(id) { this.players.delete(id); }

  // cmds: Map<playerId, command>. Players are stepped in ascending id order, then objects animate.
  step(cmds) {
    this.events.length = 0;
    const ids = [...this.players.keys()].sort((a, b) => a - b);
    for (const id of ids) {
      stepPlayer(this.players.get(id), (cmds && cmds.get(id)) || NEUTRAL_CMD, this.world, DT, this.events, this.tick, this);
    }
    updateObjects(this, DT);
    stepGhost(this, DT, this.events);
    this.obbs = doorObbs(this);
    this.tick++;
  }

  focusFor(id) { const p = this.players.get(id); return p ? findFocus(this, p) : null; }

  // Lights currently on (a light with a switch follows that switch).
  activeLights() { return this.world.lights.filter(l => !l.switch || this.state.get(l.switch).on); }

  snapshot() {
    const ids = [...this.players.keys()].sort((a, b) => a - b);
    const oids = [...this.state.keys()].sort();
    return {
      tick: this.tick, rng: this.rng.s, ghost: ghostSnapshot(this.ghost),
      players: ids.map(id => { const p = this.players.get(id); return { ...p, inv: [...p.inv] }; }),
      objects: oids.map(id => ({ id, ...this.state.get(id) })),
    };
  }
  // Rebuild state from a snapshot (save games, late-joining clients).
  restore(snap) {
    this.tick = snap.tick; this.rng.s = snap.rng >>> 0; this.events.length = 0;
    this.ghost = restoreGhost(snap.ghost);
    this.players = new Map(snap.players.map(p => [p.id, { ...p, inv: [...p.inv] }]));
    for (const o of snap.objects) { const { id, ...rest } = o; this.state.set(id, { ...rest }); }
    this.obbs = doorObbs(this);
  }
  // FNV-1a over quantised state, for determinism tests / desync detection.
  hash() {
    let h = 2166136261;
    const mix = v => { h ^= v | 0; h = Math.imul(h, 16777619) >>> 0; };
    const mixStr = s => { for (let i = 0; i < s.length; i++) mix(s.charCodeAt(i)); mix(0); };
    const snap = this.snapshot();
    mix(snap.tick); mix(snap.rng);
    if (snap.ghost) { const g = snap.ghost; for (const k of ['x','z','speed','modeTimer','eventTimer','huntTimer','cooldown','manifestationTimer']) mix(Math.round(g[k] * 1e4)); mixStr(g.id); mixStr(g.mode); mixStr(g.room); mixStr(g.targetRoom); mix(g.visible ? 1 : 0); mix(g.eventsCount); }
    for (const p of snap.players) {
      for (const k of ['x', 'z', 'yaw', 'pitch', 'vx', 'vz', 'crouchT', 'stamina', 'recoverTimer']) mix(Math.round(p[k] * 1e4));
      mix(p.id); mix(p.exhausted ? 1 : 0); mix(p.sprinting ? 1 : 0); mix(p.flashlightOn ? 1 : 0);
      p.inv.forEach(mixStr);
    }
    for (const o of snap.objects) {
      mixStr(o.id);
      for (const k of Object.keys(o)) {
        if (k === 'id') continue; const v = o[k];
        mixStr(k); typeof v === 'number' ? mix(Math.round(v * 1e4)) : typeof v === 'string' ? mixStr(v) : mix(v ? 1 : 0);
      }
    }
    return h >>> 0;
  }
}
