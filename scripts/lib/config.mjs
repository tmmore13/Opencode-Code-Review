import { resolve } from 'node:path';

const STALE_FILES = new Set(['code-review.js', 'code-review-gui.js']);

function entryPath(entry) {
  if (typeof entry === 'string') return entry;
  if (entry && typeof entry === 'object') {
    if (typeof entry.path === 'string') return entry.path;
    if (typeof entry.package === 'string') return entry.package;
  }
  return undefined;
}

function isStale(entry, configDir) {
  if (entry && typeof entry === 'object' && entry.id === 'code-review') return true;
  const value = entryPath(entry);
  if (!value) return false;
  const absolute = resolve(configDir, value);
  const name = absolute.split(/[\\/]/).pop();
  return Boolean(name && STALE_FILES.has(name));
}

/**
 * Add the plugin directory to OpenCode's `plugins` array without disturbing any
 * other plugin. Legacy V1 file entries for this plugin are removed so the plugin
 * is not loaded twice.
 *
 * The function is pure: it returns a new config and never mutates its input.
 */
export function registerPlugin(config, pluginDir, configDir) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new Error('opencode.json must contain a JSON object');
  }
  const current = config.plugins ?? [];
  if (!Array.isArray(current)) {
    throw new Error('opencode.json "plugins" must be an array');
  }

  const kept = current.filter(entry => !isStale(entry, configDir));
  const already = kept.some(entry => {
    const value = entryPath(entry);
    return typeof value === 'string' && resolve(configDir, value) === resolve(pluginDir);
  });

  const plugins = already ? kept : [...kept, pluginDir];
  const removed = current.length - kept.length;
  const changed = removed > 0 || !already;

  return {
    config: { ...config, plugins },
    changed,
    removed,
    added: !already,
  };
}
