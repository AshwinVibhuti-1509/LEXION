import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, '..', 'icons');
mkdirSync(outDir, { recursive: true });

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

function encodePng(size, pixels) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    pixels.copy(raw, rowStart + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const mix = (a, b, t) => a + (b - a) * t;
const ACCENT = [185, 78, 98];
const PEACH = [227, 139, 109];
const IVORY = [255, 246, 240];
const PLUM = [50, 35, 45];

function insideRoundRect(x, y, left, top, right, bottom, radius) {
  const cx = Math.max(left + radius, Math.min(x, right - radius));
  const cy = Math.max(top + radius, Math.min(y, bottom - radius));
  return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
}

function sample(u, v) {
  // Rounded square ground with a rose → peach diagonal gradient.
  if (!insideRoundRect(u, v, 0.035, 0.035, 0.965, 0.965, 0.24)) return null;
  const t = Math.max(0, Math.min(1, (u + v) / 2));
  let color = [
    mix(ACCENT[0], PEACH[0], t),
    mix(ACCENT[1], PEACH[1], t),
    mix(ACCENT[2], PEACH[2], t),
  ];

  // Open book: two page panels meeting at the spine.
  const inBook = u >= 0.2 && u <= 0.8 && v >= 0.3 && v <= 0.74;
  if (inBook) {
    const spine = 0.5;
    const pageTop = 0.32 + Math.abs(u - spine) * 0.16;
    const pageBottom = 0.72 - Math.abs(u - spine) * 0.06;
    if (v >= pageTop && v <= pageBottom) {
      const left = u < spine;
      // Spine gutter
      if (Math.abs(u - spine) < 0.018) {
        color = PLUM;
      } else {
        const blend = left ? 0.96 : 0.74;
        color = [
          mix(color[0], IVORY[0], blend),
          mix(color[1], IVORY[1], blend),
          mix(color[2], IVORY[2], blend),
        ];
        // Text lines on each page
        const localU = left ? (u - 0.22) / 0.24 : (u - 0.54) / 0.24;
        const lineRow = (v - pageTop) / Math.max(0.001, pageBottom - pageTop);
        const onLine =
          lineRow > 0.18 &&
          lineRow < 0.82 &&
          Math.abs(((lineRow * 4.2) % 1) - 0.5) < 0.13 &&
          localU > 0.16 &&
          localU < 0.84;
        if (onLine) {
          const ink = left ? ACCENT : PEACH;
          color = [
            mix(color[0], ink[0], 0.62),
            mix(color[1], ink[1], 0.62),
            mix(color[2], ink[2], 0.62),
          ];
        }
      }
    }
  }
  // Spark dot above the right page
  if ((u - 0.77) ** 2 + (v - 0.23) ** 2 <= 0.05 ** 2) color = IVORY;
  return color;
}

for (const size of [16, 32, 48, 128]) {
  const pixels = Buffer.alloc(size * size * 4);
  const samples = 3;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const u = (x + (sx + 0.5) / samples) / size;
          const v = (y + (sy + 0.5) / samples) / size;
          const c = sample(u, v);
          if (c) {
            r += c[0];
            g += c[1];
            b += c[2];
            a += 1;
          }
        }
      }
      const total = samples * samples;
      const offset = (y * size + x) * 4;
      const coverage = a / total;
      pixels[offset] = a > 0 ? Math.round(r / a) : 0;
      pixels[offset + 1] = a > 0 ? Math.round(g / a) : 0;
      pixels[offset + 2] = a > 0 ? Math.round(b / a) : 0;
      pixels[offset + 3] = Math.round(coverage * 255);
    }
  }
  const png = encodePng(size, pixels);
  const target = resolve(outDir, `icon-${size}.png`);
  writeFileSync(target, png);
  const sha = createHash('sha256').update(png).digest('hex').slice(0, 16);
  console.log(`icons/icon-${size}.png  ${png.length} bytes  sha256:${sha}…`);
}
