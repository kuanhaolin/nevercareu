import { normalize } from './places';

/** `at` holds building names as in campus.json, main one first; empty means nobody has confirmed the place yet. */
export interface Unit { name: string; short?: string[]; at: string[]; where?: string; src: '官網' | '導覽圖'; url: string; page?: string; note?: string }
export interface College { name: string; units: Unit[] }
export interface Units { checked: string; colleges: College[] }

/** Full name or a short name such as 資工. Latin short names must match from the start, so that E still means building E. */
export function matchesUnit(u: Unit, query: string): boolean {
  const q = normalize(query);
  if (!q) return false;
  if (/^[A-Z\d]+$/.test(q)) return q.length > 1 && !!u.short?.some((s) => normalize(s).startsWith(q));
  return [u.name, ...(u.short ?? [])].some((s) => normalize(s).includes(q));
}

export const unitsIn = (colleges: College[], building: string) => colleges.flatMap((c) => c.units).filter((u) => u.at.includes(building));

/** Where to ask when a unit has no confirmed place. */
export const officeOf = (c: College) => c.units.find((u) => u.name === `${c.name}辦公室`);

export const placeOf = (u: Unit) => u.at.join('、') + (u.where ? ` ${u.where}` : '');

export function describeUnit(u: Unit, c: College, checked: string): string {
  if (u.at.length) return [placeOf(u), u.note, `位置依${u.src === '官網' ? '單位官網' : '學校導覽圖'}，${checked} 查`].filter(Boolean).join('\n');
  const office = officeOf(c);
  return ['位置還沒確認', u.note, office && `可以先問${office.name}：${placeOf(office)}`].filter(Boolean).join('\n');
}
