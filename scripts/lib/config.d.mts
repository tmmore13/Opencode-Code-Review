export interface PluginRegistrationResult {
  readonly config: Record<string, unknown> & { plugins: unknown[] };
  readonly changed: boolean;
  readonly removed: number;
  readonly added: boolean;
}

export function registerPlugin(
  config: unknown,
  pluginDir: string,
  configDir: string,
): PluginRegistrationResult;
