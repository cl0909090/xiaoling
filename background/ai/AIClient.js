// AI 客户端统一入口 - 根据 profile.provider 分发
import { OpenAIProvider } from './providers/OpenAIProvider.js';
import { AnthropicProvider } from './providers/AnthropicProvider.js';
import { GeminiProvider } from './providers/GeminiProvider.js';
import { CustomProvider } from './providers/CustomProvider.js';

const FACTORY = {
  openai: OpenAIProvider,
  deepseek: OpenAIProvider,
  qwen: OpenAIProvider,
  zhipu: OpenAIProvider,
  kimi: OpenAIProvider,
  doubao: OpenAIProvider,
  mimo: OpenAIProvider,
  ollama: OpenAIProvider,
  wenxin: OpenAIProvider, // 兼容 OpenAI
  anthropic: AnthropicProvider,
  gemini: GeminiProvider,
  custom: CustomProvider
};

export class AIClient {
  constructor(profile) {
    this.profile = profile;
    const Cls = FACTORY[profile.provider] || OpenAIProvider;
    this.provider = new Cls(profile);
  }

  async *chat({ messages, signal, temperature, maxTokens }) {
    if (!this.profile?.apiKey && this.profile?.provider !== 'ollama') {
      throw new Error('MISSING_API_KEY');
    }
    yield* this.provider.chat({ messages, signal, temperature, maxTokens });
  }

  async test() {
    if (!this.profile?.apiKey && this.profile?.provider !== 'ollama') {
      throw new Error('MISSING_API_KEY');
    }
    return this.provider.testConnection();
  }
}
