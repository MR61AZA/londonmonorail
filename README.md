# London Monorail

A fan-made "what if": a monorail over the streets of London, growing until it covers Zone 1. Lines so far: Line 1, The 1863 Line (Paddington to Liverpool Street, above the first underground railway); Line 2, The 1868 Line (Westminster to Tower Hill along the Thames); Line 3, The Highwalk Line (Blackfriars to Old Street via the Barbican); Line 4, The 1840 Line (Tower Hill to Canary Wharf, beside the old London and Blackwall Railway); and Line 5, The 1884 Line (Paddington to Westminster via Kensington and Victoria), which with Line 1 now running on to Aldgate and Tower Hill closes the circle.

Live at https://londonmonorail.neocities.org

![London Monorail share image](docs/share-image.png)

- `public/index.html`: the map and the lines
- `public/3d.html`: the 3D view (WebGPU, via leaflet-city-mapper)
- `public/data/lines.js`: stations, routes and, once surveyed, building heights
- `public/data/history.js`: the "From the Underground's history" boxes on each line card (written by hand)

## Brand

Victorian engineering meets the 1960s city of tomorrow: brass, rivets and steam over the Barbican.

- **Mark:** a brass monorail with a copper funnel and portholes on a riveted iron beam, passing a Barbican tower against a striped sunset (`public/brand/mark.svg`, with `mark-small.svg` for tiny sizes). Original artwork, nothing like the TfL roundel.
- **Hero:** `public/brand/scene.svg`, the Barbican towers and arched terraces at dusk, with an iron lattice girder, a steaming brass train and an airship drifting past. Everything stays still for people who turn off motion.
- **Type:** Cinzel (engraved capitals) for headings and the wordmark, EB Garamond for everything else. Both are under the SIL Open Font Licence and served from `public/fonts/`.
- **Colours:** night `#171a2b`, soot `#1f1b1a`, parchment `#e9dcbf`, ink `#2a2118`, brass `#c9a24a`, copper `#9a4f22`. Lines keep their own colours.
- **Details:** paper grain, riveted brass rails, a brass bezel round the map, pressure gauges for the clearance figures, and history boxes styled like old tickets.
- **Icons:** `apple-touch-icon.png` for the iPhone home screen, `favicon.ico` and `favicon-32.png` for browsers, `og-image.png` for link previews.
- **Contact:** allaboard@londonmonorail.co.uk

<img src="docs/phone.png" width="300" alt="The site on a phone">

Every push to `main` uploads `public/` to Neocities. The workflow checks the `NEOCITIES_API_KEY` secret belongs to the londonmonorail site before uploading.

Not connected to, or endorsed by, Transport for London. Map data © OpenStreetMap contributors (ODbL). Code under GPL-3.0.
