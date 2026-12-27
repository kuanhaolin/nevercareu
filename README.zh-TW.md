<div align="center">

# nevercareu

[![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-OPEN-4f86f7?style=for-the-badge&logo=github&logoColor=white&labelColor=555555)](https://kuanhaolin.github.io/nevercareu/)

[English](README.md) · **繁體中文**

</div>

這是一個中央大學校園 3D 地圖網站。從台灣地圖點進學校，可以俯瞰整個校園，也可以用第三視角走進去，搜尋系所和大樓在哪裡。

本網站非官方網站。

## 設定

```
npm install
npm run dev
```

## 改地圖

1. 下載原始資料（沒有附在這裡）。OpenStreetMap 的資料放到 `data/osm/`，地形執行：

   ```
   python3 tools/taiwan/fetch.py
   ```
2. 修改 `data/ncu/` 裡的檔案。
3. 重做校園地圖，會產生 `public/data/ncu/campus.json`：

   ```
   python3 tools/campus/build.py
   ```

## 資料來源

- 地圖：© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
- 道路和房屋位置：內政部國土測繪中心電子地圖、空拍圖
- 地形：內政部 20 公尺網格 DTM、AWS Terrain Tiles
- 海底地形：NOAA NCEI

## 授權

程式碼採 MIT（見 `LICENSE`）。地圖資料來自 OpenStreetMap，`data/osm/`、`data/ncu/` 和 `public/data/ncu/` 採 [ODbL](https://opendatacommons.org/licenses/odbl/1-0/)。
