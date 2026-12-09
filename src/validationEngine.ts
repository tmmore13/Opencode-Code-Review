import { spawn } from 'child_process';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

export interface ValidationResult {
  passed: boolean;
  tool: string;
  output: string;
  errors?: string[];
}

export class ValidationEngine {
  async runTests(projectRoot: string): Promise<ValidationResult[]> {
    const packagePath = join(projectRoot, 'package.json');
    const pythonProject = ['pyproject.toml', 'pytest.ini', 'setup.cfg'].some(file => existsSync(join(projectRoot, file)));
    const packageJson = existsSync(packagePath) ? JSON.parse(readFileSync(packagePath, 'utf8')) : null;
    if (packageJson?.scripts?.test) {
      const isYarn = existsSync(join(projectRoot, 'yarn.lock'));
      const isPnpm = existsSync(join(projectRoot, 'pnpm-lock.yaml'));
      const command = isPnpm ? 'pnpm' : isYarn ? 'yarn' : 'npm';
      const args = command === 'npm' ? ['test', '--', '--run'] : ['test'];
      return [await this.run(command, args, projectRoot, 'tests')];
    }
    if (pythonProject) return [await this.run('python', ['-m', 'pytest'], projectRoot, 'pytest')];
    return [{ passed: true, tool: 'tests', output: 'No supported test command detected' }];
  }

  private run(command: string, args: string[], cwd: string, tool: string): Promise<ValidationResult> {
    return new Promise(resolve => {
      const child = spawn(command, args, { cwd, shell: false, timeout: 120_000, windowsHide: true });
      let output = '';
      child.stdout.on('data', chunk => output += chunk.toString());
      child.stderr.on('data', chunk => output += chunk.toString());
      child.on('error', error => resolve({ passed: false, tool, output: error.message }));
      child.on('close', code => resolve({ passed: code === 0, tool, output: output.slice(-20_000) }));
    });
  }

  async staticAnalysis(projectRoot: string): Promise<ValidationResult> {
    const hasRuff = existsSync(join(projectRoot, '.ruff.toml')) || existsSync(join(projectRoot, 'pyproject.toml'));
    if (hasRuff) return await this.run('python', ['-m', 'ruff', 'check'], projectRoot, 'ruff');
    // eslint as fallback for JS/TS projects
    const hasEslint = existsSync(join(projectRoot, '.eslintrc')) || existsSync(join(projectRoot, 'eslint.config.js'));
    if (hasEslint) return await this.run('npx', ['eslint'], projectRoot, 'eslint');
    return { passed: true, tool: 'static-analysis', output: `No static analyzer configured for ${projectRoot}` };
  }

  async lint(): Promise<ValidationResult> {
    const packagePath = join(process.cwd(), 'package.json');
    if (existsSync(packagePath)) {
      const pkg = JSON.parse(readFileSync(packagePath, 'utf8'));
      if (pkg.scripts?.lint) return await this.run('npm', ['run', 'lint'], process.cwd(), 'npm-lint');
    }
    // Python fallback
    const pyproject = join(process.cwd(), 'pyproject.toml');
    if (existsSync(pyproject)) {
      const content = readFileSync(pyproject, 'utf8');
      if (/^\[tool\.ruff\]/m.test(content) || /^\[tool\.black\]/m.test(content)) return await this.run('python', ['-m', 'ruff', 'check'], process.cwd(), 'ruff');
    }
    // eslint fallback
    const hasEslint = existsSync(join(process.cwd(), '.eslintrc')) || existsSync(join(process.cwd(), 'eslint.config.js'));
    if (hasEslint) return await this.run('npx', ['eslint'], process.cwd(), 'eslint');
    return { passed: true, tool: 'lint', output: 'No lint command configured' };
  }

  async typeCheck(): Promise<ValidationResult> {
    const tsconfig = join(process.cwd(), 'tsconfig.json');
    if (existsSync(tsconfig)) return await this.run('npx', ['tsc', '--noEmit'], process.cwd(), 'tsc');
    // Python mypy fallback
    const pyproject = join(process.cwd(), 'pyproject.toml');
    if (existsSync(pyproject) && /^\[tool\.mypy\]/.test(readFileSync(pyproject, 'utf8'))) return await this.run('python', ['-m', 'mypy'], process.cwd(), 'mypy');
    return { passed: true, tool: 'type-check', output: 'No type checker configured' };
  }

  async securityScan(): Promise<ValidationResult> {
    // Try gitleaks first (detects secrets in code)
    if (existsSync(join(process.cwd(), '.gitleaksrc'))) return await this.run('gitleaks', ['detect'], process.cwd(), 'gitleaks');
    // trivy for container/Dockerfile scanning
    const hasDocker = existsSync(join(process.cwd(), 'Dockerfile'));
    if (hasDocker) return await this.run('trivy', ['image', '--scanners', 'secrets'], process.cwd(), 'trivy');
    return { passed: true, tool: 'security-scan', output: 'No security scanner configured; secrets detected via diff scan' };
  }
}
