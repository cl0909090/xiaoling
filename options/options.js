// Options 页面逻辑
const $ = sel => document.querySelector(sel);

const els = {
  tabs: document.querySelectorAll('.tabs button'),
  panes: document.querySelectorAll('.tab'),
  profileSelect: $('#profile-select'),
  addProfile: $('#add-profile'),
  delProfile: $('#del-profile'),
  pName: $('#p-name'),
  pProvider: $('#p-provider'),
  pBaseURL: $('#p-baseURL'),
  pApiKey: $('#p-apiKey'),
  pModel: $('#p-model'),
  pModelList: $('#p-model-list'),
  pSave: $('#p-save'),
  pTest: $('#p-test'),
  pStatus: $('#p-status'),
  sAutoInject: $('#s-autoInject'),
  sTts: $('#s-tts'),
  sSave: $('#s-save'),
  sStatus: $('#s-status')
};

let state = { profiles: [], activeProfileId: '', settings: null, presets: null };

async function init() {
  // Tabs
  els.tabs.forEach(b => b.addEventListener('click', () => {
    els.tabs.forEach(x => x.classList.remove('active'));
    els.panes.forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    document.getElementById('tab-' + b.dataset.tab).classList.add('active');
  }));

  await loadAll();
  bind();
  renderProfiles();
  renderProviderOptions();
  loadProfileToForm();
  renderSettings();
}

async function loadAll() {
  const r = await chrome.runtime.sendMessage({ action: 'config:get' });
  if (r?.ok) {
    state.profiles = r.data.profiles;
    state.activeProfileId = r.data.activeProfileId;
    state.settings = r.data.settings;
    state.presets = r.data.providerPresets;
  }
}

function bind() {
  els.addProfile.addEventListener('click', async () => {
    const id = 'p_' + Date.now();
    await chrome.runtime.sendMessage({
      action: 'config:saveProfile',
      payload: { profile: { id, name: '新配置', provider: 'openai', baseURL: 'https://api.openai.com/v1', apiKey: '', model: 'gpt-4o-mini' } }
    });
    await chrome.runtime.sendMessage({ action: 'config:setActive', payload: { id } });
    await loadAll();
    renderProfiles();
    loadProfileToForm();
  });

  els.delProfile.addEventListener('click', async () => {
    if (state.profiles.length <= 1) {
      alert('至少保留一个配置');
      return;
    }
    if (!confirm('删除该配置?')) return;
    const id = els.profileSelect.value;
    await chrome.runtime.sendMessage({ action: 'config:deleteProfile', payload: { id } });
    await loadAll();
    renderProfiles();
    loadProfileToForm();
  });

  els.profileSelect.addEventListener('change', async () => {
    const id = els.profileSelect.value;
    await chrome.runtime.sendMessage({ action: 'config:setActive', payload: { id } });
    state.activeProfileId = id;
    loadProfileToForm();
  });

  els.pProvider.addEventListener('change', () => {
    const p = state.presets[els.pProvider.value];
    if (p) {
      if (!els.pBaseURL.value) els.pBaseURL.value = p.baseURL;
      els.pModel.placeholder = p.modelPlaceholder;
      els.pModelList.innerHTML = (p.modelOptions || []).map(m => `<option value="${m}">`).join('');
    }
  });

  els.pSave.addEventListener('click', saveProfile);
  els.pTest.addEventListener('click', testProfile);
  els.sSave.addEventListener('click', saveGeneral);
}

function renderProfiles() {
  els.profileSelect.innerHTML = state.profiles
    .map(p => `<option value="${p.id}" ${p.id === state.activeProfileId ? 'selected' : ''}>${p.name || p.model}</option>`)
    .join('');
}

function renderProviderOptions() {
  els.pProvider.innerHTML = Object.entries(state.presets)
    .map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
}

function loadProfileToForm() {
  const p = state.profiles.find(x => x.id === state.activeProfileId) || state.profiles[0];
  if (!p) return;
  els.pName.value = p.name || '';
  els.pProvider.value = p.provider;
  els.pBaseURL.value = p.baseURL || '';
  els.pApiKey.value = p.apiKey || '';
  els.pModel.value = p.model || '';
  const preset = state.presets[p.provider];
  if (preset) {
    els.pModelList.innerHTML = (preset.modelOptions || []).map(m => `<option value="${m}">`).join('');
  }
}

function getFormProfile() {
  return {
    id: state.activeProfileId,
    name: els.pName.value.trim() || '未命名',
    provider: els.pProvider.value,
    baseURL: els.pBaseURL.value.trim(),
    apiKey: els.pApiKey.value.trim(),
    model: els.pModel.value.trim()
  };
}

async function saveProfile() {
  const p = getFormProfile();
  const r = await chrome.runtime.sendMessage({ action: 'config:saveProfile', payload: { profile: p } });
  setStatus(els.pStatus, r?.ok ? '✓ 已保存' : '✗ 失败: ' + r?.error, r?.ok);
  if (r?.ok) {
    await loadAll();
    renderProfiles();
  }
}

async function testProfile() {
  setStatus(els.pStatus, '测试中...');
  const p = getFormProfile();
  const r = await chrome.runtime.sendMessage({ action: 'config:test', payload: { profile: p } });
  setStatus(els.pStatus, r?.ok ? '✓ 连通性正常' : '✗ ' + (r?.error || '失败'), r?.ok);
}

function renderSettings() {
  const s = state.settings;
  if (!s) return;
  els.sAutoInject.checked = s.autoInject !== false;
  els.sTts.checked = !!s.tts?.enabled;
}

async function saveGeneral() {
  const settings = {
    autoInject: els.sAutoInject.checked,
    tts: { enabled: els.sTts.checked, rate: 1.0, pitch: 1.0 }
  };
  const r = await chrome.runtime.sendMessage({ action: 'config:saveSettings', payload: { settings } });
  els.sStatus.textContent = r?.ok ? '✓ 已保存' : '✗ ' + (r?.error || '失败');
  els.sStatus.style.color = r?.ok ? 'var(--good)' : 'var(--bad)';
}

function setStatus(el, text, ok) {
  el.textContent = text;
  el.className = 'status ' + (ok ? 'ok' : 'err');
}

init();
