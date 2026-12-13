# London Monorail

A fan-made "what if": a monorail over the streets of London, growing until it covers Zone 1. Lines so far: Line 1, The 1863 Line (Paddington to Liverpool Street, above the first underground railway); Line 2, The 1868 Line (Westminster to Tower Hill along the Thames); Line 3, The Highwalk Line (Blackfriars to Old Street via the Barbican); Line 4, The 1840 Line (Tower Hill to Canary Wharf, beside the old London and Blackwall Railway, shown as withdrawn in 1985 in favour of the DLR, and left out of the 3D view); and Line 5, The 1884 Line (Paddington to Westminster via Kensington and Victoria), which with Line 1 now running on to Aldgate and Tower Hill closes the circle.

Live at https://londonmonorail.co.uk

![London Monorail share image](docs/share-image.png)

- `public/index.html`: the map and the lines
- `public/3d.html`: the 3D view (WebGPU, via leaflet-city-mapper)
- `public/news.html`: News from the line, archive photographs 1973 to 2000 (pictures in `public/news/`, painted with Google Gemini)
- `public/gallery.html`: artists' impressions at Buckingham Palace, Westminster, the Tower and Tower Bridge, and London in 2026 as imagined in 1964 (pictures in `public/gallery/`, painted with Google Gemini)
- `public/ages/`: the website through the ages, as working pages: Prestel viewdata (1979, drawn on a canvas in real teletext block graphics), a 1996 home page and a 2004 one
- `public/data/lines.js`: stations, routes and, once surveyed, building heights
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

Hosted on Cloudflare Pages, connected to this repo: every push to `main` publishes `public/` (no build step). The old londonmonorail.neocities.org address forwards visitors to the new domain.

## Credits

- 3D view built with [leaflet-city-mapper](https://github.com/Raruto/leaflet-city-mapper) by Raruto, GPL-3.0. A copy is kept in `public/vendor/city-mapper/` with its licence.
- Maps drawn with [Leaflet](https://leafletjs.com) by Vladimir Agafonkin and contributors, BSD-2-Clause. A copy is kept in `public/vendor/leaflet/` with its licence.
- Map data and building heights © OpenStreetMap contributors (ODbL).
- Fonts: Archivo, IBM Plex Mono, Courier Prime, Jost, EB Garamond and VT323, all under the SIL Open Font Licence (licence texts in `public/fonts/`).

Not connected to, or endorsed by, Transport for London. Map data © OpenStreetMap contributors (ODbL). Code under GPL-3.0.
