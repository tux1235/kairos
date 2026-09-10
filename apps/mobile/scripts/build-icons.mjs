/**
 * Draw the Kairos app icon and write every raster the app config asks for (#49-adjacent, P2).
 *
 * **The mark is geometry, not a picture**, so it lives here as numbers rather than as a binary
 * blob nobody can edit. `pnpm icons` redraws every size from this one definition, which is what
 * keeps the 48px favicon and the 1024px store icon the same drawing rather than two drawings that
 * happen to look alike. `assets/icon.svg` is written from the same numbers for anyone who wants
 * to open the mark in a vector editor.
 *
 * There is no rasteriser on this machine — no sharp, no resvg, and ffmpeg has no SVG decoder — so
 * this file rasterises what it draws. That is less mad than it sounds: the mark is three capsules
 * and a disc, every one of which is a distance test, and 4x supersampling is the whole of the
 * anti-aliasing. The PNG encoder underneath is `zlib`, which ships with node.
 */
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ASSETS = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets');

/**
 * The tokens this mark is allowed to use, copied from `packages/ui/src/tokens.ts`.
 *
 * Copied rather than imported because this script runs under plain node with no bundler and no
 * TypeScript, and an icon build that needs the workspace compiled first is one that stops working
 * the day somebody clones the repo. `tokens.test.ts` owns the values; if these drift the icon is
 * wrong, which is why they are named here rather than written as literals at the point of use.
 */
const FIELD = [0x1b, 0x44, 0xc4]; // A loaded member. The plate you press.
const ON_FIELD = [0xff, 0xff, 0xff]; // Ink on a loaded member.
const ON_FIELD_MUTED = [0xdd, 0xe6, 0xff]; // Secondary ink on one.
const BACKGROUND = [0xed, 0xee, 0xe9]; // The bench.
const TEXT = [0x16, 0x17, 0x1a]; // Carbon.
const ACCENT = [0x1a, 0x4f, 0xd6]; // The cord. A line you read, never a fill.

/**
 * The mark, at a nominal 1024, and the reason it is a K at all.
 *
 * A K is already a tensegrity joint: one upright member with two struts meeting it at a point. So
 * the letter is drawn as the structure rather than set as type — a **rod** for the stem, two
 * **cords** running off it, and a **node** where they meet, which are three of the silhouettes
 * DESIGN.md already names. The arms are thinner than the stem because a cord is not a rod, and
 * every end is round because a rod is turned on a lathe and terminates in a radius.
 *
 * The mark occupies 55% of the canvas. Android's adaptive mask guarantees only the central ~61%
 * of the foreground layer survives on every launcher, so this sits inside the safe circle with
 * room to spare, and reads as an ordinary inset on iOS where nothing is masked away.
 */
const S = 1024;
const TOP = 252;
const BOTTOM = 772;
const NODE_Y = 512;
const ROD_W = 64; // Stroke width, so the radius is half this.
const CORD_W = 52;
/**
 * The joint is drawn by **taking ink away**, not by adding it.
 *
 * The first pass put a filled disc here in the rod's own white, which was invisible against the
 * rod and read as an accidental blob where it crossed the cords. A pin is the honest mark and the
 * one a truss diagram actually uses: a circle of the ground showing through where the members
 * meet. It is the same reasoning that makes today's marker a collar rather than a chip — the
 * point is marked by an absence, so it cannot be mistaken for another filled member.
 */
const PIN_R = 30;

// Centred on the mark's own bounding box rather than on the stem, which put the drawing 25px
// right of centre — visible the moment it sits in a launcher grid beside anything else.
const STEM_X = 355;
const ARM_X = 675;

/** Day bench: the icon is a plate, because an app icon is the one thing in a product you press. */
const PLATE = { ground: FIELD, rod: ON_FIELD, cord: ON_FIELD_MUTED, pin: FIELD };

/** The alternate: the bench itself, with the cord in the one hue that means tension. */
const BENCH = { ground: BACKGROUND, rod: TEXT, cord: ACCENT, pin: BACKGROUND };

/** Distance from a point to a line segment — the whole of the capsule test. */
function distanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSquared));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * Is this sample inside the mark, and if so which part of it?
 *
 * Returned as a name rather than a colour so the two palettes can share one drawing.
 */
function partAt(x, y, scale) {
  const p = (v) => v * scale;
  if (Math.hypot(x - p(STEM_X), y - p(NODE_Y)) <= p(PIN_R)) return 'pin';
  if (distanceToSegment(x, y, p(STEM_X), p(TOP), p(STEM_X), p(BOTTOM)) <= p(ROD_W / 2))
    return 'rod';
  if (distanceToSegment(x, y, p(STEM_X), p(NODE_Y), p(ARM_X), p(TOP)) <= p(CORD_W / 2))
    return 'cord';
  if (distanceToSegment(x, y, p(STEM_X), p(NODE_Y), p(ARM_X), p(BOTTOM)) <= p(CORD_W / 2))
    return 'cord';
  return null;
}

/**
 * Rasterise at `size`, 4x supersampled.
 *
 * `transparent` drops the ground and leaves the mark alone on nothing, which is what Android's
 * adaptive foreground layer wants — the launcher paints the background itself, and a foreground
 * carrying its own would be a square inside the mask.
 */
function render(size, palette, transparent) {
  const scale = size / S;
  const samples = 4;
  const total = samples * samples;
  const pixels = Buffer.alloc(size * size * 4);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const hits = { rod: 0, cord: 0, pin: 0 };
      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const part = partAt(x + (sx + 0.5) / samples, y + (sy + 0.5) / samples, scale);
          if (part) hits[part] += 1;
        }
      }

      let [r, g, b] = palette.ground;
      let a = transparent ? 0 : 255;

      // Composited in drawing order: the cords pass behind the rod, and the node caps both.
      for (const part of ['cord', 'rod', 'pin']) {
        const coverage = hits[part] / total;
        if (coverage === 0) continue;
        const ink = palette[part];
        // The pin is the one part that is opaque on a transparent layer too: a hole through the
        // adaptive foreground would show the launcher's own background, not the plate's.
        const under = a / 255;
        // Over a transparent ground the ink also carries the alpha, or the edge of the mark would
        // blend toward a colour that is not there and fringe on a dark launcher.
        const outAlpha = coverage + under * (1 - coverage);
        r = Math.round((ink[0] * coverage + r * under * (1 - coverage)) / outAlpha);
        g = Math.round((ink[1] * coverage + g * under * (1 - coverage)) / outAlpha);
        b = Math.round((ink[2] * coverage + b * under * (1 - coverage)) / outAlpha);
        a = Math.round(outAlpha * 255);
      }

      const i = (y * size + x) * 4;
      pixels[i] = r;
      pixels[i + 1] = g;
      pixels[i + 2] = b;
      pixels[i + 3] = a;
    }
  }
  return pixels;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** 8-bit RGBA, no interlacing, filter 0 on every scanline. */
function encodePng(size, pixels) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;

  const stride = size * 4 + 1;
  const raw = Buffer.alloc(size * stride);
  for (let y = 0; y < size; y += 1) {
    raw[y * stride] = 0;
    pixels.copy(raw, y * stride + 1, y * size * 4, (y + 1) * size * 4);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const hex = ([r, g, b]) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');

function svg(palette) {
  const lines = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + S + ' ' + S + '">',
    '  <rect width="' + S + '" height="' + S + '" fill="' + hex(palette.ground) + '"/>',
    '  <g stroke-linecap="round" fill="none">',
    '    <path d="M' + STEM_X + ' ' + NODE_Y + ' L' + ARM_X + ' ' + TOP + '"',
    '          stroke="' + hex(palette.cord) + '" stroke-width="' + CORD_W + '"/>',
    '    <path d="M' + STEM_X + ' ' + NODE_Y + ' L' + ARM_X + ' ' + BOTTOM + '"',
    '          stroke="' + hex(palette.cord) + '" stroke-width="' + CORD_W + '"/>',
    '    <path d="M' + STEM_X + ' ' + TOP + ' L' + STEM_X + ' ' + BOTTOM + '"',
    '          stroke="' + hex(palette.rod) + '" stroke-width="' + ROD_W + '"/>',
    '  </g>',
    '  <circle cx="' + STEM_X + '" cy="' + NODE_Y + '" r="' + PIN_R + '"',
    '          fill="' + hex(palette.pin) + '"/>',
    '</svg>',
  ];
  return lines.join('\n') + '\n';
}

function write(name, size, palette, transparent = false) {
  writeFileSync(join(ASSETS, name), encodePng(size, render(size, palette, transparent)));
  console.log(name, size + 'px');
}

/**
 * **The one line that decides what the app looks like on a home screen.**
 *
 * `BENCH` ships. The mark is the same drawing either way — only the palette moves — so swapping
 * this to `PLATE` and rerunning is the whole of changing the app's face. `app.json`'s
 * `adaptiveIcon.backgroundColor` has to move with it: `#EDEEE9` for the bench, `#1B44C4` for the
 * plate, because Android paints that layer itself and a foreground of transparent pixels cannot
 * tell it which ground it was drawn against.
 */
const SHIPPED = BENCH;

write('icon.png', 1024, SHIPPED);
write('adaptive-icon.png', 1024, SHIPPED, true);
write('favicon.png', 48, SHIPPED);
writeFileSync(join(ASSETS, 'icon.svg'), svg(SHIPPED));

// The road not taken, kept renderable so the choice can be looked at rather than remembered.
write('icon-alternate.png', 1024, SHIPPED === BENCH ? PLATE : BENCH);
writeFileSync(join(ASSETS, 'icon-alternate.svg'), svg(SHIPPED === BENCH ? PLATE : BENCH));
console.log('icon.svg, icon-alternate.svg');
