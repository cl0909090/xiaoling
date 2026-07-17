// 语音听写浮窗 - 通过 chrome.windows API 以弹出窗口形式打开
(function () {
  const text = document.getElementById('text');
  let recognition = null;

  function start() {
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Rec) {
      text.innerText = '当前浏览器不支持语音识别 API (webkitSpeechRecognition)。请使用 Chrome / Edge 最新版。';
      return;
    }
    recognition = new Rec();
    recognition.lang = 'zh-CN';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (e) => {
      let t = '';
      for (let i = 0; i < e.results.length; i++) {
        t += e.results[i][0].transcript;
      }
      text.innerText = t;
    };
    recognition.onerror = (e) => {
      console.warn('voice error', e);
    };
    recognition.onend = () => {
      // 连续模式,可能自动结束
      if (!window.__stopped) {
        try { recognition.start(); } catch {}
      }
    };
    try { recognition.start(); } catch (e) {
      console.warn('voice start', e);
    }
  }

  document.getElementById('cancel').addEventListener('click', () => {
    window.__stopped = true;
    try { recognition?.stop(); } catch {}
    window.close();
  });

  document.getElementById('close').addEventListener('click', () => {
    window.__stopped = true;
    try { recognition?.stop(); } catch {}
    window.close();
  });

  document.getElementById('confirm').addEventListener('click', () => {
    const t = text.innerText.trim();
    if (t) {
      // 通知后台传递
      chrome.runtime.sendMessage({
        action: 'voice:transcript',
        payload: { text: t }
      }).catch(() => {});
    }
    window.__stopped = true;
    try { recognition?.stop(); } catch {}
    window.close();
  });

  start();
})();
