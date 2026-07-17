// OpenAI 兼容协议 Provider - 适配绝大多数 AI 厂商
import { parseSSEStream, extractOpenAIContent } from '../StreamParser.js';

export class OpenAIProvider {
  constructor(profile) {
    this.profile = profile;
  }

  get url() {
    const base = (this.profile.baseURL || '').replace(/\/+$/, '');
    return `${base}/chat/completions`;
  }

  get headers() {
    return {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${this.profile.apiKey}`
    };
  }

  buildRequest({ messages, temperature = 0.7, maxTokens = 2048, stream = true }) {
    const body = {
      model: this.profile.model,
      messages,
      temperature,
      max_tokens: maxTokens,
      stream
    };
    return {
      method: 'POST',
      headers: this.headers,
      body: JSON.stringify(body)
    };
  }

  async *chat({ messages, signal, temperature, maxTokens }) {
    const req = this.buildRequest({ messages, temperature, maxTokens, stream: true });
    const res = await fetch(this.url, { ...req, signal });
    for await (const chunk of parseSSEStream(res)) {
      const text = extractOpenAIContent(chunk);
      if (text) yield text;
    }
  }

  async testConnection() {
    const req = this.buildRequest({
      messages: [{ role: 'user', content: 'ping' }],
      maxTokens: 8,
      stream: false
    });
    const res = await fetch(this.url, req);
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${errText.slice(0, 200)}`);
    }
    return await res.json();
  }
}
