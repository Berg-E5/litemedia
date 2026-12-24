import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '..', '..');
export const DATA_DIR = process.env.LITEMEDIA_DATA_DIR
  ? path.resolve(process.env.LITEMEDIA_DATA_DIR)
  : path.join(ROOT_DIR, 'data');
export const PROFILES_DIR = path.join(DATA_DIR, 'profiles');
export const MEDIA_DIR = path.join(DATA_DIR, 'media');
export const COVERS_DIR = path.join(MEDIA_DIR, 'covers');
export const VIDEOS_DIR = path.join(MEDIA_DIR, 'videos');
export const IMAGES_DIR = path.join(MEDIA_DIR, 'images');
export const AUDIO_DIR = path.join(MEDIA_DIR, 'audio');
export const DB_FILE = path.join(DATA_DIR, 'db.json');
export const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

export function ensureDirectories() {
  for (const dir of [DATA_DIR, PROFILES_DIR, MEDIA_DIR, COVERS_DIR, VIDEOS_DIR, IMAGES_DIR, AUDIO_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function getAccountProfileDir(accountId) {
  const safeId = String(accountId).replace(/[^a-zA-Z0-9_-]/g, '');
  const dir = path.join(PROFILES_DIR, safeId);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function detectLocalBrowsers() {
  const candidates = [
    {
      name: 'Google Chrome',
      id: 'chrome',
      paths: [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe')
      ]
    },
    {
      name: 'Microsoft Edge',
      id: 'edge',
      paths: [
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        path.join(process.env.LOCALAPPDATA || '', 'Microsoft\\Edge\\Application\\msedge.exe')
      ]
    }
  ];

  const found = [];
  for (const browser of candidates) {
    for (const candidatePath of browser.paths) {
      if (candidatePath && fs.existsSync(candidatePath)) {
        found.push({
          id: browser.id,
          name: browser.name,
          executablePath: candidatePath
        });
        break;
      }
    }
  }
  return found;
}

export function resolveBrowserExecutable(preferredPath = '') {
  if (preferredPath && fs.existsSync(preferredPath)) {
    return preferredPath;
  }
  const browsers = detectLocalBrowsers();
  if (browsers.length > 0) {
    return browsers[0].executablePath;
  }
  return null;
}
