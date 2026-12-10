import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatModelRef,
  isLocalModelRef,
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

test('local model detection follows the provider id', () => {
  assert.equal(isLocalModelRef('lmstudio/qwen/qwen3.6-35b-a3b'), true);
  assert.equal(isLocalModelRef('openai/some-model'), false);
  assert.equal(isLocalModelRef('not-a-reference'), false);
});
