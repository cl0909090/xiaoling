// Google Gemini Provider - streamGenerateContent
import { parseSSEStream, extractGeminiContent } from '../StreamParser.js';

export class GeminiProvider {
  constructor(profile) {
    this.profile = profile;
  }

  get url() {
    const base = (this.profile.baseURL || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
    return `${base}/models/${encodeURIComponent(this.profile.model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(this.profile.apiKey)}`;
  }

  toGeminiContents(messages) {
    const contents = [];
    let sysInstruction = null;
    for (const m of messages) {
      if (m.role === 'system') {
        sysInstruction = { parts: [{ text: typeof m.content === 'string' ? m.content : JSON.stringify(m.content) }] };
        continue;
      }
      const role = m.role === 'assistant' ? 'model' : 'user';
      const text = typeof m.content === 'string' ? m.content
        : m.content.map(c => c.text || '').join('\n');
      contents.push({ role, parts: [{ text }] });
    }
    return { contents, sysInstruction };
  }

  buildRequest({ messages, temperature = 0.7, maxTokens = 2048 }) {
    const { contents, sysInstruction } = this.toGeminiContents(messages);
    const body = {
      contents,
      generationConfig: { temperature, maxOutputTokens: maxTokens }
    };
    if (sysInstruction) body.systemInstruction = sysInstruction;
    return {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    };
  }

  async *chat({ messages, signal, temperature, maxTokens }) {
    const req = this.buildRequest({ messages, temperature, maxTokens });
    const res = await fetch(this.url, { ...req, signal });
    for await (const chunk of parseSSEStream(res)) {
      const text = extractGeminiContent(chunk);
      if (text) yield text;
    }
  }

  async testConnection() {
    const req = this.buildRequest({
      messages: [{ role: 'user', content: 'ping' }],
      maxTokens: 8
    });
    const res = await fetch(this.url, req);
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${errText.slice(0, 200)}`);
    }
    return { ok: true };
  }
}
