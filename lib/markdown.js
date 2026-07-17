// 轻量 Markdown 渲染器 - 支持标题、列表、代码、链接、加粗、斜体、引用、表格
// 适用于浏览器扩展内部使用,无外部依赖

const ESC_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
};

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ESC_MAP[c]);
}

function renderInline(text) {
  let s = esc(text);
  // 图片
  s = s.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, url) => `<img src="${url}" alt="${esc(alt)}" loading="lazy" style="max-width:100%;border-radius:6px;margin:4px 0;" />`);
  // 代码
  s = s.replace(/`([^`\n]+)`/g, (_, c) => `<code>${c}</code>`);
  // 粗体
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
  // 斜体
  s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  s = s.replace(/(^|[^_])_([^_\n]+)_/g, '$1<em>$2</em>');
  // 链接
  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  // 删除线
  s = s.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
  return s;
}

export function renderMarkdown(md = '') {
  if (!md) return '';
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0;
  let inCode = false;
  let codeLang = '';
  let codeBuf = [];
  let listType = null; // 'ul' | 'ol' | null
  let quoteBuf = [];

  function flushList() {
    if (listType) {
      out.push(`</${listType}>`);
      listType = null;
    }
  }
  function flushQuote() {
    if (quoteBuf.length) {
      out.push(`<blockquote>${quoteBuf.map(renderInline).join('<br>')}</blockquote>`);
      quoteBuf = [];
    }
  }

  while (i < lines.length) {
    const line = lines[i];

    // 代码块
    if (/^```/.test(line)) {
      if (!inCode) {
        flushList();
        flushQuote();
        inCode = true;
        codeLang = line.slice(3).trim();
        codeBuf = [];
      } else {
        const code = esc(codeBuf.join('\n'));
        const lang = codeLang ? ` data-lang="${esc(codeLang)}"` : '';
        out.push(`<pre${lang}><code>${code}</code></pre>`);
        inCode = false;
        codeLang = '';
      }
      i++;
      continue;
    }
    if (inCode) {
      codeBuf.push(line);
      i++;
      continue;
    }

    // 标题
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      flushList();
      flushQuote();
      const lvl = h[1].length;
      out.push(`<h${lvl}>${renderInline(h[2])}</h${lvl}>`);
      i++;
      continue;
    }

    // 引用
    if (/^>\s?/.test(line)) {
      flushList();
      quoteBuf.push(line.replace(/^>\s?/, ''));
      i++;
      continue;
    } else if (quoteBuf.length) {
      flushQuote();
    }

    // 列表
    const ul = line.match(/^[-*+]\s+(.*)$/);
    const ol = line.match(/^\d+\.\s+(.*)$/);
    if (ul || ol) {
      if (!listType) {
        listType = ul ? 'ul' : 'ol';
        out.push(`<${listType}>`);
      } else if ((ul && listType !== 'ul') || (ol && listType !== 'ol')) {
        flushList();
        listType = ul ? 'ul' : 'ol';
        out.push(`<${listType}>`);
      }
      out.push(`<li>${renderInline((ul ? ul[1] : ol[1]))}</li>`);
      i++;
      continue;
    } else if (listType) {
      flushList();
    }

    // 水平线
    if (/^---$/.test(line.trim())) {
      flushList();
      out.push('<hr>');
      i++;
      continue;
    }

    // 空行
    if (line.trim() === '') {
      i++;
      continue;
    }

    // 表格 (| col | col |)
    if (/^\|.*\|$/.test(line) && i + 1 < lines.length && /^\|[\s-:|]+\|$/.test(lines[i + 1])) {
      flushList();
      const headers = line.slice(1, -1).split('|').map(s => s.trim());
      i += 2;
      const rows = [];
      while (i < lines.length && /^\|.*\|$/.test(lines[i])) {
        rows.push(lines[i].slice(1, -1).split('|').map(s => s.trim()));
        i++;
      }
      out.push('<table>');
      out.push('<thead><tr>' + headers.map(h => `<th>${renderInline(h)}</th>`).join('') + '</tr></thead>');
      out.push('<tbody>' + rows.map(r =>
        '<tr>' + r.map(c => `<td>${renderInline(c)}</td>`).join('') + '</tr>'
      ).join('') + '</tbody>');
      out.push('</table>');
      continue;
    }

    // 普通段落
    out.push(`<p>${renderInline(line)}</p>`);
    i++;
  }

  flushList();
  flushQuote();
  if (inCode) {
    const code = esc(codeBuf.join('\n'));
    out.push(`<pre><code>${code}</code></pre>`);
  }
  return out.join('\n');
}

export function plainText(md = '') {
  return String(md)
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`]+`/g, '')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#>*_~`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
