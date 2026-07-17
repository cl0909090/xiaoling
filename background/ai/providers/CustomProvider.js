// 通用 Provider - 走 OpenAI 兼容协议
import { OpenAIProvider } from './OpenAIProvider.js';

export class CustomProvider extends OpenAIProvider {
  // 完全继承 OpenAI 实现,仅做别名
}
