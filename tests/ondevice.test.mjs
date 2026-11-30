import test from 'node:test';
import assert from 'node:assert/strict';
import { joinSeam, ondeviceSupport, collapseRepeats } from '../ondevice.mjs';

test('joining overlapping windows drops the repeated words at the seam', () => {
  assert.equal(joinSeam('היום נדבר על התפלגות נורמלית', 'התפלגות נורמלית וסטיית תקן'), 'היום נדבר על התפלגות נורמלית וסטיית תקן');
  assert.equal(joinSeam('סוף המשפט.', 'משפט חדש'), 'סוף המשפט. משפט חדש');
  assert.equal(joinSeam('שלום עולם', 'עולם, ומה נשמע'), 'שלום עולם ומה נשמע');
});
test('support check is false outside a browser', () => { assert.equal(ondeviceSupport(), false); });
test('a stuck repetition is cut down', () => {
  assert.equal(collapseRepeats('שלום. טוב, טוב, טוב, טוב, טוב, טוב,'), 'שלום. טוב, טוב, טוב,');
  assert.equal(collapseRepeats('אני הולך הביתה'), 'אני הולך הביתה');
  assert.equal(collapseRepeats('כן לא כן לא כן לא כן לא כן לא'), 'כן לא כן לא כן לא');
});
