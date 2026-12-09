import { readFile, writeFile } from 'fs/promises';
import { join } from 'path';
import { defaultSettings, CodeReviewSettings } from './settings.js';

const CONFIG_PATH = join(process.cwd(), 'opencode-code-review.json');

export class ConfigManager {
  async load(): Promise<CodeReviewSettings> {
    try {
      const data = await readFile(CONFIG_PATH, 'utf-8');
      const parsed = JSON.parse(data);
      return { ...defaultSettings, ...parsed, models: { ...defaultSettings.models, ...(parsed.models||{}) } };
    } catch {
      return defaultSettings;
    }
  }

  async save(settings: CodeReviewSettings): Promise<void> {
    await writeFile(CONFIG_PATH, JSON.stringify(settings, null, 2), 'utf-8');
  }
}

export type { CodeReviewSettings };
