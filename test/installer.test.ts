import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { registerPlugin } from '../scripts/lib/config.mjs';

const configDir = '/home/user/.config/opencode';
const pluginDir = join(configDir, 'plugins', 'code-review');

test('registers the plugin directory and keeps unrelated plugins', () => {
  const input = {
    $schema: 'https://opencode.ai/config.json',
    plugins: ['some-other-plugin', join(configDir, 'plugins', 'code-review.js')],
  };
  const result = registerPlugin(input, pluginDir, configDir);
  assert.equal(result.changed, true);
  assert.equal(result.removed, 1);
  assert.deepEqual(result.config.plugins, ['some-other-plugin', pluginDir]);
  assert.deepEqual(input.plugins, ['some-other-plugin', join(configDir, 'plugins', 'code-review.js')]);
});

test('removes legacy object registrations for this plugin', () => {
  const result = registerPlugin(
    {
      plugins: [
        { id: 'code-review', path: '/old/code-review.js' },
        { id: 'other', path: '/other/plugin' },
      ],
    },
    pluginDir,
    configDir,
  );
  assert.deepEqual(result.config.plugins, [{ id: 'other', path: '/other/plugin' }, pluginDir]);
});

test('does not add a duplicate when the directory is already registered', () => {
  const result = registerPlugin({ plugins: [pluginDir] }, pluginDir, configDir);
  assert.equal(result.changed, false);
  assert.equal(result.added, false);
  assert.deepEqual(result.config.plugins, [pluginDir]);
});

test('rejects a non-array plugins field instead of overwriting it', () => {
  assert.throws(() => registerPlugin({ plugins: { bad: true } }, pluginDir, configDir), /must be an array/);
});

test('creates the plugins array when it is absent', () => {
  const result = registerPlugin({}, pluginDir, configDir);
  assert.deepEqual(result.config.plugins, [pluginDir]);
});
