import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SETTINGS, HARDWARE_ACCEL_STORAGE_KEY, parseSettings } from './settings';

test('settings default hardwareAcceleration to true', () => {
  assert.equal(DEFAULT_SETTINGS.hardwareAcceleration, true);
  assert.equal(HARDWARE_ACCEL_STORAGE_KEY, 'folio-hardware-acceleration');
  assert.equal(parseSettings({}).hardwareAcceleration, true);
  assert.equal(parseSettings(null).hardwareAcceleration, true);
});

test('parseSettings preserves explicit hardwareAcceleration false', () => {
  const parsed = parseSettings({ hardwareAcceleration: false });
  assert.equal(parsed.hardwareAcceleration, false);
});

test('parseSettings ignores invalid hardwareAcceleration types', () => {
  const parsed = parseSettings({ hardwareAcceleration: 'off' });
  assert.equal(parsed.hardwareAcceleration, true);
});
