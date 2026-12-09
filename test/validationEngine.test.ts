import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ValidationEngine } from '../src/validationEngine.js';
import { mergeSettings } from '../src/settings.js';

const tempRoot = '/tmp/opencode';

async function withProject(
  packageJson: unknown,
  run: (dir: string) => Promise<void>,
): Promise<void> {
  const dir = await mkdtemp(join(tempRoot, 'validation-test-'));
  try {
    if (packageJson) await writeFile(join(dir, 'package.json'), JSON.stringify(packageJson));
    await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('reports a missing test command as unconfigured rather than passed', async () => {
  await withProject({ name: 'x', version: '1.0.0' }, async dir => {
    const result = await new ValidationEngine().runTests(dir);
    assert.equal(result.configured, false);
    assert.match(result.output, /No supported test command/i);
  });
});

test('runs the package test script and reports its exit status', async () => {
  await withProject(
    {
      name: 'x',
      version: '1.0.0',
      scripts: { test: 'node -e "console.log(\'tests ok\')"' },
    },
    async dir => {
      const result = await new ValidationEngine().runTests(dir);
      assert.equal(result.configured, true);
      assert.equal(result.passed, true);
      assert.match(result.output, /tests ok/);
    },
  );
});

test('reports a failing build script', async () => {
  await withProject(
    {
      name: 'x',
      version: '1.0.0',
      scripts: { build: 'node -e "process.exit(1)"' },
    },
    async dir => {
      const result = await new ValidationEngine().build(dir);
      assert.equal(result.configured, true);
      assert.equal(result.passed, false);
    },
  );
});

test('runAll includes tests, build, lint, type-check and security only when enabled', async () => {
  await withProject(
    {
      name: 'x',
      version: '1.0.0',
      scripts: { test: 'node -e "0"', build: 'node -e "0"' },
    },
    async dir => {
      const results = await new ValidationEngine().runAll(
        dir,
        mergeSettings({
          automaticTesting: true,
          securityScanning: false,
          qualityGates: { requireSecurityScan: false },
        }),
      );
      const tools = results.map(result => result.tool);
      assert.ok(tools.includes('tests'));
      assert.ok(tools.includes('build'));
      assert.ok(tools.includes('lint'));
      assert.ok(tools.includes('type-check'));
      assert.ok(!tools.includes('security-scan'));
    },
  );
});

test('uses a project-local linter binary instead of npx', async () => {
  await withProject({ name: 'x', version: '1.0.0' }, async dir => {
    const binDir = join(dir, 'node_modules', '.bin');
    await mkdir(binDir, { recursive: true });
    const eslint = join(binDir, 'eslint');
    await writeFile(eslint, '#!/bin/sh\necho local-eslint-ran\nexit 0\n');
    await chmod(eslint, 0o755);
    const result = await new ValidationEngine().lint(dir);
    assert.equal(result.configured, true);
    assert.equal(result.passed, true);
    assert.match(result.output, /local-eslint-ran/);
  });
});
