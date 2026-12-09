import test from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultSettings,
  mergeSettings,
  isLocalProvider,
} from '../src/settings.js';
import { defaultPrefs, prefsToSettings, settingsToPrefs } from '../src/prefs.js';

test('mergeSettings restores omitted quality gates', () => {
  const merged = mergeSettings({ qualityGates: { blockCriticalFindings: false } });
  assert.equal(merged.qualityGates.blockCriticalFindings, false);
  assert.equal(merged.qualityGates.requirePassingTests, defaultSettings.qualityGates.requirePassingTests);
  assert.equal(merged.qualityGates.requireSuccessfulBuild, true);
  assert.equal(merged.qualityGates.requireSecurityScan, true);
});

test('mergeSettings handles malformed values', () => {
  const merged = mergeSettings({
    enabled: 'yes',
    reviewDepth: 'nonsense',
    maximumRepairAttempts: 99,
    qualityGates: null,
    models: [],
  } as unknown);
  assert.equal(merged.enabled, false);
  assert.equal(merged.reviewDepth, 'standard');
  assert.equal(merged.maximumRepairAttempts, 10);
  assert.equal(merged.qualityGates.requirePassingTests, true);
  assert.equal(merged.models.reviewer, null);
});

test('prefs round-trip preserves every gate', () => {
  const settings = prefsToSettings({ ...defaultPrefs, reviewerModel: 'ollama/qwen2.5-coder' });
  assert.equal(settings.models.reviewer, 'ollama/qwen2.5-coder');
  assert.deepEqual(settings.qualityGates, defaultSettings.qualityGates);
  const prefs = settingsToPrefs(settings);
  assert.equal(prefs.reviewerModel, 'ollama/qwen2.5-coder');
  assert.equal(prefs.requireSecurityScan, true);
});

test('empty reviewer model falls back to inherit', () => {
  const settings = prefsToSettings({ ...defaultPrefs, reviewerModel: '' });
  assert.equal(settings.models.reviewer, null);
  const prefs = settingsToPrefs(settings);
  assert.equal(prefs.reviewerModel, undefined);
});

test('local provider detection is case-insensitive and conservative', () => {
  assert.equal(isLocalProvider('OLLAMA'), true);
  assert.equal(isLocalProvider('lm-studio'), true);
  assert.equal(isLocalProvider('openai'), false);
});
