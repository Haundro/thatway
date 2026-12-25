// What there is to hear, worked out from what happens in the town. No audio in here, so all of it can be tested (hear.test.mjs).
export const STEP = 0.72, FALL = 1.2, OPEN = 2.72, AIR = { long: 12, over: 2.5 }, TUNE = { every: 38, long: 18.5 };          // metres a step; seconds after the start of the change when the page begins to fall and when the land lies open; how the air laps over itself; how often the tune comes
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
/** The two halves of a lap: their powers add up to one, so nobody hears the seam. */
export const fadeIn = n => Float32Array.from({ length: n }, (_, i) => Math.sin(i / (n - 1) * Math.PI / 2)), fadeOut = n => fadeIn(n).reverse();
/** Beginnings of something that comes again every so many seconds, as far as they lie in [a, b): [which, when]. */
export function starts(began, every, a, b) { const out = []; for (let k = Math.max(0, Math.ceil((a - began) / every - 1e-9)); began + k * every < b - 1e-9; k++) out.push([k, began + k * every]); return out }
/** How far to the side (-1 left, 1 right) and how loud (0 to 1) something at (x, z) is for a visitor who looks along yaw. */
export function place(v, x, z) { const dx = x - v.x, dz = z - v.z, d = Math.hypot(dx, dz); return { side: d < 0.3 ? 0 : clamp((dx * Math.cos(v.yaw || 0) - dz * Math.sin(v.yaw || 0)) / d, -1, 1) * 0.8, near: d < 4 ? 1 : Math.max(0.12, 4 / d) } }
/** What is heard between two looks at the town. A look: {t, going, mode, v: {x, z, yaw}, houses: [{t0, x}], people: [{name, x, z, hop}], placed, glides, turn, spin (how far the page is turned in the hand, how fast it swings back)}. The second one is told where the last foot was put down (trod) and which it was (foot). */
export function heard(was, is) {
  const out = [], say = (name, k = {}) => out.push({ name, side: 0, gain: 1, rate: 1, wait: 0, ...k }), ar = is.mode === 'ar', small = ar ? 1.35 : 1, soft = ar ? 0.6 : 1; is.trod = { x: is.v.x, z: is.v.z }; is.foot = was?.foot || 1; if (!was || was.mode !== is.mode) return out;
  const pass = s => was.t < s && is.t >= s, back = s => was.t >= s && is.t < s, order = [...is.houses].sort((a, b) => a.t0 - b.t0);
  if (is.t > was.t) {
    if (was.t <= 0) say('tap', { gain: soft }); order.forEach((h, i) => { if (pass(h.t0)) { const p = place(is.v, h.x, 0); say('pop_' + Math.min(9, i + 1), { side: ar ? 0 : p.side, gain: soft * Math.max(0.35, p.near), rate: small }) } });
    if (pass(FALL)) say('page_fall', { gain: ar ? 0.3 : 1, rate: small }); if (pass(OPEN)) say('open', { gain: ar ? 0.5 : 1 });
  } else if (is.t < was.t) { order.forEach((h, i) => { if (i % 2 === 0 && back(h.t0 + 0.2)) say('flip', { side: ar ? 0 : place(is.v, h.x, 0).side, gain: soft * 0.7, rate: small * (1 + 0.02 * i) }) }); if (is.t <= 0) say('tap', { gain: soft, rate: 0.9 * small }) }
  for (const p of is.people) { const q = was.people.find(o => o.name === p.name); if (q && p.hop > q.hop) { const s = place(is.v, p.x, p.z); say('jump_small', { side: ar ? 0 : s.side, gain: soft * (ar ? 1 : s.near), rate: small * (1 + 0.12 * Math.sin(p.name.length * 7 + p.name.charCodeAt(0))) }) } }
  const held = Math.abs(is.turn || 0), had = Math.abs(was.turn || 0); if (held >= 0.15 && had < 0.15) say('flip', { gain: 0.8 }); if (is.spin && !was.spin && had >= 0.15) say('flip', { gain: 0.6, rate: 0.9 });          // the page in your hand
  if (ar) { if (is.placed && !was.placed) { say('flip'); say('tap', { wait: 0.3, gain: 0.6 }) } return out }
  const jump = Math.hypot(is.v.x - was.v.x, is.v.z - was.v.z) > 1.2, last = was.trod || was.v; if (jump) { if (is.t > 0) say('land') } else if (!is.glides) { if (Math.hypot(is.v.x - last.x, is.v.z - last.z) < STEP) is.trod = last; else { is.foot = -is.foot; say('step', { side: 0.12 * is.foot, rate: is.foot > 0 ? 1 : 0.92 }) } }          // from where the last foot stood, so a head that only sways makes no steps
  return out;
}
/** Which music belongs to what one sees, and after how many seconds of rest it begins. */
export const music = (t, going, end) => t <= 0 || going < 0 ? { kind: 'flat', rest: going < 0 ? 2.6 : 0.6 } : { kind: 'round', rest: Math.max(0.5, OPEN + 3 - t) };
/** The air of the town: a page has none. */
export const air = t => clamp((t - FALL) / 2, 0, 1);
