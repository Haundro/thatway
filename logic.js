// The rules of the town, without a browser: how things turn round, in which order, who may stand where, who looks at whom.
// x: along the street. y: up. z: depth, + is towards you when you stand in front of the page. Metres, seconds, radians.
export const THIN = 0.02, POP = 0.9, LINE = { x0: -19.5, x1: 20, z: 9 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u) };
export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

/* ---- flat to round */
export const spring = u => u <= 0 ? 0 : u >= 1 ? 1 : 1 - Math.exp(-4.6 * u) * (Math.cos(8 * u) + 0.55 * Math.sin(8 * u)) * (1 - u ** 6);          // starts softly, one bounce past 1
export const depthAt = (t, t0, secs = POP, thin = THIN) => Math.max(thin, thin + (1 - thin) * spring((t - t0) / secs));
const PACE = 0.085, FIRST = 0.3, LAND = 1.0, LONGEST = 2.3, reach = d => LONGEST * (1 - Math.exp(-d * PACE / LONGEST));          // seconds a metre; far away it hurries, so that nobody has to wait
/** When each piece turns round: { name, x, w (its width), lag } seen from x = from: as soon as the wave is at its nearest wall. A Map in the order of the change. FIRST: seconds from the press to the first house; LAND: how long the sheet falls. */
export const order = (P, from) => new Map(P.map(p => [p.name, FIRST + reach(Math.max(0, Math.abs((p.x ?? from) - from) - (p.w || 0) / 2)) + (p.lag || 0)]).sort((a, b) => a[1] - b[1]));
export const lasts = (P, from) => Math.max(...order(P, from).values()) + POP;
/** How far the sheet of paper has swung at x: 0 it stands upright, 1 it lies and is land. The same sum is in the vertex shader (FOLD). */
export const foldAt = (t, x, from) => { const u = clamp((t - Math.min(reach(Math.abs(x - from)), LONGEST)) / LAND, 0, 1); return u >= 1 ? 1 : smooth(Math.min(1, u * 1.12)) - 0.02 * Math.sin(Math.PI * clamp((u - 0.86) / 0.14, 0, 1)) };          // one small rebound; never past the ground, or the grass would lie on the street
export const FOLD = `float reach(float d){return ${LONGEST.toFixed(2)}*(1.-exp(-d*${(PACE / LONGEST).toFixed(5)}));}
float foldAt(float t,float x,float from){float u=clamp((t-reach(abs(x-from)))/${LAND.toFixed(2)},0.,1.);return u>=1.?1.:smoothstep(0.,1.,u*1.12)-.02*sin(3.14159*clamp((u-.86)/.14,0.,1.));}`;

/* ---- where one may stand */
const push = (p, r, s) => {
  if (s.r !== undefined) { const dx = p.x - s.x, dz = p.z - s.z, d = Math.hypot(dx, dz), m = r + s.r; if (d >= m) return false; const k = d > 1e-6 ? m / d : 0; p.x = k ? s.x + dx * k : s.x + m; p.z = k ? s.z + dz * k : s.z; return true }
  const cx = clamp(p.x, s.x0, s.x1), cz = clamp(p.z, s.z0, s.z1), dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
  if (d >= r) return false;
  if (d > 1e-9) { p.x = cx + dx * r / d; p.z = cz + dz * r / d; return true }
  const out = [[p.x - s.x0, 'x', s.x0 - r], [s.x1 - p.x, 'x', s.x1 + r], [p.z - s.z0, 'z', s.z0 - r], [s.z1 - p.z, 'z', s.z1 + r]].sort((a, b) => a[0] - b[0])[0]; p[out[1]] = out[2]; return true;
};
export const blocked = (p, r, S) => S.some(s => push({ x: p.x, z: p.z }, r - 1e-6, s));
/** One step: in small pieces, pushed out of whatever stands there. free(x, z) = false: water, the end of the land. */
export function move(p, dx, dz, r, S, free) {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (r * 0.5))); let q = { x: p.x, z: p.z };
  for (let i = 0; i < n; i++) { const o = { x: q.x + dx / n, z: q.z + dz / n }; for (let k = 0; k < 4 && S.map(s => push(o, r, s)).some(Boolean); k++); if (free && !free(o.x, o.z)) break; q = o }
  return q;
}
/** Height of the land from a grid of centimetres. */
export function ground(H, x, z) {
  const u = clamp((x - H.x0) / H.d, 0, H.nx - 1.0001), v = clamp((z - H.z0) / H.d, 0, H.nz - 1.0001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, h = (i, j) => H.h[j * H.nx + i];
  return ((h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b) / 100;
}
/** The arc of a teleport, thrown from p in direction d. */
export function arc(p, d, height, v = 7.2, g = 9.8) {
  const l = Math.hypot(d.x, d.y, d.z) || 1, w = { x: d.x / l * v, y: d.y / l * v, z: d.z / l * v }, at = t => ({ x: p.x + w.x * t, y: p.y + w.y * t - g * t * t / 2, z: p.z + w.z * t }), pts = [at(0)];
  for (let t = 0.05; t < 3; t += 0.05) {
    const q = at(t); if (q.y > height(q.x, q.z)) { pts.push(q); continue }
    let a = t - 0.05, b = t; for (let k = 0; k < 30; k++) { const m = (a + b) / 2, c = at(m); if (c.y > height(c.x, c.z)) a = m; else b = m } const hit = at(b); hit.y = height(hit.x, hit.z); pts.push(hit); return { pts, hit };
  } return { pts, hit: null };
}

/* ---- on the page */
export const onLine = (p, dx) => ({ x: clamp(p.x + dx, LINE.x0, LINE.x1), z: p.z });
export const atSign = (x, sign) => Math.abs(x - sign) < 1.5;
/** How far the wall behind x has come forward: whoever stands flat in front of it (half as wide as r) is pushed, not swallowed. H: the houses, with their depth and the ground they stand on; room: for sills and door frames. */
export function pushed(x, r, H, room = 0.45) { let z = 0; for (const { deep, solid: s } of H) if (s && s.z1 !== undefined && x > s.x0 - r && x < s.x1 + r) z = Math.max(z, (s.z1 + room) * clamp((deep - THIN) / (1 - THIN), 0, 1.1)); return z }
/** The part of the line somebody walks on: four metres either side of his place in the round town, so that nobody has to fly there when the town turns round. x: where he starts. */
export const stretch = (home, x = home, far = 4, end = 20.2) => ({ x0: Math.max(-end, Math.min(home - far, x)), x1: Math.min(end, Math.max(home + far, x)) });
/** People on the line walk left and right (between x0 and x1, or on a stretch of their own: p.x0, p.x1). When two meet, one of them jumps over the other (and over whoever stands right behind): it is a good system. */
export function stroll(P, dt, x0, x1) {
  const at = q => q.air ? q.air.to : q.x;
  for (const p of P) { p.y ??= 0; const a = p.air; if (!a) continue; a.t = Math.min(1, a.t + dt / a.secs); p.x = a.from + (a.to - a.from) * a.t; p.y = a.high * 4 * a.t * (1 - a.t); if (a.t >= 1) { p.y = 0; p.air = null } }
  for (const p of P) {
    if (p.air || p.stand) continue; if (p.wait > 0) { p.wait -= dt; continue } const a = p.x0 ?? x0, b = p.x1 ?? x1;
    const gap = q => (at(q) - p.x) * p.dir - p.r - q.r, seen = P.filter(q => q !== p && (at(q) - p.x) * p.dir > 0).sort((a, b) => gap(a) - gap(b)), q = seen[0];
    if (q && gap(q) < 0.42 && !q.air && (q.stand || q.dir !== p.dir)) {
      let to = p.x, high = 0; const over = []; for (const o of seen) { if (over.length && Math.abs(at(o) - to) >= p.r + o.r + 0.5) break; to = at(o) + p.dir * (p.r + o.r + 0.55); high = Math.max(high, o.h); over.push(o) }
      if (to < a || to > b) { p.dir = -p.dir; p.wait = 0.15; continue }
      const secs = 0.7 + 0.1 * Math.abs(to - p.x); p.air = { t: 0, from: p.x, to, high: high * 1.45 + 0.25, secs }; for (const o of over) o.wait = secs; continue;
    }
    if (q && gap(q) < 0.45 && (q.air || q.dir === p.dir)) continue;
    p.x += p.dir * p.v * dt; if (p.x < a || p.x > b) { p.x = clamp(p.x, a, b); p.dir = -p.dir }
  }
}

/* ---- looking at the visitor. yaw 0: facing +z (us, in front of the page) */
export function gaze(g, p, v, dt, far = 8, speed = 5.2) {
  const dx = v.x - p.x, dz = v.z - p.z, d = Math.hypot(dx, dz), sees = d < far, aim = sees ? Math.atan2(dx, dz) : p.home ?? 0, off = wrap(aim - g.yaw), go = clamp(off * Math.min(1, dt * 7), -speed * dt, speed * dt);
  return { yaw: wrap(g.yaw + go), eye: sees ? clamp(wrap(aim - g.yaw - go), -0.52, 0.52) : clamp(off - go, -0.52, 0.52), sees, d };
}
/* ---- the card on the table: from the front it is a page. It stays one until you stand at its side and see that it is two millimetres thin */
export const tableOpen = (open, degrees, hi = 52, lo = 10) => open ? degrees > lo : degrees > hi;

/* ---- the page in your hand: a drag turns it until you look along its edge */
const EDGE = 87.4 * Math.PI / 180, BACK = 27.2;
/** k from -1 (its left edge) to 1 (its right edge), 0: you stand in front of it at x and look up by `pitch`. Where the eye is, where it looks, how much narrower it sees (lens). */
export function turned(k, x, pitch) {
  k = clamp(k, -1, 1); const a = k * EDGE, u = smooth(Math.abs(k)), far = LINE.z + (BACK - LINE.z) * u, y = 1.6 + 1.1 * u, high = (1.6 + LINE.z * Math.tan(pitch)) * (1 - u) + 4.3 * u;
  return { x: x * (1 - u) + Math.sin(a) * far, y, z: Math.cos(a) * far, yaw: a, pitch: Math.atan2(high - y, far), lens: 1 - 0.58 * u };
}
/** Nobody holds it any more: it swings back to you, slowly at first, and is still again within a second. k: how far it is turned; v: how fast it turns. (A spring that never swings over, solved exactly: the same at every number of pictures a second.) */
export const letGo = (k, v, dt, w = 9) => { const b = v + w * k, e = Math.exp(-w * dt), to = (k + b * dt) * e, speed = (b - w * (k + b * dt)) * e; return Math.abs(to) < 0.0015 && Math.abs(speed) < 0.05 ? { k: 0, v: 0 } : { k: to, v: speed } };
export const drag = (slow, gap) => slow + (Math.min(100, gap) - slow) * 0.03;          // how long a picture takes, evened out; over 24 ms the page draws coarser. One long gap is another tab or a sleeping phone, not a slow device
/** The meter (?speed): pictures a second, from the last gaps between two pictures in milliseconds. now: the usual gap; low: the longest. */
export const speed = gaps => { if (!gaps.length) return { now: 0, low: 0 }; const s = [...gaps].sort((a, b) => a - b); return { now: 1000 / s[s.length >> 1], low: 1000 / s.at(-1) } };

/** The nearest place beside a sign, a lamp or a wall, for somebody who would land on it; null if that is more than `most` metres off. */
export const beside = (p, r, solids, most = 0.8) => { const q = { x: p.x, z: p.z }; for (let i = 0; i < 6 && blocked(q, r - 0.001, solids); i++) for (const s of solids) push(q, r, s); return blocked(q, r - 0.001, solids) || Math.hypot(q.x - p.x, q.z - p.z) > most ? null : q };

/** Which pair of models a device gets: the light one (262,000 triangles) for headsets and phones, the fine one (about 620,000) for computers. */
export const models = (agent, touch) => touch || /Quest|OculusBrowser|Pico|Android|Mobile|iPhone|iPad/.test(agent) ? 'light' : 'fine';

/** Where Pip waits when the town is a page again: he has been round once and stays round, beside the sign and off the line. */
export const waitsAt = sign => ({ x: sign.x - 1.25, z: sign.z + 0.1 });
/** On the table, in the town's own metres: how high it hangs. Standing up it rests on its hanging grass; lying down it rests on the slab under it. */
export const SLAB = 0.77, rise = (lies, hang) => 9 * hang * (1 - lies) + SLAB * lies;
/** The one number, from a slider that goes from 0 to 1. */
export const oneFor = k => THIN + (1 - THIN) * clamp(k, 0, 1);
/** Where those stand who were greeted, once the ground is a page again: where they are, only in front of the page, not in each other and not in what is fixed there. */
export function spots(P, fixed) {
  const box = q => { q.x = clamp(q.x, -19, 19); q.z = clamp(q.z, 1.6, 6.5); return q }, Q = P.map(p => box({ x: p.x, z: p.z }));
  for (let turn = 0; turn < 400; turn++) {
    let still = true;
    for (let i = 0; i < Q.length; i++) {
      for (const f of fixed) if (push(Q[i], P[i].r, { x: f.x, z: f.z, r: f.r })) still = false;
      for (let k = 0; k < i; k++) { const dx = Q[i].x - Q[k].x, dz = Q[i].z - Q[k].z, d = Math.hypot(dx, dz), m = P[i].r + P[k].r; if (d >= m - 1e-4) continue; still = false; const u = d > 1e-6 ? [dx / d, dz / d] : [Math.cos(i), Math.sin(i)], s = (m - d) / 2 + 1e-3; Q[i].x += u[0] * s; Q[i].z += u[1] * s; Q[k].x -= u[0] * s; Q[k].z -= u[1] * s }
      box(Q[i]);
    } if (still) break;
  } return Q;
}
/** How far to the side of where you look Pip stops (radians), so that all of him is in the picture: fov upright in degrees, aspect width by height. */
export const aside = (fov, aspect) => clamp(Math.atan(Math.tan(fov * Math.PI / 360) * aspect) - 0.165, 0.05, 0.55);

/** A sheet with more corners: every edge that runs further than `most` along x is cut in the middle, wherever both its ends are inside(x, z). So the paper bends in a curve. A: { position: [array, 3], ... }, whatever else a corner carries lies in between. An edge has one middle for both its triangles, so nothing tears. */
export function finer(A, index, most, inside) {
  const names = Object.keys(A), out = {}; for (const k of names) out[k] = Array.from(A[k][0]); const p = out.position; let I = index, n = p.length / 3;
  for (let go = true; go;) {
    go = false; const mid = new Map(), next = [], half = (a, b) => { const key = Math.min(a, b) * 4194304 + Math.max(a, b); let m = mid.get(key); if (m === undefined) { m = -1; if (Math.abs(p[a * 3] - p[b * 3]) > most && inside(p[a * 3], p[a * 3 + 2]) && inside(p[b * 3], p[b * 3 + 2])) { m = n++; go = true; for (const k of names) { const s = A[k][1], q = out[k]; for (let j = 0; j < s; j++) q.push((q[a * s + j] + q[b * s + j]) / 2) } } mid.set(key, m) } return m };
    for (let i = 0; i < I.length; i += 3) {
      let a = I[i], b = I[i + 1], c = I[i + 2], x = half(a, b), y = half(b, c), z = half(c, a); const cuts = (x >= 0) + (y >= 0) + (z >= 0);
      if (cuts === 3) { next.push(a, x, z, x, b, y, z, y, c, x, y, z); continue } if (!cuts) { next.push(a, b, c); continue }
      while (cuts === 1 ? x < 0 : y >= 0) [a, b, c, x, y, z] = [b, c, a, y, z, x];          // turned so that one cut lies on a-b, and two on a-b and c-a
      if (cuts === 1) next.push(a, x, c, x, b, c); else next.push(a, x, z, x, b, c, x, c, z);
    } I = next;
  }
  const R = { index: new Uint32Array(I) }; for (const k of names) R[k] = new A[k][0].constructor(out[k].map((v, i) => i < A[k][0].length || A[k][0] instanceof Float32Array ? v : Math.round(v))); return R;
}
