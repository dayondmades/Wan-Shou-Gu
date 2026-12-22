import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';

// Change this to test other models, e.g. '/models/doge.glb'
const MODEL_URL = '/models/elder-shiba.glb';

const statusEl = document.getElementById('status');
const clipSelect = document.getElementById('clips');
const morphBox = document.getElementById('morphs');
const statsEl = document.getElementById('stats');
const wireBtn = document.getElementById('wire');

// Renderer, scene, camera
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x20242b);

const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.05, 100);
camera.position.set(1.2, 1.3, 3.2);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.8, 0);
controls.enableDamping = true;
controls.update();

// Lighting: soft sky light plus one shadow-casting sun
scene.add(new THREE.HemisphereLight(0xffffff, 0x444455, 1.2));
const sun = new THREE.DirectionalLight(0xfff1dd, 2.2);
sun.position.set(3, 5, 2);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
scene.add(sun);

// Ground
const ground = new THREE.Mesh(
  new THREE.CircleGeometry(4, 64),
  new THREE.MeshStandardMaterial({ color: 0x3a3f4a, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Model loading (Draco-compressed GLB supported)
const draco = new DRACOLoader();
draco.setDecoderPath('https://www.gstatic.com/draco/v1/decoders/');
const loader = new GLTFLoader();
loader.setDRACOLoader(draco);

let mixer = null;
let actions = {};
let current = null;
let wire = false;
let modelStats = '';

loader.load(
  MODEL_URL,
  (gltf) => {
    const model = gltf.scene;
    scene.add(model);

    let tris = 0;
    let meshes = 0;
    const materials = new Set();
    const morphNames = new Map(); // name -> list of [mesh, index]

    model.traverse((obj) => {
      if (!obj.isMesh) return;
      meshes++;
      obj.castShadow = true;
      obj.receiveShadow = true;
      const g = obj.geometry;
      tris += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
      [].concat(obj.material).forEach((m) => materials.add(m));
      if (obj.morphTargetDictionary) {
        for (const [name, idx] of Object.entries(obj.morphTargetDictionary)) {
          if (!morphNames.has(name)) morphNames.set(name, []);
          morphNames.get(name).push([obj, idx]);
        }
      }
    });

    modelStats =
      `triangles: ${Math.round(tris).toLocaleString()}\n` +
      `meshes: ${meshes}\n` +
      `materials: ${materials.size}\n` +
      `clips: ${gltf.animations.length}`;
    statusEl.textContent = 'Loaded ' + MODEL_URL;

    // Animations
    mixer = new THREE.AnimationMixer(model);
    clipSelect.innerHTML = '<option value="">(bind pose)</option>';
    gltf.animations.forEach((clip) => {
      actions[clip.name] = mixer.clipAction(clip);
      const opt = document.createElement('option');
      opt.value = clip.name;
      opt.textContent = clip.name;
      clipSelect.appendChild(opt);
    });
    const idle = gltf.animations.find((c) => /idle/i.test(c.name)) || gltf.animations[0];
    if (idle) {
      clipSelect.value = idle.name;
      play(idle.name);
    }

    // Face shape keys (morph targets)
    morphBox.innerHTML = morphNames.size ? '<label>Shape keys</label>' : '';
    for (const [name, targets] of morphNames) {
      const row = document.createElement('div');
      row.innerHTML = `<label>${name}</label>`;
      const slider = document.createElement('input');
      slider.type = 'range';
      slider.min = 0;
      slider.max = 1;
      slider.step = 0.01;
      slider.value = 0;
      slider.addEventListener('input', () => {
        targets.forEach(([mesh, idx]) => (mesh.morphTargetInfluences[idx] = Number(slider.value)));
      });
      row.appendChild(slider);
      morphBox.appendChild(row);
    }
  },
  undefined,
  (err) => {
    console.error(err);
    statusEl.textContent = 'Could not load ' + MODEL_URL + '. Put the GLB in public/models/.';
  }
);

function play(name) {
  if (current) current.fadeOut(0.2);
  current = actions[name] || null;
  if (current) current.reset().fadeIn(0.2).play();
}
clipSelect.addEventListener('change', () => play(clipSelect.value));

wireBtn.addEventListener('click', () => {
  wire = !wire;
  scene.traverse((o) => {
    if (o.isMesh && o !== ground) [].concat(o.material).forEach((m) => (m.wireframe = wire));
  });
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Loop with a simple fps counter
const clock = new THREE.Clock();
let frames = 0;
let fpsTime = 0;
let fps = 0;
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta();
  if (mixer) mixer.update(dt);
  controls.update();
  renderer.render(scene, camera);

  frames++;
  fpsTime += dt;
  if (fpsTime >= 0.5) {
    fps = Math.round(frames / fpsTime);
    frames = 0;
    fpsTime = 0;
    statsEl.textContent = `fps: ${fps}\n` + modelStats;
  }
});
