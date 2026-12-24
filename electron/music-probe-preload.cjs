const { ipcRenderer, webFrame } = require('electron');

// 在主世界安全旁路监听所有 fetch & XHR 的 JSON 响应：
// 不猜 URL 名称，直接按响应体是否包含官方音乐字段（play_url / music_list / playUrl / audio_url）精准捕获！
const HOOK_SCRIPT = `
(() => {
  if (window.__OPENPOST_MUSIC_HOOKED__) return;
  window.__OPENPOST_MUSIC_HOOKED__ = true;

  const looksLikeMusicJson = (text) => {
    if (!text || text.length < 60 || text.length > 6000000) return false;
    const ch = text[0];
    if (ch !== '{' && ch !== '[') return false;
    return (
      text.includes('"play_url"') ||
      text.includes('"playUrl"') ||
      text.includes('"music_list"') ||
      text.includes('"musicList"') ||
      text.includes('"music_info"') ||
      text.includes('"audio_url"') ||
      text.includes('"audioUrl"')
    );
  };

  const emitIfMusic = (url, text) => {
    try {
      if (looksLikeMusicJson(text)) {
        window.postMessage({ __openpostMusicPacket: true, url: String(url || ''), text }, '*');
      }
    } catch {}
  };

  const origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = function(...args) {
      const reqUrl = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url) || '';
      const p = origFetch.apply(this, args);
      p.then((res) => {
        try {
          const ct = (res.headers && res.headers.get && res.headers.get('content-type')) || '';
          if (ct.includes('json') || ct.includes('text')) {
            res.clone().text().then((t) => emitIfMusic(reqUrl, t)).catch(() => {});
          }
        } catch {}
      }).catch(() => {});
      return p;
    };
  }

  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function(method, url, ...rest) {
    this.__opUrl = typeof url === 'string' ? url : String(url || '');
    return origOpen.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function(...args) {
    this.addEventListener('load', () => {
      try {
        if ((!this.responseType || this.responseType === 'text') && typeof this.responseText === 'string') {
          emitIfMusic(this.__opUrl, this.responseText);
        }
      } catch {}
    });
    return origSend.apply(this, args);
  };
})();
`;

const injectHook = () => webFrame.executeJavaScript(HOOK_SCRIPT).catch(() => {});
injectHook();
window.addEventListener('DOMContentLoaded', injectHook);

window.addEventListener('message', (event) => {
  if (event.source !== window || !event.data || !event.data.__openpostMusicPacket) return;
  ipcRenderer.send('official-music:packet', {
    url: event.data.url || '',
    text: event.data.text || ''
  });
});
