/**
 * A homemade Minecraft meadow for the deck's fly-brained bee: procedural 320×200 pixel art (nothing from Mojang).
 * A blocky Minecraft bee labeled `Drosophila` buzzes out from an oak tree's bee nest, dips to taste a poppy, startles
 * away from an expanding dark looming square (the "fear" stimulus from Ro0oney's video / MaleCNSBee's Giant Fiber test),
 * then chases a second bee humming Minecraft note-block particles. `hooks` hears each state and horizontal drift so the
 * 3D fly on stage reacts along with it. Returns a function that stops it.
 */
export type BeeState = 'fly' | 'feed' | 'startle' | 'sing';
type BeeHooks = { update: (state: BeeState, steer: number, dt: number) => void };
type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  kind: 'pollen' | 'note' | 'heart' | 'bang';
  color: string;
};

const W = 320,
  H = 200,
  TILE = 16;
export const CYCLE_SECONDS = 12.2;

/** Deterministic pseudo-random in 0..1 for crisp procedural block textures. */
const noise = (x: number, y: number, seed = 1) => {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return n - Math.floor(n);
};

function canvasOf(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Paint a 16×16 procedural pixel block tile. */
function tile(paint: (x: number, y: number, n: number) => string | null) {
  const c = canvasOf(TILE, TILE),
    g = c.getContext('2d')!;
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      const color = paint(x, y, noise(x, y));
      if (!color) continue;
      g.fillStyle = color;
      g.fillRect(x, y, 1, 1);
    }
  return c;
}

/** Draw tiny pixel art from ASCII rows at integer coordinates. */
function sprite(rows: string[], palette: Record<string, string>) {
  const c = canvasOf(rows[0].length, rows.length),
    g = c.getContext('2d')!;
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (!palette[ch]) return;
      g.fillStyle = palette[ch];
      g.fillRect(x, y, 1, 1);
    }),
  );
  return c;
}

const POPPY = [
  '....rrr....',
  '...rRRRr...',
  '...rRKRr...',
  '....rrr....',
  '.....g.....',
  '....gg.....',
  '.....g.g...',
  '.....gg....',
  '.....g.....',
  '.....g.....',
];
const DANDELION = [
  '....yyy....',
  '...yYYYy...',
  '...yYOYy...',
  '....yyy....',
  '.....g.....',
  '....gg.....',
  '.....g.....',
  '.....g.....',
];
const HEART = ['.kk.kk.', 'kRRkRRk', 'kRWRRRk', 'kRRRRRk', '.kRRRk.', '..kRk..', '...k...'];
const DRUMSTICK = ['....kkk', '...kMMk', '..kMMLk', '.kMMMk.', '.kMkk..', 'kWkk...', 'kk.....'];
const NOTE = ['...xxxx', '...x..x', '...x...', '...x...', '.xxx...', 'xxxx...', '.xx....'];

const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const smooth = (u: number) => {
  const c = Math.max(0, Math.min(1, u));
  return c * c * (3 - 2 * c);
};

export type BeeSample = {
  state: BeeState;
  x: number;
  y: number;
  facing: 1 | -1;
  angry: boolean;
  pollen: boolean;
  loom: number;
  other: { x: number; y: number; facing: 1 | -1 } | null;
  hunger: number;
  hud: string;
};

/**
 * Pure choreography over one repeating 12.2-second cycle:
 *   0.0–2.0  buzz from the oak bee nest out to a red poppy
 *   2.0–4.0  hover low and taste nectar (proboscis / MN9)
 *   4.0–6.6  expanding dark square looms in; eyes flash red and the bee startles away (Giant Fiber escape)
 *   6.6–10.6 a second bee drifts across the meadow; our fly-brained bee chases it humming notes (pIP10)
 *  10.6–12.2 cruise back to the nest side
 */
export function sampleCycle(seconds: number): BeeSample {
  const t = ((seconds % CYCLE_SECONDS) + CYCLE_SECONDS) % CYCLE_SECONDS;
  const bob = Math.sin(seconds * 5.2) * 3.5;

  // Phase 1a: buzz out to poppy 1 (x = 120, y = 122)
  if (t < 2.0) {
    const u = smooth(t / 2.0);
    return {
      state: 'fly',
      x: lerp(72, 120, u),
      y: lerp(96, 121, u) + bob,
      facing: 1,
      angry: false,
      pollen: false,
      loom: 0,
      other: null,
      hunger: Math.max(5, Math.round(7 - u)),
      hud: 'DNp09 · foraging',
    };
  }
  // Phase 1b: dip and taste the poppy
  if (t < 4.0) {
    const u = (t - 2.0) / 2.0;
    const dip = Math.sin(u * Math.PI) * 7;
    return {
      state: 'feed',
      x: 120 + Math.sin(t * 3.4) * 3,
      y: 123 + dip + Math.sin(t * 7) * 1.2,
      facing: 1,
      angry: false,
      pollen: u > 0.35,
      loom: 0,
      other: null,
      hunger: u > 0.55 ? 8 : 7,
      hud: 'LB3 sugar → MN9 tasting',
    };
  }
  // Phase 2: looming dark square approaches; bee startles backward and upward
  if (t < 6.6) {
    const local = t - 4.0;
    const loom = local < 1.1 ? smooth(local / 1.1) : Math.max(0, 1 - (local - 1.1) / 0.55);
    if (local < 0.75) {
      const u = smooth(local / 0.75);
      return {
        state: 'fly',
        x: lerp(120, 152, u),
        y: lerp(121, 108, u) + bob * 0.6,
        facing: 1,
        angry: local > 0.55,
        pollen: true,
        loom,
        other: null,
        hunger: 8,
        hud: local > 0.45 ? 'LPLC2 · looming object' : 'DNp09 · flying',
      };
    }
    const u = smooth(Math.min(1, (local - 0.75) / 0.85));
    const settle = local > 1.6 ? smooth((local - 1.6) / 1.0) : 0;
    const x = lerp(152, 92, u) + settle * 24;
    const y = lerp(108, 66, u) + settle * 20 + Math.sin(seconds * 11) * (1 - settle) * 2;
    return {
      state: local < 1.85 ? 'startle' : 'fly',
      x,
      y,
      facing: local < 1.65 ? -1 : 1,
      angry: local < 1.9,
      pollen: true,
      loom,
      other: null,
      hunger: 7,
      hud: local < 1.9 ? 'LPLC2 → Giant Fiber ESCAPE!' : 'DNp09 · recovering',
    };
  }
  // Phase 3: a second bee flies in; our bee chases it humming courtship notes
  if (t < 10.6) {
    const u = (t - 6.6) / 4.0;
    const otherX = lerp(330, 56, u);
    const otherY = 76 + Math.sin(seconds * 3.8 + 1.1) * 9;
    // First meet it moving right, then swing around and pursue it leftward.
    if (u < 0.32) {
      const v = smooth(u / 0.32);
      const x = lerp(116, 204, v);
      const y = lerp(86, 84, v) + bob * 0.8;
      return {
        state: 'sing',
        x,
        y,
        facing: 1,
        angry: false,
        pollen: false,
        loom: 0,
        other: { x: otherX, y: otherY, facing: -1 },
        hunger: 7,
        hud: 'pIP10 · courtship song ♪',
      };
    }
    const v = smooth((u - 0.32) / 0.68);
    const x = lerp(204, 102, v);
    const y = lerp(84, 80, v) + Math.sin(seconds * 6.5) * 4;
    return {
      state: 'sing',
      x,
      y,
      facing: -1,
      angry: false,
      pollen: false,
      loom: 0,
      other: { x: otherX, y: otherY, facing: -1 },
      hunger: 6,
      hud: 'pIP10 · courtship song ♪',
    };
  }
  // Phase 4: loop back toward the oak tree nest
  const u = smooth((t - 10.6) / (CYCLE_SECONDS - 10.6));
  const otherX = lerp(56, -24, u);
  return {
    state: 'fly',
    x: lerp(102, 72, u),
    y: lerp(80, 96, u) + bob,
    facing: -1,
    angry: false,
    pollen: false,
    loom: 0,
    other: otherX > -18 ? { x: otherX, y: 74 + Math.sin(seconds * 3.8 + 1.1) * 8, facing: -1 } : null,
    hunger: 6,
    hud: 'DNp09 · roaming',
  };
}

function buildBackdrop() {
  const c = canvasOf(W, H),
    g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;

  // Classic Minecraft daytime sky + square sun.
  const sky = g.createLinearGradient(0, 0, 0, 150);
  sky.addColorStop(0, '#6ea2ff');
  sky.addColorStop(0.65, '#99c4ff');
  sky.addColorStop(1, '#c8e0ff');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(255, 252, 210, 0.32)';
  g.fillRect(256, 10, 32, 32);
  g.fillStyle = '#fff9c4';
  g.fillRect(260, 14, 24, 24);

  // Continuous stepped blocky hills along the horizon.
  g.fillStyle = '#7db37a';
  for (const [x, y, w, h] of [
    [48, 122, 68, 26],
    [104, 130, 96, 18],
    [188, 118, 76, 30],
    [252, 126, 68, 22],
  ]) {
    g.fillRect(x, y, w, h);
    g.fillStyle = '#6da36a';
    g.fillRect(x, y, w, 2);
    g.fillStyle = '#7db37a';
  }

  // Procedural 16×16 Minecraft-style block tiles.
  const grass = tile((x, y, n) => {
    const lip = 3 + ((x * 5 + 3) % 3);
    if (y < lip) return y === 0 ? (n > 0.5 ? '#6cc349' : '#5ab53a') : n > 0.6 ? '#53a635' : '#438f29';
    if (n > 0.88) return '#757575';
    return n > 0.55 ? '#8b6240' : n > 0.25 ? '#755033' : '#634229';
  });
  const dirt = tile((_x, _y, n) => (n > 0.9 ? '#747474' : n > 0.55 ? '#865d3c' : n > 0.22 ? '#724d31' : '#5e3e26'));
  const log = tile((x, _y, n) => {
    if (x === 0 || x === 15) return '#42301b';
    return x % 4 === 0 ? (n > 0.4 ? '#4d381f' : '#5d4528') : n > 0.5 ? '#6e5332' : '#5f4629';
  });
  const leaves = tile((x, y, n) => {
    if (n < 0.14 && (x + y) % 3 === 0) return null;
    return n > 0.68 ? '#58a13d' : n > 0.34 ? '#3f7f29' : '#2d611d';
  });
  const nest = tile((x, y, n) => {
    if (y >= 8 && y <= 11 && x >= 11 && x <= 14) return '#24180b';
    if (y === 0 || y === 15 || x === 0 || x === 15) return '#8d611f';
    if (y % 4 === 0) return '#a87426';
    return n > 0.5 ? '#dfaa49' : '#cfa03c';
  });

  // Meadow terrain: raised terrace on left (cols 0..3) and right (cols 17..19), meadow basin in the center.
  for (let col = 0; col < 20; col++) {
    const topRow = col <= 3 || col >= 17 ? 8 : 9;
    g.drawImage(grass, col * TILE, topRow * TILE);
    for (let row = topRow + 1; row < 13; row++) g.drawImage(dirt, col * TILE, row * TILE);
  }

  // Oak tree on left terrace + bee nest hanging under its branch.
  for (let row = 5; row <= 7; row++) g.drawImage(log, 2 * TILE, row * TILE);
  for (const [col, row] of [
    [1, 2],
    [2, 2],
    [3, 2],
    [0, 3],
    [1, 3],
    [2, 3],
    [3, 3],
    [4, 3],
    [0, 4],
    [1, 4],
    [2, 4],
    [3, 4],
    [4, 4],
  ])
    g.drawImage(leaves, col * TILE, row * TILE);
  g.drawImage(nest, 3 * TILE, 5 * TILE);

  // Flowers & tiny grass blades across the meadow.
  const poppy = sprite(POPPY, { r: '#c82020', R: '#f03434', K: '#3a1010', g: '#3e8c28' });
  const dandelion = sprite(DANDELION, { y: '#e0b018', Y: '#ffdf38', O: '#c98810', g: '#3e8c28' });
  g.drawImage(poppy, 114, 134);
  g.drawImage(dandelion, 166, 136);
  g.drawImage(poppy, 218, 134);
  g.drawImage(dandelion, 250, 136);
  g.fillStyle = '#4c9e30';
  for (const [x, y] of [
    [76, 141],
    [94, 142],
    [146, 141],
    [194, 142],
    [238, 141],
    [282, 125],
    [298, 126],
  ]) {
    g.fillRect(x, y, 1, 3);
    g.fillRect(x + 2, y + 1, 1, 2);
  }

  // Static 9-slot Minecraft hotbar at the bottom center.
  const barW = 146,
    barX = Math.floor((W - barW) / 2),
    barY = 179;
  g.fillStyle = 'rgba(20, 20, 20, 0.72)';
  g.fillRect(barX, barY, barW, 18);
  g.fillStyle = '#8b8b8b';
  g.fillRect(barX, barY, barW, 1);
  g.fillRect(barX, barY + 17, barW, 1);
  for (let i = 0; i < 9; i++) {
    const sx = barX + 1 + i * 16;
    g.fillStyle = '#373737';
    g.fillRect(sx, barY + 1, 15, 16);
    g.fillStyle = '#686868';
    g.fillRect(sx + 1, barY + 2, 13, 14);
  }
  // Selected slot 1 highlight + iconic tiny items (poppy, honey bottle, redstone dust, note block).
  g.strokeStyle = '#f5f5f5';
  g.lineWidth = 1;
  g.strokeRect(barX + 0.5, barY + 0.5, 16, 17);
  g.drawImage(poppy, barX + 3, barY + 4);
  // Slot 2: honey bottle
  g.fillStyle = '#d4e8f0';
  g.fillRect(barX + 22, barY + 4, 4, 2);
  g.fillStyle = '#e89b1c';
  g.fillRect(barX + 20, barY + 6, 8, 8);
  g.fillStyle = '#ffd24c';
  g.fillRect(barX + 21, barY + 7, 3, 5);
  // Slot 3: redstone / neuron cluster
  g.fillStyle = '#d81b1b';
  g.fillRect(barX + 37, barY + 7, 6, 5);
  g.fillStyle = '#ff6b6b';
  g.fillRect(barX + 38, barY + 6, 3, 2);
  g.fillRect(barX + 41, barY + 9, 2, 2);
  // Slot 4: note block
  g.fillStyle = '#6e4526';
  g.fillRect(barX + 53, barY + 5, 8, 8);
  g.fillStyle = '#472a15';
  g.fillRect(barX + 55, barY + 7, 4, 4);

  return c;
}

/** Draw a chunky 3/4-view pixel-art Minecraft bee at integer coordinates. */
function drawBee(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: 1 | -1,
  t: number,
  angry: boolean,
  pollen: boolean,
  scale = 1,
  label?: string,
) {
  const rx = Math.round(x),
    ry = Math.round(y);
  ctx.save();
  ctx.translate(rx, ry);
  ctx.scale(facing * scale, scale);

  // Subtle drop shadow directly below if close to the meadow floor.
  const wingLift = Math.sin(t * 44) > 0 ? -4 : -1;

  // Back wing (slightly behind top edge).
  ctx.fillStyle = 'rgba(225, 245, 255, 0.62)';
  ctx.fillRect(-5, -13 + wingLift, 7, 4);

  // Top 3/4 face (gives the chunky Minecraft cube read).
  ctx.fillStyle = '#fae06b';
  ctx.fillRect(-10, -10, 20, 3);
  ctx.fillStyle = '#4a331e';
  ctx.fillRect(-10, -10, 3, 3);
  ctx.fillRect(-5, -10, 3, 3);
  ctx.fillRect(1, -10, 3, 3);

  // Main rectangular voxel body.
  ctx.fillStyle = '#f2c130';
  ctx.fillRect(-11, -7, 22, 13);
  // Lighter front face edge & darker underside.
  ctx.fillStyle = '#f9d452';
  ctx.fillRect(7, -7, 4, 13);
  ctx.fillStyle = '#c48d1a';
  ctx.fillRect(-11, 4, 22, 2);

  // Three dark-brown Minecraft bee stripes + tiny stinger.
  ctx.fillStyle = '#332214';
  ctx.fillRect(-11, -7, 3, 13);
  ctx.fillRect(-5, -7, 3, 13);
  ctx.fillRect(1, -7, 3, 13);
  ctx.fillRect(-13, -1, 2, 2);

  // Iconic Minecraft bee eyes (cyan-cornered normally, glowing red when startled/angry).
  ctx.fillStyle = angry ? '#e01b1b' : '#18131a';
  ctx.fillRect(7, -4, 3, 5);
  ctx.fillStyle = angry ? '#ff7b7b' : '#4ecce6';
  ctx.fillRect(7, -4, 1, 2);
  if (!angry) {
    ctx.fillStyle = '#d4a020';
    ctx.fillRect(8, 2, 2, 1);
  }

  // Two stubby pixel antennae out front.
  ctx.fillStyle = '#24170d';
  ctx.fillRect(11, -6, 4, 2);
  ctx.fillRect(10, -9, 3, 2);

  // Six dangling pixel legs tucked beneath.
  const legSway = Math.round(Math.sin(t * 14));
  ctx.fillStyle = '#2a1c10';
  ctx.fillRect(-7 + legSway, 6, 2, 3);
  ctx.fillRect(-1 + legSway, 6, 2, 3);
  ctx.fillRect(5 + legSway, 6, 2, 3);

  // Pollen dust clinging to the belly after tasting a flower.
  if (pollen) {
    ctx.fillStyle = '#fff59d';
    ctx.fillRect(-6, 3, 1, 1);
    ctx.fillRect(-2, 4, 2, 1);
    ctx.fillRect(3, 3, 1, 1);
    ctx.fillRect(6, 4, 1, 1);
  }

  // Front translucent fluttering wing.
  ctx.fillStyle = 'rgba(240, 250, 255, 0.82)';
  ctx.fillRect(-2, -12 + wingLift, 8, 5);
  ctx.fillStyle = 'rgba(155, 195, 220, 0.85)';
  ctx.fillRect(-2, -12 + wingLift, 8, 1);
  ctx.fillRect(-2, -8 + wingLift, 8, 1);

  ctx.restore();

  // Floating Minecraft nametag (unflipped, crisp centered box with breathing room above flapping wings).
  if (label) {
    ctx.font = 'bold 6px monospace';
    ctx.textAlign = 'center';
    const w = Math.ceil(ctx.measureText(label).width) + 6;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.fillRect(rx - Math.floor(w / 2), ry - 28, w, 9);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, rx, ry - 21);
  }
}

export function minecraft(canvas: HTMLCanvasElement, hooks: BeeHooks): () => void {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const backdrop = buildBackdrop();
  const heart = sprite(HEART, { k: '#220808', R: '#e31e1e', W: '#ff9a9a' });
  const drum = sprite(DRUMSTICK, { k: '#24140a', M: '#b86830', L: '#df9452', W: '#f0e2c8' });
  const noteColors = ['#55ff55', '#55ffff', '#ffff55', '#ff55ff'];
  const notes = noteColors.map(color => sprite(NOTE, { x: color }));
  const noteShadow = sprite(NOTE, { x: 'rgba(0, 0, 0, 0.45)' });

  let particles: Particle[] = [];
  let frame = 0,
    started = 0,
    last = 0,
    lastSpawn = 0,
    prevX = 72;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const render = (elapsed: number, dt: number) => {
    const s = sampleCycle(elapsed);
    const vx = dt > 0 ? (s.x - prevX) / dt : 0;
    prevX = s.x;
    hooks.update(s.state, Math.max(-1, Math.min(1, vx / 55)), dt);

    // Spawn ambient pollen, hearts, exclamation, or courtship note-block particles.
    if (!reduce && elapsed - lastSpawn > 0.24) {
      if (s.state === 'feed') {
        lastSpawn = elapsed;
        particles.push({
          x: s.x + (Math.random() - 0.5) * 10,
          y: s.y + 4,
          vx: (Math.random() - 0.5) * 8,
          vy: -12 - Math.random() * 8,
          life: 0,
          max: 0.9,
          kind: Math.random() > 0.65 ? 'heart' : 'pollen',
          color: '#fff27a',
        });
      } else if (s.state === 'sing') {
        lastSpawn = elapsed;
        particles.push({
          x: s.x + s.facing * 15,
          y: s.y - 6,
          vx: s.facing * 10 + (Math.random() - 0.5) * 6,
          vy: -14 - Math.random() * 6,
          life: 0,
          max: 1.0,
          kind: 'note',
          color: String(Math.floor(Math.random() * notes.length)),
        });
      } else if (s.state === 'startle' && s.loom > 0.5) {
        lastSpawn = elapsed;
        particles.push({
          x: s.x + 12,
          y: s.y - 12,
          vx: 4,
          vy: -14,
          life: 0,
          max: 0.55,
          kind: 'bang',
          color: '#ff5252',
        });
      }
    }
    particles = particles.filter(p => (p.life += dt) < p.max);
    for (const p of particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    // 1. Static blocky meadow backdrop.
    ctx.drawImage(backdrop, 0, 0);

    // 2. Drifting flat Minecraft clouds.
    for (const [base, y, w] of [
      [20, 18, 46],
      [140, 26, 58],
      [250, 14, 42],
    ]) {
      const cx = (((base + elapsed * 6) % (W + 70)) - 60) | 0;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx, y, w, 7);
      ctx.fillStyle = '#d8e6f8';
      ctx.fillRect(cx, y + 7, w, 2);
    }

    // 3. Looming dark square (Ro0oney's expanding dark-square "fear" test / looming shadow).
    if (s.loom > 0.02) {
      const size = Math.round(6 + s.loom * 38);
      const lx = Math.round(188 - s.loom * 18 - size / 2);
      const ly = Math.round(98 - size / 2);
      ctx.fillStyle = `rgba(18, 12, 24, ${0.4 + s.loom * 0.55})`;
      ctx.fillRect(lx, ly, size, size);
      ctx.strokeStyle = s.loom > 0.65 ? '#ff4444' : '#3a2c48';
      ctx.lineWidth = 1;
      ctx.strokeRect(lx + 0.5, ly + 0.5, size - 1, size - 1);
    }

    // 4. Second bee (during courtship song phase) + our fly-brained bee.
    if (s.other) drawBee(ctx, s.other.x, s.other.y, s.other.facing, elapsed + 0.5, false, false, 0.85);
    // Soft ground shadow under our bee.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.fillRect(Math.round(s.x - 8), 144, 16, 2);
    drawBee(ctx, s.x, s.y, s.facing, elapsed, s.angry, s.pollen, 1, 'Drosophila');

    // 5. Particles (pollen motes, hearts, note-block eighth notes, startle bang).
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, 1 - p.life / p.max);
      if (p.kind === 'pollen') {
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), 2, 2);
      } else if (p.kind === 'heart') {
        ctx.drawImage(heart, Math.round(p.x - 3), Math.round(p.y - 3));
      } else if (p.kind === 'note') {
        const nx = Math.round(p.x - 3),
          ny = Math.round(p.y - 3);
        ctx.drawImage(noteShadow, nx + 1, ny + 1);
        ctx.drawImage(notes[Number(p.color) % notes.length], nx, ny);
      } else {
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), 2, 5);
        ctx.fillRect(Math.round(p.x), Math.round(p.y + 7), 2, 2);
      }
    }
    ctx.globalAlpha = 1;

    // 6. Dynamic Minecraft HUD: hearts, hunger drumsticks, and MaleCNS action bar.
    const barX = Math.floor((W - 146) / 2);
    for (let i = 0; i < 8; i++) {
      const jitter = s.angry ? (Math.floor(elapsed * 20) + i) % 2 : 0;
      ctx.drawImage(heart, barX + i * 8, 169 + jitter);
    }
    for (let i = 0; i < s.hunger; i++) ctx.drawImage(drum, barX + 146 - (i + 1) * 8, 169);
    // Action-bar circuit label (just like MaleCNSBee's `/malecns watch` action bar).
    ctx.font = 'bold 6px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.fillText(s.hud, W / 2 + 1, 165);
    ctx.fillStyle = s.angry ? '#ff7b7b' : s.state === 'sing' ? '#7dffb2' : '#f8f8f0';
    ctx.fillText(s.hud, W / 2, 164);
  };

  if (reduce) {
    render(2.8, 0);
    return () => {};
  }
  const tick = (ms: number) => {
    frame = requestAnimationFrame(tick);
    const now = ms / 1000;
    if (!started) started = now;
    const dt = last ? Math.min(0.05, now - last) : 0;
    if (dt && dt < 0.03) return;
    last = now;
    render(now - started, dt);
  };
  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}
