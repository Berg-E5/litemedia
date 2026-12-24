import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import ffmpegStaticPath from 'ffmpeg-static';
import { v4 as uuidv4 } from 'uuid';
import { AUDIO_DIR, VIDEOS_DIR } from '../utils/paths.js';
import { resolvePlayablePreviewUrl } from './musicService.js';

const MIX_AUDIO_CACHE_DIR = path.join(AUDIO_DIR, '_mix_cache');

export function resolveFfmpegBinary() {
  if (ffmpegStaticPath && fs.existsSync(ffmpegStaticPath)) {
    return ffmpegStaticPath;
  }
  return 'ffmpeg';
}

export function isFfmpegAvailable() {
  return Boolean(ffmpegStaticPath && fs.existsSync(ffmpegStaticPath));
}

function runFfmpeg(ffmpegBin, args, timeoutMs = 180000) {
  return new Promise((resolve, reject) => {
    execFile(
      ffmpegBin,
      args,
      { windowsHide: true, maxBuffer: 10 * 1024 * 1024, timeout: timeoutMs },
      (err, stdout, stderr) => {
        if (err) {
          err.stderr = stderr;
          return reject(err);
        }
        resolve({ stdout, stderr });
      }
    );
  });
}

function probeVideoInfo(ffmpegBin, videoPath) {
  return new Promise((resolve) => {
    execFile(
      ffmpegBin,
      ['-hide_banner', '-i', videoPath],
      { windowsHide: true, maxBuffer: 4 * 1024 * 1024, timeout: 15000 },
      (_err, _stdout, stderr) => {
        const text = String(stderr || '');
        const durMatch = text.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
        const durationSec = durMatch
          ? Number(durMatch[1]) * 3600 + Number(durMatch[2]) * 60 + Number(durMatch[3])
          : 0;
        const hasAudio = /Stream #\d+:\d+[^\n]*Audio:/i.test(text);
        resolve({ durationSec, hasAudio });
      }
    );
  });
}

async function downloadAudioToCache(url, platform = 'douyin') {
  fs.mkdirSync(MIX_AUDIO_CACHE_DIR, { recursive: true });
  const hash = crypto.createHash('sha1').update(url).digest('hex').slice(0, 16);
  const cachedPath = path.join(MIX_AUDIO_CACHE_DIR, `bgm_${hash}.mp3`);
  if (fs.existsSync(cachedPath)) {
    try {
      if (fs.statSync(cachedPath).size > 4096) return cachedPath;
    } catch {
      // re-download
    }
  }

  const refererMap = {
    douyin: 'https://creator.douyin.com/',
    kuaishou: 'https://cp.kuaishou.com/',
    xiaohongshu: 'https://creator.xiaohongshu.com/',
    channels: 'https://channels.weixin.qq.com/'
  };
  const headers = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
    Referer: refererMap[platform] || 'https://creator.douyin.com/'
  };

  const res = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(25000) });
  if (!res.ok) {
    throw new Error(`下载背景音乐音频失败 (HTTP ${res.status})`);
  }
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html')) {
    throw new Error('该音乐链接无法直接下载音频流，请换一首可试听歌曲或上传本地 MP3');
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 4096) {
    throw new Error('下载到的音频文件过小或无效，请换一首歌曲重试');
  }
  fs.writeFileSync(cachedPath, buf);
  return cachedPath;
}

async function resolveBgmToLocalFile(music) {
  if (!music || typeof music !== 'object') {
    throw new Error('请先选择一首背景音乐或上传本地音频');
  }

  // 1) 本地已上传音频路径
  if (music.filePath && fs.existsSync(music.filePath)) {
    return music.filePath;
  }

  // 2) 本地 /media/audio/<filename>
  const localUrl = music.fileUrl || music.previewUrl || '';
  if (localUrl.startsWith('/media/audio/')) {
    const filename = decodeURIComponent(localUrl.slice('/media/audio/'.length).split('?')[0]);
    const localPath = path.join(AUDIO_DIR, path.basename(filename));
    if (fs.existsSync(localPath)) return localPath;
  }

  // 3) 站内代理音频 /api/music/proxy-audio?url=...&platform=...
  if (localUrl.startsWith('/api/music/proxy-audio?')) {
    const qs = new URLSearchParams(localUrl.split('?')[1] || '');
    const upstream = qs.get('url');
    const plat = qs.get('platform') || 'douyin';
    if (upstream && /^https?:\/\//i.test(upstream)) {
      return await downloadAudioToCache(upstream, plat);
    }
  }

  // 4) 站内解析接口 /api/music/play?source=...&rawId=...&title=...&artist=...
  if (localUrl.startsWith('/api/music/play?')) {
    const qs = new URLSearchParams(localUrl.split('?')[1] || '');
    const resolved = await resolvePlayablePreviewUrl({
      source: qs.get('source') || '163',
      rawId: qs.get('rawId') || '',
      title: qs.get('title') || music.query || '',
      artist: qs.get('artist') || music.artist || ''
    });
    if (resolved) return await downloadAudioToCache(resolved, 'douyin');
  }

  // 5) 直接外链音频
  if (/^https?:\/\//i.test(localUrl)) {
    return await downloadAudioToCache(localUrl, 'douyin');
  }

  // 6) 兜底按歌名在线匹配可试听音频
  if (music.query) {
    const resolved = await resolvePlayablePreviewUrl({
      source: '163',
      rawId: '',
      title: music.query,
      artist: music.artist || ''
    });
    if (resolved) return await downloadAudioToCache(resolved, 'douyin');
  }

  throw new Error('未能获取该歌曲的音频文件，请选用带有试听的歌曲或上传本地 MP3');
}

function clamp(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/**
 * 将背景音乐混音合成到视频音轨中，生成全平台通用的 MP4 成品视频
 */
export async function mixBgmIntoVideo({
  videoPath,
  videoName = '',
  music,
  originalVolume = 1.0,
  bgmVolume = 0.35,
  loopBgm = true,
  fadeOut = true
}) {
  if (!videoPath || !fs.existsSync(videoPath)) {
    throw new Error('视频文件不存在，请先导入视频');
  }

  const ffmpegBin = resolveFfmpegBinary();
  const bgmLocalPath = await resolveBgmToLocalFile(music);
  const { durationSec, hasAudio } = await probeVideoInfo(ffmpegBin, videoPath);

  const origVol = clamp(originalVolume, 0, 2.0, 1.0);
  const bgmVol = clamp(bgmVolume, 0.02, 2.0, 0.35);

  const fadeFilter =
    fadeOut && durationSec > 3.5
      ? `,afade=t=out:st=${Math.max(0, durationSec - 2).toFixed(2)}:d=2`
      : '';

  const keepOriginal = hasAudio && origVol > 0.01;
  const filterComplex = keepOriginal
    ? `[0:a]volume=${origVol.toFixed(2)}[orig];[1:a]volume=${bgmVol.toFixed(2)}[bgm];[orig][bgm]amix=inputs=2:duration=first:dropout_transition=2:normalize=0${fadeFilter}[aout]`
    : `[1:a]volume=${bgmVol.toFixed(2)}${fadeFilter}[aout]`;

  fs.mkdirSync(VIDEOS_DIR, { recursive: true });
  const baseTitle = path.basename(videoName || videoPath, path.extname(videoName || videoPath));
  const outFilename = `mixed_${Date.now()}_${uuidv4().slice(0, 6)}.mp4`;
  const outPath = path.join(VIDEOS_DIR, outFilename);

  const buildArgs = (copyVideo) => {
    const args = ['-hide_banner', '-loglevel', 'error', '-i', videoPath];
    if (loopBgm) args.push('-stream_loop', '-1');
    args.push('-i', bgmLocalPath);
    args.push('-filter_complex', filterComplex);
    args.push('-map', '0:v:0', '-map', '[aout]');
    if (copyVideo) {
      args.push('-c:v', 'copy');
    } else {
      args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p');
    }
    args.push('-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-ac', '2');
    if (durationSec > 0) {
      args.push('-t', durationSec.toFixed(3));
    } else {
      args.push('-shortest');
    }
    args.push('-movflags', '+faststart', '-y', outPath);
    return args;
  };

  try {
    await runFfmpeg(ffmpegBin, buildArgs(true));
  } catch (copyErr) {
    // 少数非 H.264/HEVC 编码（如 VP9/AVI）无法直接无损封装入 MP4 时自动转码保底
    try {
      await runFfmpeg(ffmpegBin, buildArgs(false), 300000);
    } catch (transcodeErr) {
      try {
        if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
      } catch {
        // ignore
      }
      throw new Error(`视频混音合成失败：${transcodeErr.stderr || copyErr.stderr || transcodeErr.message}`);
    }
  }

  const stat = fs.statSync(outPath);
  const bgmTitle = music.query || music.fileName || '背景音乐';
  return {
    videoPath: outPath,
    videoName: `${baseTitle}_配乐版.mp4`,
    videoUrl: `/media/videos/${outFilename}`,
    size: stat.size,
    durationSec: Number(durationSec.toFixed(1)),
    hasOriginalAudio: hasAudio,
    bgmTitle
  };
}
