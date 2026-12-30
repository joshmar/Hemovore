// Hemovore strains: unlockable viruses. Each has its own look, a signature perk and a level
// (applied by the Blood game as its power tier): levels raise base damage, health, fire rate and
// speed, and every ten levels the mutation caps. Levels are bought with plasma, earned by clearing
// map levels. A new strain starts at a higher level, and each unlock raises every strain's level cap.
// Most strains unlock by reaching a map level; two have special achievements.
'use strict';

/** Level a strain starts at before any plasma is spent (0-based tier). */
function baseTier(index) { return index * 5; }
/** Most levels any strain can have: ten per unlocked strain. */
function levelCap() { return 10 * Save.data.unlocked.length; }
/** Plasma for a strain's next level. */
function levelCost(level) { return Math.round(40 + 25 * level + 2 * level * level); }
/** Map levels a run can start from: 1, 10, 25, 50, then every 50, up to the best reached. */
function checkpoints(best) {
  const list = [1, 10, 25, 50];
  for (let m = 100; m <= best; m += 50) list.push(m);
  return list.filter((m) => m <= best);
}

const SKINS = [
  { id: 'classic', name: 'Hemovore', how: 'Your original strain.',
    sig: { ic: '🩸', nm: 'Blood Surge', ds: 'Heal 25% and replicate 60% faster for 5 s.' },
    perk: 'Balanced. No signature perk.',
    glow: '125,255,79', spore: '#c8ff8a', test: () => true },
  { id: 'phage', name: 'Crimson Phage', how: 'Reach map level 10.',
    sig: { ic: '💉', nm: 'Injection Barrage', ds: 'Fire a fan of 14 heavy piercing spores at the mouse.' },
    perk: 'Starts with Spore Volley.',
    glow: '255,70,90', spore: '#ff8a9a', test: (p) => p.map >= 10 },
  { id: 'prion', name: 'Prion Coil', how: 'Reach map level 25.',
    sig: { ic: '🌀', nm: 'Misfold', ds: 'Orbitals swing out wide and hit twice as hard for 6 s (at least three).' },
    perk: 'Starts with 2 Orbitals and can grow 2 more than any other strain.',
    glow: '190,110,255', spore: '#d9b0ff', test: (p) => p.map >= 25 },
  { id: 'plague', name: 'Plague Bloom', how: 'Reach map level 50.',
    sig: { ic: '☣️', nm: 'Pandemic', ds: 'Your aura blooms to twice the size and turns far more toxic for 5 s.' },
    perk: 'Starts with Toxic Aura rank 2. Red cells heal twice as much.',
    glow: '255,214,74', spore: '#ffe680', test: (p) => p.map >= 50 },
  { id: 'filo', name: 'Filament', how: 'Reach map level 75.',
    sig: { ic: '〰️', nm: 'Tendril Lash', ds: 'A heavy cone strike toward the mouse that hurls cells back.' },
    perk: 'Starts with Cytokine Dash and Flagella 2.',
    glow: '90,210,255', spore: '#a8ecff', test: (p) => p.map >= 75 },
  { id: 'void', name: 'Void Strain', how: 'Special: clear boss level 30 or higher without taking a hit.',
    sig: { ic: '🕳️', nm: 'Singularity', ds: 'A vortex at the mouse pulls immune cells in and grinds them for 3.5 s.' },
    perk: 'Starts with Hemorrhage Burst 2 and Piercing.',
    glow: '60,240,255', spore: '#7ff6ff', test: (p) => p.flawless >= 30 },
  { id: 'gold', name: 'Gilded Capsid', how: 'Special: earn 1,500 plasma in one run.',
    sig: { ic: '🛡️', nm: 'Gilded Shell', ds: 'Untouchable for 3 s; cells touching the shell burn and bounce off.' },
    perk: 'Starts with Hardened Capsid 2. +25% score.',
    glow: '255,200,60', spore: '#ffe9a0', test: (p) => p.plasma >= 1500 },
  { id: 'prism', name: 'Prismatic Mutant', how: 'Reach map level 150.',
    sig: { ic: '🌈', nm: 'Spectrum', ds: 'Unleash a random other strain\'s signature.' },
    perk: 'Starts with Virulence, Rapid Replication, Volley and Clone Swarm.',
    glow: '255,255,255', spore: '#ffffff', test: (p) => p.map >= 150 },
];
/** What a power tier gives, for the strain cards (mirrors `recalc` and `roll_grade` in Blood). */
function tierText(tier) {
  if (!tier) return 'Base stats';
  const pct = (x) => `${Math.round(x * 100)}%`;
  const parts = [`Damage +${pct(1.08 ** tier - 1)}`, `health +${pct(1.05 ** tier - 1)}`, `fire rate +${pct(0.02 * tier)}`,
    `speed +${pct(0.004 * Math.min(tier, 100))}`];
  if (tier >= 10) parts.push(`mutation caps +${Math.floor(tier / 10)}`);
  return parts.join(' · ');
}

const SKIN_BY_ID = Object.fromEntries(SKINS.map((s) => [s.id, s]));

function skinSpore(skin, t) {
  return skin.id === 'prism' ? `hsl(${(t * 120) % 360},100%,75%)` : skin.spore;
}
function skinGlow(skin, t) {
  if (skin.id !== 'prism') return skin.glow;
  const h = (t * 60) % 360, c = (n) => Math.round(255 * (0.6 + 0.4 * Math.cos((h / 57.3) + n)));
  return `${c(0)},${c(2.1)},${c(4.2)}`;
}

/** Draws the virus in `skin` on context `c`. `inv` >= 10 means dashing, (0, 10) blinks.
 *  `face` (radians, optional) turns the body that way and points its eye there. */
function drawSkin(c, skin, x, y, r, angle, hurt, level, inv, mini, t, face) {
  const dashing = inv >= 10;
  const blink = !dashing && inv > 0 && Math.floor(inv * 20) % 2 === 0;
  const glow = skinGlow(skin, t);
  c.save();
  if (blink) c.globalAlpha = 0.5;
  const g = c.createRadialGradient(x, y, r * 0.5, x, y, r * 2.4);
  g.addColorStop(0, `rgba(${glow},${dashing ? 0.45 : 0.28})`);
  g.addColorStop(1, `rgba(${glow},0)`);
  c.fillStyle = g;
  c.beginPath(); c.arc(x, y, r * 2.4, 0, 6.283); c.fill();
  const spikes = mini ? 7 : 9 + Math.min(14, level);
  const facing = face !== undefined && face !== null;
  if (facing) {
    // Turn the body so its front (FRONT[id], in its own drawing) points at `face`.
    c.translate(x, y); c.rotate(face - (FRONT[skin.id] || 0)); c.translate(-x, -y);
  }
  (BODIES[skin.id] || BODIES.classic)(c, x, y, r, angle, hurt > 0, spikes, t);
  if (facing && skin.id !== 'phage') eye(c, x + (FRONT_EYE[skin.id] ?? 0.36) * r, y, r, hurt > 0, t);
  c.restore();
}

/** Where each body's front points in its own drawing (the phage's head is up). */
const FRONT = { phage: -Math.PI / 2 };
/** How far forward the eye sits, as a share of the radius. */
const FRONT_EYE = { prion: 0.18, filo: 0.05 };

/** A glossy eye looking along +x (the canvas is already turned to face the target). */
function eye(c, x, y, r, hurt, t) {
  const blink = (t % 4.3) < 0.12 ? 0.15 : 1;
  c.fillStyle = 'rgba(255,255,240,0.95)';
  c.beginPath(); c.ellipse(x, y, r * 0.27, r * 0.24 * blink, 0, 0, 6.283); c.fill();
  c.fillStyle = hurt ? '#c8102e' : '#140208';
  c.beginPath(); c.ellipse(x + r * 0.09, y, r * 0.13, r * 0.14 * blink, 0, 0, 6.283); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.9)';
  c.beginPath(); c.arc(x + r * 0.13, y - r * 0.05 * blink, r * 0.04, 0, 6.283); c.fill();
}

function spikesOut(c, x, y, r, angle, n, len, stem, knob, knobR) {
  c.strokeStyle = stem; c.lineWidth = Math.max(1.5, r * 0.09); c.lineCap = 'round';
  c.fillStyle = knob;
  for (let i = 0; i < n; i++) {
    const a = angle + (i / n) * 6.283;
    const l = r * (len + 0.08 * Math.sin(angle * 4 + i));
    const sx = x + Math.cos(a) * l, sy = y + Math.sin(a) * l;
    c.beginPath(); c.moveTo(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9); c.lineTo(sx, sy); c.stroke();
    if (knobR) { c.beginPath(); c.arc(sx, sy, Math.max(2, r * knobR), 0, 6.283); c.fill(); }
  }
}

function ball(c, x, y, r, hi, mid, lo) {
  const g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
  g.addColorStop(0, hi); g.addColorStop(0.5, mid); g.addColorStop(1, lo);
  c.fillStyle = g;
  c.beginPath(); c.arc(x, y, r, 0, 6.283); c.fill();
}

function poly(c, x, y, r, n, rot) {
  c.beginPath();
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * 6.283;
    i ? c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  c.closePath();
}

function swirl(c, x, y, r, angle, color) {
  c.strokeStyle = color; c.lineWidth = Math.max(1, r * 0.08);
  c.beginPath();
  for (let i = 0; i < 40; i++) {
    const a = angle * -1.5 + i * 0.35, d = r * 0.12 + i * r * 0.016;
    i ? c.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d) : c.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  c.stroke();
}

const BODIES = {
  classic(c, x, y, r, angle, hurt, n) {
    spikesOut(c, x, y, r, angle, n, 1.35, '#b9ff7a', '#ff3b5c', 0.13);
    ball(c, x, y, r, '#d8ff9a', hurt ? '#ff6a4a' : '#5fe03a', '#1f6e12');
    swirl(c, x, y, r, angle, 'rgba(30,80,10,0.6)');
  },

  phage(c, x, y, r, angle, hurt) {
    // Bacteriophage: an icosahedral head on a sheath, with splayed tail fibres.
    const wob = Math.sin(angle * 3) * 0.15;
    c.strokeStyle = '#ffb0b8'; c.lineWidth = Math.max(1.5, r * 0.1); c.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 2 + (i - 2.5) * 0.45 + wob * (i % 2 ? 1 : -1);
      const bx = x, by = y + r * 1.1;
      c.beginPath(); c.moveTo(bx, by);
      c.lineTo(bx + Math.cos(a) * r * 0.6, by + Math.sin(a) * r * 0.35);
      c.lineTo(bx + Math.cos(a) * r * 1.1, by + Math.sin(a) * r * 0.9);
      c.stroke();
    }
    c.fillStyle = '#7a0f1c';
    c.fillRect(x - r * 0.16, y + r * 0.35, r * 0.32, r * 0.8);
    c.strokeStyle = '#ff6a7a'; c.lineWidth = Math.max(1, r * 0.05);
    for (let k = 0; k < 4; k++) {
      const yy = y + r * (0.45 + k * 0.18);
      c.beginPath(); c.moveTo(x - r * 0.16, yy); c.lineTo(x + r * 0.16, yy); c.stroke();
    }
    const hy = y - r * 0.15;
    poly(c, x, hy, r * 0.78, 6, Math.PI / 6);
    const g = c.createLinearGradient(x - r, hy - r, x + r, hy + r);
    g.addColorStop(0, '#ff9aa6'); g.addColorStop(0.5, hurt ? '#ffb06a' : '#e01a35'); g.addColorStop(1, '#5c0612');
    c.fillStyle = g; c.fill();
    c.strokeStyle = 'rgba(255,200,205,0.55)'; c.lineWidth = Math.max(1, r * 0.05);
    c.stroke();
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 6 + (i / 6) * 6.283;
      c.beginPath(); c.moveTo(x, hy); c.lineTo(x + Math.cos(a) * r * 0.78, hy + Math.sin(a) * r * 0.78); c.stroke();
    }
  },

  prion(c, x, y, r, angle, hurt) {
    // Misfolded protein: three twisting arms around a dense core.
    for (let arm = 0; arm < 3; arm++) {
      c.strokeStyle = arm % 2 ? '#c88cff' : '#9b4dff';
      c.lineWidth = Math.max(2, r * 0.28); c.lineCap = 'round';
      c.beginPath();
      for (let i = 0; i <= 20; i++) {
        const f = i / 20, a = angle + arm * 2.094 + f * 2.6, d = r * (0.3 + f * 1.05);
        const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
        i ? c.lineTo(px, py) : c.moveTo(px, py);
      }
      c.stroke();
    }
    ball(c, x, y, r * 0.62, '#f2dcff', hurt ? '#ff6a8a' : '#a04dff', '#3c0f6e');
    swirl(c, x, y, r * 0.6, angle, 'rgba(60,10,100,0.6)');
  },

  plague(c, x, y, r, angle, hurt, n) {
    // Coronavirus-like bloom: a ring of club-shaped spikes, a second ring of small knobs.
    spikesOut(c, x, y, r, angle, n + 4, 1.4, '#ffe36a', '#ff8a1f', 0.17);
    spikesOut(c, x, y, r, -angle * 0.7, n, 1.12, '#ffd040', '#fff2b0', 0.08);
    ball(c, x, y, r, '#fff6c2', hurt ? '#ff6a4a' : '#e8b81c', '#6e4a05');
    c.fillStyle = 'rgba(120,70,0,0.45)';
    for (let i = 0; i < 6; i++) {
      const a = angle * 0.5 + i;
      c.beginPath(); c.arc(x + Math.cos(a) * r * 0.45, y + Math.sin(a) * r * 0.45, r * 0.12, 0, 6.283); c.fill();
    }
  },

  filo(c, x, y, r, angle, hurt) {
    // Filovirus: a long ribbon looped into a wavy ring.
    c.lineCap = 'round';
    for (const [w, col] of [[0.42, '#0b4f6e'], [0.3, hurt ? '#ff8a6a' : '#38c8ff'], [0.1, '#d8f6ff']]) {
      c.strokeStyle = col; c.lineWidth = Math.max(1.5, r * w);
      c.beginPath();
      for (let i = 0; i <= 64; i++) {
        const a = (i / 64) * 6.283 * 1.15 + angle * 0.6;
        const d = r * (0.78 + 0.14 * Math.sin(a * 5 + angle * 3)) * (1 - (i / 64) * 0.25);
        const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
        i ? c.lineTo(px, py) : c.moveTo(px, py);
      }
      c.stroke();
    }
    c.fillStyle = '#d8f6ff';
    c.beginPath(); c.arc(x + Math.cos(angle * 0.6) * r * 0.78, y + Math.sin(angle * 0.6) * r * 0.78, r * 0.16, 0, 6.283); c.fill();
  },

  void(c, x, y, r, angle, hurt, n, t) {
    // Black capsid with glowing cyan spikes.
    c.shadowColor = '#3cf0ff'; c.shadowBlur = r * 0.6;
    spikesOut(c, x, y, r, angle, n, 1.4, '#3cf0ff', '#e8ffff', 0.1);
    c.shadowBlur = 0;
    ball(c, x, y, r, '#2a3340', hurt ? '#5a1a20' : '#0a0e14', '#000000');
    c.strokeStyle = `rgba(60,240,255,${0.6 + 0.4 * Math.sin(t * 5)})`;
    c.lineWidth = Math.max(1.5, r * 0.08);
    c.beginPath(); c.arc(x, y, r * 0.98, 0, 6.283); c.stroke();
    swirl(c, x, y, r, angle, 'rgba(60,240,255,0.7)');
  },

  gold(c, x, y, r, angle, hurt, n) {
    // Faceted golden icosahedron with short gilded spikes.
    spikesOut(c, x, y, r * 0.95, angle, n, 1.3, '#ffe08a', '#fff6d0', 0.09);
    poly(c, x, y, r * 1.02, 6, angle * 0.3);
    const g = c.createLinearGradient(x - r, y - r, x + r, y + r);
    g.addColorStop(0, '#fff3b8'); g.addColorStop(0.45, hurt ? '#ff8a4a' : '#e8a91a'); g.addColorStop(1, '#6e4405');
    c.fillStyle = g; c.fill();
    c.strokeStyle = 'rgba(255,240,190,0.7)'; c.lineWidth = Math.max(1, r * 0.05); c.stroke();
    poly(c, x, y, r * 0.5, 6, angle * 0.3 + Math.PI / 6);
    c.stroke();
    for (let i = 0; i < 6; i++) {
      const a = angle * 0.3 + (i / 6) * 6.283, b = angle * 0.3 + Math.PI / 6 + (i / 6) * 6.283;
      c.beginPath();
      c.moveTo(x + Math.cos(a) * r * 1.02, y + Math.sin(a) * r * 1.02);
      c.lineTo(x + Math.cos(b) * r * 0.5, y + Math.sin(b) * r * 0.5);
      c.stroke();
    }
  },

  prism(c, x, y, r, angle, hurt, n, t) {
    // Every spike its own colour, cycling through the spectrum.
    c.lineWidth = Math.max(1.5, r * 0.1); c.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const a = angle + (i / n) * 6.283, hue = (t * 90 + i * (360 / n)) % 360;
      const l = r * (1.4 + 0.1 * Math.sin(angle * 4 + i));
      c.strokeStyle = `hsl(${hue},100%,65%)`; c.fillStyle = `hsl(${hue},100%,80%)`;
      c.beginPath(); c.moveTo(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9);
      c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke();
      c.beginPath(); c.arc(x + Math.cos(a) * l, y + Math.sin(a) * l, Math.max(2, r * 0.12), 0, 6.283); c.fill();
    }
    const h = (t * 60) % 360;
    ball(c, x, y, r, '#ffffff', hurt ? '#ff6a4a' : `hsl(${h},90%,60%)`, `hsl(${(h + 120) % 360},90%,25%)`);
    swirl(c, x, y, r, angle, 'rgba(255,255,255,0.6)');
  },
};
