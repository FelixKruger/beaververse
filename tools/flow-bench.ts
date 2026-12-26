// Reproducible five-minute storage budget: ten deterministic paw stamps per second, no browser or disk per stamp.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { plainIsle } from '../shared/isle.ts';
import { EarthField } from '../shared/earth.ts';
const isle = plainIsle(81), e = new EarthField(isle), before = JSON.stringify(isle).length;
for (let i = 0; i < 3000; i++) e.apply(e.paw(i % 3 ? 'dig' : 'pile', Math.sin(i * 0.1) * 15, Math.cos(i * 0.07) * 15, 2));
const after = JSON.stringify({ ...isle, earth: e.earth }).length;
const report = { stamps: 3000, equivalentSecondsAt10Hz: 300, beforeBytes: before, afterBytes: after, growthBytes: after - before, packedDifferenceBytes: e.earth.dig.length };
const out = resolve('artifacts/play/dig-budget.json'); mkdirSync(resolve('artifacts/play'), { recursive: true }); writeFileSync(out, JSON.stringify(report, null, 2)); console.log(out); console.log(JSON.stringify(report));
