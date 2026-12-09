import { execFileSync } from 'child_process';
import { readFileSync, statSync } from 'fs';
import { readFile } from 'fs/promises';
import { join } from 'path';

export interface DiffOptions {
  projectRoot?: string;
  /** Include staged and unstaged changes to tracked files. Defaults to true. */
  includeUnstaged?: boolean;
  /** Include untracked files as synthetic new-file diffs. Defaults to true. */
  includeUntracked?: boolean;
  maxBuffer?: number;
}

export interface FullProjectOptions {
  /** Stop adding files once the synthetic diff reaches this size. */
  maxChars?: number;
  maxFiles?: number;
  maxFileBytes?: number;
}

const MAX_BUFFER = 64 * 1024 * 1024;
const MAX_UNTRACKED_FILE = 1024 * 1024;
const MAX_FULL_PROJECT_CHARS = 180_000;
const MAX_FULL_PROJECT_FILES = 400;
const MAX_FULL_PROJECT_FILE_BYTES = 200 * 1024;

function git(args: string[], cwd: string, maxBuffer = MAX_BUFFER): string {
  return execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    maxBuffer,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function hasHead(projectRoot: string): boolean {
  try {
    git(['rev-parse', '--verify', 'HEAD'], projectRoot);
    return true;
  } catch {
    return false;
  }
}

export function getDiff(options: DiffOptions = {}): string {
  const root = options.projectRoot ?? process.cwd();
  const maxBuffer = options.maxBuffer ?? MAX_BUFFER;
  const parts: string[] = [];

  try {
    if (options.includeUnstaged === false) {
      parts.push(git(['diff', '--cached', '--no-color', '--no-ext-diff'], root, maxBuffer));
    } else if (hasHead(root)) {
      parts.push(git(['diff', 'HEAD', '--no-color', '--no-ext-diff'], root, maxBuffer));
    } else {
      // A repository with no commits: show staged and unstaged changes.
      parts.push(git(['diff', '--cached', '--no-color', '--no-ext-diff'], root, maxBuffer));
      parts.push(git(['diff', '--no-color', '--no-ext-diff'], root, maxBuffer));
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Unable to read git diff in ${root}: ${reason}`);
  }

  if (options.includeUntracked !== false) {
    parts.push(getUntrackedDiff(root));
  }
  return parts.filter(Boolean).join('\n');
}

/** Build a unified-diff-like view of untracked text files so they are reviewed too. */
export function getUntrackedDiff(projectRoot: string): string {
  let listing: string;
  try {
    listing = git(['ls-files', '--others', '--exclude-standard', '-z'], projectRoot);
  } catch {
    return '';
  }

  const chunks: string[] = [];
  for (const file of listing.split('\0').filter(Boolean)) {
    const fullPath = join(projectRoot, file);
    try {
      const stat = statSync(fullPath);
      if (!stat.isFile() || stat.size > MAX_UNTRACKED_FILE) continue;
      const buffer = readFileSync(fullPath);
      if (buffer.includes(0)) continue; // Skip binary files.
      const lines = buffer.toString('utf8').split(/\r?\n/);
      if (lines[lines.length - 1] === '') lines.pop();
      if (lines.length === 0) continue;
      chunks.push(newFileChunk(file, lines));
    } catch {
      // A file can disappear between listing and reading; ignore it.
    }
  }
  return chunks.join('\n');
}

function newFileChunk(file: string, lines: readonly string[]): string {
  return [
    `diff --git a/${file} b/${file}`,
    'new file mode 100644',
    '--- /dev/null',
    `+++ b/${file}`,
    `@@ -0,0 +1,${lines.length} @@`,
    ...lines.map(line => `+${line}`),
  ].join('\n');
}

const SKIP_DIRECTORIES = new Set([
  '.git',
  '.hg',
  '.svn',
  'node_modules',
  'bower_components',
  'dist',
  'build',
  'out',
  'coverage',
  'vendor',
  'target',
  '.next',
  '.nuxt',
  '.cache',
  '.venv',
  'venv',
  '__pycache__',
  '.idea',
  '.turbo',
  '.gradle',
]);

const SKIP_FILES = new Set([
  'package-lock.json',
  'npm-shrinkwrap.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'bun.lockb',
  'bun.lock',
  'Cargo.lock',
  'poetry.lock',
  'Gemfile.lock',
  'composer.lock',
]);

const SOURCE_EXTENSIONS = new Set([
  'ts',
  'tsx',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'py',
  'rb',
  'go',
  'rs',
  'java',
  'kt',
  'kts',
  'cs',
  'c',
  'h',
  'cc',
  'cpp',
  'hpp',
  'swift',
  'php',
  'scala',
  'sh',
  'bash',
  'zsh',
  'sql',
  'vue',
  'svelte',
  'html',
  'css',
  'scss',
  'json',
  'yaml',
  'yml',
  'toml',
  'md',
]);

function shouldSkip(file: string): boolean {
  const parts = file.split('/');
  if (parts.some(part => SKIP_DIRECTORIES.has(part))) return true;
  const name = parts[parts.length - 1];
  if (SKIP_FILES.has(name)) return true;
  if (name.endsWith('.min.js') || name.endsWith('.min.css') || name.endsWith('.map')) return true;
  return false;
}

function filePriority(file: string): number {
  const name = file.split('/').pop() ?? file;
  const extension = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
  if (!SOURCE_EXTENSIONS.has(extension)) return 2;
  if (['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'py', 'go', 'rs', 'java', 'kt', 'cs', 'c', 'cpp', 'rb'].includes(extension)) {
    return 0;
  }
  return 1;
}

/**
 * Build a synthetic diff containing every tracked (and untracked) text file,
 * prioritising source code and stopping at a size limit. This is what
 * `/review-full` sends to the model.
 */
export async function getFullProjectDiff(
  projectRoot: string,
  options: FullProjectOptions = {},
): Promise<string> {
  const maxChars = options.maxChars ?? MAX_FULL_PROJECT_CHARS;
  const maxFiles = options.maxFiles ?? MAX_FULL_PROJECT_FILES;
  const maxFileBytes = options.maxFileBytes ?? MAX_FULL_PROJECT_FILE_BYTES;

  let listing: string;
  try {
    listing = git(['ls-files', '--cached', '--others', '--exclude-standard', '-z'], projectRoot);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Unable to list project files in ${projectRoot}: ${reason}`);
  }

  const files = [...new Set(listing.split('\0').filter(Boolean))]
    .filter(file => !shouldSkip(file))
    .sort((a, b) => filePriority(a) - filePriority(b) || a.localeCompare(b));

  const chunks: string[] = [];
  let total = 0;
  let included = 0;
  let omitted = 0;

  for (const file of files) {
    if (included >= maxFiles || total >= maxChars) {
      omitted += 1;
      continue;
    }
    const fullPath = join(projectRoot, file);
    try {
      const stat = statSync(fullPath);
      if (!stat.isFile() || stat.size > maxFileBytes) {
        omitted += 1;
        continue;
      }
      const buffer = await readFile(fullPath);
      if (buffer.includes(0)) {
        omitted += 1;
        continue;
      }
      const lines = buffer.toString('utf8').split(/\r?\n/);
      if (lines[lines.length - 1] === '') lines.pop();
      if (lines.length === 0) continue;
      const chunk = newFileChunk(file, lines);
      if (total + chunk.length > maxChars && included > 0) {
        omitted += 1;
        continue;
      }
      chunks.push(chunk);
      total += chunk.length;
      included += 1;
    } catch {
      omitted += 1;
    }
  }

  const snapshot = chunks.join('\n');
  if (omitted > 0) {
    return `${snapshot}\n\n[Project review snapshot truncated: ${omitted} file(s) omitted because of size or binary content.]`;
  }
  return snapshot;
}

export function getStatus(projectRoot = process.cwd()): string {
  try {
    return git(['status', '--short', '--branch'], projectRoot).trim();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return `Unable to read git status: ${reason}`;
  }
}

export function getStagedFiles(projectRoot = process.cwd()): string[] {
  try {
    return git(['diff', '--cached', '--name-only'], projectRoot).split('\n').filter(Boolean);
  } catch {
    return [];
  }
}

export function getCommitHash(projectRoot = process.cwd()): string {
  try {
    return git(['rev-parse', 'HEAD'], projectRoot).trim();
  } catch {
    return 'unknown';
  }
}
