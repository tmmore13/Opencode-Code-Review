import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  getCommitHash,
  getDiff,
  getFullProjectDiff,
  getStatus,
  getUntrackedDiff,
} from '../src/gitIntegration.js';

const tempRoot = '/tmp/opencode';

function git(cwd: string, args: string[]): string {
  return execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8' });
}

async function repo(): Promise<string> {
  const dir = await mkdtemp(join(tempRoot, 'git-test-'));
  git(dir, ['init', '-q']);
  git(dir, ['config', 'user.email', 'test@example.com']);
  git(dir, ['config', 'user.name', 'Test']);
  git(dir, ['config', 'commit.gpgsign', 'false']);
  return dir;
}

async function withRepo(run: (dir: string) => Promise<void>) {
  const dir = await repo();
  try {
    await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('diff includes staged, unstaged and untracked changes', async () => {
  await withRepo(async dir => {
    const tracked = join(dir, 'tracked.ts');
    await writeFile(tracked, 'export const a = 1;\n');
    git(dir, ['add', 'tracked.ts']);
    git(dir, ['commit', '-qm', 'initial']);

    await writeFile(tracked, 'export const a = 1;\nexport const unstaged = 2;\n');
    await writeFile(join(dir, 'staged.ts'), 'export const staged = 3;\n');
    git(dir, ['add', 'staged.ts']);
    await writeFile(join(dir, 'untracked.ts'), 'export const untracked = 4;\n');

    const diff = getDiff({ projectRoot: dir });
    assert.match(diff, /unstaged = 2/);
    assert.match(diff, /staged = 3/);
    assert.match(diff, /untracked = 4/);
    assert.match(diff, /\+\+\+ b\/untracked\.ts/);
  });
});

test('works in a repository with no commits', async () => {
  await withRepo(async dir => {
    await writeFile(join(dir, 'first.ts'), 'export const first = 1;\n');
    git(dir, ['add', 'first.ts']);
    const diff = getDiff({ projectRoot: dir });
    assert.match(diff, /first = 1/);
  });
});

test('full-project snapshot contains tracked and untracked text files', async () => {
  await withRepo(async dir => {
    await writeFile(join(dir, 'src.ts'), 'export function f() { return 1 }\n');
    await writeFile(join(dir, 'notes.md'), '# Notes\n');
    await writeFile(join(dir, 'bundle.min.js'), 'x'.repeat(100));
    const snapshot = await getFullProjectDiff(dir);
    assert.match(snapshot, /export function f/);
    assert.match(snapshot, /# Notes/);
    assert.doesNotMatch(snapshot, /bundle\.min\.js/);
    assert.match(snapshot, /\+\+\+ b\/src\.ts/);
  });
});

test('full-project snapshot respects the size limit', async () => {
  await withRepo(async dir => {
    await writeFile(join(dir, 'a-large.ts'), `export const data = "${'x'.repeat(2000)}";\n`);
    await writeFile(join(dir, 'b-large.ts'), `export const other = "${'y'.repeat(2000)}";\n`);
    const snapshot = await getFullProjectDiff(dir, { maxChars: 100 });
    assert.match(snapshot, /truncated/);
  });
});

test('status and commit hash are reported', async () => {
  await withRepo(async dir => {
    await writeFile(join(dir, 'a.ts'), 'a\n');
    git(dir, ['add', 'a.ts']);
    assert.equal(getCommitHash(dir), 'unknown');
    git(dir, ['commit', '-qm', 'initial']);
    assert.match(getCommitHash(dir), /^[0-9a-f]{40}$/);
    await writeFile(join(dir, 'b.ts'), 'b\n');
    assert.match(getStatus(dir), /b\.ts/);
  });
});

test('does not throw outside a git repository', () => {
  const status = getStatus('/tmp');
  assert.match(status, /Unable to read git status|^$/);
  assert.equal(existsSync('/tmp/definitely-not-a-git-file'), false);
});

test('untracked diff skips binary files', async () => {
  await withRepo(async dir => {
    await writeFile(join(dir, 'binary.bin'), Buffer.from([0, 1, 2, 3]));
    await writeFile(join(dir, 'text.txt'), 'hello\n');
    const diff = getUntrackedDiff(dir);
    assert.match(diff, /text\.txt/);
    assert.doesNotMatch(diff, /binary\.bin/);
  });
});
