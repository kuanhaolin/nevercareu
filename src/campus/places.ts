export interface Building { name: string; code?: string; aliases?: string[]; style: string; floors: number; h: number; src: string; notice?: string }
export interface Place { n: string; aliases?: string[]; b?: Building }

/** Full-width to half-width, no spaces or hyphens, upper case, 台 for 臺. */
export const normalize = (s: string) => s.normalize('NFKC').replace(/[\s\-_()（）]/g, '').replace(/臺/g, '台').toUpperCase();

/** Name, alias or building code; a room number such as TR-A201 finds its building by the code in front. */
export function matches(p: Place, query: string): boolean {
  const q = normalize(query);
  if (!q) return true;
  if (normalize(p.n).includes(q) || (p.aliases ?? p.b?.aliases)?.some((a) => normalize(a).includes(q))) return true;
  const code = p.b?.code;
  if (!code) return false;
  const room = query.normalize('NFKC').trim().toUpperCase().match(/^([A-Z]{1,2}\d?)\s*-\s*[A-Z]?\d*/);
  return room ? room[1] === code : code.startsWith(q);
}

export function describe(b?: Building): string {
  if (!b) return '位置來自 OpenStreetMap';
  const code = (b.notice ? `${b.notice}\n` : '') + (b.code ? `代碼 ${b.code}\n` : '');
  if (b.style === 'hall') return `${code}高度約 ${b.h} 公尺（推估）`;
  if (b.src === '推估') return `${code}約 ${b.floors} 層（推估）`;
  if (b.src === '導覽圖') return `${code}約 ${b.floors} 層（依學校導覽圖）`;
  if (b.src === '街景') return `${code}${b.floors} 層（依街景）`;
  return `${code}${b.floors} 層（資料來自${b.src === '官網' ? '系所官網' : b.src}）`;
}
