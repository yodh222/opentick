import test from 'node:test';
import assert from 'node:assert/strict';
import heatmap from '../orderflow/heatmap.js';

test('records only synchronized observations and expires old buckets without filling gaps', () => {
  const history = new heatmap.Heatmap(5, 60);
  const view = { status: 'synchronized', bids: [{ p: 100, s: 5 }], asks: [] };
  history.collect(2500, view);
  history.collect(3000, view);
  history.collect(5000, { status: 'synchronizing' });
  history.collect(10000, view);
  assert.deepEqual(history.samples.map((row) => row.start), [0, 10000]);
  history.prune(65000);
  assert.deepEqual(history.samples.map((row) => row.start), [10000]);
  history.prune(90000);
  assert.deepEqual(history.samples, []);
});
