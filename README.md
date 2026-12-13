# London Monorail

A fan-made "what if": a monorail over the streets of London, growing until it covers Zone 1. It starts with Line 1, The 1863 Line, above the route of the world's first underground railway, from Paddington to Liverpool Street.

Live at https://londonmonorail.neocities.org

- `public/index.html`: the map and the lines
- `public/3d.html`: the 3D view (WebGPU, via leaflet-city-mapper)
- `public/data/lines.js`: stations, routes and, once surveyed, building heights

Every push to `main` uploads `public/` to Neocities. The workflow checks the `NEOCITIES_API_KEY` secret belongs to the londonmonorail site before uploading.

Not connected to, or endorsed by, Transport for London. Map data © OpenStreetMap contributors (ODbL). Code under GPL-3.0.
