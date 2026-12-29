import type { View, ViewContext } from '../view';
import { buildCampus } from './scene.js';

export async function loadNcu(ctx: ViewContext): Promise<View> {
  const get = async (file: string) => {
    const res = await fetch(`${import.meta.env.BASE_URL}data/ncu/${file}`);
    if (!res.ok) throw new Error(`校園資料下載失敗（${res.status}）`);
    return res.json();
  };
  // These two are written by hand; a slip in them must not keep the map from opening.
  const notes = get('rent-notes.json').catch((e) => { console.warn('rent-notes.json 讀不到，先不顯示租金', e); return {}; });
  const food = get('shops.json').catch((e) => { console.warn('shops.json 讀不到，先不顯示店家', e); return { areas: [] }; });
  const [campus, units, rent] = await Promise.all([get('campus.json'), get('units.json'), get('rent.json')]);
  return (await buildCampus({ ...campus, rent, rentNotes: await notes, food: await food }, units, ctx)) as View;
}
