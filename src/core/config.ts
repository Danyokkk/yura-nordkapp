// Challenge settings. Every number here matches the original site: change it in one place only.
export const PULL_KEY = '08up5m0tv8gtwt92'; // public rtirl pull key: gives the location even when the stream is offline
export const TWITCH = 'bilyiiii';
export const TWITCH_ID = '596550378'; // the number of the channel, 7TV asks for it
export const NAME = 'Юра Білий';

export const START = Date.parse('2026-12-17T14:00:00+02:00');
export const DEAD = Date.parse('2026-12-31T23:59:59+02:00');
export const TOTAL = 4782; // whole route by road, km (OSRM, 23.12.2026)

export const CP_KM = 10; // closer than this to a city point: the city counts as passed
export const V_MAX = 150; // km/h; anything faster is a GPS jump
export const STALE_MS = 2 * 60e3; // an older point is no longer "live"
export const SPEED_STALE_MS = 60e3; // no points for this long: the last speed is no longer current
export const SPEED_MS = 30e3; // speed is measured over this window
export const CAR_KMH = 12; // faster means he is in a car
export const CAR_HOLD_MS = 60e3; // still "in a car" this long after driving (traffic lights)
export const IDLE_MS = 3 * 60e3; // no points for this long: he is standing
export const MIN_DAYS = 0.2; // first hours: average pace uses at least 0.2 day

export const REROUTE_KM = 0.5; // further from the planned road: rebuild it
export const REROUTE_MS = 60e3; // but not more often than this
export const ROAD_STEP = 0.15; // km between stored road vertices
export const ROAD_BEND = 0.003; // km: where a road bends, more of them are kept, so that the line stays on the road
export const ROAD_WINDOW = 6000; // how many nearest road segments to check
export const ROAD_JUMP = 5; // km: jumped further than this, request the whole route again

export const TEMP_KM = 2;
export const TEMP_MS = 5 * 60e3;
export const TEMP_OLD_MS = 30 * 60e3; // older weather is never shown as current
export const PLAY_MS = 30e3; // replay: the whole recording plays in this time at 1x
export const PULL_MS = 5 * 60e3; // how often the open page asks the server for new track points
export const TRACK_STEP = 0.1; // km between stored track points

export const OSRM = 'https://router.project-osrm.org/route/v1/driving/';
export const TILES = 'https://tiles.openfreemap.org/planet'; // names the current address of the vector tiles
export const WEATHER = 'https://api.open-meteo.com/v1/forecast';
export const UPTIME = `https://decapi.me/twitch/uptime/${TWITCH}`;
export const VIEWERS = `https://decapi.me/twitch/viewercount/${TWITCH}`;
/** the steel globe on the cliff of Nordkapp, the end of the way: OpenStreetMap, node 420351312 */
export const GLOBE: [number, number] = [71.1710095, 25.7830713];
