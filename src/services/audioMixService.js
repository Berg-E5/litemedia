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

const SLIDESHOW_CANVAS = {
  '9:16': { w: 1080, h: 1920, tag: '9x16竖屏' },
  '16:9': { w: 1920, h: 1080, tag: '16x9横屏' },
  '3:4': { w: 1080, h: 1440, tag: '3x4竖图' }
};

const VALID_XFADE = new Set(['fade', 'slideleft', 'dissolve', 'none']);

/**
 * 将多张图片 + 背景音乐一键合成为带高斯模糊背景与平滑转场的轮播短视频（MP4，全平台通用）
 */
export async function createSlideshowVideo({
  imagePaths = [],
  title = '',
  music = null,
  aspect = '9:16',
  durationPerImage = 2.5,
  transition = 'fade',
  bgMode = 'blur',
  bgmVolume = 0.85,
  fadeOut = true
}) {
  const validImages = (Array.isArray(imagePaths) ? imagePaths : []).filter((p) => p && fs.existsSync(p));
  if (validImages.length === 0) {
    throw new Error('请先至少上传 1 张图片再生成轮播视频');
  }
  if (validImages.length > 35) {
    throw new Error('单次最多支持 35 张图片合成轮播视频');
  }

  const ffmpegBin = resolveFfmpegBinary();
  const canvas = SLIDESHOW_CANVAS[aspect] || SLIDESHOW_CANVAS['9:16'];
  const { w, h, tag } = canvas;
  const imgCount = validImages.length;

  const perDur = clamp(durationPerImage, 1.2, 8.0, 2.5);
  const transName = VALID_XFADE.has(transition) ? transition : 'fade';
  const transDur = imgCount > 1 && transName !== 'none' ? Math.min(0.5, Number((perDur * 0.35).toFixed(2))) : 0;
  // 单张图最少展示 4 秒，避免短视频太短被平台拦截
  const clipDur = imgCount === 1 ? Math.max(4.0, perDur) : perDur;
  const totalDur = Number((imgCount * clipDur - Math.max(0, imgCount - 1) * transDur).toFixed(3));

  let bgmLocalPath = '';
  if (music && (music.filePath || music.previewUrl || music.fileUrl || music.query)) {
    bgmLocalPath = await resolveBgmToLocalFile(music);
  }

  fs.mkdirSync(VIDEOS_DIR, { recursive: true });
  const safeBase = String(title || '图集配乐视频')
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim()
    .slice(0, 32) || '图集配乐视频';
  const outFilename = `slideshow_${Date.now()}_${uuidv4().slice(0, 6)}.mp4`;
  const outPath = path.join(VIDEOS_DIR, outFilename);
  const filterScriptPath = path.join(VIDEOS_DIR, `_filter_${Date.now()}_${uuidv4().slice(0, 4)}.txt`);

  const filterLines = [];
  for (let i = 0; i < imgCount; i++) {
    if (bgMode === 'black') {
      filterLines.push(
        `[${i}:v]scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:black,fps=30,format=yuv420p,setsar=1[v${i}]`
      );
    } else {
      // 抖音/剪映同款高斯模糊背景填充 + 原比例居中清晰主体
      filterLines.push(
        `[${i}:v]split=2[bg_src${i}][fg_src${i}];` +
          `[bg_src${i}]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},gblur=sigma=26,eq=brightness=-0.06[bg${i}];` +
          `[fg_src${i}]scale=${w}:${h}:force_original_aspect_ratio=decrease[fg${i}];` +
          `[bg${i}][fg${i}]overlay=(W-w)/2:(H-h)/2,fps=30,format=yuv420p,setsar=1[v${i}]`
      );
    }
  }

  let videoOutLabel = 'v0';
  if (imgCount > 1) {
    if (transDur > 0) {
      let prev = 'v0';
      for (let i = 1; i < imgCount; i++) {
        const offset = Number((i * (clipDur - transDur)).toFixed(3));
        const nextLabel = i === imgCount - 1 ? 'vout' : `xf${i}`;
        filterLines.push(
          `[${prev}][v${i}]xfade=transition=${transName}:duration=${transDur}:offset=${offset}[${nextLabel}]`
        );
        prev = nextLabel;
      }
      videoOutLabel = 'vout';
    } else {
      const concatInputs = Array.from({ length: imgCount }, (_, i) => `[v${i}]`).join('');
      filterLines.push(`${concatInputs}concat=n=${imgCount}:v=1:a=0[vout]`);
      videoOutLabel = 'vout';
    }
  }

  const audioIdx = imgCount;
  const bgmVol = clamp(bgmVolume, 0.05, 2.0, 0.85);
  if (bgmLocalPath) {
    const fadeSuffix =
      fadeOut && totalDur > 3.0 ? `,afade=t=out:st=${Math.max(0, totalDur - 2).toFixed(2)}:d=2` : '';
    filterLines.push(`[${audioIdx}:a]volume=${bgmVol.toFixed(2)}${fadeSuffix}[aout]`);
  }

  fs.writeFileSync(filterScriptPath, filterLines.join(';\n'), 'utf-8');

  const args = ['-hide_banner', '-loglevel', 'error'];
  for (const imgPath of validImages) {
    args.push('-loop', '1', '-framerate', '30', '-t', clipDur.toFixed(3), '-i', imgPath);
  }
  if (bgmLocalPath) {
    args.push('-stream_loop', '-1', '-i', bgmLocalPath);
  } else {
    // 无配乐时补一条静音 AAC 音轨，确保所有短视频平台都能顺利过审
    args.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');
  }

  args.push('-filter_complex_script', filterScriptPath);
  args.push('-map', `[${videoOutLabel}]`);
  args.push('-map', bgmLocalPath ? '[aout]' : `${audioIdx}:a`);
  args.push(
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '22',
    '-pix_fmt',
    'yuv420p',
    '-r',
    '30',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ar',
    '44100',
    '-ac',
    '2',
    '-t',
    totalDur.toFixed(3),
    '-movflags',
    '+faststart',
    '-y',
    outPath
  );

  try {
    await runFfmpeg(ffmpegBin, args, 240000);
  } catch (err) {
    try {
      if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
    } catch {
      // ignore
    }
    throw new Error(`图集转视频合成失败：${err.stderr || err.message}`);
  } finally {
    try {
      if (fs.existsSync(filterScriptPath)) fs.unlinkSync(filterScriptPath);
    } catch {
      // ignore
    }
  }

  const stat = fs.statSync(outPath);
  const bgmTitle = bgmLocalPath ? music?.query || music?.fileName || '背景音乐' : '';
  return {
    videoPath: outPath,
    videoName: `${safeBase}_${tag}_轮播版.mp4`,
    videoUrl: `/media/videos/${outFilename}`,
    size: stat.size,
    width: w,
    height: h,
    aspect,
    imageCount: imgCount,
    durationSec: Number(totalDur.toFixed(1)),
    bgmTitle
  };
}
