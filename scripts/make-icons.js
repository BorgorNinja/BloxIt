'use strict';
/*
 * Generates the BloxIt app icons (pure Node, no dependencies):
 *   build/icons/icon-player.png / .ico  (green block + white play triangle)
 *   build/icons/icon-studio.png / .ico  (purple block + white "B" + squares)
 *
 * PNGs are hand-encoded 256x256 RGBA (color type 6) with zlib.deflateSync
 * and a table-driven CRC32. The .ico files wrap the PNG as a single
 * PNG-compressed 256x256 entry (ICONDIR + ICONDIRENTRY, image offset 16),
 * which is the format Windows Vista+ needs for 256px icons.
 *
 * Run: node scripts/make-icons.js   (or: npm run desktop:icons)
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SIZE = 256;
const OUT_DIR = path.join(__dirname, '..', 'build', 'icons');

/* ---------------- CRC32 (standard table) ---------------- */
const CRC_TABLE = (function () {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/* ---------------- PNG ---------------- */
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePNG(pixels, size) {
  // pixels: size*size*4 RGBA bytes. Raw scanlines: filter byte 0 + row.
  const S = size || SIZE;
  const stride = S * 4;
  const raw = Buffer.alloc(S * (1 + stride));
  for (let y = 0; y < S; y++) {
    const rawRow = y * (1 + stride);
    raw[rawRow] = 0; // filter type: None
    pixels.copy(raw, rawRow + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(S, 0);
  ihdr.writeUInt32BE(S, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 6;  // color type 6 = RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ---------------- ICO (single PNG-compressed 256x256 entry) ---------------- */
function wrapICO(png) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(1, 4); // count: 1 image
  const entry = Buffer.alloc(16);
  entry[0] = 0; // width 256 (0 means 256)
  entry[1] = 0; // height 256 (0 means 256)
  entry[2] = 0; // palette colors
  entry[3] = 0; // reserved
  entry.writeUInt16LE(1, 4);  // planes
  entry.writeUInt16LE(32, 6); // bits per pixel
  entry.writeUInt32LE(png.length, 8);  // bytes in resource
  entry.writeUInt32LE(16, 12);         // offset of image data
  return Buffer.concat([header, entry, png]);
}

/* ---------------- Drawing helpers ---------------- */
function setPx(buf, x, y, r, g, b, a) {
  if (x < 0 || x >= SIZE || y < 0 || y >= SIZE) return;
  const i = (y * SIZE + x) * 4;
  buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = (a === undefined ? 255 : a);
}

function lerp(a, b, t) { return Math.round(a + (b - a) * t); }

// Rounded-rect block occupying [16..239] x [16..239], corner radius 48.
const BLOCK = { x0: 16, y0: 16, x1: 239, y1: 239, r: 48 };

function insideBlock(x, y) {
  const b = BLOCK;
  if (x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1) return false;
  const cx = Math.max(b.x0 + b.r, Math.min(x, b.x1 - b.r));
  const cy = Math.max(b.y0 + b.r, Math.min(y, b.y1 - b.r));
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= b.r * b.r;
}

function drawBlock(buf, top, bottom) {
  const b = BLOCK;
  for (let y = b.y0; y <= b.y1; y++) {
    const t = (y - b.y0) / (b.y1 - b.y0);
    let r = lerp(top[0], bottom[0], t);
    let g = lerp(top[1], bottom[1], t);
    let bl = lerp(top[2], bottom[2], t);
    // Subtle top sheen fading out over the first ~56px.
    if (y < b.y0 + 56) {
      const s = (1 - (y - b.y0) / 56) * 0.12;
      r = lerp(r, 255, s); g = lerp(g, 255, s); bl = lerp(bl, 255, s);
    }
    // Subtle darker bottom edge.
    if (y >= b.y1 - 10) {
      const d = 0.78;
      r = Math.round(r * d); g = Math.round(g * d); bl = Math.round(bl * d);
    }
    for (let x = b.x0; x <= b.x1; x++) {
      if (insideBlock(x, y)) setPx(buf, x, y, r, g, bl, 255);
    }
  }
}

function sign(x1, y1, x2, y2, x3, y3) {
  return (x1 - x3) * (y2 - y3) - (x2 - x3) * (y1 - y3);
}

function insideTri(px, py, ax, ay, bx, by, cx, cy) {
  const d1 = sign(px, py, ax, ay, bx, by);
  const d2 = sign(px, py, bx, by, cx, cy);
  const d3 = sign(px, py, cx, cy, ax, ay);
  const hasNeg = (d1 < 0) || (d2 < 0) || (d3 < 0);
  const hasPos = (d1 > 0) || (d2 > 0) || (d3 > 0);
  return !(hasNeg && hasPos);
}

function drawPlayTriangle(buf) {
  const ax = 100, ay = 74, bx = 100, by = 182, cx = 178, cy = 128;
  for (let y = ay; y <= by; y++) {
    for (let x = ax; x <= cx; x++) {
      if (insideTri(x, y, ax, ay, bx, by, cx, cy)) setPx(buf, x, y, 255, 255, 255, 255);
    }
  }
}

// Tiny 5x7 bitmap font glyph for "B", scaled up pixel-art style.
const B_FONT = [
  '11110',
  '10001',
  '10001',
  '11110',
  '10001',
  '10001',
  '11110',
];

function drawLetterB(buf) {
  const scale = 16;
  const w = 5 * scale;
  const h = 7 * scale;
  const ox = Math.round((SIZE - w) / 2);
  const oy = Math.round((SIZE - h) / 2);
  for (let row = 0; row < B_FONT.length; row++) {
    for (let col = 0; col < B_FONT[row].length; col++) {
      if (B_FONT[row][col] !== '1') continue;
      for (let y = 0; y < scale; y++) {
        for (let x = 0; x < scale; x++) {
          setPx(buf, ox + col * scale + x, oy + row * scale + y, 255, 255, 255, 255);
        }
      }
    }
  }
}

function drawSmallSquares(buf) {
  // Small white block squares in the four corners of the rounded block.
  const spots = [[52, 52], [188, 52], [52, 188], [188, 188]];
  const s = 16;
  spots.forEach(function (p) {
    for (let y = p[1]; y < p[1] + s; y++) {
      for (let x = p[0]; x < p[0] + s; x++) {
        setPx(buf, x, y, 255, 255, 255, 255);
      }
    }
  });
}

/* ---------------- Build both icons ---------------- */
function upscale2x(pixels) {
  // Nearest-neighbour 256 -> 512 (crisp pixel-art doubling for Linux themes).
  const out = Buffer.alloc(512 * 512 * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const si = (y * SIZE + x) * 4;
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const di = (((y * 2 + dy) * 512) + (x * 2 + dx)) * 4;
          out[di] = pixels[si]; out[di + 1] = pixels[si + 1];
          out[di + 2] = pixels[si + 2]; out[di + 3] = pixels[si + 3];
        }
      }
    }
  }
  return out;
}

function buildIcon(name, painter) {
  const pixels = Buffer.alloc(SIZE * SIZE * 4); // transparent black
  painter(pixels);
  const png = encodePNG(pixels);
  const ico = wrapICO(png);
  const pngPath = path.join(OUT_DIR, 'icon-' + name + '.png');
  const icoPath = path.join(OUT_DIR, 'icon-' + name + '.ico');
  fs.writeFileSync(pngPath, png);
  fs.writeFileSync(icoPath, ico);
  console.log('[make-icons] wrote ' + pngPath + ' (' + png.length + ' bytes)');
  console.log('[make-icons] wrote ' + icoPath + ' (' + ico.length + ' bytes)');
  // 512px PNG for Linux desktop/deb/AppImage icon themes.
  const png512 = encodePNG(upscale2x(pixels), 512);
  const png512Path = path.join(OUT_DIR, 'icon-' + name + '-512.png');
  fs.writeFileSync(png512Path, png512);
  console.log('[make-icons] wrote ' + png512Path + ' (' + png512.length + ' bytes)');
}

fs.mkdirSync(OUT_DIR, { recursive: true });

buildIcon('player', function (buf) {
  drawBlock(buf, [24, 204, 122], [9, 142, 74]); // #12b76a-family green gradient
  drawPlayTriangle(buf);
});

buildIcon('studio', function (buf) {
  drawBlock(buf, [140, 112, 255], [80, 48, 228]); // #7c5cff-family purple gradient
  drawSmallSquares(buf);
  drawLetterB(buf);
});

console.log('[make-icons] done.');
