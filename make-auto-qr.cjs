// 生成 qr 站免登入專屬二維碼 PNG（純 Node：qrcode-generator 編碼 + zlib 手寫 PNG，無圖像庫）
// 用法：node make-auto-qr.cjs [輸出路徑]
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const qrcode = require('./vendor/qrcode.js');

const token = fs.readFileSync(path.join(__dirname, 'auto-token.txt'), 'utf8').trim();
const url = 'https://qr.zzurvanaes.info/auto?k=' + token;
const out = process.argv[2] || 'C:/Users/yeyhc/OneDrive/Desktop/qr站专属免登入二维码.png';

const qr = qrcode(0, 'M');
qr.addData(url);
qr.make();
const n = qr.getModuleCount(), cell = 12, margin = 4;
const size = (n + margin * 2) * cell;

// 灰階掃描線（每行前綴 filter byte 0），白底黑碼
const raw = Buffer.alloc((size + 1) * size, 0xff);
for (let y = 0; y < size; y++) raw[y * (size + 1)] = 0;
for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
  if (!qr.isDark(r, c)) continue;
  for (let dy = 0; dy < cell; dy++) {
    const y = (margin + r) * cell + dy;
    const start = y * (size + 1) + 1 + (margin + c) * cell;
    raw.fill(0x00, start, start + cell);
  }
}

const CRC_TABLE = (() => { const t = new Int32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c; } return t; })();
function crc32(buf) { let c = -1; for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
ihdr[8] = 8; ihdr[9] = 0; // 8-bit grayscale
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0))
]);
fs.writeFileSync(out, png);
console.log('PNG written:', out, png.length, 'bytes,', size + 'x' + size, 'px, modules', n + 'x' + n);