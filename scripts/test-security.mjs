import assert from 'node:assert/strict';
import { didBiometricUnlockSucceed } from '../src/native/features.js';
import { resolveBackAction } from '../src/native/platform.js';

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL: ${name}\n  -> ${err.message}`);
  }
}

console.log('=== Biometric Unlock Result Checks ===');

test('accepts strict { ok: true } result', () => {
  assert.equal(didBiometricUnlockSucceed({ ok: true }), true);
});

test('rejects cancelled, failed, and in-progress results', () => {
  assert.equal(didBiometricUnlockSucceed({ ok: false, reason: 'cancelled' }), false);
  assert.equal(didBiometricUnlockSucceed({ ok: false, reason: 'authenticationFailed' }), false);
  assert.equal(didBiometricUnlockSucceed({ ok: false, reason: 'in_progress' }), false);
  assert.equal(didBiometricUnlockSucceed({ ok: false }), false);
});

test('rejects malformed and non-object truthy values', () => {
  for (const bad of [{}, { ok: 1 }, { ok: 'true' }, { ok: undefined }, true, false, null, undefined, 'ok']) {
    assert.equal(didBiometricUnlockSucceed(bad), false, `expected ${JSON.stringify(bad)} to be rejected`);
  }
});

console.log('=== Android Back Button Decision Checks ===');

test('lock screen always consumes back over every overlay and state', () => {
  assert.equal(resolveBackAction({ lockScreenVisible: true, appState: 'IDLE' }), 'consume');
  assert.equal(resolveBackAction({
    lockScreenVisible: true,
    privacyOpen: true,
    backupOpen: true,
    duplicateModalOpen: true,
    menuOpen: true,
    customizeOpen: true,
    calendarOpen: true,
    cupboardOpen: true,
    appState: 'WRITING',
  }), 'consume');
  assert.equal(resolveBackAction({ lockScreenVisible: true, appState: 'READING' }), 'consume');
});

test('top overlays close in strict priority order without exiting', () => {
  assert.equal(resolveBackAction({
    privacyOpen: true,
    backupOpen: true,
    duplicateModalOpen: true,
    menuOpen: true,
    customizeOpen: true,
    calendarOpen: true,
    cupboardOpen: true,
    appState: 'WRITING',
  }), 'close-privacy');

  assert.equal(resolveBackAction({
    backupOpen: true,
    duplicateModalOpen: true,
    menuOpen: true,
    customizeOpen: true,
    calendarOpen: true,
    cupboardOpen: true,
    appState: 'IDLE',
  }), 'close-backup');

  assert.equal(resolveBackAction({
    duplicateModalOpen: true,
    menuOpen: true,
    customizeOpen: true,
    calendarOpen: true,
    cupboardOpen: true,
    appState: 'IDLE',
  }), 'cancel-duplicate');

  assert.equal(resolveBackAction({
    menuOpen: true,
    customizeOpen: true,
    calendarOpen: true,
    cupboardOpen: true,
    appState: 'IDLE',
  }), 'close-menu');

  assert.equal(resolveBackAction({
    customizeOpen: true,
    calendarOpen: true,
    cupboardOpen: true,
    appState: 'IDLE',
  }), 'close-customize');

  assert.equal(resolveBackAction({
    calendarOpen: true,
    cupboardOpen: true,
    appState: 'IDLE',
  }), 'close-calendar');
});

test('active 3D flows back out cleanly when no overlay is open', () => {
  assert.equal(resolveBackAction({ appState: 'WRITING' }), 'back-editor');
  assert.equal(resolveBackAction({ appState: 'READING' }), 'back-reader');
  assert.equal(resolveBackAction({ appState: 'IDLE', cupboardOpen: true }), 'close-cupboard');
});

test('in-flight transition states consume back instead of exiting', () => {
  for (const state of ['BOOT', 'SEALING', 'PICKING', 'RETURNING']) {
    assert.equal(resolveBackAction({ appState: state }), 'consume');
    assert.equal(resolveBackAction({ appState: state, cupboardOpen: true }), 'consume');
  }
});

test('idle with no overlay and closed cupboard exits the app', () => {
  assert.equal(resolveBackAction({}), 'exit');
  assert.equal(resolveBackAction({ appState: 'IDLE' }), 'exit');
  assert.equal(resolveBackAction({
    lockScreenVisible: false,
    privacyOpen: false,
    backupOpen: false,
    duplicateModalOpen: false,
    menuOpen: false,
    customizeOpen: false,
    calendarOpen: false,
    cupboardOpen: false,
    appState: 'IDLE',
  }), 'exit');
});

console.log(`\nSecurity tests complete: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
