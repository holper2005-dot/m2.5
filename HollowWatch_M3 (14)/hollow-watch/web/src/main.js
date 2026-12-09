import { Sim } from './sim/sim.js';
import { DT } from './sim/constants.js';
import { eyeHeight } from './sim/pose.js';
import { LEVEL_TEST } from './game/levelTest.js';
import { LEVEL_HOUSE } from './game/levelHouse.js';
import { LocalSession } from './game/session.js';
import { Renderer } from './engine/renderer.js';
import { Input } from './input/input.js';
import { bindKeyboard } from './input/keyboard.js';
import { bindTouch } from './input/touch.js';
import { Ui } from './game/ui.js';
import { listDrawables, drawStateFor, GHOST_DRAWABLE, ghostDrawState } from './game/drawables.js';

const params = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
function fail(e) { console.error(e); const el = $('err'); el.textContent = String(e && e.message || e); el.style.display = 'flex'; }
addEventListener('error', e => fail(e.error || e.message));

// Quality presets (Android defaults to "med"). ?q=low|med|high, ?scale=0.7 overrides resolution.
const QUALITY = { low: { scale: 0.6, shadowSize: 512 }, med: { scale: 0.85, shadowSize: 1024 }, high: { scale: 1, shadowSize: 1024 } };

try {
  const level = params.get('level') === 'test' ? LEVEL_TEST : LEVEL_HOUSE;       // ?level=test = the M1 test rooms
  const sim = new Sim({ level, seed: parseInt(params.get('seed') || '12345', 10) });
  sim.addPlayer(1);
  const session = new LocalSession(sim, 1);
  const input = new Input(), canvas = $('game');
  const ui = new Ui(session, { touch: matchMedia('(pointer: coarse)').matches });
  const hooks = { onUse: () => ui.consumeUse(), onBag: () => ui.toggleBag(), onEscape: () => ui.consumeUse() };
  bindKeyboard(input, canvas, v => $('btn-crouch').classList.toggle('on', v), hooks);
  bindTouch(input, hooks);

  const q = QUALITY[params.get('q') || 'med'] || QUALITY.med;
  const drawables = [...listDrawables(sim.world), GHOST_DRAWABLE];
  const renderer = new Renderer(canvas, level, { scale: parseFloat(params.get('scale') || q.scale), shadowSize: q.shadowSize, drawables });

  const started = () => {
    $('start').style.display = 'none';
    const el = document.documentElement;
    try { el.requestFullscreen && el.requestFullscreen().catch(() => {}); } catch (_) {}
    try { screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {}); } catch (_) {}
  };
  if (params.has('test')) $('start').style.display = 'none'; else $('start').addEventListener('pointerdown', started, { once: true });
  if (params.has('debug') || params.has('test')) { $('debug').style.display = 'block'; window.__game = { sim, session, input, renderer, ui }; }

  const draw = [];
  let acc = 0, last = performance.now(), fpsT = last, fpsN = 0, fps = 0;
  function frame(now) {
    acc += Math.min(0.25, (now - last) / 1000); last = now;
    while (acc >= DT) { session.tick(input.sample(ui.blocking)); ui.onEvents(sim.events); acc -= DT; }
    const a = acc / DT, p = session.local, pr = session.prev, focus = sim.focusFor(1);
    ui.setFocus(focus); ui.tick();
    draw.length = 0;
    for (const id of sim.world.defs.keys()) {
      const d = drawStateFor(sim, id); if (!d) continue;
      d.glow = focus && focus.id === id ? 1 : 0; draw.push(d);
    }
    const ghostDraw = ghostDrawState(sim.ghost); if (ghostDraw) draw.push(ghostDraw);
    renderer.render({
      eye: [pr.x + (p.x - pr.x) * a, pr.eye + (eyeHeight(p) - pr.eye) * a, pr.z + (p.z - pr.z) * a],
      yaw: p.yaw, pitch: p.pitch, flashlightOn: p.flashlightOn, lights: sim.activeLights(), draw,
    }, now / 1000);
    const fill = $('stamina-fill'); fill.style.width = (p.stamina * 100).toFixed(0) + '%'; fill.classList.toggle('exhausted', p.exhausted);
    fpsN++; if (now - fpsT > 500) {
      fps = fpsN * 1000 / (now - fpsT); fpsN = 0; fpsT = now; const s = renderer.stats;
      $('debug').textContent = `fps ${fps.toFixed(0)}  tick ${sim.tick}  pos ${p.x.toFixed(2)},${p.z.toFixed(2)}  stamina ${p.stamina.toFixed(2)}  draws ${s.draws}  culled ${s.culledChunks}/${s.chunks}`;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
} catch (e) { fail(e); }
