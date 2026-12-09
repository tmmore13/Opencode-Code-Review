import { isLocalProvider } from './settings.js';

export interface ModelRef {
  providerID: string;
  modelID: string;
}

export interface GenerateTextInput {
  model: ModelRef;
  prompt: string;
  signal?: AbortSignal;
}

/**
 * The only thing the engine needs from OpenCode: plain text generation for a
 * given model. The server supplies it from `ctx.experimental.generate.text`,
 * which keeps the engine independent of the host and easy to test.
 */
export type GenerateText = (input: GenerateTextInput) => Promise<string>;

export interface ModelProvider {
  call(modelRef: string, prompt: string, signal?: AbortSignal): Promise<string>;
}

export class ModelProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ModelProviderError';
  }
}

/** Parse the `providerID/modelID` form used by the GUI and settings. */
export function parseModelRef(ref: string): ModelRef {
  const value = (ref ?? '').trim();
  const index = value.indexOf('/');
  if (index <= 0 || index === value.length - 1) {
    throw new ModelProviderError(
      `Invalid model reference "${ref}". Expected "providerID/modelID", for example "openai/gpt-4o-mini".`,
    );
  }
  return { providerID: value.slice(0, index), modelID: value.slice(index + 1) };
}

export function formatModelRef(ref: ModelRef): string {
  return `${ref.providerID}/${ref.modelID}`;
}

export function isLocalModelRef(ref: string): boolean {
  try {
    return isLocalProvider(parseModelRef(ref).providerID);
  } catch {
    return false;
  }
}

/**
 * Calls a model through the OpenCode client and adds a timeout plus cooperative
 * cancellation. The error message is actionable and never includes the prompt
 * or any source content.
 */
export class OpenCodeProviderAdapter implements ModelProvider {
  constructor(
    private readonly generate: GenerateText,
    private readonly timeoutMs = 120_000,
  ) {}

  async call(modelRef: string, prompt: string, signal?: AbortSignal): Promise<string> {
    const model = parseModelRef(modelRef);
    const controller = new AbortController();
    const abortFromParent = () => controller.abort(signal?.reason);
    if (signal?.aborted) abortFromParent();
    signal?.addEventListener('abort', abortFromParent, { once: true });
    const timer = setTimeout(
      () => controller.abort(new Error(`timed out after ${Math.round(this.timeoutMs / 1000)}s`)),
      this.timeoutMs,
    );

    try {
      return await this.generate({ model, prompt, signal: controller.signal });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new ModelProviderError(
        `Model ${modelRef} call failed: ${reason}. Check that the provider is configured and available in OpenCode.`,
      );
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abortFromParent);
    }
  }
}
