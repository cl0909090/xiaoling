// 拼装 system 提示词、网页上下文、历史消息

const SYSTEM_BASE = `你是"小零"——浏览器贴身智能助手。请遵守以下原则：
1. 回答简洁、清晰、有条理,优先使用 Markdown 格式。
2. 当用户提供网页上下文时,基于上下文回答;当上下文与问题无关时,明确指出。
3. 对中文和英文都自然友好,根据用户提问语言回答。
4. 涉及代码时给出可运行的示例。
5. 不要编造事实,不确定时请明说并建议用户核对最新信息。`;

// 内置快捷指令
export const QUICK_ACTIONS = {
  summary: {
    label: '总结',
    prompt: '请用中文总结当前网页的核心内容,输出 Markdown 格式的纲要,包含: 一段话摘要、3-5 个关键要点、若干小节标题。'
  },
  outline: {
    label: '大纲',
    prompt: '请用 Markdown 输出当前网页的章节大纲,层级不超过三级。'
  },
  keypoints: {
    label: '要点',
    prompt: '请从当前网页中提取最重要的 5-8 个关键信息,每条 1 句话,使用项目列表。'
  },
  translate: {
    label: '翻译',
    prompt: '请将当前网页正文翻译为中文,保留 Markdown 格式,代码块和英文专有名词保留原文。'
  },
  explain: {
    label: '解释',
    prompt: '请用通俗易懂的中文解释当前网页的主要概念,适合非专业读者理解。'
  }
};

export class PromptBuilder {
  constructor() {
    this.parts = [];
  }

  withSystem(custom = '') {
    const now = new Date();
    const dateStr = now.getFullYear() + '年' + (now.getMonth() + 1) + '月' + now.getDate() + '日 ' +
      ['日', '一', '二', '三', '四', '五', '六'][now.getDay()] + ' ' +
      String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    let s = SYSTEM_BASE + `\n\n当前日期: ${dateStr} (${now.toISOString().slice(0, 10)})。回答涉及时效性问题时请以当前日期为准。`;
    if (custom) s += '\n\n' + custom;
    this.parts.push({ role: 'system', content: s });
    return this;
  }

  withPageContext({ url, title, description, content }) {
    if (!content && !title) return this;
    const truncated = (content || '').slice(0, 12000); // 防止超出
    const pageBlock = [
      '【当前网页上下文】',
      `- 标题: ${title || '(无标题)'}`,
      `- URL: ${url || ''}`,
      description ? `- 描述: ${description}` : null,
      '',
      '【正文】',
      truncated || '(无正文)'
    ].filter(Boolean).join('\n');

    this.parts.push({ role: 'system', content: pageBlock });
    return this;
  }

  withHistory(messages = []) {
    if (!messages.length) return this;
    // 限制总长度,避免超出 token 上限
    const sliced = messages.slice(-20);
    for (const m of sliced) {
      if (!m.role || !m.content) continue;
      this.parts.push({
        role: m.role,
        content: typeof m.content === 'string' ? m.content.slice(0, 8000) : JSON.stringify(m.content).slice(0, 8000)
      });
    }
    return this;
  }

  withUser(text) {
    this.parts.push({ role: 'user', content: text });
    return this;
  }

  build() {
    return this.parts;
  }
}
