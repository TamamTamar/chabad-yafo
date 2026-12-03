# Hanukkah illustrated light map

The campaign map uses a bespoke SVG coastline, abstract street lines and building shapes, golden flames, and interactive labels. It has a transparent background and no external map requests. The footer explicitly says `מפה מאוירת · המיקומים להמחשה` and retains © OpenStreetMap contributors / ODbL attribution because the source locations were verified against OSM.

True WGS84 coordinates, source feature links, names, addresses, and general-location flags remain unchanged in `client/src/pages/Hanukkah/map/lightingLocations.ts`. Ficus is retained in `pendingLightingMapLocations` with null coordinates until a verified location is supplied. Stable IDs continue to connect the selected point to the donation dialog.

For the illustrated composition, each geographic axis is fitted independently to the map width and height; small explicit presentation offsets separate nearby flames. This intentionally preserves relative orientation rather than geographic scale. These display offsets never overwrite source coordinates. Each marker is one button containing a centered flame, a fixed 4px gap, and its caption. Whole marker boxes are measured after fonts load and checked for collisions; horizontal geographic anchors stay fixed except for boundary clamping, and vertical adjustments preserve relative north/south order. There are no detached captions or leader lines. Selection changes illumination, not marker size or position.

The existing footprint remains 210px on desktop and 145px on mobile. Location details, dedication buttons, and their transitions are outside this map component and unchanged by the illustrated redesign.

The previous exact OSM geometry remains available in `jaffa-geography.json` for future geographic use, with its query, timestamp, attribution, and license metadata. It is no longer rendered by the illustrated map. `scripts/maps/build-jaffa-map.py` can regenerate that derived geographic database from an Overpass export. The geographic data is licensed under ODbL 1.0: https://opendatacommons.org/licenses/odbl/1-0/; attribution: https://www.openstreetmap.org/copyright.
