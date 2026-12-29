/* 選擇障礙: a big plate that turns, with a few of the shops that fit served on it; the knife and fork pick one. */
import { DISHES, EMPTY } from './dishes';

export interface Shop { name: string; kind: string; street: string; x?: number; z?: number; go?: () => void }
type Dice = () => number;

/** More than this and the names no longer fit on the table. */
export const PLATES = 6;

/** The shops of the chosen groups. With nothing chosen, all of them except the groups in `apart`. */
export function fitting(shops: Shop[], groups: Record<string, string[]>, chosen: string[], apart: string[]): Shop[] {
  const kinds = new Set((chosen.length ? chosen : apart).flatMap((g) => groups[g] ?? []));
  return shops.filter((s) => kinds.has(s.kind) === chosen.length > 0);
}

/** Which shops go on the table: every one has the same chance. The one that came up last stays off if there are enough others. */
export function deal(pool: Shop[], last?: Shop, dice: Dice = Math.random): Shop[] {
  const bag = pool.length > PLATES ? pool.filter((s) => s !== last) : [...pool];
  for (let i = 0; i < Math.min(PLATES, bag.length); i++) { const j = i + Math.floor(dice() * (bag.length - i)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
  return bag.slice(0, PLATES);
}

/** The plate that wins; never the same shop twice in a row, unless it is the only one. */
export function hit(on: Shop[], last?: Shop, dice: Dice = Math.random): number {
  const open = on.map((_, i) => i).filter((i) => on.length < 2 || on[i] !== last);
  return open[Math.min(open.length - 1, Math.floor(dice() * open.length))];
}

const round = (a: number) => ((a % 360) + 360) % 360;
/** How far the table has turned when plate `i` of `n` stops at the knife and fork: some full turns on. */
export const turnTo = (angle: number, i: number, n: number) => angle + 360 * 5 + round((-i * 360) / n - angle);
export const plateAtTop = (angle: number, n: number) => Math.round((round(-angle) * n) / 360) % n;

/** Serves the shops: each plate at its place on the turntable, and upright. */
function serve(tray: HTMLElement, on: Shop[], angle: number, group: (s: Shop) => string) {
  tray.querySelectorAll('.seat').forEach((e) => e.remove());
  return on.map((s, i) => {
    const seat = document.createElement('div'), dish = document.createElement('div'), name = document.createElement('span'), at = (i / on.length) * 360;
    seat.className = 'seat';
    seat.style.transform = `rotate(${at}deg) translateY(calc(var(--d) * -.29))`;
    dish.innerHTML = `<svg viewBox="0 0 48 48">${DISHES[group(s)] ?? EMPTY}</svg>`;
    dish.style.transform = `rotate(${-at - angle}deg)`;
    name.textContent = s.name.replace(' ', '\n'); // seven letters fit on a line; a longer name breaks at its space
    dish.append(name);
    seat.append(dish);
    tray.append(seat);
    return { seat, dish, at };
  });
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
/** Google Maps knows the opening hours; it is asked for the name around the place of the shop. */
const hours = (s: Shop) => `https://www.google.com/maps/search/${encodeURIComponent(s.name)}/@${(24.9685 - (s.z ?? 0) / 110900).toFixed(5)},${(121.1925 + (s.x ?? 0) / 100915).toFixed(5)},18z`;

/** Fills the dialog once, and gives back what opens and closes it. */
export function makeWheel(shops: Shop[], { groups, apart }: { groups: Record<string, string[]>; apart: string[] }, calm: boolean) {
  const box = $<HTMLDialogElement>('wheel'), chips = $<HTMLFieldSetElement>('wheel-kinds'), table = $('wheel-table'), tray = table.querySelector<HTMLElement>('.tray')!, turn = $<HTMLButtonElement>('wheel-turn'), won = $('wheel-won'), said = $('wheel-name'), side = $('wheel-kind'), acts = $('wheel-acts');
  const group = (s: Shop) => Object.keys(groups).find((g) => groups[g].includes(s.kind)) ?? '';
  let pool: Shop[] = [], on: Shop[] = [], seats: ReturnType<typeof serve> = [], last: Shop | undefined, angle = 0, moving: Animation[] = [];
  for (const g of Object.keys(groups)) {
    if (!shops.some((s) => groups[g].includes(s.kind))) continue;
    const l = document.createElement('label'), i = Object.assign(document.createElement('input'), { type: 'checkbox', value: g }), t = document.createElement('span');
    t.textContent = g;
    l.append(i, t);
    chips.append(l);
  }
  const lock = (busy: boolean) => { turn.disabled = chips.disabled = busy; };
  const clear = (text: string) => { won.classList.remove('hit'); table.classList.remove('hit'); seats.forEach((s) => s.seat.classList.remove('win')); said.textContent = text; side.textContent = ''; acts.hidden = true; };
  const ready = () => { clear(`總共 ${pool.length} 家店`); last = undefined; turn.textContent = '抽'; };
  const refill = () => {
    pool = fitting(shops, groups, [...chips.querySelectorAll<HTMLInputElement>(':checked')].map((i) => i.value), apart);
    seats = serve(tray, on = deal(pool), angle, group);
    ready();
  };
  /** Turns the table; the plates turn back by as much, so that the names stay upright. */
  const spin = (from: number, to: number) => {
    const how = { duration: calm ? 1 : 4200, easing: 'cubic-bezier(.12,.66,.1,1)', fill: 'forwards' as const }, go = (e: HTMLElement, a: number, b: number) => e.animate([{ transform: `rotate(${a}deg)` }, { transform: `rotate(${b}deg)` }], how);
    return [go(tray, from, to), ...seats.map((s) => go(s.dish, -s.at - from, -s.at - to))];
  };
  const stop = () => { tray.style.transform = `rotate(${angle}deg)`; for (const s of seats) s.dish.style.transform = `rotate(${-s.at - angle}deg)`; const done = moving; moving = []; done.forEach((m) => m.cancel()); lock(false); };
  turn.onclick = async () => {
    if (moving.length || !pool.length) return;
    clear('…');
    if (last && pool.length > PLATES) seats = serve(tray, on = deal(pool, last), angle, group);
    const i = hit(on, last), s = on[i], from = angle, to = turnTo(angle, i, on.length);
    angle = round(to);
    lock(true);
    moving = spin(from, to);
    try { await moving[0].finished; } catch { return; }
    stop();
    last = s;
    won.classList.add('hit');
    table.classList.add('hit');
    seats[i].seat.classList.add('win');
    said.textContent = s.name;
    side.textContent = `${s.kind}・${s.street}`;
    acts.hidden = false;
    acts.querySelector('button')!.onclick = () => { box.close(); s.go?.(); };
    acts.querySelector('a')!.href = hours(s);
    turn.textContent = '再抽\n一次';
    turn.focus({ preventScroll: true });
  };
  chips.addEventListener('change', refill);
  // Typing here must not walk the map or jump to the search box.
  box.addEventListener('keydown', (e) => e.stopPropagation());
  box.addEventListener('click', (e) => { if (e.target === box || (e.target as HTMLElement).closest('[data-close]')) box.close(); });
  box.addEventListener('close', () => { if (moving.length) { stop(); ready(); } });
  refill();
  return { open: () => box.showModal(), close: () => box.close() };
}
