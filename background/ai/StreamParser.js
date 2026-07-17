// SSE 流式解析器 - 解析 OpenAI / Anthropic 等格式的 chunk

// OpenAI 兼容流: data: {"choices":[{"delta":{"content":"..."}}]}
// Anthropic 流: data: {"type":"content_block_delta","delta":{"text":"..."}}
// Gemini 流: data: {"candidates":[{"content":{"parts":[{"text":"..."}]}}]}

export async function* parseSSEStream(response) {
  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`HTTP ${response.status}: ${errText.slice(0, 300)}`);
  }
  if (!response.body) {
    throw new Error('NO_STREAM');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let sep;
      while ((sep = buffer.indexOf('\n\n')) >= 0 || (sep = buffer.indexOf('\r\n\r\n')) >= 0) {
        const sepLen = buffer.indexOf('\r\n\r\n') === sep && sep >= 0 ? 4 : 2;
        const rawEvent = buffer.slice(0, sep);
        buffer = buffer.slice(sep + sepLen);

        const lines = rawEvent.split(/\r?\n/);
        let data = '';
        for (const line of lines) {
          if (line.startsWith('data:')) {
            data += line.slice(5).trim();
          } else if (line.startsWith('data')) {
            data += line.slice(4).trim();
          }
        }
        if (!data) continue;
        if (data === '[DONE]') return;
        try {
          const json = JSON.parse(data);
          yield json;
        } catch {
          // 忽略非 JSON 行
        }
      }
    }
  } finally {
    try { reader.releaseLock(); } catch {}
  }
}

// 从 OpenAI 兼容 chunk 提取内容
export function extractOpenAIContent(json) {
  try {
    const d = json?.choices?.[0]?.delta?.content;
    return d || '';
  } catch {
    return '';
  }
}

// 从 Anthropic chunk 提取内容
export function extractAnthropicContent(json) {
  try {
    if (json?.type === 'content_block_delta' && json?.delta?.text) {
      return json.delta.text;
    }
    return '';
  } catch {
    return '';
  }
}

// 从 Gemini chunk 提取内容
export function extractGeminiContent(json) {
  try {
    const parts = json?.candidates?.[0]?.content?.parts;
    if (parts && parts.length) {
      return parts.map(p => p.text || '').join('');
    }
    return '';
  } catch {
    return '';
  }
}
