import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../../web/src/sim/sim.js';
import { LEVEL_HOUSE } from '../../web/src/game/levelHouse.js';

function make(seed = 123) { const s = new Sim({ level: LEVEL_HOUSE, seed }); s.addPlayer(1); return s; }

test('M3 ghost is created with a stable unique id and valid house room', () => {
  const s = make();
  assert.equal(s.ghost.id, 'ghost.main');
  assert.ok(LEVEL_HOUSE.rooms.some(r => r.id === s.ghost.room));
  assert.ok(Number.isFinite(s.ghost.x) && Number.isFinite(s.ghost.z));
});

test('ghost AI is deterministic for equal seeds and equal commands', () => {
  const a = make(77), b = make(77);
  for (let i = 0; i < 900; i++) { a.step(new Map()); b.step(new Map()); }
  assert.equal(a.hash(), b.hash());
});

test('ghost starts a hunt when it gets close to the player', () => {
  const s = make(); const p = s.players.get(1);
  s.ghost.x = p.x + 2; s.ghost.z = p.z; s.ghost.room = 'hall';
  s.step(new Map());
  assert.equal(s.ghost.mode, 'hunt');
  assert.ok(s.events.some(e => e.type === 'ghost_hunt_started'));
});

test('ghost state survives snapshot restore and continues deterministically', () => {
  const a = make(91);
  for (let i = 0; i < 240; i++) a.step(new Map());
  const snap = JSON.parse(JSON.stringify(a.snapshot()));
  const b = make(1); b.restore(snap);
  assert.equal(a.hash(), b.hash());
  for (let i = 0; i < 300; i++) { a.step(new Map()); b.step(new Map()); }
  assert.equal(a.hash(), b.hash());
});
