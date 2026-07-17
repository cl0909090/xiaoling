// 历史记录存储
const KEY = 'history';
const MAX = 200; // 最多保留 200 条

export class HistoryStore {
  async list() {
    const data = await chrome.storage.local.get([KEY]);
    return data[KEY] || [];
  }

  async add(entry) {
    const list = await this.list();
    list.unshift({
      id: entry.id || `h_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title: entry.title || '新对话',
      profileId: entry.profileId || '',
      createdAt: entry.createdAt || Date.now(),
      updatedAt: Date.now(),
      messages: entry.messages || []
    });
    if (list.length > MAX) list.length = MAX;
    await chrome.storage.local.set({ [KEY]: list });
    return list[0];
  }

  async update(id, patch) {
    const list = await this.list();
    const idx = list.findIndex(h => h.id === id);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...patch, updatedAt: Date.now() };
      await chrome.storage.local.set({ [KEY]: list });
      return list[idx];
    }
    return null;
  }

  async get(id) {
    const list = await this.list();
    return list.find(h => h.id === id) || null;
  }

  async remove(id) {
    const list = await this.list();
    const next = list.filter(h => h.id !== id);
    await chrome.storage.local.set({ [KEY]: next });
  }

  async clear() {
    await chrome.storage.local.remove(KEY);
  }
}

export const historyStore = new HistoryStore();
