/**
 * "Alle soner" must keep per-zone plans, and a chosen zone must keep its own price.
 * Run: npm run test:zone-plans
 */

import assert from 'node:assert/strict';
import {
  PriceZone,
  catalogZonesForFilter,
  preferZoneSpecificPlans,
} from '../src/lib/electricity';

type Row = {
  id: string;
  supplierName: string;
  planName: string;
  priceZone: PriceZone;
  pricePerKwh: number;
  recommended?: boolean;
};

const kildenFast3: Row[] = [
  { id: '8', supplierName: 'Kilden Kraft', planName: 'Fastpris 3 år', priceZone: PriceZone.NO1, pricePerKwh: 199, recommended: true },
  { id: '9', supplierName: 'Kilden Kraft', planName: 'Fastpris 3 år', priceZone: PriceZone.NO2, pricePerKwh: 219, recommended: true },
  { id: '10', supplierName: 'Kilden Kraft', planName: 'Fastpris 3 år', priceZone: PriceZone.NO3, pricePerKwh: 199 },
  { id: '11', supplierName: 'Kilden Kraft', planName: 'Fastpris 3 år', priceZone: PriceZone.NO4, pricePerKwh: 199 },
  { id: '12', supplierName: 'Kilden Kraft', planName: 'Fastpris 3 år', priceZone: PriceZone.NO5, pricePerKwh: 199, recommended: true },
];

const nationalSpot: Row = {
  id: 'spot',
  supplierName: 'Cheap Energy',
  planName: 'Spotpris',
  priceZone: PriceZone.ALL,
  pricePerKwh: 5.9,
};

const ishavskraft: Row[] = (['NO1', 'NO2', 'NO3', 'NO4', 'NO5'] as PriceZone[]).map((zone) => ({
  id: `ish-${zone}`,
  supplierName: 'Ishavskraft',
  planName: 'Spotpris',
  priceZone: zone,
  pricePerKwh: zone === PriceZone.NO4 ? 4.986 : 5.983,
}));

const northOnly: Row = {
  id: 'north',
  supplierName: 'Nordlys',
  planName: 'Lokal',
  priceZone: PriceZone.NO4,
  pricePerKwh: 42,
};

assert.deepEqual(catalogZonesForFilter(PriceZone.ALL), [
  PriceZone.ALL,
  PriceZone.NO1,
  PriceZone.NO2,
  PriceZone.NO3,
  PriceZone.NO4,
  PriceZone.NO5,
]);
assert.deepEqual(catalogZonesForFilter(PriceZone.NO2), [PriceZone.NO2, PriceZone.ALL]);

const catalog = [...kildenFast3, nationalSpot, ...ishavskraft, northOnly];

const allZones = preferZoneSpecificPlans(catalog, PriceZone.ALL);
const kildenAll = allZones.find((plan) => plan.planName === 'Fastpris 3 år');
assert.equal(kildenAll?.id, '8');
assert.equal(kildenAll?.pricePerKwh, 199);
assert.equal(kildenAll?.recommended, true);
assert.equal(allZones.filter((plan) => plan.planName === 'Fastpris 3 år').length, 1);
assert.equal(allZones.find((plan) => plan.id === 'spot')?.pricePerKwh, 5.9);
assert.equal(allZones.find((plan) => plan.supplierName === 'Ishavskraft')?.pricePerKwh, 5.983);
assert.equal(allZones.find((plan) => plan.id === 'north')?.pricePerKwh, 42);

for (const zone of [PriceZone.NO1, PriceZone.NO2, PriceZone.NO3, PriceZone.NO4, PriceZone.NO5]) {
  const picked = preferZoneSpecificPlans(kildenFast3, zone);
  assert.equal(picked.length, 1);
  assert.equal(picked[0].priceZone, zone);
}

assert.equal(preferZoneSpecificPlans(kildenFast3, PriceZone.NO2)[0].pricePerKwh, 219);
assert.equal(preferZoneSpecificPlans([nationalSpot, ...kildenFast3], PriceZone.NO2).find((p) => p.id === 'spot')?.priceZone, PriceZone.ALL);

const no4OnlyWithNational: Row[] = [
  { ...nationalSpot, supplierName: 'Nordlys', planName: 'Lokal', pricePerKwh: 40 },
  northOnly,
];
assert.equal(preferZoneSpecificPlans(no4OnlyWithNational, PriceZone.ALL)[0].pricePerKwh, 40);
assert.equal(preferZoneSpecificPlans(no4OnlyWithNational, PriceZone.NO4)[0].pricePerKwh, 42);
assert.equal(preferZoneSpecificPlans(no4OnlyWithNational, PriceZone.NO1)[0].pricePerKwh, 40);

console.log('zone plan selection: ok');
