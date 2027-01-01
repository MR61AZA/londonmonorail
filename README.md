# London Monorail

A fan-made "what if": a monorail over the streets of London, growing until it covers Zone 1. Lines so far: Line 1, The 1863 Line (Paddington to Liverpool Street, above the first underground railway); Line 2, The 1868 Line (Westminster to Tower Hill along the Thames); Line 3, The Highwalk Line (Blackfriars to Old Street via the Barbican); Line 4, The 1840 Line (Tower Hill to Canary Wharf, beside the old London and Blackwall Railway, shown as withdrawn in 1985 in favour of the DLR, and left out of the 3D view); and Line 5, The 1884 Line (Paddington to Westminster via Kensington and Victoria), which with Line 1 now running on to Aldgate and Tower Hill closes the circle.

Live at https://londonmonorail.co.uk

![London Monorail share image](docs/share-image.png)

- `public/index.html`: the home page, in five parts: the hook (Buckingham Palace), a short taster of the map, the story (1964, then the record year by year from 1960 to today; `/#record` jumps to the timeline), the four archive collections, and the poster series
- `public/story.html`: the old address of the story, which sends visitors on to the same place on the home page
- `public/3d.html`: the 3D view (WebGPU, via leaflet-city-mapper). Without WebGPU it draws the same lines on a flat Leaflet map, so rides and stations still work (`?flat` forces this). Takes `?ride=l6` (or `l6-r` the other way), `?line=l6`, `?station=bar` and `?tour`. Rides show a journey panel: next stop, progress, the Board's note at each station, pause and resume. Fly round circles one line like a drone, on a camera path worked out from the line's shape and the screen; for visitors who ask for less motion it steps through eight still views instead
- `public/3d-buildings.js` and `public/3d-buildings-worker.js`: the buildings on that map, drawn by its WebGPU engine: those beside the lines, the landmarks, and the rest of zones 1 and 2, fetched as the visitor moves about. Real (photographed roofs and drawn walls), plain or off. They use the same data and look as the 3D Underground below, so a change to the walls or the photograph there needs making here too
- `public/map.html`: Map & Lines. The map is `3d.html?embed` in a frame (it passes on `?ride`, `?line` and `?station`), with the nine lines below it, one card each, built in the browser from `data/lines.js` and `data/history.js`; the short "serves" lines are written by hand in the page
- `public/lines.html`: the old address of the lines, which sends visitors on to `/map`
- `public/archive.html`: the archive, in four collections (A the original proposal, B the golden years, C the digital years, D posters and illustrations). Records are numbered by year, for example Archive record 1973/001, and the same numbers appear on the news page
- `public/news.html`: News from the line, archive photographs 1973 to 2000 (pictures in `public/news/`, painted with Google Gemini)
- `public/gallery.html`: artists' impressions at Buckingham Palace, Westminster, the Tower and Tower Bridge, and London in 2026 as imagined in 1964 (pictures in `public/gallery/`, painted with Google Gemini)
- `public/ages/`: the website through the ages, as working pages: Prestel viewdata (1979, drawn on a canvas in real teletext block graphics), a 1996 home page and a 2004 one
- `public/masthead.css`: the shared top of every main page (masthead with issue stamps, double rule, main bar with the 3D! burst, and the monorail on its beam above the page title)
- `functions/api/views.js`: the unique view counter in the footer of the main pages, a Cloudflare Pages Function called by `masthead.js`. It keeps one salted code per visitor (made from their internet address and browser name) in a D1 database, and never the address, the time or the page. `wrangler.toml` names the databases, one for the live site and one for previews; `tools/views.sql` sets one up
- `public/underground.html` and `public/underground.js`: the real London Underground in 3D, every line and station at its depth. A hidden page: the only way in is five quick taps on Barbican's roundel on the Map & Lines map. It is not in the sitemap, marked noindex. The streets are OpenStreetMap tiles laid over the hills, finer where you look closer. Drawn with WebGL, so it reaches more phones than the 3D map; without WebGL (or with `?flat`) it draws the same network on a flat Leaflet map. Fly round makes one slow turn about each of six places on the monorail posters (Buckingham Palace, Westminster, the Barbican, Tower Bridge, St Paul's, St Pancras and King's Cross), at true depth, starting from roughly where the poster's artist stood; for visitors who ask for less motion it steps through eight still views
- `public/scalford.html` and `public/scalford/`: the real railways that once ran around Scalford, Leicestershire, on a live map (Leaflet) with Esri's satellite photos or OpenStreetMap, the narrow gauge quarry lines, drawn maps and a PDF to print. Nothing to do with the monorail: a page on its own, not linked from the site, not in the sitemap, marked noindex. The satellite photos are fetched by the visitor's own browser and never stored here. The photographs are from Geograph, CC BY-SA 2.0: keep the credit under each one. Routes are OpenStreetMap's, via Overture Maps
- `public/underground-landmarks.js` and `public/data/landmarks3d.js`: those six places and the towers at Canary Wharf in detail, with their towers, domes and spires, for that page only. Rebuild with `tools/landmarks3d.py`, which also holds the few pieces added by hand and their sources
- `public/underground-photo.js` and `public/underground-walls.js`: the Real look of the buildings on that page. The roofs (and the ground, if asked for under Buildings) are Esri's World Imagery, fetched by the visitor's own browser and never stored here. The walls are drawn: brick, stone, plaster, glass or concrete, with made-up windows. If the photograph cannot be had, the roofs are a plain grey
- `public/data/facades.js`: what each building is faced with, recorded in OpenStreetMap for about one in six and guessed for the rest. Rebuild with `tools/facades.py` whenever `buildings.js` or `landmarks3d.js` is rebuilt, because it goes by their order
- `public/underground-blocks.js` and `public/data/blocks/`: the other 250,000 buildings in zones 1 and 2, in 284 small files fetched as the visitor moves about. Rebuild with `tools/zones.py`, last of the three
- `public/underground-live.js`: works out where the trains on that page are from TfL's live arrival predictions (Unified API, asked every 30 seconds by the visitor's own browser, no key). Off until asked for under Lines, or with `?trains=on`
- `public/data/tube.js`: the track, levels, ground, river and parks for that page. Rebuild with `tools/tube3d.py`, which reads TfL's station levels from `data-src/tfl-station-levels.csv` (FOI-0493-2223)
- `public/data/lines.js`: stations, routes and, once surveyed, building heights
- `public/data/underground.js`: the real Underground stations shown on the map, from OpenStreetMap. Rebuild with `tools/underground.py`
- `public/data/landmarks.js`: the landmarks named on the map, edited by hand
- `public/data/history.js`: the "From the Underground's history" boxes on each line card (written by hand)
- `public/report-1964.pdf`: the printable Report No. 1, typewritten. Rebuild with `tools/report.py` (needs reportlab and the site fonts as TTF)

## Brand

The site is styled as the report London never published: "Report No. 1" of the London Monorail Board (a made-up body), setting out proposals for 1964 to 1990, in the spirit of the Barbican highwalks and the City's pedway scheme.

- **Look:** a pale blue government report cover, numbered sections, Plate 1 for the map, a clearance table on each route, typewritten appendix notes from the Underground's history, and red "received" stamps.
- **Logo:** `public/brand/logo.svg` (drawn by `tools/brand.py`), a one-ink line drawing of a tower and the monorail on its viaduct, beside LONDON MONORAIL in spaced Futura-style capitals (Jost). Original artwork, nothing like the TfL roundel.
- **Hero:** `public/brand/scene.svg`, a two-colour drawing of the Barbican towers and terraces with the monorail gliding past (it stays still for people who turn off motion).
- **Type:** Archivo (variable, condensed for headings) for text, IBM Plex Mono for labels, Courier Prime for typewritten notes. All under the SIL Open Font Licence and served from `public/fonts/`.
- **Pictures:** `public/brand/plate-042.jpg` and `archive-0*.jpg`, painted with Google Gemini from a mock-up the site now follows.
- **Colours:** cover blue `#d6e4ee`, paper `#f7f5ee`, ink `#1d2b44`, stamp red `#b3261e`. Lines keep their own colours.
- **Icons:** `apple-touch-icon.png` for the iPhone home screen, `favicon.ico` and `favicon-32.png` for browsers, `og-image.png` for link previews.
- **Contact:** info@londonmonorail.co.uk

<img src="docs/phone.png" width="300" alt="The site on a phone">

Hosted on Cloudflare Pages, connected to this repo: every push to `main` publishes `public/` and `functions/` (no build step). The Pages settings are in `wrangler.toml`. The old londonmonorail.neocities.org address forwards visitors to the new domain.

## Credits

- 3D view built with [leaflet-city-mapper](https://github.com/Raruto/leaflet-city-mapper) by Raruto, GPL-3.0. A copy is kept in `public/vendor/city-mapper/` with its licence.
- Roofs on the 3D map are cut into triangles with [earcut](https://github.com/mapbox/earcut) by Mapbox, ISC. A copy is kept in `public/vendor/earcut/` with its licence.
- Maps drawn with [Leaflet](https://leafletjs.com) by Vladimir Agafonkin and contributors, BSD-2-Clause. A copy is kept in `public/vendor/leaflet/` with its licence.
- The photograph from the air on the 3D map and the 3D Underground is [Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9) (Esri, Vantor, Earthstar Geographics and the GIS User Community). It is not openly licensed. The idea of laying it over the roofs is from Raruto's [leaflet-city-mapper](https://github.com/Raruto/leaflet-city-mapper) (GPL-3.0); none of its code or data is used.
- The 3D Underground is drawn with [three.js](https://threejs.org), MIT. A copy is kept in `public/vendor/three/` with its licence. Station levels are from Transport for London's answer to FOI-0493-2223, and ground heights from [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/).
- Map data and building heights © OpenStreetMap contributors (ODbL).
- Fonts: Archivo, IBM Plex Mono, Courier Prime, Jost, EB Garamond and VT323, all under the SIL Open Font Licence (licence texts in `public/fonts/`).

Not connected to, or endorsed by, Transport for London. Map data © OpenStreetMap contributors (ODbL). Code under GPL-3.0.
