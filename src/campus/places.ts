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

/** What a building's card says under its name. */
export const describe = (b?: Building) => [b?.notice, b?.code && `代碼 ${b.code}`].filter(Boolean).join('\n');
