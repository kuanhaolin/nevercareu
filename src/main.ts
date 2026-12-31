import * as THREE from 'three';
import { openSuggestion } from './campus/report';
import { findCounties } from './counties';
import { findSchools, type School, schools } from './schools';
import { loadTaiwan } from './taiwan/data';
import { TaiwanView } from './taiwan/view';
import type { View, ViewContext } from './view';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const renderer = new THREE.WebGLRenderer({ canvas: $<HTMLCanvasElement>('view'), antialias: true, powerPreference: 'high-performance' });
const ctx: ViewContext = {
  renderer,
  small: matchMedia('(pointer:coarse)').matches,
  calm: matchMedia('(prefers-reduced-motion:reduce)').matches,
};
// Both places are lit as matte models: one still shadow each, redrawn only when a view asks for it.
renderer.shadowMap.enabled = true;
renderer.shadowMap.autoUpdate = false;
renderer.setPixelRatio(Math.min(devicePixelRatio, ctx.small ? 1.5 : 1.75));

let current: View | null = null;
let taiwan: TaiwanView | null = null;
let busy = false;
let place = '';
const ready = new Map<string, Promise<View>>();

/** Loaded once; a failed load is forgotten so the next try starts over. */
function campus(s: School): Promise<View> {
  let p = ready.get(s.id);
  if (!p) {
    p = s.load(ctx);
    ready.set(s.id, p);
    p.catch(() => ready.delete(s.id));
  }
  return p;
}

const clouds = $('clouds'), message = $('cloud-text'), spinner = $('spin'), retry = $('retry'), home = $('go-home');
function cover(opacity: number, text = '') {
  clouds.style.opacity = String(opacity);
  clouds.classList.toggle('off', opacity <= 0);
  message.textContent = text;
  spinner.hidden = !text;
  retry.hidden = home.hidden = true;
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const menu = $('menu'), panel = $('menu-panel');
const pages = [...panel.querySelectorAll<HTMLElement>('[data-page]')];
function openPage(name: string) { for (const p of pages) p.hidden = p.dataset.page !== name; panel.scrollTop = 0; current?.browse?.(!panel.hidden && (name === 'rent' || name === 'food') ? name : ''); }
function openMenu(open: boolean) { panel.hidden = !open; menu.setAttribute('aria-expanded', String(open)); openPage('home'); }
const compass = $('north'), needle = compass.querySelector('svg')!;
let pointed = 0;
let fade = 0;
/** Part the clouds. The page already works underneath, so a new trip may cut this short. */
async function clear() {
  const mine = ++fade;
  clouds.classList.add('parting');
  if (!ctx.calm) for (let i = 1; i < 24; i++) { cover(1 - i / 24); await wait(30); if (mine !== fade) return; }
  cover(0);
}
function begin(): boolean {
  if (busy) return false;
  busy = true;
  fade++;
  clouds.classList.remove('parting');
  return true;
}

function show(view: View, ui: string, arriving: boolean) {
  current?.leave();
  current = view;
  for (const id of ['taiwan-ui', 'campus-ui']) $(id).classList.toggle('off', id !== ui);
  for (const e of [compass, menu]) e.classList.toggle('campus', ui === 'campus-ui');
  openMenu(false);
  resize();
  view.enter(arriving);
}

async function openTaiwan(arriving = false) {
  if (!begin()) return;
  try {
    if (arriving) { for (let i = 1; i <= 12 && !ctx.calm; i++) { cover(i / 12); await wait(20); } }
    if (!taiwan) {
      cover(1, '正在展開台灣…');
      const { grid, sea } = await loadTaiwan();
      taiwan = new TaiwanView(grid, sea, ctx, $('taiwan-labels'), schools, (s) => void openSchool(s));
      taiwan.onDive = (p) => cover(Math.max(0, Math.min(1, (p - 0.6) / 0.34)));
    }
    document.title = '中大校園3D地圖';
    place = '';
    if (location.hash.length > 1) location.hash = '';
    show(taiwan, 'taiwan-ui', arriving);
    void clear();
  } catch (e) {
    fail('台灣地圖載入失敗', () => void openTaiwan(), null, e);
  } finally {
    busy = false;
  }
  // Prepare the first school while the visitor looks around.
  const idle = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 600));
  if (!ready.has(schools[0].id)) setTimeout(() => idle(() => void campus(schools[0]).catch(() => {})), 2200);
}

async function openSchool(s: School, dive = true) {
  if (!begin()) return;
  try {
    const loading = campus(s);
    loading.catch(() => {});
    if (dive && taiwan && current === taiwan && !ctx.calm) await taiwan.dive(s);
    cover(1, `正在載入${s.short}…`);
    const view = await loading;
    document.title = `${s.name} 3D 地圖`;
    place = s.id;
    if (location.hash !== `#${s.id}`) location.hash = s.id;
    show(view, 'campus-ui', true);
    void clear();
  } catch (e) {
    fail(`${s.short}載入失敗`, () => void openSchool(s, false), () => void openTaiwan(), e);
  } finally {
    busy = false;
  }
}

function fail(text: string, again: () => void, back: (() => void) | null, error: unknown) {
  console.error(error);
  cover(1, `${text}，請確認網路後再試一次。`);
  spinner.hidden = true;
  retry.hidden = false;
  retry.onclick = again;
  home.hidden = !back;
  home.onclick = back;
}

function route() {
  const s = schools.find((x) => `#${x.id}` === location.hash);
  if (current && (s?.id ?? '') === place) return;
  if (s) void openSchool(s, false);
  else void openTaiwan(current !== null);
}
$('back').onclick = () => void openTaiwan(true);
$('north').onclick = () => current?.faceNorth();
addEventListener('hashchange', route);

/* Find a school or a county by name. */
const search = $<HTMLInputElement>('school-q'), results = $('school-list');
function closeSearch() { results.hidden = true; search.blur(); }
function listPlaces() {
  const found = findSchools(search.value), around = findCounties(search.value), rows: HTMLElement[] = [];
  const add = (tag: string, text: string) => { const e = document.createElement(tag); e.textContent = text; rows.push(e); return e; };
  const row = (name: string, note: string, go: () => void) => {
    const b = add('button', name);
    if (note) b.append(Object.assign(document.createElement('i'), { textContent: note }));
    b.onclick = () => { closeSearch(); search.value = ''; go(); };
  };
  if (found.length) add('b', '學校');
  for (const s of found) row(s.name, s.county, () => void openSchool(s));
  if (around.length) add('b', '縣市');
  for (const c of around) {
    const n = schools.filter((s) => s.county === c.name).length;
    row(c.name, n ? `${n} 間學校` : '', () => taiwan?.visit(c.lat, c.lon));
  }
  if (!rows.length) add('p', `找不到「${search.value.trim()}」，目前只收錄${schools.map((s) => s.short).join('、')}`);
  results.replaceChildren(...rows);
  results.scrollTop = 0;
  results.hidden = false;
}
search.onfocus = search.oninput = listPlaces;
search.onkeydown = (e) => {
  // Enter also ends a word in Chinese input methods; that one must not pick a school. Safari tells only by key code 229.
  if (e.isComposing || e.keyCode === 229) return;
  if (e.key === 'Enter' && search.value.trim()) results.querySelector('button')?.click();
  if (e.key === 'Escape') closeSearch();
};

/* Menu. The campus fills the lists of rentals and shops. The credits under "about" are required by the map licence. */
panel.onclick = (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-open],.back');
  if (b) openPage(b.dataset.open ?? 'home');
  else if ((e.target as HTMLElement).closest('#suggest')) { openMenu(false); openSuggestion(); }
  else if ((e.target as HTMLElement).closest('#rent-lanes button,#food-lanes button,#food-wheel')) openMenu(false);
};
menu.onclick = () => { closeSearch(); $('list').hidden = true; openMenu(panel.hidden !== false); };
// On a phone the menu lies over the search results, so only one of them is open at a time.
$('labels').addEventListener('click', () => openMenu(false));
for (const box of [search, $('q')]) box.addEventListener('focus', () => openMenu(false));

$('view').addEventListener('pointerdown', () => { if (!results.hidden) closeSearch(); openMenu(false); });
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') openMenu(false);
  // "/" jumps to the search box of the page on screen. Chinese keyboards report another letter for the same key.
  if (e.code !== 'Slash' || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey || !current || busy) return;
  const box = current === taiwan ? search : $<HTMLInputElement>('q');
  if (e.target === box) return;
  e.preventDefault();
  box.focus();
});

/* The names on the map lie over it, so scrolling or pinching on one is meant for the map. Left to the browser, a trackpad
   pinch there enlarges the whole page and pushes the card off the screen. A page that is enlarged already may be pinched back. */
const map = $('view');
addEventListener('wheel', (e) => {
  if (e.ctrlKey && e.deltaY > 0 && (visualViewport?.scale ?? 1) > 1.01) { e.stopPropagation(); return; }
  if (e.ctrlKey) e.preventDefault();
  if (e.target === map || !(e.ctrlKey || (e.target as HTMLElement).closest('.labels'))) return;
  e.preventDefault();
  map.dispatchEvent(new WheelEvent('wheel', e));
}, { passive: false, capture: true });
// Safari reports a trackpad pinch in events of its own. On its phones they only need stopping: there the map follows the fingers.
let pinched = 1;
for (const type of ['gesturestart', 'gesturechange']) addEventListener(type, (e) => {
  const { scale, clientX, clientY } = e as Event & { scale: number; clientX: number; clientY: number };
  e.preventDefault();
  if (type === 'gesturechange' && matchMedia('(pointer: fine)').matches) map.dispatchEvent(new WheelEvent('wheel', { ctrlKey: true, cancelable: true, clientX, clientY, deltaY: -195 * Math.log(scale / pinched) }));
  pinched = type === 'gesturestart' ? 1 : scale;
}, { passive: false });

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  current?.resize(w, h);
}
addEventListener('resize', resize);

let last = performance.now();
renderer.setAnimationLoop((now: number) => {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  if (!current) return;
  current.update(dt);
  const north = current.north();
  if (Math.abs(north - pointed) > 0.002) needle.style.transform = `rotate(${pointed = north}rad)`;
  renderer.render(current.scene, current.camera);
});
if (import.meta.env.DEV) Object.assign(window, { APP: { renderer, get view() { return current; }, openSchool, openTaiwan, schools } });
route();
