// Writes `assets/grain.png`: the paper's grain as a tileable alpha mask, white, which `Grain`
// tints per stock. Run with `node scripts/build-grain.mjs`; the output is committed.
//
// The comps drew the grain with an SVG `feTurbulence` (fractal noise, base frequency 0.9, two
// octaves), which React Native cannot run. This is the same texture baked once: fine value noise,
// two octaves, wrapped at the edges so the tile repeats without a seam.
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const SIZE = 128;
let seed = 0x2f6b9e1d;
const random = () => {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return (seed >>> 0) / 0xffffffff;
};

/** One octave of value noise on a `cells`-wide lattice, wrapped so the tile repeats. */
function octave(cells) {
  const lattice = Array.from({ length: cells * cells }, random);
  const at = (x, y) => lattice[((y + cells) % cells) * cells + ((x + cells) % cells)];
  const out = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const fx = (x / SIZE) * cells;
      const fy = (y / SIZE) * cells;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const tx = fx - x0;
      const ty = fy - y0;
      const top = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
      const bottom = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
      out[y * SIZE + x] = top * (1 - ty) + bottom * ty;
    }
  }
  return out;
}

const fine = octave(SIZE);
const coarse = octave(SIZE / 2);
const rows = [];
for (let y = 0; y < SIZE; y += 1) {
  const row = Buffer.alloc(1 + SIZE * 2);
  for (let x = 0; x < SIZE; x += 1) {
    const value = 0.65 * fine[y * SIZE + x] + 0.35 * coarse[y * SIZE + x];
    row[1 + x * 2] = 255;
    row[2 + x * 2] = Math.round(Math.min(1, Math.max(0, (value - 0.2) / 0.6)) * 255);
  }
  rows.push(row);
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buffer) => {
  let c = 0xffffffff;
  for (const byte of buffer) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc(body));
  return Buffer.concat([length, body, sum]);
};

const header = Buffer.alloc(13);
header.writeUInt32BE(SIZE, 0);
header.writeUInt32BE(SIZE, 4);
header[8] = 8; // bit depth
header[9] = 4; // grey + alpha
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', header),
  chunk('IDAT', deflateSync(Buffer.concat(rows), { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);
writeFileSync(new URL('../assets/grain.png', import.meta.url), png);
console.log(`assets/grain.png ${png.length} bytes`);
