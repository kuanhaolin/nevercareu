import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { azimuth, toTM2 } from '../geo';
import type { School } from '../schools';
import type { View, ViewContext } from '../view';
import { type TaiwanGrid, shrinkBlur } from './data';

/** Scene units are kilometres: x east, z south, from this TM2 point. Heights are drawn taller than life. */
const E0 = 250000, N0 = 2610000;
export const EXAGGERATION = 2.2;

// name, lat, lon, priority (lower wins when labels collide)
const PLACES: [string, number, number, number][] = [
  ['台北', 25.0375, 121.5637, 1], ['台中', 24.1477, 120.6736, 1], ['高雄', 22.6273, 120.3014, 1], ['台南', 22.9997, 120.227, 1],
  ['花蓮', 23.9872, 121.6015, 1], ['台東', 22.7583, 121.1444, 1], ['宜蘭', 24.757, 121.753, 2], ['新竹', 24.8066, 120.9686, 2],
  ['嘉義', 23.4801, 120.4491, 2], ['澎湖', 23.5655, 119.5863, 2], ['屏東', 22.55, 120.62, 3], ['苗栗', 24.5602, 120.8214, 3],
  ['彰化', 24.0, 120.46, 3], ['南投', 23.9609, 120.9719, 3], ['雲林', 23.7092, 120.4313, 3], ['基隆', 25.1283, 121.7419, 3],
  ['綠島', 22.66, 121.49, 3], ['蘭嶼', 22.05, 121.55, 3], ['玉山 3,952 公尺', 23.47, 120.9573, 2],
];

/** Names of the water; `deep` ones sit on dark sea and are written light. */
const SEAS: [string, number, number, boolean][] = [
  ['台灣海峽', 24.45, 119.5, false], ['太平洋', 23.35, 123.1, true], ['東海', 26.3, 122.3, false], ['南海', 21.55, 118.6, true], ['巴士海峽', 21.35, 121.05, true],
];
/** Half width in km of the baked sea chart (tools/taiwan/sea.py), centred on the scene origin. */
const CHART = 760;

const vertexShader = `
uniform vec4 frame;varying vec2 vUv;varying vec3 vW;
void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vUv=vec2((w.x-frame.x)/frame.z,1.-(w.z-frame.y)/frame.w);gl_Position=projectionMatrix*viewMatrix*w;}`;

/* A museum relief: real ground, carved fine, in pale glazed stone under one lamp. Shade is baked once (see lightTexture). */
const fragmentShader = `
uniform sampler2D fine,wide,light,chart;uniform vec3 sun,low,mid,top,cut,mist,edge;uniform float time;
varying vec2 vUv;varying vec3 vW;
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
void main(){
  vec4 a=texture2D(fine,vUv),b=texture2D(wide,vUv),l=texture2D(light,vUv);
  float h=a.b*a.b*4.,w=max(fwidth(a.a)*.8,.04),land=smoothstep(.5-w,.5+w,a.a);
  vec2 s=(a.rg-.5)*3.;float steep=length(s);
  vec3 n=normalize(vec3(-s.x*2.1,1.,-s.y*2.1)),v=normalize(cameraPosition-vW);
  vec3 g=mix(low,mid,smoothstep(.06,.9,h));g=mix(g,top,smoothstep(1.3,3.1,h));g=mix(g,cut,smoothstep(.35,1.1,steep)*.45);
  g*=.965+.07*vn(vW.xz*3.1);
  float d=max(dot(n,sun),0.)*l.r,sheen=pow(max(dot(n,normalize(sun+v)),0.),26.)*l.r;
  vec3 lit=g*(vec3(.50,.56,.63)*mix(.42,1.,l.g)*(.72+.28*n.y)+vec3(1.02,.95,.84)*d)+sheen*.10;
  // Sea: the real floor seen through clear water, a slow gleam on top, and fine engraved lines along the shore.
  vec3 water=texture2D(chart,vec2(vW.x,-vW.z)/${(CHART * 2).toFixed(1)}+.5).rgb;
  float swell=vn(vW.xz*vec2(.030,.052)+time*vec2(.020,.013))*.35+vn(vW.xz*vec2(.16,.10)-time*vec2(.03,.05))*.65;
  float glint=pow(max(dot(vec3(0.,1.,0.),normalize(sun+v)),0.),7.);
  water*=.985+.03*swell;water+=glint*(.045+.03*swell);
  float k=(.5-b.g)*8.5-time*.045,fw=fwidth(k),line=(1.-smoothstep(.035,.035+fw*1.3,abs(fract(k)-.5)))*smoothstep(.10,.36,b.g)*(1.-smoothstep(.35,.9,fw));
  water=mix(water,vec3(.93,.97,.96),line*.42);
  water*=mix(.62,1.,l.r)*mix(.86,1.,l.g);
  water=mix(water,mist,smoothstep(430.,720.,length(vW.xz-vec2(0.,20.))));
  water+=(h2(gl_FragCoord.xy)-.5)*.006;
  vec3 c=mix(water,mix(edge,lit,smoothstep(.5,.72,a.a)),land);
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`;

/** Lamp from the north-west, low enough to carve the ridges. */
const SUN = new THREE.Vector3(-0.66, 0.5, -0.56).normalize();

const UP = new THREE.Vector3(0, 1, 0);

export class TaiwanView implements View {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(34, 1, 2, 4000);
  private readonly controls: MapControls;
  private readonly uniforms: Record<string, THREE.IUniform>;
  private clock = 0;
  private readonly rings: THREE.Mesh[] = [];
  private readonly labels: { at: THREE.Vector3; el: HTMLElement; w: number; pr: number; on: boolean }[] = [];
  private flight: { from: THREE.Vector3; to: THREE.Vector3; aim: THREE.Vector3; end: THREE.Vector3; t: number; sec: number; dive: boolean; done?: () => void } | null = null;
  private width = 1;
  private height = 1;
  private touched = false;
  private turning = false;
  /** 0 to 1 while falling towards a school. */
  onDive: (progress: number) => void = () => {};

  constructor(private readonly grid: TaiwanGrid, sea: HTMLImageElement, private readonly ctx: ViewContext, private readonly layer: HTMLElement, schools: School[], pick: (s: School) => void) {
    const { cols, rows, cell, west, north } = grid;
    const x0 = (west - E0) / 1000, z0 = -(north - N0) / 1000, w = (cols * cell) / 1000, d = (rows * cell) / 1000;
    const color = (c: string) => ({ value: new THREE.Color(c) });
    this.uniforms = {
      frame: { value: new THREE.Vector4(x0, z0, w, d) }, fine: { value: this.fineTexture() }, wide: { value: this.wideTexture() },
      light: { value: this.lightTexture() }, chart: { value: this.chartTexture(sea) }, time: { value: 0 }, sun: { value: SUN },
      low: color('#d9d6c4'), mid: color('#b9c8b6'), top: color('#f3f1ea'), cut: color('#8fa596'), edge: color('#f6f3ea'),
      mist: color('#c2d6da'),
    };
    const material = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader, fragmentShader });
    this.scene.background = new THREE.Color('#c2d6da');
    this.scene.add(new THREE.Mesh(this.landGeometry(x0, z0), material));
    const water = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), material);
    water.position.y = -0.06;
    this.scene.add(water);

    for (const [name, lat, lon, pr] of PLACES) this.addLabel(name, this.at(lat, lon, 1), pr);
    for (const [name, lat, lon, deep] of SEAS) this.addLabel(name, this.at(lat, lon, 0), 2.5).className = deep ? 'sea deep' : 'sea';
    for (const s of schools) {
      const foot = this.at(s.lat, s.lon, 0.3);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#e4502c', transparent: true, depthTest: false, side: THREE.DoubleSide }));
      ring.position.copy(foot);
      this.rings.push(ring);
      this.scene.add(ring);
      const el = this.addLabel(s.short, foot, 0, 'button');
      el.className = 'school';
      el.innerHTML = `<i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5L2.5 9.5 12 14l9.5-4.5zM6.5 11.6V16c1.3 1.5 3.3 2.2 5.5 2.2s4.2-.7 5.5-2.2v-4.4"/></svg></i>${s.short}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>`;
      this.labels.find((l) => l.el === el)!.w = el.offsetWidth || 170;
      el.setAttribute('aria-label', `進入${s.name}`);
      el.addEventListener('click', () => pick(s));
    }

    this.controls = new MapControls(this.camera, ctx.renderer.domElement);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.08, minDistance: 70, maxDistance: 900, maxPolarAngle: 1.12, enabled: false });
    this.controls.addEventListener('start', () => { this.touched = true; this.turning = false; if (!this.flight?.dive) this.flight = null; });
  }

  private at(lat: number, lon: number, lift: number) {
    const p = toTM2(lat, lon), { cols, rows, cell, west, north, height } = this.grid;
    const c = Math.floor((p.e - west) / cell), r = Math.floor((north - p.n) / cell);
    const h = c >= 0 && r >= 0 && c < cols && r < rows ? height[r * cols + c] : 0;
    return new THREE.Vector3((p.e - E0) / 1000, (h / 1000) * EXAGGERATION + lift, -(p.n - N0) / 1000);
  }

  private addLabel(text: string, at: THREE.Vector3, pr: number, tag = 'span') {
    const el = document.createElement(tag);
    el.textContent = text;
    el.className = `p${pr}`;
    this.layer.append(el);
    this.labels.push({ at, el, w: el.offsetWidth || text.length * 15 + 16, pr, on: true });
    this.labels.sort((a, b) => a.pr - b.pr);
    return el;
  }

  /** Slope (east, south), height and land cover for every 250 m cell. */
  private fineTexture() {
    const { cols, rows, cell, height, cover } = this.grid, px = new Uint8Array(cols * rows * 4);
    const enc = (s: number) => Math.max(0, Math.min(255, (s / 3 + 0.5) * 255));
    for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) {
      const l = height[c ? i - 1 : i], e = height[c < cols - 1 ? i + 1 : i], u = height[r ? i - cols : i], d = height[r < rows - 1 ? i + cols : i];
      px[i * 4] = enc((e - l) / (2 * cell)); px[i * 4 + 1] = enc((d - u) / (2 * cell));
      px[i * 4 + 2] = Math.sqrt(Math.max(0, height[i]) / 4000) * 255; px[i * 4 + 3] = cover[i];
    }
    return this.texture(px, cols, rows);
  }

  /**
   * Cast shade and hollows. Shade: walk the grid away from the lamp, carrying the height of the ray that just
   * clears everything passed so far. Hollows: how far a cell lies below its surroundings, at three sizes.
   */
  private lightTexture() {
    const { cols, rows, cell, height, cover } = this.grid, px = new Uint8Array(cols * rows * 4), side = -SUN.x / -SUN.z;
    const drop = ((SUN.y / -SUN.z) * cell) / EXAGGERATION, rim = 260;
    let ray = new Float32Array(cols), next = new Float32Array(cols);
    const sizes = [[2, 2, 90], [4, 3, 220], [8, 4, 420]].map(([k, radius, scale]) => ({ k, scale, ...shrinkBlur(height, cols, rows, k, radius) }));
    for (let r = 0, i = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++, i++) {
        // The model stands on a thin plate, so the coast throws a little shade on the sea too.
        const h = cover[i] > 127 ? height[i] + rim : 0, f = c - side, j = Math.floor(f), t = f - j;
        const from = j >= 0 && j + 1 < cols ? ray[j] * (1 - t) + ray[j + 1] * t - drop : 0;
        next[c] = Math.max(h, from);
        let hollow = 0;
        if (cover[i] > 127) for (const { k, scale, data, w, h: n } of sizes) {
          const x = Math.min(w - 1.001, Math.max(0, (c + 0.5) / k - 0.5)), y = Math.min(n - 1.001, Math.max(0, (r + 0.5) / k - 0.5)), a = x | 0, b = y | 0, u = x - a, v = y - b, q = b * w + a;
          hollow += Math.max(-0.35, Math.min(1, ((data[q] * (1 - u) + data[q + 1] * u) * (1 - v) + (data[q + w] * (1 - u) + data[q + w + 1] * u) * v - height[i]) / scale));
        }
        px[i * 4] = 255 * (1 - 0.92 * Math.min(1, Math.max(0, (from - h) / 130)));
        px[i * 4 + 1] = 255 * Math.max(0, Math.min(1, 0.86 - hollow * 0.42));
        px[i * 4 + 3] = 255;
      }
      [ray, next] = [next, ray];
    }
    return this.texture(px, cols, rows);
  }

  private chartTexture(image: HTMLImageElement) {
    const t = new THREE.Texture(image);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true;
    return t;
  }

  /** The same land seen out of focus: tells ridges from valleys and shallow sea from deep. */
  private wideTexture() {
    const { cols, rows, height, cover } = this.grid, h = shrinkBlur(height, cols, rows, 4, 2), s = shrinkBlur(cover, cols, rows, 4, 9);
    const px = new Uint8Array(h.w * h.h * 4);
    for (let i = 0; i < h.w * h.h; i++) { px[i * 4] = Math.sqrt(Math.max(0, h.data[i]) / 4000) * 255; px[i * 4 + 1] = s.data[i]; px[i * 4 + 3] = 255; }
    return this.texture(px, h.w, h.h);
  }

  private texture(px: Uint8Array, w: number, h: number) {
    // Rows run north to south; v runs south to north. Data textures ignore flipY, so flip here.
    const out = new Uint8Array(px.length), row = w * 4;
    for (let r = 0; r < h; r++) out.set(px.subarray(r * row, (r + 1) * row), (h - 1 - r) * row);
    const t = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
    return t;
  }

  /** One vertex per 500 m, only where there is land nearby. */
  private landGeometry(x0: number, z0: number) {
    const { cols, rows, cell, height, cover } = this.grid, k = 2, w = Math.floor(cols / k), h = Math.floor(rows / k), km = (cell * k) / 1000;
    const id = new Int32Array(w * h).fill(-1), pos: number[] = [], index: number[] = [];
    const has = (c: number, r: number) => { for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) if (cover[(r * k + y) * cols + c * k + x]) return true; return false; };
    const vertex = (c: number, r: number) => {
      const i = r * w + c;
      if (id[i] < 0) {
        let s = 0; for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) s += height[(r * k + y) * cols + c * k + x];
        id[i] = pos.length / 3;
        pos.push(x0 + (c + 0.5) * km, Math.max(0, (s / (k * k) / 1000) * EXAGGERATION), z0 + (r + 0.5) * km);
      }
      return id[i];
    };
    for (let r = 0; r < h - 1; r++) for (let c = 0; c < w - 1; c++) {
      if (!has(c, r) && !has(c + 1, r) && !has(c, r + 1) && !has(c + 1, r + 1)) continue;
      const a = vertex(c, r), b = vertex(c + 1, r), d = vertex(c, r + 1), e = vertex(c + 1, r + 1);
      index.push(a, d, b, b, d, e);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    return g;
  }

  /** Whole island in frame: pull back until both its height and its width fit. */
  private home() {
    const half = Math.tan((this.camera.fov * Math.PI) / 360), aspect = this.width / this.height, tall = 415, wide = 215;
    const dist = Math.min(880, Math.max(tall / (2 * half), wide / (2 * half * aspect)) * 0.98), tilt = 0.74;
    const aim = new THREE.Vector3(aspect > 1.2 ? 8 : 2, 0, 2);
    return { aim, eye: aim.clone().add(new THREE.Vector3(0, Math.cos(tilt) * dist, Math.sin(tilt) * dist)) };
  }

  private go(to: THREE.Vector3, end: THREE.Vector3, sec: number, dive = false, done?: () => void) {
    this.flight = { from: this.camera.position.clone(), to, aim: this.controls.target.clone(), end, t: 0, sec, dive, done };
  }

  north() { return azimuth(this.camera.position, this.controls.target); }

  faceNorth() { if (!this.flight?.dive) { this.flight = null; this.touched = this.turning = true; } }

  /** Come closer to a place on the map, looking the way the visitor already looks. */
  visit(lat: number, lon: number) {
    const end = this.at(lat, lon, 0).setY(0), a = azimuth(this.camera.position, this.controls.target), away = 190, tilt = 0.74;
    const to = end.clone().add(new THREE.Vector3(Math.sin(a) * Math.sin(tilt), Math.cos(tilt), Math.cos(a) * Math.sin(tilt)).multiplyScalar(away));
    this.touched = true; this.turning = false;
    if (this.ctx.calm) { this.flight = null; this.controls.target.copy(end); this.camera.position.copy(to); } else this.go(to, end, 1.6);
  }

  /** Fall towards a school; resolves when the ground fills the view. */
  dive(s: School): Promise<void> {
    const end = this.at(s.lat, s.lon, 0), to = end.clone().add(new THREE.Vector3(0, 13, 11));
    this.controls.enabled = false;
    return new Promise((done) => this.go(to, end, 2.7, true, done));
  }

  enter(arriving: boolean) {
    this.ctx.renderer.toneMapping = THREE.NoToneMapping;
    this.ctx.renderer.toneMappingExposure = 1;
    this.controls.enabled = true;
    const { aim, eye } = this.home();
    if (this.ctx.calm) { this.controls.target.copy(aim); this.camera.position.copy(eye); this.flight = null; return; }
    if (!arriving) { this.controls.target.copy(aim); this.camera.position.copy(eye).multiplyScalar(1.22); }
    this.go(eye, aim, arriving ? 2.2 : 1.8);
  }

  leave() { this.controls.enabled = false; this.flight = null; this.turning = false; }

  resize(w: number, h: number) {
    this.width = w; this.height = h;
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (!this.touched && !this.flight) { const { aim, eye } = this.home(); this.controls.target.copy(aim); this.camera.position.copy(eye); }
  }

  update(dt: number) {
    this.clock += dt;
    if (!this.ctx.calm) this.uniforms.time.value = this.clock;
    const f = this.flight;
    if (f) {
      f.t = Math.min(1, f.t + dt / f.sec);
      const e = f.dive ? f.t * f.t * (3 - 2 * f.t) : 1 - (1 - f.t) ** 3;
      // Turn towards the school first, then fall.
      this.controls.target.lerpVectors(f.aim, f.end, f.dive ? Math.min(1, e * 1.6) : e);
      this.camera.position.lerpVectors(f.from, f.to, e);
      if (f.dive) { this.camera.lookAt(this.controls.target); this.onDive(f.t); }
      if (f.t >= 1) { this.flight = null; f.done?.(); }
    }
    if (!f?.dive) {
      const t = this.controls.target, x = Math.max(-170, Math.min(110, t.x)), z = Math.max(-190, Math.min(190, t.z));
      this.camera.position.x += x - t.x; this.camera.position.z += z - t.z; t.set(x, 0, z);
      if (this.turning) {
        const a = azimuth(this.camera.position, t), step = this.ctx.calm || Math.abs(a) < 0.004 ? a : a * (1 - Math.exp(-dt * 6));
        this.camera.position.sub(t).applyAxisAngle(UP, -step).add(t);
        if (step === a) this.turning = false;
      }
      this.controls.update(dt);
    }
    const beat = (this.clock % 2.4) / 2.4, size = this.camera.position.distanceTo(this.controls.target) / 62;
    for (const r of this.rings) { r.scale.setScalar(size * (0.35 + beat * 0.9)); (r.material as THREE.MeshBasicMaterial).opacity = this.ctx.calm ? 0.9 : 1 - beat; }
    this.camera.updateMatrixWorld();
    this.placeLabels(!!f?.dive);
  }

  /** The name of a school floats over its spot: a pill, a stem and a dot, drawn in style.css with these sizes. */
  private placeLabels(hide: boolean) {
    const PILL = 46, STEM = 30;
    const v = new THREE.Vector3(), used: number[][] = [], dist = this.camera.position.distanceTo(this.controls.target);
    for (const l of this.labels) {
      let ok = !hide && (l.pr < 3 || dist < 560), X = 0, Y = 0;
      if (ok) {
        v.copy(l.at).project(this.camera);
        X = (v.x * 0.5 + 0.5) * this.width - l.w / 2; Y = (-v.y * 0.5 + 0.5) * this.height - (l.pr ? 12 : PILL + STEM);
        const h = l.pr ? 24 : PILL;
        ok = v.z < 1 && (l.pr < 1 || (X > 2 && X + l.w < this.width - 2)) && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && !used.some(([a, b, c, d]) => X < a + c + 6 && X + l.w > a - 6 && Y < b + d && Y + h > b);
        if (ok) used.push([X, Y, l.w, h]);
        if (ok && !l.pr) used.push([X + l.w / 2 - 10, Y + PILL, 20, STEM + 10]);
      }
      if (ok) l.el.style.transform = `translate(${X.toFixed(1)}px,${Y.toFixed(1)}px)`;
      if (ok !== l.on) { l.on = ok; l.el.style.visibility = ok ? '' : 'hidden'; }
    }
  }
}
