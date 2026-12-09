import { existsSync, rmSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const srcDir = join(root, 'src');
const legacyFiles = [
  'gui-experimental.ts',
  'opencodePlugin.ts',
  'commands.ts',
  'configManager.ts',
  'settingsPage.tsx',
  'settingsUI.tsx',
];

let removed = [];
for (const name of legacyFiles) {
  const path = join(srcDir, name);
  if (existsSync(path)) {
    rmSync(path);
    removed.push(name);
  }
}

if (removed.length > 0) {
  console.log(`Removed legacy V1 files: ${removed.join(', ')}`);
  console.log('Run "npm install" and "npm run build" to build the V2 plugin.');
} else {
  console.log('No legacy files found. Repository appears to be V2.');
}
