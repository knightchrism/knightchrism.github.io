// GeoKnight GIS — Cape Canaveral Launch Coast 3D. Proprietary. © GeoKnight GIS. All rights reserved.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/CSS2DRenderer.js';

const Q = new URLSearchParams(location.search);
const CAPTURE = Q.has('capture'), MANUAL = CAPTURE || Q.has('still'); // still: manual frames with the UI visible (automated screenshots)
const MOBILE = matchMedia('(max-width: 760px)').matches || (navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < 820);
const $ = s => document.querySelector(s);
const ld = (p, s) => { $('#ldBar').style.width = (p * 100) + '%'; if (s) $('#ldS').textContent = s; };
if (CAPTURE) document.body.classList.add('capture');

// ---------- state ----------
const S = { exag: 8, haz: false, roads: false, slrIdx: 2, slrOn: false, bathy: true, corr: false, pads: true, names: true, basemap: 'imagery', touring: false };
let D; // scene.json
let H = null, NX, NY; // height grid (metres) for picking
const KM = 1 / 1000;

// ---------- renderer ----------
function webglOK() { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } }
if (!webglOK()) { $('#loader').innerHTML = '<div class="fallback"><img src="../../assets/img/unique-maps/cape-canaveral-3d-default.webp" width="1600" height="900" alt="Live 3D map preview of Cape Canaveral and Merritt Island, looking southeast over the Indian River and Banana River toward the Atlantic, with launch-complex markers."><p>This live 3D map needs a WebGL-capable browser.</p></div>'; throw new Error('no webgl'); }
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, logarithmicDepthBuffer: true, preserveDrawingBuffer: MANUAL, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, MOBILE ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
$('#stage').appendChild(renderer.domElement);
const labelR = new CSS2DRenderer({ element: $('#labels') });
labelR.setSize(innerWidth, innerHeight);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x0a1d36, 0.0042);
const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.05, 3000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.07;
controls.maxPolarAngle = THREE.MathUtils.degToRad(84);
controls.minDistance = 1.2; controls.maxDistance = 260;
controls.zoomSpeed = 0.9; controls.rotateSpeed = 0.6;
controls.screenSpacePanning = false;

// lights
const hemi = new THREE.HemisphereLight(0xdfeaff, 0x1b2a3a, 1.25); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.4); sun.position.set(60, 55, 25); scene.add(sun);
const fill = new THREE.DirectionalLight(0x9cc4ff, 0.35); fill.position.set(-50, 30, -40); scene.add(fill);

const world = new THREE.Group(); scene.add(world);
const tl = new THREE.TextureLoader();
const maxAniso = renderer.capabilities.getMaxAnisotropy();
function loadTex(url) { return new Promise((res, rej) => tl.load(url, t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; res(t); }, undefined, rej)); }
async function loadBin(url, onp) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(r.status + ' ' + url);
  // Content-Length is the compressed size when the browser decodes gzip.
  const hinted = +r.headers.get('content-length') || 0;
  const chunks = [];
  let received = 0;
  if (r.body) {
    const rd = r.body.getReader();
    for (;;) {
      const { done, value } = await rd.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      if (onp && hinted) onp(Math.min(received / hinted, 0.99));
    }
  } else {
    const raw = new Uint8Array(await r.arrayBuffer());
    chunks.push(raw);
    received = raw.length;
  }
  const buf = new Uint8Array(received);
  let off = 0;
  for (const c of chunks) { buf.set(c, off); off += c.length; }
  if (onp) onp(1);
  return new Int16Array(buf.buffer);
}

// ---------- geo ----------
let EXT, W, Hh; // extent km
function utmInv(E, N, zone = 17) { // WGS84 UTM -> lat/lon (Snyder)
  const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996, e2 = f * (2 - f), ep2 = e2 / (1 - e2);
  const x = E - 500000, M = N / k0, mu = M / (a * (1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 ** 3 / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu) + (151 * e1 ** 3 / 96) * Math.sin(6 * mu);
  const C1 = ep2 * Math.cos(p1) ** 2, T1 = Math.tan(p1) ** 2, N1 = a / Math.sqrt(1 - e2 * Math.sin(p1) ** 2), R1 = a * (1 - e2) / (1 - e2 * Math.sin(p1) ** 2) ** 1.5, Dd = x / (N1 * k0);
  const lat = p1 - (N1 * Math.tan(p1) / R1) * (Dd * Dd / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * Dd ** 4 / 24 + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * Dd ** 6 / 720);
  const lon = (Dd - (1 + 2 * T1 + C1) * Dd ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * Dd ** 5 / 120) / Math.cos(p1);
  return [lat * 180 / Math.PI, (zone * 6 - 183) + lon * 180 / Math.PI];
}
const scene2ll = (x, z) => utmInv(D.extent.center[0] + x * 1000, D.extent.center[1] - z * 1000);
function heightAt(x, z) { // metres, bilinear on hi/lo grid
  if (!H) return 0;
  const u = (x - EXT.x0) / W * (NX - 1), v = (z - EXT.z0) / Hh * (NY - 1);
  if (u < 0 || v < 0 || u > NX - 1 || v > NY - 1) return null;
  const i = Math.min(Math.floor(u), NX - 2), j = Math.min(Math.floor(v), NY - 2), fu = u - i, fv = v - j;
  const h = (a, b) => H[b * NX + a] / 100;
  return (h(i, j) * (1 - fu) + h(i + 1, j) * fu) * (1 - fv) + (h(i, j + 1) * (1 - fu) + h(i + 1, j + 1) * fu) * fv;
}
const gy = (x, z, lift = 0) => Math.max(heightAt(x, z) ?? 0, 0) * KM * S.exag + lift;

// ---------- terrain ----------
let terrain, terrainMat, water, walls, rim, floor;
const U = { uSlr: { value: null }, uSlrLevel: { value: 2 }, uSlrOn: { value: 0 }, uTime: { value: 0 } };
function buildTerrain(hgt, nx, ny, stride = 1) {
  const gx = Math.floor((nx - 1) / stride) + 1, gz = Math.floor((ny - 1) / stride) + 1;
  const pos = new Float32Array(gx * gz * 3), uv = new Float32Array(gx * gz * 2);
  for (let j = 0, k = 0; j < gz; j++) for (let i = 0; i < gx; i++, k++) {
    const si = Math.min(i * stride, nx - 1), sj = Math.min(j * stride, ny - 1);
    pos[k * 3] = EXT.x0 + si / (nx - 1) * W; pos[k * 3 + 1] = hgt[sj * nx + si] / 100 * KM; pos[k * 3 + 2] = EXT.z0 + sj / (ny - 1) * Hh;
    uv[k * 2] = si / (nx - 1); uv[k * 2 + 1] = 1 - sj / (ny - 1);
  }
  const idx = new Uint32Array((gx - 1) * (gz - 1) * 6);
  for (let j = 0, k = 0; j < gz - 1; j++) for (let i = 0; i < gx - 1; i++) {
    const a = j * gx + i, b = a + 1, c = a + gx, d = c + 1; idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  // normals with exaggeration folded in later via scale; compute on exaggerated copy for nicer shading
  g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}
function makeTerrainMat(map) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.93, metalness: 0.0 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vH; varying vec2 vUv0;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = position.y; vUv0 = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying float vH; varying vec2 vUv0; uniform sampler2D uSlr; uniform float uSlrLevel; uniform float uSlrOn; uniform float uTime;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      if (uSlrOn > 0.5 && vH > 0.0) {
        float raw = texture2D(uSlr, vUv0).r;
        float code = floor(raw * 255.0 / 40.0 + 0.5);
        if (raw < 0.99 && code <= uSlrLevel + 0.1) {
          vec3 c = vec3(0.498, 0.694, 0.788);
          if (code > 0.5) c = vec3(1.0, 0.882, 0.302);
          if (code > 1.5) c = vec3(1.0, 0.682, 0.231);
          if (code > 2.5) c = vec3(0.949, 0.416, 0.180);
          if (code > 3.5) c = vec3(0.827, 0.227, 0.310);
          if (code > 4.5) c = vec3(0.561, 0.231, 0.518);
          c = pow(c, vec3(2.2));
          float fresh = step(uSlrLevel - 0.1, code) * step(0.5, code);
          float pulse = 0.5 + 0.5 * sin(uTime * 3.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, c, (code < 0.5 ? 0.55 : 0.86) + fresh * 0.1 * pulse);
        }
      }`);
  };
  return m;
}
function setTerrain(geo, map) {
  if (!terrainMat) terrainMat = makeTerrainMat(map); else if (map) { terrainMat.map = map; terrainMat.needsUpdate = true; }
  if (terrain) { world.remove(terrain); terrain.geometry.dispose(); }
  terrain = new THREE.Mesh(geo, terrainMat); terrain.scale.y = S.exag; terrain.renderOrder = 0; world.add(terrain);
}
function buildWalls() {
  if (walls) { world.remove(walls); walls.geometry.dispose(); world.remove(rim); rim.geometry.dispose(); }
  const base = -0.55 - 35 * KM * S.exag; S.base = base;
  const ring = []; const st = 4;
  for (let i = 0; i < NX; i += st) ring.push([i, 0]);
  for (let j = 0; j < NY; j += st) ring.push([NX - 1, j]);
  for (let i = NX - 1; i >= 0; i -= st) ring.push([i, NY - 1]);
  for (let j = NY - 1; j >= 0; j -= st) ring.push([0, j]);
  ring.push(ring[0]);
  const pos = [], col = [], rp = [];
  const top = new THREE.Color(0x1d4670), bot = new THREE.Color(0x07152a);
  for (let k = 0; k < ring.length - 1; k++) {
    const [i1, j1] = ring[k], [i2, j2] = ring[k + 1];
    const p = (i, j) => [EXT.x0 + i / (NX - 1) * W, H[j * NX + i] / 100 * KM * S.exag, EXT.z0 + j / (NY - 1) * Hh];
    const a = p(i1, j1), b = p(i2, j2);
    pos.push(...a, a[0], base, a[2], ...b, ...b, a[0], base, a[2], b[0], base, b[2]);
    col.push(...top.toArray(), ...bot.toArray(), ...top.toArray(), ...top.toArray(), ...bot.toArray(), ...bot.toArray());
    rp.push(...a);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  walls = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: true }));
  world.add(walls);
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
  rim = new THREE.Line(rg, new THREE.LineBasicMaterial({ color: 0xc9a227, transparent: true, opacity: 0.9 })); world.add(rim);
  if (floor) floor.position.y = base - 0.01;
}
function buildWaterAndFloor() {
  const wg = new THREE.PlaneGeometry(W, Hh, 1, 1); wg.rotateX(-Math.PI / 2);
  water = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ color: 0x0d4f78, transparent: true, opacity: 0.16, roughness: 0.18, metalness: 0.1, depthWrite: false }));
  water.position.set(EXT.x0 + W / 2, 0.0004, EXT.z0 + Hh / 2); water.renderOrder = 2; world.add(water);
  // floor: navy table with fine gold grid
  const fg = new THREE.PlaneGeometry(1400, 1400, 1, 1); fg.rotateX(-Math.PI / 2);
  const fm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { c: { value: new THREE.Color(0x0b1f3a) } },
    vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec3 vP; void main(){ vP=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);\n#include <logdepthbuf_vertex>\n}',
    fragmentShader: `#include <logdepthbuf_pars_fragment>
      varying vec3 vP; uniform vec3 c;
      float gridl(vec2 p, float s){ vec2 g=abs(fract(p/s-0.5)-0.5)/fwidth(p/s); return 1.0-min(min(g.x,g.y),1.0);}
      void main(){
        #include <logdepthbuf_fragment>
        float d=length(vP.xz); float f=exp(-d*d/(110.0*110.0));
        float g=gridl(vP.xz,10.0)*0.25+gridl(vP.xz,50.0)*0.55;
        vec3 col=mix(c*0.45,c*1.15,f)+vec3(0.79,0.64,0.15)*g*0.10*f;
        gl_FragColor=vec4(col, f*0.96);
        #include <colorspace_fragment>
      }` });
  floor = new THREE.Mesh(fg, fm); floor.position.y = -0.8; floor.renderOrder = -1; scene.add(floor);
}

// ---------- pads, labels ----------
const padObjs = [], nameObjs = [];
const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,240,190,1)'); g.addColorStop(.25, 'rgba(201,162,39,.85)'); g.addColorStop(1, 'rgba(201,162,39,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
const KIND = { pad: { c: 0xc9a227, t: 'Launch complex' }, landing: { c: 0x7fd3ff, t: 'Landing zone' }, historic: { c: 0xcfd6e2, t: 'Historic launch site' }, landmark: { c: 0xffffff, t: 'Landmark' }, gauge: { c: 0x7fb1c9, t: 'NOAA tide gauge' } };
const SHORT = { LIGHT: ['★', 'Cape Canaveral Light'], PORT: ['⚓', 'Port Canaveral'], VAB: ['VAB', 'Vehicle Assembly Building'], SLF: ['SLF', 'Shuttle Landing Facility'], '8721604': ['≈', 'Trident Pier tide gauge'] };
function buildPads() {
  for (const p of D.pads) {
    const g = new THREE.Group(); const k = KIND[p.kind];
    const beamH = p.kind === 'landmark' || p.kind === 'gauge' ? 0.5 : p.kind === 'historic' ? 0.65 : 0.95;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, beamH, 6, 1, true), new THREE.MeshBasicMaterial({ color: k.c, transparent: true, opacity: 0.85 }));
    beam.position.y = beamH / 2; g.add(beam);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.09, 0.13, 40), new THREE.MeshBasicMaterial({ color: k.c, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.004; g.add(ring);
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: k.c, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending }));
    spr.scale.set(0.32, 0.32, 1); spr.position.y = beamH; g.add(spr);
    const el = document.createElement('div'); el.className = 'pin ' + p.kind;
    const sh = SHORT[p.id]; el.innerHTML = sh ? `<b>${sh[0]}</b><span>${sh[1]}</span>` : `<b>${p.id}</b>`;
    el.title = p.name + (p.coord_status && p.coord_status.startsWith('OpenStreetMap') ? ' · position from OpenStreetMap' : '');
    el.addEventListener('click', e => { e.stopPropagation(); showInfo(p, true); });
    const lab = new CSS2DObject(el); lab.position.y = beamH + 0.05; lab.center.set(0.5, 1); g.add(lab);
    g.userData = { p, ring, spr, el, beamH }; padObjs.push(g); world.add(g);
  }
  for (const l of D.labels) {
    const el = document.createElement('div'); el.className = 'plabel ' + l.kind; el.textContent = l.name;
    const o = new CSS2DObject(el); o.userData = l; nameObjs.push(o); world.add(o);
  }
  if (D.landfill) { // man-made mound flag: OSM landuse=landfill outline + label (heights are left as measured)
    const L = D.landfill, el = document.createElement('div'); el.className = 'plabel landfill';
    el.innerHTML = `Landfill <span>man-made · ${L.peak_m.toFixed(0)} m</span>`;
    el.title = `${L.name}. The ${L.peak_m.toFixed(1)} m high point here is a landfill mound, not natural ground. Outline: OpenStreetMap ${L.osm} (landuse=landfill, © OpenStreetMap contributors).`;
    const o = new CSS2DObject(el); o.userData = { kind: 'landfill', x: L.peak_x, z: L.peak_z, name: 'Landfill' }; o.center.set(0.5, 1.15); nameObjs.push(o); world.add(o);
  }
  placeLabels();
}
const lfGroup = new THREE.Group(); world.add(lfGroup);
function buildLandfillOutline() {
  lfGroup.clear(); if (!D.landfill) return;
  const pts = []; const r = D.landfill.ring;
  for (let i = 0; i + 1 < r.length; i++) { const [x0, z0] = r[i], [x1, z1] = r[i + 1]; const n = Math.max(2, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.05));
    for (let s = 0; s < n; s++) { const x = x0 + (x1 - x0) * s / n, z = z0 + (z1 - z0) * s / n; pts.push(new THREE.Vector3(x, gy(x, z) + 0.015, z)); } }
  pts.push(pts[0].clone());
  const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: 0xe8d9a8, dashSize: 0.12, gapSize: 0.08, transparent: true, opacity: 0.9 }));
  ln.computeLineDistances(); lfGroup.add(ln); lfGroup.visible = S.names;
}
function inLandfill(x, z) { const r = D.landfill && D.landfill.ring; if (!r) return false; let c = false;
  for (let i = 0, k = r.length - 1; i < r.length; k = i++) { const [xi, zi] = r[i], [xk, zk] = r[k]; if ((zi > z) !== (zk > z) && x < (xk - xi) * (z - zi) / (zk - zi) + xi) c = !c; } return c; }
function placeLabels() {
  for (const g of padObjs) { const p = g.userData.p; g.position.set(p.x, gy(p.x, p.z), p.z); }
  for (const o of nameObjs) { const l = o.userData; o.position.set(l.x, gy(l.x, l.z, l.kind === 'town' ? 0.15 : 0.05), l.z); }
  buildLandfillOutline();
}

const PRI=['LC-39A','LC-39B','SLC-40','SLC-41','SLC-36','SLC-37','VAB','LZ-2','LC-14','LC-34','LC-5','LIGHT','PORT','LC-48','LZ-1','LC-19','SLC-20','SLC-46','SLF','8721604'];
let lastDeclutter=0;
function declutter(now){
  if(now-lastDeclutter<0.12) return; lastDeclutter=now;
  const items=[];
  if(S.pads) padObjs.forEach(g=>items.push({el:g.userData.el,pr:PRI.indexOf(g.userData.p.id)}));
  if(S.names) nameObjs.forEach(o=>items.push({el:o.element,pr:o.userData.kind==='sea'?20:o.userData.kind==='water'?30:o.userData.kind==='landfill'?35:40}));
  items.sort((a,b)=>a.pr-b.pr); const placed=[];
  for(const it of items){ const r=it.el.getBoundingClientRect(); if(!r.width){continue;}
    const pad=4; const hit=placed.some(q=>!(r.right+pad<q.left||r.left-pad>q.right||r.bottom+pad<q.top||r.top-pad>q.bottom));
    it.el.style.visibility=hit?'hidden':'visible'; if(!hit) placed.push(r); }
}
// ---------- launch corridors ----------
const corrGroup = new THREE.Group(); corrGroup.visible = false; world.add(corrGroup);
const hazGroup = new THREE.Group(); hazGroup.visible = false; world.add(hazGroup);
const roadGroup = new THREE.Group(); roadGroup.visible = false; world.add(roadGroup);
const corrMats = [];
const CCOL = { range_limit: '#c9a227', iss: '#5fd0f2', east: '#f4f2ec', polar: '#ea6fb4' };
const ckey = c => c.kind === 'range_limit' ? 'range_limit' : c.kind === 'polar_corridor' ? 'polar' : c.az === 90 ? 'east' : 'iss';
function buildCorridors() {
  corrGroup.clear(); corrMats.length = 0;
  const o = D.corridors[0].pts[0]; const y0 = gy(o[0], o[1]) + 0.02;
  // Eastern Range sector 037–114°, translucent fan on the sea
  const lim = D.corridors.filter(c => c.kind === 'range_limit');
  if (lim.length === 2) {
    const R = 75, a0 = lim[0].az, a1 = lim[1].az, pts = [new THREE.Vector3(o[0], 0.012, o[1])];
    for (let a = a0; a <= a1 + 0.01; a += 1) { const r = a * Math.PI / 180; pts.push(new THREE.Vector3(o[0] + R * Math.sin(r), 0.012, o[1] - R * Math.cos(r))); }
    const idx = []; for (let q = 1; q < pts.length - 1; q++) idx.push(0, q, q + 1);
    const fg = new THREE.BufferGeometry().setFromPoints(pts); fg.setIndex(idx);
    const fan = new THREE.Mesh(fg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { o: { value: new THREE.Vector2(o[0], o[1]) } },
      vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec2 vP; void main(){ vP=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);\n#include <logdepthbuf_vertex>\n}',
      fragmentShader: `#include <logdepthbuf_pars_fragment>
        varying vec2 vP; uniform vec2 o; void main(){
        #include <logdepthbuf_fragment>
        float d=length(vP-o); float a=0.16*smoothstep(75.0,8.0,d)+0.05*step(0.5,fract(d/5.0));
        gl_FragColor=vec4(0.79,0.64,0.15,a*smoothstep(75.0,60.0,d));
        #include <colorspace_fragment>
      }` }));
    fan.renderOrder = 3; corrGroup.add(fan);
  }
  D.corridors.forEach((c, ci) => {
    const col = CCOL[ckey(c)];
    // ground line (dashed)
    const gpts = c.pts.filter(q => q[2] <= 260).map(([x, z]) => new THREE.Vector3(x, Math.max(gy(x, z), 0) + 0.015, z));
    const gl = new THREE.Line(new THREE.BufferGeometry().setFromPoints(gpts), new THREE.LineDashedMaterial({ color: col, dashSize: c.kind === 'range_limit' ? 1.2 : 0.6, gapSize: c.kind === 'range_limit' ? 0.8 : 0.45, transparent: true, opacity: c.kind === 'range_limit' ? 0.95 : 0.7 }));
    gl.computeLineDistances(); corrGroup.add(gl);
    let lp;
    if (c.kind !== 'range_limit') {
      const sub = c.pts.filter(q => q[2] <= 150);
      const pts = sub.filter((_, i) => i % 2 === 0 || i < 6).map(([x, z, d]) => new THREE.Vector3(x, y0 + 13 * Math.sqrt(d / 150), z));
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { t: { value: 0 }, col: { value: new THREE.Color(col) }, ph: { value: ci * 0.27 } },
        vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);\n#include <logdepthbuf_vertex>\n}',
        fragmentShader: `#include <logdepthbuf_pars_fragment>
          varying vec2 vU; uniform float t; uniform vec3 col; uniform float ph;
          void main(){
            #include <logdepthbuf_fragment>
            float s=vU.x; float head=fract(t*0.16+ph); float d=head-s; if(d<0.) d+=1.;
            float pulse=exp(-d*14.0)*1.6 + exp(-d*3.0)*0.35; float fade=smoothstep(1.0,0.72,s)*smoothstep(0.0,0.02,s);
            float core=1.0-abs(vU.y-0.5)*2.0; gl_FragColor=vec4(col*(0.32+pulse)*(0.6+0.6*core), (0.28+pulse)*fade);
            #include <colorspace_fragment>
          }` });
      corrMats.push(mat);
      corrGroup.add(Object.assign(new THREE.Mesh(new THREE.TubeGeometry(curve, 160, 0.11, 8, false), mat), { renderOrder: 5 }));
      corrGroup.add(Object.assign(new THREE.Mesh(new THREE.TubeGeometry(curve, 120, 0.42, 10, false), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.07, depthWrite: false, blending: THREE.AdditiveBlending })), { renderOrder: 4 }));
      lp = curve.getPoint(c.kind === 'polar_corridor' ? 0.55 : 0.45);
    } else { const q = c.pts.find(q => q[2] >= 42) || c.pts[c.pts.length - 1]; lp = new THREE.Vector3(q[0], 0.3, q[1]); }
    const el = document.createElement('div'); el.className = 'clabel'; el.style.setProperty('--c', col);
    const tag = c.schematic ? '<i class="tg-s">schematic</i>' : '<i class="tg-m">published limit</i>';
    const sub2 = c.kind === 'range_limit' ? 'Eastern Range launch sector limit' : c.kind === 'polar_corridor' ? 'Polar / sun-synchronous · first flown 30 Aug 2020' : c.az === 90 ? 'Lowest inclination, typical of geostationary transfer' : 'Heading ≈ 45° for the Space Station';
    el.innerHTML = `${c.name}${tag}<small>${sub2}</small>`;
    const lab = new CSS2DObject(el); lab.position.copy(lp); lab.center.set(0, 1); corrGroup.add(lab);
  });
}
function buildHazards() {
  hazGroup.clear();
  D.hazards.forEach((h, i) => {
    const rna = h.name.startsWith('Regulated');
    const shp = new THREE.Shape(h.ring.map(([x, z]) => new THREE.Vector2(x, -z)));
    const g = new THREE.ShapeGeometry(shp); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: rna ? 0x7fb1c9 : 0xc9a227, transparent: true, opacity: rna ? 0.05 : 0.11, depthWrite: false, side: THREE.DoubleSide }));
    m.position.y = 0.02 + i * 0.002; m.renderOrder = 3; hazGroup.add(m);
    const lp = h.ring.map(([x, z]) => new THREE.Vector3(x, 0.03, z));
    const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(lp), rna ? new THREE.LineDashedMaterial({ color: 0x9fc6db, dashSize: 0.8, gapSize: 0.6, transparent: true, opacity: 0.6 }) : new THREE.LineBasicMaterial({ color: 0xe2c25a, transparent: true, opacity: 0.9 }));
    if (rna) ln.computeLineDistances(); hazGroup.add(ln);
    if (!rna) { let cx = 0, cz = 0; h.ring.slice(0, -1).forEach(([x, z]) => { cx += x; cz += z; }); const n = h.ring.length - 1;
      const el = document.createElement('div'); el.className = 'hlabel'; el.textContent = h.name.replace(' Launch Hazard Area', '');
      const o = new CSS2DObject(el); o.position.set(cx / n, 0.05, cz / n); hazGroup.add(o); }
  });
  const el = document.createElement('div'); el.className = 'clabel'; el.style.setProperty('--c', '#c9a227'); el.innerHTML = 'Launch hazard areas<i class="tg-m">33 CFR 165.775</i><small>U.S. Coast Guard, 2022 · vertices as published</small>';
  const h0 = D.hazards.filter(h => !h.name.startsWith('Regulated')).flatMap(h => h.ring).reduce((a, b) => (b[0] > a[0] ? b : a));
  const o = new CSS2DObject(el); o.position.set(h0[0] + 0.6, 0.05, h0[1]); o.center.set(0, 0.5); hazGroup.add(o);
}
let roadsData = null;
function buildRoads() {
  roadGroup.clear(); if (!roadsData) return;
  const rel = S.basemap === 'relief';
  const mat = new THREE.LineBasicMaterial({ color: rel ? 0x5b4a33 : 0xf3e6b3, transparent: true, opacity: rel ? 0.7 : 0.75 });
  const mat2 = new THREE.LineBasicMaterial({ color: rel ? 0x9a5a12 : 0xffd36a, transparent: true, opacity: 0.95 });
  for (const r of roadsData) {
    const pts = r.p.map(([x, z]) => new THREE.Vector3(x, gy(x, z) + 0.012, z));
    roadGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), r.c === 'S1100' ? mat2 : mat));
  }
}

// ---------- UI: info card ----------
function showInfo(p, fly) {
  padObjs.forEach(g => g.userData.el.classList.toggle('sel', g.userData.p === p));
  const k = KIND[p.kind];
  const slr = p.id === 'PORT' ? 'Navigable channel (water)' : p.slr_ft == null ? 'Point stays dry up to +6 ft' : p.slr_ft === 0 ? 'Wet at today’s high tide' : `Point first floods at +${p.slr_ft} ft`;
  const osm = p.coord_status.startsWith('OpenStreetMap'), fed = p.coord_status === 'federal source';
  const sh = p.share500 ? `<div class="share"><div class="sh-t">Land within 500 m that floods at high tide</div><div class="sh-r">${[1, 2, 3, 4, 6].map(L => `<div><i style="--h:${p.share500[L]}%;--c:${FLC[L]}"></i><b>${p.share500[L]}%</b><span>+${L} ft</span></div>`).join('')}</div></div>` : '';
  const el = $('#info');
  el.innerHTML = `<button class="x" aria-label="Close">×</button><div class="k">${k.t}</div><h3>${p.name}</h3><div class="site">${p.site || ''}</div>
    ${p.facts.length ? `<ul>${p.facts.map(f => `<li>${f}</li>`).join('')}</ul>` : ''}
    ${p.note ? `<p class="nt">${p.note}</p>` : ''}
    <dl><dt>Location</dt><dd>${p.lat.toFixed(4)}°N, ${Math.abs(p.lon).toFixed(4)}°W <span class="cs ${fed ? 'fed' : osm ? 'osm' : 'wd'}">${fed ? 'federal record' : osm ? '© OpenStreetMap' : 'Wikidata'}</span></dd>
    <dt>${p.elev_m < 0 ? 'Depth' : 'Ground'}</dt><dd>${p.elev_m < 0 ? Math.abs(p.elev_m).toFixed(1) + ' m below NAVD 88' : p.elev_m.toFixed(1) + ' m NAVD 88'} <span class="mut">(30 m DEM, 3×3 median)</span></dd>
    <dt>Sea-level rise</dt><dd>${slr}</dd></dl>${sh}
    <details class="src"><summary>Sources</summary><p>Position: ${p.coord_src}${p.osm_m != null ? ` · OpenStreetMap cross-check ${p.osm_m} m` : ''}.</p>${p.fact_src ? `<p>Facts: <a href="${p.fact_src}" target="_blank" rel="noopener">Wikipedia</a> (rev ${p.fact_rev}, accessed 4 Dec 2026).</p>` : ''}<p>Elevation: USGS 3DEP via the series DEM. Flooding: NOAA method re-run by GeoKnight GIS.</p></details>
    <button class="fly">Fly here</button>`;
  el.hidden = false;
  el.querySelector('.x').onclick = () => { el.hidden = true; padObjs.forEach(g => g.userData.el.classList.remove('sel')); };
  el.querySelector('.fly').onclick = () => flyToPad(p);
  if (fly && !S.touring) flyToPad(p);
}
const FLC = { 0: '#7fb1c9', 1: '#ffe14d', 2: '#ffae3b', 3: '#f26a2e', 4: '#d33a4f', 6: '#8f3b84' };
function flyToPad(p) {
  const tgt = new THREE.Vector3(p.x, gy(p.x, p.z), p.z);
  const dir = camera.position.clone().sub(controls.target).setY(0).normalize();
  if (dir.lengthSq() < 0.01) dir.set(0.4, 0, 1).normalize();
  const pos = tgt.clone().add(dir.multiplyScalar(5.5)).add(new THREE.Vector3(0, 3.6, 0));
  flyTo(pos, tgt, 2.2);
}

// ---------- camera animation ----------
let fly = null;
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
function flyTo(pos, tgt, dur = 2) { fly = { p0: camera.position.clone(), t0: controls.target.clone(), p1: pos, t1: tgt, d: dur, s: performance.now() / 1000 }; }
function stepFly(now) {
  if (!fly) return; const u = Math.min((now - fly.s) / fly.d, 1), e = ease(u);
  const lift = Math.sin(Math.PI * e) * fly.p0.distanceTo(fly.p1) * 0.18;
  camera.position.lerpVectors(fly.p0, fly.p1, e).y += lift; controls.target.lerpVectors(fly.t0, fly.t1, e);
  if (u >= 1) fly = null;
}
let HOME;

// ---------- tour ----------
let TOUR, tourT = 0, tourLast = 0, capIdx = -1;
function buildTour() {
  const P = id => D.pads.find(p => p.id === id);
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  const at = (id, dx, dy, dz) => { const p = P(id); if (!p) throw new Error('tour: missing ' + id); return { pos: v(p.x + dx, dy, p.z + dz), tgt: v(p.x, 0.05, p.z) }; };
  const A = D.slr.area_km2;
  const k = [
    { pos: v(26, 40, 58), tgt: v(0, 0, -2), t: 0, cap: ['Cape Canaveral series · Live 3D', 'The Launch Coast', '64 × 67 km of USGS 3DEP terrain and NOAA seafloor, rendered live in your browser.'], set: { corr: false, slr: false, haz: false } },
    { ...at('LIGHT', 9, 7.5, 10), t: 7, cap: ['Cape Canaveral', 'Where the shoals meet the shelf', 'The Cape’s shoals reach far offshore; the light was established in 1848 to warn ships away.'] },
    { ...at('LZ-2', 6.5, 4.2, 4.2), t: 14, cap: ['Missile Row', 'Sixty years of launch pads', 'LC-5 flew Freedom 7 in 1961, LC-14 Friendship 7 in 1962; LC-34 is the Apollo 1 site.'] },
    { ...at('SLC-40', 5.5, 3.2, 1.0), t: 21, cap: ['Space Launch Complexes 40 & 41', 'The busiest pads on the coast', 'SLC-40 has hosted over 350 Falcon 9 launches; SLC-41 flies Atlas V and Vulcan.'] },
    { ...at('LC-39A', 4.6, 3.0, -3.6), t: 28, cap: ['Kennedy Space Center', 'Launch Complex 39', 'Pad 39A launched Apollo 11 and the Shuttle; 39B is configured for Artemis.'] },
    { pos: v(2.5, 4.4, -4.5), tgt: v(-5, 0, -13.5), t: 35, cap: ['Merritt Island', 'The lagoon country', 'The Vehicle Assembly Building sits between the Banana River and the Indian River.'] },
    { pos: v(60, 34, 62), tgt: v(20, 5, -6), t: 43, cap: ['Offshore · looking west', 'Launch corridors', 'The Eastern Range allows headings from 037° to 114°. Arcs are schematic; hazard areas are as published by the Coast Guard.'], set: { corr: true, haz: true } },
    { pos: v(9, 12, 26), tgt: v(-3, 0, 2), t: 51, cap: ['Sea-level rise · NOAA method', 'The spaceport vs. the sea', `At +6 ft (NOAA High ≈ 2094) about ${Math.round(A['6'])} km² of land in this block floods at high tide.`], set: { corr: false, haz: false, slr: true, slrRamp: [0, 6] } },
    { pos: v(26, 40, 58), tgt: v(0, 0, -2), t: 61, cap: ['Built by GeoKnight GIS with Grok Bot', 'Custom maps from real data', 'geoknightgis.com'], set: { slr: false } },
  ];
  const curveP = new THREE.CatmullRomCurve3(k.map(q => q.pos), false, 'centripetal', 0.5);
  const curveT = new THREE.CatmullRomCurve3(k.map(q => q.tgt), false, 'centripetal', 0.5);
  TOUR = { k, curveP, curveT, len: k[k.length - 1].t };
}
function tourPose(t) {
  const k = TOUR.k; let i = 0; while (i < k.length - 2 && t >= k[i + 1].t) i++;
  const u = Math.min(Math.max((t - k[i].t) / (k[i + 1].t - k[i].t), 0), 1);
  const g = (i + ease(u)) / (k.length - 1);
  return { pos: TOUR.curveP.getPoint(g), tgt: TOUR.curveT.getPoint(g), i, u };
}
function applyTour(t) {
  const { pos, tgt, i, u } = tourPose(t);
  camera.position.copy(pos); controls.target.copy(tgt); camera.lookAt(tgt);
  const kk = TOUR.k; const ci = u > 0.55 && i + 1 < kk.length ? i + 1 : i;
  if (ci !== capIdx) {
    capIdx = ci; const c = kk[ci].cap; $('#capK').textContent = c[0]; $('#capT').textContent = c[1]; $('#capB').textContent = c[2];
    $('#caption').classList.add('show');
    for (let q = 0; q <= ci; q++) { const st = kk[q].set; if (st) { if ('corr' in st) setCorr(st.corr); if ('slr' in st) setSlr(st.slr); if ('haz' in st) setHaz(st.haz); } }
  }
  const cur = kk[ci]; if (cur.set && cur.set.slrRamp) { const a = Math.min(Math.max((t - kk[ci - 1].t - (kk[ci].t - kk[ci - 1].t) * 0.55) / 7, 0), 1); { const L = D.slr.levels; setSlrLevelFt(L[Math.min(L.length - 1, Math.floor(a * L.length))]); } }
  $('#capP').style.width = (t / TOUR.len * 100) + '%';
}
function startTour() { setCorr(false); setSlr(false); setHaz(false); S.touring = true; tourT = 0; capIdx = -1; fly = null; tourLast = performance.now() / 1000; $('#tourBtn').classList.add('playing'); $('#panel').classList.add('mini'); $('#tourBtn span').textContent = 'Stop tour'; $('#info').hidden = true; controls.enabled = false; }
function stopTour() { S.touring = false; $('#tourBtn').classList.remove('playing'); $('#panel').classList.remove('mini'); $('#tourBtn span').textContent = 'Start cinematic tour'; $('#caption').classList.remove('show'); controls.enabled = true; }

// ---------- layers ----------
// ---------- layer state: S is the single source of truth; the toggles only mirror it ----------
const TOGGLES = { pads: '#lyrPads', names: '#lyrNames', corr: '#lyrCorr', haz: '#lyrHaz', slrOn: '#lyrSlr', roads: '#lyrRoads', bathy: '#lyrBathy' };
function syncUI() {
  for (const [k, sel] of Object.entries(TOGGLES)) {
    const el = $(sel); if (!el) continue; const on = !!S[k];
    if (el.checked !== on) el.checked = on;
    const tg = el.closest('.tg'); if (tg && tg.classList.contains('on') !== on) tg.classList.toggle('on', on);
    if (el.getAttribute('aria-checked') !== String(on)) el.setAttribute('aria-checked', String(on));
  }
  $('#slrBox').classList.toggle('off', !S.slrOn);
}
function setCorr(on) { S.corr = !!on; corrGroup.visible = S.corr; syncUI(); }
function setSlr(on) { S.slrOn = !!on; U.uSlrOn.value = S.slrOn ? 1 : 0; syncUI(); updSlrText(); }
function setSlrLevelFt(ft) { const i = D.slr.levels.indexOf(ft); const idx = i >= 0 ? i : D.slr.levels.findIndex(l => l >= ft); S.slrIdx = idx; $('#slrRange').value = idx; U.uSlrLevel.value = D.slr.levels[idx]; updSlrText(); }
function updSlrText() {
  const ft = D.slr.levels[S.slrIdx]; $('#slrVal').textContent = ft === 0 ? 'today' : '+' + ft + ' ft';
  const a = D.slr.area_km2[String(ft)];
  $('#slrNote').innerHTML = ft === 0 ? 'Today’s mean higher high water (MHHW). Light blue: low land already wet at high tide.' : `<b>≈ ${Math.round(a)} km²</b> of land in this block floods at high tide (${Math.round(100 * a / D.slr.land_km2)}% of its land), connected to open water.`;
  document.querySelectorAll('#slrLegend .lg').forEach(b => { const L = +b.dataset.ft; b.classList.toggle('on', L <= ft && S.slrOn); b.classList.toggle('cur', L === ft); });
}
function setHaz(on) { S.haz = !!on; hazGroup.visible = S.haz; syncUI(); }
async function setRoads(on) { S.roads = !!on; syncUI(); roadGroup.visible = S.roads; if (S.roads && !roadsData) { roadsData = await (await fetch('data/roads.json')).json(); buildRoads(); } roadGroup.visible = S.roads; }
function setBathy(on) { S.bathy = !!on; on = S.bathy; water.material.opacity = on ? 0.16 : 0.9; water.material.color.set(on ? 0x0d4f78 : 0x0f3d62); syncUI(); }
function setPads(on) { S.pads = !!on; padObjs.forEach(g => { g.visible = S.pads; g.userData.el.style.display = S.pads ? '' : 'none'; }); syncUI(); }
function setNames(on) { S.names = !!on; nameObjs.forEach(o => { o.visible = S.names; o.element.style.display = S.names ? '' : 'none'; }); lfGroup.visible = S.names; syncUI(); }
function setExag(v) {
  S.exag = v; $('#exVal').textContent = v + '×'; $('#exFoot').textContent = v + '×'; $('#exRange').value = v;
  if (terrain) terrain.scale.y = v; buildWalls(); placeLabels(); buildCorridors(); corrGroup.visible = S.corr; if (S.roads) buildRoads();
}
let reliefTex = null, imgTex = null;
async function setBasemap(b) {
  S.basemap = b; document.querySelectorAll('#basemap button').forEach(x => x.classList.toggle('on', x.dataset.v === b));
  if (b === 'relief') { if (!reliefTex) reliefTex = await loadTex('img/relief.jpg'); terrainMat.map = reliefTex; } else terrainMat.map = imgTex;
  terrainMat.needsUpdate = true;
  if (roadsData) buildRoads();
}

// ---------- HUD: compass, scale, locator, readout ----------
const needle = $('#needle');
const tmpV = new THREE.Vector3();
function updHud() {
  camera.getWorldDirection(tmpV); const hd = Math.atan2(tmpV.x, -tmpV.z) * 180 / Math.PI;
  needle.setAttribute('transform', `rotate(${-hd} 32 32)`);
  const d = camera.position.distanceTo(controls.target); const kmpx = 2 * d * Math.tan(camera.fov * Math.PI / 360) / innerHeight;
  const nice = [0.25, 0.5, 1, 2, 5, 10, 20, 50]; let L = nice[0]; for (const n of nice) if (n / kmpx <= 130) L = n;
  $('#scale .bar').style.width = (L / kmpx) + 'px'; $('#scale span').textContent = (L < 1 ? L * 1000 + ' m' : L + ' km') + ' at view center';
  if (locDot) { const [la, lo] = scene2ll(controls.target.x, controls.target.z); const [px, py] = locP(lo, la); locDot.setAttribute('transform', `translate(${px} ${py}) rotate(${hd})`); }
}
let locDot, locP;
function buildLocator() {
  const Wp = 150, Hp = 150, cl = Math.cos(27.5 * Math.PI / 180);
  const lon0 = -87.8, lat1 = 31.1, sc = Wp / ((87.8 - 79.8) * cl);
  locP = (lo, la) => [(lo - lon0) * cl * sc, (lat1 - la) * sc];
  let d = '';
  for (const poly of D.florida.coordinates) for (const ring of poly) { d += 'M' + ring.map(([lo, la]) => locP(lo, la).map(v => v.toFixed(1)).join(',')).join('L') + 'Z'; }
  const [x0, y0] = locP(-80.90, 28.80), [x1, y1] = locP(-80.25, 28.20);
  const [jx, jy] = locP(-81.656, 30.332);
  $('#locator').innerHTML = `<svg width="${Wp}" height="${Hp}" viewBox="0 0 ${Wp} ${Hp}"><path d="${d}" fill="#173a63" stroke="#7f9bbf" stroke-width=".6"/>
   <circle cx="${jx}" cy="${jy}" r="1.8" fill="#fff"/><text x="${jx - 4}" y="${jy + 3}" text-anchor="end" fill="#c6d2e2" font-size="8" font-family="Inter">Jacksonville</text>
   <rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="rgba(201,162,39,.25)" stroke="#c9a227" stroke-width="1.2"/>
   <g id="locDot"><path d="M0 -7 L3 1 L0 -1 L-3 1Z" fill="#fff"/></g>
   <text x="6" y="${Hp - 8}" fill="#9fb0c8" font-size="8" font-family="Inter" letter-spacing="1.5">FLORIDA</text></svg>`;
  locDot = $('#locDot');
}
// readout: ray-march the heightfield under the cursor
const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2(); let roPending = false, roEvt = null;
function pick(cx, cy) {
  ndc.set(cx / innerWidth * 2 - 1, -(cy / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
  const o = ray.ray.origin, dv = ray.ray.direction; let t = 0, prev = null;
  for (let i = 0; i < 600; i++) {
    const p = o.clone().addScaledVector(dv, t); const h = heightAt(p.x, p.z);
    const yy = h == null ? -1e9 : Math.max(h, 0) * KM * S.exag;
    if (h != null && p.y <= yy) return { p, h };
    t += Math.max(0.03, (p.y - Math.max(yy, 0)) * 0.6, t * 0.004);
    if (t > 400) break;
  }
  return null;
}
renderer.domElement.addEventListener('pointermove', e => { roEvt = e; if (!roPending) { roPending = true; requestAnimationFrame(() => { roPending = false; const r = pick(roEvt.clientX, roEvt.clientY); const el = $('#readout');
  if (!r) { el.textContent = ''; return; } const [la, lo] = scene2ll(r.p.x, r.p.z); const h = r.h;
  el.textContent = `${la.toFixed(4)}°N ${Math.abs(lo).toFixed(4)}°W · ${h < 0 ? 'depth ' + Math.abs(h).toFixed(1) + ' m' : 'elev ' + h.toFixed(1) + ' m'}${inLandfill(r.p.x, r.p.z) ? ' · landfill (man-made)' : ''}`; }); } });

// ---------- sources ----------
function sourcesHTML() {
  return `<p class="lead">Every position, height, depth and flood extent here comes from public records. Ascent arcs are illustrative and marked <b>schematic</b>.</p>
  <div class="mms"><div><span class="tg-m">Measured</span>Land and seafloor elevation (USGS 3DEP lidar DEM, NOAA CUDEM / CRM). Shorelines and water (USGS NHD). Pad and landmark positions (federal records; OpenStreetMap where flagged). Roads (Census TIGER). Hazard areas and range limits as published.</div>
  <div><span class="tg-b">Modeled</span>High-tide flooding: NOAA Sea Level Rise Viewer method (MHHW surface + rise, connected to open water) re-run by GeoKnight GIS on NOAA’s own SLR DEM. Orbit headings from sin(Az) = cos(i) / cos(lat). Scenario years from NOAA 2022 projections at Trident Pier.</div>
  <div><span class="tg-s">Schematic</span>Ascent arcs and their heights, the polar dog-leg shape, pin heights. Real trajectories are mission-specific.</div></div>
  <h3>Data</h3><table>
  <tr><td>Terrain</td><td>USGS 3D Elevation Program, 1/3 arc-second DEM tile n29w081, cell-averaged to 30 m, NAVD 88. <a href="https://www.usgs.gov/3d-elevation-program" target="_blank" rel="noopener">usgs.gov/3d-elevation-program</a></td></tr>
  <tr><td>Seafloor &amp; lagoons</td><td>NOAA NCEI Continuously Updated DEM (CUDEM, 1/9″ and 1/3″), gaps filled with the NOAA Coastal Relief Model vol. 3 (2023). <a href="https://doi.org/10.25921/ds9v-ky35" target="_blank" rel="noopener">doi:10.25921/ds9v-ky35</a> · <a href="https://gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_all/ImageServer" target="_blank" rel="noopener">NCEI DEM mosaic</a></td></tr>
  <tr><td>Imagery</td><td>USGS The National Map “USGS Imagery Only” (USDA NAIP-based orthoimagery, public domain), zoom 14. Open sea beyond the imagery is a bathymetric render. <a href="https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer" target="_blank" rel="noopener">service</a></td></tr>
  <tr><td>Water</td><td>USGS National Hydrography Dataset area and waterbody polygons.</td></tr>
  <tr><td>Sea-level rise</td><td>NOAA Office for Coastal Management Sea Level Rise Viewer method and data (FL_East_1 SLR DEM, FY23 MHHW surface), re-run at 30 m because the published extents show seams over KSC; +1, 2, 3, 4 and 6 ft above MHHW (Trident Pier MHHW = 0.336 m NAVD 88). <a href="https://coast.noaa.gov/slr/" target="_blank" rel="noopener">coast.noaa.gov/slr</a></td></tr>
  <tr><td>Scenario years</td><td>2022 Interagency Sea Level Rise Technical Report scenarios at ${D.slr.gauge} (NOAA CO-OPS). <a href="https://api.tidesandcurrents.noaa.gov/dpapi/prod/webapi/product/slr_projections.json?station=8721604&units=english&report=2022" target="_blank" rel="noopener">API</a></td></tr>
  <tr><td>Launch sites</td><td>Federal records where available: NPS National Register polygons (LC-39A, LC-39B, VAB), FCC experimental licences (SLC-40, SLC-36), 2019 Vulcan Environmental Assessment (SLC-41), NOAA ENC (Cape Canaveral Light), NOAA CO-OPS (Trident Pier). OpenStreetMap (ODbL) for SLC-37, LC-48, LZ-1, LZ-2 and historic pads, flagged in each card. Short facts: English Wikipedia article introductions (revision IDs in data/scene.json).</td></tr>
  <tr><td>Range &amp; hazards</td><td>Eastern Range sector 037°–114°: 45th Space Wing Instruction 13-201 (2014). Launch Hazard Areas and Regulated Navigation Area: 33 CFR 165.775 (USCG, 87 FR 23449, 2022). <a href="https://www.ecfr.gov/current/title-33/part-165/section-165.775" target="_blank" rel="noopener">eCFR</a></td></tr>
  <tr><td>Polar corridor</td><td>Schematic shape; first flown by SAOCOM 1B on 30 Aug 2020 (Space Florida).</td></tr>
  <tr><td>Landfill flag</td><td>${D.landfill ? `${D.landfill.name}: outline from OpenStreetMap ${D.landfill.osm} (landuse=landfill, v${D.landfill.osm_version}, © OpenStreetMap contributors, ODbL). Its ${D.landfill.peak_m.toFixed(1)} m mound, the highest point in the block, is man-made; heights are shown as measured, not flattened.` : ''}</td></tr>
  <tr><td>Roads, locator</td><td>U.S. Census Bureau TIGER/Line 2024 (Brevard County); cartographic boundary states 1:20M (2023).</td></tr></table>
  <h3>Methods</h3><ul>
  <li>NAD83 / UTM zone 17N, a 64 × 67 km block (80.90°–80.25° W, 28.20°–28.80° N); 1 scene unit = 1 km. Terrain mesh every 60 m${MOBILE ? ' (120 m on phones)' : ''}; textures about 16 m.</li>
  <li><b>Vertical exaggeration ${S.exag}×</b> (default 8×, slider 1–30×). Natural land here is mostly 0–12 m; the 61 m mound west of Cocoa is the Brevard County landfill. Pins, labels and arcs are not to scale.</li>
  <li>Flood colours show the lowest rise at which each 30 m cell is underwater at high tide and connected to the sea. Screening-level: no storm surge, waves, rain, groundwater, erosion, sea walls or future building.</li>
  <li>“Land within 500 m” in pad cards = share of land and marsh cells within 500 m that are wet at that rise (same method as the series poster).</li>
  <li>Card elevations are a 3×3 median of the 30 m DEM (bare earth; buildings and towers are not in it).</li></ul>
  <h3>Software</h3><p>three.js r187 (MIT). Fonts: Space Grotesk, Inter and Cormorant Garamond (SIL OFL 1.1), self-hosted. See <a href="THIRD-PARTY-NOTICES.txt" target="_blank">THIRD-PARTY-NOTICES.txt</a>. No agency or company logos are used; names appear as text only.</p>
  <h3>Credit</h3><p>Built by <a href="https://geoknightgis.com" target="_blank" rel="noopener">GeoKnight GIS</a> with Grok Bot. © 2026 GeoKnight GIS. Illustration for education; not a navigation, engineering or flood-insurance product, and not affiliated with any agency or launch provider.</p>`;
}

// ---------- wiring ----------
function wire() {
  $('#tourBtn').onclick = () => S.touring ? stopTour() : startTour();
  document.querySelectorAll('#basemap button').forEach(b => b.onclick = () => setBasemap(b.dataset.v));
  document.querySelectorAll('.tg').forEach(t => t.addEventListener('pointerdown', () => { t.classList.add('anim'); setTimeout(() => t.classList.remove('anim'), 400); }));
  $('#lyrPads').onchange = e => setPads(e.target.checked);
  $('#lyrNames').onchange = e => setNames(e.target.checked);
  $('#lyrCorr').onchange = e => setCorr(e.target.checked);
  $('#lyrSlr').onchange = e => setSlr(e.target.checked);
  $('#lyrBathy').onchange = e => setBathy(e.target.checked);
  $('#slrRange').max = D.slr.levels.length - 1;
  $('#slrRange').oninput = e => { S.slrIdx = +e.target.value; U.uSlrLevel.value = D.slr.levels[S.slrIdx]; if (!S.slrOn) setSlr(true); updSlrText(); };
  $('#lyrHaz').onchange = e => setHaz(e.target.checked);
  $('#lyrRoads').onchange = e => setRoads(e.target.checked);
  const mft = { 1: '0.3', 2: '0.6', 3: '0.9', 4: '1.2', 6: '1.8' };
  $('#slrLegend').innerHTML = D.slr.levels.map(L => L === 0 ? `<button class="lg" data-ft="0"><i style="background:${FLC[0]}"></i><span><b>Today</b> already wet at high tide</span></button>` :
    `<button class="lg" data-ft="${L}"><i style="background:${FLC[L]}"></i><span><b>+${L} ft</b> (${mft[L]} m) · ${Math.round(D.slr.area_km2[String(L)])} km²<small>${D.slr.years[String(L)]}</small></span></button>`).join('');
  document.querySelectorAll('#slrLegend .lg').forEach(b => b.onclick = () => { setSlr(true); setSlrLevelFt(+b.dataset.ft); });
  $('#exRange').oninput = e => setExag(+e.target.value);
  $('#resetBtn').onclick = () => { stopTour(); flyTo(HOME.pos.clone(), HOME.tgt.clone(), 2); };
  const openSrc = () => { $('#srcBody').innerHTML = sourcesHTML(); $('#sources').hidden = false; };
  $('#srcBtn').onclick = openSrc; $('#srcLink').onclick = openSrc;
  $('#srcClose').onclick = () => $('#sources').hidden = true;
  $('#sources').onclick = e => { if (e.target.id === 'sources') $('#sources').hidden = true; };
  $('#compass').onclick = () => { const d = camera.position.distanceTo(controls.target); const el = Math.max(0.35, Math.asin((camera.position.y - controls.target.y) / d)); flyTo(controls.target.clone().add(new THREE.Vector3(0, Math.sin(el) * d, Math.cos(el) * d)), controls.target.clone(), 1.2); };
  $('#panelToggle').onclick = () => $('#panel').classList.toggle('open');
  addEventListener('keydown', e => { if (e.key === 'Escape') { $('#sources').hidden = true; $('#info').hidden = true; if (S.touring) stopTour(); } });
  controls.addEventListener('start', () => { fly = null; if (S.touring) stopTour(); });
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); labelR.setSize(innerWidth, innerHeight); });
}

// ---------- loop ----------
let last = performance.now() / 1000;
function frame(nowMs) {
  const now = (nowMs ?? performance.now()) / 1000; const dt = Math.min(now - last, 0.1); last = now;
  if (!MANUAL) tick(now, dt);
  requestAnimationFrame(frame);
}
function tick(now, dt) {
  U.uTime.value = now; corrMats.forEach(m => m.uniforms.t.value = now);
  if (S.touring) { tourT += dt; if (tourT >= TOUR.len) { applyTour(TOUR.len); stopTour(); } else applyTour(tourT); }
  else stepFly(now);
  const pulse = 1 + 0.18 * Math.sin(now * 2.6);
  padObjs.forEach(g => g.userData.spr.scale.setScalar(0.32 * pulse));
  // label density: compact pins when far
  const far = camera.position.distanceTo(controls.target) > 30;
  if (far !== S.far) { S.far = far; padObjs.forEach(g => g.userData.el.classList.toggle('compact', far)); }
  if (!S.touring) controls.update();
  updHud();
  renderer.render(scene, camera); labelR.render(scene, camera); declutter(now);
}

// ---------- boot ----------
async function boot() {
  ld(0.04, 'Loading scene…');
  D = await (await fetch('data/scene.json')).json();
  const e = D.extent, c = e.center;
  EXT = { x0: (e.xmin - c[0]) / 1000, z0: -(e.ymax - c[1]) / 1000 }; W = (e.xmax - e.xmin) / 1000; Hh = (e.ymax - e.ymin) / 1000;
  ld(0.1, 'Loading terrain preview…');
  const [lo, loTex] = await Promise.all([loadBin('data/height_lo.bin'), loadTex('img/imagery_lo.jpg')]);
  [NX, NY] = D.grid.lo; H = lo; imgTex = loTex;
  setTerrain(buildTerrain(lo, NX, NY), loTex);
  buildWaterAndFloor(); buildWalls(); buildPads(); buildCorridors(); buildHazards(); buildLocator(); buildTour(); wire(); syncUI(); updSlrText();
  HOME = { pos: new THREE.Vector3(27, 22, 31), tgt: new THREE.Vector3(-1, 0, -6) };
  camera.position.copy(HOME.pos); controls.target.copy(HOME.tgt);
  if (Q.get('view') === 'top') { camera.position.set(0, 95, 0.01); controls.target.set(0, 0, 0); }
  ld(0.35, 'Streaming high-resolution terrain…');
  $('#loader').classList.add('done');
  requestAnimationFrame(frame);
  // progressive: hi-res mesh + textures
  const [hiH, hiTex, slrTex] = await Promise.all([
    loadBin('data/height_hi.bin', p => ld(0.35 + p * 0.4)),
    loadTex(MOBILE ? 'img/imagery.jpg' : 'img/imagery.jpg'),
    new Promise(r => tl.load('data/slr_levels.png', t => { t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.NearestFilter; t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; r(t); }))]);
  U.uSlr.value = slrTex;
  [NX, NY] = D.grid.hi; H = hiH; imgTex = hiTex;
  setTerrain(buildTerrain(hiH, NX, NY, MOBILE || Q.get('lod') === '2' ? 2 : 1), S.basemap === 'imagery' ? hiTex : null);
  buildWalls(); placeLabels(); buildCorridors(); corrGroup.visible = S.corr; if (S.roads) buildRoads();
  applyUrlLayers();
  window.__ready = true;
  if (Q.has('tour')) startTour();
}
// URL options go through the same setters: ?layers=corr,haz,slr,roads,-names  ?slr=6  ?basemap=relief  ?exag=10
function applyUrlLayers() {
  const setLayer = (name, on) => {
    if (name === 'pads') setPads(on);
    else if (name === 'names') setNames(on);
    else if (name === 'corr') setCorr(on);
    else if (name === 'haz') setHaz(on);
    else if (name === 'slr') setSlr(on);
    else if (name === 'roads') setRoads(on);
    else if (name === 'bathy') setBathy(on);
  };
  if (Q.has('layers')) for (const t of Q.get('layers').split(',').map(s => s.trim()).filter(Boolean)) { const off = t[0] === '-'; setLayer(off ? t.slice(1) : t, !off); }
  if (Q.has('slr')) { const ft = parseFloat(Q.get('slr')); if (isFinite(ft)) { setSlrLevelFt(ft); setSlr(true); } }
  if (Q.get('basemap') === 'relief') setBasemap('relief');
  if (Q.has('exag')) { const v = parseFloat(Q.get('exag')); if (isFinite(v)) setExag(Math.min(Math.max(v, 1), 20)); }
  syncUI();
}
// capture API for automated previews
window.app = {
  setView(p, t) { camera.position.set(...p); controls.target.set(...t); controls.update(); },
  setCorr, setSlr, setHaz, setRoads, setSlrLevelFt, setExag, setBathy, setBasemap, showInfo: id => showInfo(D.pads.find(p => p.id === id), false),
  tourAt(t) { if (!TOUR) return; if (!S.touring) startTour(); tourT = t; capIdx = -1; applyTour(t); },
  render(t = performance.now() / 1000) { tick(t, 0); }, startTour, stopTour,
  get ready() { return !!window.__ready; },
  get layers() { const o = {}; for (const [k, sel] of Object.entries(TOGGLES)) o[k] = [!!S[k], $(sel).checked]; return o; },
  get cam() { return [camera.position.toArray(), controls.target.toArray(), tourT, S.touring]; },
  get tourKeys() { return TOUR.k.map(k => [k.t, k.pos.toArray(), k.tgt.toArray()]); },
};
boot().catch(err => { console.error(err); $('#ldS').textContent = 'Could not load the map: ' + err.message; });
