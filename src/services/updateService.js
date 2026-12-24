import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT_DIR } from '../utils/paths.js';
import { eventBus } from './eventBus.js';

const GITHUB_OWNER = 'Berg-E5';
const GITHUB_REPO = 'litemedia';
const RELEASES_API_URL = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
const RELEASES_PAGE_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;
const UPDATE_DIR = path.join(os.tmpdir(), 'LiteMedia-Updates');

function readCurrentVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf-8'));
    return String(pkg.version || '1.0.0').replace(/^v/i, '');
  } catch {
    return '1.0.0';
  }
}

export function compareSemver(a = '0.0.0', b = '0.0.0') {
  const parse = (v) =>
    String(v || '0.0.0')
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => Number.parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

function getElectronBridge() {
  return globalThis.__OPENPOST_ELECTRON__ || null;
}

function pickBestAsset(assets = []) {
  const exeAssets = assets.filter((a) => a && /\.exe$/i.test(a.name || '') && a.browser_download_url);
  if (exeAssets.length === 0) return null;

  const isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_DIR);
  const preferred = isPortable
    ? exeAssets.find((a) => /portable/i.test(a.name)) || exeAssets[0]
    : exeAssets.find((a) => /setup/i.test(a.name)) || exeAssets[0];

  return {
    name: preferred.name,
    size: Number(preferred.size) || 0,
    sizeMB: preferred.size ? Number((preferred.size / 1024 / 1024).toFixed(1)) : 0,
    downloadUrl: preferred.browser_download_url
  };
}

class UpdateService {
  constructor() {
    this.currentVersion = readCurrentVersion();
    this.state = {
      status: 'idle', // 'idle' | 'checking' | 'up_to_date' | 'available' | 'downloading' | 'downloaded' | 'error'
      currentVersion: this.currentVersion,
      latestVersion: this.currentVersion,
      hasUpdate: false,
      releaseName: '',
      releaseNotes: '',
      publishedAt: null,
      releaseUrl: RELEASES_PAGE_URL,
      repoUrl: `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`,
      asset: null,
      percent: 0,
      downloadedMB: 0,
      totalMB: 0,
      downloadedFilePath: '',
      checkedAt: null,
      error: ''
    };
    this._downloading = false;
  }

  getState() {
    return { ...this.state, currentVersion: this.currentVersion };
  }

  _emit(patch) {
    this.state = { ...this.state, ...patch };
    eventBus.emit('update:status', this.getState());
    return this.getState();
  }

  async _fetchLatestReleaseJson() {
    const headers = {
      Accept: 'application/vnd.github+json',
      'User-Agent': `LiteMedia/${this.currentVersion}`
    };
    const electron = getElectronBridge();
    if (electron && typeof electron.fetchJson === 'function') {
      return await electron.fetchJson(RELEASES_API_URL, headers);
    }
    const res = await fetch(RELEASES_API_URL, {
      headers,
      signal: AbortSignal.timeout(15000)
    });
    if (!res.ok) {
      throw new Error(`GitHub 接口返回异常 (${res.status})`);
    }
    return await res.json();
  }

  async checkForUpdates() {
    if (this._downloading) {
      return this.getState();
    }
    this._emit({ status: 'checking', error: '' });
    try {
      const release = await this._fetchLatestReleaseJson();
      const latestVersion = String(release.tag_name || release.name || this.currentVersion).replace(/^v/i, '');
      const hasUpdate = compareSemver(latestVersion, this.currentVersion) > 0;
      const asset = pickBestAsset(release.assets || []);

      // 检查临时目录是否已经下载过同一版本的安装包
      let downloadedFilePath = '';
      if (hasUpdate && asset) {
        const candidate = path.join(UPDATE_DIR, asset.name);
        if (fs.existsSync(candidate)) {
          try {
            const st = fs.statSync(candidate);
            if (!asset.size || st.size === asset.size) {
              downloadedFilePath = candidate;
            }
          } catch {
            // ignore
          }
        }
      }

      return this._emit({
        status: downloadedFilePath ? 'downloaded' : hasUpdate ? 'available' : 'up_to_date',
        currentVersion: this.currentVersion,
        latestVersion,
        hasUpdate,
        releaseName: release.name || `v${latestVersion}`,
        releaseNotes: String(release.body || '').trim(),
        publishedAt: release.published_at || null,
        releaseUrl: release.html_url || RELEASES_PAGE_URL,
        asset,
        percent: downloadedFilePath ? 100 : 0,
        downloadedMB: downloadedFilePath && asset ? asset.sizeMB : 0,
        totalMB: asset ? asset.sizeMB : 0,
        downloadedFilePath,
        checkedAt: new Date().toISOString(),
        error: ''
      });
    } catch (err) {
      return this._emit({
        status: 'error',
        checkedAt: new Date().toISOString(),
        error: `检查更新失败：${err.message}（若无法直连 GitHub，请确认系统代理已开启或点击前往发布页手动下载）`
      });
    }
  }

  async startDownload() {
    if (this._downloading) {
      return this.getState();
    }
    if (!this.state.hasUpdate || !this.state.asset?.downloadUrl) {
      await this.checkForUpdates();
    }
    if (!this.state.hasUpdate || !this.state.asset?.downloadUrl) {
      throw new Error('当前已是最新版本或未找到可用的 Windows 安装包');
    }

    const asset = this.state.asset;
    fs.mkdirSync(UPDATE_DIR, { recursive: true });
    const destPath = path.join(UPDATE_DIR, asset.name);

    // 若已完整下载过，直接进入可安装状态
    if (fs.existsSync(destPath)) {
      const st = fs.statSync(destPath);
      if (!asset.size || st.size === asset.size) {
        return this._emit({
          status: 'downloaded',
          percent: 100,
          downloadedMB: asset.sizeMB,
          totalMB: asset.sizeMB,
          downloadedFilePath: destPath,
          error: ''
        });
      }
    }

    this._downloading = true;
    this._emit({
      status: 'downloading',
      percent: 0,
      downloadedMB: 0,
      totalMB: asset.sizeMB,
      downloadedFilePath: '',
      error: ''
    });

    // 异步后台下载，通过 SSE 持续推送进度
    (async () => {
      try {
        const electron = getElectronBridge();
        let lastEmitAt = 0;
        const onProgress = ({ downloadedBytes, totalBytes }) => {
          const now = Date.now();
          if (now - lastEmitAt < 250 && downloadedBytes < totalBytes) return;
          lastEmitAt = now;
          const effectiveTotal = totalBytes || asset.size || 0;
          const percent = effectiveTotal > 0 ? Math.min(99, Math.round((downloadedBytes / effectiveTotal) * 100)) : 0;
          this._emit({
            status: 'downloading',
            percent,
            downloadedMB: Number((downloadedBytes / 1024 / 1024).toFixed(1)),
            totalMB: effectiveTotal ? Number((effectiveTotal / 1024 / 1024).toFixed(1)) : asset.sizeMB
          });
        };

        if (electron && typeof electron.downloadFile === 'function') {
          await electron.downloadFile(asset.downloadUrl, destPath, onProgress);
        } else {
          await this._nodeDownloadFile(asset.downloadUrl, destPath, onProgress);
        }

        this._emit({
          status: 'downloaded',
          percent: 100,
          downloadedMB: asset.sizeMB,
          totalMB: asset.sizeMB,
          downloadedFilePath: destPath,
          error: ''
        });
        eventBus.emit('system:notice', {
          level: 'success',
          message: `轻媒助手 v${this.state.latestVersion} 安装包已下载完成，可点击“立即安装并重启”完成升级！`
        });
      } catch (err) {
        this._emit({
          status: 'error',
          error: `下载更新包失败：${err.message}`
        });
      } finally {
        this._downloading = false;
      }
    })();

    return this.getState();
  }

  async _nodeDownloadFile(url, destPath, onProgress) {
    const res = await fetch(url, {
      headers: { 'User-Agent': `LiteMedia/${this.currentVersion}` },
      redirect: 'follow'
    });
    if (!res.ok || !res.body) {
      throw new Error(`下载响应失败 (${res.status})`);
    }
    const totalBytes = Number(res.headers.get('content-length')) || 0;
    const partPath = `${destPath}.part`;
    const fileStream = fs.createWriteStream(partPath);
    let downloadedBytes = 0;
    const reader = res.body.getReader();

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        downloadedBytes += value.byteLength;
        fileStream.write(Buffer.from(value));
        onProgress({ downloadedBytes, totalBytes });
      }
      await new Promise((resolve, reject) => {
        fileStream.on('finish', resolve);
        fileStream.on('error', reject);
        fileStream.end();
      });
      fs.renameSync(partPath, destPath);
    } catch (err) {
      fileStream.destroy();
      try {
        if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
      } catch {
        // ignore
      }
      throw err;
    }
  }

  async installDownloadedUpdate() {
    const filePath = this.state.downloadedFilePath;
    if (!filePath || !fs.existsSync(filePath)) {
      throw new Error('未找到已下载的安装包，请先点击下载更新');
    }
    const electron = getElectronBridge();
    if (!electron || typeof electron.installUpdateFile !== 'function') {
      throw new Error('当前非桌面端运行，请手动运行安装包：' + filePath);
    }
    await electron.installUpdateFile(filePath);
    return { ok: true, filePath };
  }

  openReleasePage() {
    const url = this.state.releaseUrl || RELEASES_PAGE_URL;
    const electron = getElectronBridge();
    if (electron && typeof electron.openExternal === 'function') {
      electron.openExternal(url);
      return { ok: true, url };
    }
    return { ok: false, url };
  }
}

export const updateService = new UpdateService();
