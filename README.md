# 小零 · 浏览器 AI 助手

> 选中文本即可提问，一键总结网页，支持多家主流 AI 服务商

![Edge / Chrome 90+](https://img.shields.io/badge/Edge%20%2F%20Chrome-90%2B-blue) ![Manifest V3](https://img.shields.io/badge/Manifest-V3-green) ![零依赖](https://img.shields.io/badge/依赖-无-success)

## ✨ 主要功能

- **多 AI 服务商支持**: OpenAI · Claude · Gemini · DeepSeek · 通义千问 · 智谱 GLM · Kimi · doubao · MiMo · Ollama · 自定义
- **首次启用引导**: 自动弹出 API 配置页，填写 API Key 即可使用
- **两种唤起方式**:
  - 点击工具栏图标（默认快捷键 `Alt+L`）— 打开侧边栏
  - 任意网页**选中文字** → 自动出现小光标 → 点击展开迷你输入框
- **网页上下文理解**: 唤醒 AI 时自动携带当前网页正文，AI 可回答、总结、翻译
- **选区光标**: 选中文本后右下角出现小光标，6 秒无操作自动消失
- **迷你输入框**: 380px 宽玻璃拟态浮窗，支持语音输入
- **结果卡片**: AI 回答以 Markdown 浮窗展示，支持复制 / 在侧栏打开
- **右键总结**: 右键菜单「用小零总结当前网页」一键跳转侧边栏总结
- **TTS 朗读**: AI 回答可一键朗读 / 停止
- **历史对话**: 自动保存，支持加载
- **多语言**: 内置中文 / 英文 UI
- **玻璃拟态 + 极简**: 现代设计风格，深色自适应

## 📦 安装

### Edge / Chrome 本地加载

1. 打开 `edge://extensions`（Edge）或 `chrome://extensions`（Chrome）
2. 开启 **"开发人员模式"**（页面右上角）
3. 点击 **"加载已解压的扩展程序"**
4. 选择本项目文件夹
5. 扩展出现在工具栏，首次点击图标会弹出配置引导

## ⚙️ 配置

首次启用会自动弹出欢迎页，选择 AI 提供商并填入 API Key。

支持的服务商及默认 Base URL：

| 提供商 | Base URL | 获取 Key |
|--------|----------|----------|
| OpenAI | `https://api.openai.com/v1` | [platform.openai.com](https://platform.openai.com/api-keys) |
| Claude | `https://api.anthropic.com/v1` | [console.anthropic.com](https://console.anthropic.com/) |
| Gemini | `https://generativelanguage.googleapis.com/v1beta` | [aistudio.google.com](https://aistudio.google.com/apikey) |
| DeepSeek | `https://api.deepseek.com` | [platform.deepseek.com](https://platform.deepseek.com/) |
| 通义千问 | `https://dashscope.aliyuncs.com/compatible-mode/v1` | [dashscope.console.aliyun.com](https://dashscope.console.aliyun.com/) |
| 智谱 GLM | `https://open.bigmodel.cn/api/paas/v4` | [open.bigmodel.cn](https://open.bigmodel.cn/) |
| Kimi | `https://api.moonshot.cn/v1` | [platform.moonshot.cn](https://platform.moonshot.cn/) |
| doubao | `https://ark.cn-beijing.volces.com/api/v3` | [volcengine.com](https://www.volcengine.com/product/doubao) |
| MiMo | `https://api.xiaomimimo.com/v1` | [platform.xiaomimimo.com](https://platform.xiaomimimo.com/) |
| Ollama | `http://localhost:11434/v1` | 本地无需 Key |
| 自定义 | 任意 OpenAI 兼容 endpoint | 自行提供 |

## 🎤 使用

### 1) 侧边栏对话
- 点击工具栏图标 → 打开侧栏 → 直接输入问题
- 顶栏切换模型 / 新建对话 / 查看历史 / 打开设置
- 底部输入框支持：Enter 发送 · Shift+Enter 换行 · 麦克风按钮语音输入

### 2) 选区提问
- 在任意网页用鼠标选中一段文字（≥2 字符）
- 选区右下角自动出现小光标
- 点击光标 → 展开迷你输入框
- 输入问题或点麦克风 → AI 回答以小卡片显示
- 卡片可一键复制 / 在侧栏打开完整对话

### 3) 快捷指令
- 在侧边栏输入框输入文字，或在空状态点击快捷卡片：
  - 「总结网页」/「网页大纲」/「关键要点」/「翻译成中文」

### 4) 右键菜单
- 任意页面 → 右键 → 「用小零总结当前网页」→ 自动跳转侧边栏并总结

### 5) 快捷键
- `Alt+L` — 打开侧边栏

##  隐私

- API Key 仅存储在本地 `chrome.storage.local`，**不会上传任何服务器**
- 抓取的网页内容在调用 AI 时通过 HTTPS 加密传输给所选 AI 提供商
- 语音识别使用浏览器内置 Web Speech API
- 可在侧边栏设置中随时清空历史对话

## ️ 故障排查

| 现象 | 解决 |
|------|------|
| 工具栏无图标 | 检查扩展是否已启用 |
| 点击图标无反应 | 浏览器版本过低，需 Edge 90+ / Chrome 90+ |
| API Key 保存后仍报错 | 点击侧栏设置 → 「测试」按钮验证连通性 |
| 语音输入不工作 | 浏览器地址栏左侧检查麦克风权限 |
| 选区光标不出现 | 部分网站（银行、邮箱）禁用脚本注入，属正常 |
| 选区光标出现但点不动 | 检查是否与其他扩展冲突 |

## 📄 许可

MIT
