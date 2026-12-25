// That Way: the town is a page until you step off the line.
// One number runs everything: the depth of each piece, 0.02 (a drawing) to 1 (a thing). Its time comes from logic.js, its shape from town.glb.
// Axes: x along the street, y up, z towards you. The visitor starts at z = 9 on the line and can only go left and right, like everybody there.
import * as T from './vendor/three.min.js';
import * as L from './logic.js';
import { sound } from './sound.js';

const ask = new URLSearchParams(location.search), $ = id => document.getElementById(id), STILL = ask.has('still'), touch = matchMedia('(pointer: coarse)').matches, LIGHT = ask.has('light') || L.models(navigator.userAgent, touch) === 'light';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k, soft = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u) }, RAD = Math.PI / 180;
const SUN = new T.Vector3(-0.55, 0.34, 0.76).normalize(), EYE = 1.6, START = 0, CARD = 0.6 / 44;          // CARD: the town 60 cm wide on a table

/* ------------------------------------------------------------ the picture */
const canvas = $('view'); let renderer; try { renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: STILL }) } catch (e) { oops('This browser cannot draw the town in 3D.', false); throw e }          // oops(), here(): in index.html
let up = false, dark = 0, away = false; canvas.addEventListener('webglcontextlost', () => { clearTimeout(dark); dark = setTimeout(() => { up = false; away = true; oops('The picture went away.') }, 4000) }); canvas.addEventListener('webglcontextrestored', () => { clearTimeout(dark); away = false; renderer.shadowMap.needsUpdate = true; if (ears || STILL) { up = true; here() } });          // up: the town stands there and listens. A device may take the picture away and mostly gives it back at once
renderer.toneMapping = T.NeutralToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap; renderer.shadowMap.autoUpdate = false; renderer.xr.enabled = true; renderer.info.autoReset = false;
const scene = new T.Scene(), world = new T.Group(), hold = new T.Group(), rig = new T.Group(), camera = new T.PerspectiveCamera(52, 1, 0.2, 1500); scene.add(world, rig); world.add(hold); rig.add(camera); camera.rotation.order = 'YXZ';
const PAPER = new T.Color('#F5E9D3'), HAZE = new T.Color('#CFE3EE'); scene.fog = new T.Fog(PAPER.clone(), 60, 560);

const U = {     // shared by all shaders
  uT: { value: 0 }, uNow: { value: 0 }, uFrom: { value: new T.Vector2(2.2, 9) }, uHang: { value: 1 }, uUp: { value: 1 }, uClip: { value: 0 }, uInk: { value: 1 }, uOpen: { value: 0 }, uSun: { value: SUN },
  uFlat: { value: new T.Color(0.90, 0.90, 0.915) }, uPaper: { value: PAPER }, uGrass: { value: new T.Color('#8DB65A') }, uBack: { value: new T.Vector3(0.55, 0.40, -0.74).normalize() },
};
const VARY = 'varying vec3 vLight; varying float vFlat;', BOUNCE = 'vec3(.34,.29,.23)', INKU = '0.08', LIFT = 'pow( pow( light.rgb, vec3( 4. ) ) + vec3( .0011, .0014, .0020 ), vec3( .25 ) )';          // LIFT: no corner is ever black
const SKIN = 'mat4 boneMatX = getBoneMatrix( skinIndex.x ); float deep = boneMatX[ 0 ].w, lamp = boneMatX[ 1 ].w; boneMatX[ 0 ].w = boneMatX[ 1 ].w = 0.; mat4 skinMatrix = bindMatrixInverse * boneMatX * bindMatrix;';
const SPRING = `float spring(float u){return u<=0.?0.:u>=1.?1.:1.-exp(-4.6*u)*(cos(8.*u)+.55*sin(8.*u))*(1.-pow(u,6.));}`;
const AMBIENT = (n, k = '1.') => `(vec3(.262,.301,.360)*(.62+.38*${n}.y)+vec3(.10,.12,.055)*(.5-.5*${n}.y))*${k}`;
/** Change the text of a material's shader. */
function dress(m, key, vertex, fragment = []) {
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U); for (const [k, list] of [['vertexShader', vertex], ['fragmentShader', fragment]]) for (const [a, b] of list) { if (!s[k].includes(a)) throw new Error(`shader ${key}: ${a} is gone`); s[k] = s[k].replace(a, b) } };
  m.customProgramCacheKey = () => key; return m;
}
const chunk = n => `#include <${n}>`, LIT = 'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;', LIGHTS = 'vec3 outgoingLight = mix( reflectedLight.directDiffuse + diffuseColor.rgb * vLight, diffuseColor.rgb * uFlat, vFlat );';
const toyLook = dress(new T.MeshLambertMaterial({ vertexColors: true }), 'toy', [
  [chunk('color_pars_vertex'), `${chunk('color_pars_vertex')}\nattribute vec4 light; uniform vec3 uBack; ${VARY}`], [chunk('skinbase_vertex'), SKIN], [chunk('skinning_vertex'), 'transformed = ( skinMatrix * vec4( transformed, 1. ) ).xyz;'],
  [chunk('skinnormal_vertex'), `objectNormal = mat3( skinMatrix ) * objectNormal; objectNormal.z /= max( deep * deep, 1e-4 ); objectNormal = normalize( objectNormal + vec3( 0., 0., 1e-5 ) ); vFlat = 1. - smoothstep( .03, .65, deep ); vLight = ${LIFT} + ${BOUNCE} * max( 0., dot( objectNormal, uBack ) );`],
], [[chunk('color_pars_fragment'), `${chunk('color_pars_fragment')}\nuniform vec3 uFlat; ${VARY}`], [LIT, LIGHTS]]);
const shadowLook = dress(new T.MeshDepthMaterial(), 'shade', [[chunk('skinbase_vertex'), SKIN], [chunk('skinning_vertex'), 'transformed = lamp > .5 ? vec3( 0., -60., 0. ) : ( skinMatrix * vec4( transformed, 1. ) ).xyz;']]);          // lamp: the drawn sun. Once it has left the paper it is where the light comes from and throws no shadow
const inkLook = dress(new T.MeshBasicMaterial({ color: '#3A2620', fog: false }), 'ink', [
  [chunk('common'), `${chunk('common')}\nattribute vec3 ink; uniform float uInk;`], [chunk('skinbase_vertex'), SKIN], [chunk('skinnormal_vertex'), ''],
  [chunk('skinning_vertex'), `float line = deep <= .021 ? 1. : max( 0., 1. - 1.25 * deep ); transformed = line > 0. ? ( skinMatrix * vec4( position - ink * ${INKU} * ( 1. - line * uInk ), 1. ) ).xyz : vec3( 0. );`]]);
const landLook = dress(new T.MeshLambertMaterial({ vertexColors: true }), 'land', [
  [chunk('color_pars_vertex'), `${chunk('color_pars_vertex')}\nattribute vec4 light; attribute vec3 mask; uniform float uT, uHang, uUp; uniform vec2 uFrom; uniform vec3 uBack, uPaper, uGrass; ${VARY} varying vec3 vSheet, vMask; varying vec2 vAt;\n${L.FOLD}`],
  [chunk('beginnormal_vertex'), `float fold = foldAt( uT, position.x, uFrom.x ), way = fold * 1.5707963, s_ = sin( way ), c_ = cos( way ); vec3 objectNormal = vec3( normal.x, normal.y * s_ - normal.z * c_, normal.y * c_ + normal.z * s_ ); vFlat = 1. - smoothstep( .30, .97, fold ); vLight = light.rgb + ${BOUNCE} * max( 0., dot( normal, uBack ) ); vSheet = mask.z > 0. ? uGrass : uPaper; vMask = mask; vAt = position.xz;`],
  [chunk('begin_vertex'), 'float far_ = abs( position.z ) * mix( mask.z > 0. ? uHang : uUp, 1., clamp( fold, 0., 1. ) ), h_ = position.y * clamp( fold, 0., 1. ), up_ = mask.z > 0. ? -1. : 1.; vec3 transformed = vec3( position.x, up_ * far_ * c_ + h_ * s_, - up_ * ( far_ * s_ + .122 * ( 1. - clamp( fold, 0., 1. ) ) ) + h_ * c_ );'],
], [[chunk('color_pars_fragment'), `${chunk('color_pars_fragment')}\nuniform vec3 uFlat; uniform float uClip; ${VARY} varying vec3 vSheet, vMask; varying vec2 vAt;`],
  [chunk('color_fragment'), `${chunk('color_fragment')}
  if ( uClip > .5 && ( abs( vAt.x ) > 22. || abs( vAt.y ) > 9. ) ) discard;
  float wob = sin( vAt.x * 2.9 + 1.7 * sin( vAt.y * 1.9 ) ) * sin( vAt.y * 2.3 + 1.3 * sin( vAt.x * 1.3 ) ), patchy = smoothstep( .1, .9, sin( vAt.x * .83 + 2. * sin( vAt.y * .41 ) ) * sin( vAt.y * .71 + 2. * sin( vAt.x * .37 ) ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .78, 1., .27 ), .17 * patchy );
  float way_ = abs( vMask.x ) * 4. + .07 * wob, shore = vMask.y * 20. + .5 * wob; diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .82, .63, .29 ), smoothstep( .99, .94, way_ ) ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 1., .90, .57 ), smoothstep( .90, .80, way_ ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 1., .94, .67 ), smoothstep( 9., 7.6, shore ) );`],
  [LIT, 'float shade_ = clamp( reflectedLight.directDiffuse.g / max( 1e-4, diffuseColor.g * .594 ), 0., 1. ); vec3 outgoingLight = mix( reflectedLight.directDiffuse + diffuseColor.rgb * vLight, vSheet * uFlat * ( .80 + .20 * shade_ ), vFlat );']]);
/** Trees, grass, flowers: many copies of one shape that shoot up from where you stand outwards. */
const plantLook = sway => dress(new T.MeshLambertMaterial({ vertexColors: true, side: sway ? T.DoubleSide : T.FrontSide }), 'plant' + sway, [
  [chunk('color_pars_vertex'), `${chunk('color_pars_vertex')}\nuniform float uT, uNow, uClip; uniform vec2 uFrom; uniform vec3 uBack; ${VARY}\n${SPRING}`],
  [chunk('begin_vertex'), `vec3 transformed = position; vec2 spot = instanceMatrix[ 3 ].xz; float grow = spring( ( uT - 1.35 - .9 * ( 1. - exp( - distance( spot, uFrom ) * .03 ) ) ) / .8 ); if ( uClip > .5 && ( abs( spot.x ) > 21.8 || abs( spot.y ) > 8.8 ) ) grow = 0.; transformed *= grow; ${sway ? 'float up = position.y * position.y; transformed.xz += vec2( sin( uNow * 1.9 + spot.x * .8 + spot.y * .5 ), .5 * sin( uNow * 1.4 + spot.y ) ) * .34 * up;' : ''}
  vec3 nw = normalize( mat3( instanceMatrix ) * objectNormal ); vFlat = 0.; vLight = ${AMBIENT('nw')} + ${BOUNCE} * max( 0., dot( nw, uBack ) );`],
], [[chunk('color_pars_fragment'), `${chunk('color_pars_fragment')}\nuniform vec3 uFlat; ${VARY}`], [LIT, LIGHTS], ...(sway ? [[chunk('normal_fragment_begin'), 'vec3 normal = normalize( vNormal ), nonPerturbedNormal = normal;']] : [])]);
const cloudLook = dress(new T.MeshBasicMaterial({ vertexColors: true, fog: false }), 'cloud', [[chunk('common'), `${chunk('common')}\nuniform float uT;\n${SPRING}`], [chunk('begin_vertex'), 'vec3 transformed = position * spring( ( uT - 1.7 - .5 * fract( instanceMatrix[ 3 ].x * .37 ) ) / 1.1 );']]);
const OPEN = 'float openAt(vec3 d,float o){float a=acos(clamp(dot(d,vec3(0.,.330,-.944)),-1.,1.))/3.14159;return o*1.12-a-.012*sin(d.x*31.+4.*d.y)-.008*sin(d.y*47.+d.z*23.);}';
const waterLook = dress(new T.MeshBasicMaterial({ vertexColors: true }), 'water', [[chunk('common'), `${chunk('common')}\nvarying vec3 vWorld;`], [chunk('project_vertex'), `${chunk('project_vertex')}\nvWorld = ( modelMatrix * vec4( transformed, 1. ) ).xyz;`]],
  [[chunk('common'), `${chunk('common')}\nvarying vec3 vWorld; uniform float uOpen, uNow; uniform vec3 uPaper, uFlat, uSun;\n${OPEN}`], [chunk('color_fragment'), `${chunk('color_fragment')}
  vec3 to = vWorld - cameraPosition; float dist = length( to ); if ( openAt( to / dist, uOpen ) < 0. ) discard; vec2 w = vWorld.xz; float g = sin( w.x * .33 + uNow * .6 + 2. * sin( w.y * .11 ) ) * sin( w.y * .52 - uNow * .8 + 1.6 * sin( w.x * .09 ) ); diffuseColor.rgb = diffuseColor.rgb * ( .90 + .05 * g ) + vec3( 1., .93, .76 ) * smoothstep( .80, .95, g ) * .55 * pow( max( 0., dot( normalize( to.xz ), normalize( uSun.xz ) ) ), 6. );`]]);
const skyLook = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, toneMapped: false, uniforms: U, vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1. ); gl_Position = p.xyww; }',
  fragmentShader: `varying vec3 d; uniform float uOpen; uniform vec3 uSun;\n${OPEN}
  vec3 ramp(float e,vec3 a,vec3 b,vec3 c,vec3 f,vec3 g,vec4 s){ vec3 q=mix(a,b,smoothstep(0.,s.x,e)); q=mix(q,c,smoothstep(s.x,s.y,e)); q=mix(q,f,smoothstep(s.y,s.z,e)); return mix(q,g,smoothstep(s.z,s.w,e)); }
  void main(){ vec3 v=normalize(d); float e=max(0.,asin(v.y)/1.5708), k=pow(max(0.,.5+.5*dot(normalize(v.xz+1e-5),normalize(uSun.xz))),2.4);
    vec3 away=ramp(e,vec3(.867,.922,.957),vec3(.761,.875,.949),vec3(.580,.804,.933),vec3(.384,.698,.886),vec3(.227,.557,.816),vec4(.06,.17,.38,1.)), sunny=ramp(e,vec3(1.,.925,.745),vec3(.965,.945,.835),vec3(.714,.882,.910),vec3(.463,.761,.902),vec3(.247,.596,.831),vec4(.10,.25,.42,1.));
    vec3 c=mix(away,sunny,k); float a=acos(clamp(dot(v,uSun),-1.,1.)); c+=vec3(1.,.80,.42)*(.30*exp(-a*5.)+.10*exp(-a*2.2)); vec3 paper=vec3(.918,.875,.796); float o=openAt(v,uOpen);
    c=mix(paper,c,smoothstep(0.,.004,o)); c=mix(c,vec3(1.,.988,.965),smoothstep(-.004,0.,o)*smoothstep(.020,.012,o)*step(.001,uOpen)*step(uOpen,1.02)); gl_FragColor=vec4(c,1.); }` });

/* ------------------------------------------------------------ from the files into two meshes */
class Bones extends T.Skeleton {     // every named node is a bone; the unused corner of its matrix says how deep its piece is
  constructor(nodes, owner) { super(nodes, nodes.map(() => new T.Matrix4())); this.owner = owner }
  update() { super.update(); const m = this.boneMatrices; for (let i = 0; i < this.owner.length; i++) { const o = this.owner[i]; m[i * 16 + 3] = o ? o.deep : 1; m[i * 16 + 7] = o?.lamp ? 1 : 0 } }
}
function join(list, extra) {
  let nv = 0, ni = 0; for (const { g } of list) { nv += g.attributes.position.count; ni += g.index.count }
  const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), col = new Uint16Array(nv * 4).fill(65535), lig = new Uint8Array(nv * 4), more = new Int8Array(nv * 4), who = new Float32Array(nv), idx = new Uint32Array(ni); let v = 0, k = 0;
  const fill = (a, out, size, n) => { const q = a.isInterleavedBufferAttribute, src = q ? a.data.array : a.array, step = q ? a.data.stride : a.itemSize, off = q ? a.offset : 0, m = Math.min(size, a.itemSize); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) out[(v + i) * size + j] = src[i * step + off + j] };
  for (const { g, bone = 0, side } of list) {
    const A = g.attributes, n = A.position.count; fill(A.position, pos, 3, n); if (A.normal) fill(A.normal, nor, 4, n); if (A.color) fill(A.color, col, 4, n);
    if (A.color_1) fill(A.color_1, lig, 4, n); else for (let i = v * 4; i < (v + n) * 4; i += 4) lig.set([78, 88, 98, 255], i);
    if (extra && A[extra]) fill(A[extra], more, 4, n); if (side) for (let i = 0; i < n; i++) more[(v + i) * 4 + 2] = side * 127; who.fill(bone, v, v + n); const I = g.index.array; for (let i = 0; i < I.length; i++) idx[k + i] = I[i] + v; v += n; k += I.length;
  }
  const G = new T.BufferGeometry(); G.setIndex(new T.BufferAttribute(idx, 1)); G.setAttribute('position', new T.BufferAttribute(pos, 3)); G.setAttribute('normal', new T.BufferAttribute(nor, 4, true));
  if (extra !== '_ink') { G.setAttribute('color', new T.BufferAttribute(col, 4, true)); G.setAttribute('light', new T.BufferAttribute(lig, 4, true)) }
  if (extra) G.setAttribute(extra.slice(1), new T.BufferAttribute(more, 4, true)); G.setAttribute('skinIndex', new T.BufferAttribute(who, 1)); return G;
}
/** The land with more corners where the card is, so that the paper bends in a curve when it comes down. */
function finer(g) { const A = {}; for (const [k, a] of Object.entries(g.attributes)) A[k] = [a.array, a.itemSize]; const R = L.finer(A, g.index.array, 0.4, (x, z) => Math.abs(x) < 23 && Math.abs(z) < 11), G = new T.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) G.setAttribute(k, new T.BufferAttribute(R[k], a.itemSize, a.normalized)); G.setIndex(new T.BufferAttribute(R.index, 1)); return G }
const NODE = {}, pieces = [], people = [], solids = []; let height = null, landMesh = null, sails = null, inks = [], casts = [];
function build(gltf) {
  const nodes = [], owner = [], toy = [], ink = [], land = [], root = new T.Group(); hold.add(root);
  const copy = (src, parent, piece) => {
    const e = src.userData, m = src.isMesh ? src.material.name : '';
    if (src.isInstancedMesh) { src.material = e.kind === 'cloud' ? cloudLook : plantLook(e.kind === 'sway'); src.frustumCulled = false; src.receiveShadow = e.kind === 'sway'; src.renderOrder = e.kind === 'cloud' ? 6 : 3; (e.kind === 'cloud' ? outside : root).add(src); if (e.kind === 'grow') outside.add(src); return }
    if (e.kind === 'hand') return;          // the mitten: see handsOn
    if (m === 'land') { land.push({ g: src.geometry, side: src.name.endsWith('front') ? 1 : -1 }); return }
    if (m === 'water') { src.material = waterLook; src.renderOrder = 5; src.frustumCulled = false; outside.add(src); return }
    const n = new T.Object3D(); n.name = src.name; n.position.copy(src.position); n.quaternion.copy(src.quaternion); n.scale.copy(src.scale); parent.add(n); NODE[n.name] = n;
    if (e.kind) { piece = { name: n.name, node: n, deep: 1, z1: n.position.z, home: n.position.clone(), ...e }; (e.kind === 'person' ? people : pieces).push(piece); if (e.solid) solids.push(e.solid) }
    if (m) { (m === 'ink' ? ink : toy).push({ g: src.geometry, bone: nodes.length }); nodes.push(n); owner.push(piece) }
    for (const c of [...src.children]) copy(c, n, piece);
  };
  for (const c of [...gltf.scene.children]) copy(c, root, null);
  const bones = new Bones(nodes, owner), I = new T.Matrix4(); for (const [list, look, extra] of [[toy, toyLook], [ink, inkLook, '_ink']]) { const s = new T.SkinnedMesh(join(list, extra), look); s.bind(bones, I); s.frustumCulled = false; s.boundingSphere = new T.Sphere(new T.Vector3(0, 3, 0), 60); root.add(s); if (extra) inks.push(s); else { s.castShadow = s.receiveShadow = true; s.customDepthMaterial = shadowLook; casts.push(s) } }
  if (land.length) { const g = finer(join(land, '_mask')); landMesh = new T.Mesh(g, landLook); landMesh.frustumCulled = false; landMesh.receiveShadow = true; landMesh.renderOrder = 4; root.add(landMesh) }
}
const outside = new T.Group(); hold.add(outside);          // what an AR table has no room for
const dome = new T.Mesh(new T.SphereGeometry(10, 40, 24), skyLook); dome.frustumCulled = false; dome.renderOrder = 9; scene.add(dome);

/* ------------------------------------------------------------ light, the line you stand on, the island under the sign, the tray for the table */
const sun = new T.DirectionalLight(new T.Color(1, 0.965, 0.90), 2.55); sun.castShadow = true; hold.add(sun, sun.target); sun.target.position.set(1, 2, 0); sun.position.copy(SUN).multiplyScalar(46).add(sun.target.position);
const wide = LIGHT ? 2048 : 4096; sun.shadow.mapSize.set(wide, wide / 2); sun.shadow.radius = wide > 2048 ? 3 : 1.6;
function fitShadow(k) { const c = sun.shadow.camera; c.left = -33 * k; c.right = 33 * k; c.top = 15.5 * k; c.bottom = -15.5 * k; c.near = 4 * k; c.far = 92 * k; c.updateProjectionMatrix(); sun.shadow.normalBias = 0.035 * k; sun.shadow.bias = -0.0004; renderer.shadowMap.needsUpdate = true }
fitShadow(1);
const plain = (c, o = {}) => new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(0.9), ...o });
const ledge = new T.Group(), strip = new T.Mesh(new T.PlaneGeometry(44, 1.1), plain('#F5E9D3', { fog: false })), line = new T.Mesh(new T.PlaneGeometry(44, 0.045), plain('#3A2620', { fog: false })); strip.rotation.x = line.rotation.x = -Math.PI / 2; line.position.y = 0.004; ledge.add(strip, line); ledge.position.set(0, -0.005, L.LINE.z); hold.add(ledge);
const island = new T.Group(); { const top = new T.Mesh(new T.CircleGeometry(0.62, 40), new T.MeshLambertMaterial({ color: '#A9C861' })), rim = new T.Mesh(new T.CylinderGeometry(0.62, 0.34, 0.24, 40, 1, true), new T.MeshLambertMaterial({ color: '#B98A5C' })), glow = new T.Mesh(new T.CylinderGeometry(0.625, 0.60, 0.05, 40, 1, true), new T.MeshLambertMaterial({ color: '#8DB65A' })); top.rotation.x = -Math.PI / 2; rim.position.y = -0.12; glow.position.y = -0.024; top.receiveShadow = true; for (const m of [top, rim, glow]) { m.material.emissive = m.material.color.clone().multiplyScalar(0.34); island.add(m) } }
hold.add(island); const tray = new T.Mesh(new T.BoxGeometry(44, 0.7, 18), new T.MeshLambertMaterial({ color: '#E9DABD', emissive: '#a89a7e' })); tray.position.y = -0.42; tray.visible = false; hold.add(tray);
const onWood = new T.Mesh(new T.PlaneGeometry(110, 74).rotateX(-Math.PI / 2), dress(new T.MeshLambertMaterial({ transparent: true, depthWrite: false, fog: false }), 'wood', [], [[LIT, 'diffuseColor.a = .36 * ( 1. - clamp( reflectedLight.directDiffuse.g / ( diffuseColor.g * .25 ), 0., 1. ) ); vec3 outgoingLight = vec3( .055, .024, .010 );']])), sheet = new T.Mesh(new T.PlaneGeometry(44, 16.2).translate(0, 5.85, -0.4), new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: T.DoubleSide })); onWood.receiveShadow = sheet.castShadow = true; onWood.visible = sheet.visible = false; const under = new T.Mesh(onWood.geometry, new T.MeshBasicMaterial({ colorWrite: false })); under.renderOrder = -2; under.position.y = -0.02; under.frustumCulled = false; onWood.add(under);          // under: whatever is below the table top is not to be seen
 onWood.position.y = 0.06; onWood.renderOrder = -1; sheet.frustumCulled = onWood.frustumCulled = false; world.add(onWood); hold.add(sheet);          // only on a table: what the town and the standing card throw on it

/* ------------------------------------------------------------ flat and round */
let t = 0, going = 0, t0s = new Map(), end = 4.5, mode = 'page', now = 0, wise = false, one = null;          // t: seconds since the change began. going: 1 it turns round, -1 it turns back. mode: page (the browser), vr, ar. wise: Pip has been round once and stays it; whoever you say hello to (friend) stays it too. one: the same depth for all, moved by hand (for the film)
const from = new T.Vector2(2.2, 9), isRound = () => t >= end - 0.4, stays = p => p.name === 'pip' ? wise : !!p.friend;
/** Where those stand who stay round when the ground is a page again, each on a bit of green of his own: Pip beside the sign, the others where you met them. */
function settle() {
  const K = people.filter(p => stays(p) && p.name !== 'pip'), w = L.waitsAt(NODE.sign.position), pip = people.find(p => p.name === 'pip'); if (wise) { pip.x = w.x; pip.z0 = w.z }
  L.spots(K.map(p => ({ x: p.rx, z: p.rz, r: p.r + 0.12 })), [{ x: SIGNX(), z: NODE.sign.position.z, r: 0.62 }, ...(wise ? [{ ...w, r: 0.62 }] : [])]).forEach((q, i) => { K[i].x = q.x; K[i].z0 = q.z });
  for (const p of people) if (stays(p)) { if (!p.isle) { p.isle = island.clone(); hold.add(p.isle) } p.air = null; p.y = 0; p.isle.position.set(p.x, -0.02, p.z0); const k = p.name === 'pip' ? 1 : (p.r + 0.16) / 0.62; p.isle.scale.set(k, Math.min(1, k), k) }
}
function plan(x, z) { from.set(x, z); U.uFrom.value.copy(from); const all = [...pieces, ...people]; t0s = L.order(all, x); end = Math.max(L.lasts(all, x) + 0.3, 5); for (const p of all) p.t0 = t0s.get(p.name) }
const calm = matchMedia('(prefers-reduced-motion: reduce)'), still = () => { if (calm.matches && V.glide) V.glide.t = 1 };          // who asked for less motion is there at once, without the glide
function take(x = V.x, z = V.z) { if (going === 1 || t > 0) return; plan(x, z); going = 1; for (const s of inks) s.visible = true; if (mode === 'page') V.glide = { t: 0, x: V.x, z: V.z, yaw: V.yaw, pitch: V.pitch, tx: 3.5, tz: 7.5, tyaw: 0.62, tpitch: 0.03 }; still(); tell() }
function untake() { if (going === -1 || t <= 0) return; going = -1; for (const p of people) p.met = false; for (const p of people) if (t - p.t0 > 0.9) p.x = clamp(p.rx, -19, 19); settle(); t = Math.min(t, end); for (const s of inks) s.visible = true; if (mode === 'page') V.glide = { t: 0, x: V.x, z: V.z, yaw: V.yaw, pitch: V.pitch, tx: clamp(V.x, L.LINE.x0, L.LINE.x1), tz: L.LINE.z, tyaw: 0, tpitch: 0.07 }; still(); tell() }
function shape() {     // everything that follows from t alone
  U.uT.value = t; const ar = mode === 'ar', open = clamp((t - 0.05) / 1.7, 0, 1); U.uOpen.value = t <= 0 ? 0 : t >= end ? 2 : 0.52 + 0.55 * soft(open); outside.visible = !ar && t > 0.9;
  for (const p of pieces) {
    const n = p.node;
    if (p.kind === 'sign') continue;
    if (p.kind === 'line') n.scale.x = ar ? 22 / 320 : 1;
    if (p.kind === 'tufts') { n.scale.y = ar ? 1e-4 : Math.max(1e-4, 1 - soft(t / 0.3)); n.visible = t < 0.4; p.deep = 0.02; continue }
    if (p.kind === 'fountain' || p.kind === 'far') { const far = p.kind === 'far', s = Math.max(1e-4, ar && far ? 0 : L.spring((t - (far ? 1.5 + 0.004 * p.home.length() : p.t0)) / 1.1)); n.scale.setScalar(s); p.deep = 1; continue }
    const thin = p.flat ? Math.max(p.flat[1], 1e-3) : L.THIN, d = one !== null ? Math.max(thin, one) : L.depthAt(t, p.t0, L.POP, thin); p.deep = d; n.scale.z = d; if (p.flat) n.position.z = mix(p.flat[0], p.z1, clamp((d - thin) / (1 - thin), 0, 1.06));
    if (p.sides === undefined) p.sides = NODE[p.name + '_sides'] || null; if (p.sides) { const k = clamp(1 - 2.2 * d, 0, 1); p.sides.scale.set(1 - 0.12 * k, 1 - 0.03 * k, 1) }
    if (p.kind === 'sky') sky(p, d);
  }
  const lies = clamp(L.foldAt(t, from.x, from.x), 0, 1); hold.position.y = ar ? L.rise(lies, U.uHang.value) : 0; tray.visible = onWood.visible = ar; tray.scale.z = Math.max(0.03, lies); tray.scale.y = Math.max(0.05, lies); sheet.visible = ar && lies < 0.98; sheet.rotation.x = -lies * Math.PI / 2;
  ledge.visible = !ar && t < 1.6; ledge.scale.z = 1 - soft((t - 0.5) / 0.8); island.visible = t < 1.4; if (NODE.sign) { island.position.set(NODE.sign.position.x, 0, NODE.sign.position.z); NODE.sign.visible = true } for (const p of people) if (p.isle) p.isle.visible = island.visible && stays(p);
  if (inks[0]?.visible && t >= end && one === null) for (const s of inks) s.visible = false; scene.fog.color.copy(PAPER).lerp(HAZE, soft((t - 0.2) / 1.2)); scene.fog.near = ar ? 1e5 : 60; scene.fog.far = ar ? 2e5 : 560;
}
const a_ = new T.Vector3(), b_ = new T.Vector3(), c_ = new T.Vector3();
function sky(p, d) {   // the drawn sun leaves the page and goes where the light comes from; the drawn clouds come off and float over the town
  const n = p.node, u = soft((t - p.t0 - 0.35) / 2.4), h = p.home, ar = mode === 'ar';
  if (p.name === 'sunny') { p.lamp = t > 0; b_.set(h.x, h.y, -0.1); c_.copy(SUN).multiplyScalar(ar ? 26 : 150); c_.x += ar ? 0 : 2; a_.set(4, ar ? 24 : 78, 8); const q = 1 - u; n.position.set(q * q * b_.x + 2 * u * q * a_.x + u * u * c_.x, q * q * b_.y + 2 * u * q * a_.y + u * u * c_.y, q * q * b_.z + 2 * u * q * a_.z + u * u * c_.z); const s = mix(1, ar ? 1 : 7, u); n.scale.set(s, s, s * d); if (u > 0) n.lookAt(world.localToWorld(b_.set(0, 2, 6))); else n.quaternion.identity() }
  else { const k = +p.name.slice(-1), drift = Math.sin(now * 0.07 + k * 2) * 1.6 * u; n.position.set(h.x * mix(1, 1.25, u) + drift, h.y + (ar ? 1 : 7 + 2 * k) * u, mix(-0.1, ar ? -4 : -17 - 6 * k, u)); const s = mix(1, ar ? 1 : 2.1, u); n.scale.set(s, s, s * d) }
}

/* ------------------------------------------------------------ the people */
const WALKS = { hobb: [[-6.6, 3.0], [-3.4, 4.4]], mayor: [[-1.3, 2.6], [1.0, 2.0]], gran: [[13.6, 2.3], [10.4, 3.0]], kid1: [[4.9, 4.9], [7.2, 3.6], [5.0, 2.4]], post: [[-14.0, 2.6], [-16.8, 3.4]], farmer: [[11.0, 5.0], [14.4, 5.4]], painter: [[16.8, 4.6], [18.8, 3.2]] };
function crowd() {
  houses.push(...pieces.filter(p => p.kind === 'house'));
  people.forEach((p, k) => {
    const s = b => NODE[`${p.name}_${b}`], stay = p.name === 'pip'; Object.assign(p, { turner: s('turn'), body: s('body'), arms: [s('armR'), s('armL')], feet: [s('footR'), s('footL')], pupils: [s('pupilR'), s('pupilL')], lids: [s('lidR'), s('lidL')], z0: 0.16 + 0.03 * (k % 8), k, seed: k * 1.7, yaw: stay ? 0 : 1, eye: 0, wave: 0, hop: 0, step: 0, stand: stay, dir: k % 2 ? 1 : -1, v: 0.55 + 0.11 * (k % 4), wait: 0.3 * (k % 5), y: 0, rx: p.at[0], rz: p.at[1], way: 0, rest: 2 + k, blink: 1 + (k * 0.77) % 3, pace: 0, ...L.stretch(p.at[0], p.x) });
    p.lay = p.lids.map((n, i) => { n.rotation.set(-p.lid * RAD, 0, (i ? -1 : 1) * 11 * RAD, 'ZYX'); return n.rotation.x }); p.arms.forEach(n => n.rotation.order = 'ZYX'); p.foot = p.feet.map(n => n.position.clone());
  });
}
const houses = [], seen = { x: 0, z: 0, pace: 0 };          // where the visitor was, and how fast he goes: Pip keeps up with him
function live(dt, v) {     // v: the visitor in the town's own metres
  const gone = Math.hypot(v.x - seen.x, v.z - seen.z) / dt; seen.pace = mix(seen.pace, gone > 12 ? 0 : gone, Math.min(1, dt * 5)); seen.x = v.x; seen.z = v.z;
  if (t <= 0) L.stroll(people.filter(p => !stays(p)), dt, -20.2, 20.2);
  for (const p of people) {
    const pip = p.name === 'pip', knows = stays(p), stand = p.stand || knows, d = one !== null && t > 0 ? one : knows ? 1 : L.depthAt(t, p.t0 ?? 1e9, L.POP), out = soft((t - (p.t0 ?? 1e9) - 0.12) / 0.75), round = out >= 1; p.deep = d; let speed = 0, aim = null;
    if (t > 0 && p.air) { p.air = null } if (t > 0) p.y = Math.max(0, p.y - 3.4 * dt);
    if (round) {
      const near = Math.hypot(v.x - p.rx, v.z - p.rz), way = WALKS[p.name];
      if (p.goal) { const q = Math.hypot(p.goal[0] - p.rx, p.goal[1] - p.rz); if (q > 0.15) { aim = Math.atan2(p.goal[0] - p.rx, p.goal[1] - p.rz); speed = clamp(q * 2, 0.8, 4.4) } }          // sent somewhere by hand (the film)
      else if (pip && mode !== 'ar') {          // he comes along, and stops where you can see him and he is not in the way
        const tall = mode === 'page' && camera.aspect < 1, w = mode === 'page' ? L.aside(camera.fov, camera.aspect) : 0.55, lead = (tall ? 3.1 : 2.5) + 0.8 * Math.min(4, seen.pace); if (near > 3.6 || near < 1.1) p.follow = true;
        if (!V.glide && !p.met) { p.met = true; if (mode === 'page' && Math.abs(L.wrap(Math.atan2(v.x - p.rx, v.z - p.rz) - (v.yaw || 0))) > w + 0.06) p.follow = true }          // on a phone held upright he would stand outside the picture, or under the thumb: he comes to where he is seen
        if (p.follow) { let g = null; for (const a of tall ? [-w, w, 1.5, -1.5, 3.1] : [w, -w, 1.5, -1.5, 3.1]) { const b = (v.yaw || 0) + a, c = { x: v.x - Math.sin(b) * lead, z: v.z - Math.cos(b) * lead }; if (!L.blocked(c, p.r, solids)) { g = c; break } } const q = g ? Math.hypot(g.x - p.rx, g.z - p.rz) : 0; if (q < 0.25) p.follow = false; else { aim = Math.atan2(g.x - p.rx, g.z - p.rz); speed = clamp(q * 1.6 + (q > 0.4 ? seen.pace : 0), 0.8, 5.4) } }
      }
      else if (way && near > 5.5) { p.rest -= dt; if (p.rest <= 0) { const g = way[p.way % way.length], q = Math.hypot(g[0] - p.rx, g[1] - p.rz); if (q < 0.12) { p.way++; p.rest = 2.5 + (p.k * 1.3) % 4 } else { aim = Math.atan2(g[0] - p.rx, g[1] - p.rz); speed = 0.75 } } }
    }
    if (aim === null) { const yaw = stand || round ? 0 : p.dir * 1.08, g = L.gaze({ yaw: p.yaw }, { x: round ? p.rx : p.x, z: round ? p.rz : p.z0, home: round ? p.turn * RAD : yaw }, v, dt, round ? (mode === 'ar' ? 60 : knows ? 30 : 8) : knows ? 30 : stand ? 14 : 0.001); if (t <= 0 && !stand) { p.yaw = mix(p.yaw, yaw, Math.min(1, dt * 9)); p.eye = 0; p.near = 99 } else { p.yaw = p.stand && t <= 0 && !knows ? clamp(g.yaw, -0.5, 0.5) : g.yaw; p.eye = g.eye; p.near = g.d } p.sees = g.sees }
    else { p.yaw += clamp(L.wrap(aim - p.yaw), -6 * dt, 6 * dt); p.eye *= 0.9; p.near = 99; p.sees = false; const q = L.move({ x: p.rx, z: p.rz }, Math.sin(p.yaw) * speed * dt, Math.cos(p.yaw) * speed * dt, p.r * 0.8, solids); p.rx = q.x; p.rz = q.z }
    p.pace = mix(p.pace, t <= 0 ? (p.air || stand || p.wait > 0 ? 0 : p.v) : speed, Math.min(1, dt * 10)); p.step += dt * (5 + 2.2 * p.pace) * Math.min(1, p.pace * 3);
    if (round && p.near < 3.4 && p.wave <= -6) p.wave = 1.7; if (knows && t <= 0 && p.wave <= -3.4 - (pip ? 0 : 0.6 + p.k * 0.83 % 2)) { p.wave = 1.7; p.hop = 1 } if (p.hop > 0) p.hop = Math.max(0, p.hop - dt / 0.55); if (p.wave > -6) p.wave -= dt;
    const w = Math.min(1, p.pace * 2.2), sn = Math.sin(p.step), cs = Math.cos(p.step), h = p.hop > 0 ? 4 * p.hop * (1 - p.hop) : 0, fly = p.air ? 1 : 0, br = 1 + 0.012 * Math.sin(now * 2.1 + p.seed), sq = 1 + 0.10 * h + (p.air ? 0.10 * Math.sin(p.air.t * Math.PI) : 0), n = p.node, wall = t > 0 && out < 1 && !knows ? L.pushed(p.x, p.r, houses) : 0;          // wall: the house behind him comes forward and takes him along
    n.position.set(mix(p.x, p.rx, out), p.y + 0.55 * h + 0.55 * 4 * out * (1 - out) + (round ? L.ground(height, p.rx, p.rz) : 0), mix(p.z0 + wall, p.rz, out)); n.scale.z = d; p.turner.rotation.y = p.yaw; p.turner.scale.set(1 / Math.sqrt(sq * br), sq * br, 1 / Math.sqrt(sq * br));
    p.body.position.y = 0.035 * w * Math.abs(cs); p.body.rotation.z = 0.045 * w * sn; const wv = clamp(Math.min(p.wave * 4, (1.7 - p.wave) * 5), 0, 1), there = knows && pip && t <= 0 ? clamp(Math.min((-0.2 - p.wave) * 4, (p.wave + 3.2) * 5), 0, 1) : 0;          // there: his other arm says that way
    p.arms.forEach((a, i) => { const sd = i ? 1 : -1, has = i && p.holds ? 0.12 : 1; a.rotation.set(0.55 * w * sn * sd * has, 0, sd * (0.05 + 0.9 * has * Math.max(h, fly) + (i ? 0 : 1) * wv * (2.25 + 0.32 * Math.sin(now * 11)) + (i ? 1 : 0) * there * (1.5 + 0.12 * Math.sin(now * 7)))) });
    p.feet.forEach((f, i) => { const q = i ? 1 : -1, c = p.foot[i]; f.position.set(c.x, c.y + 0.10 * w * Math.max(0, cs * q), c.z + 0.13 * w * sn * q - 0.12 * fly) });
    p.pupils.forEach(q => { q.rotation.set(clamp(-Math.atan2((v.y ?? EYE) - p.eye0, Math.max(0.8, p.near)), -0.4, 0.4) * (p.sees ? 1 : 0), p.eye, 0, 'YXZ') }); p.blink -= dt; if (p.blink < -0.24) p.blink = 1.6 + 3.1 * Math.abs(Math.sin(now * 3.3 + p.seed)); const shut = p.blink < 0 ? clamp(1.35 - Math.abs(p.blink + 0.11) / 0.085, 0, 1) : 0; p.lids.forEach((q, i) => q.rotation.x = mix(p.lay[i], 23 * RAD, shut));
  }
}

/* ------------------------------------------------------------ the visitor */
const V = { x: START, z: L.LINE.z, y: 0, yaw: 0, pitch: 0.07, vx: 0, vz: 0, glide: null, turn: 0, spin: 0 }, keys = {}, stick = { x: 0, y: 0 }, drag = { id: null, x: 0, y: 0, far: 0 };
const free = (x, z) => x > -72 && x < 88 && z > -42 && z < 128 && L.ground(height, x, z) > -10.2, stands = () => t > 0.9 ? [...solids, ...people.filter(p => p.name !== 'pip').map(p => ({ x: p.rx, z: p.rz, r: p.r * 0.75 }))] : [];
function walk(dt) {
  const k = (...n) => n.some(c => keys[c]) ? 1 : 0, turn = k('ArrowLeft') - k('ArrowRight');
  if (V.glide) { const g = V.glide; g.t += dt / 2.6; const u = soft(g.t); V.x = mix(g.x, g.tx, u); V.z = mix(g.z, g.tz, u); V.yaw = g.yaw + L.wrap(g.tyaw - g.yaw) * u; V.pitch = mix(g.pitch, g.tpitch, u); if (g.t >= 1 || (g.t > 0.55 && going > 0 && (stick.x || stick.y || k('KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown')))) V.glide = null }
  else if (t <= 0) {
    const s = clamp(k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + stick.x, -1, 1); V.vx = mix(V.vx, s * 2.4, Math.min(1, dt * 8)); const p = L.onLine(V, V.vx * dt); V.x = p.x; V.z = L.LINE.z; if (drag.id === null) { V.yaw *= Math.exp(-dt * 3); V.pitch = mix(V.pitch, 0.07, 1 - Math.exp(-dt * 3)) }
    if (k('KeyW', 'ArrowUp') || stick.y > 0.75) L.atSign(V.x, SIGNX()) ? take() : nope();
  } else {
    const run = k('ShiftLeft', 'ShiftRight') ? 5.2 : 2.7, f = clamp(k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') + stick.y, -1, 1), s = clamp(k('KeyD') - k('KeyA') + stick.x, -1, 1), l = Math.max(1, Math.hypot(f, s)), sn = Math.sin(V.yaw), cs = Math.cos(V.yaw), e = Math.min(1, dt * 9); V.yaw += turn * 1.9 * dt;
    V.vx = mix(V.vx, (-sn * f + cs * s) / l * run, e); V.vz = mix(V.vz, (-cs * f - sn * s) / l * run, e); if (Math.hypot(V.vx, V.vz) > 0.01) { const q = L.move(V, V.vx * dt, V.vz * dt, 0.35, stands(), free); V.x = q.x; V.z = q.z }
  }
  V.y = mix(V.y, t > 1 ? L.ground(height, V.x, V.z) : 0, Math.min(1, dt * 10)); rig.position.set(V.x, V.y, V.z); rig.rotation.y = 0; camera.position.set(0, EYE, 0); camera.rotation.set(V.pitch, V.yaw, 0); inHand(dt);
}
const upright = () => camera.aspect < 1 ? 68 : 52;
/** The page in your hand: while it is flat a drag turns it until you look along its edge. Let go and it swings back. */
function inHand(dt) {
  const was = V.turn; if (!was) return; if (drag.id === null || t > 0) ({ k: V.turn, v: V.spin } = L.letGo(was, V.spin, dt)); else V.spin = 0; const k = V.turn, q = L.turned(k, V.x, V.pitch); rig.position.x += q.x - V.x; rig.position.z += q.z - L.LINE.z; camera.position.y += q.y - EYE; camera.rotation.set(q.pitch, V.yaw + q.yaw, 0);
  camera.fov = upright() * q.lens; camera.updateProjectionMatrix(); const s = (1 - soft((t - 0.5) / 0.8)) * (1 - soft(Math.abs(k) / 0.2)); ledge.scale.z = Math.max(s, 1e-3); ledge.visible = t < 1.6 && s > 0.01;          // the line you stand on is not part of the page
}
let nudge = -4; const nope = () => { if (now - nudge > 0.9) nudge = now };          // who tries to go into the depth anywhere else sees the sign hop
const SIGNX = () => NODE.sign?.position.x ?? 2.2;
addEventListener('keydown', e => { if (!up || e.metaKey || e.ctrlKey || e.altKey || (e.code === 'Space' && e.target.closest?.('button'))) return; keys[e.code] = true; if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault(); if (e.repeat) return; if (e.code === 'KeyF') (t > 0 && going >= 0 ? untake : take)(); if (e.code === 'Space') hello() }); addEventListener('keyup', e => keys[e.code] = false); addEventListener('blur', handsOff); document.addEventListener('visibilitychange', () => document.hidden && handsOff());
function handsOff() { for (const k in keys) keys[k] = false; drag.id = null; dropStick() }          // nobody holds anything any more
const ray = new T.Vector3();
function pick(cx, cy) { ray.set(cx / innerWidth * 2 - 1, 1 - cy / innerHeight * 2, 0.5).unproject(camera); camera.getWorldPosition(a_); return touchAt(a_, ray.sub(a_).normalize()) }
/** What a ray meets: the sign or somebody. hit: how far it passes, in their own widths; under 1 is a hit. In the round town the one in front wins where bodies cover each other, else the one it passes nearest. */
function touchAt(o, d, wide = 1) { const hit = (x, y, z, r) => { b_.set(x, y, z).sub(o); far = b_.dot(d); return far > 0 ? b_.addScaledVector(d, -far).length() / (r * wide) : 9 }; let best = 1, who = null, far = 0, front = 1e9; if (t <= 0) { const k = hit(SIGNX(), 1.2, NODE.sign.position.z, 0.85); if (k < best) { best = k; who = 'sign' } } for (const p of people) if (t > 0 || stays(p)) { const q = p.node.position, k = hit(q.x, q.y + p.h * 0.55, q.z, p.h * 0.42), body = t > 0 && k < 1 && Math.hypot(b_.x, b_.z) < p.r && Math.abs(b_.y) < p.h * 0.5; if (body ? far < front : front === 1e9 && k < best) { if (body) front = far; best = k; who = p } } return who }
function use(w) { if (w === 'sign') { take(clamp(V.x, L.LINE.x0, L.LINE.x1), V.z); return true } if (w) { w.hop = 1; w.wave = 1.7; w.friend = true; return true } return false }          // whoever you say hello to stays round from now on
const hello = () => { let best = null; for (const p of people) { const d = Math.hypot(p.node.position.x - V.x, p.node.position.z - V.z); if (d < (t > 0 ? 4 : 9) && (t > 0 || stays(p)) && (!best || d < best[0])) best = [d, p] } if (best) use(best[1]) };          // the space bar: whoever is nearest jumps
canvas.addEventListener('pointerdown', e => { if (drag.id !== null) return; Object.assign(drag, { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0 }); canvas.setPointerCapture(e.pointerId) });
canvas.addEventListener('pointermove', e => { if (e.pointerId !== drag.id) return; if (!e.buttons) { drag.id = null; return } const dx = e.clientX - drag.x, dy = e.clientY - drag.y, k = 0.0042 * (touch ? 1.3 : 1); drag.x = e.clientX; drag.y = e.clientY; drag.far += Math.abs(dx) + Math.abs(dy); if (V.glide) return; V.pitch = clamp(V.pitch + dy * k, -1.2, 1.2); if (t <= 0) { V.turn = clamp(V.turn - dx * 2.6 / innerWidth, -1, 1); V.pitch = clamp(V.pitch, -0.2, 0.3) } else V.yaw += dx * k });
for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(n, e => { if (e.pointerId !== drag.id) return; drag.id = null; if (drag.far < 8 && n === 'pointerup') use(pick(e.clientX, e.clientY)) });
let dropStick;
{ const pad = $('stick'), nub = $('nub'); let id = null; const set = e => { const r = pad.getBoundingClientRect(), q = r.width / 2; let x = (e.clientX - r.left - q) / (q * 0.75), y = (e.clientY - r.top - q) / (q * 0.75); const l = Math.max(1, Math.hypot(x, y)); x /= l; y /= l; if (t <= 0 && Math.abs(y) < 0.8) y = 0; stick.x = Math.abs(x) < 0.12 ? 0 : x; stick.y = Math.abs(y) < 0.12 ? 0 : -y; nub.style.transform = `translate(${x * q * 0.6}px,${y * q * 0.6}px)` }, off = e => { if (e.pointerId === id) dropStick() }; dropStick = () => { id = null; stick.x = stick.y = 0; nub.style.transform = '' };
  pad.addEventListener('pointerdown', e => { if (id !== null) return; id = e.pointerId; pad.setPointerCapture(id); set(e) }); pad.addEventListener('pointermove', e => e.pointerId === id && set(e)); pad.addEventListener('pointerup', off); pad.addEventListener('pointercancel', off); pad.addEventListener('lostpointercapture', off) }

/* ------------------------------------------------------------ the few words on the screen */
let told = '', quiet = 0, holds = 0;          // holds: until when a word stays that has to be read
$('again').onclick = untake;
function tell() {
  if (STILL && !ask.has('hud')) return; const say = $('say'), flat = t <= 0 && going <= 0, at = flat && L.atSign(V.x, SIGNX()), what = mode === 'ar' ? (!xr.placed ? 'put' : t <= 0 ? 'side' : '') : flat ? (at ? 'sign' : 'line') : isRound() && !V.glide ? (people.some(p => p.friend) ? 'friend' : 'round') : ''; $('again').hidden = flat || mode !== 'page' || !isRound(); $('stick').hidden = !touch || mode !== 'page'; if (what === told || now < holds) return; told = what; quiet = 0; say.classList.remove('off');
  say.innerHTML = { put: '<span>Tap the table.</span>', side: '<span>Now go to its side.</span>', sign: '<button id="go">that way ↑</button>', line: touch ? '<span>You can go left and right. Drag to turn the page.</span>' : '<span><kbd>←</kbd><kbd>→</kbd> You can go left and right. Drag to turn the page.</span>', round: touch ? '<span>Now you can go anywhere. Tap people.</span>' : '<span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Go anywhere. Drag to look. <kbd>Space</kbd> says hello.</span>', friend: '<span>Whoever you say hello to stays round.</span>' }[what] || ''; const go = $('go'); if (go) go.onclick = () => take();
}

/* ------------------------------------------------------------ headsets */
const hands = [], disc = (a, b, color, order, opacity = 1) => { const m = new T.Mesh((a ? new T.RingGeometry(a, b, 48) : new T.CircleGeometry(b, 48)).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false, fog: false })); m.renderOrder = order; return m }, ring = disc(0.30, 0.42, '#E4573D', 21), dots = new T.InstancedMesh(new T.SphereGeometry(0.036, 10, 8), new T.MeshBasicMaterial({ color: '#E4573D', fog: false }), 240), M_ = new T.Matrix4(); ring.add(disc(0, 0.46, '#FFF4DC', 20, 0.55)); dots.frustumCulled = false; ring.visible = dots.visible = false; scene.add(ring, dots);
const xr = { snapped: false, aim: null, land: null, hit: null, placed: false, open: false, born: null, spot: null, head: new T.Vector3() };
function handsOn(geometry) { for (const i of [0, 1]) { const c = renderer.xr.getController(i), m = new T.Mesh(geometry, new T.MeshLambertMaterial({ vertexColors: true, emissive: '#5a2018' })); m.position.set(0, 0, 0.05); m.visible = false; c.add(m); c.userData = { hand: m }; c.addEventListener('connected', e => { c.userData.src = e.data; mittens() }); c.addEventListener('disconnected', () => { c.userData.src = null; mittens() }); c.addEventListener('selectstart', () => press(c)); c.addEventListener('selectend', () => release(c)); rig.add(c); hands.push(c) } }
const mittens = () => { for (const c of hands) c.userData.hand.visible = mode === 'vr' && c.userData.src?.targetRayMode === 'tracked-pointer' };
const pointing = c => { a_.setFromMatrixPosition(c.matrixWorld); ray.set(0, 0, -1).transformDirection(c.matrixWorld); return [a_, ray] };
/** On the table: whom a ray means, in the town's own metres. They are 2 cm tall there, so near is good enough. */
const tiny = c => { if (mode !== 'ar' || !xr.placed || t <= 0) return null; const [o, d] = pointing(c); hold.updateWorldMatrix(true, false); M_.copy(hold.matrixWorld).invert(); const w = touchAt(o.applyMatrix4(M_), d.transformDirection(M_), 1.7); return w === 'sign' ? null : w };
function press(c) { if (mode === 'ar') { const w = tiny(c); return w ? use(w) : place() } if (use(touchAt(...pointing(c)))) return; if (t <= 0) { if (L.atSign(xr.head.x, SIGNX())) take(xr.head.x, xr.head.z); return } xr.aim = c }
function release(c) { if (xr.aim === c) jumpThere() }
function jumpThere() { xr.aim = null; ring.visible = dots.visible = false; if (!xr.land) return; rig.position.x += xr.land.x - xr.head.x; rig.position.z += xr.land.z - xr.head.z; rig.position.y = xr.land.y; for (const p of people) if (Math.hypot(p.rx - xr.land.x, p.rz - xr.land.z) < p.r + 0.8) p.hop = 1; xr.land = null }          // whoever you land right next to gets a fright
function inVR(dt) {
  camera.getWorldPosition(xr.head); const h = xr.head; V.x = h.x; V.z = h.z; let mx = 0, my = 0, lx = 0, ly = 0;
  for (const c of hands) { const g = c.userData.src?.gamepad, a = g?.axes; if (!a) continue; const x = a[2] ?? a[0] ?? 0, y = a[3] ?? a[1] ?? 0; if (c.userData.src.handedness === 'left') { mx = x; my = y } else { lx = x; ly = y; c.userData.push = y } }
  if (Math.abs(mx) < 0.15) mx = 0; if (Math.abs(my) < 0.15) my = 0; camera.getWorldDirection(b_); const yaw = Math.atan2(-b_.x, -b_.z), sn = Math.sin(yaw), cs = Math.cos(yaw);
  if (t <= 0) { const s = Math.abs(lx) > Math.abs(mx) && Math.abs(lx) > 0.15 ? lx : mx, q = L.onLine(h, s * 1.8 * dt); rig.position.x += q.x - h.x; rig.position.y = 0; if (h.z < L.LINE.z - 0.45 || (L.atSign(h.x, SIGNX()) && (my < -0.7 || ly < -0.7))) take(h.x, h.z); else if (my < -0.7 || ly < -0.7) nope(); return }          // whoever steps off the line with their own feet sees it happen too
  if (mx || my) { const f = -my, q = L.move(h, (-sn * f + cs * mx) * 2.2 * dt, (-cs * f - sn * mx) * 2.2 * dt, 0.3, stands(), free); rig.position.x += q.x - h.x; rig.position.z += q.z - h.z }
  if (Math.abs(lx) > 0.7 && !xr.snapped && !xr.aim) { const a = -Math.sign(lx) * 30 * RAD, dx = rig.position.x - h.x, dz = rig.position.z - h.z; rig.rotation.y += a; rig.position.x = h.x + dx * Math.cos(a) + dz * Math.sin(a); rig.position.z = h.z - dx * Math.sin(a) + dz * Math.cos(a); xr.snapped = true } if (Math.abs(lx) < 0.4) xr.snapped = false;
  const right = hands.find(c => c.userData.src?.handedness === 'right'); if (!xr.aim && right && ly < -0.75 && t > 1) { xr.aim = right; xr.byStick = true } if (xr.aim && xr.byStick && ly > -0.4) { xr.byStick = false; jumpThere() }
  if (!xr.aim) rig.position.y = mix(rig.position.y, L.ground(height, h.x, h.z), Math.min(1, dt * 8));
  if (xr.aim) { const [o, d] = pointing(xr.aim), g = L.arc(o, d, (x, z) => L.ground(height, x, z)), to = g.hit && L.beside(g.hit, 0.32, solids), ok = to && free(to.x, to.z); const N = 8; dots.count = Math.min(240, (g.pts.length - 1) * N); for (let i = 0; i < dots.count; i++) { const a = g.pts[Math.floor(i / N)], b = g.pts[Math.floor(i / N) + 1], u = i % N / N, x = mix(a.x, b.x, u), y = mix(a.y, b.y, u), z = mix(a.z, b.z, u), s = 0.35 + 0.22 * Math.hypot(x - h.x, y - h.y, z - h.z); dots.setMatrixAt(i, M_.makeScale(s, s, s).setPosition(x, y, z)) } dots.instanceMatrix.needsUpdate = true; dots.visible = true; ring.visible = !!ok; xr.land = ok ? { x: to.x, y: L.ground(height, to.x, to.z), z: to.z } : null; if (ok) ring.position.set(to.x, xr.land.y + 0.05, to.z) }          // one line from your hand to the ring
}
/* AR: the town on a table, 60 cm wide. From the front it is a card; go to its side and it is a town. */
const reticle = new T.Mesh(new T.RingGeometry(0.07, 0.085, 40).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#E4573D' })); reticle.visible = false; scene.add(reticle);
function onTable(x, y, z, yaw, scale = CARD) { world.position.set(x, y, z); world.rotation.y = yaw; world.scale.setScalar(scale); world.updateMatrixWorld(true); xr.placed = true; world.visible = true; fitShadow(scale) }
function place() { const h = xr.head; if (xr.spot) { const p = xr.spot; if (xr.placed && Math.hypot(p.x - world.position.x, p.z - world.position.z) < 0.42) { const s = world.worldToLocal(a_.copy(h)); (t > 0 ? untake : () => take(clamp(s.x, -21, 21), 9))(); return } onTable(p.x, p.y, p.z, Math.atan2(h.x - p.x, h.z - p.z)); xr.born = now } else if (!xr.placed) { camera.getWorldDirection(b_); const l = Math.hypot(b_.x, b_.z) || 1, x = h.x + b_.x / l * 0.8, z = h.z + b_.z / l * 0.8; onTable(x, h.y - 0.45, z, Math.atan2(h.x - x, h.z - z)); xr.born = now } }
function inAR(frame) {
  camera.getWorldPosition(xr.head); const hit = xr.hit && frame?.getHitTestResults(xr.hit)[0], pose = hit?.getPose(renderer.xr.getReferenceSpace()); xr.spot = pose ? new T.Vector3().copy(pose.transform.position) : null; reticle.visible = !!pose && !(xr.placed && Math.hypot(xr.spot.x - world.position.x, xr.spot.z - world.position.z) < 0.42); if (pose) reticle.position.copy(xr.spot); if (!xr.placed) return; if (xr.born !== null) { const u = (now - xr.born) / 0.55; world.scale.setScalar(CARD * Math.max(0.01, L.spring(u))); if (u >= 1) xr.born = null; world.updateMatrixWorld(true); renderer.shadowMap.needsUpdate = true } const s = world.worldToLocal(a_.copy(xr.head)), deg = Math.abs(Math.atan2(s.x, s.z)) / RAD; V.x = s.x; V.z = s.z; V.y = s.y;
  let w = null; for (const c of hands) if (c.userData.src) w ||= tiny(c); ring.visible = !!w; if (w) { const k = world.scale.x * w.r / 0.24; ring.scale.setScalar(k * 0.95); ring.position.copy(w.node.position); ring.position.y += 0.08; hold.localToWorld(ring.position); ring.quaternion.copy(world.quaternion) }          // a ring at the feet of whoever your hand points at
  const o = L.tableOpen(xr.open, deg); if (o !== xr.open) { xr.open = o; if (o) { if (going <= 0 && t <= 0) take(Math.sign(s.x) * 21, 9); else going = 1 } else untake() }
}
function enter(kind) { mode = kind; const ar = kind === 'ar'; ring.material.depthTest = ar; ring.children[0].visible = !ar; camera.near = kind === 'page' ? 0.2 : 0.05; camera.updateProjectionMatrix(); dome.visible = !ar; U.uClip.value = ar ? 1 : 0; U.uHang.value = ar ? 0.25 : 1; U.uUp.value = ar ? 14 / 9 : 1; U.uInk.value = ar ? 1.5 : 1; V.glide = null; handsOff(); holds = 0; xr.aim = xr.land = null; xr.byStick = false; settle(); if (ar) { t = 0; going = 0; xr.placed = xr.open = false; world.visible = false; rig.position.set(0, 0, 0); rig.rotation.y = 0; plan(0, 9) } else { world.visible = true; world.position.set(0, 0, 0); world.rotation.y = 0; world.scale.setScalar(1); world.updateMatrixWorld(true); fitShadow(1); reticle.visible = ring.visible = dots.visible = false; ring.scale.setScalar(1); ring.quaternion.identity() } if (kind === 'vr') { rig.position.set(V.x, V.y, V.z); rig.rotation.y = t > 0 ? V.yaw : 0 } mittens(); for (const s of inks) s.visible = t < end; shape(); told = '?'; tell() }
let asking = false;
async function session(kind) {
  if (asking || renderer.xr.isPresenting) return; asking = true; let s = null;
  try {
    s = await navigator.xr.requestSession('immersive-' + kind, kind === 'ar' ? { requiredFeatures: ['local-floor'], optionalFeatures: ['hit-test', 'dom-overlay'], domOverlay: { root: $('hud') } } : { requiredFeatures: ['local-floor'], optionalFeatures: ['bounded-floor', 'hand-tracking'] }); renderer.xr.setReferenceSpaceType('local-floor'); renderer.xr.setFoveation(1); s.addEventListener('end', () => { xr.hit = null; if (mode === 'ar') { t = 0; going = 0; V.x = START; V.z = L.LINE.z; V.yaw = 0 } enter('page'); size() });
    await renderer.xr.setSession(s); const rates = s.supportedFrameRates; if (rates?.includes?.(72)) s.updateTargetFrameRate(72).catch(() => { }); enter(kind); if (kind === 'ar') { try { xr.hit = await s.requestHitTestSource({ space: await s.requestReferenceSpace('viewer') }) } catch { xr.hit = null } }
  } catch (e) { await s?.end().catch(() => { }); const o = $('say'); told = 'no'; holds = now + 4; o.classList.remove('off'); o.innerHTML = '<span></span>'; o.firstChild.textContent = 'This device said no: ' + (e.message || e.name) } finally { asking = false }
}
for (const k of ['vr', 'ar']) navigator.xr?.isSessionSupported('immersive-' + k).then(ok => { $(k).hidden = !ok || (STILL && !ask.has('hud')); $(k).onclick = e => { if (e.detail) $(k).blur(); session(k) } }).catch(() => { });

/* ------------------------------------------------------------ every picture */
let frames = 0, slow = 0, sharp = Math.min(devicePixelRatio || 1, touch ? 2 : 2); const eye = new T.Vector3();
function size() { if (renderer.xr.isPresenting) return; const w = innerWidth, h = innerHeight; renderer.setPixelRatio(sharp); renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = upright(); camera.updateProjectionMatrix() } addEventListener('resize', size);
function step(dt, frame) {
  now += dt; U.uNow.value = now % 1000; if (going) { const was = t; t = clamp(t + going * dt * (going < 0 ? 1.7 : 1), 0, end); if (t !== was) shape(); if (going < 0 && t <= 0) { going = 0; shape() } else if (t >= end) { going = 0; wise = true } } else if (t >= end) for (const p of pieces) if (p.kind === 'sky') sky(p, 1);
  if (mode === 'page') walk(dt); else if (mode === 'vr') inVR(dt); else inAR(frame); camera.getWorldPosition(eye); const v = mode === 'page' ? { x: V.x, z: V.z, y: V.y + EYE, yaw: V.yaw } : mode === 'ar' ? { x: V.x, z: V.z, y: V.y } : { x: eye.x, z: eye.z, y: eye.y, yaw: Math.atan2(-camera.getWorldDirection(b_).x, -b_.z) }; live(dt, v);
  if (NODE.sign) { const u = now - nudge, k = t <= 0 && u < 1.4 ? Math.exp(-3.4 * u) : 0, p = going > 0 && t < 0.42 ? t / 0.42 : 0, b = Math.sin(Math.PI * p); if (u > 8) nudge = now; NODE.sign.rotation.z = 0.15 * Math.sin(17 * u) * k - 0.20 * b; NODE.sign.position.y = 0.13 * Math.abs(Math.sin(8.5 * u)) * k + 0.22 * b }          // it jumps the moment it is pressed, and then the town follows
  if (sails) sails.node.rotateOnAxis(sails.axis, dt * 0.55); for (const [i, n] of ['balloon', 'balloon2'].entries()) if (NODE[n]) NODE[n].position.y = NODE[n].userData.y + 1.6 * Math.sin(now * 0.23 + i * 2);
  const busy = going || people.some(p => p.pace > 0.05 || p.hop > 0); if (busy && (frames % (renderer.xr.isPresenting || touch ? 3 : 1) === 0 || STILL)) renderer.shadowMap.needsUpdate = true; frames++; if ((quiet += dt) > 7 && (told === 'round' || told === 'friend')) $('say').classList.add('off'); if (frames % 6 === 0) tell();
}
function draw() { renderer.info.reset(); renderer.render(scene, camera) }
let ears = null;          // what the ears need to know; before the first press they are silent, and in a film they are not there
const see = () => { return { t, going, end, mode, placed: xr.placed, glides: !!V.glide, turn: V.turn, spin: V.spin, v: { x: V.x, z: V.z, yaw: mode === 'vr' ? Math.atan2(-camera.getWorldDirection(b_).x, -b_.z) : V.yaw }, houses: houses.map(p => ({ t0: p.t0, x: p.home.x })), people: people.map(p => ({ name: p.name, x: p.node.position.x, z: p.node.position.z, hop: p.hop })) } };
/* ?speed: how many pictures a second this device really draws: beside the buttons, and in a headset on a small board in front of you. For whoever films it on a real one */
const meter = ask.has('speed') && (() => {
  const gaps = [], el = document.createElement('div'), cv = document.createElement('canvas'), g = cv.getContext('2d'); el.id = 'speed'; $('hud').append(el); cv.width = 640; cv.height = 128; const map = new T.CanvasTexture(cv), board = new T.Mesh(new T.PlaneGeometry(0.40, 0.08), new T.MeshBasicMaterial({ map, transparent: true, depthTest: false, toneMapped: false, fog: false })); board.position.set(0, -0.36, -1); board.renderOrder = 50; board.visible = false; camera.add(board); let next = 0;
  return { get text() { return el.textContent }, tick(gap) { gaps.push(gap); if (gaps.length > 240) gaps.shift(); if (now < next) return; next = now + 0.5; const q = L.speed(gaps), text = `${q.now.toFixed(0)} pictures a second, slowest moment ${q.low.toFixed(0)}`; el.textContent = text; board.visible = renderer.xr.isPresenting; g.clearRect(0, 0, 640, 128); g.fillStyle = 'rgba(58,38,32,.8)'; g.beginPath(); g.roundRect(4, 14, 632, 100, 50); g.fill(); g.fillStyle = '#FFF4DC'; g.font = `800 34px ${getComputedStyle(document.body).fontFamily}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 320, 66); map.needsUpdate = true } };
})();
let last = 0; function loop(ms, frame) { if (last) meter && meter.tick(ms - last); const dt = Math.min(0.05, (ms - last) / 1000 || 0.014); if (!renderer.xr.isPresenting && last) { slow = L.drag(slow, ms - last); if (slow > 24 && sharp > 1 && frames > 120) { sharp = Math.max(1, sharp * 0.8); slow = 12; size() } } last = ms; step(dt, frame); draw(); ears?.frame() }

/* ------------------------------------------------------------ begin */
/** One file, bit by bit. If it breaks off, or says nothing for 15 seconds, it is asked for once more. */
async function fetched(f, sofar, again = true) {
  const stop = new AbortController(); let dog = 0; const wait = () => { clearTimeout(dog); dog = setTimeout(() => stop.abort(), 15000) };
  try { wait(); const r = await fetch(f, { signal: stop.signal }), bits = [], from = r.body.getReader(); if (!r.ok) throw new Error(f + ' ' + r.status); for (let n = 0; ;) { const { done, value } = await from.read(); if (done) return await new Blob(bits).arrayBuffer(); wait(); bits.push(value); sofar(n += value.length) } }
  catch (e) { if (!again) throw e; await new Promise(r => setTimeout(r, 700)); return fetched(f, sofar, false) } finally { clearTimeout(dog) }
}
async function start() {
  const bar = $('bar').firstChild, got = {}, load = async (f, whole) => new T.GLTFLoader().parseAsync(await fetched(f, n => { got[f] = Math.min(1, n / whole); bar.style.width = 100 * (0.7 * (got[files[0]] || 0) + 0.3 * (got[files[1]] || 0)) + '%' }), './');
  const files = LIGHT ? ['./town.glb', './people.glb'] : ['./town_fine.glb', './people_fine.glb'], [town, folk] = await Promise.all([load(files[0], LIGHT ? 3.6e6 : 6.7e6), load(files[1], LIGHT ? 1.3e6 : 3.6e6)]); height = town.scene.userData.height; let mitten = null; folk.scene.traverse(o => { if (o.name === 'mitten') mitten = o.geometry }); build(town); build(folk); for (const p of people) p.eye0 = p.eye; crowd(); handsOn(mitten);
  if (NODE.mill_sails) { const p = pieces.find(p => p.name === 'mill'); sails = { node: NODE.mill_sails, axis: new T.Vector3(...town.scene.getObjectByName('mill_sails').userData.axis).normalize() }; void p } for (const n of ['balloon', 'balloon2']) if (NODE[n]) NODE[n].userData.y = NODE[n].position.y;
  for (const p of people) p.x = clamp(p.x, -19, 19); plan(2.2, 9); size(); shape(); live(0.001, { x: V.x, z: V.z, y: EYE }); fitShadow(1); step(0.001); renderer.compile(scene, camera); for (const s of [1.2, end, 0]) { t = s; for (const q of inks) q.visible = t < end; shape(); draw() }  if (!away) { here(); up = true } if (STILL) $('wait').hidden = true; tell(); if (!STILL) { ears = sound({ see, button: $('ear'), away: () => document.hidden && !renderer.xr.isPresenting }); renderer.setAnimationLoop(loop) }
}
const ready = start().catch(e => { oops('The town did not arrive.'); console.error(e); throw e });

/* for proof.mjs and for filming: __town.film(seconds) goes on by exact pictures */
window.__town = { ledge,
  ready, get inks() { return inks }, get casts() { return casts }, get land() { return landMesh }, outside, hold, sun, dome, V, people, pieces, NODE, renderer, scene, camera, U, take, untake, plan, session, xr, L, see, get ears() { return ears }, get t() { return t }, get end() { return end }, get mode() { return mode }, get meter() { return meter }, get wise() { return wise }, set wise(v) { wise = v; settle(); shape() }, greet(n) { return use(people.find(p => p.name === n)) }, step, draw,
  depth(k) { one = k === null ? null : L.oneFor(k); for (const q of inks) q.visible = one !== null ? one < 0.8 : t < end; shape(); return one },          // the one number, moved by hand: 0 a drawing, 1 a town, null: back to the clock
  film(seconds, fps = 60) { for (let i = 0, n = Math.max(1, Math.round(seconds * fps)); i < n; i++) step(seconds / n); draw() },
  to(s) { plan(from.x, from.y); t = clamp(s, 0, end); going = 0; for (const q of inks) q.visible = t < end; shape(); renderer.shadowMap.needsUpdate = true; draw() },
  look(px, py, pz, tx, ty, tz, fov) { V.glide = null; V.x = px; V.z = pz; rig.position.set(px, 0, pz); camera.position.set(0, py, 0); camera.up.set(0, 1, 0); rig.updateMatrixWorld(true); camera.lookAt(tx, ty, tz); if (fov) { camera.fov = fov; camera.updateProjectionMatrix() } renderer.shadowMap.needsUpdate = true; draw() },
  table(deg, far = 0.66, high = 0.33, s = 9) {
    if (mode !== 'ar') { enter('ar'); const wood = new T.Mesh(new T.CylinderGeometry(0.52, 0.50, 0.03, 72), new T.MeshLambertMaterial({ color: '#B89670', emissive: '#a88e6e' })), cloth = new T.Mesh(new T.CylinderGeometry(0.05, 0.09, 0.74, 24), new T.MeshLambertMaterial({ color: '#6A4630', emissive: '#5a3c28' })), floor = new T.Mesh(new T.CircleGeometry(9, 48).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#CDBFAC' })); wood.position.y = 0.7345; cloth.position.y = 0.36; wood.receiveShadow = true; scene.add(wood, cloth, floor); renderer.setClearColor('#D8D3CA', 1) } onTable(0, 0.75, 0, 0); const a = deg * RAD; rig.position.set(0, 0, 0); V.x = Math.sin(a) * far / CARD; V.z = Math.cos(a) * far / CARD; V.y = high / CARD; if (L.tableOpen(false, Math.abs(deg))) { plan(Math.sign(deg) * 21, 9); t = Math.min(end, s) } else t = 0; going = 0; for (const q of inks) q.visible = t < end; shape(); for (let i = 0; i < 90; i++) live(1 / 60, { x: V.x, z: V.z, y: V.y }); camera.fov = 40; camera.updateProjectionMatrix(); camera.position.set(Math.sin(a) * far, 0.75 + high, Math.cos(a) * far); camera.up.set(0, 1, 0); rig.updateMatrixWorld(true); camera.lookAt(0, 0.80, 0); renderer.shadowMap.needsUpdate = true; draw() },
  info() { const i = renderer.info; return { calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs.length } },
};
