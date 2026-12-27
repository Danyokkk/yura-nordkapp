import { test } from 'node:test';
import assert from 'node:assert/strict';
import { refOf, roadName } from '../src/data/around.ts';
import { nameOf } from '../src/data/names.ts';

/** as the map tiles write it */
const name = (p: Record<string, string>): string => roadName(refOf(p));
const FI = 'FI:national', EU = 'e-road';

test('road number: in Finland the European one goes first', () => {
  assert.equal(name({ ref: '4', route_1_network: FI, route_1_ref: '4', route_2_network: EU, route_2_ref: 'E 75' }), 'E\u00a075');
  assert.equal(name({ ref: '21', route_1_network: FI, route_1_ref: '21', route_2_network: EU, route_2_ref: 'E 08' }), 'E\u00a08');
  assert.equal(name({ ref: '4;92', route_1_network: FI, route_1_ref: '4', route_2_network: EU, route_2_ref: 'E 75', route_3_network: 'fi:trunk', route_3_ref: '92' }), 'E\u00a075');
});
test('road number: what the map writes as E stays, slip roads belong to their road', () => {
  assert.equal(name({ ref: 'E 4', route_1_network: EU, route_1_ref: 'E 4' }), 'E\u00a04');
  assert.equal(name({ ref: 'E 4;E 10', route_1_network: EU, route_1_ref: 'E 10', route_2_network: EU, route_2_ref: 'E 4' }), 'E\u00a04');
  assert.equal(name({ ref: 'E 4.15' }), 'E\u00a04'); assert.equal(name({ ref: 'E 69' }), 'E\u00a069');
});
test('road number: a road without a European number keeps its own', () => {
  assert.equal(name({ ref: '92', route_1_network: 'fi:trunk', route_1_ref: '92' }), '92'); assert.equal(name({ ref: '970' }), '970');
});
test('place name: one name, Ukrainian if there is one', () => {
  const at = (latin: string, no?: string, uk?: string): string => nameOf({ name: latin, 'name:latin': latin, ...(no ? { 'name:no': no } : {}), ...(uk ? { 'name:uk': uk } : {}) })[0];
  assert.equal(at('Leaibevuotna - Olderfjord - Leipovuono', 'Olderfjord'), 'Ольдерфьорд'); assert.equal(at('Deanušaldi - Tana bru', 'Tana bru'), 'Тана-Бру');
  assert.equal(at('Kárášjohka - Karasjok'), 'Карасйок'); assert.equal(at('Unjárga - Nesseby', 'Nesseby'), 'Nesseby'); assert.equal(at('Sodankylä'), 'Соданкюля');
  assert.equal(at('Ylitornio', 'Övertorneå', 'Уліторніо'), 'Уліторніо'); assert.equal(at('Småbyn', 'Småbyn'), 'Småbyn');
});
