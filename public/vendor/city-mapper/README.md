# leaflet-city-mapper

The 3D engine behind `3d.html`.

- Author: Raruto
- Source: https://github.com/Raruto/leaflet-city-mapper
- Licence: GPL-3.0, see `LICENSE` in this folder

These files are a built copy kept here so the site has no build step. The full source is at the link above.

## Changes made here (24 December 2026)

Two small edits to `leaflet-city-mapper.js`, in the code that loads GeoJSON:

- It prepares shapes for up to 16 ms per frame instead of 4 ms. On a slow graphics card, 4 ms a frame left the buildings missing for half a minute.
- A layer fires a `built` event once its shapes are on the map, so the page knows when the buildings are up.
