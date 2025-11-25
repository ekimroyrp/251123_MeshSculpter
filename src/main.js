import "./style.css";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { OBJExporter } from "three/examples/jsm/exporters/OBJExporter.js";
import { SimplifyModifier } from "three/examples/jsm/modifiers/SimplifyModifier.js";

const canvasHost = document.getElementById("canvas-host");
const panel = document.getElementById("panel");
const panelHandle = document.getElementById("panel-handle");
const panelHandleBottom = document.getElementById("panel-handle-bottom");
const overlay = document.getElementById("brush-overlay");
const overlayCircle = document.getElementById("brush-circle");
const falloffCircle = document.getElementById("falloff-circle");
const overlayDot = document.getElementById("brush-dot");
const meshStats = document.getElementById("mesh-stats");
const eraseButton = document.getElementById("erase-sculpt");
const sharpenButton = document.getElementById("sharpen-mesh");
const redoButton = document.getElementById("redo-sculpt");
const smoothButton = document.getElementById("smooth-mesh");
const subdivideButton = document.getElementById("subdivide-mesh");
const undivideButton = document.getElementById("undivide-mesh");
const zoomButton = document.getElementById("zoom-fit");
const exportButton = document.getElementById("export-obj");
const screenshotButton = document.getElementById("screenshot-btn");
const historyLimit = 50;

const ui = {
  displacement: document.getElementById("displacement"),
  strength: document.getElementById("strength"),
  size: document.getElementById("size"),
  falloff: document.getElementById("falloff"),
  strengthValue: document.getElementById("strength-value"),
  sizeValue: document.getElementById("size-value"),
  falloffValue: document.getElementById("falloff-value"),
  dispAdd: document.getElementById("disp-add"),
  dispSub: document.getElementById("disp-sub"),
  wireframe: document.getElementById("wireframe"),
  wfOn: document.getElementById("wf-on"),
  wfOff: document.getElementById("wf-off"),
};
const brushDropdown = document.getElementById("brush-dropdown");
const brushToggle = document.getElementById("brush-toggle");
const brushList = document.getElementById("brush-list");
const brushLabel = document.getElementById("brush-label");
const brushOptionsEls = Array.from(brushList.querySelectorAll(".dropdown-option"));
const materialDropdown = document.getElementById("material-dropdown");
const materialToggle = document.getElementById("material-toggle");
const materialList = document.getElementById("material-list");
const materialLabel = document.getElementById("material-label");
const materialOptionsEls = Array.from(materialList.querySelectorAll(".dropdown-option"));

const SIZE_MIN = 0.05;
const SIZE_MAX = 0.8;
const STRENGTH_MIN = 0.001;
// Widen strength so higher slider values have a noticeable effect.
const STRENGTH_MAX = 0.02;
const FALLOFF_MIN = 0;
const FALLOFF_MAX = 1;

function sizeToDisplay(size) {
  const t = (size - SIZE_MIN) / (SIZE_MAX - SIZE_MIN);
  return Math.round(1 + t * 99);
}

function displayToSize(displayValue) {
  const t = (displayValue - 1) / 99;
  return SIZE_MIN + t * (SIZE_MAX - SIZE_MIN);
}

function strengthToDisplay(strength) {
  const t = (strength - STRENGTH_MIN) / (STRENGTH_MAX - STRENGTH_MIN);
  return Math.round(1 + t * 99);
}

function displayToStrength(displayValue) {
  const t = (displayValue - 1) / 99;
  return STRENGTH_MIN + t * (STRENGTH_MAX - STRENGTH_MIN);
}

function twistDegrees(displayValue) {
  const t = (displayValue - 1) / 99;
  return 1 + t * 44; // 1..45 degrees
}

function falloffToDisplay(falloff) {
  const t = (falloff - FALLOFF_MIN) / (FALLOFF_MAX - FALLOFF_MIN);
  return Math.round(1 + t * 99);
}

function displayToFalloff(displayValue) {
  const t = (displayValue - 1) / 99;
  return FALLOFF_MIN + t * (FALLOFF_MAX - FALLOFF_MIN);
}

function getFalloffRatio() {
  // display 1 => ratio 1 (inner radius same as size), display 100 => ratio 0 (inner radius collapsed)
  return Math.max(0, 1 - (state.falloffDisplay - 1) / 99);
}

const state = {
  resolution: 10,
  brush: "sculpt",
  direction: 1, // 1 = add, -1 = subtract
  strength: displayToStrength(parseFloat(ui.strength.value)),
  strengthDisplay: parseFloat(ui.strength.value),
  size: displayToSize(parseFloat(ui.size.value)),
  sizeDisplay: parseFloat(ui.size.value),
  falloff: displayToFalloff(parseFloat(ui.falloff.value)),
  falloffDisplay: parseFloat(ui.falloff.value),
  resolutionDisplay: 10,
  wireframe: false,
  material: "clay",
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
controls.enablePan = true;
controls.mouseButtons = {
  LEFT: THREE.MOUSE.ROTATE,
  MIDDLE: THREE.MOUSE.DOLLY,
  RIGHT: THREE.MOUSE.PAN,
};
renderer.domElement.addEventListener("contextmenu", (e) => e.preventDefault());

const light = new THREE.DirectionalLight(0xffffff, 1.15);
light.position.set(3, 4, 2);
scene.add(light);
// Fill and ambient to keep the backside visible.
const fill = new THREE.HemisphereLight(0x4d5268, 0x0f1016, 1.25);
scene.add(fill);
const ambient = new THREE.AmbientLight(0x1e222c, 0.5);
scene.add(ambient);
// Gentle rim from behind to lift silhouettes without flattening.
const rim = new THREE.DirectionalLight(0x9aa9c8, 0.55);
rim.position.set(-3, -2, -2);
scene.add(rim);

const meshMaterial = new THREE.MeshStandardMaterial({
  color: 0x727c8f,
  roughness: 0.34,
  metalness: 0.12,
});
const wireMaterial = new THREE.MeshBasicMaterial({
  color: 0x555a63,
  wireframe: true,
  transparent: true,
  opacity: 0.7,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1,
});

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const screenPos = new THREE.Vector2();
const tempVec = new THREE.Vector3();
const localPoint = new THREE.Vector3();
const vertex = new THREE.Vector3();
const normal = new THREE.Vector3();
const radialDir = new THREE.Vector3();
const tempQuat = new THREE.Quaternion();
const strokePoint = new THREE.Vector3();
const geometryCache = new Map();
let sculptMesh = null;
let wireframeMesh = null;
let isPointerDown = false;
let sculpting = false;
let lastStrokePoint = null;
let adjacencyMap = null;
let strokeModified = false;
const history = [];
const redoStack = [];

function buildSphereGeometry(level) {
  if (geometryCache.has(level)) {
    return geometryCache.get(level).clone();
  }

  // Start with an icosahedron and increase detail per level (Level 1 = detail 1).
  const detail = THREE.MathUtils.clamp(level, 1, 40);
  const base = new THREE.IcosahedronGeometry(1, detail);

  // Remove UV seam duplication so weld can collapse shared positions.
  base.deleteAttribute("uv");

  // Weld to keep vertices shared across faces during sculpting.
  const welded = mergeVertices(base, 1e-3);
  welded.deleteAttribute("normal");
  welded.computeVertexNormals();
  welded.computeBoundingSphere();
  const position = welded.getAttribute("position");
  position.setUsage(THREE.DynamicDrawUsage);
  if (welded.index) {
    welded.index.setUsage(THREE.DynamicDrawUsage);
    welded.index.needsUpdate = true;
  }

  geometryCache.set(level, welded);
  return welded.clone();
}

function createMesh(level) {
  if (sculptMesh) {
    sculptMesh.geometry.dispose();
    scene.remove(sculptMesh);
  }
  if (wireframeMesh) {
    scene.remove(wireframeMesh);
  }
  const geometry = buildSphereGeometry(level);
  sculptMesh = new THREE.Mesh(geometry, meshMaterial);
  wireframeMesh = new THREE.Mesh(geometry, wireMaterial);
  wireframeMesh.visible = state.wireframe;

  scene.add(sculptMesh);
  scene.add(wireframeMesh);

  adjacencyMap = buildAdjacency(geometry);
  history.length = 0;
  pushHistory();
  updateMeshStats();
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

function worldToScreen(vec) {
  tempVec.copy(vec).project(camera);
  screenPos.x = (tempVec.x * 0.5 + 0.5) * renderer.domElement.clientWidth;
  screenPos.y = (-tempVec.y * 0.5 + 0.5) * renderer.domElement.clientHeight;
  return screenPos.clone();
}

function buildAdjacency(geometry) {
  const adj = new Map();
  const index = geometry.index;
  if (!index) return adj;
  const arr = index.array;
  for (let i = 0; i < arr.length; i += 3) {
    const a = arr[i];
    const b = arr[i + 1];
    const c = arr[i + 2];
    [[a, b], [b, c], [c, a]].forEach(([u, v]) => {
      if (!adj.has(u)) adj.set(u, new Set());
      adj.get(u).add(v);
    });
  }
  return adj;
}

function snapshotGeometry() {
  const geom = sculptMesh.geometry;
  return {
    position: Float32Array.from(geom.attributes.position.array),
    index: geom.index ? Uint32Array.from(geom.index.array) : null,
  };
}

function restoreGeometry(snapshot) {
  if (!snapshot) return;
  const current = sculptMesh.geometry;
  const sameLength =
    current.attributes.position &&
    current.attributes.position.array.length === snapshot.position.length;

  if (sameLength) {
    current.attributes.position.array.set(snapshot.position);
    current.attributes.position.needsUpdate = true;
    current.computeVertexNormals();
    current.computeBoundingSphere();
    current.attributes.normal.needsUpdate = true;
    wireframeMesh.geometry.attributes.position.array.set(snapshot.position);
    wireframeMesh.geometry.attributes.position.needsUpdate = true;
    adjacencyMap = buildAdjacency(current);
    return;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute(
    "position",
    new THREE.BufferAttribute(Float32Array.from(snapshot.position), 3).setUsage(
      THREE.DynamicDrawUsage,
    ),
  );
  if (snapshot.index) {
    const indexAttr = new THREE.BufferAttribute(
      Uint32Array.from(snapshot.index),
      1,
    ).setUsage(THREE.DynamicDrawUsage);
    geom.setIndex(indexAttr);
  }
  geom.computeVertexNormals();
  geom.computeBoundingSphere();

  sculptMesh.geometry.dispose();
  sculptMesh.geometry = geom;
  wireframeMesh.geometry = geom;
  adjacencyMap = buildAdjacency(geom);
  updateMeshStats();
}

function findCoarserSnapshot() {
  if (!history.length) return null;
  const currentLen = sculptMesh.geometry.attributes.position.array.length;
  for (let i = history.length - 1; i >= 0; i--) {
    const snap = history[i];
    if (snap.position.length < currentLen) {
      return snap;
    }
  }
  return null;
}

function pushHistory() {
  if (!sculptMesh) return;
  if (history.length >= historyLimit) history.shift();
  history.push(snapshotGeometry());
  redoStack.length = 0;
}

function updateMeshStats() {
  if (!meshStats) return;
  if (!sculptMesh || !sculptMesh.geometry) {
    meshStats.textContent = "Faces: -- | Vertices: --";
    return;
  }
  const geometry = sculptMesh.geometry;
  const positionAttr = geometry.getAttribute("position");
  const verts = positionAttr ? positionAttr.count : 0;
  const faces = geometry.index ? geometry.index.count / 3 : Math.floor(verts / 3);
  meshStats.textContent = `Faces: ${Math.round(faces)} | Vertices: ${verts}`;
}

function updateOverlay(hit) {
  if (!hit) {
    overlayCircle.style.opacity = "0";
    falloffCircle.style.opacity = "0";
    overlayDot.style.opacity = "0";
    return;
  }
  const center = worldToScreen(hit.point);

  // Build a tangent direction for the brush radius on the surface.
  normal.copy(hit.face.normal).transformDirection(sculptMesh.matrixWorld);
  const fallback = Math.abs(normal.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3().crossVectors(normal, fallback).normalize();
  tangent.multiplyScalar(state.size);

  const edgeWorld = tempVec.copy(hit.point).add(tangent);
  const edge = worldToScreen(edgeWorld);

  const radius = Math.hypot(edge.x - center.x, edge.y - center.y);

  overlay.setAttribute("width", `${renderer.domElement.clientWidth}`);
  overlay.setAttribute("height", `${renderer.domElement.clientHeight}`);
  overlayCircle.setAttribute("cx", `${center.x}`);
  overlayCircle.setAttribute("cy", `${center.y}`);
  overlayCircle.setAttribute("r", `${radius}`);
  overlayCircle.style.opacity = "1";

  // Falloff circle shrinks from size radius (display 1) to 0 (display 100).
  const falloffRatio = getFalloffRatio(); // 1 -> full, 100 -> 0
  const falloffRadius = Math.max(0, radius * falloffRatio);
  falloffCircle.setAttribute("cx", `${center.x}`);
  falloffCircle.setAttribute("cy", `${center.y}`);
  falloffCircle.setAttribute("r", `${falloffRadius}`);
  falloffCircle.style.opacity = falloffRadius > 0 ? "1" : "0";

  overlayDot.setAttribute("cx", `${center.x}`);
  overlayDot.setAttribute("cy", `${center.y}`);
  overlayDot.setAttribute("r", "4");
  overlayDot.style.opacity = "1";
}

function applyRelax(affected, geometry) {
  if (!adjacencyMap || !affected || !affected.size) return;
  const position = geometry.attributes.position;
  const newPositions = new Map();
  affected.forEach((idx) => {
    const neighbors = adjacencyMap.get(idx);
    if (!neighbors || neighbors.size === 0) return;
    vertex.fromBufferAttribute(position, idx);
    const avg = new THREE.Vector3();
    neighbors.forEach((n) => {
      tempVec.fromBufferAttribute(position, n);
      avg.add(tempVec);
    });
    avg.divideScalar(neighbors.size);
    const smoothed = vertex.clone().lerp(avg, 0.35);
    newPositions.set(idx, smoothed);
  });
  newPositions.forEach((vec, idx) => {
    position.setXYZ(idx, vec.x, vec.y, vec.z);
  });
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  geometry.attributes.normal.needsUpdate = true;
}

function applySmoothing(iterations) {
  if (!adjacencyMap || iterations <= 0) return;
  const geometry = sculptMesh.geometry;
  const position = geometry.attributes.position;
  const temp = new Map();
  for (let iter = 0; iter < iterations; iter++) {
    temp.clear();
    for (let i = 0; i < position.count; i++) {
      const neighbors = adjacencyMap.get(i);
      if (!neighbors || neighbors.size === 0) continue;
      vertex.fromBufferAttribute(position, i);
      const avg = new THREE.Vector3();
      neighbors.forEach((n) => {
        tempVec.fromBufferAttribute(position, n);
        avg.add(tempVec);
      });
      avg.divideScalar(neighbors.size);
      temp.set(i, vertex.clone().lerp(avg, 0.35));
    }
    temp.forEach((vec, idx) => {
      position.setXYZ(idx, vec.x, vec.y, vec.z);
    });
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  geometry.attributes.normal.needsUpdate = true;
}

function applySharpening(iterations) {
  if (!adjacencyMap || iterations <= 0) return;
  const geometry = sculptMesh.geometry;
  const position = geometry.attributes.position;
  const temp = new Map();
  const strength = 0.35;

  for (let iter = 0; iter < iterations; iter++) {
    temp.clear();
    for (let i = 0; i < position.count; i++) {
      const neighbors = adjacencyMap.get(i);
      if (!neighbors || neighbors.size === 0) continue;
      vertex.fromBufferAttribute(position, i);
      const avg = new THREE.Vector3();
      neighbors.forEach((n) => {
        tempVec.fromBufferAttribute(position, n);
        avg.add(tempVec);
      });
      avg.divideScalar(neighbors.size);
      // Push away from the average to sharpen local detail.
      const sharpened = vertex.clone().add(vertex.clone().sub(avg).multiplyScalar(strength));
      temp.set(i, sharpened);
    }

    temp.forEach((vec, idx) => {
      position.setXYZ(idx, vec.x, vec.y, vec.z);
    });
  }

  position.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  geometry.attributes.normal.needsUpdate = true;
}

function subdivideGeometryOnce(geometry) {
  const nonIndexed = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  const positions = nonIndexed.getAttribute("position");
  const len = positions.count;
  const verts = [];
  for (let i = 0; i < len; i++) {
    verts.push(new THREE.Vector3().fromBufferAttribute(positions, i));
  }

  const newVerts = [];
  for (let i = 0; i < verts.length; i += 3) {
    const v0 = verts[i];
    const v1 = verts[i + 1];
    const v2 = verts[i + 2];
    const m01 = v0.clone().add(v1).multiplyScalar(0.5);
    const m12 = v1.clone().add(v2).multiplyScalar(0.5);
    const m20 = v2.clone().add(v0).multiplyScalar(0.5);
    newVerts.push(v0, m01, m20);
    newVerts.push(v1, m12, m01);
    newVerts.push(v2, m20, m12);
    newVerts.push(m01, m12, m20);
  }

  const array = new Float32Array(newVerts.length * 3);
  newVerts.forEach((v, idx) => {
    array[idx * 3] = v.x;
    array[idx * 3 + 1] = v.y;
    array[idx * 3 + 2] = v.z;
  });

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(array, 3));
  const merged = mergeVertices(g, 1e-3);
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  const posAttr = merged.getAttribute("position");
  posAttr.setUsage(THREE.DynamicDrawUsage);
  if (merged.index) {
    merged.index.setUsage(THREE.DynamicDrawUsage);
    merged.index.needsUpdate = true;
  }
  return merged;
}

function remeshUniform(geometry) {
  const currentFaces = geometry.index ? geometry.index.count / 3 : geometry.attributes.position.count / 3;
  const targetFaces = Math.max(Math.floor(currentFaces * 0.25), 40);

  // Choose icosahedron detail so face count is close to targetFaces.
  let detail = 0;
  let faces = 20;
  while (faces < targetFaces && detail < 6) {
    detail += 1;
    faces = 20 * Math.pow(4, detail);
  }

  const srcPos = geometry.attributes.position;
  const srcVerts = [];
  for (let i = 0; i < srcPos.count; i++) {
    srcVerts.push(new THREE.Vector3().fromBufferAttribute(srcPos, i));
  }

  const base = new THREE.IcosahedronGeometry(1, detail);
  const dstPos = base.getAttribute("position");
  const temp = new THREE.Vector3();

  for (let i = 0; i < dstPos.count; i++) {
    temp.fromBufferAttribute(dstPos, i).normalize(); // base sphere direction
    let nearest = srcVerts[0];
    let best = Number.POSITIVE_INFINITY;
    for (let j = 0; j < srcVerts.length; j++) {
      const d = temp.distanceToSquared(srcVerts[j]);
      if (d < best) {
        best = d;
        nearest = srcVerts[j];
      }
    }
    dstPos.setXYZ(i, nearest.x, nearest.y, nearest.z);
  }

  const welded = mergeVertices(base, 1e-3);
  const posAttr = welded.getAttribute("position");
  posAttr.setUsage(THREE.DynamicDrawUsage);
  if (welded.index) {
    welded.index.setUsage(THREE.DynamicDrawUsage);
    welded.index.needsUpdate = true;
  }
  welded.computeVertexNormals();
  welded.computeBoundingSphere();
  return welded;
}

function applySubdivision() {
  if (!sculptMesh) return;
  const faces = sculptMesh.geometry.index
    ? sculptMesh.geometry.index.count / 3
    : sculptMesh.geometry.attributes.position.count / 3;
  if (faces >= 150000) return;
  const merged = subdivideGeometryOnce(sculptMesh.geometry);
  sculptMesh.geometry.dispose();
  sculptMesh.geometry = merged;
  wireframeMesh.geometry = merged;
  adjacencyMap = buildAdjacency(merged);
  pushHistory();
  updateMeshStats();
}

function applyUndivide() {
  if (!sculptMesh) return;
  const positionAttr = sculptMesh.geometry.getAttribute("position");
  if (!positionAttr) return;
  const vertCount = positionAttr.count;
  const faces = sculptMesh.geometry.index
    ? sculptMesh.geometry.index.count / 3
    : vertCount / 3;
  if (faces <= 2500) return;

  // Remove 75% of vertices (at least 1), but never more than the mesh has minus a small safety margin.
  const removeCount = Math.min(Math.max(Math.floor(vertCount * 0.75), 1), Math.max(vertCount - 8, 0));
  if (removeCount <= 0) return;

  // Normalize geometry for the modifier: welded, indexed if possible.
  const mergedInput = mergeVertices(sculptMesh.geometry.clone(), 1e-5);
  const modifier = new SimplifyModifier();
  const simplified = modifier.modify(mergedInput, removeCount);
  const merged = mergeVertices(simplified, 1e-3);
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  const p = merged.getAttribute("position");
  p.setUsage(THREE.DynamicDrawUsage);
  if (merged.index) {
    merged.index.setUsage(THREE.DynamicDrawUsage);
    merged.index.needsUpdate = true;
  }

  sculptMesh.geometry.dispose();
  sculptMesh.geometry = merged;
  wireframeMesh.geometry = merged;
  adjacencyMap = buildAdjacency(merged);
  updateMeshStats();
}

function applySculpt(worldPoint, strengthOverride, affectedSet) {
  const geometry = sculptMesh.geometry;
  const position = geometry.attributes.position;
  const normals = geometry.attributes.normal;

  localPoint.copy(worldPoint);
  sculptMesh.worldToLocal(localPoint);

  const brushSize = state.size;
  const strength = (strengthOverride ?? state.strength) * state.direction;
  const falloffRatio = getFalloffRatio();
  const innerRadius = brushSize * falloffRatio;

  for (let i = 0; i < position.count; i++) {
    vertex.fromBufferAttribute(position, i);
    const dist = localPoint.distanceTo(vertex);
    if (dist > brushSize) continue;

    let influence = 1;
    if (brushSize > innerRadius) {
      if (dist > innerRadius) {
        const t = (dist - innerRadius) / (brushSize - innerRadius);
        const smooth = 1 - t;
        influence = Math.max(0, smooth);
      }
    }

    if (influence > 0) {
      if (state.brush === "blend") {
        const neighbors = adjacencyMap.get(i);
        if (neighbors && neighbors.size) {
          const avg = new THREE.Vector3();
          neighbors.forEach((n) => {
            tempVec.fromBufferAttribute(position, n);
            avg.add(tempVec);
          });
          avg.divideScalar(neighbors.size);
          const smoothStrength = Math.min(0.99, (strengthOverride ?? state.strengthDisplay) / 100);
          const blend = smoothStrength * influence;
          vertex.fromBufferAttribute(position, i);
          if (state.direction > 0) {
            // Out: normal smoothing
            vertex.lerp(avg, blend);
          } else {
            // In: sharpen by pushing away from average
            const sharpen = avg.clone().sub(vertex).multiplyScalar(-blend);
            vertex.add(sharpen);
          }
          position.setXYZ(i, vertex.x, vertex.y, vertex.z);
          affectedSet?.add(i);
          strokeModified = true;
        }
      } else if (state.brush === "twist") {
        normal.fromBufferAttribute(normals, i).normalize();
        vertex.sub(localPoint);
        const twistSign = -state.direction; // flip so Out = clockwise, In = counter-clockwise
        const angle = THREE.MathUtils.degToRad(
          twistDegrees(strengthOverride ?? state.strengthDisplay) * influence * twistSign,
        );
        tempQuat.setFromAxisAngle(normal, angle);
        vertex.applyQuaternion(tempQuat).add(localPoint);
        position.setXYZ(i, vertex.x, vertex.y, vertex.z);
        affectedSet?.add(i);
        strokeModified = true;
      } else if (state.brush === "inflate") {
        normal.fromBufferAttribute(normals, i).normalize();
        // For Out, blend normal with radial to balloon; for In, stay on the inverted normal to avoid pinching.
        const dispSign = Math.sign(strength || 1);
        if (dispSign > 0) {
          radialDir.copy(vertex).sub(localPoint);
          if (radialDir.lengthSq() > 1e-6) {
            radialDir.normalize();
            normal.addScaledVector(radialDir, 1.6).normalize();
          }
        }
        // Stronger inflation with a larger clamp so it visibly balloons.
        const absStrength = Math.abs(strength);
        const radialBoost = Math.max(0, 1 - dist / brushSize);
        const maxStep = brushSize * 1.6;
        // Slightly non-linear falloff to keep the center punchier.
        const shapedInfluence = influence * influence;
        const delta = THREE.MathUtils.clamp(
          shapedInfluence * absStrength * (3.0 + radialBoost * 3.5),
          0,
          maxStep,
        );
        vertex.addScaledVector(normal, delta * dispSign);
        position.setXYZ(i, vertex.x, vertex.y, vertex.z);
        affectedSet?.add(i);
        strokeModified = true;
      } else {
        normal.fromBufferAttribute(normals, i);
        vertex.addScaledVector(normal, influence * strength);
        position.setXYZ(i, vertex.x, vertex.y, vertex.z);
        affectedSet?.add(i);
        strokeModified = true;
      }
    }
  }

  position.needsUpdate = true;
  geometry.computeVertexNormals();
  normals.needsUpdate = true;
  geometry.computeBoundingSphere();
}

function applyInterpolatedStroke(prev, current) {
  const distance = prev.distanceTo(current);
  if (distance === 0) {
    applySculpt(current);
    return;
  }

  const spacing = Math.max(0.002, state.size * 0.08);
  const steps = Math.max(6, Math.ceil(distance / spacing));
  const strengthPerStep =
    state.brush === "blend" || state.brush === "twist"
      ? state.strengthDisplay / steps
      : state.strength / steps;
  const affected = new Set();
  const samples = [];

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    samples.push(strokePoint.clone().lerpVectors(prev, current, t));
  }

  // Smooth samples by blending with the previous two to reduce spikes on slow drags.
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i];
    const b = i > 0 ? samples[i - 1] : null;
    const c = i > 1 ? samples[i - 2] : null;
    const blended = new THREE.Vector3();
    let count = 1;
    blended.add(a);
    if (b) {
      blended.add(b);
      count++;
    }
    if (c) {
      blended.add(c);
      count++;
    }
    blended.divideScalar(count);
    applySculpt(blended, strengthPerStep, affected);
  }

  applyRelax(affected, sculptMesh.geometry);
}

function onPointerDown(event) {
  if (event.target.closest && event.target.closest(".ui-panel")) return;
  isPointerDown = true;
  strokeModified = false;
  updatePointer(event);
  const hit = getIntersection();
  sculpting = Boolean(hit);
  controls.enabled = !sculpting;
  lastStrokePoint = hit ? hit.point.clone() : null;
  if (hit) {
    const affected = new Set();
    applySculpt(hit.point, undefined, affected);
    applyRelax(affected, sculptMesh.geometry);
  }
  updateOverlay(hit);
}

function onPointerMove(event) {
  if (event.target.closest && event.target.closest(".ui-panel")) {
    updateOverlay(null);
    return;
  }
  updatePointer(event);
  const hit = getIntersection();

  if (isPointerDown && sculpting && hit) {
    if (lastStrokePoint) {
      applyInterpolatedStroke(lastStrokePoint, hit.point);
    } else {
      applySculpt(hit.point);
    }
    lastStrokePoint = hit.point.clone();
  }

  updateOverlay(hit);
}

function onPointerUp(event) {
  isPointerDown = false;
  sculpting = false;
  controls.enabled = true;
  updatePointer(event);
  updateOverlay(getIntersection());
  lastStrokePoint = null;
  if (strokeModified) {
    pushHistory();
    strokeModified = false;
  }
}

renderer.domElement.addEventListener("pointerdown", onPointerDown);
window.addEventListener("pointermove", onPointerMove);
window.addEventListener("pointerup", onPointerUp);
renderer.domElement.addEventListener("pointerleave", () => updateOverlay(null));

function resize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
  overlay.setAttribute("width", `${width}`);
  overlay.setAttribute("height", `${height}`);
}

window.addEventListener("resize", resize);

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}

animate();

function updateSliderLabels() {
  ui.strengthValue.textContent = state.strengthDisplay.toFixed(0);
  ui.sizeValue.textContent = state.sizeDisplay.toFixed(0);
  ui.falloffValue.textContent = state.falloffDisplay.toFixed(0);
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

const brushOptions = brushOptionsEls.map((el) => ({
  value: el.dataset.value,
  label: el.textContent.trim(),
  el,
}));
brushOptions.forEach((opt) => opt.el.setAttribute("tabindex", "-1"));
let brushOpen = false;
const materialOptions = materialOptionsEls.map((el) => ({
  value: el.dataset.value,
  label: el.textContent.trim(),
  el,
}));
materialOptions.forEach((opt) => opt.el.setAttribute("tabindex", "-1"));
let materialOpen = false;

function closeBrushDropdown() {
  brushOpen = false;
  brushDropdown.classList.remove("open");
  brushToggle.setAttribute("aria-expanded", "false");
  brushOptionsEls.forEach((el) => el.classList.remove("focused"));
}

function setBrush(value, close = true) {
  state.brush = value;
  brushOptions.forEach((opt) => {
    const selected = opt.value === value;
    opt.el.classList.toggle("selected", selected);
    opt.el.setAttribute("aria-selected", selected);
    if (selected) {
      brushLabel.textContent = opt.label;
    }
  });
  if (close) closeBrushDropdown();
}

function openBrushDropdown() {
  brushOpen = true;
  brushDropdown.classList.add("open");
  brushToggle.setAttribute("aria-expanded", "true");
}

function focusBrushOption(index) {
  const clamped = THREE.MathUtils.clamp(index, 0, brushOptions.length - 1);
  brushOptionsEls.forEach((el, i) => el.classList.toggle("focused", i === clamped));
  brushOptions[clamped].el.focus();
}

brushToggle.addEventListener("click", (e) => {
  e.preventDefault();
  if (brushOpen) {
    closeBrushDropdown();
    return;
  }
  openBrushDropdown();
  const selectedIdx = brushOptions.findIndex((o) => o.value === state.brush);
  focusBrushOption(selectedIdx >= 0 ? selectedIdx : 0);
});

brushToggle.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === " " || e.key === "Enter") {
    e.preventDefault();
    if (!brushOpen) openBrushDropdown();
    const selectedIdx = brushOptions.findIndex((o) => o.value === state.brush);
    focusBrushOption(selectedIdx >= 0 ? selectedIdx : 0);
  }
  if (e.key === "Escape") {
    closeBrushDropdown();
  }
});

brushList.addEventListener("keydown", (e) => {
  const focusedIdx = brushOptions.findIndex((o) => o.el.classList.contains("focused"));
  if (e.key === "ArrowDown") {
    e.preventDefault();
    focusBrushOption(focusedIdx + 1);
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    focusBrushOption(focusedIdx - 1);
  } else if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    const idx = focusedIdx >= 0 ? focusedIdx : brushOptions.findIndex((o) => o.value === state.brush);
    setBrush(brushOptions[Math.max(idx, 0)].value);
  } else if (e.key === "Escape") {
    closeBrushDropdown();
    brushToggle.focus();
  }
});

brushOptions.forEach((opt) => {
  opt.el.addEventListener("pointerdown", (e) => e.preventDefault());
  opt.el.addEventListener("click", () => setBrush(opt.value));
});

window.addEventListener("pointerdown", (e) => {
  if (brushOpen && !brushDropdown.contains(e.target)) {
    closeBrushDropdown();
  }
});

function closeMaterialDropdown() {
  materialOpen = false;
  materialDropdown.classList.remove("open");
  materialToggle.setAttribute("aria-expanded", "false");
  materialOptionsEls.forEach((el) => el.classList.remove("focused"));
}

function setMaterial(value, close = true) {
  state.material = value;
  materialOptions.forEach((opt) => {
    const selected = opt.value === value;
    opt.el.classList.toggle("selected", selected);
    opt.el.setAttribute("aria-selected", selected);
    if (selected) {
      materialLabel.textContent = opt.label;
    }
  });
  applyMaterial();
  if (close) closeMaterialDropdown();
}

function openMaterialDropdown() {
  materialOpen = true;
  materialDropdown.classList.add("open");
  materialToggle.setAttribute("aria-expanded", "true");
}

function focusMaterialOption(index) {
  const clamped = THREE.MathUtils.clamp(index, 0, materialOptions.length - 1);
  materialOptionsEls.forEach((el, i) => el.classList.toggle("focused", i === clamped));
  materialOptions[clamped].el.focus();
}

materialToggle.addEventListener("click", (e) => {
  e.preventDefault();
  if (materialOpen) {
    closeMaterialDropdown();
    return;
  }
  openMaterialDropdown();
  const selectedIdx = materialOptions.findIndex((o) => o.value === state.material);
  focusMaterialOption(selectedIdx >= 0 ? selectedIdx : 0);
});

materialToggle.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === " " || e.key === "Enter") {
    e.preventDefault();
    if (!materialOpen) openMaterialDropdown();
    const selectedIdx = materialOptions.findIndex((o) => o.value === state.material);
    focusMaterialOption(selectedIdx >= 0 ? selectedIdx : 0);
  }
  if (e.key === "Escape") {
    closeMaterialDropdown();
  }
});

materialList.addEventListener("keydown", (e) => {
  const focusedIdx = materialOptions.findIndex((o) => o.el.classList.contains("focused"));
  if (e.key === "ArrowDown") {
    e.preventDefault();
    focusMaterialOption(focusedIdx + 1);
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    focusMaterialOption(focusedIdx - 1);
  } else if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    const idx =
      focusedIdx >= 0 ? focusedIdx : materialOptions.findIndex((o) => o.value === state.material);
    setMaterial(materialOptions[Math.max(idx, 0)].value);
  } else if (e.key === "Escape") {
    closeMaterialDropdown();
    materialToggle.focus();
  }
});

materialOptions.forEach((opt) => {
  opt.el.addEventListener("pointerdown", (e) => e.preventDefault());
  opt.el.addEventListener("click", () => setMaterial(opt.value));
});

window.addEventListener("pointerdown", (e) => {
  if (materialOpen && !materialDropdown.contains(e.target)) {
    closeMaterialDropdown();
  }
});

function syncWireframeToggle() {
  ui.wireframe.checked = !state.wireframe;
  ui.wfOn.classList.toggle("active", state.wireframe);
  ui.wfOff.classList.toggle("active", !state.wireframe);
  if (wireframeMesh) {
    wireframeMesh.visible = state.wireframe;
  }
}

function applyMaterial() {
  if (state.material === "dark") {
    meshMaterial.color.set(0x727c8f);
    meshMaterial.roughness = 0.34;
    meshMaterial.metalness = 0.12;
  } else if (state.material === "light") {
    meshMaterial.color.set(0xd6d9e0);
    meshMaterial.roughness = 0.28;
    meshMaterial.metalness = 0.06;
  } else if (state.material === "clay") {
    meshMaterial.color.set(0xff8282);
    meshMaterial.roughness = 0.42;
    meshMaterial.metalness = 0.04;
  }
  meshMaterial.needsUpdate = true;
  if (sculptMesh) {
    sculptMesh.material = meshMaterial;
  }
}

function updateRangeFill(input) {
  const min = parseFloat(input.min);
  const max = parseFloat(input.max);
  const val = parseFloat(input.value);
  const pct = ((val - min) / (max - min)) * 100;
  input.style.setProperty("--val", `${pct}%`);
}

ui.displacement.addEventListener("change", (e) => {
  state.direction = e.target.checked ? -1 : 1;
  setDirectionText();
});

ui.strength.addEventListener("input", (e) => {
  state.strengthDisplay = parseFloat(e.target.value);
  state.strength = displayToStrength(state.strengthDisplay);
  updateSliderLabels();
  updateRangeFill(ui.strength);
});

ui.size.addEventListener("input", (e) => {
  state.sizeDisplay = parseFloat(e.target.value);
  state.size = displayToSize(state.sizeDisplay);
  updateSliderLabels();
  updateRangeFill(ui.size);
});

ui.falloff.addEventListener("input", (e) => {
  state.falloffDisplay = parseFloat(e.target.value);
  state.falloff = displayToFalloff(state.falloffDisplay);
  updateSliderLabels();
  updateRangeFill(ui.falloff);
});

ui.wireframe.addEventListener("change", (e) => {
  state.wireframe = !e.target.checked;
  syncWireframeToggle();
});

setBrush(state.brush, false);
setMaterial(state.material, false);
updateSliderLabels();
setDirectionText();
syncWireframeToggle();
updateRangeFill(ui.strength);
updateRangeFill(ui.size);
updateRangeFill(ui.falloff);

let draggingPanel = false;
const dragOffset = { x: 0, y: 0 };
const resetButton = document.getElementById("reset-view");

function beginDrag(event) {
  const rect = panel.getBoundingClientRect();
  // Seed explicit position so it does not jump from right-anchored defaults.
  panel.style.left = `${rect.left}px`;
  panel.style.top = `${rect.top}px`;
  panel.style.right = "auto";
  panel.style.bottom = "auto";

  draggingPanel = true;
  dragOffset.x = event.clientX - rect.left;
  dragOffset.y = event.clientY - rect.top;
}

panelHandle.addEventListener("pointerdown", beginDrag);
panelHandleBottom.addEventListener("pointerdown", beginDrag);

window.addEventListener("pointermove", (event) => {
  if (!draggingPanel) return;
  const x = event.clientX - dragOffset.x;
  const y = event.clientY - dragOffset.y;
  panel.style.left = `${x}px`;
  panel.style.top = `${y}px`;
});

window.addEventListener("pointerup", () => {
  draggingPanel = false;
});

window.addEventListener("pointercancel", () => {
  draggingPanel = false;
});

function frameMesh() {
  if (!sculptMesh || !sculptMesh.geometry.boundingSphere) {
    return;
  }
  sculptMesh.geometry.computeBoundingSphere();
  const sphere = sculptMesh.geometry.boundingSphere;
  const center = sphere.center;
  const radius = Math.max(0.1, sphere.radius);
  const distance = radius * 3.5;

  controls.target.copy(center);
  camera.position.copy(center).add(new THREE.Vector3(0, 0, distance));
  camera.lookAt(center);
  controls.update();
}

function resetMesh() {
  const geometry = buildSphereGeometry(state.resolution);
  if (!sculptMesh || !wireframeMesh) {
    sculptMesh = new THREE.Mesh(geometry, meshMaterial);
    wireframeMesh = new THREE.Mesh(geometry, wireMaterial);
    scene.add(sculptMesh);
    scene.add(wireframeMesh);
  } else {
    sculptMesh.geometry.dispose();
    sculptMesh.geometry = geometry;
    wireframeMesh.geometry = geometry;
  }
  wireframeMesh.visible = state.wireframe;
  adjacencyMap = buildAdjacency(geometry);
  updateMeshStats();
}

function zoomToFit() {
  if (!sculptMesh || !sculptMesh.geometry.boundingSphere) {
    return;
  }
  sculptMesh.geometry.computeBoundingSphere();
  const sphere = sculptMesh.geometry.boundingSphere;
  const center = sphere.center.clone();
  const radius = Math.max(0.1, sphere.radius);

  const vfov = THREE.MathUtils.degToRad(camera.fov);
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
  const distV = radius / Math.tan(vfov / 2);
  const distH = radius / Math.tan(hfov / 2);
  const distance = Math.max(distV, distH) * 1.05; // slight padding

  controls.target.copy(center);
  camera.position.copy(center).add(new THREE.Vector3(0, 0, distance));
  camera.lookAt(center);
  controls.update();
}

resetButton.addEventListener("click", () => {
  frameMesh();
  updateOverlay(getIntersection());
});

zoomButton.addEventListener("click", () => {
  zoomToFit();
  updateOverlay(getIntersection());
});

eraseButton.addEventListener("click", () => {
  if (history.length <= 1) return;
  const current = history.pop();
  if (current) redoStack.push(current);
  const snapshot = history[history.length - 1];
  restoreGeometry(snapshot);
  updateOverlay(null);
  updateMeshStats();
});

redoButton.addEventListener("click", () => {
  if (!redoStack.length) return;
  const snapshot = redoStack.pop();
  if (!snapshot) return;
  if (history.length >= historyLimit) history.shift();
  history.push(snapshot);
  restoreGeometry(snapshot);
  updateOverlay(getIntersection());
  updateMeshStats();
});

smoothButton.addEventListener("click", () => {
  applySmoothing(1);
  pushHistory();
});

sharpenButton.addEventListener("click", () => {
  applySharpening(1);
  pushHistory();
});

subdivideButton.addEventListener("click", () => {
  pushHistory();
  applySubdivision();
  updateOverlay(getIntersection());
});

undivideButton.addEventListener("click", () => {
  pushHistory();
  resetMesh();
  pushHistory();
  updateOverlay(getIntersection());
});

function exportOBJ() {
  if (!sculptMesh) return;
  const exporter = new OBJExporter();
  sculptMesh.updateMatrixWorld(true);
  const objData = exporter.parse(sculptMesh);
  const blob = new Blob([objData], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  link.download = `meshsculpter-${stamp}.obj`;
  link.href = url;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function exportScreenshot() {
  if (!renderer || !renderer.domElement) return;
  renderer.render(scene, camera);
  const dataURL = renderer.domElement.toDataURL("image/png");
  const link = document.createElement("a");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  link.download = `meshsculpter-screenshot-${stamp}.png`;
  link.href = dataURL;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

exportButton.addEventListener("click", exportOBJ);
screenshotButton.addEventListener("click", exportScreenshot);
