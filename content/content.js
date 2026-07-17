// Content Script 入口 - 注入选区光标、迷你输入框、结果卡片
// 注意:Content Script 不使用 ES Modules (避免 CSP 限制),用全局变量通信

(function () {
  'use strict';
  if (window.__xiaoq_injected__) return;
  window.__xiaoq_injected__ = true;

  // 注意:md-inline.js 已在 manifest content_scripts 中优先注入,这里直接使用 window.xlRenderMarkdown

  // ========== 状态 ==========
  const state = {
    lens: null,
    mini: null,
    result: null,
    currentSelection: '',
    currentRange: null,
    miniQuestion: '',
    miniBusy: false,
    recognition: null,
    recognizing: false,
    voiceAutoSendTimer: null,
    dismissTimer: null,
    settings: null,
    enabled: true,
    // 防止滚动时反复 hide/show
    scrollHideTimer: null,
    pendingSummary: false
  };

  // ========== 工具 ==========
  function debounce(fn, delay) {
    let timer = null;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), delay);
    };
  }

  function svg(html) {
    return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${html}</svg>`;
  }

  function send(action, payload) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ action, payload }, (res) => resolve(res));
      } catch (e) {
        resolve({ ok: false, error: e.message });
      }
    });
  }

  // ========== 选区监听 ==========
  function updateLens() {
    if (!state.enabled) return;
    // 如果迷你输入框或结果卡片打开着,不显示光标
    if (state.mini || state.result) {
      hideLens();
      return;
    }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) {
      hideLens();
      return;
    }
    const text = sel.toString().trim();
    if (!text || text.length < 2) {
      hideLens();
      return;
    }
    // 忽略 input/textarea 内的选区
    const anchor = sel.anchorNode;
    if (anchor && (anchor.nodeType === 1 ? anchor : anchor.parentElement)?.closest('input, textarea, [contenteditable="true"]')) {
      hideLens();
      return;
    }
    state.currentSelection = text;
    try {
      const range = sel.getRangeAt(0);
      state.currentRange = range.cloneRange();
      // 用 getClientRects 获取每行的矩形,取最后一个(选区末尾)
      const rects = range.getClientRects();
      if (!rects || rects.length === 0) {
        hideLens();
        return;
      }
      const lastRect = rects[rects.length - 1];
      if (lastRect.width < 1 && lastRect.height < 1) {
        hideLens();
        return;
      }
      showLens(lastRect);
    } catch (e) {
      hideLens();
    }
  }

  function showLens(rect) {
    if (!state.lens) {
      state.lens = document.createElement('div');
      state.lens.className = 'xiaoling-lens';
      state.lens.innerHTML = svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>');
      state.lens.title = '点击让小零解释';
      state.lens.addEventListener('mousedown', (e) => e.preventDefault());
      state.lens.addEventListener('click', openMini);
      document.body.appendChild(state.lens);
    }
    // 定位到选区末尾右下方
    const top = rect.bottom + window.scrollY + 6;
    const left = rect.right + window.scrollX - 32;
    state.lens.style.top = `${top}px`;
    state.lens.style.left = `${Math.max(8, left)}px`;
    state.lens.classList.remove('dismiss');
    state.lens.style.display = 'flex';

    // 6 秒无操作自动隐藏
    clearTimeout(state.dismissTimer);
    state.dismissTimer = setTimeout(hideLens, 6000);
  }

  function hideLens() {
    if (state.lens && !state.lens.classList.contains('dismiss')) {
      state.lens.classList.add('dismiss');
      const l = state.lens;
      setTimeout(() => { if (l === state.lens) l.style.display = 'none'; }, 300);
    }
  }

  function removeLens() {
    if (state.lens) { state.lens.remove(); state.lens = null; }
  }

  // ========== 迷你输入框 ==========
  function openMini(e) {
    e?.stopPropagation();
    hideLens();
    removeLens();
    closeMini();
    closeResult();

    const sel = state.currentSelection;
    if (!sel) return;
    const preview = sel.length > 40 ? sel.slice(0, 40) + '…' : sel;

    const mini = document.createElement('div');
    mini.className = 'xiaoling-mini';
    mini.innerHTML = `
      <div class="mini-context">
        <span class="quote">"${escapeHTML(preview)}"</span>
        <button class="close" title="关闭">×</button>
      </div>
      <div class="mini-input">
        <textarea placeholder="问点什么... (Shift+Enter 换行)"></textarea>
        <button class="mic" title="语音输入">${svg('<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/>')}</button>
        <button class="send" title="发送">${svg('<path d="M22 2L11 13"/><path d="M22 2L15 22l-4-9-9-4 20-7z"/>')}</button>
      </div>
    `;
    document.body.appendChild(mini);
    state.mini = mini;

    // 定位: 选区右下,优先向下,超出则向上
    const range = state.currentRange;
    let rect = range?.getBoundingClientRect();
    if (!rect) rect = { bottom: 100, right: window.innerWidth / 2 + 180, top: 100, left: window.innerWidth / 2 - 180, width: 360, height: 0 };
    const miniW = 380;
    const miniH = 130;
    let top = rect.bottom + window.scrollY + 12;
    let left = rect.right + window.scrollX - miniW;
    if (left < 8) left = 8;
    if (top + miniH > window.scrollY + window.innerHeight) {
      top = rect.top + window.scrollY - miniH - 8;
    }
    if (top < window.scrollY + 8) top = window.scrollY + 8;
    mini.style.top = `${top}px`;
    mini.style.left = `${left}px`;

    const ta = mini.querySelector('textarea');
    const mic = mini.querySelector('.mic');
    const send = mini.querySelector('.send');
    const close = mini.querySelector('.close');

    ta.focus();
    autosize(ta);
    ta.addEventListener('input', () => autosize(ta));
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        submitMini();
      } else if (e.key === 'Escape') {
        closeMini();
      }
    });
    send.addEventListener('click', submitMini);
    mic.addEventListener('click', toggleMiniMic);
    close.addEventListener('click', closeMini);

    // 外部点击关闭
    setTimeout(() => {
      const onClick = (e) => {
        if (state.mini && !state.mini.contains(e.target) && !state.result?.contains(e.target)) {
          closeMini();
          document.removeEventListener('click', onClick, true);
        }
      };
      document.addEventListener('click', onClick, true);
    }, 100);

    function submitMini() {
      const question = ta.value.trim();
      if (!question) {
        ta.focus();
        return;
      }
      askSelection(sel, question, mini);
    }
  }

  // 打开迷你输入框(无选区模式 - 用于右键总结等)
  function openMiniNoSelection(preFill, onSubmit) {
    closeMini();
    closeResult();
    hideLens();

    const mini = document.createElement('div');
    mini.className = 'xiaoling-mini';
    mini.innerHTML = `
      <div class="mini-input" style="padding:4px 0;">
        <textarea placeholder="问点什么... (Shift+Enter 换行)"></textarea>
        <button class="mic" title="语音输入">${svg('<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/>')}</button>
        <button class="send" title="发送">${svg('<path d="M22 2L11 13"/><path d="M22 2L15 22l-4-9-9-4 20-7z"/>')}</button>
      </div>
    `;
    document.body.appendChild(mini);
    state.mini = mini;

    // 居中偏上显示
    const miniW = 380;
    const miniH = 100;
    const top = window.scrollY + 80;
    const left = window.scrollX + (window.innerWidth - miniW) / 2;
    mini.style.top = `${top}px`;
    mini.style.left = `${Math.max(8, left)}px`;

    const ta = mini.querySelector('textarea');
    const mic = mini.querySelector('.mic');
    const send = mini.querySelector('.send');

    if (preFill) ta.value = preFill;
    ta.focus();
    autosize(ta);
    ta.addEventListener('input', () => autosize(ta));
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        doSubmit();
      } else if (e.key === 'Escape') {
        closeMini();
      }
    });
    send.addEventListener('click', doSubmit);
    mic.addEventListener('click', toggleMiniMic);

    // 外部点击关闭
    setTimeout(() => {
      const onClick = (e) => {
        if (state.mini && !state.mini.contains(e.target) && !state.result?.contains(e.target)) {
          closeMini();
          document.removeEventListener('click', onClick, true);
        }
      };
      document.addEventListener('click', onClick, true);
    }, 100);

    function doSubmit() {
      const question = ta.value.trim();
      if (!question) { ta.focus(); return; }
      closeMini();
      if (onSubmit) onSubmit(question);
    }
  }

  function autosize(ta) {
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 100) + 'px';
  }

  function closeMini() {
    if (state.mini) { state.mini.remove(); state.mini = null; }
    stopMiniMic();
  }

  function closeResult() {
    if (state.result) { state.result.remove(); state.result = null; }
  }

  // ========== 选区提问 ==========
  async function askSelection(selection, question, anchorMini) {
    if (state.miniBusy) return;
    state.miniBusy = true;
    closeMini();
    closeResult();

    // 显示加载卡片
    showResultCard(selection, question, '');
    const resultEl = state.result;

    // 抓取网页上下文
    let context = null;
    try {
      context = {
        title: document.title,
        url: location.href,
        description: document.querySelector('meta[name="description"]')?.content || '',
        content: extractPageText()
      };
    } catch (e) {}

    // 组装消息:选区+问题
    const userMsg = `【网页选区】\n"""${selection}"""\n\n【我的问题】\n${question}`;

    try {
      const r = await send('ai:chatOnce', {
        messages: [{ role: 'user', content: userMsg }],
        context
      });
      if (!r?.ok) {
        updateResultCard(resultEl, `**出错了**: ${r?.error || '未知错误'}`);
      } else {
        updateResultCard(resultEl, r.data.text || '(无回答)');
      }
    } catch (e) {
      updateResultCard(resultEl, `**出错了**: ${e.message}`);
    } finally {
      state.miniBusy = false;
    }
  }

  // 无选区的提问(用于右键总结等)
  async function askNoSelection(question) {
    if (state.miniBusy) return;
    state.miniBusy = true;
    closeMini();
    closeResult();

    showResultCard('', question, '');
    const resultEl = state.result;

    let context = null;
    try {
      context = {
        title: document.title,
        url: location.href,
        description: document.querySelector('meta[name="description"]')?.content || '',
        content: extractPageText()
      };
    } catch (e) {}

    try {
      const r = await send('ai:chatOnce', {
        messages: [{ role: 'user', content: question }],
        context
      });
      if (!r?.ok) {
        updateResultCard(resultEl, `**出错了**: ${r?.error || '未知错误'}`);
      } else {
        updateResultCard(resultEl, r.data.text || '(无回答)');
      }
    } catch (e) {
      updateResultCard(resultEl, `**出错了**: ${e.message}`);
    } finally {
      state.miniBusy = false;
    }
  }

  function extractPageText() {
    const article = document.querySelector('article') || document.querySelector('main') || document.body;
    const clone = article.cloneNode(true);
    clone.querySelectorAll('script, style, nav, header, footer, aside, noscript, iframe, [role=navigation]').forEach(n => n.remove());
    return (clone.innerText || '').replace(/\s{3,}/g, '\n\n').trim().slice(0, 12000);
  }

  function showResultCard(selection, question, body) {
    const result = document.createElement('div');
    result.className = 'xiaoling-result';
    result.innerHTML = `
      <div class="result-head">
        <span>小零 · 回答</span>
        <div class="actions">
          <button data-act="open">在侧栏打开</button>
          <button data-act="copy">复制</button>
          <button data-act="close">关闭</button>
        </div>
      </div>
      <div class="result-body">
        <div class="typing"><span></span><span></span><span></span></div>
      </div>
    `;
    document.body.appendChild(result);
    state.result = result;
    state.resultSelection = selection;
    state.resultQuestion = question;

    // 定位: 屏幕中央偏上
    const w = 420, h = 320;
    const top = window.scrollY + Math.max(60, (window.innerHeight - h) / 2);
    const left = window.scrollX + Math.max(8, (window.innerWidth - w) / 2);
    result.style.top = `${top}px`;
    result.style.left = `${left}px`;

    // 操作
    result.querySelector('[data-act="close"]').addEventListener('click', closeResult);
    result.querySelector('[data-act="copy"]').addEventListener('click', () => {
      const body = result.querySelector('.result-body');
      navigator.clipboard?.writeText(body.innerText || '');
      const btn = result.querySelector('[data-act="copy"]');
      btn.textContent = '已复制';
      setTimeout(() => { btn.textContent = '复制'; }, 1500);
    });
    result.querySelector('[data-act="open"]').addEventListener('click', async () => {
      await send('ui:openSidePanel');
      setTimeout(() => {
        chrome.runtime.sendMessage({
          action: 'ui:fillQuestion',
          payload: { selection: state.resultSelection, question: state.resultQuestion }
        }).catch(() => {});
      }, 600);
      closeResult();
    });
  }

  function updateResultCard(result, text) {
    if (!result || !result.isConnected) return;
    const body = result.querySelector('.result-body');
    if (window.xlRenderMarkdown) {
      body.innerHTML = window.xlRenderMarkdown(text);
    } else {
      body.innerHTML = `<pre>${escapeHTML(text)}</pre>`;
    }
  }

  // ========== 迷你语音 ==========
  function toggleMiniMic(e) {
    e?.stopPropagation();
    if (state.recognizing) stopMiniMic();
    else startMiniMic();
  }

  function startMiniMic() {
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Rec) {
      showResultCard('', '当前浏览器不支持语音识别', '**错误**: 浏览器不支持 Web Speech API。请使用 Chrome / Edge 最新版。');
      return;
    }
    if (state.recognition) {
      try { state.recognition.onend = null; state.recognition.stop(); } catch {}
      state.recognition = null;
    }
    const rec = new Rec();
    rec.lang = 'zh-CN';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    const ta = state.mini?.querySelector('textarea');
    rec.onresult = (e) => {
      let text = '';
      let hasFinal = false;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        text += e.results[i][0].transcript;
        if (e.results[i].isFinal) hasFinal = true;
      }
      if (ta) {
        ta.value = text;
        autosize(ta);
      }

      // 自动发送: final 300ms / interim 1.5s 无新结果
      clearTimeout(state.voiceAutoSendTimer);
      state.voiceAutoSendTimer = setTimeout(() => {
        if (state.recognizing && ta && ta.value.trim()) {
          stopMiniMic();
          submitMiniFromMic();
        }
      }, hasFinal ? 300 : 1500);
    };
    rec.onerror = (e) => {
      console.warn('mini mic error', e.error || e);
      stopMiniMic();
    };
    rec.onend = () => {
      state.recognizing = false;
      state.mini?.querySelector('.mic')?.classList.remove('recording');
    };
    try {
      rec.start();
      state.recognition = rec;
      state.recognizing = true;
      state.mini?.querySelector('.mic')?.classList.add('recording');
    } catch (e) {
      console.warn('mini mic start failed', e);
    }
  }

  function stopMiniMic() {
    state.recognizing = false;
    state.mini?.querySelector('.mic')?.classList.remove('recording');
    clearTimeout(state.voiceAutoSendTimer);
    try {
      if (state.recognition) {
        state.recognition.onend = null;
        state.recognition.stop();
      }
    } catch {}
    state.recognition = null;
  }

  function submitMiniFromMic() {
    const ta = state.mini?.querySelector('textarea');
    if (!ta) return;
    const question = ta.value.trim();
    if (!question) return;
    const sel = state.currentSelection;
    if (sel) {
      askSelection(sel, question, state.mini);
    } else {
      // 无选区模式(右键总结等)
      closeMini();
      askNoSelection(question);
    }
  }

  // ========== 工具 ==========
  function escapeHTML(s = '') {
    return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  // ========== 事件 ==========
  document.addEventListener('selectionchange', debounce(updateLens, 80));

  // 点击外部隐藏 lens
  document.addEventListener('mousedown', (e) => {
    if (state.lens && !state.lens.contains(e.target)) {
      setTimeout(() => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed) hideLens();
      }, 50);
    }
  });

  // 滚动时暂时隐藏,滚动结束后重新检测
  window.addEventListener('scroll', () => {
    if (state.lens && !state.lens.classList.contains('dismiss')) {
      state.lens.style.display = 'none';
    }
    clearTimeout(state.scrollHideTimer);
    state.scrollHideTimer = setTimeout(() => {
      updateLens();
    }, 150);
  }, { passive: true });

  // 接收后台消息
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.action === 'ui:fillQuestion') {
      // 用户在 content 选中后,在侧边栏点"在侧栏打开"
    }
    if (msg?.action === 'content:closeAll') {
      closeMini();
      closeResult();
      hideLens();
    }
  });

  // 拉取设置(决定是否启用)
  send('config:get').then((r) => {
    if (r?.ok) {
      state.settings = r.data.settings;
      state.enabled = r.data.settings.autoInject !== false;
    }
  });

  // 监听 storage 变化
  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area === 'local' && changes.settings) {
      const ns = changes.settings.newValue;
      if (ns) {
        state.settings = ns;
        state.enabled = ns.autoInject !== false;
        if (!state.enabled) {
          closeMini();
          closeResult();
          hideLens();
        }
      }
    }
  });
})();
