// Touch UI: floating move stick (left), drag-to-look (right), action buttons.
// Uses Pointer Events with per-pointer tracking so move + look + buttons work simultaneously.
const STICK_RADIUS = 64, DEADZONE = 0.12, LOOK_SENS = 0.0042;

// hooks: { onUse() -> true if the press was consumed by a menu, onBag() }
export function bindTouch(input, hooks = {}) {
  const $ = id => document.getElementById(id);
  const zoneMove = $('zone-move'), zoneLook = $('zone-look'), base = $('stick-base'), knob = $('stick-knob');
  let moveId = null, ox = 0, oy = 0, lookId = null, lx = 0, ly = 0;

  zoneMove.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || moveId !== null) return;
    moveId = e.pointerId; zoneMove.setPointerCapture(e.pointerId); ox = e.clientX; oy = e.clientY;
    base.style.cssText = `display:block;left:${ox}px;top:${oy}px`; knob.style.transform = 'translate(-50%,-50%)';
  });
  zoneMove.addEventListener('pointermove', e => {
    if (e.pointerId !== moveId) return;
    let dx = e.clientX - ox, dy = e.clientY - oy; const len = Math.hypot(dx, dy);
    if (len > STICK_RADIUS) { dx *= STICK_RADIUS / len; dy *= STICK_RADIUS / len; }
    knob.style.transform = `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px))`;
    let x = dx / STICK_RADIUS, z = -dy / STICK_RADIUS; const m = Math.hypot(x, z);
    if (m < DEADZONE) { x = z = 0; } else { const k = (m - DEADZONE) / (1 - DEADZONE) / m; x *= k; z *= k; }
    input.touch.x = x; input.touch.z = z;
  });
  const endMove = e => { if (e.pointerId !== moveId) return; moveId = null; input.touch.x = input.touch.z = 0; base.style.display = 'none'; };
  zoneMove.addEventListener('pointerup', endMove); zoneMove.addEventListener('pointercancel', endMove);

  zoneLook.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || lookId !== null) return;
    lookId = e.pointerId; zoneLook.setPointerCapture(e.pointerId); lx = e.clientX; ly = e.clientY;
  });
  zoneLook.addEventListener('pointermove', e => {
    if (e.pointerId !== lookId) return;
    input.addLook(e.clientX - lx, e.clientY - ly, LOOK_SENS); lx = e.clientX; ly = e.clientY;
  });
  const endLook = e => { if (e.pointerId === lookId) lookId = null; };
  zoneLook.addEventListener('pointerup', endLook); zoneLook.addEventListener('pointercancel', endLook);

  const hold = (el, set) => {
    el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); set(true); el.classList.add('on'); });
    const up = () => { set(false); el.classList.remove('on'); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  const tap = (el, fn) => el.addEventListener('pointerdown', e => { e.preventDefault(); fn(); });

  hold($('btn-sprint'), v => { input.sprintTouch = v; });
  tap($('btn-crouch'), () => { input.crouch = !input.crouch; $('btn-crouch').classList.toggle('on', input.crouch); });
  tap($('btn-interact'), () => { if (!(hooks.onUse && hooks.onUse())) input.interactPulse = true; });
  tap($('btn-bag'), () => { if (hooks.onBag) hooks.onBag(); });
  tap($('btn-light'), () => { input.flashPulse = true; });
  addEventListener('contextmenu', e => e.preventDefault());
}
