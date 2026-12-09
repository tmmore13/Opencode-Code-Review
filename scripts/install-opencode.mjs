import { access, copyFile, cp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { constants, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerPlugin } from './lib/config.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);

function option(name, fallback) {
  const index = args.indexOf(name);
  if (index < 0) return fallback;
  const value = args[index + 1];
  if (!value || value.startsWith('--')) throw new Error(`${name} requires a value`);
  return value;
}

const skipBuild = args.includes('--skip-build');
const skipDeps = args.includes('--skip-deps');
const configDir = resolve(
  option('--config-dir', process.env.OPENCODE_CONFIG_DIR ?? join(homedir(), '.config', 'opencode')),
);
const pluginDir = resolve(
  option(
    '--plugin-dir',
    process.env.OPENCODE_CODE_REVIEW_PLUGIN_DIR ?? join(configDir, 'plugins', 'code-review'),
  ),
);
const configPath = join(configDir, 'opencode.json');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const LEGACY_COMMANDS = [
  'review.md',
  'review-full.md',
  'review-security.md',
  'review-performance.md',
  'review-fix.md',
  'review-report.md',
  'review-status.md',
  'review-settings.md',
  'validate.md',
];

function run(command, commandArgs, cwd) {
  const result = spawnSync(command, commandArgs, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} ${commandArgs.join(' ')} exited with status ${result.status}`);
  }
}

async function exists(path) {
  try {
    await access(path, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function copyInto(name, optional = false) {
  const source = join(root, name);
  if (!(await exists(source))) {
    if (optional) return;
    throw new Error(`Missing required file: ${source}`);
  }
  const destination = join(pluginDir, name);
  await rm(destination, { recursive: true, force: true });
  await cp(source, destination, { recursive: true, force: true });
}

async function readConfig() {
  if (!(await exists(configPath))) {
    return { $schema: 'https://opencode.ai/config.json', plugins: [] };
  }
  const raw = await readFile(configPath, 'utf8');
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(
      `Refusing to modify ${configPath} because it is not valid JSON (${error.message}). ` +
        'Fix the file and run the installer again.',
    );
  }
}

async function writeConfig(value) {
  await mkdir(dirname(configPath), { recursive: true });
  const temporary = `${configPath}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await rename(temporary, configPath);
}

async function backupLegacyCommands() {
  const commandDir = join(configDir, 'commands');
  const present = [];
  for (const name of LEGACY_COMMANDS) {
    if (await exists(join(commandDir, name))) present.push(name);
  }
  if (present.length === 0) return;

  const backupDir = join(commandDir, '.code-review-v1-backup');
  await mkdir(backupDir, { recursive: true });
  for (const name of present) {
    const source = join(commandDir, name);
    const destination = join(backupDir, name);
    await rm(destination, { force: true });
    await rename(source, destination);
  }
  console.log(`Moved ${present.length} legacy command file(s) to ${backupDir}`);
}

async function main() {
  console.log(`Code Review plugin source: ${root}`);
  console.log(`Installing into:          ${pluginDir}`);

  if (!skipBuild) {
    console.log('Building server and GUI bundles…');
    run(npm, ['run', 'build'], root);
  }

  for (const file of ['dist/index.js', 'dist/gui-experimental.cjs']) {
    if (!(await exists(join(root, file)))) {
      throw new Error(`Build output ${file} is missing. Run "npm run build" first.`);
    }
  }

  await mkdir(pluginDir, { recursive: true });

  // Replace generated directories, then copy the package files.
  await rm(join(pluginDir, 'dist'), { recursive: true, force: true });
  await rm(join(pluginDir, 'src'), { recursive: true, force: true });
  for (const file of [
    'package.json',
    'package-lock.json',
    'README.md',
    'vite.config.ts',
    'tsconfig.json',
    'tsconfig.build.json',
    'dist',
    'src',
    'config',
  ]) {
    await copyInto(file, file === 'package-lock.json' || file === 'README.md' || file === 'config');
  }

  const required = ['@opencode/plugin', 'effect', 'solid-js'];
  const missing = required.filter(name => !existsSync(join(pluginDir, 'node_modules', name, 'package.json')));
  if (missing.length > 0) {
    if (skipDeps) {
      throw new Error(
        `Missing runtime dependencies (${missing.join(', ')}). Run "npm install --omit=dev" in ${pluginDir}.`,
      );
    }
    console.log(`Installing runtime dependencies (${missing.join(', ')})…`);
    run(npm, ['install', '--omit=dev', '--no-audit', '--no-fund', '--ignore-scripts'], pluginDir);
  }

  await backupLegacyCommands();

  const config = await readConfig();
  const registration = registerPlugin(config, pluginDir, configDir);
  if (registration.changed) {
    if (await exists(configPath)) {
      await copyFile(configPath, `${configPath}.code-review.bak`);
    }
    await writeConfig(registration.config);
    console.log(`Registered plugin directory in ${configPath}`);
    if (registration.removed > 0) {
      console.log(`Removed ${registration.removed} legacy plugin entry/entries`);
    }
  } else {
    console.log(`Plugin already registered in ${configPath}`);
  }

  const installedPackage = JSON.parse(await readFile(join(pluginDir, 'package.json'), 'utf8'));
  if (!installedPackage.exports?.['.'] || !installedPackage.exports?.['./gui-experimental']) {
    throw new Error('Installed package.json does not export the server and GUI entry points');
  }

  console.log('\nCode Review installed successfully.');
  console.log('Restart OpenCode Desktop (or run "opencode-cli service restart") to load the new server code.');
}

main().catch(error => {
  console.error(`\nInstall failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
