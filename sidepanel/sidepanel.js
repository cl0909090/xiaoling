// Side Panel 主逻辑

import { renderMarkdown, plainText } from '../lib/markdown.js';
import { uuid, copyToClipboard, debounce } from '../lib/utils.js';

const $ = sel => document.querySelector(sel);

// 状态
const state = {
  profile: null,
  settings: null,
  presets: null,
  history: [],
  conversation: [], // {role, content}
  pageContext: null,
  includeContext: false,
  loading: false,
  currentSessionId: null,
  recognition: null,
  recognizing: false,
  voiceAutoSendTimer: null,
  voiceLastResult: '',
  speaking: false
};

// ============ DOM 引用 ============
const els = {
  messages: $('#messages'),
  empty: $('#empty-state'),
  input: $('#input'),
  btnSend: $('#btn-send'),
  btnMic: $('#btn-mic'),
  btnNew: $('#btn-new'),
  btnHistory: $('#btn-history'),
  btnSettings: $('#btn-settings'),
  modelSelect: $('#model-select'),
  contextBar: $('#context-bar'),
  ctxTitle: $('#ctx-title'),
  ctxUrl: $('#ctx-url'),
  ctxToggle: $('#ctx-toggle'),
  hint: $('#hint'),
  drawer: $('#drawer'),
  drawerMask: $('#drawer-mask'),
  drawerBody: $('#drawer-body'),
  drawerClose: $('#drawer-close'),
  historyDrawer: $('#history-drawer'),
  historyMask: $('#history-mask'),
  historyBody: $('#history-body'),
  historyClose: $('#history-close')
};

// ============ 初始化 ============
async function init() {
  await loadConfig();
  await loadHistory();
  bindEvents();
  await refreshPageContext();
  checkUnconfigured();
  // 监听 TTS 事件，朗读结束时自动恢复按钮
  if (chrome.tts) {
    chrome.tts.onEvent.addListener((event) => {
      if (event.type === 'end' || event.type === 'interrupted' || event.type === 'cancelled' || event.type === 'error') {
        state.speaking = false;
        // 恢复所有朗读按钮
        document.querySelectorAll('.speak-btn').forEach(btn => {
          btn.innerHTML = '🔊 朗读';
        });
      }
    });
  }
}

async function checkUnconfigured() {
  const r = await chrome.runtime.sendMessage({ action: 'config:isConfigured' });
  if (!r?.data?.configured) {
    // 引导去配置
    addSystemBubble('欢迎使用小零!请先在右上角"设置"中配置你的 API Key。也可以点击 <a href="#" id="goto-onboard">这里</a> 开始。');
    document.getElementById('goto-onboard')?.addEventListener('click', (e) => {
      e.preventDefault();
      chrome.tabs.create({ url: chrome.runtime.getURL('onboarding/welcome.html') });
    });
  }
}

async function loadConfig() {
  const r = await chrome.runtime.sendMessage({ action: 'config:get' });
  if (!r?.ok) return;
  state.profiles = r.data.profiles;
  state.activeProfileId = r.data.activeProfileId;
  state.profile = r.data.profiles.find(p => p.id === r.data.activeProfileId) || r.data.profiles[0];
  state.settings = r.data.settings;
  state.presets = r.data.providerPresets;
  renderModelSelect();
}

function renderModelSelect() {
  if (!state.profile) {
    els.modelSelect.innerHTML = '<option value="">未配置</option>';
    return;
  }
  const preset = state.presets?.[state.profile.provider];
  const models = preset?.modelOptions || [];
  const current = state.profile.model;
  let html = '';
  // 当前 profile 的所有 profile (可切换)
  state.profiles?.forEach(p => {
    html += `<option value="${p.id}" ${p.id === state.activeProfileId ? 'selected' : ''}>${p.name || p.model}</option>`;
  });
  els.modelSelect.innerHTML = html;
}

async function loadHistory() {
  const r = await chrome.runtime.sendMessage({ action: 'history:list' });
  if (r?.ok) state.history = r.data || [];
}

function bindEvents() {
  els.btnSend.addEventListener('click', sendMessage);
  els.input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });
  els.input.addEventListener('input', autosize);
  els.btnNew.addEventListener('click', startNewConversation);
  els.btnHistory.addEventListener('click', (e) => { e.stopPropagation(); openHistory(); });
  els.btnSettings.addEventListener('click', (e) => { e.stopPropagation(); openSettings(); });
  els.historyClose.addEventListener('click', (e) => { e.stopPropagation(); closeHistory(); });
  els.historyClose.addEventListener('mousedown', (e) => { e.stopPropagation(); e.preventDefault(); closeHistory(); });
  els.historyMask.addEventListener('click', closeHistory);
  els.historyMask.addEventListener('mousedown', (e) => { if (e.target === els.historyMask) closeHistory(); });
  els.drawerClose.addEventListener('click', (e) => { e.stopPropagation(); closeSettings(); });
  els.drawerClose.addEventListener('mousedown', (e) => { e.stopPropagation(); e.preventDefault(); closeSettings(); });
  els.drawerMask.addEventListener('click', closeSettings);
  els.drawerMask.addEventListener('mousedown', (e) => { if (e.target === els.drawerMask) closeSettings(); });

  // ESC 关闭
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!els.historyDrawer.hidden) closeHistory();
      if (!els.drawer.hidden) closeSettings();
    }
  });
  els.btnMic.addEventListener('click', toggleVoiceInput);
  els.ctxToggle.addEventListener('click', () => {
    state.includeContext = !state.includeContext;
    els.ctxToggle.classList.toggle('off', !state.includeContext);
  });
  els.modelSelect.addEventListener('change', async (e) => {
    const id = e.target.value;
    await chrome.runtime.sendMessage({ action: 'config:setActive', payload: { id } });
    await loadConfig();
  });
  // 快捷问题
  document.addEventListener('click', (e) => {
    const t = e.target.closest('.quick');
    if (t) {
      const q = t.dataset.q;
      if (q) {
        els.input.value = q;
        sendMessage();
      }
    }
  });
  // 消息操作
  els.messages.addEventListener('click', handleBubbleAction);
  // 后台消息
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg?.action === 'ui:openVoiceFloat') { openVoiceInput(); sendResponse({ ok: true }); }
    if (msg?.action === 'ui:fillQuestion' && msg.payload?.question) {
      // 从选区提问"在侧栏打开"时回填
      els.input.value = msg.payload.question;
      autosize();
      els.input.focus();
      sendResponse({ ok: true });
    }
    if (msg?.action === 'ui:triggerQuick' && msg.payload?.action) {
      const map = {
        summary: '请用中文总结当前网页,输出 Markdown 纲要',
        outline: '请用 Markdown 输出当前网页的章节大纲',
        keypoints: '提取当前网页的 5 个关键要点',
        translate: '请将当前网页正文翻译为中文',
        explain: '请用通俗的中文解释当前网页'
      };
      if (map[msg.payload.action]) {
        els.input.value = map[msg.payload.action];
        sendResponse({ ok: true });
        // 延迟发送,确保 pageContext 已加载
        setTimeout(() => sendMessage(), 500);
      } else {
        sendResponse({ ok: false });
      }
    }
  });
}

function handleBubbleAction(e) {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  const id = btn.dataset.id;
  const bubble = document.querySelector(`[data-msg-id="${id}"]`);
  if (!bubble) return;
  const md = bubble.dataset.raw || '';
  if (action === 'copy') {
    copyToClipboard(md);
    btn.textContent = '已复制';
    setTimeout(() => { btn.innerHTML = btnOrig(btn); }, 1500);
  } else if (action === 'regenerate') {
    // 移除最后一条 AI 消息,重发上一条用户消息
    const lastUser = [...state.conversation].reverse().find(m => m.role === 'user');
    if (lastUser) {
      state.conversation = state.conversation.filter(m => !(m.role === 'assistant' && m.content === md));
      bubble.remove();
      els.input.value = lastUser.content;
      sendMessage();
    }
  } else if (action === 'speak') {
    if (state.speaking) {
      chrome.runtime.sendMessage({ action: 'tts:stop' });
      state.speaking = false;
      btn.innerHTML = '🔊 朗读';
    } else {
      chrome.runtime.sendMessage({ action: 'tts:speak', payload: { text: plainText(md) } });
      state.speaking = true;
      btn.innerHTML = '⏹ 停止';
    }
  }
}

function btnOrig(btn) {
  if (btn.classList.contains('copy-btn')) return '📋 复制';
  if (btn.classList.contains('regen-btn')) return '🔄 重新生成';
  if (btn.classList.contains('speak-btn')) return '🔊 朗读';
  return btn.textContent;
}

function autosize() {
  els.input.style.height = 'auto';
  els.input.style.height = Math.min(els.input.scrollHeight, 120) + 'px';
}

function startNewConversation() {
  state.conversation = [];
  state.currentSessionId = null;
  els.messages.innerHTML = '';
  els.messages.appendChild(els.empty);
  els.empty.style.display = '';
}

function addUserBubble(text) {
  hideEmpty();
  const div = document.createElement('div');
  div.className = 'message user';
  const id = `m_${uuid()}`;
  div.dataset.msgId = id;
  div.innerHTML = `
    <div class="avatar">你</div>
    <div class="bubble">${escapeHTML(text)}</div>
  `;
  els.messages.appendChild(div);
  scrollToBottom();
  return id;
}

function addAIBubble() {
  hideEmpty();
  const div = document.createElement('div');
  div.className = 'message ai';
  const id = `m_${uuid()}`;
  div.dataset.msgId = id;
  div.dataset.raw = '';
  div.innerHTML = `
    <div class="avatar">
      <svg viewBox="0 0 16 16" width="16" height="16"><circle cx="8" cy="8" r="6" fill="#5BE9E9"/><circle cx="8" cy="8" r="3" fill="#0B1020"/></svg>
    </div>
    <div class="bubble">
      <div class="typing"><span></span><span></span><span></span></div>
    </div>
  `;
  els.messages.appendChild(div);
  scrollToBottom();
  return div;
}

function addSystemBubble(text) {
  hideEmpty();
  const div = document.createElement('div');
  div.className = 'message system';
  div.innerHTML = `
    <div class="avatar">⚠</div>
    <div class="bubble">${text}</div>
  `;
  els.messages.appendChild(div);
  scrollToBottom();
}

function updateAIBubble(div, text, final = false) {
  const bubble = div.querySelector('.bubble');
  bubble.innerHTML = renderMarkdown(text);
  // 添加操作按钮
  if (final) {
    div.dataset.raw = text;
    const actions = document.createElement('div');
    actions.className = 'bubble-actions';
    actions.innerHTML = `
      <button data-action="copy" data-id="${div.dataset.msgId}" class="copy-btn">📋 复制</button>
      <button data-action="regenerate" data-id="${div.dataset.msgId}" class="regen-btn">🔄 重新生成</button>
      <button data-action="speak" data-id="${div.dataset.msgId}" class="speak-btn">🔊 朗读</button>
    `;
    bubble.appendChild(actions);
  }
  scrollToBottom();
}

function hideEmpty() {
  if (els.empty?.parentElement) {
    els.empty.style.display = 'none';
  }
}

function scrollToBottom() {
  requestAnimationFrame(() => {
    els.messages.scrollTop = els.messages.scrollHeight;
  });
}

function escapeHTML(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// ============ 发送消息 ============
async function sendMessage() {
  if (state.loading) return;
  const text = els.input.value.trim();
  if (!text) return;

  if (!state.profile) {
    addSystemBubble('请先在设置中配置 AI。');
    openSettings();
    return;
  }

  state.loading = true;
  els.btnSend.disabled = true;
  els.input.value = '';
  autosize();

  addUserBubble(text);
  state.conversation.push({ role: 'user', content: text });

  const aiBubble = addAIBubble();
  let acc = '';

  try {
    // 抓取上下文: 仅在用户消息中包含"总结/网页/查看"关键词,或手动开启 includeContext 时才注入
    let context = null;
    const kw = /总结|网页|查看/;
    const useContext = (state.includeContext || kw.test(text)) && state.pageContext;
    if (useContext) {
      context = state.pageContext;
    }
    // 走后台
    const r = await chrome.runtime.sendMessage({
      action: 'ai:chatOnce',
      payload: {
        messages: state.conversation,
        context
      }
    });
    if (!r?.ok) {
      updateAIBubble(aiBubble, `**出错了**: ${r?.error || '未知错误'}`, true);
    } else {
      acc = r.data.text || '';
      updateAIBubble(aiBubble, acc, true);
      state.conversation.push({ role: 'assistant', content: acc });
      await saveCurrentHistory();
    }
  } catch (e) {
    updateAIBubble(aiBubble, `**出错了**: ${e.message}`, true);
  } finally {
    state.loading = false;
    els.btnSend.disabled = false;
    els.input.focus();
  }
}

async function saveCurrentHistory() {
  if (!state.conversation.length) return;
  if (!state.currentSessionId) {
    // 新建
    const firstUser = state.conversation.find(m => m.role === 'user');
    const r = await chrome.runtime.sendMessage({
      action: 'history:add',
      payload: {
        entry: {
          title: firstUser?.content?.slice(0, 40) || '新对话',
          profileId: state.activeProfileId,
          messages: state.conversation
        }
      }
    });
    if (r?.ok) state.currentSessionId = r.data.id;
  } else {
    await chrome.runtime.sendMessage({
      action: 'history:update',
      payload: { id: state.currentSessionId, patch: { messages: state.conversation } }
    });
  }
  await loadHistory();
}

// ============ 抓取网页上下文 ============
async function refreshPageContext() {
  try {
    const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const tab = tabs[0] || (await chrome.tabs.query({ active: true }))[0];
    if (!tab?.id) {
      console.warn('[sidepanel] no active tab found');
      return;
    }
    // 跳过 chrome:// / edge:// / about: 等特殊页面
    if (!/^https?:/i.test(tab.url || '')) {
      els.contextBar.hidden = true;
      state.pageContext = null;
      return;
    }
    let res;
    try {
      res = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: extractPageContextInPage
      });
    } catch (e) {
      console.warn('[sidepanel] executeScript failed:', e.message);
      return;
    }
    const ctx = res?.[0]?.result;
    if (ctx && (ctx.title || ctx.content)) {
      state.pageContext = ctx;
      els.ctxTitle.textContent = ctx.title || '(无标题)';
      els.ctxUrl.textContent = ctx.url || '';
      els.contextBar.hidden = false;
      els.ctxToggle.classList.toggle('off', !state.includeContext);
    } else {
      els.contextBar.hidden = true;
      state.pageContext = null;
    }
  } catch (e) {
    console.warn('[sidepanel] refreshPageContext failed:', e);
  }
}

// 在被注入页面执行的函数 - 不能用闭包变量
function extractPageContextInPage() {
  const w = window;
  const article = w.document.querySelector('article') || w.document.querySelector('main') || w.document.body;
  const title = w.document.title;
  const url = w.location.href;
  const desc = w.document.querySelector('meta[name="description"]')?.content || '';
  const clone = (article || w.document.body).cloneNode(true);
  clone.querySelectorAll('script, style, nav, header, footer, aside, noscript, iframe, [role=navigation], svg, form, button').forEach(n => n.remove());
  const text = (clone.innerText || '').replace(/\s{3,}/g, '\n\n').trim().slice(0, 24000);
  return { title, url, description: desc, content: text };
}

// 监听 tab 变化
chrome.tabs?.onActivated?.addListener(refreshPageContext);
chrome.tabs?.onUpdated?.addListener((tabId, info) => {
  if (info.status === 'complete') refreshPageContext();
});

// ============ 语音输入 ============
function getRecognition() {
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Rec) return null;
  if (state.recognition) return state.recognition;
  const rec = new Rec();
  rec.lang = 'zh-CN';
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  rec.onresult = (e) => {
    let text = '';
    let hasFinal = false;
    for (let i = e.resultIndex; i < e.results.length; i++) {
      text += e.results[i][0].transcript;
      if (e.results[i].isFinal) hasFinal = true;
    }
    els.input.value = text;
    autosize();

    // 自动发送: 收到 final 结果 300ms 后发送; 若持续有 interim,1.5s 没新结果就发送
    clearTimeout(state.voiceAutoSendTimer);
    if (hasFinal) {
      state.voiceAutoSendTimer = setTimeout(() => {
        if (state.recognizing && els.input.value.trim()) {
          stopVoiceInput();
          sendMessage();
        }
      }, 300);
    } else {
      state.voiceAutoSendTimer = setTimeout(() => {
        if (state.recognizing && els.input.value.trim()) {
          stopVoiceInput();
          sendMessage();
        }
      }, 1500);
    }
  };
  rec.onerror = (e) => {
    console.warn('rec error', e.error || e);
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
      addSystemBubble('麦克风权限被拒绝,请在浏览器地址栏左侧允许麦克风。');
    }
    stopVoiceInput();
  };
  rec.onend = () => {
    // 浏览器自动结束(静音超时)时,只清状态,不要再次 stop()
    state.recognizing = false;
    els.btnMic.classList.remove('recording');
  };
  state.recognition = rec;
  return rec;
}

function toggleVoiceInput() {
  if (state.recognizing) {
    stopVoiceInput();
  } else {
    startVoiceInput();
  }
}

function startVoiceInput() {
  const rec = getRecognition();
  if (!rec) {
    addSystemBubble('当前浏览器不支持语音识别 API (webkitSpeechRecognition)。请使用 Chrome / Edge 最新版。');
    return;
  }
  try {
    rec.start();
    state.recognizing = true;
    els.btnMic.classList.add('recording');
  } catch (e) {
    // 已经在运行,忽略
    if (!String(e).includes('already started')) {
      addSystemBubble('启动语音识别失败: ' + e.message);
    }
  }
}

function stopVoiceInput() {
  state.recognizing = false;
  els.btnMic.classList.remove('recording');
  clearTimeout(state.voiceAutoSendTimer);
  try {
    if (state.recognition) {
      state.recognition.onend = null; // 避免清状态时再次触发
      state.recognition.stop();
    }
  } catch {}
  // 用完丢弃,下次重新创建避免状态污染
  state.recognition = null;
}

// ============ 设置抽屉 ============
function openSettings() {
  renderSettings();
  els.drawer.hidden = false;
  els.drawerMask.hidden = false;
}

function closeSettings() {
  els.drawer.hidden = true;
  els.drawerMask.hidden = true;
}

function renderSettings() {
  const p = state.profile || {};
  const s = state.settings || {};
  els.drawerBody.innerHTML = `
    <div class="drawer-section">
      <h3>当前配置</h3>
      <div class="field">
        <label class="field-inline">名称</label>
        <input type="text" id="s-name" value="${escapeHTML(p.name || '默认配置')}" />
      </div>
      <div class="field">
        <span>提供商</span>
        <select id="s-provider">${Object.entries(state.presets || {}).map(([k, v]) => `<option value="${k}" ${k === p.provider ? 'selected' : ''}>${v.label}</option>`).join('')}</select>
      </div>
      <div class="field">
        <span>Base URL</span>
        <input type="text" id="s-baseURL" value="${escapeHTML(p.baseURL || '')}" />
      </div>
      <div class="field">
        <span>API Key</span>
        <input type="password" id="s-apiKey" value="${escapeHTML(p.apiKey || '')}" autocomplete="off" />
      </div>
      <div class="field">
        <span>模型</span>
        <input type="text" id="s-model" value="${escapeHTML(p.model || '')}" />
      </div>
      <div class="btn-row">
        <button class="btn-small" id="s-test">测试</button>
        <button class="btn-small ghost" id="s-save">保存</button>
      </div>
      <div id="s-status" style="margin-top:8px;font-size:12px;"></div>
    </div>

    <div class="drawer-section">
      <h3>通用</h3>
      <label class="field-inline"><input type="checkbox" id="s-autoInject" ${s.autoInject ? 'checked' : ''}><span>网页自动注入选区光标</span></label>
      <label class="field-inline"><input type="checkbox" id="s-tts" ${s.tts?.enabled ? 'checked' : ''}><span>朗读 AI 回答</span></label>
    </div>

    <div class="drawer-section">
      <h3>高级</h3>
      <button class="btn-small ghost" id="s-clearHist">清空历史</button>
      <button class="btn-small ghost" id="s-openOnboard" style="margin-left:6px;">打开引导页</button>
    </div>
  `;

  document.getElementById('s-test').addEventListener('click', async () => {
    const profile = getProfileFromForm();
    const r = await chrome.runtime.sendMessage({ action: 'config:test', payload: { profile } });
    document.getElementById('s-status').textContent = r?.ok ? '✓ 连通性正常' : '✗ ' + (r?.error || '失败');
    document.getElementById('s-status').style.color = r?.ok ? 'var(--good)' : 'var(--bad)';
  });
  document.getElementById('s-save').addEventListener('click', saveSettingsForm);
  document.getElementById('s-clearHist').addEventListener('click', async () => {
    if (!confirm('确认清空全部历史对话?')) return;
    await chrome.runtime.sendMessage({ action: 'history:clear' });
    state.history = [];
    renderHistory();
  });
  document.getElementById('s-openOnboard').addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('onboarding/welcome.html') });
  });
}

function getProfileFromForm() {
  return {
    id: state.profile?.id || 'default',
    name: document.getElementById('s-name').value.trim() || '默认',
    provider: document.getElementById('s-provider').value,
    baseURL: document.getElementById('s-baseURL').value.trim(),
    apiKey: document.getElementById('s-apiKey').value.trim(),
    model: document.getElementById('s-model').value.trim()
  };
}

async function saveSettingsForm() {
  const profile = getProfileFromForm();
  const r1 = await chrome.runtime.sendMessage({ action: 'config:saveProfile', payload: { profile } });
  if (!r1?.ok) {
    document.getElementById('s-status').textContent = '保存失败: ' + r1.error;
    return;
  }
  const newSettings = {
    autoInject: document.getElementById('s-autoInject').checked,
    tts: {
      enabled: document.getElementById('s-tts').checked,
      rate: state.settings?.tts?.rate || 1.0,
      pitch: state.settings?.tts?.pitch || 1.0
    }
  };
  await chrome.runtime.sendMessage({ action: 'config:saveSettings', payload: { settings: newSettings } });
  await loadConfig();
  document.getElementById('s-status').textContent = '✓ 已保存';
  document.getElementById('s-status').style.color = 'var(--good)';
  setTimeout(closeSettings, 600);
}

// ============ 历史 ============
function openHistory() {
  renderHistory();
  els.historyDrawer.hidden = false;
  els.historyMask.hidden = false;
}

function closeHistory() {
  els.historyDrawer.hidden = true;
  els.historyMask.hidden = true;
}

function renderHistory() {
  if (!state.history.length) {
    els.historyBody.innerHTML = '<div style="color:var(--fg-2);text-align:center;padding:30px 0;font-size:13px;">暂无历史对话</div>';
    return;
  }
  els.historyBody.innerHTML = state.history.map(h => `
    <div class="history-item" data-id="${h.id}">
      <div class="h-title">${escapeHTML(h.title || '未命名')}</div>
      <div class="h-meta">
        <span>${h.messages?.length || 0} 条消息</span>
        <span>${new Date(h.updatedAt).toLocaleString('zh-CN')}</span>
      </div>
      <div class="h-actions">
        <button data-act="load">载入</button>
        <button data-act="delete">删除</button>
      </div>
    </div>
  `).join('');
  els.historyBody.querySelectorAll('.history-item').forEach(item => {
    const id = item.dataset.id;
    item.querySelector('[data-act="load"]').addEventListener('click', (e) => {
      e.stopPropagation();
      loadHistoryInto(id);
      closeHistory();
    });
    item.querySelector('[data-act="delete"]').addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!confirm('删除该对话?')) return;
      await chrome.runtime.sendMessage({ action: 'history:delete', payload: { id } });
      await loadHistory();
      renderHistory();
    });
  });
}

async function loadHistoryInto(id) {
  const h = state.history.find(x => x.id === id);
  if (!h) return;
  state.currentSessionId = id;
  state.conversation = h.messages || [];
  els.messages.innerHTML = '';
  if (!state.conversation.length) {
    els.messages.appendChild(els.empty);
    els.empty.style.display = '';
    return;
  }
  for (const m of state.conversation) {
    if (m.role === 'user') {
      addUserBubble(m.content);
    } else if (m.role === 'assistant') {
      const div = addAIBubble();
      updateAIBubble(div, m.content, true);
    } else if (m.role === 'system') {
      addSystemBubble(m.content);
    }
  }
}

init();
