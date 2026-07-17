// Anthropic Claude Provider - 走 messages API
import { parseSSEStream, extractAnthropicContent } from '../StreamParser.js';

export class AnthropicProvider {
  constructor(profile) {
    this.profile = profile;
  }

  get url() {
    return 'https://api.anthropic.com/v1/messages';
  }

  get headers() {
    return {
      'Content-Type': 'application/json',
      'x-api-key': this.profile.apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true'
    };
  }

  toAnthropicMessages(messages) {
    const sys = [];
    const conv = [];
    for (const m of messages) {
      if (m.role === 'system') {
        sys.push(typeof m.content === 'string' ? m.content : JSON.stringify(m.content));
      } else {
        conv.push({
          role: m.role,
          content: typeof m.content === 'string'
            ? m.content
            : m.content.map(c => c.text || '').join('\n')
        });
      }
    }
    return { system: sys.join('\n\n'), messages: conv };
  }

  buildRequest({ messages, temperature = 0.7, maxTokens = 2048, stream = true }) {
    const { system, messages: conv } = this.toAnthropicMessages(messages);
    const body = {
      model: this.profile.model,
      max_tokens: maxTokens,
      temperature,
      messages: conv,
      stream
    };
    if (system) body.system = system;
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
      const text = extractAnthropicContent(chunk);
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
