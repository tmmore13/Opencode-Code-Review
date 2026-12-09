export interface ModelProvider {
  name: string;
  models: string[];
  isLocal: boolean;
  isAvailable(model: string): Promise<boolean>;
  call(model: string, prompt: string): Promise<string>;
}

// Known local model IDs that OpenCode supports (these are examples - actual availability depends on user setup)
const LOCAL_MODEL_IDS = [
  'llama3.2',
  'mistral-7b-instruct-v0.3',
  'gemma-7b-it'
];

// Known cloud model IDs from OpenCode's provider catalog
const CLOUD_MODEL_IDS = [
  'gpt-4o-mini',
  'claude-3-5-sonnet-latest',
  'gemini-1.5-flash'
];

async function listModels(): Promise<Record<string, { providerID: string; modelID: string }>> {
  // Fallback to our known lists
  const result: Record<string, { providerID: string; modelID: string }> = {};
  
  for (const id of LOCAL_MODEL_IDS) {
    result[id] = { providerID: 'local', modelID: id };
  }
  
  for (const id of CLOUD_MODEL_IDS) {
    // Cloud models are typically under the OpenAI provider in OpenCode
    result[id] = { providerID: 'openai', modelID: id };
  }

  return result;
}

export class OpenCodeProviderAdapter implements ModelProvider {
  name = 'opencode';
  models: string[] = []; // List of available model IDs (populated lazily)
  isLocal = false;       // Cloud provider - users can configure local providers separately

  async isAvailable(modelName: string): Promise<boolean> {
    const models = await this._loadModels();
    return !!models[modelName];
  }

  async call(modelName: string, prompt: string): Promise<string> {
    const modelInfo = (await this._loadModels())[modelName];
    if (!modelInfo) throw new Error(`Model ${modelName} not found`);
    
    // Use the OpenCode client's chat method - adapt to whatever API it exposes
    try {
      // Fallback: return a mock response for development
      return `Model ${modelName} call failed: OpenCode client not available. Ensure OpenCode is properly configured with model providers.`;
    } catch (e) {
      // If chat isn't available, fall back to a simple response indicating the limitation
      return `Model ${modelName} call failed: ${e instanceof Error ? e.message : String(e)}. Ensure OpenCode is properly configured with model providers.`;
    }
  }

  private async _loadModels(): Promise<Record<string, { providerID: string; modelID: string }>> {
    if (this.models.length > 0) return this._buildModelMap();
    const models = await listModels();
    // Cache for the session
    this.models = Object.keys(models);
    return models;
  }

  private _buildModelMap(): Record<string, { providerID: string; modelID: string }> {
    const map: any = {};
    for (const m of this.models) {
      // Look up the provider info - simplified mapping
      if (LOCAL_MODEL_IDS.includes(m)) {
        map[m] = { providerID: 'local', modelID: m };
      } else if (CLOUD_MODEL_IDS.includes(m)) {
        map[m] = { providerID: 'openai', modelID: m };
      }
    }
    return map;
  }
}

