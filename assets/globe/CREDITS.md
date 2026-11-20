# The mission globe's map

Made with [Natural Earth](https://www.naturalearthdata.com): free vector and raster map data, in the public domain.

| File | What it holds | From |
|---|---|---|
| `world.json` | The countries and the land at 1:50m, as TopoJSON | Natural Earth's Admin 0 countries, as built by the [world-atlas](https://github.com/topojson/world-atlas) package, 2.0.2 (ISC, Copyright 2013–2019 Michael Bostock), which also joins the seam at the 180th meridian. Only each country's name and shape are kept. |
| `places.json` | 7,342 cities: name, latitude, longitude, people in thousands, and the country's index in `world.json` | Natural Earth's Populated Places at 1:10m, 5.1.2 |

`npm run globe` (`scripts/globe.js`) fetches both and writes these files afresh.

Borders are drawn as Natural Earth draws them, which is by who holds the ground. They take no side in any dispute.
