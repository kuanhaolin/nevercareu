<div align="center">

# nevercareu

[![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-OPEN-4f86f7?style=for-the-badge&logo=github&logoColor=white&labelColor=555555)](https://kuanhaolin.github.io/nevercareu/)

**English** · [繁體中文](README.zh-TW.md)

</div>

A 3D map of the National Central University campus in Taiwan. Pick the school on the map of Taiwan, look over the whole campus from above or walk in with a third-person view, and search for departments and buildings.

This is not an official website.

## Setup

```
npm install
npm run dev
```

## Editing the map

1. Download the source data, which is not included here. Put the OpenStreetMap data in `data/osm/`. For the terrain, run:

   ```
   python3 tools/taiwan/fetch.py
   ```
2. Edit the files in `data/ncu/`.
3. Rebuild the campus map, which writes `public/data/ncu/campus.json`:

   ```
   python3 tools/campus/build.py
   ```

## Data sources

- Map: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
- Positions of roads and buildings: electronic map and aerial photos from the National Land Surveying and Mapping Center, Ministry of the Interior, Taiwan
- Terrain: 20 m DTM from the Ministry of the Interior, Taiwan, and AWS Terrain Tiles
- Sea floor: NOAA NCEI

## License

The code is under the MIT License (see `LICENSE`). The map data comes from OpenStreetMap: `data/osm/`, `data/ncu/` and `public/data/ncu/` are under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/).
