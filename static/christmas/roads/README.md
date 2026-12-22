# Public Florida road data

OpenStreetMap contributors, via the Geofabrik Florida extract. Database licensed
under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
[Attribution and source](https://www.openstreetmap.org/copyright).

These are mission-independent public road/water tiles, not personal itineraries.
They contain only source OSM node identifiers, named roads, geometry, direction
and supported turn restrictions. No mission pins, home coordinates, story text,
credentials or personal media are included.

`provenance.json` records source, coverage and the 4096-metre tile grid. Coordinates
are east/south metres from its documented origin. Whole edges retain their source
identities and shared endpoints across tiles. Water areas may occur in multiple
tiles; the runtime deduplicates them. Unsupported via-way restrictions remain a
source-data limitation; this game is not a real-world navigation service.

Reconstruction: optional local-development `osmium==4.4.0`, then
`python tools/extract_florida_roads.py` and
`python tools/tile_public_roads.py .private/ch09/public-road-source static/christmas/roads`.
The intermediate downloaded extract stays ignored. Public download:
https://download.geofabrik.de/north-america/us/florida-latest.osm.pbf

Private chapter descriptors choose tiles and add access-point overlays at runtime.
Never place those descriptors or generated access nodes in this directory.
