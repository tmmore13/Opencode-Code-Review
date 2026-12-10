import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { CodeReviewRpc } from '../src/contract.js';
import { defaultPrefs } from '../src/prefs.js';
import { PrefsSchema } from '../src/prefs.js';
import { Schema } from 'effect';
import plugin from '../src/index.js';

const root = process.cwd();

test('the server plugin exports a stable id and setup', () => {
  assert.equal(plugin.id, 'code-review');
  assert.equal(typeof plugin.setup, 'function');
});

test('the RPC contract exposes every method used by the GUI and commands', () => {
  assert.deepEqual(Object.keys(CodeReviewRpc.methods).sort(), [
    'getPrefs',
    'runReview',
    'setPrefs',
    'status',
    'validate',
  ]);
});

test('the RPC contract exposes review progress events', () => {
  assert.deepEqual(Object.keys(CodeReviewRpc.events), ['progress']);
});

test('the shared prefs schema accepts the defaults', () => {
  const decoded = Schema.decodeUnknownSync(PrefsSchema)(defaultPrefs);
  assert.equal(decoded.requirePassingTests, true);
  assert.equal(decoded.reviewDepth, 'standard');
});

test('the built GUI bundle is valid CommonJS', () => {
  const bundle = join(root, 'dist', 'gui-experimental.cjs');
  assert.equal(existsSync(bundle), true);
  execFileSync(process.execPath, ['--check', bundle], { stdio: 'pipe' });
});

test('the built server entry exists', () => {
  assert.equal(existsSync(join(root, 'dist', 'index.js')), true);
});
