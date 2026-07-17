// 消息路由 - 接收 Side Panel / Content Script / Onboarding 的请求,分发到具体 handler

const handlers = new Map();

export function register(action, handler) {
  handlers.set(action, handler);
}

export async function dispatch(action, payload, sender) {
  const fn = handlers.get(action);
  if (!fn) {
    return { error: `UNKNOWN_ACTION: ${action}` };
  }
  try {
    const result = await fn(payload || {}, sender);
    return { ok: true, data: result };
  } catch (e) {
    console.error(`[MessageRouter] ${action} failed:`, e);
    return { ok: false, error: e?.message || String(e) };
  }
}

export function listActions() {
  return [...handlers.keys()];
}
