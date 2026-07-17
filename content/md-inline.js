// 简易 Markdown 渲染 (内嵌到 content script,避免 module import 路径问题)
(function () {
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = s => String(s).replace(/[&<>"']/g, c => ESC[c]);

  function inline(s) {
    s = esc(s);
    s = s.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, url) => `<img src="${url}" alt="${esc(alt)}" loading="lazy" style="max-width:100%;border-radius:6px;margin:4px 0;" />`);
    s = s.replace(/`([^`\n]+)`/g, (_, c) => `<code>${c}</code>`);
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    return s;
  }

  window.xlRenderMarkdown = function (md) {
    if (!md) return '';
    const lines = md.replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let i = 0, inCode = false, codeBuf = [], listType = null;
    const flush = () => { if (listType) { out.push(`</${listType}>`); listType = null; } };
    while (i < lines.length) {
      const line = lines[i];
      if (/^```/.test(line)) {
        if (!inCode) { flush(); inCode = true; codeBuf = []; }
        else { out.push(`<pre><code>${esc(codeBuf.join('\n'))}</code></pre>`); inCode = false; }
        i++; continue;
      }
      if (inCode) { codeBuf.push(line); i++; continue; }
      const h = line.match(/^(#{1,6})\s+(.*)$/);
      if (h) { flush(); out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); i++; continue; }
      const ul = line.match(/^[-*+]\s+(.*)$/);
      const ol = line.match(/^\d+\.\s+(.*)$/);
      if (ul || ol) {
        const t = ul ? 'ul' : 'ol';
        if (listType !== t) { flush(); listType = t; out.push(`<${listType}>`); }
        out.push(`<li>${inline((ul ? ul[1] : ol[1]))}</li>`);
        i++; continue;
      } else { flush(); }
      if (line.trim() === '') { i++; continue; }
      out.push(`<p>${inline(line)}</p>`);
      i++;
    }
    flush();
    if (inCode) out.push(`<pre><code>${esc(codeBuf.join('\n'))}</code></pre>`);
    return out.join('\n');
  };
})();
