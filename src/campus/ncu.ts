import type { View, ViewContext } from '../view';
import { buildCampus } from './scene.js';

export async function loadNcu(ctx: ViewContext): Promise<View> {
  const get = async (file: string) => {
    const res = await fetch(`${import.meta.env.BASE_URL}data/ncu/${file}`);
    if (!res.ok) throw new Error(`校園資料下載失敗（${res.status}）`);
    return res.json();
  };
  // Rents and comments are written by hand; a slip in that file must not keep the map from opening.
  const notes = get('rent-notes.json').catch((e) => { console.warn('rent-notes.json 讀不到，先不顯示租金', e); return {}; });
  const [campus, units, rent] = await Promise.all([get('campus.json'), get('units.json'), get('rent.json')]);
  return (await buildCampus({ ...campus, rent, rentNotes: await notes }, units, ctx)) as View;
}
