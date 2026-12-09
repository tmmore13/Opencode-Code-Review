import { spawn } from 'child_process';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { CodeReviewSettings } from './settings.js';
import { ValidationResult } from './types.js';

const MAX_OUTPUT = 20_000;
const TIMEOUT_MS = 120_000;

type PackageManager = 'npm' | 'pnpm' | 'yarn' | 'bun';
type PackageJson = { scripts?: Record<string, string> };

function notConfigured(tool: string, output: string): ValidationResult {
  return { passed: true, tool, configured: false, output };
}

export class ValidationEngine {
  /**
   * Run every check the settings ask for. A check that is not configured is
   * reported with `configured: false` rather than pretending it passed.
   */
  async runAll(projectRoot: string, settings: CodeReviewSettings): Promise<ValidationResult[]> {
    const results: ValidationResult[] = [];
    if (settings.automaticTesting || settings.qualityGates.requirePassingTests) {
      results.push(await this.runTests(projectRoot));
    }
    if (settings.qualityGates.requireSuccessfulBuild) {
      results.push(await this.build(projectRoot));
    }
    results.push(await this.lint(projectRoot));
    results.push(await this.typeCheck(projectRoot));
    if (settings.securityScanning || settings.qualityGates.requireSecurityScan) {
      results.push(await this.securityScan(projectRoot));
    }
    return results;
  }

  async runTests(projectRoot: string): Promise<ValidationResult> {
    const pkg = this.readPackageJson(projectRoot);
    if (pkg?.scripts?.test) {
      return this.runScript(projectRoot, 'test', 'tests');
    }
    if (this.isPythonProject(projectRoot)) {
      return this.run(this.python(), ['-m', 'pytest'], projectRoot, 'pytest');
    }
    return notConfigured('tests', 'No supported test command detected');
  }

  async build(projectRoot: string): Promise<ValidationResult> {
    const pkg = this.readPackageJson(projectRoot);
    if (pkg?.scripts?.build) return this.runScript(projectRoot, 'build', 'build');
    return notConfigured('build', 'No build command configured');
  }

  async lint(projectRoot: string): Promise<ValidationResult> {
    const pkg = this.readPackageJson(projectRoot);
    if (pkg?.scripts?.lint) return this.runScript(projectRoot, 'lint', 'npm-lint');

    const eslint = this.bin(projectRoot, 'eslint');
    if (eslint) return this.run(eslint, ['.'], projectRoot, 'eslint');

    const pyproject = join(projectRoot, 'pyproject.toml');
    if (existsSync(pyproject) && /^\[tool\.ruff\]/m.test(this.read(pyproject))) {
      return this.run(this.python(), ['-m', 'ruff', 'check'], projectRoot, 'ruff');
    }
    return notConfigured('lint', 'No lint command configured');
  }

  async typeCheck(projectRoot: string): Promise<ValidationResult> {
    const pkg = this.readPackageJson(projectRoot);
    const script = pkg?.scripts?.typecheck ? 'typecheck' : pkg?.scripts?.['type-check'] ? 'type-check' : undefined;
    if (script) return this.runScript(projectRoot, script, 'type-check');

    const tsc = this.bin(projectRoot, 'tsc');
    if (tsc && existsSync(join(projectRoot, 'tsconfig.json'))) {
      return this.run(tsc, ['-p', 'tsconfig.json', '--noEmit'], projectRoot, 'tsc');
    }

    const pyproject = join(projectRoot, 'pyproject.toml');
    if (existsSync(pyproject) && /^\[tool\.mypy\]/m.test(this.read(pyproject))) {
      return this.run(this.python(), ['-m', 'mypy'], projectRoot, 'mypy');
    }
    return notConfigured('type-check', 'No type checker configured');
  }

  async securityScan(projectRoot: string): Promise<ValidationResult> {
    const gitleaks = this.bin(projectRoot, 'gitleaks');
    if (gitleaks || existsSync(join(projectRoot, '.gitleaks.toml')) || existsSync(join(projectRoot, '.gitleaksrc'))) {
      return this.run(gitleaks ?? 'gitleaks', ['detect', '--no-banner', '--redact'], projectRoot, 'gitleaks');
    }

    const trivy = this.bin(projectRoot, 'trivy');
    if (trivy || existsSync(join(projectRoot, 'Dockerfile'))) {
      // `fs` scans the working tree; `image` with no image argument could never succeed.
      return this.run(trivy ?? 'trivy', ['fs', '--scanners', 'secret', '--quiet', '.'], projectRoot, 'trivy');
    }
    return notConfigured('security-scan', 'No security scanner configured; the diff is still scanned for secrets');
  }

  private runScript(projectRoot: string, script: string, tool: string): Promise<ValidationResult> {
    return this.run(this.packageManager(projectRoot), ['run', script], projectRoot, tool);
  }

  private run(command: string, args: string[], cwd: string, tool: string): Promise<ValidationResult> {
    return new Promise(resolve => {
      let settled = false;
      let output = '';
      const finish = (result: ValidationResult) => {
        if (settled) return;
        settled = true;
        resolve(result);
      };
      const append = (chunk: unknown) => {
        // Keep only the tail so a noisy process cannot exhaust memory.
        output = (output + String(chunk)).slice(-MAX_OUTPUT);
      };

      let child;
      try {
        child = spawn(command, args, {
          cwd,
          shell: false,
          timeout: TIMEOUT_MS,
          windowsHide: true,
          env: process.env,
        });
      } catch (error) {
        finish({ passed: false, tool, configured: true, output: error instanceof Error ? error.message : String(error) });
        return;
      }

      child.stdout?.on('data', append);
      child.stderr?.on('data', append);
      child.on('error', error => {
        finish({ passed: false, tool, configured: true, output: (output + error.message).slice(-MAX_OUTPUT) });
      });
      child.on('close', code => {
        finish({ passed: code === 0, tool, configured: true, output: output || `Exited with code ${code}` });
      });
    });
  }

  private readPackageJson(projectRoot: string): PackageJson | null {
    const path = join(projectRoot, 'package.json');
    if (!existsSync(path)) return null;
    try {
      return JSON.parse(readFileSync(path, 'utf8')) as PackageJson;
    } catch {
      return null;
    }
  }

  private isPythonProject(projectRoot: string): boolean {
    return ['pyproject.toml', 'pytest.ini', 'setup.cfg', 'tox.ini'].some(file => existsSync(join(projectRoot, file)));
  }

  private packageManager(projectRoot: string): PackageManager {
    if (existsSync(join(projectRoot, 'pnpm-lock.yaml'))) return 'pnpm';
    if (existsSync(join(projectRoot, 'yarn.lock'))) return 'yarn';
    if (existsSync(join(projectRoot, 'bun.lockb')) || existsSync(join(projectRoot, 'bun.lock'))) return 'bun';
    return 'npm';
  }

  /** Prefer a project-local binary; never use `npx`, which can install packages on demand. */
  private bin(projectRoot: string, name: string): string | undefined {
    const suffix = process.platform === 'win32' ? '.cmd' : '';
    const path = join(projectRoot, 'node_modules', '.bin', `${name}${suffix}`);
    return existsSync(path) ? path : undefined;
  }

  private read(path: string): string {
    try {
      return readFileSync(path, 'utf8');
    } catch {
      return '';
    }
  }

  private python(): string {
    return process.platform === 'win32' ? 'python' : 'python3';
  }
}
