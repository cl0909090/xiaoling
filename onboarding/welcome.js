// Onboarding - 首次配置 API

const $ = sel => document.querySelector(sel);

const els = {
  provider: $('#provider'),
  baseURL: $('#baseURL'),
  apiKey: $('#apiKey'),
  modelWrap: $('#model-wrap'),
  modelBtn: $('#model-btn'),
  modelLabel: $('#model-btn .custom-select-label'),
  modelDrop: $('#model-drop'),
  form: $('#config-form'),
  testBtn: $('#test-btn'),
  status: $('#status'),
  autoInject: $('#autoInject'),
  openOptions: $('#open-options')
};

let presets = {};
let selectedModel = '';

async function init() {
  const res = await chrome.runtime.sendMessage({ action: 'config:get' });
  if (res?.ok && res.data?.providerPresets) {
    presets = res.data.providerPresets;
    renderProviderOptions();
    const active = res.data.profiles.find(p => p.id === res.data.activeProfileId) || res.data.profiles[0];
    if (active) {
      els.provider.value = active.provider;
      updateModelList();
      els.baseURL.value = active.baseURL;
      els.apiKey.value = active.apiKey;
      if (active.model) selectModel(active.model);
    }
    if (res.data.settings) {
      els.autoInject.checked = res.data.settings.autoInject;
    }
  } else {
    console.error('[onboarding] config:get failed', res);
    const err = res?.error || '未收到响应(SW 可能未启动,请确认扩展已开启)';
    setStatus('读取配置失败: ' + err + ' — 请点击 edge://extensions 中的"重新加载"按钮后再试', 'err');
  }
}

function renderProviderOptions() {
  els.provider.innerHTML = Object.entries(presets)
    .map(([k, v]) => `<option value="${k}">${v.label}</option>`)
    .join('');
}

function updateModelList() {
  const preset = presets[els.provider.value];
  if (!preset) return;
  els.baseURL.value = preset.baseURL;
  const models = preset.modelOptions || [];
  els.modelDrop.innerHTML = models
    .map(m => `<div class="option${m === selectedModel ? ' selected' : ''}" data-value="${m}">${m}</div>`).join('');
  if (models.length && !selectedModel) {
    selectModel(models[0]);
  }
}

function selectModel(value) {
  selectedModel = value;
  els.modelLabel.textContent = value || '选择模型';
  els.modelDrop.querySelectorAll('.option').forEach(opt => {
    opt.classList.toggle('selected', opt.dataset.value === value);
  });
}

function getModelValue() {
  return selectedModel || (presets[els.provider.value]?.modelPlaceholder || '');
}

// 自定义下拉框交互
els.modelBtn.addEventListener('click', (e) => {
  e.preventDefault();
  els.modelWrap.classList.toggle('open');
});

els.modelDrop.addEventListener('click', (e) => {
  const opt = e.target.closest('.option');
  if (!opt) return;
  selectModel(opt.dataset.value);
  els.modelWrap.classList.remove('open');
});

// 点击外部关闭
document.addEventListener('click', (e) => {
  if (!els.modelWrap.contains(e.target)) {
    els.modelWrap.classList.remove('open');
  }
});

// 阻止下拉框内点击冒泡
els.modelDrop.addEventListener('mousedown', (e) => e.preventDefault());

els.provider.addEventListener('change', () => {
  selectedModel = '';
  updateModelList();
});

els.testBtn.addEventListener('click', async () => {
  setStatus('测试中...');
  els.testBtn.disabled = true;
  const profile = {
    provider: els.provider.value,
    baseURL: els.baseURL.value.trim(),
    apiKey: els.apiKey.value.trim(),
    model: getModelValue()
  };
  const r = await chrome.runtime.sendMessage({ action: 'config:test', payload: { profile } });
  els.testBtn.disabled = false;
  if (r?.ok) setStatus('连通性正常 ✓', 'ok');
  else setStatus('连接失败: ' + (r?.error || '未知错误'), 'err');
});

els.form.addEventListener('submit', async (e) => {
  e.preventDefault();
  setStatus('保存中...');
  const profile = {
    id: 'default',
    name: '默认配置',
    provider: els.provider.value,
    baseURL: els.baseURL.value.trim(),
    apiKey: els.apiKey.value.trim(),
    model: getModelValue(),
    enabled: true
  };
  const r1 = await chrome.runtime.sendMessage({ action: 'config:saveProfile', payload: { profile } });
  if (!r1?.ok) {
    setStatus('保存失败: ' + r1?.error, 'err');
    return;
  }
  const r2 = await chrome.runtime.sendMessage({ action: 'config:saveSettings', payload: {
    settings: {
      autoInject: els.autoInject.checked
    }
  }});
  if (!r2?.ok) {
    setStatus('设置保存失败: ' + r2?.error, 'err');
    return;
  }
  setStatus('保存成功!正在打开小零...', 'ok');
  // 打开侧边栏
  setTimeout(async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
      try {
        await chrome.sidePanel.open({ tabId: tab.id });
        window.close();
      } catch (e) {
        // 降级: 打开侧边栏页面
        chrome.tabs.create({ url: chrome.runtime.getURL('sidepanel/sidepanel.html') });
      }
    }
  }, 400);
});

els.openOptions.addEventListener('click', (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

function setStatus(text, type) {
  els.status.textContent = text;
  els.status.className = 'status' + (type ? ' ' + type : '');
}

init();