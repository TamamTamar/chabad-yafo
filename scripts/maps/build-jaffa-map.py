"""Build local map geometry from an Overpass JSON export (no runtime requests).
Query and bounds are recorded in the generated file's metadata.
Usage: python3 scripts/maps/build-jaffa-map.py /tmp/jaffa-osm-source.json
"""
import json
import pathlib
import sys

source = json.loads(pathlib.Path(sys.argv[1]).read_text())
ways = source['elements']
coasts = [w for w in ways if w['tags'].get('natural') == 'coastline' and w['nodes'][0] != w['nodes'][-1]]
chain = coasts.pop(0)
nodes, geometry = chain['nodes'][:], chain['geometry'][:]
while coasts:
    for i, way in enumerate(coasts):
        if nodes[-1] == way['nodes'][0]:
            nodes += way['nodes'][1:]
            geometry += way['geometry'][1:]
            coasts.pop(i)
            break
        if way['nodes'][-1] == nodes[0]:
            nodes = way['nodes'][:-1] + nodes
            geometry = way['geometry'][:-1] + geometry
            coasts.pop(i)
            break
    else:
        raise ValueError('Disconnected mainland coastline; inspect the source export')
if geometry[0]['lat'] < geometry[-1]['lat']:
    geometry.reverse()

def coordinates(geom):
    return [[p['lon'], p['lat']] for p in geom]

major = {'primary', 'secondary', 'tertiary'}
minor = {'pedestrian', 'unclassified'}
data = {
    'metadata': {
        'source': 'OpenStreetMap via Overpass API',
        'attribution': '© OpenStreetMap contributors',
        'license': 'https://opendatacommons.org/licenses/odbl/1-0/',
        'copyright': 'https://www.openstreetmap.org/copyright',
        'osmTimestamp': source.get('osm3s', {}).get('timestamp_osm_base'),
        'query': '[out:json][timeout:45];(way["natural"="coastline"](32.032,34.735,32.068,34.784);way["highway"~"^(primary|secondary|tertiary|residential|pedestrian|unclassified)$"](32.038,34.742,32.062,34.779);way["leisure"="park"](32.038,34.742,32.062,34.779););out geom;',
    },
    'coastline': coordinates(geometry),
    'islands': [coordinates(w['geometry']) for w in ways if w['tags'].get('natural') == 'coastline' and w['nodes'][0] == w['nodes'][-1]],
    'majorStreets': [{'id': w['id'], 'coordinates': coordinates(w['geometry'])} for w in ways if w['tags'].get('highway') in major],
    'streets': [{'id': w['id'], 'coordinates': coordinates(w['geometry'])} for w in ways if w['tags'].get('highway') in minor],
    'parks': [coordinates(w['geometry']) for w in ways if w['tags'].get('leisure') == 'park' and w['nodes'][0] == w['nodes'][-1]],
}
output = pathlib.Path(__file__).resolve().parents[2] / 'client/src/pages/Hanukkah/map/jaffa-geography.json'
output.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
print(f'{output}: {output.stat().st_size} bytes; {len(data["majorStreets"])} main street segments')
