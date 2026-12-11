import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatModelRef,
  parseModelRef,
} from '../src/modelProvider.js';

test('model references split only on the first slash', () => {
  const ref = parseModelRef('lmstudio/qwen/qwen3.6-35b-a3b');
  assert.equal(ref.providerID, 'lmstudio');
  assert.equal(ref.modelID, 'qwen/qwen3.6-35b-a3b');
  assert.equal(formatModelRef(ref), 'lmstudio/qwen/qwen3.6-35b-a3b');
});

test('model references do not need to name a known catalog model', () => {
  const ref = parseModelRef('custom-provider/unlisted-model');
  assert.equal(formatModelRef(ref), 'custom-provider/unlisted-model');
});

test('invalid model references report the expected shape without prescribing a model', () => {
  assert.throws(() => parseModelRef('missing-slash'), /Expected "providerID\/modelID"/);
  assert.throws(() => parseModelRef('/missing-provider'), /Expected "providerID\/modelID"/);
  assert.throws(() => parseModelRef('missing-model/'), /Expected "providerID\/modelID"/);
});

