import { STR, nameOf } from './strings.js';

// HUD layer: interaction prompt, toasts, keys row, inventory panel, note reader.
// Reads game state through the session; never mutates the simulation.
export class Ui {
  constructor(session, { touch = false } = {}) {
    this.session = session; this.touch = touch;
    this.$ = id => document.getElementById(id);
    this.noteOpen = false; this.bagOpen = false; this.promptText = ''; this.toastTimer = 0; this.keysSig = '';
    this.$('note').addEventListener('pointerdown', e => { e.preventDefault(); this.closeNote(); });
    this.$('bag').addEventListener('pointerdown', e => { if (e.target === this.$('bag')) this.closeBag(); });   // tap the dim background
    this.$('bag-close').addEventListener('pointerdown', e => { e.preventDefault(); this.closeBag(); });
    this.renderKeys();
  }
  get blocking() { return this.noteOpen || this.bagOpen; }
  get inv() { return this.session.local.inv; }
  state(id) { return this.session.sim.state.get(id); }
  def(id) { return this.session.sim.world.defs.get(id); }

  // Called by the Use button / E key before the game sees it. Returns true if the press was consumed.
  consumeUse() { if (this.noteOpen) { this.closeNote(); return true; } if (this.bagOpen) { this.closeBag(); return true; } return false; }

  setFocus(f) {
    let text = '', cls = '';
    if (f) {
      const name = nameOf(f.id), verb = STR.verbs[f.action] || '';
      text = `${this.touch ? '' : '[E] '}${verb} — ${name}`;
      if (f.action === 'locked' || f.action === 'stuck') cls = 'locked';
    }
    if (text === this.promptText && !f) return;
    const el = this.$('prompt');
    if (text !== el.textContent) el.textContent = text;
    el.className = text ? cls : 'hidden'; this.promptText = text;
  }

  toast(msg) {
    const el = this.$('toast'); el.textContent = msg; el.classList.add('show');
    clearTimeout(this.toastTimer); this.toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  onEvents(events) {
    const me = this.session.id;
    for (const e of events) {
      if (e.player !== me) continue;
      if (e.type === 'fail') this.toast(e.reason === 'stuck' ? STR.toast.stuck : STR.toast.locked.replace('{key}', nameOf(e.keyId)));
      else if (e.type === 'unlock') this.toast(STR.toast.unlock.replace('{key}', nameOf(e.keyId)));
      else if (e.type === 'pickup') { this.renderKeys(); if (e.kind === 'key') this.toast(STR.toast.pickupKey.replace('{name}', nameOf(e.id))); else this.toast(STR.toast.pickupNote); if (this.bagOpen) this.renderBag(); }
      else if (e.type === 'note_read') this.showNote(e.id);
    }
  }

  // ----- keys row (always visible) -----
  renderKeys() {
    const keys = this.inv.filter(id => this.def(id).kind === 'key');
    const sig = keys.map(id => id + (this.state(id).used ? '*' : '')).join('|');
    if (sig === this.keysSig) return; this.keysSig = sig;
    const el = this.$('keys'); el.replaceChildren();
    for (const id of keys) { const s = document.createElement('span'); s.className = 'key' + (this.state(id).used ? ' used' : ''); s.textContent = nameOf(id); el.appendChild(s); }
  }
  tick() { this.renderKeys(); }

  // ----- inventory -----
  toggleBag() { this.bagOpen ? this.closeBag() : this.openBag(); }
  openBag() { if (this.noteOpen) return; this.bagOpen = true; this.renderBag(); this.$('bag').classList.add('open'); this.$('btn-bag').classList.add('on'); }
  closeBag() { this.bagOpen = false; this.$('bag').classList.remove('open'); this.$('btn-bag').classList.remove('on'); }
  renderBag() {
    const keysEl = this.$('bag-keys'), notesEl = this.$('bag-notes'); keysEl.replaceChildren(); notesEl.replaceChildren();
    const row = (parent, text, cls, onTap) => { const d = document.createElement('div'); d.className = 'row ' + cls; d.textContent = text; if (onTap) d.addEventListener('pointerdown', e => { e.preventDefault(); onTap(); }); parent.appendChild(d); };
    const keys = this.inv.filter(id => this.def(id).kind === 'key'), notes = this.inv.filter(id => this.def(id).kind === 'note');
    if (!keys.length) row(keysEl, STR.ui.noKeys, 'empty');
    for (const id of keys) row(keysEl, nameOf(id) + (this.state(id).used ? ` (${STR.ui.used})` : ''), this.state(id).used ? 'used' : '');
    if (!notes.length) row(notesEl, STR.ui.empty, 'empty');
    for (const id of notes) row(notesEl, nameOf(id), 'tap', () => this.showNote(id));
  }

  // ----- note reader -----
  showNote(id) {
    this.noteOpen = true; this.$('note-title').textContent = nameOf(id); this.$('note-text').textContent = STR.notes[id] || '';
    this.$('note').classList.add('open');
  }
  closeNote() { this.noteOpen = false; this.$('note').classList.remove('open'); }
}
