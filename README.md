# Birds of South Korea EOD Checklist

Static webpage for browsing the 2026 South Korea bird checklist joined to local eBird Observation Dataset (EOD) summaries.

The site includes:

- `index.html`: main checklist page
- `species.html`: per-species map and summary page
- `assets/`: CSS and JavaScript
- `data/`: generated checklist and per-species JSON data
- `korea_birds_single.html`: single-file archive version

## Download to a Local Computer

### Option 1: Clone with Git

```bash
git clone https://github.com/subhojit-chakz/korea-birds-eod.git
cd korea-birds-eod
```


### Option 2: Download ZIP from GitHub

1. Open the GitHub repository page.
2. Click `Code`.
3. Click `Download ZIP`.
4. Extract the ZIP file.
5. Open a terminal in the extracted `korea-birds-eod` folder.

## Display the Webpage Locally

Do not open `index.html` directly by double-clicking it. The page loads local JSON files from `data/`, and browsers often block those requests from `file://` URLs.

Instead, start a small local web server from the repository folder.

### Windows PowerShell

```powershell
cd path\to\korea-birds-eod
py -m http.server 8766
```

Then open:

```text
http://127.0.0.1:8766/index.html
```

### macOS or Linux

```bash
cd path/to/korea-birds-eod
python3 -m http.server 8766
```

Then open:

```text
http://127.0.0.1:8766/index.html
```

## What to Share

For normal browsing, share or publish:

```text
index.html
species.html
assets/
data/
```

The `korea_birds_single.html` file is useful as an archive, but it is larger and may load more slowly.


## Adaptive animation of species through the year
Link: https://subhojit-chakz.github.io/korea-birds-eod/eod_adaptive_animation_browser.html

## Species outlier probability calculator
Link: https://subhojit-chakz.github.io/korea-birds-eod/site/outlier.html

### How to use the above link
The above link tries to estimate whether a bird record is likely normal or an outlier based on historical eBird EOD records for South Korea.

Select a species, choose a location and month, then click **Calculate**. You may also enter latitude and longitude; if provided, the page will automatically match the coordinates to the nearest supported Korea location. The result shows estimated normal/outlier probability and the evidence used, including nearest-location fallback when no direct local records exist.



## Notes

- The checklist and species data are stored locally in `data/`.
- Species without EOD records are still displayed, with a message that eBird EOD data is not available.
- The maps use online Leaflet/CARTO map resources, so an internet connection is needed for map tiles.
- GitHub Pages can publish this repository directly from the `main` branch root.
