import { execSync } from 'child_process';

export function getDiff(): string {
  return execSync('git diff --cached', { encoding: 'utf-8' });
}

export function getStagedFiles(): string[] {
  const out = execSync('git diff --cached --name-only', { encoding: 'utf-8' });
  return out.split('\n').filter(Boolean);
}

export function getCommitHash(): string {
  try {
    return execSync('git rev-parse HEAD', { encoding: 'utf-8' }).trim();
  } catch {
    return 'unknown';
  }
}
