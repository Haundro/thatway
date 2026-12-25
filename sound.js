// The sound of the page. No audio is opened before the first press; what is heard, and when, is worked out in hear.js. All sounds are our own (page_sound.py).
import * as H from './hear.js';
const LAP = [H.fadeIn(129), H.fadeOut(129)];
/** Reads the five files. A page may not open real audio before somebody presses something, so one that only counts unpacks them. */
export async function load(dir = './sound/') {
  const off = new OfflineAudioContext(2, 1, 48000), twice = go => go().catch(() => new Promise(r => setTimeout(r, 1000)).then(go)), get = f => fetch(dir + f).then(r => { if (!r.ok) throw new Error(f + ' ' + r.status); return r }), buf = f => twice(() => get(f + '.mp3').then(r => r.arrayBuffer())).then(b => off.decodeAudioData(b));
  const [flat, round, air, bits, where] = await Promise.all([buf('flat'), buf('round'), buf('air'), buf('bits'), twice(() => get('bits.json').then(r => r.json()))]); return { flat, round, air, bits, where };
}
/** Plays into any audio context, also into one that only counts (listen.mjs). Every time is a second of that context's clock. */
export class Desk {
  constructor(ctx, bank, now = ctx.currentTime) {
    const gain = (to, v) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g }, lid = ctx.createDynamicsCompressor(); Object.entries({ threshold: -5, knee: 4, ratio: 14, attack: 0.002, release: 0.18 }).forEach(([k, v]) => lid[k].value = v); lid.connect(ctx.destination);          // the lid: nothing gets louder than this
    Object.assign(this, { ctx, bank, gain, out: gain(lid, 0.85), music: null, lapsed: now, blown: -1, air0: now + 0.1, count: 0 }); this.wind = gain(this.out, 0); this.breeze = -1;
  }
  start(buffer, to, when, from = 0, long = buffer.duration, rate = 1) { const s = this.ctx.createBufferSource(); s.buffer = buffer; s.playbackRate.value = rate; s.connect(to); s.start(when, from, long); this.count++; return s }
  play(e, now) { const w = this.bank.where[e.name]; if (!w) return; const p = this.ctx.createStereoPanner(); p.pan.value = e.side; p.connect(this.out); this.start(this.bank.bits, this.gain(p, w[2] * e.gain), now + 0.005 + e.wait, w[0] - 0.02, w[1] + 0.06, e.rate) }
  /** Another music: the old one goes in a breath, the new one comes after its rest. */
  change({ kind, rest }, now) { if (this.music?.kind === kind) return; for (const [s, g] of this.music?.live || []) { g.gain.setTargetAtTime(0, now, 0.16); s.stop(now + 1.4) } this.music = { kind, began: now + rest, done: -1, live: [] } }
  blow(k, now) { if (Math.abs(k - this.breeze) > 0.02 || (k !== this.breeze && (k === 0 || k === 1))) { this.breeze = k; this.wind.gain.setTargetAtTime(k * 0.55, now, 0.5) } }
  /** Puts down what begins within the next moment. */
  tick(now, ahead = 0.6) {
    const m = this.music, a = Math.min(this.lapsed, now), b = now + ahead; if (m) for (const [k, when] of H.starts(m.began, H.TUNE.every, a, b)) if (k > m.done) { m.done = k; const g = this.gain(this.out, 1); m.live = [...m.live.slice(-1), [this.start(this.bank[m.kind], g, Math.max(when, now + 0.01)), g]] }
    const { long, over } = H.AIR; for (const [k, when] of H.starts(this.air0, long - over, a, b)) if (k > this.blown) { this.blown = k; const at = Math.max(when, now + 0.01), g = this.gain(this.wind, 0); g.gain.setValueCurveAtTime(LAP[0], at, over); g.gain.setValueCurveAtTime(LAP[1], at + long - over, over); this.start(this.bank.air, g, at, 0, long) } this.lapsed = b;
  }
  /** One look at the town. */
  hear(was, is, now) { for (const e of H.heard(was, is)) this.play(e, now); this.change(H.music(is.t, is.going, is.end), now); this.blow(H.air(is.t) * (is.mode === 'ar' ? 0.4 : 1), now); this.tick(now) }
  loud(on, now) { this.out.gain.setTargetAtTime(on ? 0.85 : 0, now, 0.04) }
}
/** see(): what the town looks like now. button: turns the sound off and on. away(): nobody is looking. */
export function sound({ see, button, away }) {
  let ctx = null, bank = null, desk = null, was = null, on = true, sleep = 0, why = ''; load().then(b => bank = b, e => why = e.message);
  const wake = () => { if (why || !on || away()) return; ctx ??= new AudioContext({ latencyHint: 'interactive' }); clearTimeout(sleep); if (ctx.state !== 'running') ctx.resume().catch(() => { }); desk?.loud(true, ctx.currentTime) }, rest = () => { if (!ctx) return; desk?.loud(false, ctx.currentTime); clearTimeout(sleep); sleep = setTimeout(() => ctx.suspend(), 250) };
  for (const n of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(n, e => { if (e.target !== button) wake() }, { passive: true }); document.addEventListener('visibilitychange', () => away() ? rest() : ctx && wake());
  button.onclick = e => { on = !on; button.setAttribute('aria-pressed', on); on ? wake() : rest(); if (e.detail) button.blur() }; button.onkeydown = e => { if (e.code === 'Space' || e.code === 'Enter') e.stopPropagation() };          // who pressed it with the mouse goes on walking with the keys
  return { frame() { const is = see(); if (ctx?.state === 'running' && bank) { const now = ctx.currentTime; if (!desk) { desk = new Desk(ctx, bank, now); button.hidden = false } desk.hear(was, is, now) } else H.heard(was, is); was = is }, state: () => ({ made: !!ctx, ready: !!bank, runs: ctx?.state === 'running', on, begun: desk?.count || 0, music: desk?.music?.kind || null, why }) };
}
