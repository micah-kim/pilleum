/**
 * Make the sample photos for fixtures/posts/: soft gradients with film grain,
 * at the aspect ratios real rolls produce. Deterministic (seeded), so every
 * run gives the same bytes; files that already exist are skipped.
 *
 *   pnpm fixtures            generate any that are missing
 *   pnpm fixtures --force    regenerate all of them
 */
import { mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

type Rgb = [number, number, number];

interface Frame {
  post: string;
  file: string;
  width: number;
  height: number;
  /** Three colour stops along the gradient. */
  stops: [Rgb, Rgb, Rgb];
  /** Gradient direction in degrees (0 = left to right, 90 = top to bottom). */
  angle: number;
  /** Grain strength, 0–40. */
  grain: number;
  mono?: boolean;
}

// Palettes loosely after colour negative film, tungsten stock and black and white.
const portra: [Rgb, Rgb, Rgb] = [
  [214, 180, 150],
  [168, 140, 128],
  [88, 92, 104],
];
const dusk: [Rgb, Rgb, Rgb] = [
  [236, 196, 160],
  [181, 120, 112],
  [58, 54, 78],
];
const sea: [Rgb, Rgb, Rgb] = [
  [205, 214, 208],
  [120, 150, 158],
  [44, 62, 74],
];
const tungsten: [Rgb, Rgb, Rgb] = [
  [40, 52, 70],
  [92, 120, 150],
  [224, 170, 120],
];
const triX: [Rgb, Rgb, Rgb] = [
  [228, 228, 228],
  [128, 128, 128],
  [26, 26, 26],
];
const meadow: [Rgb, Rgb, Rgb] = [
  [222, 214, 170],
  [150, 160, 110],
  [62, 74, 58],
];

const frames: Frame[] = [
  {
    post: 'on-grain-and-waiting',
    file: 'first-light.jpg',
    width: 2400,
    height: 1600,
    stops: portra,
    angle: 100,
    grain: 18,
  },
  {
    post: 'a-roll-from-the-coast',
    file: 'harbour.jpg',
    width: 2400,
    height: 1600,
    stops: sea,
    angle: 95,
    grain: 16,
  },
  {
    post: 'a-roll-from-the-coast',
    file: 'nets.jpg',
    width: 1600,
    height: 2400,
    stops: portra,
    angle: 70,
    grain: 20,
  },
  {
    post: 'a-roll-from-the-coast',
    file: 'gulls.jpg',
    width: 1920,
    height: 2400,
    stops: sea,
    angle: 110,
    grain: 18,
  },
  {
    post: 'a-roll-from-the-coast',
    file: 'tide-line.jpg',
    width: 2600,
    height: 960,
    stops: dusk,
    angle: 90,
    grain: 14,
  },
  {
    post: 'a-roll-from-the-coast',
    file: 'kiosk.jpg',
    width: 2000,
    height: 2000,
    stops: tungsten,
    angle: 120,
    grain: 24,
  },
  {
    post: 'a-roll-from-the-coast',
    file: 'evening-ferry.jpg',
    width: 2400,
    height: 1600,
    stops: dusk,
    angle: 80,
    grain: 20,
  },
  {
    post: 'a-roll-from-the-coast',
    file: 'rope.jpg',
    width: 1600,
    height: 2400,
    stops: triX,
    angle: 60,
    grain: 28,
    mono: true,
  },
  {
    post: 'a-roll-from-the-coast',
    file: 'last-frame.jpg',
    width: 2400,
    height: 1350,
    stops: sea,
    angle: 100,
    grain: 22,
  },
  {
    post: 'on-the-unreasonable-pleasure-of-waiting-a-whole-week-to-see-what-you-photographed',
    file: 'darkroom-door.jpg',
    width: 1920,
    height: 2400,
    stops: triX,
    angle: 95,
    grain: 30,
    mono: true,
  },
  {
    post: 'the-first-roll',
    file: 'kitchen-window.jpg',
    width: 2400,
    height: 1600,
    stops: meadow,
    angle: 30,
    grain: 22,
  },
];

/** mulberry32: a tiny seeded PRNG. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedOf(text: string): number {
  let h = 2166136261;
  for (const char of text) h = Math.imul(h ^ char.charCodeAt(0), 16777619);
  return h >>> 0;
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function render(frame: Frame): Buffer {
  const { width, height, stops, grain } = frame;
  const rand = random(seedOf(`${frame.post}/${frame.file}`));
  const data = Buffer.alloc(width * height * 3);
  const rad = (frame.angle * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  const span = Math.abs(dx) * width + Math.abs(dy) * height;
  const offset = Math.min(0, dx * width) + Math.min(0, dy * height);
  // A soft blob of light somewhere in the frame, so it reads as a place rather than a swatch.
  const bx = width * (0.25 + rand() * 0.5);
  const by = height * (0.2 + rand() * 0.4);
  const br = Math.max(width, height) * (0.35 + rand() * 0.2);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const t = Math.min(1, Math.max(0, (x * dx + y * dy - offset) / span));
      let color = t < 0.5 ? mix(stops[0], stops[1], t * 2) : mix(stops[1], stops[2], (t - 0.5) * 2);
      const d = Math.hypot(x - bx, y - by) / br;
      const glow = Math.max(0, 1 - d) ** 2 * 26;
      const vx = x / width - 0.5;
      const vy = y / height - 0.5;
      const vignette = 1 - (vx * vx + vy * vy) * 0.55;
      // Grain: the sum of three uniforms is close enough to Gaussian.
      const noise = (rand() + rand() + rand() - 1.5) * grain;
      color = color.map((c) => (c + glow) * vignette + noise) as Rgb;
      if (frame.mono) {
        const l = color[0] * 0.3 + color[1] * 0.59 + color[2] * 0.11;
        color = [l, l, l];
      }
      const i = (y * width + x) * 3;
      data[i] = Math.max(0, Math.min(255, color[0]));
      data[i + 1] = Math.max(0, Math.min(255, color[1]));
      data[i + 2] = Math.max(0, Math.min(255, color[2]));
    }
  }
  return data;
}

async function main() {
  const force = process.argv.includes('--force');
  const root = path.resolve(
    process.argv.find((a) => a.startsWith('--dir='))?.slice(6) ?? 'fixtures/posts',
  );
  let made = 0;
  for (const frame of frames) {
    const target = path.join(root, frame.post, frame.file);
    if (!force) {
      try {
        await stat(target);
        continue;
      } catch {
        // missing: make it
      }
    }
    await mkdir(path.dirname(target), { recursive: true });
    await sharp(render(frame), { raw: { width: frame.width, height: frame.height, channels: 3 } })
      .jpeg({ quality: 84, mozjpeg: true })
      .toFile(target);
    made++;
  }
  console.log(
    made === 0
      ? 'Fixture photos are up to date.'
      : `Made ${made} fixture photo${made === 1 ? '' : 's'}.`,
  );
}

await main();
