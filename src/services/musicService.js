import fs from 'node:fs';
import path from 'node:path';
import { AUDIO_DIR, ensureDirectories } from '../utils/paths.js';

const HEADERS_163 = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
  Referer: 'https://music.163.com/'
};

/**
 * 按平台定制的专属音乐分类与真实对应榜单/曲库源
 * - source: 'netease_playlist' 使用国内真实实时榜单（抖音榜/飙升榜/热歌榜/电音榜/国风榜/ACG榜等）
 * - source: 'netease_search'   使用国内华语曲库关键词搜索
 * - source: 'itunes'           使用全球曲库（适合 TikTok / Vlog Lo-fi / 史诗电影配乐）
 */
export const PLATFORM_MUSIC_CATEGORIES = {
  // 一字不差对齐抖音创作者中心官方「选择音乐」真实分类（前6个主栏 + 后6个更多下拉）
  douyin: [
    { id: 'dy_recommend', label: '推荐', primary: true, source: 'netease_playlist', playlistId: '2250011882' },
    { id: 'dy_hot', label: '热门榜', primary: true, source: 'netease_playlist', playlistId: '3778678' },
    { id: 'dy_favorite', label: '收藏', primary: true, officialOnly: true, source: 'official_favorite' },
    { id: 'dy_soar', label: '飙升榜', primary: true, source: 'netease_playlist', playlistId: '19723756' },
    { id: 'dy_original', label: '原创榜', primary: true, source: 'netease_playlist', playlistId: '2884035' },
    { id: 'dy_beat', label: '卡点', primary: true, source: 'netease_search', query: '抖音 卡点 节奏' },
    { id: 'dy_pure', label: '纯音乐', primary: false, source: 'netease_search', query: '纯音乐 轻音乐 BGM' },
    { id: 'dy_travel', label: '旅行', primary: false, source: 'netease_search', query: '旅行 Vlog 轻快' },
    { id: 'dy_dj', label: 'DJ', primary: false, source: 'netease_playlist', playlistId: '1978921795' },
    { id: 'dy_funny', label: '搞笑', primary: false, source: 'netease_search', query: '搞笑 幽默 配乐' },
    { id: 'dy_pop', label: '流行', primary: false, source: 'netease_playlist', playlistId: '3779629' },
    { id: 'dy_sad', label: '伤感', primary: false, source: 'netease_search', query: '伤感 情感 抖音' },
    { id: 'local', label: '本地音乐', primary: false, source: 'local' }
  ],
  kuaishou: [
    { id: 'ks_recommend', label: '推荐', primary: true, source: 'netease_playlist', playlistId: '3778678' },
    { id: 'ks_hot', label: '热歌榜', primary: true, source: 'netease_playlist', playlistId: '2250011882' },
    { id: 'ks_favorite', label: '收藏', primary: true, officialOnly: true, source: 'official_favorite' },
    { id: 'ks_dj', label: 'DJ', primary: true, source: 'netease_search', query: '快手 热门 DJ' },
    { id: 'ks_emo', label: '情感', primary: true, source: 'netease_search', query: '伤感 情感 语录 BGM' },
    { id: 'ks_funny', label: '搞笑', primary: true, source: 'netease_search', query: '搞笑 幽默 配乐' },
    { id: 'ks_old', label: '经典老歌', primary: false, source: 'netease_search', query: '经典怀旧老歌' },
    { id: 'ks_game', label: '游戏燃向', primary: false, source: 'netease_playlist', playlistId: '991319590' },
    { id: 'local', label: '本地音乐', primary: false, source: 'local' }
  ],
  channels: [
    { id: 'ch_recommend', label: '推荐', primary: true, source: 'netease_playlist', playlistId: '3778678' },
    { id: 'ch_hot', label: '热门', primary: true, source: 'netease_playlist', playlistId: '19723756' },
    { id: 'ch_favorite', label: '收藏', primary: true, officialOnly: true, source: 'official_favorite' },
    { id: 'ch_pure', label: '纯音乐', primary: true, source: 'netease_search', query: '钢琴 治愈 纯音乐' },
    { id: 'ch_guofeng', label: '国风', primary: true, source: 'netease_playlist', playlistId: '5059642708' },
    { id: 'ch_life', label: '舒缓', primary: true, source: 'netease_search', query: '舒缓 温暖 轻音乐' },
    { id: 'ch_vlog', label: 'Vlog', primary: false, source: 'netease_search', query: '日常 轻快 吉他' },
    { id: 'ch_epic', label: '燃向', primary: false, source: 'netease_search', query: '史诗 励志 燃向' },
    { id: 'local', label: '本地音乐', primary: false, source: 'local' }
  ],
  xiaohongshu: [
    { id: 'xhs_recommend', label: '推荐', primary: true, source: 'netease_playlist', playlistId: '3779629' },
    { id: 'xhs_hot', label: '热门', primary: true, source: 'netease_playlist', playlistId: '2250011882' },
    { id: 'xhs_favorite', label: '收藏', primary: true, officialOnly: true, source: 'official_favorite' },
    { id: 'xhs_vibe', label: '氛围感', primary: true, source: 'netease_search', query: '氛围感 高级感 BGM' },
    { id: 'xhs_ootd', label: '探店/Vlog', primary: true, source: 'itunes', query: 'aesthetic cafe chill vlog', country: 'US' },
    { id: 'xhs_lofi', label: '日系/Lo-fi', primary: true, source: 'itunes', query: 'japanese lofi chill study', country: 'US' },
    { id: 'xhs_heal', label: '治愈', primary: false, source: 'netease_search', query: '日系 治愈 钢琴' },
    { id: 'xhs_pop', label: '欧美', primary: false, source: 'netease_playlist', playlistId: '2809513713' },
    { id: 'local', label: '本地音乐', primary: false, source: 'local' }
  ],
  tiktok: [
    { id: 'tt_viral', label: 'Trending', primary: true, source: 'itunes', query: 'tiktok viral hits trending', country: 'US' },
    { id: 'tt_phonk', label: 'Phonk', primary: true, source: 'itunes', query: 'phonk drift edit bass', country: 'US' },
    { id: 'tt_chill', label: 'Aesthetic', primary: true, source: 'itunes', query: 'aesthetic chill lofi vlog', country: 'US' },
    { id: 'tt_epic', label: 'Epic', primary: true, source: 'itunes', query: 'epic motivational workout beat', country: 'US' },
    { id: 'local', label: 'Local Audio', primary: false, source: 'local' }
  ]
};

export function getCategoriesForPlatform(platformId = 'douyin') {
  return PLATFORM_MUSIC_CATEGORIES[platformId] || PLATFORM_MUSIC_CATEGORIES.douyin;
}

const searchCache = new Map();
const previewCache = new Map();
const CACHE_TTL_MS = 10 * 60 * 1000;

function listLocalMusic() {
  ensureDirectories();
  const files = fs.readdirSync(AUDIO_DIR).filter((f) => /\.(mp3|wav|m4a|ogg|aac|flac)$/i.test(f));
  return files
    .map((filename) => {
      const fullPath = path.join(AUDIO_DIR, filename);
      const stat = fs.statSync(fullPath);
      const display = filename.replace(/^bgm_\d+_[a-z0-9]+/i, '').replace(/^_/, '') || filename;
      return {
        id: `local_${filename}`,
        title: display.replace(/\.[^.]+$/, ''),
        artist: '本地音频库',
        album: `${(stat.size / 1024 / 1024).toFixed(2)} MB`,
        cover: '',
        durationSec: 0,
        previewUrl: `/media/audio/${encodeURIComponent(filename)}`,
        filePath: fullPath,
        fileName: filename,
        source: 'local',
        mtimeMs: stat.mtimeMs
      };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
}

export function deleteLocalMusic(filename) {
  const safeName = path.basename(filename);
  const fullPath = path.join(AUDIO_DIR, safeName);
  if (fs.existsSync(fullPath)) {
    fs.unlinkSync(fullPath);
    return true;
  }
  return false;
}

async function fetchNeteasePlaylist(playlistId, limit = 30) {
  const url = `https://music.163.com/api/v6/playlist/detail?id=${encodeURIComponent(playlistId)}&n=${limit}`;
  const resp = await fetch(url, { headers: HEADERS_163, signal: AbortSignal.timeout(8000) });
  if (!resp.ok) throw new Error(`榜单拉取失败 (${resp.status})`);
  const data = await resp.json();
  const tracks = data?.playlist?.tracks || [];
  return tracks.slice(0, limit).map((t) => ({
    id: `163_${t.id}`,
    rawId: String(t.id),
    title: t.name || '',
    artist: (t.ar || []).map((a) => a.name).filter(Boolean).join(' / ') || '未知歌手',
    album: t.al?.name || '',
    cover: t.al?.picUrl ? `${t.al.picUrl}?param=120y120` : '',
    durationSec: t.dt ? Math.round(t.dt / 1000) : 0,
    previewUrl: `/api/music/play?source=163&rawId=${encodeURIComponent(t.id)}&title=${encodeURIComponent(t.name || '')}&artist=${encodeURIComponent((t.ar || [])[0]?.name || '')}`,
    source: 'netease'
  }));
}

async function fetchNeteaseSearch(query, limit = 25) {
  const url = `https://music.163.com/api/search/get/web?s=${encodeURIComponent(query)}&type=1&limit=${limit}`;
  const resp = await fetch(url, { headers: HEADERS_163, signal: AbortSignal.timeout(8000) });
  if (!resp.ok) throw new Error(`曲库搜索失败 (${resp.status})`);
  const data = await resp.json();
  const songs = data?.result?.songs || [];
  return songs.map((s) => ({
    id: `163_${s.id}`,
    rawId: String(s.id),
    title: s.name || '',
    artist: (s.artists || []).map((a) => a.name).filter(Boolean).join(' / ') || '未知歌手',
    album: s.album?.name || '',
    cover: s.album?.artist?.img1v1Url ? `${s.album.artist.img1v1Url}?param=120y120` : '',
    durationSec: s.duration ? Math.round(s.duration / 1000) : 0,
    previewUrl: `/api/music/play?source=163&rawId=${encodeURIComponent(s.id)}&title=${encodeURIComponent(s.name || '')}&artist=${encodeURIComponent((s.artists || [])[0]?.name || '')}`,
    source: 'netease'
  }));
}

async function fetchItunesSearch(query, country = 'US', limit = 24) {
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=song&country=${country}&limit=${limit}`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!resp.ok) throw new Error(`在线曲库请求失败 (${resp.status})`);
  const data = await resp.json();
  return (data.results || [])
    .filter((r) => r.trackName && r.previewUrl)
    .map((r) => ({
      id: `itunes_${r.trackId}`,
      title: r.trackName,
      artist: r.artistName || '未知歌手',
      album: r.collectionName || '',
      cover: r.artworkUrl100 || r.artworkUrl60 || '',
      durationSec: r.trackTimeMillis ? Math.round(r.trackTimeMillis / 1000) : 30,
      previewUrl: r.previewUrl,
      source: 'itunes'
    }));
}

/**
 * 智能双引擎试听解析：
 * 1. 先检查国内官方外链是否直接返回可播放 audio/* 流；
 * 2. 若遇 VIP 版权曲无法直链播放，自动以「歌名+歌手」匹配公开 30 秒高清试听流！
 */
export async function resolvePlayablePreviewUrl({ source = '163', rawId = '', title = '', artist = '' }) {
  const cacheKey = `${source}|${rawId}|${title}|${artist}`;
  const cached = previewCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < 30 * 60 * 1000) {
    return cached.url;
  }

  if (source === '163' && rawId) {
    const outerUrl = `https://music.163.com/song/media/outer/url?id=${encodeURIComponent(rawId)}.mp3`;
    try {
      const head = await fetch(outerUrl, {
        method: 'HEAD',
        redirect: 'follow',
        headers: HEADERS_163,
        signal: AbortSignal.timeout(5000)
      });
      const ct = (head.headers.get('content-type') || '').toLowerCase();
      if (head.ok && ct.includes('audio')) {
        previewCache.set(cacheKey, { ts: Date.now(), url: head.url || outerUrl });
        return head.url || outerUrl;
      }
    } catch {
      // fallback to iTunes preview
    }
  }

  // 兜底匹配 30 秒合法公开高清试听流
  if (title) {
    const hasChinese = /[\u4e00-\u9fa5]/.test(`${title} ${artist}`);
    const term = `${title} ${artist}`.trim();
    const candidates = await fetchItunesSearch(term, hasChinese ? 'TW' : 'US', 3).catch(() => []);
    if (candidates.length > 0 && candidates[0].previewUrl) {
      previewCache.set(cacheKey, { ts: Date.now(), url: candidates[0].previewUrl });
      return candidates[0].previewUrl;
    }
    if (artist) {
      const titleOnly = await fetchItunesSearch(title, hasChinese ? 'TW' : 'US', 3).catch(() => []);
      if (titleOnly.length > 0 && titleOnly[0].previewUrl) {
        previewCache.set(cacheKey, { ts: Date.now(), url: titleOnly[0].previewUrl });
        return titleOnly[0].previewUrl;
      }
    }
  }

  return null;
}

export async function searchMusic({ platform = 'douyin', category = '', q = '', limit = 28 } = {}) {
  const query = String(q || '').trim();
  const categories = getCategoriesForPlatform(platform);
  const activeCat = categories.find((c) => c.id === category) || categories[0];

  if (activeCat.source === 'local' && !query) {
    return { platform, category: activeCat.id, query: '', items: listLocalMusic(), sourceType: 'local' };
  }

  if (activeCat.source === 'official_favorite' && !query) {
    return {
      platform,
      category: activeCat.id,
      query: '',
      items: [],
      needsOfficialSync: true,
      sourceType: 'official_required'
    };
  }

  const cacheKey = `${platform}|${activeCat.id}|${query}|${limit}`;
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return { platform, category: activeCat.id, query, items: cached.items };
  }

  let items = [];
  if (query) {
    // 主动搜索：海外 TikTok 走全球曲库，国内四大平台优先走国内华语热歌曲库
    if (platform === 'tiktok') {
      items = await fetchItunesSearch(query, 'US', limit);
    } else {
      items = await fetchNeteaseSearch(query, limit).catch(() => []);
      if (items.length === 0) {
        const hasChinese = /[\u4e00-\u9fa5]/.test(query);
        items = await fetchItunesSearch(query, hasChinese ? 'TW' : 'US', limit);
      }
    }
  } else if (activeCat.source === 'netease_playlist') {
    items = await fetchNeteasePlaylist(activeCat.playlistId, limit);
  } else if (activeCat.source === 'netease_search') {
    items = await fetchNeteaseSearch(activeCat.query, limit);
  } else if (activeCat.source === 'itunes') {
    items = await fetchItunesSearch(activeCat.query, activeCat.country || 'US', limit);
  }

  const localMatches = query
    ? listLocalMusic().filter((m) => m.title.toLowerCase().includes(query.toLowerCase()))
    : [];

  const merged = [...localMatches, ...items];
  searchCache.set(cacheKey, { ts: Date.now(), items: merged });
  return { platform, category: activeCat.id, query, items: merged };
}
