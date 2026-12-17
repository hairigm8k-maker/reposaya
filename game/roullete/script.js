// =========================================================
// Roulette (play money) - HairiHosting
// European single-zero wheel rendered with Three.js.
// =========================================================

let bankValue = 0;
let currentBet = 0;
let wager = 5;
let bet = [];          // [{ amt, type, odds, numbers: '1,2,3', el }]
let numbersBet = [];

let currentPlayer = null;
let isSpinning = false;
let betMode = 'add';   // 'add' | 'remove'

const numRed = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
// Real European wheel order, clockwise from 0
const WHEEL_NUMBERS = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10,
  5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26
];
const chipValues = [1, 5, 10, 50, 100];

const $ = (id) => document.getElementById(id);
const colorOf = (n) => (n === 0 ? 'green' : (numRed.includes(n) ? 'red' : 'black'));
const colorName = (n) => ({ green: 'Green', red: 'Red', black: 'Black' })[colorOf(n)];

function formatRM(val) {
  return 'RM ' + Number(val || 0).toLocaleString('en-GB');
}

function updateBalances() {
  $('hudPlayerBalance').textContent = formatRM(bankValue);
  $('betSpan').textContent = formatRM(currentBet);
  $('btnClearBets').disabled = isSpinning || currentBet === 0;

  const spinBtn = $('masterSpinBtn');
  if (isSpinning) {
    spinBtn.disabled = true;
    spinBtn.classList.add('spinning');
    spinBtn.textContent = 'Spinning…';
  } else {
    spinBtn.classList.remove('spinning');
    spinBtn.disabled = currentBet <= 0;
    spinBtn.textContent = currentBet > 0 ? `Spin · ${formatRM(currentBet)}` : 'Place a bet';
  }
}

function setBoardEnabled(on) {
  document.querySelectorAll('#boardCanvas .cell, .chip').forEach(b => { b.disabled = !on; });
  $('modeAdd').disabled = !on;
  $('modeRemove').disabled = !on;
}

// ---------------------------------------------------------
// INITIALIZATION
// ---------------------------------------------------------
function initGame() {
  init3DRouletteWheel();
  buildBettingBoard();
  buildChipDeck();
  bindControls();
  updateBalances();
}

// =========================================================
// 3D WHEEL (THREE.JS)
// =========================================================
let scene, camera, renderer;
let rotorGroup, bowlGroup, ballMesh, ballShadowMesh;
let is3DReady = false;
let animId = null;

let rotorVelocity = 0.005;
let isBallSpinning = false;
let spinStartTime = 0;
let spinDuration = 9.5;
let targetPocketNumber = 0;
let ballAngle = 0;
let ballRadius = 3.55;
let ballY = 0.52;
let ballVelocity = 0;
let onSpinCompleteCallback = null;
let settleOffset = null;

// Wheel face texture. Numbers are drawn large and with a hard outline
// (no shadow blur) so they stay sharp when the texture is minified.
function generateRotorCanvasTexture() {
  const S = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  const cx = S / 2, cy = S / 2;
  const step = (2 * Math.PI) / 37;

  ctx.beginPath();
  ctx.arc(cx, cy, 1024, 0, Math.PI * 2);
  ctx.fillStyle = '#2a1408';
  ctx.fill();

  const rOuter = 1000;
  const rNum = 760;     // number ring: 760..1000
  const rPocket = 560;  // pocket ring: 560..760

  for (let i = 0; i < 37; i++) {
    const num = WHEEL_NUMBERS[i];
    const a0 = i * step - Math.PI / 2 - step / 2;
    const a1 = a0 + step;
    const mid = (a0 + a1) / 2;
    const fill = num === 0 ? '#0f8a4c' : (numRed.includes(num) ? '#c8102e' : '#15171b');

    // Number band
    ctx.beginPath();
    ctx.arc(cx, cy, rOuter, a0, a1);
    ctx.arc(cx, cy, rNum, a1, a0, true);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();

    // Pocket (slightly darker so the ball reads against it)
    ctx.beginPath();
    ctx.arc(cx, cy, rNum, a0, a1);
    ctx.arc(cx, cy, rPocket, a1, a0, true);
    ctx.closePath();
    ctx.fillStyle = num === 0 ? '#0b6b3b' : (numRed.includes(num) ? '#9e0c24' : '#0d0f12');
    ctx.fill();

    // Frets
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a0) * rPocket, cy + Math.sin(a0) * rPocket);
    ctx.lineTo(cx + Math.cos(a0) * rOuter, cy + Math.sin(a0) * rOuter);
    ctx.strokeStyle = '#e9d8a6';
    ctx.lineWidth = 7;
    ctx.stroke();

    // Number, upright when read from outside the wheel
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(mid + Math.PI / 2);
    ctx.font = '800 112px "Segoe UI", Roboto, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(0,0,0,.55)';
    const y = -(rNum + (rOuter - rNum) * 0.5);
    ctx.strokeText(String(num), 0, y);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(num), 0, y);
    ctx.restore();
  }

  // Rings
  [[rOuter, 14, '#d4af37'], [rNum, 8, '#e9d8a6'], [rPocket, 12, '#d4af37']].forEach(([r, w, c]) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.stroke();
  });

  // Centre cone
  const grad = ctx.createRadialGradient(cx, cy, 30, cx, cy, rPocket - 6);
  grad.addColorStop(0, '#f6e7a1');
  grad.addColorStop(0.35, '#c99a2e');
  grad.addColorStop(0.85, '#6b3f12');
  grad.addColorStop(1, '#3a1f0a');
  ctx.beginPath();
  ctx.arc(cx, cy, rPocket - 6, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  return canvas;
}

function init3DRouletteWheel() {
  const container = document.getElementById('wheelContainer');
  if (!container) return;
  container.innerHTML = '';

  if (typeof THREE === 'undefined') {
    console.warn('Three.js not loaded, loading dynamically...');
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
    script.onload = () => init3DRouletteWheel();
    document.head.appendChild(script);
    return;
  }

  const width = container.clientWidth || 340;
  const height = container.clientHeight || 340;

  // Scene
  scene = new THREE.Scene();

  // Camera: Angled 3D casino eye view
  camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
  camera.position.set(0, 14, 5.65);
  camera.lookAt(0, 0, 0.25);

  // Renderer
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  // Lights
  const ambientLight = new THREE.AmbientLight(0xfffaed, 0.75);
  scene.add(ambientLight);

  const mainLight = new THREE.DirectionalLight(0xffffff, 0.85);
  mainLight.position.set(6, 14, 8);
  mainLight.castShadow = true;
  scene.add(mainLight);

  const goldGlowLight = new THREE.PointLight(0xffd700, 0.6, 12);
  goldGlowLight.position.set(0, 4, 0);
  scene.add(goldGlowLight);

  // 1. Stationary Outer Bowl Assembly
  bowlGroup = new THREE.Group();

  // Outer polished mahogany wood rim
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x3b1609,
    roughness: 0.35,
    metalness: 0.15
  });
  const woodRim = new THREE.Mesh(new THREE.TorusGeometry(3.95, 0.32, 24, 64), woodMat);
  woodRim.rotation.x = Math.PI / 2;
  woodRim.position.y = 0.55;
  bowlGroup.add(woodRim);

  // Gold bezel rim
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xd4af37,
    metalness: 0.85,
    roughness: 0.2
  });
  const goldBezel = new THREE.Mesh(new THREE.TorusGeometry(3.68, 0.08, 16, 64), goldMat);
  goldBezel.rotation.x = Math.PI / 2;
  goldBezel.position.y = 0.60;
  bowlGroup.add(goldBezel);

  // Ball runway slope (interior wall)
  const runwayMat = new THREE.MeshStandardMaterial({
    color: 0x0a140f,
    roughness: 0.3,
    metalness: 0.2
  });
  const runwayMesh = new THREE.Mesh(new THREE.CylinderGeometry(3.65, 3.12, 0.5, 64, 1, true), runwayMat);
  runwayMesh.position.y = 0.35;
  bowlGroup.add(runwayMesh);

  // 8 Diamond Deflectors (brass studs around the slope)
  const deflectorGeo = new THREE.OctahedronGeometry(0.11);
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI * 2) / 8;
    const deflector = new THREE.Mesh(deflectorGeo, goldMat);
    deflector.position.set(3.38 * Math.cos(angle), 0.34, 3.38 * Math.sin(angle));
    deflector.rotation.y = angle;
    deflector.scale.set(0.7, 1.4, 0.7);
    bowlGroup.add(deflector);
  }

  scene.add(bowlGroup);

  // 2. Rotating Rotor Assembly
  rotorGroup = new THREE.Group();

  // Rotor Cylinder Disc
  const rotorCanvas = generateRotorCanvasTexture();
  const rotorTexture = new THREE.CanvasTexture(rotorCanvas);
  rotorTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();

  const rotorTopMat = new THREE.MeshStandardMaterial({
    map: rotorTexture,
    roughness: 0.4,
    metalness: 0.2
  });
  const rotorSideMat = new THREE.MeshStandardMaterial({
    color: 0xb8860b,
    metalness: 0.8,
    roughness: 0.25
  });

  const rotorMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(3.08, 3.08, 0.35, 64),
    [rotorSideMat, rotorTopMat, rotorSideMat]
  );
  rotorMesh.position.y = 0.05;
  rotorGroup.add(rotorMesh);

  // 3D Brass Center Turret
  const turretBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.25, 0.72, 0.65, 32),
    goldMat
  );
  turretBase.position.y = 0.42;
  rotorGroup.add(turretBase);

  const turretFinial = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 24, 24),
    goldMat
  );
  turretFinial.position.y = 0.82;
  rotorGroup.add(turretFinial);

  // 4 Cross Handles
  const handleBar1 = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.5, 16), goldMat);
  handleBar1.rotation.z = Math.PI / 2;
  handleBar1.position.y = 0.72;
  rotorGroup.add(handleBar1);

  const handleBar2 = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.5, 16), goldMat);
  handleBar2.rotation.x = Math.PI / 2;
  handleBar2.position.y = 0.72;
  rotorGroup.add(handleBar2);

  // Small golden handle knobs
  const knobGeo = new THREE.SphereGeometry(0.08, 16, 16);
  [
    [0.75, 0.72, 0], [-0.75, 0.72, 0],
    [0, 0.72, 0.75], [0, 0.72, -0.75]
  ].forEach(pos => {
    const knob = new THREE.Mesh(knobGeo, goldMat);
    knob.position.set(...pos);
    rotorGroup.add(knob);
  });

  scene.add(rotorGroup);

  // 3. The 3D Ivory Ball
  const ballMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.12,
    metalness: 0.05
  });
  ballMesh = new THREE.Mesh(new THREE.SphereGeometry(0.14, 32, 32), ballMat);
  ballMesh.castShadow = true;

  // Ball contact shadow
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.45
  });
  ballShadowMesh = new THREE.Mesh(new THREE.CircleGeometry(0.11, 16), shadowMat);
  ballShadowMesh.rotation.x = -Math.PI / 2;

  // Initial resting state inside pocket 0
  attachBallToPocket(0);

  is3DReady = true;

  // Resize handler
  window.addEventListener('resize', onWindowResize);

  // Start Render Loop
  if (!animId) {
    animId = requestAnimationFrame(render3DLoop);
  }
}

function onWindowResize() {
  const container = document.getElementById('wheelContainer');
  if (!container || !renderer || !camera) return;
  const w = container.clientWidth || 340;
  const h = container.clientHeight || 340;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
  renderer.setSize(w, h);
}

// Attach the ball firmly inside a specific numbered pocket
const POCKET_R = 3.08 * (660 / 1024); // middle of the pocket ring in the texture

// Scene-space angle (ball at R*cos, R*sin) of a pocket, given the rotor's current rotation.
function pocketWorldAngle(num) {
  const phi = WHEEL_NUMBERS.indexOf(num) * ((2 * Math.PI) / 37) - Math.PI / 2;
  return phi + Math.PI / 2 - rotorGroup.rotation.y;
}

function attachBallToPocket(num) {
  const idx = WHEEL_NUMBERS.indexOf(num);
  if (idx < 0) return;

  // Canvas angle of this pocket in the wheel texture.
  const phi = idx * ((2 * Math.PI) / 37) - Math.PI / 2;
  const rPocket = POCKET_R;

  // Detach from scene if needed and add as child of rotating rotor
  if (ballMesh.parent !== rotorGroup) {
    rotorGroup.add(ballMesh);
    rotorGroup.add(ballShadowMesh);
  }

  // The cylinder cap maps canvas (X, Y) to rotor-local (z, -x), so canvas angle phi
  // sits at x = -sin(phi), z = cos(phi).
  ballMesh.position.set(-rPocket * Math.sin(phi), 0.12, rPocket * Math.cos(phi));
  ballShadowMesh.position.set(-rPocket * Math.sin(phi), 0.04, rPocket * Math.cos(phi));
}

// ---------------------------------------------------------
// 3D ANIMATION LOOP
// ---------------------------------------------------------
function render3DLoop(timestamp) {
  animId = requestAnimationFrame(render3DLoop);

  if (!is3DReady) return;

  // Spin the rotor
  rotorGroup.rotation.y += rotorVelocity;

  if (isBallSpinning) {
    const elapsed = (performance.now() - spinStartTime) / 1000;
    const t = Math.min(elapsed / spinDuration, 1.0);

    // Ball physics over 4 stages:
    if (elapsed < 3.8) {
      // Stage 1: High speed roll on upper outer rim
      ballAngle += ballVelocity;
      ballVelocity *= 0.997;
      ballRadius = 3.55;
      ballY = 0.52;
      ballMesh.position.set(ballRadius * Math.cos(ballAngle), ballY, ballRadius * Math.sin(ballAngle));
    } else if (elapsed < 7.0) {
      // Stage 2: Loses momentum, descends the slope and hits diamonds
      const p = (elapsed - 3.8) / 3.2;
      ballAngle += ballVelocity;
      ballVelocity *= 0.992;
      ballRadius = 3.55 - p * (3.55 - 2.1);
      const baseY = 0.52 - p * (0.52 - 0.16);
      // Deflector bounce perturbation
      const bounce = Math.abs(Math.sin((elapsed - 3.8) * 16)) * 0.09 * (1 - p);
      ballY = baseY + bounce;
      ballMesh.position.set(ballRadius * Math.cos(ballAngle), ballY, ballRadius * Math.sin(ballAngle));
    } else if (elapsed < 8.6) {
      // Stage 3: Reaches pocket ring, rattles across frets
      // Ball rides the pocket ring and settles onto the winning pocket, so the
      // final snap into the rotor lands exactly where it already is.
      const p = (elapsed - 7.0) / 1.6;
      ballRadius = POCKET_R;
      const target = pocketWorldAngle(targetPocketNumber);
      if (settleOffset === null) {
        const TAU = Math.PI * 2;
        settleOffset = (((ballAngle - target) % TAU) + TAU) % TAU; // ball keeps moving the same way
      }
      ballAngle = target + settleOffset * (1 - p) * (1 - p);
      const rattle = Math.abs(Math.sin(p * Math.PI * 6)) * 0.06 * (1 - p);
      ballY = 0.12 + rattle;
      ballMesh.position.set(ballRadius * Math.cos(ballAngle), ballY, ballRadius * Math.sin(ballAngle));
    } else {
      // Stage 4: Sinks and locks directly into target pocket
      isBallSpinning = false;
      attachBallToPocket(targetPocketNumber);

      if (onSpinCompleteCallback) {
        onSpinCompleteCallback();
        onSpinCompleteCallback = null;
      }
    }

    // Shadow follows ball position when in scene
    if (ballMesh.parent === scene) {
      ballShadowMesh.position.set(ballMesh.position.x, 0.04, ballMesh.position.z);
    }
  } else {
    // Idle rotor friction decay
    rotorVelocity = Math.max(0.003, rotorVelocity * 0.996);
  }

  renderer.render(scene, camera);
}

// Trigger the realistic 3D roulette ball launch
function launch3DBall(winningNumber, onFinish) {
  targetPocketNumber = winningNumber;
  onSpinCompleteCallback = onFinish;

  // Detach ball from rotor and place on outer rim
  if (ballMesh.parent !== scene) {
    scene.add(ballMesh);
    scene.add(ballShadowMesh);
  }

  // Spin rotor fast clockwise
  rotorVelocity = 0.085;

  // Launch ball in opposite direction (counter-clockwise) at high speed
  ballVelocity = -0.24;
  ballAngle = Math.random() * Math.PI * 2;
  ballRadius = 3.55;
  ballY = 0.52;

  settleOffset = null;
  spinStartTime = performance.now();
  isBallSpinning = true;
}

// ---------------------------------------------------------
// CHIPS
// ---------------------------------------------------------
function buildChipDeck() {
  const mount = $('chipDeckMount');
  mount.innerHTML = '';
  chipValues.forEach((val) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `chip c-${val}`;
    b.textContent = val;
    b.setAttribute('aria-label', `RM ${val} chip`);
    b.setAttribute('aria-pressed', val === wager ? 'true' : 'false');
    b.addEventListener('click', () => {
      if (isSpinning) return;
      wager = val;
      mount.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', c === b ? 'true' : 'false'));
    });
    mount.append(b);
  });
}

// ---------------------------------------------------------
// CONTROLS
// ---------------------------------------------------------
function setBetMode(mode) {
  betMode = mode;
  $('modeAdd').setAttribute('aria-pressed', mode === 'add' ? 'true' : 'false');
  $('modeRemove').setAttribute('aria-pressed', mode === 'remove' ? 'true' : 'false');
}

function bindControls() {
  $('modeAdd').addEventListener('click', () => setBetMode('add'));
  $('modeRemove').addEventListener('click', () => setBetMode('remove'));
  $('btnClearBets').addEventListener('click', clearCurrentBets);
  $('masterSpinBtn').addEventListener('click', triggerSpin);
  $('btnChangePlayer').addEventListener('click', showPlayerModal);
  $('btnRefill').addEventListener('click', claimBankruptcyBonus);
  $('playerForm').addEventListener('submit', handlePlayerSubmit);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('loginModal').classList.contains('open') && currentPlayer) hidePlayerModal();
  });
}

// ---------------------------------------------------------
// BETTING TABLE
// One set of cells; CSS places them horizontally (desktop) via --r/--c
// or vertically (phones) via --vr/--vc.
// ---------------------------------------------------------
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

function addCell(mount, opts) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'cell ' + opts.cls;
  b.innerHTML = opts.html;
  b.setAttribute('aria-label', opts.label);
  b.dataset.numbers = opts.numbers;
  const pos = opts.pos;
  b.style.setProperty('--r', pos.r);
  b.style.setProperty('--c', pos.c);
  b.style.setProperty('--vr', pos.vr);
  b.style.setProperty('--vc', pos.vc);
  b.addEventListener('click', () => {
    if (isSpinning) return;
    if (betMode === 'remove') removeBet(b, opts.numbers, opts.type, opts.odds);
    else setBet(b, opts.numbers, opts.type, opts.odds);
  });
  b.addEventListener('contextmenu', (e) => { e.preventDefault(); removeBet(b, opts.numbers, opts.type, opts.odds); });
  mount.append(b);
  return b;
}

function buildBettingBoard() {
  const mount = $('boardCanvas');
  mount.innerHTML = '';

  addCell(mount, {
    cls: 'zero', html: '0', label: 'Bet on 0, pays 35 to 1', numbers: '0', type: 'straight', odds: 35,
    pos: { r: '1 / 4', c: '1', vr: '1', vc: '3 / 6' }
  });

  for (let n = 1; n <= 36; n++) {
    const k = Math.ceil(n / 3);           // 1..12 (which group of three)
    const m = (n - 1) % 3;                // 0,1,2 (1st, 2nd, 3rd of the group)
    addCell(mount, {
      cls: 'num ' + colorOf(n), html: `<span class="disc">${n}</span>`,
      label: `Bet on ${n} ${colorName(n)}, pays 35 to 1`, numbers: String(n), type: 'straight', odds: 35,
      pos: { r: String(3 - m), c: String(k + 1), vr: String(k + 1), vc: String(3 + m) }
    });
  }

  // Columns (2 to 1): m = 0 -> 1,4,7..; m = 1 -> 2,5,8..; m = 2 -> 3,6,9..
  for (let m = 0; m < 3; m++) {
    const nums = range(0, 11).map(i => i * 3 + m + 1);
    addCell(mount, {
      cls: 'outside', html: '<span>2:1</span>',
      label: `Column bet ${nums[0]} to ${nums[11]}, pays 2 to 1`, numbers: nums.join(','), type: 'column', odds: 2,
      pos: { r: String(3 - m), c: '14', vr: '14', vc: String(3 + m) }
    });
  }

  // Dozens
  ['1st 12', '2nd 12', '3rd 12'].forEach((label, d) => {
    const nums = range(d * 12 + 1, d * 12 + 12);
    addCell(mount, {
      cls: 'outside vertical', html: `<span>${label}</span>`,
      label: `${label}: ${nums[0]} to ${nums[11]}, pays 2 to 1`, numbers: nums.join(','), type: 'dozen', odds: 2,
      pos: { r: '4', c: `${2 + d * 4} / span 4`, vr: `${2 + d * 4} / span 4`, vc: '2' }
    });
  });

  // Even-money bets
  const evens = [
    { html: '<span>1–18</span>', label: 'Low, 1 to 18', nums: range(1, 18) },
    { html: '<span>Even</span>', label: 'Even', nums: range(1, 36).filter(n => n % 2 === 0) },
    { html: '<span class="swatch red"></span>', label: 'Red', nums: numRed },
    { html: '<span class="swatch black"></span>', label: 'Black', nums: range(1, 36).filter(n => !numRed.includes(n)) },
    { html: '<span>Odd</span>', label: 'Odd', nums: range(1, 36).filter(n => n % 2 === 1) },
    { html: '<span>19–36</span>', label: 'High, 19 to 36', nums: range(19, 36) }
  ];
  evens.forEach((ev, i) => {
    addCell(mount, {
      cls: 'outside vertical', html: ev.html, label: `${ev.label}, pays 1 to 1`, numbers: ev.nums.join(','), type: 'even', odds: 1,
      pos: { r: '5', c: `${2 + i * 2} / span 2`, vr: `${2 + i * 2} / span 2`, vc: '1' }
    });
  });
}

// ---------------------------------------------------------
// PLACING AND REMOVING BETS
// ---------------------------------------------------------
function recomputeNumbersBet() {
  numbersBet = [];
  bet.forEach(b => b.numbers.split(',').map(Number).forEach(n => { if (!numbersBet.includes(n)) numbersBet.push(n); }));
}

function renderChipOn(el, amt) {
  let c = el.querySelector('.bet-chip');
  if (amt <= 0) { if (c) c.remove(); return; }
  if (!c) { c = document.createElement('span'); c.className = 'bet-chip'; el.append(c); }
  c.textContent = amt;
}

function setBet(el, numbers, type, odds) {
  if (isSpinning) return;
  if (bankValue <= 0) { showBankruptModal(); return; }
  const amt = Math.min(wager, bankValue);

  bankValue -= amt;
  currentBet += amt;

  let entry = bet.find(b => b.numbers === numbers && b.type === type);
  if (entry) entry.amt += amt;
  else { entry = { amt, type, odds, numbers, el }; bet.push(entry); }
  recomputeNumbersBet();
  renderChipOn(el, entry.amt);
  updateBalances();
}

function removeBet(el, numbers, type) {
  if (isSpinning) return;
  const i = bet.findIndex(b => b.numbers === numbers && b.type === type);
  if (i < 0) return;
  const take = Math.min(wager, bet[i].amt);
  bet[i].amt -= take;
  bankValue += take;
  currentBet -= take;
  renderChipOn(el, bet[i].amt);
  if (bet[i].amt <= 0) bet.splice(i, 1);
  recomputeNumbersBet();
  updateBalances();
}

function clearCurrentBets() {
  if (isSpinning || currentBet === 0) return;
  bankValue += currentBet;
  currentBet = 0;
  bet = [];
  numbersBet = [];
  document.querySelectorAll('.bet-chip').forEach(c => c.remove());
  updateBalances();
}

// ---------------------------------------------------------
// SPIN
// ---------------------------------------------------------
function triggerSpin() {
  if (isSpinning || currentBet <= 0) return;

  isSpinning = true;
  setBoardEnabled(false);
  document.querySelectorAll('.cell.is-winner').forEach(c => c.classList.remove('is-winner'));
  updateBalances();
  const status = $('wheelStatus');
  status.className = 'status spinning';
  status.textContent = 'No more bets';

  // On a phone the wheel is above the table: bring it into view for the spin.
  if (window.matchMedia('(max-width: 900px)').matches) {
    $('wheelPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const winningSpin = Math.floor(Math.random() * 37);
  const staked = currentBet;

  launch3DBall(winningSpin, function () {
    let returned = 0;
    bet.forEach(b => {
      if (b.numbers.split(',').map(Number).includes(winningSpin)) returned += b.amt * (b.odds + 1);
    });
    bankValue += returned;

    // Highlight the winning number on the table
    document.querySelectorAll('#boardCanvas .cell.num, #boardCanvas .cell.zero').forEach(c => {
      if (c.dataset.numbers === String(winningSpin)) c.classList.add('is-winner');
    });

    showRoundResult(winningSpin, returned, staked);
    addNumberToHistory(winningSpin);

    currentBet = 0;
    bet = [];
    numbersBet = [];
    document.querySelectorAll('.bet-chip').forEach(c => c.remove());
    isSpinning = false;
    setBoardEnabled(true);
    updateBalances();
    syncBalanceToDB(bankValue);

    status.className = 'status';
    status.textContent = 'Place your bets';

    if (bankValue <= 0) setTimeout(showBankruptModal, 1500);
  });
}

// ---------------------------------------------------------
// RESULT + HISTORY
// ---------------------------------------------------------
function numBadge(n) {
  return `<div class="last-num ${colorOf(n)}">${n}</div>`;
}

function addNumberToHistory(num) {
  const strip = $('historyStrip');
  const empty = strip.querySelector('.history-empty');
  if (empty) empty.remove();
  const item = document.createElement('div');
  item.className = `history-item ${colorOf(num)}`;
  item.textContent = num;
  item.title = `${num} ${colorName(num)}`;
  strip.prepend(item);
  while (strip.children.length > 30) strip.lastChild.remove();
}

let toastTimer = null;
function showRoundResult(n, returned, staked) {
  const net = returned - staked;
  const title = returned > 0 ? `You win ${formatRM(returned)}` : 'No win this round';
  const sub = returned > 0
    ? `${n} ${colorName(n)} · staked ${formatRM(staked)}, ${net >= 0 ? 'net +' + formatRM(net) : 'net −' + formatRM(-net)}`
    : `${n} ${colorName(n)} · lost ${formatRM(staked)}`;

  const last = $('lastNum');
  last.className = `last-num ${colorOf(n)}`;
  last.textContent = n;
  $('lastText').innerHTML = returned > 0
    ? `<strong>${n} ${colorName(n)}</strong><br><span class="win">Won ${formatRM(returned)}</span> on ${formatRM(staked)} staked`
    : `<strong>${n} ${colorName(n)}</strong><br>Lost ${formatRM(staked)}`;

  const t = $('resultToast');
  t.className = 'result-toast' + (returned > 0 ? ' win' : '');
  t.innerHTML = `${numBadge(n)}<div><div class="rt-title">${title}</div><div class="rt-sub">${sub}</div></div>`;
  requestAnimationFrame(() => t.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 4000);
}

// ---------------------------------------------------------
// MODALS
// ---------------------------------------------------------
let lastFocus = null;
function openModal(id, focusSel) {
  lastFocus = document.activeElement;
  const m = $(id);
  m.classList.add('open');
  const f = m.querySelector(focusSel || 'button, input');
  if (f) setTimeout(() => f.focus(), 30);
}
function closeModal(id) {
  $(id).classList.remove('open');
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}

function showBankruptModal() { openModal('bankruptModal', '#btnRefill'); }

function claimBankruptcyBonus() {
  bankValue = 100;
  closeModal('bankruptModal');
  updateBalances();
  syncBalanceToDB(bankValue);
}

function showPlayerModal() {
  $('modalStatus').textContent = '';
  $('playerNameInput').value = currentPlayer && currentPlayer.name ? currentPlayer.name : '';
  openModal('loginModal', '#playerNameInput');
}
function hidePlayerModal() { closeModal('loginModal'); }

// ---------------------------------------------------------
// PLAYER + SAVING
// ---------------------------------------------------------
function setPlayerSession(player) {
  currentPlayer = player;
  try { localStorage.setItem('roulette_player', JSON.stringify(player)); } catch (e) {}
  bankValue = Number(player.balance != null ? player.balance : 100);
  $('hudPlayerName').textContent = player.name || 'Player';
  updateBalances();
  if ($('loginModal').classList.contains('open')) hidePlayerModal();
}

async function syncBalanceToDB(newBal) {
  if (!currentPlayer) return;
  currentPlayer.balance = newBal;
  try { localStorage.setItem('roulette_player', JSON.stringify(currentPlayer)); } catch (e) {}
  if (!currentPlayer.id) return; // offline player: kept on this device only
  try {
    await fetch('/api/game/roulette', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: currentPlayer.id, balance: newBal })
    });
  } catch (e) { /* retried on the next spin */ }
}

async function handlePlayerSubmit(e) {
  e.preventDefault();
  const statusEl = $('modalStatus');
  const btn = $('btnSubmitPlayer');
  const name = ($('playerNameInput').value || '').trim();
  if (name.length < 2) { statusEl.className = 'modal-status'; statusEl.textContent = 'Use at least 2 characters.'; return; }
  if (isSpinning) return;
  if (currentBet > 0) clearCurrentBets();

  btn.disabled = true;
  btn.textContent = 'Loading…';
  statusEl.className = 'modal-status';
  statusEl.textContent = '';

  try {
    const res = await fetch('/api/game/roulette', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    });
    const data = await res.json();
    if (!data.ok || !data.player) throw new Error(data.error || 'Could not load that player');
    setPlayerSession(data.player);
  } catch (err) {
    // Server unreachable: play locally. No id, so nothing is written to the server.
    statusEl.textContent = `Could not reach the server (${err.message}). Playing offline on this device.`;
    setTimeout(() => setPlayerSession({ id: null, name, balance: 100 }), 1200);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Start playing';
  }
}

(async function initPlayerOnLoad() {
  initGame();

  let localData = null;
  try { localData = JSON.parse(localStorage.getItem('roulette_player')); } catch (e) {}

  try {
    const url = (localData && localData.name)
      ? '/api/game/roulette?name=' + encodeURIComponent(localData.name)
      : '/api/game/roulette';
    const res = await fetch(url);
    const data = await res.json();
    if (data.ok && data.player) { setPlayerSession(data.player); return; }
  } catch (err) { /* fall through */ }

  if (localData && localData.name) setPlayerSession(localData);
  else showPlayerModal();
})();
