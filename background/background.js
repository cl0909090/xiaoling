// Service Worker 入口
// 负责: 1) 消息路由 2) AI 调用编排 3) 侧边栏管理 4) 右键菜单

import { register, dispatch } from './messaging/MessageRouter.js';
import { configStore, PROVIDER_PRESETS } from './storage/ConfigStore.js';
import { historyStore } from './storage/HistoryStore.js';
import { AIClient } from './ai/AIClient.js';
import { PromptBuilder, QUICK_ACTIONS } from './ai/PromptBuilder.js';
import { uuid } from '../lib/utils.js';

// ========== 注册消息 handler ==========

register('config:get', async () => {
  const all = await configStore.getAll();
  return {
    profiles: all.profiles,
    activeProfileId: all.activeProfileId,
    settings: all.settings,
    providerPresets: PROVIDER_PRESETS
  };
});

register('config:saveProfile', async ({ profile }) => {
  return await configStore.saveProfile(profile);
});

register('config:deleteProfile', async ({ id }) => {
  return await configStore.deleteProfile(id);
});

register('config:setActive', async ({ id }) => {
  await configStore.setActiveProfile(id);
  return { ok: true };
});

register('config:saveSettings', async ({ settings }) => {
  await configStore.saveSettings(settings);
  return { ok: true };
});

register('config:isConfigured', async () => {
  return { configured: await configStore.isConfigured() };
});

register('config:test', async ({ profile }) => {
  const client = new AIClient(profile);
  return await client.test();
});

register('history:list', async () => await historyStore.list());
register('history:get', async ({ id }) => await historyStore.get(id));
register('history:add', async ({ entry }) => await historyStore.add(entry));
register('history:update', async ({ id, patch }) => await historyStore.update(id, patch));
register('history:delete', async ({ id }) => { await historyStore.remove(id); return { ok: true }; });
register('history:clear', async () => { await historyStore.clear(); return { ok: true }; });

// AI 对话
register('ai:chatOnce', async ({ messages, context, profileId }) => {
  const profile = profileId
    ? (await configStore.getAll()).profiles.find(p => p.id === profileId)
    : await configStore.getActiveProfile();
  if (!profile) throw new Error('NO_PROFILE');
  if (!profile.apiKey && profile.provider !== 'ollama') throw new Error('MISSING_API_KEY');

  const client = new AIClient(profile);

  const pb = new PromptBuilder();
  pb.withSystem();
  if (context?.url || context?.title) {
    pb.withPageContext(context);
  }
  pb.withHistory(messages || []);

  const finalMessages = pb.build();

  let text = '';
  for await (const chunk of client.chat({ messages: finalMessages })) {
    text += chunk;
  }
  return { text, profile: { id: profile.id, provider: profile.provider, model: profile.model } };
});

// 快速动作
register('ai:quick', async ({ action, context, profileId }) => {
  const preset = QUICK_ACTIONS[action];
  if (!preset) throw new Error('UNKNOWN_QUICK_ACTION');
  return await dispatch('ai:chatOnce', {
    messages: [{ role: 'user', content: preset.prompt }],
    context,
    profileId
  }, null);
});

// 抓取当前 tab 的网页内容
register('tab:extractContent', async (_, sender) => {
  const tabId = sender?.tab?.id;
  if (!tabId) {
    // 尝试从 sender.url 获取
    return { error: 'NO_TAB' };
  }
  try {
    const res = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        // 该函数在 content script 中执行,这里直接复用
        const w = window;
        const article = w.document.querySelector('article') || w.document.querySelector('main') || w.document.body;
        const title = w.document.title;
        const url = w.location.href;
        const desc = w.document.querySelector('meta[name="description"]')?.content || '';
        // 简易正文提取
        const clone = (article || w.document.body).cloneNode(true);
        clone.querySelectorAll('script, style, nav, header, footer, aside, noscript, iframe, [role=navigation]').forEach(n => n.remove());
        const text = (clone.innerText || '').replace(/\s{3,}/g, '\n\n').trim().slice(0, 24000);
        return { title, url, description: desc, content: text };
      }
    });
    return res?.[0]?.result || { error: 'EMPTY' };
  } catch (e) {
    return { error: e.message };
  }
});

// 打开 Side Panel
register('ui:openSidePanel', async (_, sender) => {
  const tabId = sender?.tab?.id || (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id;
  if (!tabId) return { error: 'NO_TAB' };
  try {
    await chrome.sidePanel.open({ tabId });
    return { ok: true };
  } catch (e) {
    return { error: e.message };
  }
});

// 通知
register('notify', async ({ title, message }) => {
  try {
    await chrome.notifications.create({
      type: 'basic',
      iconUrl: chrome.runtime.getURL('assets/icon-128.png'),
      title: title || '小零',
      message: message || ''
    });
  } catch (e) {
    console.warn('notify failed', e);
  }
  return { ok: true };
});

// Content 脚本中"在侧栏打开"回填问题
chrome.runtime?.onMessage?.addListener((msg, sender, sendResponse) => {
  if (msg?.action === 'ui:openVoiceFloat' || msg?.action === 'ui:fillQuestion') {
    chrome.runtime.sendMessage(msg).catch(() => {});
  }
});

// TTS
register('tts:speak', async ({ text, rate, pitch }) => {
  try {
    await chrome.tts.stop();
    chrome.tts.speak(text, {
      rate: rate || 1.0,
      pitch: pitch || 1.0,
      lang: 'zh-CN',
      enqueue: false
    });
    return { ok: true };
  } catch (e) {
    return { error: e.message };
  }
});

register('tts:stop', async () => {
  try { chrome.tts.stop(); } catch {}
  return { ok: true };
});

// ========== 监听消息 ==========
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.action) return false;

  // 转发类消息(不需要返回值的)
  if (msg.action === 'ui:openVoiceFloat' || msg.action === 'ui:fillQuestion' || msg.action === 'ui:triggerQuick') {
    chrome.runtime.sendMessage(msg).catch(() => {});
    sendResponse({ ok: true });
    return false;
  }

  (async () => {
    try {
      const result = await dispatch(msg.action, msg.payload, sender);
      try { sendResponse(result); } catch (e) { console.warn('sendResponse failed', e); }
    } catch (e) {
      console.error('[bg] dispatch error', e);
      try { sendResponse({ ok: false, error: e?.message || String(e) }); } catch {}
    }
  })();
  return true; // 保持消息通道
});

// ========== 监听长连接(用于将来流式) ==========
chrome.runtime.onConnect.addListener((port) => {
  port.onMessage.addListener(async (msg) => {
    if (!msg || !msg.action) return;
    const result = await dispatch(msg.action, msg.payload, { ...port, tab: port.sender?.tab });
    port.postMessage({ action: msg.action, ...result });
  });
});

// ========== 图标点击 - 打开侧边栏 ==========
chrome.action.onClicked.addListener(async (tab) => {
  try {
    if (chrome.sidePanel?.open) {
      await chrome.sidePanel.open({ tabId: tab.id });
    } else {
      // 降级: 打开 onboarding
      await chrome.tabs.create({ url: chrome.runtime.getURL('onboarding/welcome.html') });
    }
  } catch (e) {
    console.warn('open side panel failed', e);
  }
});

// 首次安装: 打开欢迎页
chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === 'install') {
    try {
      await chrome.tabs.create({ url: chrome.runtime.getURL('onboarding/welcome.html') });
    } catch {}
  }
  // 安装/更新时清除旧菜单
  try {
    await chrome.contextMenus.removeAll();
    console.log('[XiaoQ] onInstalled: menus cleared');
  } catch (e) {
    console.warn('[XiaoQ] onInstalled removeAll failed', e);
  }
});

chrome.contextMenus?.onClicked.addListener(async (info, tab) => {
  if (!tab?.id) return;
  try {
    if (info.menuItemId === 'xiaoling-summary') {
      // 打开侧边栏并触发总结(多次重试,确保侧边栏已加载)
      if (chrome.sidePanel?.open) await chrome.sidePanel.open({ tabId: tab.id });
      const trySend = (retries) => {
        chrome.runtime.sendMessage({ action: 'ui:triggerQuick', payload: { action: 'summary' } })
          .then(() => { /* 发送成功 */ })
          .catch(() => {
            if (retries > 0) setTimeout(() => trySend(retries - 1), 600);
          });
      };
      setTimeout(() => trySend(5), 800);
    }
  } catch (e) {
    console.warn('context menu handler failed', e);
  }
});

// 快捷键
chrome.commands?.onCommand.addListener(async (command) => {
  if (command === 'toggle-voice-float') {
    const tab = (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
    if (tab?.id && chrome.sidePanel?.open) {
      await chrome.sidePanel.open({ tabId: tab.id });
      setTimeout(() => {
        chrome.runtime.sendMessage({ action: 'ui:openVoiceFloat' }).catch(() => {});
      }, 400);
    }
  }
});

// 清理旧菜单并重建
(async () => {
  try {
    await chrome.contextMenus.removeAll();
    console.log('[XiaoQ] contextMenus cleared');
  } catch (e) {
    console.warn('[XiaoQ] removeAll failed', e);
  }
  try {
    chrome.contextMenus.create({
      id: 'xiaoling-summary',
      title: '用小零总结当前网页',
      contexts: ['page']
    });
  } catch (e) {
    console.warn('[XiaoQ] create menu failed', e);
  }
})();

console.log('[XiaoQ] service worker started');
