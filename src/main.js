import "./style.css";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const canvasHost = document.getElementById("canvas-host");
const panel = document.getElementById("panel");
const panelHandle = document.getElementById("panel-handle");

const ui = {
  resolution: document.getElementById("resolution"),
  brush: document.getElementById("brush"),
  displacement: document.getElementById("displacement"),
  strength: document.getElementById("strength"),
  size: document.getElementById("size"),
  falloff: document.getElementById("falloff"),
  strengthValue: document.getElementById("strength-value"),
  sizeValue: document.getElementById("size-value"),
  falloffValue: document.getElementById("falloff-value"),
  dispAdd: document.getElementById("disp-add"),
  dispSub: document.getElementById("disp-sub"),
};

const state = {
  resolution: 1,
  brush: "default",
  direction: 1, // 1 = add, -1 = subtract
  strength: parseFloat(ui.strength.value),
  size: parseFloat(ui.size.value),
  falloff: parseFloat(ui.falloff.value),
};

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0e0f14);

const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 0, 4);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0x0f1014, 1);
canvasHost.appendChild(renderer.domElement);
renderer.domElement.style.touchAction = "none";

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.enablePan = false;

const light = new THREE.DirectionalLight(0xffffff, 1.1);
light.position.set(3, 4, 2);
scene.add(light);
const fill = new THREE.HemisphereLight(0x444657, 0x0c0c10, 0.65);
scene.add(fill);

const meshMaterial = new THREE.MeshStandardMaterial({
  color: 0x727c8f,
  roughness: 0.34,
  metalness: 0.12,
});

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const localPoint = new THREE.Vector3();
const vertex = new THREE.Vector3();
const normal = new THREE.Vector3();
const geometryCache = new Map();
let sculptMesh = null;
let isPointerDown = false;
let sculpting = false;

function buildSphereGeometry(level) {
  if (geometryCache.has(level)) {
    return geometryCache.get(level).clone();
  }

  // Start with an icosahedron and increase detail per level (Level 1 = detail 1).
  const detail = THREE.MathUtils.clamp(level, 1, 3);
  const base = new THREE.IcosahedronGeometry(1, detail);

  // Weld to keep vertices shared across faces during sculpting.
  const welded = mergeVertices(base, 1e-5);

  welded.computeVertexNormals();
  geometryCache.set(level, welded);
  return welded.clone();
}

function createMesh(level) {
  if (sculptMesh) {
    sculptMesh.geometry.dispose();
    scene.remove(sculptMesh);
  }
  const geometry = buildSphereGeometry(level);
  sculptMesh = new THREE.Mesh(geometry, meshMaterial);
  scene.add(sculptMesh);
}

createMesh(state.resolution);

function updatePointer(event) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
}

function getIntersection() {
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObject(sculptMesh, false);
  return hits.length ? hits[0] : null;
}

function applySculpt(worldPoint) {
  const geometry = sculptMesh.geometry;
  const position = geometry.attributes.position;
  const normals = geometry.attributes.normal;

  localPoint.copy(worldPoint);
  sculptMesh.worldToLocal(localPoint);

  const brushSize = state.size;
  const strength = state.strength * state.direction;
  const fallPower = 1 + state.falloff * 3.5;

  for (let i = 0; i < position.count; i++) {
    vertex.fromBufferAttribute(position, i);
    const dist = localPoint.distanceTo(vertex);
    if (dist > brushSize) continue;

    const t = Math.min(dist / brushSize, 1);
    const influence = Math.pow(1 - t, fallPower);

    normal.fromBufferAttribute(normals, i);
    vertex.addScaledVector(normal, influence * strength);
    position.setXYZ(i, vertex.x, vertex.y, vertex.z);
  }

  position.needsUpdate = true;
  geometry.computeVertexNormals();
  normals.needsUpdate = true;
  geometry.computeBoundingSphere();
}

function onPointerDown(event) {
  if (event.target.closest && event.target.closest(".ui-panel")) return;
  isPointerDown = true;
  updatePointer(event);
  const hit = getIntersection();
  sculpting = Boolean(hit);
  controls.enabled = !sculpting;
  if (hit) applySculpt(hit.point);
}

function onPointerMove(event) {
  if (!isPointerDown || !sculpting) return;
  updatePointer(event);
  const hit = getIntersection();
  if (hit) applySculpt(hit.point);
}

function onPointerUp() {
  isPointerDown = false;
  sculpting = false;
  controls.enabled = true;
}

renderer.domElement.addEventListener("pointerdown", onPointerDown);
window.addEventListener("pointermove", onPointerMove);
window.addEventListener("pointerup", onPointerUp);

function resize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
}

window.addEventListener("resize", resize);

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}

animate();

function updateSliderLabels() {
  ui.strengthValue.textContent = state.strength.toFixed(3);
  ui.sizeValue.textContent = state.size.toFixed(2);
  ui.falloffValue.textContent = state.falloff.toFixed(2);
}

function setDirectionText() {
  if (state.direction > 0) {
    ui.displacement.checked = false;
    ui.dispAdd.classList.add("active");
    ui.dispSub.classList.remove("active");
  } else {
    ui.displacement.checked = true;
    ui.dispAdd.classList.remove("active");
    ui.dispSub.classList.add("active");
  }
}

ui.resolution.addEventListener("change", (e) => {
  state.resolution = parseInt(e.target.value, 10);
  createMesh(state.resolution);
});

ui.brush.addEventListener("change", (e) => {
  state.brush = e.target.value;
});

ui.displacement.addEventListener("change", (e) => {
  state.direction = e.target.checked ? -1 : 1;
  setDirectionText();
});

ui.strength.addEventListener("input", (e) => {
  state.strength = parseFloat(e.target.value);
  updateSliderLabels();
});

ui.size.addEventListener("input", (e) => {
  state.size = parseFloat(e.target.value);
  updateSliderLabels();
});

ui.falloff.addEventListener("input", (e) => {
  state.falloff = parseFloat(e.target.value);
  updateSliderLabels();
});

updateSliderLabels();
setDirectionText();

let draggingPanel = false;
const dragOffset = { x: 0, y: 0 };

panelHandle.addEventListener("pointerdown", (event) => {
  draggingPanel = true;
  const rect = panel.getBoundingClientRect();
  dragOffset.x = event.clientX - rect.left;
  dragOffset.y = event.clientY - rect.top;
  panel.setPointerCapture(event.pointerId);
});

panelHandle.addEventListener("pointermove", (event) => {
  if (!draggingPanel) return;
  const x = event.clientX - dragOffset.x;
  const y = event.clientY - dragOffset.y;
  panel.style.left = `${x}px`;
  panel.style.top = `${y}px`;
  panel.style.right = "auto";
});

panelHandle.addEventListener("pointerup", (event) => {
  draggingPanel = false;
  panel.releasePointerCapture(event.pointerId);
});
