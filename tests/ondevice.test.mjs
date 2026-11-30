import test from 'node:test';
import assert from 'node:assert/strict';
import { joinSeam, ondeviceSupport } from '../ondevice.mjs';

test('joining overlapping windows drops the repeated words at the seam', () => {
  assert.equal(joinSeam('היום נדבר על התפלגות נורמלית', 'התפלגות נורמלית וסטיית תקן'), 'היום נדבר על התפלגות נורמלית וסטיית תקן');
  assert.equal(joinSeam('סוף המשפט.', 'משפט חדש'), 'סוף המשפט. משפט חדש');
  assert.equal(joinSeam('שלום עולם', 'עולם, ומה נשמע'), 'שלום עולם ומה נשמע');
});
test('support check is false outside a browser', () => { assert.equal(ondeviceSupport(), false); });
