import { matches } from './campus/places';
import type { View, ViewContext } from './view';

export interface School {
  id: string;
  name: string;
  short: string;
  /** As written in counties.ts. */
  county: string;
  /** Other things people type: nicknames, English initials, the district. */
  aliases: string[];
  lat: number;
  lon: number;
  load(ctx: ViewContext): Promise<View>;
}

/** Adding a school means adding one folder and one entry here. */
export const schools: School[] = [
  {
    id: 'ncu',
    name: '國立中央大學',
    short: '中央大學',
    county: '桃園市',
    aliases: ['中大', 'NCU', 'National Central University', '中壢'],
    lat: 24.9685,
    lon: 121.1925,
    load: async (ctx) => (await import('./campus/ncu')).loadNcu(ctx),
  },
];

export const findSchools = (query: string) => schools.filter((s) => matches({ n: s.name, aliases: [s.short, s.county, ...s.aliases] }, query.trim()));
