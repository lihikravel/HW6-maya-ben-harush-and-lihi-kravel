import {OrbitControls} from './OrbitControls.js'

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
renderer.domElement.style.position = 'fixed';
renderer.domElement.style.top = '0';
renderer.domElement.style.left = '0';
renderer.domElement.style.zIndex = '0';
scene.background = new THREE.Color(0x1a1a2e);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(120, 120),
  new THREE.MeshPhongMaterial({ color: 0x2d2d44 })
);
ground.rotation.x = -Math.PI / 2;
ground.position.set(0, -0.25, -25);
ground.receiveShadow = true;
scene.add(ground);

const ambientLight = new THREE.AmbientLight(0xffffff, 0.45);
scene.add(ambientLight);

const directionalLight = new THREE.DirectionalLight(0xffffff, 0.85);
directionalLight.position.set(8, 25, 15);
directionalLight.castShadow = true;
directionalLight.shadow.mapSize.width = 2048;
directionalLight.shadow.mapSize.height = 2048;
directionalLight.shadow.camera.near = 0.5;
directionalLight.shadow.camera.far = 120;
directionalLight.shadow.camera.left = -25;
directionalLight.shadow.camera.right = 25;
directionalLight.shadow.camera.top = 25;
directionalLight.shadow.camera.bottom = -25;
scene.add(directionalLight);

function degrees_to_radians(degrees) {
  return degrees * (Math.PI / 180);
}

const LANE_WIDTH = 3.5;
const LANE_LENGTH = 60;
const APPROACH_LENGTH = 15;
const LANE_SURFACE_Y = 0.1;
const GUTTER_RADIUS = 0.42;

const PIN_POSITIONS = [
  { x: 0.0, z: -57.000 },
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

const BALL_CENTER = new THREE.Vector3(0, LANE_SURFACE_Y + 0.45, 10);

// Scene center: lane Z=-30, seating Z=+24 → midpoint ≈ -3
const SCENE_CENTER_Z = -3;

const CAMERA_PRESETS = {
  bowler:   { position: [0, 5, 12],          target: [0, 0, -25] },
  overhead: { position: [0, 90, SCENE_CENTER_Z], target: [0, 0, SCENE_CENTER_Z] },
  pins:     { position: [0, 3.5, -50],        target: [0, 1.2, -58.5] },
  side:     { position: [20, 7, -22],         target: [0, 0, -25] },
  ball:     { position: [0.25, 0.82, 10.75],  target: [BALL_CENTER.x, BALL_CENTER.y, BALL_CENTER.z] },
  wide:     { position: [0, 30, 34],          target: [0, 0, -5] },
};

let cameraTransition = null;
let activeCameraPreset = 'bowler';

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
    color: 0xeeeeee,    shininess: 35,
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

function createBowlingLane() {
  const laneMaterial = createWoodMaterial(1.5, 18, [218, 178, 128], [85, 50, 22], 160, 8);
  const approachMaterial = createWoodMaterial(1.5, 5, [190, 158, 108], [72, 44, 20], 60, 5);
  const pinDeckMaterial = new THREE.MeshPhongMaterial({ color: 0xc8a87a, shininess: 40 });

  const approach = new THREE.Mesh(
    new THREE.BoxGeometry(LANE_WIDTH, 0.2, APPROACH_LENGTH),
    approachMaterial
  );
  approach.position.set(0, 0, APPROACH_LENGTH / 2);
  addShadow(approach);
  scene.add(approach);

  const lane = new THREE.Mesh(
    new THREE.BoxGeometry(LANE_WIDTH, 0.2, LANE_LENGTH),
    laneMaterial
  );
  lane.position.set(0, 0, -LANE_LENGTH / 2);
  addShadow(lane);
  scene.add(lane);

  const pinDeck = new THREE.Mesh(
    new THREE.BoxGeometry(LANE_WIDTH + 0.4, 0.22, 2.5),
    pinDeckMaterial
  );
  pinDeck.position.set(0, 0.01, -61.25);
  addShadow(pinDeck);
  scene.add(pinDeck);

  createDeepSemicircleGutter(-1);
  createDeepSemicircleGutter(1);

  createMarking(LANE_WIDTH, 0.08, 0xCC0000, 0, 0);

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

function createBowlingPin(x, z) {
  const pinGroup = new THREE.Group();

  // Realistic pin silhouette: wide base, belly, narrow neck, rounded head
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
  scene.add(pinGroup);
  return pinGroup;
}

function createBowlingPins() {
  PIN_POSITIONS.forEach((pos) => createBowlingPin(pos.x, pos.z));
}

function createBowlingBall() {
  const ballRadius = 0.45;
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(ballRadius, 32, 32),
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

  [
    new THREE.Vector3(0.15, 0.42, 0.85),
    new THREE.Vector3(-0.15, 0.42, 0.85),
    new THREE.Vector3(0.32, 0.02, 0.88),
  ].forEach((dir) => {
    dir.normalize();
    const hole = new THREE.Mesh(
      new THREE.CylinderGeometry(holeRadius, holeRadius, holeDepth, 16),
      holeMaterial
    );
    const inward = dir.clone().negate();
    hole.position.copy(dir).multiplyScalar(ballRadius - holeDepth / 2);
    hole.quaternion.setFromUnitVectors(yAxis, inward);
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
  const carpetMaterial = new THREE.MeshPhongMaterial({
    color: 0x4a3060,
    shininess: 8,
  });
  const woodMaterial = new THREE.MeshPhongMaterial({
    color: 0x5c3d2e,
    shininess: 35,
  });
  const cushionMaterial = new THREE.MeshPhongMaterial({
    color: 0x2c4a6e,
    shininess: 15,
  });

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

function setCameraPreset(name) {
  const preset = CAMERA_PRESETS[name];
  if (!preset) return;

  activeCameraPreset = name;
  cameraTransition = {
    startPos: camera.position.clone(),
    endPos: new THREE.Vector3(...preset.position),
    startTarget: controls.target.clone(),
    endTarget: new THREE.Vector3(...preset.target),
    elapsed: 0,
    duration: 1.4,
  };

  document.querySelectorAll('.camera-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.camera === name);
  });
}

createBowlingLane();
createBowlingPins();
createBowlingBall();
createBallReturn();
createSeatingArea();

camera.position.set(...CAMERA_PRESETS.bowler.position);
camera.lookAt(...CAMERA_PRESETS.bowler.target);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(...CAMERA_PRESETS.bowler.target);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
let isOrbitEnabled = true;

document.querySelectorAll('.camera-btn').forEach((btn) => {
  btn.addEventListener('click', () => setCameraPreset(btn.dataset.camera));
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

function handleKeyDown(e) {
  if (e.key === 'o' || e.key === 'O') {
    isOrbitEnabled = !isOrbitEnabled;
    const statusEl = document.getElementById('orbit-status');
    if (statusEl) {
      statusEl.textContent = isOrbitEnabled ? 'ON' : 'OFF';
    }
  }
}
document.addEventListener('keydown', handleKeyDown);

function animate() {
  requestAnimationFrame(animate);

  if (cameraTransition) {
    cameraTransition.elapsed += 1 / 60;
    const t = easeInOutCubic(Math.min(1, cameraTransition.elapsed / cameraTransition.duration));
    camera.position.lerpVectors(cameraTransition.startPos, cameraTransition.endPos, t);
    controls.target.lerpVectors(cameraTransition.startTarget, cameraTransition.endTarget, t);
    if (cameraTransition.elapsed >= cameraTransition.duration) {
      cameraTransition = null;
    }
  }

  controls.enabled = isOrbitEnabled;
  controls.update();
  renderer.render(scene, camera);
}

animate();
