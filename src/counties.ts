import { matches } from './campus/places';

export interface County { name: string; lat: number; lon: number }

/** Where the map goes when someone looks up a county: its seat. Kinmen and Lienchiang are not drawn on the map. */
export const counties: County[] = ([
  ['基隆市', 25.1283, 121.7419], ['台北市', 25.0375, 121.5637], ['新北市', 25.012, 121.4657], ['桃園市', 24.9936, 121.301], ['新竹市', 24.8066, 120.9686],
  ['新竹縣', 24.8387, 121.0178], ['苗栗縣', 24.5602, 120.8214], ['台中市', 24.1477, 120.6736], ['彰化縣', 24.0809, 120.5385], ['南投縣', 23.9609, 120.9719],
  ['雲林縣', 23.7092, 120.4313], ['嘉義市', 23.4801, 120.4491], ['嘉義縣', 23.4518, 120.2555], ['台南市', 22.9997, 120.227], ['高雄市', 22.6273, 120.3014],
  ['屏東縣', 22.6697, 120.4881], ['宜蘭縣', 24.757, 121.753], ['花蓮縣', 23.9872, 121.6015], ['台東縣', 22.7583, 121.1444], ['澎湖縣', 23.5655, 119.5863],
] as [string, number, number][]).map(([name, lat, lon]) => ({ name, lat, lon }));

export const findCounties = (query: string) => counties.filter((c) => matches({ n: c.name }, query.trim()));
