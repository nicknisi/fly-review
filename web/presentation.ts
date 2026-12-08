import { BrainView } from './brain-view.js';
import { FlyModel, SABER_BPM } from './fly-model.js';
import { doom } from './doom.js';
import { minecraft } from './minecraft.js';
import type { BeeState } from './minecraft.js';
import { PULL_REQUEST_CASE_ID, parsePatch } from '../src/review-cases.js';
import type { ReviewCase } from '../src/review-cases.js';
import { reviewUnits } from '../src/review-hunks.js';
import type { BrainAnatomy, ReviewFrame } from '../src/review-brain.js';
import type { ReviewState } from '../src/review-types.js';

/**
 * The talk deck at /presentation. Every number comes from /deck.json (npm run deck, generated from the measured record);
 * every brain you see is a real recording of the simulator, played back. Slide text is facts and Nick's own words.
 */
type Frame = Omit<ReviewFrame, 'inputSpikes' | 'activity'>;
type Shown = { id: string; title: string; filename: string; diff: { kind: string; text: string }[] };
type Recording = {
  lesson: string;
  verdict: string;
  behavior: string;
  feedHz: number;
  avoidHz: number;
  approachHz: number;
  ppl1Hz: number;
  pamHz: number;
  activeKenyon: number;
  shuffle: string | null;
  stimuli: Record<string, number>;
  frames: Frame[];
  note: string;
  review: Shown | null;
};
type Pick = Shown & {
  label: 'bug' | 'fine';
  smell: string | null;
  fly: { verdict: string; share: number; behavior: string };
};
type Numbers = {
  neurons: number;
  connections: number;
  kenyonCells: number;
  rate: number;
  passes: number;
  plasticSynapses: number;
  glomeruli: number;
  lessons: number;
  heldOut: number;
  balanced: number;
  agree: number;
  caught: [number, number];
  approved: [number, number];
  falseAlarms: number;
  bugsApproved: number;
  abstained: number;
  votes: number;
  naiveAgree: number;
  bundled: { agree: number; judged: number };
  logisticAgree: number;
  shuffled: { caught: [number, number]; bugsApproved: number };
  answerKey: Record<string, { single: number; glomerulus: string; logistic: number; fly: number | null }>;
  prs: { pr: string; title: string; verdict: string; share: number; looked: string | null }[];
  intent: {
    tickets: number;
    rightApproved: [number, number];
    rightObjected: number;
    wrongCaught: [number, number];
    sameVerdict: number;
    balanced: number;
    spreadsheetBalanced: number;
    spreadsheetRightApproved: [number, number];
    refactorsApproved: [number, number];
    refactorsObjected: number;
    prCode: { total: number; approved: number; objected: number };
  };
};
type Deck = {
  numbers: Numbers;
  receptors: { key: string; label: string; question: string; silenced: boolean }[];
  recordings: Record<string, Recording>;
  pool: Pick[];
  poolRule: string;
  /** The harder test's example ticket: the right and the wrong change, with the fly's recorded vote on each. */
  intentExample: (Shown & { kind: 'right' | 'wrong'; fly: { verdict: string; share: number } })[];
};
type Slide = {
  id: string;
  minutes: string;
  className?: string;
  steps?: number;
  /** The premise, before the fly is plugged in: no brain, no fly. */
  bare?: boolean;
  build: (host: HTMLElement) => void;
  enter?: (step: number) => void;
  notes: string[];
};

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};
const html = (host: HTMLElement, markup: string) => host.insertAdjacentHTML('beforeend', markup);
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

// The stage: the real brain, and the fly in its corner.
const view = new BrainView(el<HTMLCanvasElement>('brain'), () => {});
view.rotating = !reduce.matches;
let fly: FlyModel | null = null;
try {
  fly = new FlyModel(el('fly'));
} catch {
  el('fly').hidden = true;
}
const rest = { feed: 0, groom: 0, escape: 0, input: 0, approach: 0, avoid: 0, arousal: 0, smell: 0, dopamine: 0 };
/** The deck's resting camera. The canvas itself is shifted right in CSS so the brain sits beside the text, not behind it. */
const home = () => view.aim([0, 0, 0], 2.9);
let override: Partial<typeof rest> | null = null;
let lastDrive = rest;
const drive = (d: typeof rest) => {
  lastDrive = d;
  fly?.drive(override ? { ...d, ...override } : d);
};
/** A startle laid over whatever the recording is driving: wings up, body braced, for a moment. */
function flinch() {
  override = { ...override, escape: 0.5, arousal: 1 };
  drive(lastDrive);
  setTimeout(() => {
    override = null;
    drive(lastDrive);
  }, 170);
}

type Playback = { recording: Recording; started: number; binMs: number; loop: boolean; peak: number };
let playing: Playback | null = null;
/** What the slide was playing before the fly was touched; it resumes when the touch's recording ends. */
let resume: Playback | null | undefined;
let shownFrame = -1;
const playback = (recording: Recording, binMs: number, loop: boolean): Playback => ({
  recording,
  started: performance.now(),
  binMs: reduce.matches ? 0 : binMs,
  loop,
  peak: Math.max(1, ...recording.frames.map(f => f.spikes)),
});
function play(name: string, loop = true) {
  const recording = deck.recordings[name];
  if (!recording) return;
  resume = undefined;
  el('touch').classList.remove('on');
  playing = playback(recording, 420, loop);
  shownFrame = -1;
}
function still() {
  resume = undefined;
  el('touch').classList.remove('on');
  playing = null;
  shownFrame = -1;
  view.setActivity([]);
  view.setReadoutActivity(null);
  view.setMushroomActivity(null, null, null);
  drive(rest);
  for (const id of ['kenyon', 'avoid', 'approach', 'dan', 'feed']) el(`readout-${id}`).textContent = '—';
}
function show(frame: Frame, peak: number) {
  view.setActivity(frame.activity3d ?? []);
  view.setReadoutActivity(frame.readoutCounts ?? null);
  view.setMushroomActivity(frame.kenyonActive3d ?? null, frame.mbonCounts ?? null, frame.danCounts ?? null);
  const avoid = frame.avoidHz ?? 0,
    approach = frame.approachHz ?? 0,
    total = avoid + approach,
    share = total >= 20 ? avoid / total : 0.5;
  drive({
    feed: frame.feedHz / 90,
    groom: frame.groomHz / 200,
    escape: frame.escapeHz / 480,
    input: 0.3,
    approach: Math.max(0, (0.5 - share) / 0.5),
    avoid: Math.max(0, (share - 0.5) / 0.5),
    arousal: frame.spikes / peak,
    smell: (frame.activeKenyon ?? 0) / 300,
    dopamine: ((frame.ppl1Hz ?? 0) + (frame.pamHz ?? 0)) / 250,
  });
  el('readout-kenyon').textContent = String(frame.activeKenyon ?? 0);
  el('readout-avoid').textContent = `${avoid.toFixed(0)} Hz`;
  el('readout-approach').textContent = `${approach.toFixed(0)} Hz`;
  el('readout-dan').textContent = `${((frame.ppl1Hz ?? 0) + (frame.pamHz ?? 0)).toFixed(0)} Hz`;
  el('readout-feed').textContent = `${frame.feedHz.toFixed(0)} Hz`;
}
function tick(now: number) {
  if (playing) {
    const { recording, started, binMs, loop, peak } = playing;
    const n = recording.frames.length;
    const cycle = n * binMs + 1800;
    let t = now - started;
    if (loop && binMs) t %= cycle;
    if (resume !== undefined && t > n * binMs + 900) {
      // The touch's recording is over: hand the stage back to the slide.
      const back = resume;
      still();
      if (back) playing = { ...back, started: now };
    } else {
      const index = binMs ? Math.min(n - 1, Math.floor(t / binMs)) : n - 1;
      if (index !== shownFrame) {
        shownFrame = index;
        show(recording.frames[index], peak);
      }
    }
  }
  view.draw(now, reduce.matches);
  requestAnimationFrame(tick);
}

/** The fly's applause: its real grooming recording on the brain, with the front legs rubbing together instead of sweeping. */
function applaud(target: string) {
  home();
  if (fly) fly.groomStyle = 'rub';
  play('poke-antennae');
  // Turn to face the picture or the logo once the slide has laid out.
  requestAnimationFrame(() => {
    const r = document.querySelector('.slide.on ' + target)?.getBoundingClientRect();
    if (r) fly?.face({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  });
}

/** What a touch does, in plain words. The neuron names stay in deck.json. */
const TOUCH: Record<string, string> = {
  sugar: 'Sugar on its tongue: taste neurons fire, and the tongue comes out.',
  feet: 'Sugar on its feet (flies taste with their feet): taste neurons in its legs fire.',
  antennae: 'You touched its antennae: touch neurons fire, and it grooms.',
  eyes: 'Something big, coming fast: its looming detectors fire, and its escape neuron with them.',
  brush: 'You brushed its bristles: touch neurons all over its body fire.',
  abdomen: 'You tapped its abdomen: the sensory neurons there fire.',
};

// Touching the fly: a real recorded run of that sensory population takes the stage, whatever the slide is playing.
function touch(preset: string) {
  const recording = deck.recordings[`poke-${preset}`];
  if (!recording) return;
  if (resume === undefined) resume = playing;
  playing = playback(recording, 190, false);
  shownFrame = -1;
  const label = el('touch');
  label.textContent = TOUCH[preset] ?? recording.note;
  label.classList.add('on');
}
if (fly) {
  fly.onPoke = preset => touch(preset);
  fly.onLoom = () => touch('eyes');
}

// The deck's data, then the slides.
const deck = (await (await fetch('/deck.json')).json()) as Deck;
const anatomy = (await (await fetch('/anatomy.json')).json()) as BrainAnatomy;
view.setAnatomy(anatomy);
requestAnimationFrame(tick);
const N = deck.numbers;
const neutral = N.answerKey.neutral;
const activeReceptors = deck.receptors.filter(r => !r.silenced).length;

// The audience round: three changes drawn live from the pool, the room's show of hands, the fly's recorded vote, the test.
type Round = { pick: Pick; room: 'approve' | 'object' | null; revealed: number };
let rounds: Round[] = [];
const flyCall = (p: Pick) =>
  p.fly.verdict === 'no_objection' ? 'approve' : p.fly.verdict === 'changes_requested' ? 'object' : 'unsure';
const truth = (p: Pick) => (p.label === 'bug' ? 'object' : 'approve');
const ROUNDS = 3;
/** The title slide's reels, shown from whatever is drawn (?draw draws before any reel exists). */
let syncReels = () => {};
function drawRounds() {
  const pool = [...deck.pool];
  rounds = Array.from({ length: ROUNDS }, () => ({
    pick: pool.splice(Math.floor(Math.random() * pool.length), 1)[0],
    room: null,
    revealed: 0,
  }));
  roundRenderers.forEach(render => render());
  renderScore();
}
const roundRenderers: (() => void)[] = [];
const scoreHosts: HTMLElement[] = [];
function tally() {
  let room = 0,
    voted = 0,
    flyScore = 0,
    played = 0;
  for (const r of rounds) {
    if (r.revealed < 2) continue;
    played++;
    if (flyCall(r.pick) === truth(r.pick)) flyScore++;
    if (!r.room) continue;
    voted++;
    if (r.room === truth(r.pick)) room++;
  }
  return { room, voted, fly: flyScore, played };
}
let shownScore = { room: 0, fly: 0 };
function renderScore() {
  const t = tally();
  const digit = (n: number, was: number) => `<b class="${n !== was ? 'bump' : ''}">${n}</b>`;
  for (const host of scoreHosts) {
    host.replaceChildren();
    html(
      host,
      `<span>Room</span>${digit(t.room, shownScore.room)}<i>vs</i>${digit(t.fly, shownScore.fly)}<span>Fly</span>`,
    );
  }
  shownScore = { room: t.room, fly: t.fly };
}

// The game show: marquee bulbs, confetti.
/** Chasing bulbs around a frame, clockwise; each bulb is lit one beat in three. */
function marquee(frame: HTMLElement, across = 24, down = 7) {
  let i = 0;
  const bulb = (x: number, y: number) => {
    const b = make('i', 'bulb');
    b.style.left = `${x}%`;
    b.style.top = `${y}%`;
    b.style.setProperty('--i', String(i++ % 3));
    frame.append(b);
  };
  for (let k = 0; k < across; k++) bulb((k / across) * 100, 0);
  for (let k = 0; k < down; k++) bulb(100, (k / down) * 100);
  for (let k = across; k > 0; k--) bulb((k / across) * 100, 100);
  for (let k = down; k > 0; k--) bulb(0, (k / down) * 100);
}
function confetti(from: Element) {
  if (reduce.matches) return;
  const r = from.getBoundingClientRect();
  const colors = ['--yellow', '--green', '--violet', '--pink', '--red'];
  for (let i = 0; i < 40; i++) {
    const bit = make('i', 'confetti');
    bit.style.left = `${r.left + r.width / 2}px`;
    bit.style.top = `${r.top + r.height / 3}px`;
    bit.style.background = `var(${colors[i % colors.length]})`;
    bit.style.setProperty('--dx', `${(Math.random() - 0.5) * 60}vh`);
    bit.style.setProperty('--dy', `${-12 - Math.random() * 26}vh`);
    bit.style.setProperty('--spin', `${(Math.random() - 0.5) * 1440}deg`);
    bit.style.animationDelay = `${Math.random() * 90}ms`;
    bit.addEventListener('animationend', () => bit.remove());
    document.body.append(bit);
  }
}

function diffBox(shown: Shown, highlight?: string) {
  const box = make('div', 'diff');
  box.setAttribute('aria-label', `The change: ${shown.title}`);
  for (const line of shown.diff) {
    const text = `${line.kind === 'added' ? '+ ' : line.kind === 'removed' ? '- ' : '  '}${line.text}`;
    const row = make('div', line.kind);
    const at = highlight && line.kind === 'added' ? text.indexOf(highlight) : -1;
    if (at >= 0 && highlight)
      row.append(text.slice(0, at), make('mark', '', highlight), text.slice(at + highlight.length));
    else row.textContent = text;
    box.append(row);
  }
  return box;
}
type Call = 'approve' | 'object' | 'unsure';
const SAYS: Record<Call, string> = { approve: 'Approve', object: 'Changes requested', unsure: 'Abstains' };
/** The fly votes with its nose. */
const SNIFFS: Record<Call, string> = { approve: 'Smells good to me', object: 'Something stinks', unsure: 'Can’t tell' };
function verdictCard(who: string, call: Call | null, why = '', says = SAYS) {
  const card = make('div', `verdict ${call ?? ''}`);
  card.append(make('div', 'who', who));
  card.append(make('div', 'what', call ? says[call] : '…'));
  if (why) card.append(make('div', 'why', why));
  return card;
}
function roundSlide(i: number): Slide {
  let host: HTMLElement;
  // What this slide last showed, so only a new reveal animates; re-renders and revisits stay still.
  let seen: Round | undefined,
    seenRoom: Round['room'] = null,
    seenRevealed = 0;
  const render = () => {
    const r = rounds[i];
    host.replaceChildren();
    html(host, `<div class="round-badge">Round ${i + 1} of ${ROUNDS}</div>`);
    if (!r) {
      html(host, `<h2>Draw the changes on the previous slide.</h2>`);
      return;
    }
    if (r !== seen) [seen, seenRoom, seenRevealed] = [r, null, 0];
    const fresh = {
      room: !!r.room && r.room !== seenRoom,
      fly: r.revealed >= 1 && seenRevealed < 1,
      test: r.revealed >= 2 && seenRevealed < 2,
    };
    [seenRoom, seenRevealed] = [r.room, r.revealed];
    html(host, `<h2></h2>`);
    // The file, not the title: mined and drafted titles describe the edit, and a few would give the answer away.
    host.querySelector('h2')!.textContent = r.pick.filename;
    host.append(diffBox(r.pick));
    const cards = make('div', 'verdicts podiums');
    const mystery = (card: HTMLElement) => card.classList.add('mystery');
    const room = verdictCard('The room', r.room, r.room ? 'locked in' : 'hands up: approve, or request changes?');
    if (!r.room) mystery(room);
    if (fresh.room) room.classList.add('flip');
    const call = flyCall(r.pick);
    const flyWhy =
      r.pick.fly.behavior === 'reached' ? 'tongue out' : call === 'object' ? 'backed away' : 'too close to call';
    const flyCard =
      r.revealed >= 1 ? verdictCard('The fly', call, flyWhy, SNIFFS) : verdictCard('The fly', null, 'waiting');
    if (r.revealed < 1) mystery(flyCard);
    // Its first reveal on its own step: a beat of sniffing, then the card flips.
    if (fresh.fly && !fresh.test) {
      flyCard.classList.add('flip', 'suspense');
      flyCard.append(make('div', 'sniff', 'sniff… sniff…'));
    } else if (fresh.fly) flyCard.classList.add('flip');
    const test = make('div', `verdict ${r.revealed >= 2 ? truth(r.pick) : ''}`);
    test.append(make('div', 'who', 'The tests'));
    test.append(make('div', 'what', r.revealed >= 2 ? (r.pick.label === 'bug' ? 'A bug' : 'Harmless') : '…'));
    test.append(
      make(
        'div',
        'why',
        r.revealed >= 2 ? (r.pick.label === 'bug' ? 'a test reproduced it' : 'every test still passes') : 'not run yet',
      ),
    );
    if (r.revealed < 2) mystery(test);
    if (fresh.test) test.classList.add('flip');
    if (r.revealed >= 2) {
      if (r.room) room.classList.add(r.room === truth(r.pick) ? 'right' : 'wrong');
      flyCard.classList.add(flyCall(r.pick) === truth(r.pick) ? 'right' : 'wrong');
      if (fresh.test) cards.classList.add('judging');
    }
    cards.append(room, flyCard, test);
    host.append(cards);
    const buttons = make('div', 'row');
    for (const [call, label] of [
      ['approve', 'Room approves (A)'],
      ['object', 'Room requests changes (R)'],
    ] as const) {
      const b = make('button', `button ${r.room === call ? 'on' : ''}`, label);
      b.addEventListener('click', () => {
        r.room = call;
        render();
      });
      buttons.append(b);
    }
    const score = make('span', 'scoreboard');
    scoreHosts.splice(0, scoreHosts.length, ...scoreHosts.filter(node => node.isConnected), score);
    buttons.append(score);
    host.append(buttons);
    renderScore();
  };
  roundRenderers[i] = render;
  return {
    id: `round-${i + 1}`,
    minutes: '0:50',
    className: 'wide',
    steps: 3,
    build: h => {
      host = h;
      render();
    },
    enter: step => {
      still();
      const r = rounds[i];
      if (!r) return;
      const was = r.revealed;
      r.revealed = Math.max(r.revealed, step);
      render();
      if (step < 1) return;
      const call = flyCall(r.pick);
      const verdict = () =>
        drive({
          ...rest,
          feed: r.pick.fly.behavior === 'reached' ? 0.4 : 0,
          avoid: call === 'object' ? 0.8 : 0,
          approach: call === 'approve' ? 0.5 : 0,
        });
      // The same beat as the card: the fly sniffs while its card says so, then shows its vote.
      if (step === 1 && was < 1) {
        drive({ ...rest, smell: 1, arousal: 0.6 });
        later(1100, verdict);
      } else verdict();
      if (step >= 2 && was < 2)
        later(800, () => {
          document.querySelectorAll('.slide.on .podiums .right').forEach(confetti);
          if (call === truth(r.pick)) applaud('.podiums .verdict:nth-child(2)');
          else flinch();
        });
    },
    notes: [
      'Step 1: read the change aloud in one sentence. Hands up: who approves? Who requests changes? Press A or R for the majority; the room’s card flips to “locked in.”',
      'Step 2 (→): the fly’s vote. Its card sniffs for a beat, then flips. It is its answer from the exam; the fly gives the same answer every time, so recording it is fair. Its card speaks nose: “Smells good to me” (tongue out) is approve, “Something stinks” (backed away) is changes requested, “Can’t tell” is abstain.',
      'If asked for the exact threshold: over 68% of output firing on the avoid side requests changes; under 45% or tongue out approves; in between abstains. Skip the numbers on stage.',
      'Step 3 (→): the tests. Right answers glow green and throw confetti; wrong ones shake. If the fly got it right it claps for itself (its real grooming recording); if not, it flinches. The scoreboard ticks up.',
    ],
  };
}

// The intro's bits. Each starts when its slide does and registers how to stop; the deck runs those on every move.
let cleanups: (() => void)[] = [];
const onLeave = (f: () => void) => cleanups.push(f);
const later = (ms: number, f: () => void) => {
  const id = setTimeout(f, ms);
  onLeave(() => clearTimeout(id));
};

// Digital rain over a dark brain: the fly before it is jacked in.
const rainCanvas = el<HTMLCanvasElement>('rain');
let rainFrame = 0;
function startRain() {
  rainCanvas.classList.remove('gone');
  if (rainFrame || reduce.matches) return;
  const ctx = rainCanvas.getContext('2d')!;
  const w = (rainCanvas.width = innerWidth),
    h = (rainCanvas.height = innerHeight);
  const size = Math.round(h / 40);
  const glyphs = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎ0123456789{}()<>=;';
  const glyph = () => glyphs[Math.floor(Math.random() * glyphs.length)];
  const drops = Array.from({ length: Math.ceil(w / size) }, () => Math.random() * -40);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  ctx.font = `${size}px ui-monospace, monospace`;
  let last = 0;
  const tick = (now: number) => {
    rainFrame = requestAnimationFrame(tick);
    if (now - last < 50) return;
    last = now;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.09)';
    ctx.fillRect(0, 0, w, h);
    drops.forEach((y, i) => {
      ctx.fillStyle = '#2f5';
      ctx.fillText(glyph(), i * size, (y - 1) * size);
      ctx.fillStyle = '#dfd';
      ctx.fillText(glyph(), i * size, y * size);
      drops[i] = y * size > h && Math.random() > 0.97 ? 0 : y + 1;
    });
  };
  rainFrame = requestAnimationFrame(tick);
}
function stopRain() {
  cancelAnimationFrame(rainFrame);
  rainFrame = 0;
  rainCanvas.classList.add('gone');
}

// The jack: a cable drops from the top of the screen into the back of the fly's neck, the screen flashes, and the brain
// behind it starts firing. The flinch is the fly's real looming-detector recording. `landed` runs with the flash.
function plugIn(landed: () => void = () => {}) {
  if (!fly || reduce.matches) {
    landed();
    play('naive');
    return;
  }
  const neck = fly.screenPoint('neck');
  const top = { x: neck.x + innerWidth * 0.05, y: -20 };
  const d = `M ${top.x} ${top.y} C ${top.x} ${neck.y * 0.45}, ${neck.x + innerHeight * 0.05} ${neck.y - innerHeight * 0.2}, ${neck.x} ${neck.y}`;
  const jack = el('jack');
  for (const path of jack.querySelectorAll('path')) path.setAttribute('d', d);
  const plug = jack.querySelector('circle')!;
  plug.setAttribute('cx', String(neck.x));
  plug.setAttribute('cy', String(neck.y));
  jack.classList.remove('in');
  void jack.getBoundingClientRect();
  jack.classList.add('in');
  onLeave(() => jack.classList.remove('in'));
  later(900, () => {
    const flash = el('flash');
    flash.classList.remove('go');
    void flash.offsetWidth;
    flash.classList.add('go');
    landed();
    const eyes = deck.recordings['poke-eyes'];
    if (eyes) {
      resume = playback(deck.recordings.naive, 420, true);
      playing = playback(eyes, 150, false);
      shownFrame = -1;
    } else play('naive');
  });
}
/** Jacking it into the Matrix: the plug, and the digital rain clears with the flash. */
function jackIn() {
  startRain();
  plugIn(() => (reduce.matches ? stopRain() : rainCanvas.classList.add('gone')));
}

// Beat Saber: red and blue blocks fly at the fly on the beat, and the leg holding that color cuts each one as it lands.
// Expert+: each block is in the air for just over a beat, and the combo counter never breaks.
const SABER_LEAD = 1.25;
function sabers() {
  const stage = el('saber-stage');
  const combo = document.querySelector('.slide.on .combo b');
  const beatMs = 60000 / SABER_BPM;
  const flight = SABER_LEAD * beatMs;
  // The first blocks start already in the air, so the song is under way the moment the slide is.
  let next = Math.ceil(performance.now() / beatMs + 0.2);
  let frame = 0,
    cuts = 0;
  const spawn = (k: number, now: number) => {
    const left = k * beatMs - now;
    // A beat already gone (after a hidden tab) gets no block.
    if (!fly || left <= 0) return;
    // The right front leg (blue) cuts on even beats, the left (red) on odd ones, on the fly model's clock.
    const blue = k % 2 === 0;
    const face = fly.screenPoint('face');
    const to = { x: face.x + (blue ? 0.03 : -0.03) * innerHeight, y: face.y };
    const from = { x: innerWidth * 0.32, y: innerHeight * 0.3 };
    const block = make('div', `block ${blue ? 'blue' : 'red'}`);
    stage.append(block);
    const flying = block.animate(
      [
        { transform: `translate(${from.x}px, ${from.y}px) scale(0.1)`, opacity: 0 },
        { opacity: 1, offset: 0.2 },
        { transform: `translate(${to.x}px, ${to.y}px) scale(1)`, opacity: 1 },
      ],
      { duration: flight, easing: 'cubic-bezier(0.6, 0, 1, 0.5)', fill: 'forwards' },
    );
    flying.currentTime = flight - Math.min(flight, left);
    flying.finished
      .then(() => {
        block.remove();
        if (combo) combo.textContent = String(++cuts);
        for (const [half, dx, dy, spin] of [
          ['top', -1, -1, -24],
          ['bottom', 1, 1, 18],
        ] as const) {
          const piece = make('div', `block ${blue ? 'blue' : 'red'} half ${half}`);
          stage.append(piece);
          piece
            .animate(
              [
                { transform: `translate(${to.x}px, ${to.y}px)`, opacity: 1 },
                {
                  transform: `translate(${to.x + dx * innerHeight * 0.08}px, ${to.y + dy * innerHeight * 0.1}px) rotate(${spin}deg)`,
                  opacity: 0,
                },
              ],
              { duration: 520, easing: 'ease-out', fill: 'forwards' },
            )
            .finished.then(() => piece.remove());
        }
      })
      .catch(() => {});
  };
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    while (now >= (next - SABER_LEAD) * beatMs) spawn(next++, now);
  };
  frame = requestAnimationFrame(tick);
  onLeave(() => {
    cancelAnimationFrame(frame);
    stage.replaceChildren();
  });
}

// The live review, right on the slide: fetch the pull request, show what Jev will be sent and send it only on a second
// click (the server holds the review to that exact payload), then follow the run over the server's event stream and
// play the fly's real recording on the stage when it lands.
const postJSON = async (path: string, body: unknown) => {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? `HTTP ${response.status}`);
  return result;
};
/** The pull request this slide sent, and the run that was on the server before it, so an older review never shows. */
let asked: { url: string; title: string; prevRun: string | null; recorded?: boolean } | null = null;
/** The last finished pull-request run the server reported. Plan B replays it; a later failed run never replaces it. */
let recordedRun: ReviewState | null = null;
let lastState: ReviewState | null = null;
let shownRun: string | null = null;
let livePanel: HTMLElement;
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
function liveMessage(text: string, kind = '') {
  livePanel.replaceChildren(make('p', `live-status ${kind}`, text.replace(/^Error: /, '')));
}
async function prepareLive(reference: string) {
  if (!reference) return;
  if (lastState && !lastState.hasJev)
    return liveMessage('Jev is not configured here (TYPESAFE_API_KEY). Use Plan B.', 'error');
  liveMessage('Fetching from GitHub…');
  try {
    const response = await fetch(`/api/pull-request?ref=${encodeURIComponent(reference)}`);
    const preview = (await response.json()) as ReviewCase & { error?: string };
    if (!response.ok) throw new Error(preview.error ?? `HTTP ${response.status}`);
    const pr = preview.pullRequest!;
    const body = { action: 'review', caseId: PULL_REQUEST_CASE_ID, mode: 'jev', pullRequest: pr.url } as const;
    const disclosure = (await postJSON('/api/review/disclosure', body)) as {
      hash: string;
      payload: { note?: string };
    };
    livePanel.replaceChildren();
    const title = make('h3', 'live-title', pr.title);
    const facts = make(
      'p',
      'caption',
      `${pr.ref.owner}/${pr.ref.repo}#${pr.ref.number} by ${pr.author} · ${count(pr.changedFiles, 'file')}, +${pr.additions} −${pr.deletions}. ${disclosure.payload.note ?? ''}`,
    );
    const send = make('button', 'button primary', 'Send it to Jev and ask the fly →');
    const details = make('details', 'payload');
    details.append(
      make('summary', '', 'Exactly what TypeSafe gets'),
      make('pre', '', JSON.stringify(disclosure.payload, null, 2)),
    );
    send.addEventListener('click', () => {
      asked = { url: pr.url, title: pr.title, prevRun: lastState?.runDir ?? null };
      shownRun = null;
      liveMessage('Sending…');
      postJSON('/api/review/action', { ...body, disclosure: disclosure.hash }).catch(error =>
        liveMessage(String(error instanceof Error ? error.message : error), 'error'),
      );
    });
    livePanel.append(title, facts, make('div', 'row'));
    livePanel.querySelector('.row')!.append(send, details);
  } catch (error) {
    liveMessage(String(error instanceof Error ? error.message : error), 'error');
  }
}
/** While the simulator reads, the slide shows how long it has been at it; the server has no progress until it finishes. */
let liveClock: ReturnType<typeof setInterval> | undefined;
function onLiveState(s: ReviewState) {
  lastState = s;
  if (s.phase === 'ready' && s.brain && s.verdict && s.review.pullRequest) recordedRun = s;
  clearInterval(liveClock);
  if (!asked || s.review.pullRequest?.url !== asked.url || s.runDir === asked.prevRun) return;
  if (s.phase === 'error') return liveMessage(s.explanation, 'error');
  if (!(s.phase === 'ready' && s.brain && s.verdict)) {
    // Jev describing, then the simulator reading: the fly sniffs while it waits.
    livePanel.replaceChildren(make('h3', 'live-title', asked.title), make('p', 'live-status', s.headline));
    if (s.log[0] && s.log[0].text !== s.headline) livePanel.append(make('p', 'caption', s.log[0].text));
    if (s.phase === 'simulating' && s.log[0]) {
      const hunks = reviewUnits(s.review.pullRequest!).units.length;
      const since = Date.parse(s.log[0].at);
      const clock = make('p', 'caption');
      const tick = () => {
        const t = Math.max(0, Math.round((Date.now() - since) / 1000));
        clock.textContent = `${count(hunks, 'hunk')}, each read twice: usually a minute or two, longer on a busy laptop. ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
      };
      tick();
      liveClock = setInterval(tick, 1000);
      livePanel.append(clock);
    }
    drive({ ...rest, smell: 0.9, input: 0.5, arousal: s.phase === 'simulating' ? 0.7 : 0.3 });
    return;
  }
  if (s.runDir !== shownRun) {
    shownRun = s.runDir;
    home();
    resume = undefined;
    playing = playback(s.brain as unknown as Recording, 420, true);
    shownFrame = -1;
  }
  const v = s.verdict.verdict;
  const call: Call = v === 'no_objection' ? 'approve' : v === 'changes_requested' ? 'object' : 'unsure';
  const a = s.attention;
  const unit = a ? reviewUnits(s.review.pullRequest!).units[a.looked] : null;
  const where = unit ? `${unit.filename}${unit.hunk === null ? '' : `, hunk ${unit.hunk + 1}`}` : '';
  const card = verdictCard(
    'The fly',
    call,
    !a
      ? ''
      : a.units.length === 1
        ? `it read ${where}`
        : a.stands
          ? `it looked at ${where}`
          : `nothing stood out, so it counted all ${a.tally.total}`,
    SNIFFS,
  );
  card.classList.add('stamp');
  const row = make('div', 'row');
  row.append(card);
  if (a && a.units.length > 1)
    row.append(make('p', 'caption', `Looked at 1 of ${count(a.units.length, a.granularity)}.`));
  livePanel.replaceChildren(
    ...(asked.recorded ? [make('p', 'caption', 'Recorded earlier on this laptop. Not live.')] : []),
    make('h3', 'live-title', asked.title),
    row,
  );
  if (unit)
    livePanel.append(
      diffBox({
        id: '',
        title: where,
        filename: unit.filename,
        diff: parsePatch(unit.patch)
          .slice(0, 14)
          .map(l => ({ kind: l.kind, text: l.text })),
      }),
    );
}

/** The premise's review clock: how long the pull request has waited on a human, a gag that runs at an hour a tick. */
let waited = 0;
const waitedText = (hours: number) => (hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d ${hours % 24}h`);

const slides: Slide[] = [
  {
    id: 'title',
    minutes: '0:00',
    className: 'center',
    bare: true,
    build: h =>
      html(h, `<h1 class="cover">Are You Smarter Than A Fruit Fly?</h1><p class="byline">Nick Nisi · WorkOS</p>`),
    enter: () => still(),
    notes: [
      'Wait-on slide: nothing moves, so it can sit here while the room fills. No fly yet; it arrives with the Matrix.',
    ],
  },
  {
    id: 'me',
    minutes: '0:20',
    className: 'wide',
    bare: true,
    build: h =>
      html(
        h,
        `<div class="intro"><img class="headshot" src="/assets/nick-nisi.webp" alt="Nick Nisi" width="320" height="320" /><div><div class="kicker">Hi, I'm</div><h1>Nick Nisi</h1><p class="byline">Engineering Manager, Developer and Agent Experiences · WorkOS</p><p class="caption">nicknisi.com</p></div></div>`,
      ),
    enter: () => still(),
    notes: [
      '[NICK: who you are, in your words. On the slide: Engineering Manager, Developer and Agent Experiences at WorkOS. From your blog: seven years on JS Party.]',
    ],
  },
  {
    id: 'bottleneck',
    minutes: '0:45',
    bare: true,
    steps: 3,
    build: h => {
      html(
        h,
        `<div class="kicker">Code review</div><h1>The bottleneck.</h1>
        <div class="mergebox" aria-label="A pull request: every check has passed, and merging is blocked on one human review">
          <div class="check"><b>CI / test</b><span>All tests passed</span></div>
          <div class="check"><b>CI / lint</b><span>Successful</span></div>
          <div class="check"><b>Greptile / CodeRabbit</b><span>Review completed</span></div>
          <div class="check blocked"><b>Review required</b><span>At least 1 approving review is required</span></div>
          <div class="merge-row"><button class="merge" type="button">Merge pull request</button><span class="waiting">Waiting on a human: <b>0h</b></span></div>
        </div>
        <img class="wanted step later" data-step="1" src="/assets/wanted-nick.webp" alt="A wanted poster: Nick Nisi, caught glancing back with a finger to his lips. Wanted for being a bottleneck. Merged or closed. Reward: 1 approving review." width="848" height="1264" />
        <blockquote class="step later" data-step="2">Reviewing code is the bottleneck. Humans aren't involved in writing it anymore and the functionality is what matters.</blockquote>`,
      );
      // The merge button is real enough to press, and it refuses.
      const box = h.querySelector<HTMLElement>('.mergebox')!;
      h.querySelector('.merge')!.addEventListener('click', () => {
        box.classList.remove('nope');
        void box.offsetWidth;
        box.classList.add('nope');
      });
    },
    enter: step => {
      still();
      document.querySelector('.slide.on .wanted')?.classList.toggle('gone', step !== 1);
      const clock = document.querySelector('.slide.on .waiting b')!;
      if (step === 0) waited = 0;
      if (reduce.matches) {
        clock.textContent = waitedText(76);
        return;
      }
      clock.textContent = waitedText(waited);
      // Start once the checks have all gone green.
      later(waited ? 0 : 2100, () => {
        const id = setInterval(() => (clock.textContent = waitedText(++waited)), 150);
        onLeave(() => clearInterval(id));
      });
    },
    notes: [
      'Cold open: no fly and no brain yet, just the problem. The checks go green one at a time: CI, then Greptile / CodeRabbit. Then the one that isn’t a bot.',
      'Click “Merge pull request”: it shakes. Blocked. The clock is a gag: an hour every 150 ms.',
      '→ the culprit: a wanted poster of you, caught sneaking off with a finger to your lips, “for being a bottleneck. Merged or closed. Reward: 1 approving review.” AI-generated (Nano Banana Pro, from your headshot).',
      '→ replaces the poster with your words: “Reviewing code is the bottleneck. Humans aren’t involved in writing it anymore and the functionality is what matters.”',
      'Transition → “Everyone here has stared at that red box. And the reason it feels so painful is that this bottleneck is already going away.”',
    ],
  },
  {
    id: 'solved',
    minutes: '0:35',
    className: 'wide',
    bare: true,
    steps: 3,
    build: h => {
      html(h, `<div class="kicker">Code review</div><h2>And it’s a bottleneck that’s going to be solved.</h2>`);
      const points = make('div', 'points');
      points.innerHTML = `<div class="point step" data-step="0"><h3>We’re not invested in the code like we once were.</h3><pre class="mini"><i>claude</i>export async function getUser(id) {
<i>claude</i>  const res = await fetch(\`/users/\${id}\`);
<i>codex</i>  if (!res.ok) throw new HttpError(res);
<i class="you">you</i>  // TODO: figure out what this does
<i>claude</i>  return res.json();</pre></div>
<div class="point step later" data-step="1"><h3>Greptile, CodeRabbit, and CI already find the bugs.</h3><pre class="mini"><b class="ok">✓</b> CI                     all tests pass
<b class="ok">✓</b> Greptile / CodeRabbit  caught the off-by-one</pre></div>
<div class="point step later" data-step="2"><h3>What it does matters more than what it looks like.</h3><pre class="mini"><s>nit: rename data to userData</s>
<s>nit: missing trailing comma</s>
<s>nit: I’d have used reduce() here</s>
<b class="ok">✓</b> does it work? yes</pre></div>`;
      h.append(points);
    },
    enter: () => still(),
    notes: [
      'Three quick rows, one per press: we didn’t write the lines, bots already catch the mechanical bugs, and what it does matters more than style nits.',
      'Your line if you want it here: “It’s a big trust issue for humans. Feels like giving up a lot of control, but humans are just as capable of slop as agents are.”',
      'Transition → “And if you want one headline from this week that proves it…”',
    ],
  },
  {
    id: 'laravel',
    minutes: '0:20',
    className: 'center',
    bare: true,
    build: h =>
      html(
        h,
        `<div class="kicker">December 1, 2026</div>
        <article class="tweet-card" aria-label="Nick Nisi quoting Laravel Rust on X">
          <div class="tweet-head">
            <img class="tweet-avatar" src="/assets/nick-nisi.webp" alt="Nick Nisi" width="62" height="62" />
            <div class="tweet-author"><b>Nick Nisi</b><span>@nicknisi · Dec 1</span></div>
          </div>
          <p class="tweet-body">No clearer sign that code doesn’t matter anymore.</p>
          <div class="tweet-quote">
            <div class="tweet-head">
              <span class="tweet-badge" aria-hidden="true">L</span>
              <div class="tweet-author"><b>Laravel</b><span>@laravel</span></div>
            </div>
            <p>Laravel Rust is here. Everything you love about Laravel. Everything you love about Rust. Routing, models, queues, and auth. All designed to work together, compiled into one binary.</p>
          </div>
        </article>`,
      ),
    enter: () => still(),
    notes: [
      'Let the slide sit for a beat and get the laugh. Laravel’s post also claimed 18x throughput of Laravel PHP, if anyone asks.',
      'Transition → “Laravel just shipped in Rust. The language and the syntax nits aren’t the moat anymore. And if bots already find the bugs in whatever code gets generated, I did the obvious thing and hired an actual bug.”',
    ],
  },
  {
    id: 'bug',
    minutes: '0:25',
    className: 'center',
    bare: true,
    steps: 2,
    build: h =>
      html(
        h,
        `<div class="kicker">Harvard Mark II logbook · September 9, 1947</div>
        <div class="logbook">
          <svg class="moth" viewBox="0 0 140 80" role="img" aria-label="A moth taped to the page">
            <g fill="#7d6b52" stroke="#3e3426" stroke-width="1.2">
              <path d="M70 34 C52 6 14 4 8 26 C6 40 36 46 70 40 Z" />
              <path d="M70 34 C88 6 126 4 132 26 C134 40 104 46 70 40 Z" />
              <path d="M70 40 C56 48 34 66 42 70 C52 72 64 56 70 44 Z" />
              <path d="M70 40 C84 48 106 66 98 70 C88 72 76 56 70 44 Z" />
            </g>
            <ellipse cx="70" cy="42" rx="4" ry="17" fill="#3a2f22" />
            <path d="M68 26 C62 14 56 10 50 8 M72 26 C78 14 84 10 90 8" stroke="#3a2f22" stroke-width="1.2" fill="none" />
            <rect x="0" y="30" width="44" height="12" fill="#fffbe0" opacity="0.6" transform="rotate(-18 22 36)" />
            <rect x="96" y="30" width="44" height="12" fill="#fffbe0" opacity="0.6" transform="rotate(16 118 36)" />
          </svg>
          <p><span class="time">1545</span>Relay #70 Panel F (moth) in relay.</p>
          <p>First actual case of bug being found.</p>
        </div>
        <h2 class="step later" data-step="1">2026: first actual case of a bug finding bugs.</h2>`,
      ),
    enter: () => still(),
    notes: [
      'The Harvard Mark II logbook, September 9, 1947, 15:45: a moth taped to the page next to “First actual case of bug being found.” Grace Hopper’s team; at the Smithsonian.',
      '→ the punchline. Optional ad-lib: true bugs are Hemiptera; moths and fruit flies technically don’t qualify.',
      'Transition → “Let’s meet our reviewer. We’re effectively connecting a fruit fly to the Matrix.”',
    ],
  },
  {
    id: 'matrix',
    minutes: '0:25',
    className: '',
    steps: 2,
    build: h => html(h, `<p class="wake" data-step="0">Wake up, fly…</p>`),
    enter: step => {
      home();
      document.querySelector('.slide.on .wake')?.classList.toggle('gone', step !== 0);
      onLeave(() => {
        if (slides[index].id !== 'matrix') stopRain();
      });
      // Unplugged, the readout strip has nothing to read.
      document.body.classList.toggle('unplugged', step === 0);
      onLeave(() => document.body.classList.remove('unplugged'));
      if (step === 0) {
        still();
        startRain();
      } else jackIn();
    },
    notes: [
      'Dark, digital rain, and the fly on screen for the first time. Your words: “We’re effectively connecting the fly to the Matrix.”',
      '→ jacks it in: the cable drops into its neck, the screen flashes, and the brain behind you starts firing. The flinch is a real recording: its looming detectors and escape neuron.',
      'Transition → “That isn’t decoration. Google and Janelia mapped a complete male fruit fly brain, and the internet immediately started plugging it into video games.”',
    ],
  },
  {
    id: 'games',
    minutes: '0:50',
    className: 'wide',
    steps: 3,
    build: h =>
      html(
        h,
        `<div class="kicker">This fall, people plugged a fruit fly’s brain into games</div>
        <h2>Doom. <span class="step later" data-step="1">Beat Saber.</span> <span class="step later" data-step="2">Minecraft.</span></h2>
        <div class="combo step later" data-step="1" aria-hidden="true"><span>Expert+</span><b>0</b><span>combo · 100% · <em>SS</em></span></div>
        <div class="doom-wrap"><canvas class="doom" aria-label="A Doom-style corridor the fly is playing"></canvas></div>
        <div class="minecraft-wrap gone"><canvas class="minecraft" aria-label="A Minecraft meadow with a fly-brained bee"></canvas></div>
        <p class="caption">Homemade animations, not their footage. Credits at fruitfly.review.</p>`,
      ),
    enter: step => {
      home();
      play('naive');
      const host = el('fly');
      host.classList.add('star');
      if (fly) fly.tall = true;
      const doomScreen = document.querySelector<HTMLElement>('.slide.on .doom-wrap');
      const mcScreen = document.querySelector<HTMLElement>('.slide.on .minecraft-wrap');
      const combo = document.querySelector<HTMLElement>('.slide.on .combo');
      doomScreen?.classList.toggle('gone', step !== 0);
      combo?.classList.toggle('gone', step !== 1);
      mcScreen?.classList.toggle('gone', step !== 2);
      onLeave(() => {
        host.classList.remove('star');
        if (fly) {
          fly.act = null;
          fly.tall = false;
        }
      });
      onLeave(() => {
        override = null;
        drive(lastDrive);
      });
      if (step === 0) {
        // The fly plays it: it faces the screen and walks when the player walks, and every turn the player makes swings
        // it the same way (a turn that eases back toward the screen over about a second).
        const r = doomScreen?.getBoundingClientRect();
        if (r) fly?.face({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
        let swing = 0;
        const stop = doom(document.querySelector<HTMLCanvasElement>('.slide.on .doom')!, {
          move: (turned, walking, dt) => {
            if (!fly) return;
            swing = (swing + turned) * Math.exp(-dt / 0.9);
            fly.steer = Math.max(-1.3, Math.min(1.3, swing));
            fly.walk = walking ? 1 : 0.6;
          },
          fire: flinch,
        });
        onLeave(stop);
        onLeave(() => {
          if (!fly) return;
          fly.steer = 0;
          fly.walk = 0;
        });
      } else if (step === 1) {
        if (fly) fly.act = 'saber';
        fly?.face({ x: innerWidth * 0.32, y: innerHeight * 0.3 });
        sabers();
      } else {
        // The fly watches its brain live inside a Minecraft bee: leans in to taste nectar, flinches at the looming
        // square, and flicks its wings while the bee chases a second bee humming courtship notes.
        const r = mcScreen?.getBoundingClientRect();
        if (r) fly?.face({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
        let prevState: BeeState | null = null;
        const stop = minecraft(document.querySelector<HTMLCanvasElement>('.slide.on .minecraft')!, {
          update: (state, steer, dt) => {
            if (!fly) return;
            const k = 1 - Math.exp(-dt / 0.25);
            fly.steer += (steer * 0.7 - fly.steer) * k;
            if (state === prevState) return;
            prevState = state;
            override =
              state === 'feed'
                ? { approach: 0.75, feed: 0.9, smell: 0.8 }
                : state === 'startle'
                  ? { escape: 0.75, arousal: 1 }
                  : state === 'sing'
                    ? { dopamine: 0.9, arousal: 0.7, approach: 0.35 }
                    : null;
            drive(lastDrive);
          },
        });
        onLeave(stop);
        onLeave(() => {
          if (fly) fly.steer = 0;
        });
      }
    },
    notes: [
      'The fly plays along: it walks when the player walks, turns when the player turns, and jumps at every shot. Scripted to the animation, not neurons. Real fly-VR rigs do put a fly on a floating ball and let it walk through a virtual world.',
      'Doom: nftechie/doomfly, the MaleCNS wiring in a live Doom arena. Its own README: “live experimental training, not demonstrated learned survival.”',
      'Beat Saber: lyra bubbles, September 2026. The creator said its motor system was trained to replay a recorded sequence; real-time playing was still in progress.',
      '→ the sabers: blocks land on the beat (100 BPM, the tempo in the Beat Saber clip) and the leg holding that color cuts them. Expert+: each block is in the air for just over a beat, and the combo never breaks.',
      '→ Minecraft: YouTuber Ro0oney (covered by Polygon, Sep 10, 2026, and IFLScience, Sep 14, 2026) wired a ~140k-neuron fruit fly brain simulation into Minecraft. First put it in a spider, which couldn’t fly and immediately walked into a wall and suffocated itself, so he moved it into a Minecraft bee, gave it looming fear (an expanding dark square like a fly swatter), hunger, and even swapped in a male connectome so the fly-brained bee chased a second bee humming courtship song.',
      'Also in the open-source wave: Pacsy1/MaleCNSBee runs all 165,733 MaleCNS v1.0 neurons in a Minecraft bee (“It is a fly’s nervous system, not a bee’s. The fly is the animal we have a connectome for”), and blendi-remade/fly-brain-minecraft (XprismDev/FlyBrainMC) is the Minecraft mod engine this fly runs on.',
      'In the animation, the bee forages at poppies (our fly extends its proboscis), startles at the expanding dark square (our fly flinches), and chases a second bee humming note-block courtship notes.',
      '[NICK: you said “taught to play.” The projects themselves say plugged in, not yet learned. “Plugged into” is the safe word on stage.]',
      'Optional line: “In my version, it’s mastered Beat Saber. Nobody has mastered JavaScript.”',
    ],
  },
  {
    id: 'punishment',
    minutes: '0:25',
    steps: 2,
    build: h =>
      html(
        h,
        `<div class="kicker">Then I gave it</div><h1>The ultimate form of punishment: reviewing JavaScript.</h1>
        <pre class="wat step later" data-step="1">[10, 1, 2].sort()     // [1, 10, 2]
"10" + 1              // "101"
"10" - 1              // 9
0.1 + 0.2 === 0.3     // false
typeof null           // "object"</pre>
        <p class="caption step later" data-step="1">Behind me: a real recording of its punishment neurons firing.</p>
        <div class="aaah" aria-hidden="true">AAAAAAAH!</div>`,
      ),
    enter: step => {
      home();
      if (step === 0) {
        still();
        // The news lands, and the fly screams: rears up, throws its front legs over its head, and shakes.
        const aaah = document.querySelector('.slide.on .aaah');
        later(450, () => {
          if (fly) fly.act = 'scream';
          aaah?.classList.add('on');
        });
        onLeave(() => {
          if (fly) fly.act = null;
          aaah?.classList.remove('on');
        });
        return;
      }
      const code = document.querySelector('.slide.on .wat')?.getBoundingClientRect();
      if (code) fly?.face({ x: code.left + code.width / 2, y: code.top + code.height / 2 });
      // It looks, then turns its back on it.
      later(1400, () => {
        play('bitter');
        fly?.face({ x: innerWidth * 3, y: innerHeight * 0.7 });
      });
    },
    notes: [
      'Your words: “the ultimate form of punishment, which is reviewing JavaScript.” The fly hears it and screams: reared up, front legs over its head, shaking. Scripted, not a recording.',
      '→ the code. The fly looks, then turns its back. The brain is the real bitter-lesson recording: its punishment dopamine neurons firing. That’s how it learns later, so this is a setup.',
    ],
  },
  {
    id: 'kungfu',
    minutes: '0:10',
    build: h =>
      html(h, `<h1 class="upload">I know code review.</h1><p class="caption upload">It doesn’t. Not yet.</p>`),
    enter: () => {
      home();
      still();
      // The upload: the plug comes down into its neck, and the line lands with the flash.
      const lines = document.querySelectorAll('.slide.on .upload');
      lines.forEach(line => line.classList.add('step', 'later'));
      plugIn(() => lines.forEach(line => line.classList.remove('later')));
    },
    notes: [
      'The upload: the plug comes down into its neck again, the screen flashes, and the fly delivers its Neo line, after its JavaScript “training”: “I know kung fu.” It doesn’t know code review yet; teaching it is the rest of the talk.',
    ],
  },
  {
    id: 'connectome',
    minutes: '0:40',
    build: h =>
      html(
        h,
        `<div class="kicker">The brain</div>
        <h2>A real fly brain, running on a laptop.</h2>
        <div class="hero-stat"><div class="num">${N.neurons.toLocaleString()}</div><span>neurons</span></div>
        <p>Wired by evolution. Frozen. Only its tiny memory layer learns, and only from tests.</p>
        <p class="caption">male-cns · HHMI Janelia, Cambridge, Google Research</p>`,
      ),
    enter: () => {
      home();
      play('naive');
    },
    notes: [
      'Say: “I didn’t design a neural network. I downloaded a real fly’s wiring diagram, made it run on this laptop, and asked it about code.”',
      'Every dot behind you is a real neuron at its measured position. The whole brain stays frozen except one tiny memory layer that only test results can change.',
      `Q&A numbers if asked: ${N.neurons.toLocaleString()} neurons, ${(N.connections / 1e6).toFixed(1)}M connections (5+ synapses kept, out of 125M counted; 8 nm electron microscopy, male-cns v1.0, CC BY 4.0). ${N.plasticSynapses.toLocaleString()} plastic synapses in the mushroom body. Runs 450 ms of fly time in ~2 seconds on a laptop CPU (leaky integrate-and-fire, Shiu et al., Nature 2024, Java).`,
      'Transition → “So if the brain stays frozen, how do you get a code diff into a fruit fly?”',
    ],
  },
  {
    id: 'how',
    minutes: '0:40',
    className: 'wide',
    steps: 5,
    build: h => {
      html(h, `<div class="kicker">How it works</div><h2>A fly can’t read code. It smells it.</h2>`);
      const parts: [string, string][] = [
        ['1 · Smell', `${activeReceptors} yes/no clues become an odor.`],
        ['2 · Memory', 'Lights up a small cell cluster.'],
        ['3 · Taste', 'Tests teach it: bitter or sugar.'],
        ['4 · Vote', 'Tongue out means approve.'],
      ];
      const pipe = make('div', 'pipeline four');
      parts.forEach(([title, body], i) => {
        const s = make('div', 'station step later');
        s.dataset.step = String(i);
        s.innerHTML = `<span class="packet"></span><h3></h3><p></p>${i < 3 ? '<span class="arrow"></span>' : ''}`;
        s.querySelector('h3')!.textContent = title;
        s.querySelector('p')!.textContent = body;
        pipe.append(s);
      });
      h.append(pipe);
      html(h, `<p class="step later summary" data-step="4">A hash table for code smells, written only by tests.</p>`);
    },
    enter: step => {
      home();
      play(['objects', 'objects', 'sugar', 'reaches', 'reaches'][step]);
      document.querySelectorAll('.slide.on .station').forEach((s, i) => s.classList.toggle('active', step === i));
    },
    notes: [
      'One press per station; the fly acts each one out. Nose line: “We’ve called them code smells for decades. I took it literally.”',
      `Q&A details if asked: Jev (TypeSafe) answers ${deck.receptors.length} neutral yes/no questions; 2 verdict-like ones (renameOnly, restructuresOnly) are silenced, leaving ${activeReceptors} active clues plus changed tokens across ${N.glomeruli} glomeruli. That lights up ~5% of ${N.kenyonCells.toLocaleString()} Kenyon cells (locality-sensitive hashing, Dasgupta et al., Science 2017).`,
      'Transition → “Watch the brain and the fly in the corner to see what teaching and voting actually look like.”',
    ],
  },
  {
    id: 'taste',
    minutes: '0:40',
    steps: 2,
    build: h =>
      html(
        h,
        `<div class="kicker">Taught by tests · votes with its tongue</div>
        <h2>Bitter means bug. Sugar means SGTM.</h2>
        <p class="aside">Smells good to me.</p>
        <p class="step" data-step="0"><strong>Test catches a bug</strong> → <strong>bitter</strong> → fly backs away.</p>
        <p class="step later" data-step="1"><strong>Every test passes</strong> → <strong>sugar</strong> → <strong>tongue out</strong> (Approve).</p>
        <p class="caption step later" data-step="1">It can’t leave a single nit. All it can do is stick its tongue out.</p>`,
      ),
    enter: step => {
      if (step === 0) {
        view.focusReadout(null);
        view.focusMushroomBody(true);
        play('bitter');
      } else {
        home();
        view.focusMushroomBody(false);
        view.focusReadout(0);
        play('reaches');
      }
    },
    notes: [
      'Step 0 (bitter): pink flashes are punishment dopamine firing in the mushroom body. Speak your mutation-testing story naturally: “I trained it on real TypeScript repos using mutation testing: bugs a real test caught get bitter, harmless refactors that pass every test get sugar. An opinion teaches nothing.”',
      '→ Step 1 (tongue out): watch the fly in the corner extend its proboscis. Smell alone brings its tongue out = SGTM (Smells good to me). Too close to call, it abstains.',
      `Q&A numbers if asked: bitter fires PPL1 punishment dopamine (${Math.round(deck.recordings.bitter.ppl1Hz)} Hz) and weakens lit KC→approach wires; sugar fires PAM reward dopamine (${Math.round(deck.recordings.sugar.pamHz)} Hz) and weakens lit KC→avoid wires. Vote rule: >68% avoid requests changes, <45% or MN9 reach approves. Press D to show the live Hz readout strip.`,
      'Transition → “Fair question: is the fly actually learning that, or did I build a normal classifier and glue a bug animation on top?”',
    ],
  },
  {
    id: 'proof',
    minutes: '0:40',
    className: 'wide',
    steps: 2,
    build: h => {
      html(
        h,
        `<div class="kicker">Is it really the fly?</div><h2>Scramble one wire, and it eats the bug.</h2><p>Same bug. Same nose. Same lessons. Scramble only where the teaching signal lands.</p>`,
      );
      const duel = make('div', 'duel');
      duel.innerHTML = `<div class="good" data-side="real"><div class="kicker">Real wiring</div><div class="num say">Backs away</div><p class="stat">catches <strong>${N.caught[0]}</strong> of ${N.caught[1]} unseen bugs</p></div>
        <div class="bad dim" data-side="scrambled"><div class="kicker">Scrambled</div><div class="num say">Tongue out</div><p class="stat">catches <strong>${N.shuffled.caught[0]}</strong> of ${N.caught[1]} unseen bugs</p></div>`;
      h.append(duel);
    },
    enter: step => {
      home();
      play(step === 0 ? 'objects' : 'scrambled');
      document.querySelector('[data-side="real"]')?.classList.toggle('dim', step !== 0);
      document.querySelector('[data-side="scrambled"]')?.classList.toggle('dim', step === 0);
    },
    notes: [
      'Say: “Same bug, same nose, same lessons. With its real wiring, it backs away.”',
      `→ Say: “Now scramble one set of wires: where dopamine lands, keeping every neuron’s degree the same. Watch the corner — it sticks its tongue out and eats the bug. Across ${N.caught[1]} unseen bugs, real wiring catches ${N.caught[0]}; scrambled catches ${N.shuffled.caught[0]} (and approves ${N.shuffled.bugsApproved} of them).”`,
      `If asked how it was trained/tested: ${N.lessons} lessons (half bugs from Stryker mutants + drafted scenarios, half passing rewrites) across authkit-nextjs, authkit-js, and ufo; tested on ${N.heldOut} unseen functions. Scrambling KC→MBON wiring changes nothing; meaning lives where dopamine lands. Real fly also waves ${N.bugsApproved} of ${N.caught[1]} bugs through.`,
      'Transition → “So the learning really lives in the fly’s wiring. Now let’s test the title of this talk: are you smarter than it?”',
    ],
  },
  {
    id: 'game',
    minutes: '0:25',
    className: 'center',
    build: h => {
      html(h, `<div class="kicker">Audience round: you vs. a bug</div>`);
      const frame = make('div', 'marquee');
      html(frame, `<h1>Are you smarter than a fruit&nbsp;fly?</h1>`);
      marquee(frame);
      h.append(frame);
      html(h, `<p>Three real changes. Hands up: approve or request changes. Then the fly. Then the tests.</p>`);
      // The draw as a slot machine: each reel spins through the pool and lands on its round's file.
      const reels = make('div', 'reels');
      const faces = Array.from({ length: ROUNDS }, (_, k) => {
        const reel = make('div', 'reel');
        reel.append(make('span', '', `Round ${k + 1}`), make('b', '', '?'));
        reels.append(reel);
        return reel;
      });
      const land = (reel: HTMLElement, k: number) => {
        reel.classList.remove('spinning');
        reel.classList.add('landed');
        reel.querySelector('b')!.textContent = rounds[k].pick.filename;
      };
      syncReels = () => faces.forEach((reel, k) => rounds[k] && !reel.classList.contains('spinning') && land(reel, k));
      const draw = make('button', 'button primary big', 'Draw three changes');
      draw.addEventListener('click', () => {
        drawRounds();
        draw.textContent = 'Spin again';
        faces.forEach((reel, k) => {
          if (reduce.matches) return land(reel, k);
          reel.classList.remove('landed');
          reel.classList.add('spinning');
          const face = reel.querySelector('b')!;
          const spin = setInterval(() => {
            face.textContent = deck.pool[Math.floor(Math.random() * deck.pool.length)].filename;
          }, 70);
          setTimeout(() => (clearInterval(spin), land(reel, k)), 900 + k * 500);
        });
      });
      h.append(draw, reels);
      html(h, `<p class="caption">Drawn live from unseen changes. The fly’s answers are locked in advance.</p>`);
    },
    enter: () => {
      home();
      play('naive');
      syncReels();
    },
    notes: [
      'Click Draw (random, live): three reels spin through the pool and land on the three changes. The fly’s answers are fixed in advance because it is deterministic; the live draw keeps it honest.',
      `Q&A sampling rule: ${deck.poolRule}`,
    ],
  },
  ...Array.from({ length: ROUNDS }, (_, k) => roundSlide(k)),
  {
    id: 'numbers',
    minutes: '0:40',
    className: 'wide',
    build: h => {
      html(h, `<div class="kicker">The full exam · bugs vs. tidy-ups</div><h2>Good enough to be uncomfortable.</h2>`);
      const bars = make('div', 'bars');
      const rows: [string, number, string][] = [
        ['Coin flip', 0.5, ''],
        ['The fruit fly', N.balanced, 'is-fly'],
        ['Same clues, no fly', neutral.logistic, ''],
      ];
      for (const [label, value, kind] of rows) {
        const row = make('div', `bar ${kind}`);
        row.innerHTML = `<span></span><div class="track"><div class="fill"></div></div><span class="value">${Math.round(value * 100)}%</span>`;
        row.querySelector('span')!.textContent = label;
        (row.querySelector('.fill') as HTMLElement).dataset.width = String(value * 100);
        bars.append(row);
      }
      const room = make('div', 'bar room');
      room.innerHTML = `<span>This room</span><div class="track"><div class="fill"></div></div><span class="value">—</span>`;
      bars.append(room);
      h.append(bars);
      html(
        h,
        `<p>Drop the fly brain and just weight those same ${activeReceptors} clues, and it hits ${Math.round(neutral.logistic * 100)}%. You don’t need a fly for this step.</p>`,
      );
    },
    enter: () => {
      still();
      const t = tally();
      const room = document.querySelector<HTMLElement>('.bar.room');
      if (room) {
        room.hidden = !t.voted;
        room.querySelector('.value')!.textContent = t.voted ? `${t.room}/${t.voted}` : '—';
        (room.querySelector('.fill') as HTMLElement).dataset.width = String(t.voted ? (t.room / t.voted) * 100 : 0);
      }
      requestAnimationFrame(() => {
        for (const fill of document.querySelectorAll<HTMLElement>('.slide.on .fill'))
          fill.style.width = `${fill.dataset.width}%`;
      });
    },
    notes: [
      `Say: “Across ${N.heldOut} unseen changes, the fly gets ${Math.round(N.balanced * 100)}%. And if you rip out the fly brain and just weight those exact same ${activeReceptors} yes/no clues with plain math, it hits ${Math.round(neutral.logistic * 100)}%. You don’t need a fly brain — and you definitely don’t need a senior engineer — for this step.”`,
      `Q&A exact breakdown (${N.heldOut} held-out, ${N.lessons} lessons, ${N.passes} passes): fly ${pct(N.balanced)} balanced, weighted clues / logistic regression (src/review-logistic.ts) ${pct(neutral.logistic)}, best single clue ${pct(neutral.single)} (${neutral.glomerulus}). Caught ${N.caught[0]}/${N.caught[1]} bugs, approved ${N.approved[0]}/${N.approved[1]} harmless tidy-ups, ${N.abstained} abstentions, ${N.bugsApproved} bugs waved through. Why balanced accuracy: ${Math.round((N.caught[1] / N.heldOut) * 100)}% of exam changes are bugs, so rejecting everything would look ${Math.round((N.caught[1] / N.heldOut) * 100)}% right by raw percent, but scores 50% balanced.`,
      'The room bar is 3 questions, not ' + N.heldOut + '. Say so if it shows.',
      'Transition → “Now let’s throw a real open-source pull request at it, live.”',
    ],
  },
  {
    id: 'live',
    minutes: '1:10',
    build: h => {
      html(h, `<div class="kicker">Live</div><h2>Give it a real pull request.</h2>`);
      const row = make('div', 'row');
      const input = make('input', 'pr-input');
      input.placeholder = 'owner/repo#123';
      input.setAttribute('aria-label', 'Pull request to review live');
      const go = make('button', 'button primary', 'Fetch it');
      go.addEventListener('click', () => void prepareLive(input.value.trim()));
      input.addEventListener('keydown', e => {
        if (e.key === 'Enter') go.click();
      });
      const recorded = make('button', 'button', 'Plan B: a recorded run');
      recorded.addEventListener('click', () => {
        clearInterval(liveClock);
        // The last real pull request this laptop ran, replayed whole: recording, stamp, the hunk it looked at.
        if (recordedRun) {
          asked = {
            url: recordedRun.review.pullRequest!.url,
            title: recordedRun.review.title,
            prevRun: null,
            recorded: true,
          };
          shownRun = null;
          return onLiveState(recordedRun);
        }
        // Nothing has run here yet: the exam bug the audience saw it catch, recorded.
        asked = null;
        const review = deck.recordings.objects.review!;
        home();
        play('objects');
        const stamp = verdictCard('The fly', 'object', 'backed away', SNIFFS);
        stamp.classList.add('stamp');
        const row = make('div', 'row');
        row.append(stamp);
        livePanel.replaceChildren(
          make('p', 'caption', 'Recorded: a bug from the exam. Not live.'),
          make('h3', 'live-title', review.title),
          row,
          diffBox(review),
        );
      });
      row.append(input, go, recorded);
      livePanel = make('div', 'live-panel');
      livePanel.setAttribute('aria-live', 'polite');
      h.append(row, livePanel);
      html(h, `<p class="caption">Sent to Jev only on click two. Never executed.</p>`);
    },
    enter: () => {
      home();
      still();
      // Follow the server's review; coming back to the slide replays the last result.
      shownRun = null;
      const events = new EventSource('/review-events');
      events.onmessage = e => onLiveState(JSON.parse(e.data) as ReviewState);
      onLeave(() => {
        events.close();
        clearInterval(liveClock);
      });
    },
    notes: [
      'Pick a small PR (2-4 hunks) so it finishes quickly; keep Plan B ready if wifi stalls. A 25-hunk PR can take 2+ minutes.',
      'Line to use, yours: “I like the idea of having your code reviewed by a fruit fly and the analogy that I’m so smooth-brained that it’s better at code review than me at this point.”',
      'Transition if it objects/abstains → “Notice it objected to a real feature PR. That brings us to the wall the fly hits.”',
      'Transition if it approves (docs/config/tidy code) → “It liked that one because it mostly saw docs or tidy code. Watch what happens when a ticket actually asks us to change behavior.”',
    ],
  },
  {
    id: 'harder',
    minutes: '0:45',
    className: 'wide',
    steps: 2,
    build: h => {
      const I = N.intent;
      const [right] = deck.intentExample;
      html(
        h,
        `<div class="kicker">The harder test</div><h2>Changes that are supposed to change behavior.</h2><p class="ticket">Ticket: <strong>${right.title}</strong></p>`,
      );
      const pair = make('div', 'pair');
      const call = (verdict: string): Call =>
        verdict === 'no_objection' ? 'approve' : verdict === 'changes_requested' ? 'object' : 'unsure';
      for (const ex of deck.intentExample) {
        const side = make('div', `pair-side ${ex.kind}`);
        side.append(make('div', 'kicker', ex.kind === 'right' ? 'Right' : 'Off by 1¢'));
        side.append(diffBox(ex, ex.kind === 'right' ? '>= 5000' : '> 5000'));
        side.append(verdictCard('The fly', call(ex.fly.verdict), 'backed away', SNIFFS));
        pair.append(side);
      }
      h.append(pair);
      html(
        h,
        `<p class="step later" data-step="1"><strong>${I.rightApproved[0]} of ${I.rightApproved[1]}</strong> right changes approved. It knows behavior changed. It has no idea you asked for it.</p>`,
      );
    },
    enter: () => {
      home();
      play('intent-right');
    },
    notes: [
      'Say: “On the exam, every harmless change was a tidy-up. So I wrote real feature tickets: free shipping from $50, not over $100. Left is right (>= 5000). Right is off by a penny (> 5000). The fly rejects both.”',
      `→ “${N.intent.rightApproved[0]} of ${N.intent.rightApproved[1]} right changes approved. It learned that changing behavior means a bug. It has no idea what the ticket asked for.”`,
      `Q&A defense numbers if asked: gave the right and wrong change the exact same verdict ${N.intent.sameVerdict} of ${N.intent.tickets} times (data/intent.json). Control check: on tidy-ups of the same code it approved ${N.intent.refactorsApproved[0]}/${N.intent.refactorsApproved[1]} (data/intent-refactor.json). On 8 merged authkit-nextjs PRs it objected to ${N.intent.prCode.objected}/${N.intent.prCode.total} code hunks and approved ${N.intent.prCode.approved} (data/pr-smells.json). Weighting the same clues without the fly does no better: ${pct(N.intent.spreadsheetBalanced)} (${N.intent.spreadsheetRightApproved[0]}/${N.intent.spreadsheetRightApproved[1]} right approved).`,
      'Transition → “And that’s the punchline of the whole experiment. Look at what a bug brain can do, and what it can’t.”',
    ],
  },
  {
    id: 'question',
    minutes: '0:45',
    className: 'center',
    build: h =>
      html(
        h,
        `<blockquote class="big">If a fruit fly can do code review moderately well, then why are humans still doing it?</blockquote>
        <p class="step later" data-step="1">The fly learned <strong>what changed</strong>. Nothing in it knows <strong>why</strong>.</p>`,
      ),
    steps: 2,
    enter: step => {
      still();
      if (step === 0) flight();
    },
    notes: [
      'The turn. Your words, verbatim. The fly takes its one flight here.',
      '→ your line: “Agents can verify that it’s logically correct, but we need to make sure that it makes sense for the use case or the application.”',
      'Transition → “So here’s what I think teams should do instead.”',
    ],
  },
  {
    id: 'proposal',
    minutes: '1:00',
    className: 'wide',
    steps: 2,
    build: h => {
      html(h, `<div class="kicker">What I propose instead</div><h2>Automate what changed. Escalate why.</h2>`);
      const stations: [string, string, string][] = [
        ['REVIEW.md', 'Team-owned review rules.', ''],
        ['Automated review', 'CI, tests, and a classifier.', 'fly-station'],
        ['Merge, or escalate', 'Clean passes merge. Risky or red goes to a human.', 'human'],
      ];
      const pipe = make('div', 'pipeline three');
      stations.forEach(([title, body, kind], i) => {
        const s = make('div', `station ${kind}`);
        s.innerHTML = `<span class="packet"></span><h3></h3><p></p>${i < 2 ? '<span class="arrow"></span>' : ''}`;
        s.querySelector('h3')!.textContent = title;
        s.querySelector('p')!.textContent = body;
        pipe.append(s);
      });
      h.append(pipe);
      html(h, `<p class="caption fly-wall">Every pipeline needs a fly on the wall.</p>`);
      const receipt = make('div', 'step later handoff');
      receipt.dataset.step = '1';
      const receipts = make('div', 'receipts');
      for (const item of ['videos', 'screenshots', 'test results', 'command output', 'smoke tests', 'easy repro'])
        receipts.append(make('span', '', item));
      receipt.append(receipts);
      html(
        receipt,
        `<blockquote>…what the code is doing and why, and specifically why not other methods.</blockquote>`,
      );
      h.append(receipt);
    },
    enter: step => {
      still();
      document
        .querySelectorAll('.slide.on .station')
        .forEach((s, i) => s.classList.toggle('active', step === 0 ? i === 1 : i === 2));
      el('fly').classList.add('station-seat');
    },
    notes: [
      'Your proposal: teams maintain a review skill (REVIEW.md) instead of acting as rubber-stamp code owners. Automated checks + a classifier (Jev or another model) decide what can merge cleanly and what escalates.',
      'The fly sits on “Automated review”: that station is “what changed / did it break?”; the human only steps in for “why / business logic.”',
      '→ what the agent hands the human on escalation: receipts (videos, screenshots, test results, command output, smoke tests, easy way to replicate) plus what it’s doing, why, and why not other methods.',
      'Transition → “That sounds abstract until you put it in a repo. Here’s what REVIEW.md actually looks like on Monday morning.”',
    ],
  },
  {
    id: 'review-md',
    minutes: '1:05',
    className: 'wide',
    steps: 2,
    build: h => {
      html(h, `<div class="kicker">Monday morning</div><h2>One file your team owns: <code>REVIEW.md</code></h2>`);
      const card = make('div', 'review-card');
      card.innerHTML = `<div class="file"><header><i></i><i></i><i></i><b>REVIEW.md</b><span class="example">DX team</span></header>
        <div class="md"><h3>DX team</h3><p>SDKs, AuthKit, CLI, docs</p>
        <div class="cols"><div class="col human"><h4>Any yes → a human looks</h4><ul>
          <li>Public API, option, or default changed?</li>
          <li>Auth, sessions, tokens, or redirects?</li>
          <li>More than three sentences to explain?</li></ul></div>
        <div class="col pass"><h4>All proven → merge without waiting</h4><ul>
          <li>CI green on every supported version</li>
          <li>Example app working, on video</li>
          <li>Docs and changelog in the same PR</li></ul></div></div></div></div>`;
      h.append(card);
      html(
        h,
        `<div class="outcomes step later" data-step="1">
          <div class="outcome merged">
            <div class="outcome-head"><span class="outcome-pr">fix: retry timeout on 503</span><span class="outcome-badge">Auto-merged · 42s</span></div>
            <ul>
              <li><span class="ok">✓</span> <strong>REVIEW.md:</strong> all checks no</li>
              <li><span class="ok">✓</span> <strong>Proof:</strong> CI + video + docs green</li>
              <li><strong>No human blocked.</strong></li>
            </ul>
          </div>
          <div class="outcome escalated">
            <div class="outcome-head"><span class="outcome-pr">feat: Free shipping from $50</span><span class="outcome-badge">Escalated to human</span></div>
            <ul>
              <li><span class="warn">!</span> <strong>Trigger:</strong> Public default changed → yes</li>
              <li><strong>Receipts:</strong> ▶ 12s checkout video · ✓ tests · repro</li>
              <li><strong>Why not &gt; 5000:</strong> $50.00 orders must qualify</li>
            </ul>
          </div>
        </div>`,
      );
    },
    enter: () => still(),
    notes: [
      'Step 0: “Two short lists. Left side: yes/no questions a model can check, just like the fly’s nose. Right side: checks that actually ran, just like the fly’s teacher.”',
      '→ Step 1 closes both loops from earlier in the talk: the routine fix auto-merges green in 42 seconds (fixing the blocked merge box from slide 3), while Free shipping from $50 triggers “default changed” and lands on a human’s desk with receipts explaining >= 5000 vs > 5000.',
      '[NICK: swap in any DX-specific checks you want, like generated SDK edits vs OpenAPI spec.]',
      'Transition → “Now I already know the three things the skeptics in this room are thinking.”',
    ],
  },
  {
    id: 'pushback',
    minutes: '0:50',
    className: 'wide',
    steps: 3,
    build: h =>
      html(
        h,
        `<div class="kicker">Before you ask</div>
        <h2>“Yes, but…”</h2>
        <div class="objections">
          <div class="objection step" data-step="0">
            <h3>“What if an agent slips a bug past CI?”</h3>
            <p>Humans click LGTM on bugs every day. When one slips through here, you add one line to <code>REVIEW.md</code> and a regression test. <em>The pipeline learns from bitter, permanently.</em></p>
          </div>
          <div class="objection step later" data-step="1">
            <h3>“Won’t we lose understanding of the codebase?”</h3>
            <p>Skimming 400 lines of agent diff wasn’t building understanding. Reading the <em>what, why, and why-not</em> on the changes that matter builds more context, not less.</p>
          </div>
          <div class="objection step later" data-step="2">
            <h3>“Didn’t you just prove automation misses ‘why’?”</h3>
            <p>Yes. That’s the point. Stop spending human judgment on what a fruit fly can already do. <em>Save it for the 10% where why actually matters.</em></p>
          </div>
        </div>`,
      ),
    enter: step => {
      home();
      if (step === 0) play('bitter');
      else still();
    },
    notes: [
      'Pre-empt the three sharpest Q&A objections before anyone raises a hand.',
      'Step 0 (bitter recording plays behind you): “Humans already ship slop with LGTM. Every escaped bug becomes a rule in REVIEW.md and a test — the pipeline learns from bitter, and unlike the fly, it never forgets.”',
      '→ Step 1: “Nobody actually understands a codebase by skimming 400 lines of generated code between meetings. Watching a 12-second video and reading why-not builds real ownership.”',
      '→ Step 2: “Yes, I literally spent ten minutes proving automation misses ‘why.’ That’s why we stop asking humans to act like fruit flies and spend their attention on the 10% that actually needs them.”',
      'Transition → “Go try the fly on one of your own pull requests.”',
    ],
  },
  {
    id: 'close',
    minutes: '0:25',
    className: 'center',
    build: h =>
      html(
        h,
        `<img class="qr" src="/assets/fruitfly-qr.svg" alt="QR code for fruitfly.review" width="290" height="290" /><div class="url">fruitfly.review</div><p>Run it on your own pull request.</p><p class="aside">Smell you later.</p>`,
      ),
    enter: () => {
      el('fly').classList.remove('station-seat');
      applaud('.qr');
    },
    notes: [
      'The QR code goes to https://fruitfly.review. The fly turns to it and claps: the brain is its real grooming recording, front legs rubbing together, as flies do when they groom.',
      '[NICK: closing line, in your words.] “Smell you later” is on the slide; cut it if it groans too hard.',
    ],
  },
];

// The fly's one flight: wings up, off its seat, around the room, and back.
let flown = false;
function flight() {
  if (flown || reduce.matches || !fly) return;
  flown = true;
  const host = el('fly');
  override = { escape: 0.9, feed: 0, approach: 0, avoid: 0 };
  drive(rest);
  host.classList.add('flying');
  host.addEventListener(
    'animationend',
    () => {
      host.classList.remove('flying');
      override = null;
      drive(rest);
    },
    { once: true },
  );
}

// Build every slide once; navigation only toggles them.
const host = el('deck');
const built = slides.map(s => {
  const node = make('section', `slide ${s.className ?? ''}`);
  node.setAttribute('aria-roledescription', 'slide');
  s.build(node);
  host.append(node);
  return node;
});
let index = 0,
  step = 0;
const started = Date.now();
function go(i: number, s = 0) {
  index = Math.max(0, Math.min(slides.length - 1, i));
  step = Math.max(0, Math.min((slides[index].steps ?? 1) - 1, s));
  built.forEach((node, j) => node.classList.toggle('on', j === index));
  const layout = slides[index].className ?? '';
  document.body.dataset.layout = layout.includes('center') ? 'center' : layout.includes('wide') ? 'wide' : 'left';
  for (const node of built[index].querySelectorAll<HTMLElement>('[data-step]'))
    node.classList.toggle('later', Number(node.dataset.step) > step);
  if (slides[index].id !== 'proposal') el('fly').classList.remove('station-seat');
  document.body.classList.toggle('bare', !!slides[index].bare);
  if (fly && slides[index].id !== 'close') {
    fly.groomStyle = 'sweep';
    fly.face(null);
  }
  if (slides[index].id !== 'question') flown = false;
  const done = cleanups;
  cleanups = [];
  done.forEach(f => f());
  if (slides[index].id !== 'taste') {
    view.focusMushroomBody(false);
    view.focusReadout(null);
  }
  slides[index].enter?.(step);
  history.replaceState(null, '', `#${index + 1}${step ? `.${step}` : ''}`);
  el('progress').style.width = `${((index + 1) / slides.length) * 100}%`;
  renderNotes();
}
function next() {
  if (step < (slides[index].steps ?? 1) - 1) go(index, step + 1);
  else go(index + 1, 0);
}
function prev() {
  if (step > 0) go(index, step - 1);
  else go(index - 1, 0);
}
function renderNotes() {
  const s = slides[index];
  el('notes-title').textContent = `${index + 1}/${slides.length} · ${s.id} · ${s.minutes}`;
  const body = el('notes-body');
  body.replaceChildren(...s.notes.map(n => make('p', n.includes('[NICK') ? 'nick' : '', n)));
}
setInterval(() => {
  const seconds = Math.floor((Date.now() - started) / 1000);
  el('notes-clock').textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}, 1000);
document.addEventListener('keydown', e => {
  if (e.target instanceof Element && e.target.closest('input')) return;
  const k = e.key.toLowerCase();
  if (['arrowright', ' ', 'pagedown', 'enter'].includes(k)) {
    e.preventDefault();
    next();
  } else if (['arrowleft', 'pageup'].includes(k)) {
    e.preventDefault();
    prev();
  } else if (k === 'home') go(0);
  else if (k === 'end') go(slides.length - 1);
  else if (k === 'n') el('notes').hidden = !el('notes').hidden;
  else if (k === 'b') document.body.classList.toggle('brain-only');
  else if (k === 'd') document.body.classList.toggle('show-readout');
  else if (k === 'f')
    void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
  else if (k === 's' && slides[index].id === 'proof') go(index, step === 0 ? 1 : 0);
  else if ((k === 'a' || k === 'r') && slides[index].id.startsWith('round-')) {
    const r = rounds[Number(slides[index].id.slice(6)) - 1];
    if (r) {
      r.room = k === 'a' ? 'approve' : 'object';
      roundRenderers[Number(slides[index].id.slice(6)) - 1]();
    }
  }
});
// ?draw pre-draws the audience round, for rehearsal and screenshots.
if (new URLSearchParams(location.search).has('draw')) drawRounds();
/** #n or #n.step: slide n (1-based) at a step. Typing a hash jumps there. */
const fromHash = () => {
  const [at, sub] = location.hash.slice(1).split('.').map(Number);
  go(Number.isFinite(at) && at > 0 ? at - 1 : 0, sub || 0);
};
addEventListener('hashchange', fromHash);
fromHash();
