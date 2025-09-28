import './style.css';
import * as THREE from 'three';
import * as CANNON from 'cannon-es';

type BodyMeshPair = {
  body: CANNON.Body;
  mesh: THREE.Object3D;
};

type LegLabel = 'Leg 1' | 'Leg 2' | 'Leg 3' | 'Leg 4';

type LegState = {
  phase: number;
  isStance: boolean;
  stanceWeight: number;
  estimatedLoad: number;
  hipAngle: number;
  kneeAngle: number;
  footWorld: THREE.Vector3;
};

type LegAssembly = {
  label: LegLabel;
  upper: BodyMeshPair;
  lower: BodyMeshPair;
  foot: THREE.Mesh;
  hipOffset: THREE.Vector3;
  phaseOffset: number;
  state: LegState;
};

declare global {
  interface Window {
    mainBody: CANNON.Body;
    leg1: LegAssembly;
    leg2: LegAssembly;
    leg3: LegAssembly;
    leg4: LegAssembly;
  }
}

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) {
  throw new Error('App container not found');
}

const scene = new THREE.Scene();
scene.background = new THREE.Color('#202025');

const camera = new THREE.PerspectiveCamera(
  60,
  window.innerWidth / window.innerHeight,
  0.1,
  100
);
camera.position.set(1.8, 1.4, 2.6);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
app.appendChild(renderer.domElement);

const hud = document.createElement("div");
hud.id = "hud";
document.body.appendChild(hud);

const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
scene.add(ambientLight);

const directionalLight = new THREE.DirectionalLight(0xffffff, 1);
directionalLight.position.set(2.5, 4, 3);
directionalLight.castShadow = true;
scene.add(directionalLight);

const cameraOffset = new THREE.Vector3(-1.6, 1.0, 2.4);
const cameraTargetOffset = new THREE.Vector3(0, 0.1, 0);

const world = new CANNON.World({
  gravity: new CANNON.Vec3(0, -9.82, 0),
});
world.broadphase = new CANNON.NaiveBroadphase();
world.allowSleep = false;

const defaultMaterial = new CANNON.Material('default');
world.defaultContactMaterial = new CANNON.ContactMaterial(defaultMaterial, defaultMaterial, {
  friction: 0.7,
  restitution: 0.05,
});

const groundBody = new CANNON.Body({
  type: CANNON.Body.STATIC,
  shape: new CANNON.Plane(),
  material: defaultMaterial,
});
groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
world.addBody(groundBody);

const planeGeometry = new THREE.PlaneGeometry(10, 10);
const planeMaterial = new THREE.MeshStandardMaterial({
  color: 0x303035,
  roughness: 1,
});
const groundMesh = new THREE.Mesh(planeGeometry, planeMaterial);
groundMesh.rotateX(-Math.PI / 2);
groundMesh.receiveShadow = true;
scene.add(groundMesh);

const gridHelper = new THREE.GridHelper(10, 40, 0x444444, 0x222222);
scene.add(gridHelper);

const axesHelper = new THREE.AxesHelper(0.3);
scene.add(axesHelper);

const bodyMeshPairs: BodyMeshPair[] = [];
const legAssemblies: LegAssembly[] = [];

function registerPair(body: CANNON.Body, mesh: THREE.Object3D) {
  bodyMeshPairs.push({ body, mesh });
}

function createBoxElement(
  size: { x: number; y: number; z: number },
  mass: number,
  position: CANNON.Vec3,
  color: number
) {
  const halfExtents = new CANNON.Vec3(size.x / 2, size.y / 2, size.z / 2);
  const shape = new CANNON.Box(halfExtents);
  const body = new CANNON.Body({
    mass,
    material: defaultMaterial,
    shape,
    position: position.clone(),
  });
  body.linearDamping = 0.05;
  body.angularDamping = 0.1;
  world.addBody(body);

  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(size.x, size.y, size.z),
    new THREE.MeshStandardMaterial({
      color,
      metalness: 0.05,
      roughness: 0.8,
    })
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);

  registerPair(body, mesh);
  return { body, mesh };
}

const mainBodyDimensions = {
  length: 0.338,
  width: 0.182,
  height: 0.05,
};
const legLinkLengths = {
  link1: 0.188,
  link2: 0.193,
};
const legLinkMasses = {
  link1: 0.918,
  link2: 0.595,
};
const legThickness = 0.04;

const totalRobotMass = 9.67 + (legLinkMasses.link1 + legLinkMasses.link2) * 4;
const totalRobotWeight = totalRobotMass * 9.81;

const mainBodyStartHeight =
  mainBodyDimensions.height / 2 + legLinkLengths.link1 + legLinkLengths.link2;

const { body: mainBody } = createBoxElement(
  {
    x: mainBodyDimensions.length,
    y: mainBodyDimensions.height,
    z: mainBodyDimensions.width,
  },
  9.67,
  new CANNON.Vec3(0, mainBodyStartHeight, 0),
  0x6e93d6
);
mainBody.type = CANNON.Body.KINEMATIC;
mainBody.mass = 0;
mainBody.updateMassProperties();
mainBody.allowSleep = false;

const hipOffsetX = mainBodyDimensions.length / 2 - legThickness / 2;
const hipOffsetZ = mainBodyDimensions.width / 2 - legThickness / 2;
const hipOffsetY = -mainBodyDimensions.height / 2;

const legColor = 0xe8c547;

type GaitParams = {
  gaitPeriod: number;
  dutyFactor: number;
  stepAmplitude: number;
  swingHeight: number;
  stanceClearance: number;
  bodySwayAmplitude: number;
  speedMultiplier: number;
};

const gaitParams: GaitParams = {
  gaitPeriod: 1.6,
  dutyFactor: 0.65,
  stepAmplitude: 0.12,
  swingHeight: 0.085,
  stanceClearance: 0.0,
  bodySwayAmplitude: 0.015,
  speedMultiplier: 1,
};

const derivedParams = {
  stepForward: 0.12,
  stepBackward: -0.12,
  nominalFootDrop: 0,
  forwardDistancePerCycle: 0.24,
  bodyAdvanceSpeed: 0,
};

function updateDerivedParams() {
  derivedParams.stepForward = gaitParams.stepAmplitude;
  derivedParams.stepBackward = -gaitParams.stepAmplitude;
  derivedParams.nominalFootDrop = -(legLinkLengths.link1 + legLinkLengths.link2) + gaitParams.stanceClearance;
  derivedParams.forwardDistancePerCycle = derivedParams.stepForward - derivedParams.stepBackward;
  derivedParams.bodyAdvanceSpeed =
    (derivedParams.forwardDistancePerCycle / gaitParams.gaitPeriod) * gaitParams.speedMultiplier;
  updateLegPhaseOffsets();
}

updateDerivedParams();

const legLabels: LegLabel[] = ['Leg 1', 'Leg 2', 'Leg 3', 'Leg 4'];

const gaitPhasePresets: { speed: number; offsets: Record<LegLabel, number> }[] = [
  {
    speed: 0.6,
    offsets: { 'Leg 1': 0, 'Leg 2': 0.5, 'Leg 3': 0.75, 'Leg 4': 0.25 },
  },
  {
    speed: 1.2,
    offsets: { 'Leg 1': 0, 'Leg 2': 0.5, 'Leg 3': 0, 'Leg 4': 0.5 },
  },
  {
    speed: 2.0,
    offsets: { 'Leg 1': 0, 'Leg 2': 0.4, 'Leg 3': 0.6, 'Leg 4': 0.8 },
  },
];

function wrapPhase(value: number) {
  const wrapped = value % 1;
  return wrapped < 0 ? wrapped + 1 : wrapped;
}

function lerpPhase(a: number, b: number, t: number) {
  let diff = wrapPhase(b - a);
  if (diff > 0.5) {
    diff -= 1;
  }
  return wrapPhase(a + diff * t);
}

function computePhaseOffsetsBySpeed(speed: number): Record<LegLabel, number> {
  if (gaitPhasePresets.length === 0) {
    return { 'Leg 1': 0, 'Leg 2': 0, 'Leg 3': 0, 'Leg 4': 0 };
  }

  let lower = gaitPhasePresets[0];
  let upper = gaitPhasePresets[gaitPhasePresets.length - 1];

  if (speed <= lower.speed) {
    return { ...lower.offsets };
  }

  for (let i = 1; i < gaitPhasePresets.length; i += 1) {
    const preset = gaitPhasePresets[i];
    if (speed <= preset.speed) {
      upper = preset;
      lower = gaitPhasePresets[i - 1];
      break;
    }
    lower = preset;
  }

  if (speed >= gaitPhasePresets[gaitPhasePresets.length - 1].speed) {
    return { ...gaitPhasePresets[gaitPhasePresets.length - 1].offsets };
  }

  const range = Math.max(upper.speed - lower.speed, 1e-4);
  const t = Math.min(Math.max((speed - lower.speed) / range, 0), 1);
  const result = { ...lower.offsets } as Record<LegLabel, number>;
  for (const label of legLabels) {
    result[label] = lerpPhase(lower.offsets[label], upper.offsets[label], t);
  }
  return result;
}

function updateLegPhaseOffsets() {
  if (legAssemblies.length === 0) {
    return;
  }
  const commandedSpeed = Math.abs(derivedParams.bodyAdvanceSpeed);
  const offsets = computePhaseOffsetsBySpeed(commandedSpeed);
  for (const leg of legAssemblies) {
    leg.phaseOffset = wrapPhase(offsets[leg.label]);
  }
}

type ControlConfig = {
  key: keyof GaitParams;
  label: string;
  min: number;
  max: number;
  step: number;
  decimals: number;
  unit: string;
};

const controlPanel = document.createElement('div');
controlPanel.id = 'controls';

const controlsTitle = document.createElement('h2');
controlsTitle.textContent = 'Simulation Controls';
controlPanel.appendChild(controlsTitle);

const controlsDescription = document.createElement('p');
controlsDescription.textContent =
  'Adjust gait parameters in real time to explore walking behaviour.';
controlsDescription.className = 'controls-description';
controlPanel.appendChild(controlsDescription);

const controlsList = document.createElement('div');
controlsList.className = 'control-list';
controlPanel.appendChild(controlsList);

document.body.appendChild(controlPanel);

const controlDefinitions: ControlConfig[] = [
  { key: 'gaitPeriod', label: 'Gait Period', min: 0.6, max: 3, step: 0.05, decimals: 2, unit: 's' },
  { key: 'dutyFactor', label: 'Duty Factor', min: 0.25, max: 0.9, step: 0.01, decimals: 2, unit: '' },
  { key: 'stepAmplitude', label: 'Step Amplitude', min: 0.05, max: 0.25, step: 0.005, decimals: 3, unit: 'm' },
  { key: 'swingHeight', label: 'Swing Height', min: 0, max: 0.15, step: 0.005, decimals: 3, unit: 'm' },
  { key: 'stanceClearance', label: 'Stance Clearance', min: 0, max: 0.05, step: 0.002, decimals: 3, unit: 'm' },
  { key: 'bodySwayAmplitude', label: 'Body Sway', min: 0, max: 0.05, step: 0.002, decimals: 3, unit: 'm' },
  { key: 'speedMultiplier', label: 'Speed Multiplier', min: 0.4, max: 2.5, step: 0.05, decimals: 2, unit: 'x' },
];

function formatControlValue(value: number, config: ControlConfig) {
  const rounded = value.toFixed(config.decimals);
  return config.unit ? `${rounded} ${config.unit}` : rounded;
}

function createControl(def: ControlConfig) {
  const row = document.createElement('label');
  row.className = 'control-row';

  const labelSpan = document.createElement('span');
  labelSpan.className = 'control-label';
  labelSpan.textContent = def.label;
  row.appendChild(labelSpan);

  const slider = document.createElement('input');
  slider.type = 'range';
  slider.min = def.min.toString();
  slider.max = def.max.toString();
  slider.step = def.step.toString();

  const numberInput = document.createElement('input');
  numberInput.type = 'number';
  numberInput.min = def.min.toString();
  numberInput.max = def.max.toString();
  numberInput.step = def.step.toString();
  numberInput.className = 'control-number';

  const valueSpan = document.createElement('span');
  valueSpan.className = 'control-value';

  function applyValue(raw: string) {
    const parsed = Number.parseFloat(raw);
    if (Number.isNaN(parsed)) {
      return;
    }
    const clamped = Math.min(def.max, Math.max(def.min, parsed));
    gaitParams[def.key] = clamped;
    slider.value = clamped.toString();
    numberInput.value = clamped.toFixed(def.decimals);
    valueSpan.textContent = formatControlValue(clamped, def);
    updateDerivedParams();
  }

  slider.addEventListener('input', () => {
    applyValue(slider.value);
  });

  numberInput.addEventListener('change', () => {
    applyValue(numberInput.value);
  });

  numberInput.addEventListener('input', () => {
    const parsed = Number.parseFloat(numberInput.value);
    if (!Number.isNaN(parsed)) {
      valueSpan.textContent = formatControlValue(parsed, def);
    }
  });

  const initialValue = gaitParams[def.key];
  slider.value = initialValue.toString();
  numberInput.value = initialValue.toFixed(def.decimals);
  valueSpan.textContent = formatControlValue(initialValue, def);

  row.appendChild(slider);
  row.appendChild(numberInput);
  row.appendChild(valueSpan);
  controlsList.appendChild(row);
}

controlDefinitions.forEach(createControl);

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function radToDeg(radians: number) {
  return (radians * 180) / Math.PI;
}

function solveKneeForFoot(targetFoot: THREE.Vector3) {
  const planarDistance = Math.sqrt(targetFoot.x * targetFoot.x + targetFoot.y * targetFoot.y);
  const maxReach = Math.max(0.001, legLinkLengths.link1 + legLinkLengths.link2 - 1e-4);
  const clampedDistance = Math.min(planarDistance, maxReach);

  const baseAngle = Math.atan2(targetFoot.y, targetFoot.x);
  const hipOffsetAngle = Math.acos(
    clamp(
      (legLinkLengths.link1 * legLinkLengths.link1 + clampedDistance * clampedDistance - legLinkLengths.link2 * legLinkLengths.link2) /
        (2 * legLinkLengths.link1 * Math.max(clampedDistance, 1e-4)),
      -1,
      1
    )
  );
  const hipAngle = baseAngle - hipOffsetAngle;

  const kneeLocal = new THREE.Vector3(
    Math.cos(hipAngle) * legLinkLengths.link1,
    Math.sin(hipAngle) * legLinkLengths.link1,
    0
  );

  return kneeLocal;
}

function computeFootTarget(phase: number) {
  if (phase < gaitParams.dutyFactor) {
    const t = gaitParams.dutyFactor > 0 ? phase / gaitParams.dutyFactor : 0;
    const x = THREE.MathUtils.lerp(derivedParams.stepForward, derivedParams.stepBackward, t);
    return new THREE.Vector3(x, derivedParams.nominalFootDrop, 0);
  }

  const swingDenominator = Math.max(1 - gaitParams.dutyFactor, 1e-4);
  const swingPhase = (phase - gaitParams.dutyFactor) / swingDenominator;
  const theta = swingPhase * Math.PI;
  const x =
    derivedParams.stepBackward +
    (derivedParams.stepForward - derivedParams.stepBackward) * (0.5 - 0.5 * Math.cos(theta));
  const y = derivedParams.nominalFootDrop + gaitParams.swingHeight * Math.sin(theta);
  return new THREE.Vector3(x, y, 0);
}

function toWorldVector(local: THREE.Vector3, reference: THREE.Quaternion) {
  return local.clone().applyQuaternion(reference);
}

function setKinematicBodyTransform(body: CANNON.Body, start: THREE.Vector3, end: THREE.Vector3) {
  const midPoint = start.clone().add(end).multiplyScalar(0.5);
  body.position.set(midPoint.x, midPoint.y, midPoint.z);

  const direction = end.clone().sub(start);
  const length = direction.length();
  if (length > 1e-6) {
    direction.normalize();
    const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
    body.quaternion.set(quaternion.x, quaternion.y, quaternion.z, quaternion.w);
  }

  body.velocity.set(0, 0, 0);
  body.angularVelocity.set(0, 0, 0);
}

function createFootMarker() {
  const geometry = new THREE.SphereGeometry(0.025, 16, 12);
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x111111 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function createLeg(label: LegLabel, offsetX: number, offsetZ: number, phaseOffset: number) {
  const hipOffset = new THREE.Vector3(offsetX, hipOffsetY, offsetZ);

  const { body: upperBody, mesh: upperMesh } = createBoxElement(
    { x: legThickness, y: legLinkLengths.link1, z: legThickness },
    legLinkMasses.link1,
    new CANNON.Vec3(0, 0, 0),
    legColor
  );
  upperBody.type = CANNON.Body.KINEMATIC;
  upperBody.mass = 0;
  upperBody.updateMassProperties();
  upperBody.collisionResponse = false;

  const { body: lowerBody, mesh: lowerMesh } = createBoxElement(
    { x: legThickness, y: legLinkLengths.link2, z: legThickness },
    legLinkMasses.link2,
    new CANNON.Vec3(0, 0, 0),
    legColor
  );
  lowerBody.type = CANNON.Body.KINEMATIC;
  lowerBody.mass = 0;
  lowerBody.updateMassProperties();
  lowerBody.collisionResponse = false;

  const foot = createFootMarker();

  const leg: LegAssembly = {
    label,
    upper: { body: upperBody, mesh: upperMesh },
    lower: { body: lowerBody, mesh: lowerMesh },
    foot,
    hipOffset,
    phaseOffset,
    state: {
      phase: 0,
      isStance: false,
      stanceWeight: 0,
      estimatedLoad: 0,
      hipAngle: 0,
      kneeAngle: 0,
      footWorld: new THREE.Vector3(),
    },
  };

  legAssemblies.push(leg);

  return leg;
}

const leg1 = createLeg('Leg 1', hipOffsetX, -hipOffsetZ, 0);
const leg2 = createLeg('Leg 2', hipOffsetX, hipOffsetZ, 0.5);
const leg3 = createLeg('Leg 3', -hipOffsetX, hipOffsetZ, 0.75);
const leg4 = createLeg('Leg 4', -hipOffsetX, -hipOffsetZ, 0.25);

updateLegPhaseOffsets();

const mainBodyBasePosition = new THREE.Vector3(0, mainBodyStartHeight, 0);

function updateMainBodyPose(elapsed: number) {
  const forwardOffset = derivedParams.bodyAdvanceSpeed * elapsed;
  const verticalOscillation =
    gaitParams.bodySwayAmplitude * Math.sin((2 * Math.PI * elapsed) / gaitParams.gaitPeriod);

  mainBody.position.set(
    mainBodyBasePosition.x + forwardOffset,
    mainBodyBasePosition.y + verticalOscillation,
    mainBodyBasePosition.z
  );
  mainBody.quaternion.set(0, 0, 0, 1);
  mainBody.velocity.set(derivedParams.bodyAdvanceSpeed, 0, 0);
  mainBody.angularVelocity.set(0, 0, 0);
}

const bodyQuaternion = new THREE.Quaternion();
const bodyPosition = new THREE.Vector3();

function updateCameraView() {
  scratch.cameraPosition.copy(cameraOffset).applyQuaternion(bodyQuaternion).add(bodyPosition);
  scratch.cameraTarget.copy(cameraTargetOffset).applyQuaternion(bodyQuaternion).add(bodyPosition);
  camera.position.copy(scratch.cameraPosition);
  camera.lookAt(scratch.cameraTarget);
}

const scratch = {
  hipWorld: new THREE.Vector3(),
  footLocal: new THREE.Vector3(),
  footWorld: new THREE.Vector3(),
  kneeLocal: new THREE.Vector3(),
  kneeWorld: new THREE.Vector3(),
  lowerLocal: new THREE.Vector3(),
  upperStart: new THREE.Vector3(),
  upperEnd: new THREE.Vector3(),
  lowerEnd: new THREE.Vector3(),
  cameraPosition: new THREE.Vector3(),
  cameraTarget: new THREE.Vector3(),
};

function renderHud(elapsed: number, delta: number) {
  const lines: string[] = [];
  lines.push(`t = ${elapsed.toFixed(2)} s | dt = ${(delta * 1000).toFixed(1)} ms`);
  lines.push(`body x = ${mainBody.position.x.toFixed(3)} m | y = ${mainBody.position.y.toFixed(3)} m | v = ${derivedParams.bodyAdvanceSpeed.toFixed(3)} m/s`);
  lines.push(`total load = ${totalRobotWeight.toFixed(1)} N | gait T = ${gaitParams.gaitPeriod.toFixed(2)} s | duty = ${gaitParams.dutyFactor.toFixed(2)} | speed ${gaitParams.speedMultiplier.toFixed(2)}x`);
  lines.push(`step = ${derivedParams.stepForward.toFixed(3)} m | swing = ${gaitParams.swingHeight.toFixed(3)} m | clearance = ${gaitParams.stanceClearance.toFixed(3)} m`);

  for (const leg of legAssemblies) {
    const state = leg.state;
    lines.push(
      `${leg.label} | phase ${state.phase.toFixed(2)} | ${state.isStance ? 'stance' : 'swing '} | load ${state.estimatedLoad.toFixed(1)} N | hip ${radToDeg(state.hipAngle).toFixed(1)} deg | knee ${radToDeg(state.kneeAngle).toFixed(1)} deg | footY ${state.footWorld.y.toFixed(3)} m`
    );
  }

  hud.textContent = lines.join('\n');
}

function updateLegKinematics(leg: LegAssembly, elapsed: number) {
  const gaitPhase = ((elapsed / gaitParams.gaitPeriod) + leg.phaseOffset) % 1;
  leg.state.phase = gaitPhase;
  const isStance = gaitPhase < gaitParams.dutyFactor;
  leg.state.isStance = isStance;
  const stanceProgress = clamp(gaitParams.dutyFactor > 0 ? gaitPhase / gaitParams.dutyFactor : 0, 0, 1);
  leg.state.stanceWeight = isStance ? Math.sin(Math.PI * stanceProgress) : 0;

  scratch.footLocal.copy(computeFootTarget(gaitPhase));

  const radial = Math.sqrt(scratch.footLocal.x ** 2 + scratch.footLocal.y ** 2);
  const maxReach = legLinkLengths.link1 + legLinkLengths.link2 - 1e-5;
  if (radial > maxReach) {
    const scale = maxReach / radial;
    scratch.footLocal.x *= scale;
    scratch.footLocal.y *= scale;
  }

  scratch.kneeLocal.copy(solveKneeForFoot(scratch.footLocal));
  scratch.lowerLocal.copy(scratch.footLocal).sub(scratch.kneeLocal);
  const hipAngle = Math.atan2(scratch.kneeLocal.y, scratch.kneeLocal.x);
  const kneeAngle = Math.atan2(scratch.lowerLocal.y, scratch.lowerLocal.x) - hipAngle;
  leg.state.hipAngle = hipAngle;
  leg.state.kneeAngle = kneeAngle;

  bodyQuaternion.set(mainBody.quaternion.x, mainBody.quaternion.y, mainBody.quaternion.z, mainBody.quaternion.w);
  bodyPosition.set(mainBody.position.x, mainBody.position.y, mainBody.position.z);

  scratch.hipWorld.copy(leg.hipOffset).applyQuaternion(bodyQuaternion).add(bodyPosition);
  scratch.upperStart.copy(scratch.hipWorld);
  scratch.upperEnd.copy(scratch.hipWorld).add(toWorldVector(scratch.kneeLocal, bodyQuaternion));
  scratch.lowerEnd
    .copy(scratch.hipWorld)
    .add(toWorldVector(scratch.footLocal, bodyQuaternion));

  setKinematicBodyTransform(leg.upper.body, scratch.upperStart, scratch.upperEnd);
  setKinematicBodyTransform(leg.lower.body, scratch.upperEnd, scratch.lowerEnd);

  leg.foot.position.copy(scratch.lowerEnd);
  leg.state.footWorld.copy(scratch.lowerEnd);
}

const clock = new THREE.Clock();

function onWindowResize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
}

window.addEventListener('resize', onWindowResize);

updateMainBodyPose(0);
bodyPosition.set(mainBody.position.x, mainBody.position.y, mainBody.position.z);
bodyQuaternion.set(mainBody.quaternion.x, mainBody.quaternion.y, mainBody.quaternion.z, mainBody.quaternion.w);
updateCameraView();

renderer.setAnimationLoop(() => {
  const delta = clock.getDelta();
  const elapsed = clock.elapsedTime;
  world.step(1 / 60, delta, 3);

  updateMainBodyPose(elapsed);
  bodyPosition.set(mainBody.position.x, mainBody.position.y, mainBody.position.z);
  bodyQuaternion.set(mainBody.quaternion.x, mainBody.quaternion.y, mainBody.quaternion.z, mainBody.quaternion.w);
  for (const leg of legAssemblies) {
    updateLegKinematics(leg, elapsed);
  }

  let stanceWeightSum = 0;
  for (const leg of legAssemblies) {
    stanceWeightSum += leg.state.stanceWeight;
  }
  for (const leg of legAssemblies) {
    leg.state.estimatedLoad = stanceWeightSum > 0 ? (leg.state.stanceWeight / stanceWeightSum) * totalRobotWeight : 0;
  }

  renderHud(elapsed, delta);

  for (const pair of bodyMeshPairs) {
    pair.mesh.position.set(pair.body.position.x, pair.body.position.y, pair.body.position.z);
    pair.mesh.quaternion.set(
      pair.body.quaternion.x,
      pair.body.quaternion.y,
      pair.body.quaternion.z,
      pair.body.quaternion.w
    );
  }

  updateCameraView();
  renderer.render(scene, camera);
});

window.mainBody = mainBody;
window.leg1 = leg1;
window.leg2 = leg2;
window.leg3 = leg3;
window.leg4 = leg4;
