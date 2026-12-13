# London Monorail

A fan-made "what if": a monorail over the streets of London, growing until it covers Zone 1. It starts with Line 1, The 1863 Line, above the route of the world's first underground railway, from Paddington to Liverpool Street.

Live at https://londonmonorail.neocities.org

![London Monorail share image](docs/share-image.png)

- `public/index.html`: the map and the lines
- `public/3d.html`: the 3D view (WebGPU, via leaflet-city-mapper)
- `public/data/lines.js`: stations, routes and, once surveyed, building heights

## Brand

- **Mark:** a yellow monorail on its beam and pylon over a London skyline (`public/brand/mark.svg`). Original artwork, deliberately nothing like the TfL roundel.
- **Wordmark:** "London **Monorail**" in Fraunces ExtraBold, with Monorail in signal yellow on navy, or underlined in yellow on light backgrounds.
- **Colours:** navy `#0f1b3d`, signal yellow `#ffd23f`, paper `#f6f4ef`. Lines have their own colours.
- **Type:** Fraunces for headings (SIL Open Font Licence, served from `public/fonts/`), the system font for body text.
- **Icons:** `apple-touch-icon.png` for the iPhone home screen, `favicon.ico` and `favicon-32.png` for browsers, `og-image.png` for link previews.
- **Contact:** allaboard@londonmonorail.co.uk

<img src="docs/phone.png" width="300" alt="The site on a phone">

Every push to `main` uploads `public/` to Neocities. The workflow checks the `NEOCITIES_API_KEY` secret belongs to the londonmonorail site before uploading.

Not connected to, or endorsed by, Transport for London. Map data © OpenStreetMap contributors (ODbL). Code under GPL-3.0.
