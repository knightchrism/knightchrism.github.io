import * as THREE from 'three';
import { OrbitControls } from './vendor/three/addons/controls/OrbitControls.js';

const FT = 0.3048;
const $ = (id) => document.getElementById(id);
const status = (msg) => { const s = $('status'); if (msg) { s.hidden = false; s.textContent = msg; } else { s.hidden = true; } };

async function loadImageData(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  return { img, data: ctx.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
}

// NAD83 / UTM zone 17N -> WGS84 geographic (inverse transverse Mercator, Snyder series).
// NAD83 and WGS84 differ by about 1 m here, within the 1 m lidar pixel.
function utm17ToLonLat(x, y) {
  const a = 6378137.0, f = 1 / 298.257222101, k0 = 0.9996, lon0 = (-81 * Math.PI) / 180;
  const e2 = f * (2 - f), ep2 = e2 / (1 - e2), e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const M = y / k0, mu = M / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256));
  const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
    + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
  const C1 = ep2 * Math.cos(p1) ** 2, T1 = Math.tan(p1) ** 2;
  const N1 = a / Math.sqrt(1 - e2 * Math.sin(p1) ** 2), R1 = a * (1 - e2) / (1 - e2 * Math.sin(p1) ** 2) ** 1.5;
  const D = (x - 500000) / (N1 * k0);
  const lat = p1 - (N1 * Math.tan(p1) / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * D ** 4 / 24
    + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * D ** 6 / 720);
  const lon = lon0 + (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * D ** 5 / 120) / Math.cos(p1);
  return [(lon * 180) / Math.PI, (lat * 180) / Math.PI];
}

async function main() {
  const meta = await (await fetch('data/metadata.json')).json();
  const W = meta.grid.width, H = meta.grid.height;
  const [cx, cy] = meta.local_origin_utm17n;
  const OFFSET_M = meta.noaa.mhhw_above_navd88_m;
  const ftToNavdM = (ft) => ft * FT + OFFSET_M;

  const canvas = $('view');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1f3a);
  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 1, 40000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI / 2 - 0.04;
  controls.minDistance = 80; controls.maxDistance = 9000;
  scene.add(new THREE.HemisphereLight(0xdfe9ff, 0x3a3a30, 1.7));
  const sun = new THREE.DirectionalLight(0xfff4dc, 2.2);
  sun.position.set(-1500, 2500, 1200);
  scene.add(sun);
  const world = new THREE.Group();
  scene.add(world);

  status('Loading elevation and flood grids…');
  const [ffs, demg, bjson] = await Promise.all([
    loadImageData('data/first_flood_step.png'),
    loadImageData('data/dem_mhhw_ft_rg16.png'),
    fetch('data/buildings.json').then(r => r.json()),
  ]);
  const demFt = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) demFt[i] = ((demg.data[i * 4] * 256 + demg.data[i * 4 + 1]) / 100) - 10;
  const firstStep = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) firstStep[i] = ffs.data[i * 4];

  const loader = new THREE.TextureLoader();
  const [texSat, texRelief] = await Promise.all([loader.loadAsync('data/aerial.jpg'), loader.loadAsync('data/shaded_relief.jpg')]);
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  for (const t of [texSat, texRelief]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso; }

  const heatCanvas = document.createElement('canvas'); heatCanvas.width = W; heatCanvas.height = H;
  const heatCtx = heatCanvas.getContext('2d');
  const heatImg = heatCtx.createImageData(W, H);
  const texHeat = new THREE.CanvasTexture(heatCanvas);
  texHeat.colorSpace = THREE.SRGBColorSpace; texHeat.anisotropy = maxAniso;
  const reliefGrey = new Uint8Array(W * H);
  {
    const rc = document.createElement('canvas'); rc.width = W; rc.height = H;
    const rctx = rc.getContext('2d', { willReadFrequently: true });
    rctx.drawImage(texRelief.image, 0, 0);
    const rd = rctx.getImageData(0, 0, W, H).data;
    for (let i = 0; i < W * H; i++) reliefGrey[i] = 0.3 * rd[i * 4] + 0.59 * rd[i * 4 + 1] + 0.11 * rd[i * 4 + 2];
  }

  const texFFS = new THREE.Texture(ffs.img); texFFS.needsUpdate = true;
  texFFS.minFilter = THREE.NearestFilter; texFFS.magFilter = THREE.NearestFilter; texFFS.generateMipmaps = false;
  const demTex = new THREE.DataTexture(demFt, W, H, THREE.RedFormat, THREE.FloatType);
  demTex.flipY = true;
  demTex.minFilter = THREE.NearestFilter; demTex.magFilter = THREE.NearestFilter; demTex.needsUpdate = true;

  status('Loading terrain mesh…');
  const buf = await (await fetch('data/terrain_mesh.bin')).arrayBuffer();
  const magic = String.fromCharCode(...new Uint8Array(buf, 0, 4));
  if (magic !== 'GKTM') throw new Error('bad mesh file');
  const [, nv, ni] = new Uint32Array(buf, 4, 3);
  const pos = new Float32Array(buf, 16, nv * 3);
  const uv = new Float32Array(buf, 16 + nv * 12, nv * 2);
  const idx = new Uint32Array(buf, 16 + nv * 20, ni);
  const tpos = new Float32Array(nv * 3);
  for (let i = 0; i < nv; i++) { tpos[i * 3] = pos[i * 3]; tpos[i * 3 + 1] = pos[i * 3 + 2]; tpos[i * 3 + 2] = -pos[i * 3 + 1]; }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.BufferAttribute(tpos, 3));
  tg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  tg.setIndex(new THREE.BufferAttribute(idx, 1));
  tg.computeVertexNormals();
  const terrainMat = new THREE.MeshLambertMaterial({ map: texSat });
  const terrain = new THREE.Mesh(tg, terrainMat);
  world.add(terrain);

  // skirt around the edges so the terrain reads as a solid block
  {
    const skirtDepth = -12;
    const count = new Map();
    for (let i = 0; i < ni; i += 3) {
      for (let e = 0; e < 3; e++) {
        const a = idx[i + e], b = idx[i + (e + 1) % 3];
        const k = a < b ? a * nv + b : b * nv + a;
        count.set(k, (count.get(k) || 0) + 1);
      }
    }
    const sp = [], si = [];
    let n = 0;
    for (const [k, c] of count) {
      if (c !== 1) continue;
      const a = Math.floor(k / nv), b = k % nv;
      sp.push(tpos[a * 3], tpos[a * 3 + 1], tpos[a * 3 + 2], tpos[b * 3], tpos[b * 3 + 1], tpos[b * 3 + 2]);
      sp.push(tpos[a * 3], skirtDepth, tpos[a * 3 + 2], tpos[b * 3], skirtDepth, tpos[b * 3 + 2]);
      si.push(n, n + 2, n + 1, n + 1, n + 2, n + 3); n += 4;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    sg.setIndex(si); sg.computeVertexNormals();
    world.add(new THREE.Mesh(sg, new THREE.MeshLambertMaterial({ color: 0x2a3342, side: THREE.DoubleSide })));
  }

  // water planes: mode 0 = connected flood, mode 1 = bathtub-only overlay (below level but not connected)
  const waterVert = [
    'varying vec3 vWorld;',
    'void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }'].join('\n');
  const waterFrag = [
    'uniform sampler2D uFFS; uniform sampler2D uDEM; uniform float uStep; uniform float uLevelFt;',
    'uniform int uMode; uniform vec2 uHalf;',
    'varying vec3 vWorld;',
    'void main(){',
    '  float col = vWorld.x + uHalf.x;',
    '  float row = vWorld.z + uHalf.y;',
    '  vec2 uv = vec2(col / (2.0*uHalf.x), 1.0 - row / (2.0*uHalf.y));',
    '  float fs = floor(texture2D(uFFS, uv).r * 255.0 + 0.5);',
    '  float groundFt = texture2D(uDEM, uv).r;',
    '  float depth = uLevelFt - groundFt;',
    '  if (uMode == 0) { if (fs > uStep + 0.5) discard; }',
    '  else { if (!(groundFt <= uLevelFt && fs > uStep + 0.5)) discard; }',
    '  float d = clamp(depth / 15.0, 0.0, 1.0);',
    '  vec3 c = mix(vec3(0.36, 0.70, 0.86), vec3(0.03, 0.12, 0.36), d);',
    '  float alpha = 0.60 + 0.25 * d;',
    '  if (uMode == 1) { c = vec3(0.95, 0.30, 0.75); alpha = 0.75; }',
    '  gl_FragColor = vec4(c, alpha);',
    '  #include <colorspace_fragment>',
    '}'].join('\n');
  function makeWater(mode) {
    const g = new THREE.PlaneGeometry(W, H);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.ShaderMaterial({
      uniforms: { uFFS: { value: texFFS }, uDEM: { value: demTex }, uStep: { value: 0 }, uLevelFt: { value: 0 },
                  uMode: { value: mode }, uHalf: { value: new THREE.Vector2(W / 2, H / 2) } },
      vertexShader: waterVert, fragmentShader: waterFrag, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.renderOrder = mode === 1 ? 3 : 2;
    return mesh;
  }
  const water = makeWater(0);
  const bathtub = makeWater(1);
  bathtub.visible = false;
  world.add(water); world.add(bathtub);

  // buildings: roof triangles + walls, non-indexed
  status('Building 3D buildings…');
  const blds = bjson.buildings;
  const P = [], BI = [];
  blds.forEach((b, bi) => {
    const pts = [];
    b.r.forEach(r => r.forEach(p => pts.push(p)));
    const base = ftToNavdM(b.g) - 0.8;
    const top = ftToNavdM(b.g) + b.h;
    for (let i = 0; i < b.t.length; i++) { const p = pts[b.t[i]]; P.push(p[0], top, -p[1]); BI.push(bi); }
    b.r.forEach((ring) => {
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i], q = ring[(i + 1) % ring.length];
        P.push(p[0], base, -p[1], q[0], base, -q[1], q[0], top, -q[1]); BI.push(bi, bi, bi);
        P.push(p[0], base, -p[1], q[0], top, -q[1], p[0], top, -p[1]); BI.push(bi, bi, bi);
      }
    });
  });
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  bg.setAttribute('bIndex', new THREE.Float32BufferAttribute(BI, 1));
  bg.computeVertexNormals();
  const bcolor = new Uint8Array(blds.length * 4);
  const colorTex = new THREE.DataTexture(bcolor, blds.length, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  colorTex.minFilter = THREE.NearestFilter; colorTex.magFilter = THREE.NearestFilter;
  colorTex.needsUpdate = true;
  const bmat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  bmat.onBeforeCompile = (sh) => {
    sh.uniforms.uBColor = { value: colorTex };
    sh.uniforms.uBCount = { value: blds.length };
    sh.vertexShader = 'attribute float bIndex; varying float vBI;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vBI = bIndex;');
    sh.fragmentShader = 'uniform sampler2D uBColor; uniform float uBCount; varying float vBI;\n' + sh.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n diffuseColor.rgb *= texture2D(uBColor, vec2((vBI + 0.5) / uBCount, 0.5)).rgb;');
  };
  const buildingsMesh = new THREE.Mesh(bg, bmat);
  world.add(buildingsMesh);

  const COL = { dry: new THREE.Color('#d9d3c3'), lt1: new THREE.Color('#ffd34d'), mid: new THREE.Color('#f28c28'), ge3: new THREE.Color('#c62828') };

  let step = 0, base = 'sat', colorBuildings = true;

  function updateHeatmap() {
    const L = step * 0.5;
    const d = heatImg.data;
    for (let i = 0; i < W * H; i++) {
      const fs = firstStep[i], o = i * 4;
      if (fs <= step) {
        if (fs === 0) { d[o] = 28; d[o + 1] = 52; d[o + 2] = 100; }
        else {
          const depth = Math.max(L - demFt[i], 0);
          const t = Math.min(depth / 12, 1);
          let r, g, b;
          if (t < 0.5) { const u = t / 0.5; r = 200 + (60 - 200) * u; g = 232 + (150 - 232) * u; b = 245 + (215 - 245) * u; }
          else { const u = (t - 0.5) / 0.5; r = 60 + (10 - 60) * u; g = 150 + (25 - 150) * u; b = 215 + (100 - 215) * u; }
          d[o] = r; d[o + 1] = g; d[o + 2] = b;
        }
      } else {
        const v = 70 + reliefGrey[i] * 0.55;
        d[o] = v; d[o + 1] = v; d[o + 2] = v * 0.95;
      }
      d[o + 3] = 255;
    }
    heatCtx.putImageData(heatImg, 0, 0);
    texHeat.needsUpdate = true;
  }

  function updateBuildings() {
    const L = step * 0.5;
    blds.forEach((b, i) => {
      let c = COL.dry;
      if (colorBuildings && b.f <= step) {
        const depth = L - b.g;
        if (depth > 0) c = depth < 1 ? COL.lt1 : depth < 3 ? COL.mid : COL.ge3;
      }
      bcolor[i * 4] = Math.round(c.r * 255); bcolor[i * 4 + 1] = Math.round(c.g * 255); bcolor[i * 4 + 2] = Math.round(c.b * 255); bcolor[i * 4 + 3] = 255;
    });
    colorTex.needsUpdate = true;
  }

  const fmt = (n, d = 0) => n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  function updateHUD() {
    const s = meta.stats[step];
    $('level-val').textContent = (s.level_ft > 0 ? '+' : '') + s.level_ft.toFixed(1);
    $('s-acres').textContent = fmt(s.flooded_land_acres, 0);
    $('s-bld').textContent = fmt(s.affected_buildings);
    $('s-bld-total').textContent = 'of ' + fmt(meta.land_buildings_total);
    $('s-b1').textContent = fmt(s.buildings_lt1ft);
    $('s-b2').textContent = fmt(s.buildings_1to3ft);
    $('s-b3').textContent = fmt(s.buildings_ge3ft);
    $('s-roads').textContent = fmt(s.flooded_road_miles, 1);
    $('s-bath').textContent = fmt(s.bathtub_land_acres, 0);
    document.querySelectorAll('.preset').forEach(b => b.classList.toggle('active', +b.dataset.step === step));
    $('level').value = step;
  }

  function setStep(k) {
    step = Math.max(0, Math.min(30, k | 0));
    const L = step * 0.5;
    for (const w of [water, bathtub]) {
      w.material.uniforms.uStep.value = step;
      w.material.uniforms.uLevelFt.value = L;
      w.position.y = ftToNavdM(L) + (w === bathtub ? 0.03 : 0);
    }
    updateBuildings();
    if (base === 'depth') updateHeatmap();
    updateHUD();
    refreshProbe();
  }

  function setBase(b) {
    base = b;
    terrainMat.map = b === 'sat' ? texSat : b === 'relief' ? texRelief : texHeat;
    terrainMat.needsUpdate = true;
    if (b === 'depth') updateHeatmap();
    $('legend-heat').hidden = b !== 'depth';
    document.querySelectorAll('#basemap .seg-btn').forEach(x => x.classList.toggle('active', x.dataset.base === b));
  }

  function setExag(v) { world.scale.y = v; $('exag-val').textContent = v.toFixed(1) + '×'; $('exag').value = v; }

  // camera presets: local metres, x east, n north; three.js z = -north
  const cams = {
    overview: { pos: [120, 2900, 3300], tgt: [0, 0, -150] },
    downtown: { pos: [-520, 1000, 1250], tgt: [-540, 0, 60] },
    bridge: { pos: [40, 520, 760], tgt: [-50, 0, 250] },
    davis: { pos: [600, 850, 1250], tgt: [520, 0, 380] },
  };
  function flyTo(name) {
    const c = cams[name];
    camera.position.set(c.pos[0], c.pos[1], c.pos[2]);
    controls.target.set(c.tgt[0], c.tgt[1], c.tgt[2]);
    controls.update();
    document.querySelectorAll('.cam').forEach(b => b.classList.toggle('active', b.dataset.cam === name));
  }

  const raycaster = new THREE.Raycaster();
  let probeHit = null;
  function cellAt(xEast, nNorth) {
    const col = Math.floor(xEast + W / 2), row = Math.floor(H / 2 - nNorth);
    if (col < 0 || row < 0 || col >= W || row >= H) return -1;
    return row * W + col;
  }
  function refreshProbe() {
    if (!probeHit) return;
    const { x, z } = probeHit;
    const i = cellAt(x, -z);
    if (i < 0) return;
    const g = demFt[i], fs = firstStep[i], L = step * 0.5;
    const flooded = fs <= step;
    const depth = flooded ? Math.max(L - g, 0) : 0;
    const [lon, lat] = utm17ToLonLat(x + cx, -z + cy);
    let state;
    if (fs === 0) state = 'Permanent tidal water (≤ 0 ft)';
    else if (flooded) state = 'Flooded (connected) · first reached at +' + (fs * 0.5).toFixed(1) + ' ft';
    else if (g <= L) state = 'Below water level but not connected · stays dry';
    else state = 'Dry';
    $('probe-body').innerHTML =
      '<div><span>Latitude</span><b>' + lat.toFixed(5) + '°</b></div>' +
      '<div><span>Longitude</span><b>' + lon.toFixed(5) + '°</b></div>' +
      '<div><span>Ground elevation</span><b>' + g.toFixed(2) + ' ft MHHW</b></div>' +
      '<div><span>Water depth</span><b>' + depth.toFixed(2) + ' ft</b></div>' +
      '<div style="margin-top:4px;color:#c9a227">' + state + '</div>';
    $('probe').hidden = false;
  }
  let downXY = null;
  canvas.addEventListener('pointerdown', e => { downXY = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', e => {
    if (!downXY) return;
    const moved = Math.hypot(e.clientX - downXY[0], e.clientY - downXY[1]);
    downXY = null;
    if (moved > 4 || e.button !== 0) return;
    const ndc = new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects([terrain, buildingsMesh], false);
    if (!hits.length) { probeHit = null; $('probe').hidden = true; return; }
    probeHit = { x: hits[0].point.x, z: hits[0].point.z };
    refreshProbe();
  });

  $('level').addEventListener('input', e => setStep(+e.target.value));
  document.querySelectorAll('.preset').forEach(b => b.addEventListener('click', () => setStep(+b.dataset.step)));
  $('exag').addEventListener('input', e => setExag(+e.target.value));
  document.querySelectorAll('.cam').forEach(b => b.addEventListener('click', () => flyTo(b.dataset.cam)));
  document.querySelectorAll('#basemap .seg-btn').forEach(b => b.addEventListener('click', () => setBase(b.dataset.base)));
  $('t-buildings').addEventListener('change', e => { buildingsMesh.visible = e.target.checked; });
  $('t-color').addEventListener('change', e => { colorBuildings = e.target.checked; updateBuildings(); });
  $('t-bathtub').addEventListener('change', e => { bathtub.visible = e.target.checked; });
  $('btn-method').addEventListener('click', () => { $('method-modal').hidden = false; });
  $('method-close').addEventListener('click', () => { $('method-modal').hidden = true; });
  $('method-modal').addEventListener('click', e => { if (e.target.id === 'method-modal') $('method-modal').hidden = true; });

  const rows = [0, 4, 12, 20, 30].map(k => meta.stats[k]);
  const names = { 0: '0 ft (MHHW)', 4: '+2 ft King Tide', 12: '+6 ft Hurricane Matthew', 20: '+10 ft Cat 3', 30: '+15 ft Cat 5' };
  $('method-body').innerHTML =
    '<h3>Elevation</h3><p>USGS 3DEP 1 m bare-earth lidar DEM, project FL_Peninsular_FDEM_2018_D19_DRRA (tiles x46y331 and x47y331), NAD83 / UTM 17N, NAVD88 metres. Grid ' + W + ' × ' + H + ' cells at 1 m. Open water is hydro-flattened in this DEM at about −1.128 m NAVD88.</p>' +
    '<h3>Datum: NAVD88 → MHHW</h3><p>NOAA CO-OPS station ' + meta.noaa.station_id + ' (' + meta.noaa.station_name + '), tidal datum epoch ' + meta.noaa.epoch + ': MHHW ' + meta.noaa.mhhw_stnd_m + ' m and NAVD88 ' + meta.noaa.navd88_stnd_m + ' m above station datum. So MHHW is ' + meta.noaa.mhhw_above_navd88_m + ' m (' + meta.noaa.mhhw_above_navd88_ft.toFixed(3) + ' ft) above NAVD88, and elevation (ft MHHW) = (elevation (m NAVD88) − ' + meta.noaa.mhhw_above_navd88_m + ') ÷ 0.3048. 0 ft on the slider is mean higher-high water, normal high tide. One station offset is applied across the whole area.</p>' +
    '<h3>3D terrain</h3><p>pydelatin adaptive triangulated mesh (Delatin), max error ' + meta.mesh.max_error_m + ' m: ' + fmt(meta.mesh.vertices) + ' vertices, ' + fmt(meta.mesh.triangles) + ' triangles from ' + fmt(meta.mesh.grid_cells) + ' grid cells. Measured maximum vertical error ' + (meta.mesh.measured_max_abs_error_m ?? 0).toFixed(3) + ' m. Imagery: USGS The National Map orthoimagery, draped 1:1.</p>' +
    '<h3>Flood method</h3><p>For each of 31 levels (0 to +15 ft in 0.5 ft steps) the cells at or below the level are labelled with 8-connected components (scipy.ndimage.label), and only components touching permanent tidal water are kept. Permanent water is the largest connected set of cells ≤ 0 ft MHHW. Connectivity is computed on the DEM extended 1.5 km beyond the view, so tidal creeks west of downtown that join the river outside the frame still count as connected. A naive "bathtub" (every cell below the level, connected or not) is also computed for comparison.</p>' +
    '<h3>Buildings and roads</h3><p>OpenStreetMap footprints and road centre lines (© OpenStreetMap contributors, ODbL). Building ground elevation is the median DEM value inside the footprint. Heights come from OSM height or building:levels tags where present (levels × 3.2 m + 0.6 m); otherwise a default by building type. A building counts as affected once connected water covers at least 10% of its footprint and the level is above its ground elevation. ' + meta.overwater_structures + ' structures standing mostly over permanent water (marina buildings, docks) are drawn but left out of the building counts. Flooded road miles count road centre-line length on flooded land that was dry at 0 ft; bridges are excluded.</p>' +
    '<h3>Results</h3><table class="stats"><tr><th>Scenario</th><th>Flooded land (acres)</th><th>Bathtub (acres)</th><th>Buildings</th><th>&lt;1 ft</th><th>1–3 ft</th><th>3+ ft</th><th>Roads (mi)</th></tr>' +
    rows.map(s => '<tr><td>' + names[s.step] + '</td><td>' + fmt(s.flooded_land_acres, 1) + '</td><td>' + fmt(s.bathtub_land_acres, 1) + '</td><td>' + s.affected_buildings + '</td><td>' + s.buildings_lt1ft + '</td><td>' + s.buildings_1to3ft + '</td><td>' + s.buildings_ge3ft + '</td><td>' + s.flooded_road_miles.toFixed(1) + '</td></tr>').join('') + '</table>' +
    '<h3>Caveats</h3><p>Static water level only ("still-water" surge above MHHW). No wave run-up, rainfall, river discharge, storm drains, pumps, or timing. Culverts, storm sewers and narrow ditches may not be represented in the lidar, so some areas shown as protected could flood through them, and walls may be missed or smoothed. Scenario names are illustrative labels. This is a visualization and analysis prototype, not for official emergency, evacuation, insurance, or engineering decisions.</p>';

  setExag(2.5);
  flyTo('overview');
  setBase('sat');
  setStep(0);
  status(null);
  window.__app = { setStep, flyTo, setBase, setExag, meta, renderer, camera, controls, scene,
    probeAt(x, z) { probeHit = { x, z }; refreshProbe(); }, ready: true };

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
  renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
}

main().catch(err => { console.error(err); status('Error: ' + err.message); });
