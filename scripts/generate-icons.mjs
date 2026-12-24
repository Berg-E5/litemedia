import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// 生成「轻媒助手 · LiteMedia」极简现代圆角渐变图标（靛蓝 -> 科技蓝 -> 青蓝高光）
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, makeChunk('IHDR', ihdr), makeChunk('IDAT', idat), makeChunk('IEND', Buffer.alloc(0))]);
}

function pointToSegDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function renderIconRGBA(size) {
  const buf = Buffer.alloc(size * size * 4);
  const r = size * 0.24;

  const blend = (x, y, red, green, blue, alpha) => {
    if (x < 0 || y < 0 || x >= size || y >= size || alpha <= 0) return;
    const idx = (y * size + x) * 4;
    const a = alpha / 255;
    const inv = 1 - a;
    buf[idx] = Math.round(red * a + buf[idx] * inv);
    buf[idx + 1] = Math.round(green * a + buf[idx + 1] * inv);
    buf[idx + 2] = Math.round(blue * a + buf[idx + 2] * inv);
    buf[idx + 3] = Math.min(255, Math.round(alpha + buf[idx + 3] * inv));
  };

  // 圆角渐变底座（#4F46E5 -> #3B82F6）
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cx = Math.max(r, Math.min(size - 1 - r, x));
      const cy = Math.max(r, Math.min(size - 1 - r, y));
      const dist = Math.hypot(x - cx, y - cy);
      if (dist <= r + 0.7) {
        const aa = Math.max(0, Math.min(1, r + 0.7 - dist));
        const t = (x * 0.65 + y * 0.35) / size;
        const red = Math.round(79 + (59 - 79) * t);
        const green = Math.round(70 + (130 - 70) * t);
        const blue = Math.round(229 + (246 - 229) * t);
        blend(x, y, red, green, blue, Math.round(255 * aa));
      }
    }
  }

  // 绘制极简高级的白色圆角“M / 信号羽翼”+ 发射光点
  const stroke = Math.max(2.2, size * 0.068);
  const drawStroke = (x1, y1, x2, y2, color = [255, 255, 255], alphaScale = 1) => {
    const pad = Math.ceil(stroke + 2);
    const minX = Math.max(0, Math.floor(Math.min(x1, x2) - pad));
    const maxX = Math.min(size - 1, Math.ceil(Math.max(x1, x2) + pad));
    const minY = Math.max(0, Math.floor(Math.min(y1, y2) - pad));
    const maxY = Math.min(size - 1, Math.ceil(Math.max(y1, y2) + pad));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const d = pointToSegDist(x, y, x1, y1, x2, y2);
        if (d <= stroke + 0.8) {
          const aa = Math.max(0, Math.min(1, stroke + 0.8 - d));
          blend(x, y, color[0], color[1], color[2], Math.round(255 * aa * alphaScale));
        }
      }
    }
  };

  // 优雅的 "LM" 融合现代折线图形：左侧 L 折角 + 右侧轻盈双翼 M
  drawStroke(size * 0.24, size * 0.31, size * 0.24, size * 0.69);
  drawStroke(size * 0.24, size * 0.69, size * 0.39, size * 0.69);

  drawStroke(size * 0.48, size * 0.69, size * 0.48, size * 0.33);
  drawStroke(size * 0.48, size * 0.33, size * 0.62, size * 0.54);
  drawStroke(size * 0.62, size * 0.54, size * 0.76, size * 0.33);
  drawStroke(size * 0.76, size * 0.33, size * 0.76, size * 0.69);

  // 左上极简轻透青色光点（代表多平台同步在线）
  const dx = size * 0.76;
  const dy = size * 0.24;
  const dotR = size * 0.042;
  for (let y = Math.floor(dy - dotR - 2); y <= Math.ceil(dy + dotR + 2); y++) {
    for (let x = Math.floor(dx - dotR - 2); x <= Math.ceil(dx + dotR + 2); x++) {
      const d = Math.hypot(x - dx, y - dy);
      if (d <= dotR + 0.8) {
        const aa = Math.max(0, Math.min(1, dotR + 0.8 - d));
        blend(x, y, 56, 239, 195, Math.round(255 * aa));
      }
    }
  }

  return buf;
}

function buildIco(pngBuffers) {
  const count = pngBuffers.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);

  let offset = 6 + count * 16;
  const entries = [];
  for (const { size, buf } of pngBuffers) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(buf.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += buf.length;
    entries.push(entry);
  }
  return Buffer.concat([header, ...entries, ...pngBuffers.map((p) => p.buf)]);
}

const outDir = path.resolve('electron');
fs.mkdirSync(outDir, { recursive: true });

const png256 = encodePNG(256, 256, renderIconRGBA(256));
const png64 = encodePNG(64, 64, renderIconRGBA(64));
const png32 = encodePNG(32, 32, renderIconRGBA(32));
const png16 = encodePNG(16, 16, renderIconRGBA(16));

fs.writeFileSync(path.join(outDir, 'icon.png'), png256);
fs.writeFileSync(path.join(outDir, 'tray-icon.png'), png32);
fs.writeFileSync(
  path.join(outDir, 'icon.ico'),
  buildIco([
    { size: 256, buf: png256 },
    { size: 64, buf: png64 },
    { size: 32, buf: png32 },
    { size: 16, buf: png16 }
  ])
);
console.log('Generated LiteMedia icons: electron/icon.png, tray-icon.png, icon.ico');
