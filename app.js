
const viewport = document.getElementById("viewport");
const createButton = document.getElementById("createButton");
const saveButton = document.getElementById("saveButton");

let scene;
let camera;
let renderer;
let cube;
let animationFrame;

let cameraAngle = 0.7;
let cameraHeight = 2.5;
let cameraDistance = 6;

let isDragging = false;
let previousX = 0;
let previousY = 0;

function init3D() {
  if (renderer) return;

  viewport.innerHTML = "";

  scene = new THREE.Scene();
  scene.background = new THREE.Color("#151625");

  camera = new THREE.PerspectiveCamera(
    65,
    viewport.clientWidth / viewport.clientHeight,
    0.1,
    1000
  );

  renderer = new THREE.WebGLRenderer({
    antialias: false,
    powerPreference: "low-power"
  });

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(viewport.clientWidth, viewport.clientHeight);

  viewport.appendChild(renderer.domElement);

  scene.add(new THREE.AmbientLight(0xffffff, 1.2));

  const light = new THREE.DirectionalLight(0xffffff, 2);
  light.position.set(4, 6, 5);
  scene.add(light);

  const grid = new THREE.GridHelper(
    20,
    20,
    0x6255a8,
    0x303047
  );

  scene.add(grid);

  const geometry = new THREE.BoxGeometry(1, 1, 1);

  const material = new THREE.MeshStandardMaterial({
    color: "#9875ff",
    roughness: 0.65,
    metalness: 0.1
  });

  cube = new THREE.Mesh(geometry, material);
  cube.position.y = 0.5;
  scene.add(cube);

  updateCamera();
  animate();

  renderer.domElement.addEventListener("pointerdown", onPointerDown);
  renderer.domElement.addEventListener("pointermove", onPointerMove);
  renderer.domElement.addEventListener("pointerup", onPointerUp);
  renderer.domElement.addEventListener("pointercancel", onPointerUp);
  renderer.domElement.addEventListener("wheel", onWheel, { passive: false });
}

function updateCamera() {
  camera.position.x = Math.sin(cameraAngle) * cameraDistance;
  camera.position.z = Math.cos(cameraAngle) * cameraDistance;
  camera.position.y = cameraHeight;

  camera.lookAt(0, 0.7, 0);
}

function onPointerDown(event) {
  isDragging = true;
  previousX = event.clientX;
  previousY = event.clientY;

  renderer.domElement.setPointerCapture(event.pointerId);
}

function onPointerMove(event) {
  if (!isDragging) return;

  const deltaX = event.clientX - previousX;
  const deltaY = event.clientY - previousY;

  cameraAngle -= deltaX * 0.008;
  cameraHeight = Math.max(
    0.5,
    Math.min(8, cameraHeight + deltaY * 0.015)
  );

  previousX = event.clientX;
  previousY = event.clientY;

  updateCamera();
}

function onPointerUp() {
  isDragging = false;
}

function onWheel(event) {
  event.preventDefault();

  cameraDistance = Math.max(
    2,
    Math.min(15, cameraDistance + event.deltaY * 0.01)
  );

  updateCamera();
}

function animate() {
  animationFrame = requestAnimationFrame(animate);

  renderer.render(scene, camera);
}

function resize() {
  if (!renderer) return;

  const width = viewport.clientWidth;
  const height = viewport.clientHeight;

  camera.aspect = width / height;
  camera.updateProjectionMatrix();

  renderer.setSize(width, height);
}

createButton.addEventListener("click", init3D);

saveButton.addEventListener("click", () => {
  alert("Project saving will be added in a future update.");
});

window.addEventListener("resize", resize);
