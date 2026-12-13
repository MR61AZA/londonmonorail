# London Monorail

A fan-made "what if": a monorail over the streets of London, growing until it covers Zone 1. It starts with Line 1, The 1863 Line, above the route of the world's first underground railway, from Paddington to Liverpool Street.

Live at https://londonmonorail.neocities.org

![London Monorail share image](docs/share-image.png)

- `public/index.html`: the map and the lines
- `public/3d.html`: the 3D view (WebGPU, via leaflet-city-mapper)
- `public/data/lines.js`: stations, routes and, once surveyed, building heights
- `public/data/history.js`: the "From the Underground's history" boxes on each line card (written by hand)

## Brand

Retro space age, rooted in the Barbican: the 1960s "city of tomorrow" where the City of London's raised walkways actually got built.

- **Mark:** a cream 1960s-style monorail on its beam, passing a Barbican tower against a striped sunset (`public/brand/mark.svg`, with `mark-small.svg` for tiny sizes). Original artwork, nothing like the TfL roundel.
- **Hero:** `public/brand/scene.svg`, the three Barbican towers and the arched terrace blocks at dusk, with the highwalk, the lake and a monorail gliding past (it stays still for people who turn off motion).
- **Type:** Unbounded for headings, Space Mono for labels, the system font for body text. Both fonts are under the SIL Open Font Licence and served from `public/fonts/`.
- **Colours:** night `#141a33`, dusk `#2b2460`, sunset orange `#ff6b35`, mustard `#ffc43d`, cream `#f4efe4`, concrete `#b8b0a2`. Lines keep their own colours.
- **Icons:** `apple-touch-icon.png` for the iPhone home screen, `favicon.ico` and `favicon-32.png` for browsers, `og-image.png` for link previews.
- **Contact:** allaboard@londonmonorail.co.uk

<img src="docs/phone.png" width="300" alt="The site on a phone">

Every push to `main` uploads `public/` to Neocities. The workflow checks the `NEOCITIES_API_KEY` secret belongs to the londonmonorail site before uploading.

Not connected to, or endorsed by, Transport for London. Map data © OpenStreetMap contributors (ODbL). Code under GPL-3.0.
