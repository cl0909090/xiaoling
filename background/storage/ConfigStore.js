// 配置存储 - API Key / 提供商 / 模型 / 唤醒词等
// 仅存于 chrome.storage.local

const DEFAULTS = {
  // 多个 API 配置
  profiles: [
    {
      id: 'default',
      name: '默认配置',
      provider: 'openai',
      baseURL: 'https://api.openai.com/v1',
      apiKey: '',
      model: 'gpt-4o-mini',
      enabled: true
    }
  ],
  activeProfileId: 'default',
  // 全局设置
  settings: {
    autoInject: true,
    theme: 'auto', // light | dark | auto
    tts: {
      enabled: false,
      rate: 1.0,
      pitch: 1.0,
      voice: ''
    },
    privacy: {
      sendSelectionOnly: false,
      excludeSites: []
    }
  }
};

export const PROVIDER_PRESETS = {
  openai: {
    label: 'OpenAI',
    baseURL: 'https://api.openai.com/v1',
    modelPlaceholder: 'gpt-5.6-sol',
    modelOptions: ['gpt-5.6-sol', 'gpt-5.6-terra', 'gpt-5.6-luna', 'gpt-5.5-instant', 'gpt-5.4-mini', 'openai o3', 'gpt-4.5'],
    docs: 'https://platform.openai.com/api-keys'
  },
  anthropic: {
    label: 'Anthropic Claude',
    baseURL: 'https://api.anthropic.com/v1',
    modelPlaceholder: 'claude-sonnet-5',
    modelOptions: ['claude-fable-5', 'claude-mythos-5', 'claude-opus-4-8', 'claude-sonnet-5', 'claude-haiku-4-5-20251001'],
    docs: 'https://console.anthropic.com/'
  },
  gemini: {
    label: 'Google Gemini',
    baseURL: 'https://generativelanguage.googleapis.com/v1beta',
    modelPlaceholder: 'gemini-3.5-flash',
    modelOptions: ['gemini-3.5-flash', 'gemini-3.1-pro', 'gemini-3.1-flash', 'gemini-3.1-flash-lite', 'gemini-2.5-pro', 'gemini-2.5-flash'],
    docs: 'https://aistudio.google.com/apikey'
  },
  deepseek: {
    label: 'DeepSeek',
    baseURL: 'https://api.deepseek.com',
    modelPlaceholder: 'deepseek-v4-pro',
    modelOptions: ['deepseek-v4-pro', 'deepseek-v4-flash', 'deepseek-v3', 'deepseek-r1'],
    docs: 'https://platform.deepseek.com/'
  },
  qwen: {
    label: '通义千问',
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    modelPlaceholder: 'qwen3.7-max',
    modelOptions: ['qwen3.7-max', 'qwen3.7-plus', 'qwen3.6-flash', 'qwen-long', 'qwen3.5-plus', 'qwen3-coder-next'],
    docs: 'https://dashscope.console.aliyun.com/'
  },
  wenxin: {
    label: '文心一言',
    baseURL: 'https://qianfan.baidubce.com/v2',
    modelPlaceholder: 'ernie-4.0-8k',
    modelOptions: ['ernie-4.0-8k', 'ernie-3.5-8k', 'ernie-speed-128k', 'ernie-lite-8k'],
    docs: 'https://cloud.baidu.com/product/wenxin'
  },
  zhipu: {
    label: '智谱 GLM',
    baseURL: 'https://open.bigmodel.cn/api/paas/v4',
    modelPlaceholder: 'glm-5.2',
    modelOptions: ['glm-5.2', 'glm-5.1', 'glm-5', 'glm-5-turbo', 'glm-4.7', 'glm-4.7-flashx', 'glm-4.6', 'glm-4.5-air', 'glm-4.5-x', 'glm-4-long', 'glm-4.7-flash', 'glm-4.5-flash'],
    docs: 'https://open.bigmodel.cn/'
  },
  kimi: {
    label: 'Kimi',
    baseURL: 'https://api.moonshot.cn/v1',
    modelPlaceholder: 'kimi-k3',
    modelOptions: ['kimi-k3', 'kimi-k2.6', 'kimi-k2.5', 'kimi-k2.7-code', 'kimi-k2.7-code-high-speed', 'moonshot-v1-8k', 'moonshot-v1-32k', 'moonshot-v1-128k'],
    docs: 'https://platform.moonshot.cn/'
  },
  doubao: {
    label: 'doubao',
    baseURL: 'https://ark.cn-beijing.volces.com/api/v3',
    modelPlaceholder: 'doubao-2.1-pro',
    modelOptions: ['doubao-2.1-pro', 'doubao-2.1-turbo', 'doubao-2.0-pro', 'doubao-2.0-lite', 'doubao-2.0-mini', 'doubao-2.0-code'],
    docs: 'https://www.volcengine.com/product/doubao'
  },
  mimo: {
    label: 'MiMo',
    baseURL: 'https://api.xiaomimimo.com/v1',
    modelPlaceholder: 'mimo-v2-flash',
    modelOptions: ['mimo-v2-flash', 'mimo-v2-pro', 'mimo-v2-omni', 'mimo-v2.5', 'mimo-7b'],
    docs: 'https://platform.xiaomimimo.com/'
  },
  ollama: {
    label: 'Ollama (本地)',
    baseURL: 'http://localhost:11434/v1',
    modelPlaceholder: 'llama3.2',
    modelOptions: ['llama3.2', 'qwen2.5', 'gemma2', 'mistral', 'deepseek-r1'],
    docs: 'https://ollama.com/'
  },
  custom: {
    label: '自定义',
    baseURL: '',
    modelPlaceholder: 'your-model',
    modelOptions: [],
    docs: ''
  }
};

export class ConfigStore {
  constructor() {
    this._cache = null;
  }

  async getAll() {
    if (this._cache) return this._cache;
    const data = await chrome.storage.local.get(['profiles', 'activeProfileId', 'settings']);
    this._cache = {
      profiles: data.profiles || DEFAULTS.profiles,
      activeProfileId: data.activeProfileId || DEFAULTS.activeProfileId,
      settings: { ...DEFAULTS.settings, ...(data.settings || {}) }
    };
    return this._cache;
  }

  async getActiveProfile() {
    const all = await this.getAll();
    return all.profiles.find(p => p.id === all.activeProfileId) || all.profiles[0];
  }

  async getSettings() {
    const all = await this.getAll();
    return all.settings;
  }

  async setActiveProfile(id) {
    await chrome.storage.local.set({ activeProfileId: id });
    this._cache = null;
  }

  async saveProfile(profile) {
    const all = await this.getAll();
    const idx = all.profiles.findIndex(p => p.id === profile.id);
    if (idx >= 0) {
      all.profiles[idx] = { ...all.profiles[idx], ...profile };
    } else {
      all.profiles.push({ ...profile, id: profile.id || `p_${Date.now()}` });
    }
    await chrome.storage.local.set({ profiles: all.profiles });
    this._cache = null;
    return all.profiles;
  }

  async deleteProfile(id) {
    const all = await this.getAll();
    all.profiles = all.profiles.filter(p => p.id !== id);
    if (all.activeProfileId === id && all.profiles[0]) {
      all.activeProfileId = all.profiles[0].id;
    }
    await chrome.storage.local.set({
      profiles: all.profiles,
      activeProfileId: all.activeProfileId
    });
    this._cache = null;
  }

  async saveSettings(settings) {
    const all = await this.getAll();
    all.settings = { ...all.settings, ...settings };
    await chrome.storage.local.set({ settings: all.settings });
    this._cache = null;
  }

  async isConfigured() {
    const p = await this.getActiveProfile();
    return !!(p && p.apiKey && p.baseURL && p.model);
  }

  async reset() {
    await chrome.storage.local.clear();
    this._cache = null;
  }
}

export const configStore = new ConfigStore();
