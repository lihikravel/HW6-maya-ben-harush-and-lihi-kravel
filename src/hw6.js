import {OrbitControls} from './OrbitControls.js' // camera control module

// create the 3D world
const scene = new THREE.Scene();
// perspective camera: fov, aspect ratio, near clip, far clip
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);

// WebGL renderer draws the scene to the screen
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true; // turn on shadows
renderer.shadowMap.type = THREE.PCFSoftShadowMap; // soft shadow edges
document.body.appendChild(renderer.domElement);
// keep canvas behind the HTML UI panels
renderer.domElement.style.position = 'fixed';
renderer.domElement.style.top = '0';
renderer.domElement.style.left = '0';
renderer.domElement.style.zIndex = '0';
scene.background = new THREE.Color(0x1a1a2e); // dark blue background

// floor under the bowling alley
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(120, 120),
  new THREE.MeshPhongMaterial({ color: 0x2d2d44 })
);
ground.rotation.x = -Math.PI / 2; // lay flat on xz plane
ground.position.set(0, -0.25, -25);
ground.receiveShadow = true;
scene.add(ground);

// soft light on all objects
const ambientLight = new THREE.AmbientLight(0xffffff, 0.45);
scene.add(ambientLight);

// main sun-like light that casts shadows
const directionalLight = new THREE.DirectionalLight(0xffffff, 0.85);
directionalLight.position.set(8, 25, 15);
directionalLight.castShadow = true;
directionalLight.shadow.mapSize.width = 2048; // shadow quality
directionalLight.shadow.mapSize.height = 2048;
directionalLight.shadow.camera.near = 0.5;
directionalLight.shadow.camera.far = 120;
directionalLight.shadow.camera.left = -25;
directionalLight.shadow.camera.right = 25;
directionalLight.shadow.camera.top = 25;
directionalLight.shadow.camera.bottom = -25;
scene.add(directionalLight);

// helper: convert degrees to radians
function degrees_to_radians(degrees) {
  return degrees * (Math.PI / 180);
}

// --- lane size constants (from HW05 assignment) ---
const LANE_WIDTH = 3.5;        // lane is 3.5 units wide
const LANE_LENGTH = 60;          // lane is 60 units long
const APPROACH_LENGTH = 15;      // approach area behind foul line
const LANE_SURFACE_Y = 0.1;      // top height of lane surface
const GUTTER_RADIUS = 0.42;      // gutter channel radius
const BALL_RADIUS = 0.45;        // bowling ball radius
const PIN_RADIUS = 0.28;         // pin collision radius
const BALL_APPROACH_Z = 10;      // ball start z on approach area

// exact pin positions from assignment (foul line at z=0, pins at negative z)
const PIN_POSITIONS = [
  { x: 0.0, z: -57.000 }, // pin 1 head pin
  { x: -0.5, z: -57.866 },
  { x: 0.5, z: -57.866 },
  { x: -1.0, z: -58.732 },
  { x: 0.0, z: -58.732 },
  { x: 1.0, z: -58.732 },
  { x: -1.5, z: -59.598 },
  { x: -0.5, z: -59.598 },
  { x: 0.5, z: -59.598 },
  { x: 1.5, z: -59.598 },
];

const BALL_CENTER = new THREE.Vector3(0, LANE_SURFACE_Y + BALL_RADIUS, BALL_APPROACH_Z);
const SCENE_CENTER_Z = -3; // used for overhead camera

// camera field of view per game phase
const DEFAULT_FOV = 75;
const BOWLER_AIM_FOV = 68;  // wide view while aiming (bowler preset)
const AIM_FOV = 44;         // zoomed view for aim camera
const ROLL_FOV = 38;        // follow camera while ball rolls

// fixed camera positions for preset buttons
const CAMERA_PRESETS = {
  bowler:   { position: [0, 5, 12],           target: [0, 0, -25] }, // general view
  overhead: { position: [0, 90, SCENE_CENTER_Z], target: [0, 0, SCENE_CENTER_Z] },
  pins:     { position: [0, 3.5, -50],        target: [0, 1.2, -58.5] },
  side:     { position: [20, 7, -22],         target: [0, 0, -25] },
  wide:     { position: [0, 30, 34],          target: [0, 0, -5] },
};

// bowler camera moves a little when player aims left/right
function getBowlerAimCameraPreset() {
  const aimX = gameState.aimX;
  return {
    position: [aimX * 0.35, 5, 12],
    target: [aimX * 0.2, 0, -25],
  };
}

// low aim camera behind the ball looking down the lane at pins
function getAimCameraPreset() {
  const aimX = gameState.aimX;
  const ballY = ballMesh ? ballMesh.position.y : LANE_SURFACE_Y + BALL_RADIUS;
  const ballZ = ballMesh ? ballMesh.position.z : BALL_APPROACH_Z;
  return {
    position: [aimX, LANE_SURFACE_Y + 1.35, ballZ + 5.5], // behind ball
    target: [aimX * 0.08, 1.25, -52],                     // look toward pins
  };
}

// --- physics and game constants ---
const MAX_AIM_X = LANE_WIDTH / 2 - BALL_RADIUS - 0.05; // max left/right aim
const MAX_SPEED = 34;          // ball speed at 100% power
const MIN_SPEED = 22;          // ball speed at 0% power
const FRICTION = 0.22;         // slows ball over time
const HOOK_STRENGTH = 4.0;     // sideways curve from spin input
const PIN_HIT_RADIUS = BALL_RADIUS + PIN_RADIUS + 0.12; // ball hits pin
const PIN_CHAIN_RADIUS = 0.9;  // falling pin can hit neighbor
const RESOLVE_WAIT = 1.2;    // seconds to wait after roll ends

let cameraTransition = null;   // smooth camera move between presets
let activeCameraPreset = 'bowler';
let ballMesh = null;           // reference to the bowling ball mesh
const pins = [];               // array of all pin objects with game data
const clock = new THREE.Clock(); // used to get deltaTime each frame

// --- simple sound effects (Web Audio API, no external files) ---
let audioCtx = null;

function ensureAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
}

function playTone(freq, duration, type = 'sine', volume = 0.08) {
  ensureAudio();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + duration);
}

function playPinHitSound() {
  playTone(140 + Math.random() * 90, 0.07, 'square', 0.05);
}

function playRollSound() {
  playTone(55, 0.25, 'sawtooth', 0.04);
}

function playStrikeSound() {
  playTone(330, 0.12, 'square', 0.07);
  setTimeout(() => playTone(440, 0.15, 'square', 0.06), 100);
  setTimeout(() => playTone(550, 0.2, 'square', 0.05), 200);
}

function playGutterSound() {
  playTone(90, 0.3, 'triangle', 0.05);
}

// ball movement data updated every frame while rolling
const ballState = {
  velocity: new THREE.Vector3(), // current speed direction
  inGutter: false,               // true if ball left the lane
  gutterDrop: 0,                 // timer for gutter fall animation
};

// main game state machine
const gameState = {
  phase: 'aiming',       // aiming | power | rolling | resolving | gameover
  frame: 0,              // current frame 0-9
  rollInFrame: 0,        // 0=first roll, 1=second, 2=third (10th frame only)
  rolls: [],             // flat list of pin counts per roll
  aimX: 0,               // ball x position while aiming
  aimAngle: 0,           // launch angle left/right
  spin: 0,               // hook amount from up/down arrows
  power: 0,              // locked power value 0-1
  powerSweep: 0,         // current moving power meter value
  powerDirection: 1,     // 1 = meter goes up, -1 = meter goes down
  gutterBall: false,     // true if this roll went in gutter
  resolveTimer: 0,
  pinsAtRollStart: 10,   // standing pins when roll began
  pinsHitThisRoll: [],   // pin numbers hit this roll (for UI feedback)
};

function createWoodTexture(repeatX, repeatY, baseRgb, grainRgb, plankCount = 6) {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const plankWidth = size / plankCount;
  for (let p = 0; p < plankCount; p++) {
    const shade = 0.88 + Math.random() * 0.14;
    const r = Math.min(255, baseRgb[0] * shade);
    const g = Math.min(255, baseRgb[1] * shade);
    const b = Math.min(255, baseRgb[2] * shade);
    ctx.fillStyle = `rgb(${r | 0}, ${g | 0}, ${b | 0})`;
    ctx.fillRect(p * plankWidth, 0, plankWidth, size);

    if (p > 0) {
      ctx.fillStyle = `rgba(${grainRgb.join(',')}, 0.55)`;
      ctx.fillRect(p * plankWidth - 1, 0, 2, size);
    }
  }

  for (let p = 0; p < plankCount; p++) {
    const px = p * plankWidth;
    for (let i = 0; i < 35; i++) {
      const x = px + Math.random() * plankWidth;
      const w = 0.5 + Math.random() * 1.5;
      const alpha = 0.04 + Math.random() * 0.1;
      ctx.fillStyle = `rgba(${grainRgb.join(',')}, ${alpha})`;
      ctx.fillRect(x, 0, w, size);
    }

    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.strokeStyle = `rgba(${grainRgb.join(',')}, ${0.1 + Math.random() * 0.12})`;
      ctx.lineWidth = 0.6 + Math.random() * 1.2;
      let y = Math.random() * size;
      ctx.moveTo(px + 2, y);
      for (let x = px + 2; x < px + plankWidth - 2; x += 5) {
        y += (Math.random() - 0.5) * 4;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  for (let i = 0; i < 8; i++) {
    const kx = Math.random() * size;
    const ky = Math.random() * size;
    const grad = ctx.createRadialGradient(kx, ky, 0, kx, ky, 22);
    grad.addColorStop(0, `rgba(${grainRgb.join(',')}, 0.35)`);
    grad.addColorStop(0.5, `rgba(${grainRgb.join(',')}, 0.12)`);
    grad.addColorStop(1, `rgba(${grainRgb.join(',')}, 0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(kx - 22, ky - 22, 44, 44);
  }

  for (let i = 0; i < 6; i++) {
    const y = Math.random() * size;
    const grad = ctx.createLinearGradient(0, y - 8, 0, y + 8);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.08)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y - 8, size, 16);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return texture;
}

function createWoodMaterial(repeatX, repeatY, baseRgb, grainRgb, shininess, plankCount = 6) {
  const map = createWoodTexture(repeatX, repeatY, baseRgb, grainRgb, plankCount);
  return new THREE.MeshPhongMaterial({
    map,
    color: 0xffffff,
    shininess,
    specular: 0x555555,
  });
}

function addShadow(mesh) {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createMarking(width, depth, color, x, z) {
  const marking = new THREE.Mesh(
    new THREE.BoxGeometry(width, 0.02, depth),
    new THREE.MeshBasicMaterial({ color })
  );
  marking.position.set(x, LANE_SURFACE_Y + 0.11, z);
  marking.receiveShadow = true;
  scene.add(marking);
  return marking;
}

function addQuadStrip(positions, indices, profile, length) {
  const base = positions.length / 3;
  const rings = [
    profile.map(([x, y]) => [x, y, -length / 2]),
    profile.map(([x, y]) => [x, y, length / 2]),
  ];
  rings.forEach((ring) => ring.forEach(([x, y, z]) => positions.push(x, y, z)));
  const row = profile.length;
  for (let i = 0; i < row - 1; i++) {
    const a = base + i;
    const b = base + i + 1;
    const c = base + row + i;
    const d = base + row + i + 1;
    indices.push(a, c, b, b, c, d);
  }
}

function createOpenGutterChannel(length, radius, segments) {
  const positions = [];
  const indices = [];

  const floorProfile = [];
  for (let i = 0; i <= segments; i++) {
    const angle = Math.PI * (i / segments);
    floorProfile.push([radius * Math.cos(angle), -radius * Math.sin(angle)]);
  }
  addQuadStrip(positions, indices, floorProfile, length);

  const innerProfile = [[radius, 0], [radius, -radius * 0.22]];
  addQuadStrip(positions, indices, innerProfile, length);

  const outerProfile = [[-radius, 0], [-radius, -radius * 0.92]];
  addQuadStrip(positions, indices, outerProfile, length);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createDeepSemicircleGutter(side) {
  const gutterLength = LANE_LENGTH + APPROACH_LENGTH;
  const centerZ = (APPROACH_LENGTH - LANE_LENGTH) / 2;
  const gutterMaterial = new THREE.MeshPhongMaterial({
    color: 0xeeeeee,
    shininess: 35,
    specular: 0x1a1a1a,
    side: THREE.DoubleSide,
  });
  const gutterX = side * (LANE_WIDTH / 2 + GUTTER_RADIUS - 0.1);

  const trough = new THREE.Mesh(
    createOpenGutterChannel(gutterLength, GUTTER_RADIUS, 36),
    gutterMaterial
  );
  trough.scale.x = side;
  trough.position.set(gutterX, LANE_SURFACE_Y, centerZ);
  trough.receiveShadow = true;
  scene.add(trough);

  const laneLip = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.04, gutterLength),
    new THREE.MeshPhongMaterial({ color: 0x4a3728, shininess: 40 })
  );
  laneLip.position.set(
    side * (LANE_WIDTH / 2 + 0.025),
    LANE_SURFACE_Y + 0.02,
    centerZ
  );
  laneLip.castShadow = true;
  scene.add(laneLip);
}

// --- build lane, markings, gutters (static scene) ---
function createBowlingLane() {
  const laneMaterial = createWoodMaterial(1.5, 18, [218, 178, 128], [85, 50, 22], 160, 8);
  const approachMaterial = createWoodMaterial(1.5, 5, [190, 158, 108], [72, 44, 20], 60, 5);
  const pinDeckMaterial = new THREE.MeshPhongMaterial({ color: 0xc8a87a, shininess: 40 });

  // approach area is behind the foul line (positive z)
  const approach = new THREE.Mesh(
    new THREE.BoxGeometry(LANE_WIDTH, 0.2, APPROACH_LENGTH),
    approachMaterial
  );
  approach.position.set(0, 0, APPROACH_LENGTH / 2);
  addShadow(approach);
  scene.add(approach);

  // main lane from foul line to pin end (negative z)
  const lane = new THREE.Mesh(
    new THREE.BoxGeometry(LANE_WIDTH, 0.2, LANE_LENGTH),
    laneMaterial
  );
  lane.position.set(0, 0, -LANE_LENGTH / 2);
  addShadow(lane);
  scene.add(lane);

  // flat area behind the pins
  const pinDeck = new THREE.Mesh(
    new THREE.BoxGeometry(LANE_WIDTH + 0.4, 0.22, 2.5),
    pinDeckMaterial
  );
  pinDeck.position.set(0, 0.01, -61.25);
  addShadow(pinDeck);
  scene.add(pinDeck);

  createDeepSemicircleGutter(-1); // left gutter
  createDeepSemicircleGutter(1);  // right gutter

  createMarking(LANE_WIDTH, 0.08, 0xCC0000, 0, 0); // red foul line at z=0

  // lane oil pattern (center is more oiled = more hook)
  const oilStrip = new THREE.Mesh(
    new THREE.BoxGeometry(1.8, 0.021, LANE_LENGTH),
    new THREE.MeshPhongMaterial({
      color: 0x9a8a60,
      transparent: true,
      opacity: 0.32,
      shininess: 140,
      specular: 0x888866,
    })
  );
  oilStrip.position.set(0, LANE_SURFACE_Y + 0.12, -LANE_LENGTH / 2);
  oilStrip.receiveShadow = true;
  scene.add(oilStrip);

  const dotRadius = 0.12;
  const dotGeometry = new THREE.CylinderGeometry(dotRadius, dotRadius, 0.03, 16);
  const dotMaterial = new THREE.MeshBasicMaterial({ color: 0x333333 });
  [4, 8].forEach((z) => {
    [-0.7, 0, 0.7].forEach((x) => {
      const dot = new THREE.Mesh(dotGeometry, dotMaterial);
      dot.position.set(x, LANE_SURFACE_Y + 0.11, z);
      scene.add(dot);
    });
  });

  const arrowZ = -15;
  [-1.2, -0.6, 0, 0.6, 1.2].forEach((x) => {
    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(0, 0.35);
    arrowShape.lineTo(-0.2, 0);
    arrowShape.lineTo(0.2, 0);
    arrowShape.lineTo(0, 0.35);
    const arrow = new THREE.Mesh(
      new THREE.ShapeGeometry(arrowShape),
      new THREE.MeshBasicMaterial({ color: 0x222222 })
    );
    arrow.rotation.x = -Math.PI / 2;
    arrow.position.set(x, LANE_SURFACE_Y + 0.11, arrowZ);
    scene.add(arrow);
  });
}

// create one bowling pin and store game data for collisions
function createBowlingPin(x, z) {
  const pinGroup = new THREE.Group();

  // pin shape profile for LatheGeometry (wide base, narrow neck, round top)
  const profile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.20, 0),
    new THREE.Vector2(0.38, 0.04),
    new THREE.Vector2(0.50, 0.18),
    new THREE.Vector2(0.52, 0.32),
    new THREE.Vector2(0.46, 0.48),
    new THREE.Vector2(0.30, 0.62),
    new THREE.Vector2(0.18, 0.74),
    new THREE.Vector2(0.12, 0.82),
    new THREE.Vector2(0.11, 0.90),
    new THREE.Vector2(0.14, 0.98),
    new THREE.Vector2(0.19, 1.06),
    new THREE.Vector2(0.19, 1.12),
    new THREE.Vector2(0.13, 1.19),
    new THREE.Vector2(0.07, 1.23),
    new THREE.Vector2(0, 1.25),
  ];

  const pinBody = new THREE.Mesh(
    new THREE.LatheGeometry(profile, 32),
    new THREE.MeshPhongMaterial({
      color: 0xFAFAFA,
      shininess: 70,
      specular: 0xaaaaaa,
      emissive: 0x000000,
    })
  );
  pinBody.castShadow = true;
  pinBody.receiveShadow = true;
  pinGroup.add(pinBody);

  const stripe = new THREE.Mesh(
    new THREE.TorusGeometry(0.125, 0.025, 8, 24),
    new THREE.MeshPhongMaterial({ color: 0xCC0000, shininess: 40 })
  );
  stripe.rotation.x = Math.PI / 2;
  stripe.position.y = 0.86;
  stripe.castShadow = true;
  pinGroup.add(stripe);

  pinGroup.position.set(x, LANE_SURFACE_Y, z);

  // pin object used by collision and scoring logic
  const pinData = {
    group: pinGroup,       // 3D group to rotate when pin falls
    bodyMesh: pinBody,     // used for red flash on hit
    number: pins.length + 1, // pin number 1-10
    x,                     // original x (for reset)
    z,                     // original z (for reset)
    standing: true,        // false after pin is knocked down
    falling: false,        // true while topple animation plays
    fallProgress: 0,       // 0 to 1 animation progress
    fallAxis: new THREE.Vector3(1, 0, 0), // axis to rotate around
    hitFlash: 0,           // red flash timer on hit
  };

  scene.add(pinGroup);
  pins.push(pinData); // save in global pins array
  return pinData;
}

// create all 10 pins in triangle formation
function createBowlingPins() {
  PIN_POSITIONS.forEach((pos) => createBowlingPin(pos.x, pos.z));
}

// oil is stronger in the center of the lane (house oil pattern)
function getOilHookMultiplier(ballX) {
  const edgeRatio = Math.abs(ballX) / (LANE_WIDTH / 2);
  return 1.0 - edgeRatio * 0.65;
}

// create bowling ball with 3 finger holes
function createBowlingBall() {
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(BALL_RADIUS, 32, 32),
    new THREE.MeshPhongMaterial({
      color: 0x1a1a6e,
      shininess: 120,
      specular: 0x4444aa,
    })
  );
  ball.castShadow = true;
  ball.receiveShadow = true;

  const holeMaterial = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const holeRadius = 0.068;
  const holeDepth = 0.16;
  const yAxis = new THREE.Vector3(0, 1, 0);

  // two finger holes on top + one thumb hole below
  [
    new THREE.Vector3(0.24, 0.36, 0.82),
    new THREE.Vector3(-0.24, 0.36, 0.82),
    new THREE.Vector3(0, 0.10, 0.97),
  ].forEach((dir) => {
    dir.normalize(); // direction from ball center to hole
    const hole = new THREE.Mesh(
      new THREE.CylinderGeometry(holeRadius, holeRadius, holeDepth, 16),
      holeMaterial
    );
    const inward = dir.clone().negate();
    hole.position.copy(dir).multiplyScalar(BALL_RADIUS - holeDepth / 2); // sink into surface
    hole.quaternion.setFromUnitVectors(yAxis, inward); // point hole inward
    hole.renderOrder = 1;
    ball.add(hole);
  });

  ball.position.copy(BALL_CENTER);
  scene.add(ball);
  return ball;
}

function createBallReturn() {
  const trackX = 5.0;
  const trackStartZ = 13;
  const trackEndZ = -59;
  const trackLength = trackStartZ - trackEndZ;
  const trackCenterZ = (trackStartZ + trackEndZ) / 2;
  const metalMat = new THREE.MeshPhongMaterial({ color: 0x6a6a75, shininess: 70, specular: 0x999999 });
  const darkMetalMat = new THREE.MeshPhongMaterial({ color: 0x3a3a45, shininess: 45 });
  const trackBedMat = new THREE.MeshPhongMaterial({ color: 0x1e1e1e, shininess: 15 });

  const trackBed = new THREE.Mesh(
    createOpenGutterChannel(trackLength, 0.38, 16),
    trackBedMat
  );
  trackBed.position.set(trackX, LANE_SURFACE_Y - 0.18, trackCenterZ);
  trackBed.receiveShadow = true;
  scene.add(trackBed);

  [-0.38, 0.38].forEach((offset) => {
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 0.22, trackLength),
      metalMat
    );
    rail.position.set(trackX + offset, LANE_SURFACE_Y - 0.02, trackCenterZ);
    rail.castShadow = true;
    scene.add(rail);
  });

  const cover = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.06, trackLength * 0.85),
    darkMetalMat
  );
  cover.position.set(trackX, LANE_SURFACE_Y + 0.12, trackCenterZ - 2);
  cover.castShadow = true;
  scene.add(cover);

  const liftHousing = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 2.0, 1.8),
    metalMat
  );
  liftHousing.position.set(trackX, 0.85, -60.5);
  liftHousing.castShadow = true;
  liftHousing.receiveShadow = true;
  scene.add(liftHousing);

  const liftBelt = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 1.4, 0.15),
    new THREE.MeshPhongMaterial({ color: 0x222222, shininess: 5 })
  );
  liftBelt.position.set(trackX, 0.9, -60.2);
  scene.add(liftBelt);

  const pinEndTray = new THREE.Mesh(
    new THREE.BoxGeometry(0.8, 0.08, 1.2),
    darkMetalMat
  );
  pinEndTray.rotation.x = -0.35;
  pinEndTray.position.set(trackX, LANE_SURFACE_Y - 0.3, -58.5);
  pinEndTray.receiveShadow = true;
  scene.add(pinEndTray);

  const rackGroup = new THREE.Group();
  const rackBase = new THREE.Mesh(
    new THREE.BoxGeometry(2.0, 0.35, 2.8),
    darkMetalMat
  );
  rackBase.position.set(0, 0.18, 0);
  rackBase.castShadow = true;
  rackBase.receiveShadow = true;
  rackGroup.add(rackBase);

  const rackBack = new THREE.Mesh(
    new THREE.BoxGeometry(2.0, 0.6, 0.15),
    metalMat
  );
  rackBack.position.set(0, 0.55, 1.2);
  rackBack.castShadow = true;
  rackGroup.add(rackBack);

  const rackBallColors = [0x1a1a6e, 0x6e1a1a, 0x1a6e2a];
  rackBallColors.forEach((color, i) => {
    const rackBall = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 20, 20),
      new THREE.MeshPhongMaterial({ color, shininess: 100, specular: 0x444444 })
    );
    rackBall.position.set(-0.55 + i * 0.55, 0.52, -0.3 + i * 0.25);
    rackBall.castShadow = true;
    rackGroup.add(rackBall);
  });

  rackGroup.position.set(trackX, 0, 11.5);
  scene.add(rackGroup);
}

function createSeatingArea() {
  const seatingZ = 24;
  const carpetMaterial = new THREE.MeshPhongMaterial({ color: 0x4a3060, shininess: 8 });
  const woodMaterial = new THREE.MeshPhongMaterial({ color: 0x5c3d2e, shininess: 35 });
  const cushionMaterial = new THREE.MeshPhongMaterial({ color: 0x2c4a6e, shininess: 15 });

  const carpet = new THREE.Mesh(
    new THREE.BoxGeometry(14, 0.08, 10),
    carpetMaterial
  );
  carpet.position.set(0, -0.04, seatingZ);
  carpet.receiveShadow = true;
  scene.add(carpet);

  const bench = new THREE.Group();
  const seat = new THREE.Mesh(new THREE.BoxGeometry(10, 0.25, 1.2), cushionMaterial);
  seat.position.set(0, 0.45, 0);
  seat.castShadow = true;
  seat.receiveShadow = true;
  bench.add(seat);

  const backrest = new THREE.Mesh(new THREE.BoxGeometry(10, 0.8, 0.2), cushionMaterial);
  backrest.position.set(0, 0.9, 0.55);
  backrest.castShadow = true;
  bench.add(backrest);

  [-4.2, 4.2].forEach((x) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.45, 0.2), woodMaterial);
    leg.position.set(x, 0.225, 0);
    leg.castShadow = true;
    bench.add(leg);
  });

  bench.position.set(0, 0, seatingZ);
  scene.add(bench);

  [-3.5, 3.5].forEach((x) => {
    const chair = new THREE.Group();
    const chairSeat = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.18, 1.1), cushionMaterial);
    chairSeat.position.set(0, 0.42, 0);
    chairSeat.castShadow = true;
    chair.add(chairSeat);

    const chairBack = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 0.15), cushionMaterial);
    chairBack.position.set(0, 0.8, 0.45);
    chairBack.castShadow = true;
    chair.add(chairBack);

    [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 0.12), woodMaterial);
      leg.position.set(lx, 0.21, lz);
      leg.castShadow = true;
      chair.add(leg);
    });

    chair.position.set(x, 0, seatingZ - 2.5);
    scene.add(chair);
  });
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

// switch camera when user clicks a camera button
function setCameraPreset(name) {
  let preset = CAMERA_PRESETS[name];
  if (name === 'ball') preset = getAimCameraPreset();
  else if (name === 'bowler') preset = getBowlerAimCameraPreset();
  if (!preset) return;

  activeCameraPreset = name;
  // animate camera smoothly to new position
  cameraTransition = {
    startPos: camera.position.clone(),
    endPos: new THREE.Vector3(...preset.position),
    startTarget: controls.target.clone(),
    endTarget: new THREE.Vector3(...preset.target),
    elapsed: 0,
    duration: 1.4,
  };

  // highlight active button in UI
  document.querySelectorAll('.camera-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.camera === name);
  });
}

// change zoom level based on game phase
function updateCameraFov(deltaTime) {
  let targetFov = DEFAULT_FOV;
  if (gameState.phase === 'aiming' || gameState.phase === 'power') {
    if (activeCameraPreset === 'ball') targetFov = AIM_FOV;
    else if (activeCameraPreset === 'bowler') targetFov = BOWLER_AIM_FOV;
  } else if (gameState.phase === 'rolling' || gameState.phase === 'resolving') {
    targetFov = ROLL_FOV;
  }

  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.pow(0.001, deltaTime));
    camera.updateProjectionMatrix();
  }
}

// update camera each frame for aim view, bowler view, or ball follow
function updateGameplayCamera(deltaTime) {
  updateCameraFov(deltaTime);
  if (cameraTransition) return; // wait if preset transition is running

  const lerpFactor = 1 - Math.pow(0.001, deltaTime); // smooth movement

  // while ball rolls, camera follows behind the ball
  if (gameState.phase === 'rolling' && ballMesh) {
    const bx = ballMesh.position.x;
    const bz = ballMesh.position.z;
    const camY = Math.max(LANE_SURFACE_Y + 1.5, ballMesh.position.y + 2.2); // never below deck
    const followPos = new THREE.Vector3(bx * 0.25, camY, bz + 6);
    const followTarget = new THREE.Vector3(bx * 0.15, 1.0, bz - 18);
    camera.position.lerp(followPos, lerpFactor);
    controls.target.lerp(followTarget, lerpFactor);
    return;
  }

  if (gameState.phase !== 'aiming' && gameState.phase !== 'power') return;

  // update camera while player is aiming
  if (activeCameraPreset === 'ball') {
    const preset = getAimCameraPreset();
    camera.position.lerp(new THREE.Vector3(...preset.position), lerpFactor);
    controls.target.lerp(new THREE.Vector3(...preset.target), lerpFactor);
  } else if (activeCameraPreset === 'bowler') {
    const preset = getBowlerAimCameraPreset();
    camera.position.lerp(new THREE.Vector3(...preset.position), lerpFactor);
    controls.target.lerp(new THREE.Vector3(...preset.target), lerpFactor);
  }
}

// --- pin and ball reset helpers ---

// count how many pins are still standing
function countStandingPins() {
  return pins.filter((p) => p.standing).length;
}

// put one pin back to upright position
function resetPin(pin) {
  pin.standing = true;
  pin.falling = false;
  pin.fallProgress = 0;
  pin.hitFlash = 0;
  pin.group.rotation.set(0, 0, 0);
  pin.group.quaternion.set(0, 0, 0, 1); // upright rotation
  pin.group.position.set(pin.x, LANE_SURFACE_Y, pin.z); // back to start spot
  pin.group.visible = true;
  if (pin.bodyMesh && pin.bodyMesh.material.emissive) {
    pin.bodyMesh.material.emissive.setHex(0x000000); // remove red flash
  }
}

// reset all 10 pins instantly (no sweep animation)
function resetAllPins() {
  pins.forEach(resetPin);
}

// put ball back on approach area for next roll
function resetBallToApproach() {
  ballState.velocity.set(0, 0, 0);
  ballState.inGutter = false;
  ballState.gutterDrop = 0;
  ballMesh.position.set(gameState.aimX, LANE_SURFACE_Y + BALL_RADIUS, BALL_APPROACH_Z);
}

// --- pin collision and toppling ---

// knock down one pin and maybe hit neighbors (pin-to-pin chain)
function knockPin(pin, impactDir) {
  if (!pin.standing || pin.falling) return; // already down

  pin.standing = false;
  pin.falling = true;
  pin.fallProgress = 0;
  pin.hitFlash = 1.2; // start red flash
  // save pin number in UI list so player sees what was hit
  if (!gameState.pinsHitThisRoll.includes(pin.number)) {
    gameState.pinsHitThisRoll.push(pin.number);
    gameState.pinsHitThisRoll.sort((a, b) => a - b);
    playPinHitSound();
    updateGameStatus();
  }
  // pick axis to tip pin over (90 degrees fall)
  pin.fallAxis.set(-impactDir.z, 0, impactDir.x);
  if (pin.fallAxis.lengthSq() < 0.001) pin.fallAxis.set(1, 0, 0);
  pin.fallAxis.normalize();

  // pin-to-pin propagation: nearby standing pins also fall
  pins.forEach((other) => {
    if (!other.standing || other === pin) return;
    const dx = other.x - pin.x;
    const dz = other.z - pin.z;
    if (Math.sqrt(dx * dx + dz * dz) < PIN_CHAIN_RADIUS) {
      const chainDir = new THREE.Vector3(dx, 0, dz).normalize();
      knockPin(other, chainDir); // recursive chain reaction
    }
  });
}

// animate falling pins and hit flash each frame
function updatePinAnimations(deltaTime) {
  pins.forEach((pin) => {
    // red pulse when pin was just hit
    if (pin.hitFlash > 0 && pin.bodyMesh) {
      pin.hitFlash -= deltaTime;
      const pulse = 0.5 + 0.5 * Math.sin(pin.hitFlash * 12);
      pin.bodyMesh.material.emissive.setRGB(0.9 * pulse, 0.15 * pulse, 0.1 * pulse);
    }

    if (!pin.falling) return;
    pin.fallProgress += deltaTime * 2.8; // tip speed
    const angle = Math.min(pin.fallProgress, 1) * (Math.PI / 2); // fall 90 degrees
    pin.group.quaternion.setFromAxisAngle(pin.fallAxis, angle);
    if (pin.fallProgress >= 1) {
      pin.falling = false; // animation done
    }
  });
}

// sphere (ball) vs cylinder (pin) collision test on xz plane
function checkBallPinCollisions() {
  const bx = ballMesh.position.x;
  const bz = ballMesh.position.z;

  pins.forEach((pin) => {
    if (!pin.standing) return; // skip fallen pins

    const px = pin.group.position.x;
    const pz = pin.group.position.z;
    const dx = bx - px;
    const dz = bz - pz;
    const dist = Math.sqrt(dx * dx + dz * dz); // horizontal distance

    if (dist < PIN_HIT_RADIUS) {
      const impactDir = new THREE.Vector3(dx, 0, dz);
      if (impactDir.lengthSq() < 0.001) impactDir.set(0, 0, 1);
      impactDir.normalize();
      knockPin(pin, impactDir);
      ballState.velocity.multiplyScalar(0.9); // ball slows a little on hit
    }
  });
}

// --- release ball with chosen power and direction ---
function releaseBall() {
  const speed = MIN_SPEED + gameState.power * (MAX_SPEED - MIN_SPEED); // power sets speed
  const dirX = Math.sin(gameState.aimAngle) * 0.2; // slight left/right from aim angle
  ballState.velocity.set(dirX * speed, 0, -speed); // negative z = toward pins
  ballState.inGutter = false;
  ballState.gutterDrop = 0;
  gameState.gutterBall = false;
  gameState.pinsAtRollStart = countStandingPins(); // remember count for scoring
  gameState.pinsHitThisRoll = [];
  gameState.phase = 'rolling'; // state machine: now rolling
  playRollSound();
  updateGameStatus();
}

// --- 10-frame bowling scoring ---

// find where a frame starts inside the flat rolls array
function getRollStartIndex(frame) {
  let idx = 0;
  for (let f = 0; f < frame; f++) {
    if (f < 9 && gameState.rolls[idx] === 10) {
      idx += 1; // strike uses one roll slot in frames 1-9
    } else {
      idx += 2; // normal frame uses two rolls
    }
  }
  return idx;
}

// start index of 10th frame in rolls array
function getTenthFrameStartIndex() {
  return getRollStartIndex(9);
}

// calculate running total for each frame (strike/spare bonus rules)
function calculateFrameScores() {
  const rolls = gameState.rolls;
  const frameTotals = [];
  let total = 0;
  let rollIdx = 0;

  for (let frame = 0; frame < 10; frame++) {
    if (rollIdx >= rolls.length) break;

    if (frame < 9) {
      if (rolls[rollIdx] === 10) {
        // strike: 10 + next two rolls
        let bonus = 0;
        if (rolls[rollIdx + 1] !== undefined) bonus += rolls[rollIdx + 1];
        if (rolls[rollIdx + 2] !== undefined) bonus += rolls[rollIdx + 2];
        total += 10 + bonus;
        frameTotals[frame] = total;
        rollIdx += 1;
      } else {
        const first = rolls[rollIdx];
        const second = rolls[rollIdx + 1];
        if (second === undefined) break;
        if (first + second === 10) {
          // spare: 10 + next one roll
          const bonus = rolls[rollIdx + 2] !== undefined ? rolls[rollIdx + 2] : 0;
          total += 10 + bonus;
        } else {
          // open frame: just add both rolls
          total += first + second;
        }
        frameTotals[frame] = total;
        rollIdx += 2;
      }
    } else {
      // 10th frame: add all rolls (up to 3)
      const r1 = rolls[rollIdx] || 0;
      const r2 = rolls[rollIdx + 1] || 0;
      const r3 = rolls[rollIdx + 2] || 0;
      total += r1 + r2 + r3;
      frameTotals[frame] = total;
    }
  }

  return frameTotals;
}

// convert roll data to scorecard symbols: X strike, / spare, number otherwise
function formatRollDisplay(frame, rollSlot) {
  const start = getRollStartIndex(frame);
  const rolls = gameState.rolls;

  if (frame < 9) {
    const r1 = rolls[start];
    const r2 = rolls[start + 1];
    if (rollSlot === 0) {
      if (r1 === undefined) return '—';
      return r1 === 10 ? 'X' : String(r1); // first roll
    }
    if (r1 === 10) return ''; // no second roll after strike
    if (r2 === undefined) return '—';
    if (r1 !== undefined && r1 + r2 === 10) return '/'; // spare
    return String(r2);
  }

  const tenthStart = getTenthFrameStartIndex();
  const r1 = rolls[tenthStart];
  const r2 = rolls[tenthStart + 1];
  const r3 = rolls[tenthStart + 2];

  if (rollSlot === 0) {
    if (r1 === undefined) return '—';
    return r1 === 10 ? 'X' : String(r1);
  }
  if (rollSlot === 1) {
    if (r2 === undefined) return '—';
    if (r1 === 10) return r2 === 10 ? 'X' : String(r2);
    if (r1 + r2 === 10) return '/';
    return String(r2);
  }
  if (r3 === undefined) return '—';
  return r3 === 10 ? 'X' : String(r3);
}

// write scores into the HTML scorecard table
function updateScorecard() {
  const frameTotals = calculateFrameScores();

  for (let frame = 0; frame < 10; frame++) {
    for (let roll = 0; roll < 3; roll++) {
      const cell = document.querySelector(`[data-frame="${frame}"][data-roll="${roll}"]`);
      if (!cell) continue;
      if (frame < 9 && roll === 2) {
        cell.textContent = '';
        continue;
      }
      cell.textContent = formatRollDisplay(frame, roll);
    }

    const frameSumCell = document.querySelector(`[data-frame="${frame}"].frame-sum`);
    if (frameSumCell) {
      frameSumCell.textContent = frameTotals[frame] !== undefined ? String(frameTotals[frame]) : '—';
    }
  }

  const totalEl = document.getElementById('score-total');
  if (totalEl && frameTotals.length > 0) {
    totalEl.textContent = String(frameTotals[frameTotals.length - 1]);
  }
}

// update the oscillating power meter bar in the HTML UI
function updatePowerMeter() {
  const fill = document.getElementById('power-fill');
  const label = document.getElementById('power-label');
  if (!fill || !label) return;

  const visible = gameState.phase === 'power'; // bright only in power phase
  fill.parentElement.style.opacity = visible ? '1' : '0.35';
  fill.style.width = `${gameState.powerSweep * 100}%`; // bar width = power
  label.textContent = visible ? `${Math.round(gameState.powerSweep * 100)}%` : '—';
}

function updateGameStatus() {
  const statusEl = document.getElementById('game-status');
  if (!statusEl) return;

  const hitList = gameState.pinsHitThisRoll.length
    ? ` — Hit pins: ${gameState.pinsHitThisRoll.join(', ')}`
    : '';

  const labels = {
    aiming: `Frame ${gameState.frame + 1} — Aim the ball`,
    power: 'Set power — press Space to lock & release',
    rolling: gameState.gutterBall ? 'Gutter ball!' : `Ball rolling…${hitList}`,
    resolving: `Counting pins…${hitList}`,
    gameover: 'Game over — press R for a new game',
  };
  statusEl.textContent = labels[gameState.phase] || '';
}

// --- game flow after each roll ---

// move to next roll or next frame after pins are counted
function advanceGameAfterRoll(pinsKnocked) {
  gameState.rolls.push(pinsKnocked); // save this roll score
  updateScorecard();

  if (pinsKnocked === 10) playStrikeSound();

  const { frame, rollInFrame } = gameState;

  if (frame < 9) {
    if (rollInFrame === 0 && pinsKnocked === 10) {
      // strike: advance to next frame, reset pins for new frame
      gameState.frame++;
      gameState.rollInFrame = 0;
      resetAllPins();
    } else if (rollInFrame === 0) {
      // first roll, not a strike: second roll in same frame, keep fallen pins
      gameState.rollInFrame = 1;
    } else {
      // second roll done: advance to next frame, always reset pins
      gameState.frame++;
      gameState.rollInFrame = 0;
      resetAllPins();
    }
  } else if (rollInFrame === 0) {
    // 10th frame, first roll
    if (pinsKnocked === 10) {
      resetAllPins(); // strike: fresh set for roll 2
    }
    gameState.rollInFrame = 1;
  } else if (rollInFrame === 1) {
    // 10th frame, second roll
    const tenthStart = getTenthFrameStartIndex();
    const first = gameState.rolls[tenthStart];
    const second = gameState.rolls[tenthStart + 1];
    if (first === 10 || first + second === 10) {
      // strike or spare: earn a 3rd roll, reset pins
      resetAllPins();
      gameState.rollInFrame = 2;
    } else {
      // open frame in 10th: game over
      gameState.phase = 'gameover';
      updateGameStatus();
      return;
    }
  } else {
    // 10th frame, third roll done: game over
    gameState.phase = 'gameover';
    updateGameStatus();
    return;
  }

  if (gameState.frame >= 10) {
    gameState.phase = 'gameover';
  } else {
    gameState.phase = 'aiming';
    gameState.aimX = 0;
    gameState.aimAngle = 0;
    gameState.spin = 0;
    resetBallToApproach();
    if (activeCameraPreset === 'ball' || activeCameraPreset === 'bowler') {
      setCameraPreset(activeCameraPreset);
    }
  }
  updateGameStatus();
}

// called when ball stops rolling or enters gutter
function finishRoll() {
  if (gameState.phase !== 'rolling') return;

  const pinsKnocked = gameState.gutterBall
    ? 0 // gutter = 0 pins
    : gameState.pinsAtRollStart - countStandingPins();
  gameState.phase = 'resolving';
  gameState.resolveTimer = RESOLVE_WAIT;
  updateGameStatus();

  // wait a moment so player can see fallen pins, then advance game
  setTimeout(() => {
    if (gameState.phase === 'resolving') {
      advanceGameAfterRoll(pinsKnocked);
    }
  }, RESOLVE_WAIT * 1000);
}

// R key: reset everything and start fresh game
function startNewGame() {
  gameState.phase = 'aiming';
  gameState.frame = 0;
  gameState.rollInFrame = 0;
  gameState.rolls = [];
  gameState.aimX = 0;
  gameState.aimAngle = 0;
  gameState.spin = 0;
  gameState.power = 0;
  gameState.powerSweep = 0;
  gameState.gutterBall = false;
  resetAllPins();
  resetBallToApproach();
  updateScorecard();
  updateGameStatus();
}

// --- hand-written ball physics (no physics engine) ---
function updateBallPhysics(deltaTime) {
  if (gameState.phase !== 'rolling') return;

  if (!ballState.inGutter) {
    // hook from spin, stronger in oiled center of lane
    const oilFactor = getOilHookMultiplier(ballMesh.position.x);
    ballState.velocity.x += gameState.spin * HOOK_STRENGTH * oilFactor * deltaTime;
    const speed = ballState.velocity.length();
    if (speed > 0.01) {
      const frictionFactor = Math.max(0, 1 - FRICTION * deltaTime); // slow down
      ballState.velocity.multiplyScalar(frictionFactor);
    }

    // move ball: position += velocity * deltaTime
    ballMesh.position.addScaledVector(ballState.velocity, deltaTime);

    // gutter detection: ball left lane edges
    if (Math.abs(ballMesh.position.x) > LANE_WIDTH / 2 - 0.05) {
      ballState.inGutter = true;
      gameState.gutterBall = true;
      ballState.gutterDrop = 0;
      playGutterSound();
    }

    checkBallPinCollisions();

    // end roll when ball reaches pin end or almost stops
    const speedNow = ballState.velocity.length();
    const atPinEnd = ballMesh.position.z < -60;
    const stopped = speedNow < 0.5 && ballMesh.position.z < -8;

    if (atPinEnd || stopped) {
      ballState.velocity.set(0, 0, 0);
      finishRoll();
    }
  } else {
    // gutter animation: ball drops and slides away
    ballState.gutterDrop += deltaTime;
    ballMesh.position.y -= deltaTime * 2.5;
    ballMesh.position.z -= deltaTime * 3;
    ballMesh.position.x += Math.sign(ballMesh.position.x) * deltaTime * 0.5;

    if (ballState.gutterDrop > 1.5 || ballMesh.position.z < -65) {
      finishRoll();
    }
  }
}

// main game update called every frame from animate()
function updateGame(deltaTime) {
  updateGameplayCamera(deltaTime);

  // oscillate power meter back and forth in power phase
  if (gameState.phase === 'power') {
    gameState.powerSweep += gameState.powerDirection * deltaTime * 1.4;
    if (gameState.powerSweep >= 1) {
      gameState.powerSweep = 1;
      gameState.powerDirection = -1; // bounce down
    } else if (gameState.powerSweep <= 0) {
      gameState.powerSweep = 0;
      gameState.powerDirection = 1; // bounce up
    }
    updatePowerMeter();
  }

  updatePinAnimations(deltaTime);
  updateBallPhysics(deltaTime);

  // keep ball on approach while aiming or setting power
  if (gameState.phase === 'aiming' || gameState.phase === 'power') {
    ballMesh.position.set(
      gameState.aimX,
      LANE_SURFACE_Y + BALL_RADIUS,
      BALL_APPROACH_Z
    );
  }
}

// --- build scene objects ---
createBowlingLane();
createBowlingPins();
ballMesh = createBowlingBall();
createBallReturn();
createSeatingArea();

// start with bowler camera view
camera.position.set(...CAMERA_PRESETS.bowler.position);
camera.lookAt(...CAMERA_PRESETS.bowler.target);

// orbit controls let user rotate view with mouse (toggle with O)
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(...CAMERA_PRESETS.bowler.target);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
let isOrbitEnabled = true;

// camera preset buttons in HTML
document.querySelectorAll('.camera-btn').forEach((btn) => {
  btn.addEventListener('click', () => setCameraPreset(btn.dataset.camera));
});

// keep scene correct when window is resized
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- keyboard input ---
function handleKeyDown(e) {
  ensureAudio(); // unlock audio on first key press (browser rule)

  // O key toggles orbit camera
  if (e.key === 'o' || e.key === 'O') {
    isOrbitEnabled = !isOrbitEnabled;
    const statusEl = document.getElementById('orbit-status');
    if (statusEl) statusEl.textContent = isOrbitEnabled ? 'ON' : 'OFF';
    return;
  }

  // R key starts a new game
  if (e.key === 'r' || e.key === 'R') {
    startNewGame();
    return;
  }

  if (gameState.phase === 'gameover' && e.key !== 'r' && e.key !== 'R') return;
  if (gameState.phase === 'rolling' || gameState.phase === 'resolving') return;

  // aiming phase controls
  if (gameState.phase === 'aiming') {
    if (e.key === 'ArrowLeft') {
      gameState.aimX = Math.max(-MAX_AIM_X, gameState.aimX - 0.12); // move ball left
      gameState.aimAngle = Math.max(-0.35, gameState.aimAngle - 0.04);
    } else if (e.key === 'ArrowRight') {
      gameState.aimX = Math.min(MAX_AIM_X, gameState.aimX + 0.12); // move ball right
      gameState.aimAngle = Math.min(0.35, gameState.aimAngle + 0.04);
    } else if (e.key === 'ArrowUp') {
      gameState.spin = Math.min(1, gameState.spin + 0.1); // more hook
    } else if (e.key === 'ArrowDown') {
      gameState.spin = Math.max(-1, gameState.spin - 0.1); // less hook
    } else if (e.key === ' ') {
      e.preventDefault();
      gameState.phase = 'power'; // start power meter
      gameState.powerSweep = 0;
      gameState.powerDirection = 1;
      updateGameStatus();
      updatePowerMeter();
    }
  } else if (gameState.phase === 'power' && e.key === ' ') {
    e.preventDefault();
    gameState.power = gameState.powerSweep; // lock power value
    releaseBall(); // launch ball down the lane
    updatePowerMeter();
  }
}

document.addEventListener('keydown', handleKeyDown);
startNewGame(); // initialize first frame

// --- animation loop (runs every frame) ---
function animate() {
  requestAnimationFrame(animate); // call again next frame
  const deltaTime = Math.min(clock.getDelta(), 0.05); // time since last frame

  // smooth camera transition between presets
  if (cameraTransition) {
    cameraTransition.elapsed += deltaTime;
    const t = easeInOutCubic(Math.min(1, cameraTransition.elapsed / cameraTransition.duration));
    camera.position.lerpVectors(cameraTransition.startPos, cameraTransition.endPos, t);
    controls.target.lerpVectors(cameraTransition.startTarget, cameraTransition.endTarget, t);
    if (cameraTransition.elapsed >= cameraTransition.duration) {
      cameraTransition = null;
    }
  }

  updateGame(deltaTime); // physics, scoring, camera, power meter

  controls.enabled = isOrbitEnabled && gameState.phase !== 'rolling'; // no orbit while rolling
  controls.update();
  renderer.render(scene, camera); // draw the scene
}

animate(); // start the loop