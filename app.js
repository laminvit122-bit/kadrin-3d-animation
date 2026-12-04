
const viewport = document.getElementById("viewport");
const createButton = document.getElementById("createButton");
const saveButton = document.getElementById("saveButton");

let scene;
let camera;
let renderer;
let cube;

function init3D() {
  if (renderer) return;

  viewport.innerHTML = "";

  scene = new THREE.Scene();
  scene.background = new THREE.Color("#151625");

  camera = new THREE.PerspectiveCamera(
    70,
    viewport.clientWidth / viewport.clientHeight,
    0.1,
    1000
  );

  camera.position.set(3, 2, 5);
  camera.lookAt(0, 0, 0);

  renderer = new THREE.WebGLRenderer({
    antialias: false,
    powerPreference: "low-power"
  });

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(viewport.clientWidth, viewport.clientHeight);

  viewport.appendChild(renderer.domElement);

  const light = new THREE.DirectionalLight(0xffffff, 2);
  light.position.set(3, 5, 4);
  scene.add(light);

  scene.add(new THREE.AmbientLight(0xffffff, 0.7));

  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const material = new THREE.MeshStandardMaterial({
    color: "#9875ff",
    roughness: 0.7
  });

  cube = new THREE.Mesh(geometry, material);
  scene.add(cube);

  const grid = new THREE.GridHelper(10, 10, 0x555577, 0x292a40);
  scene.add(grid);

  animate();
}

function animate() {
  requestAnimationFrame(animate);

  if (cube) {
    cube.rotation.y += 0.008;
  }

  renderer.render(scene, camera);
}

createButton.addEventListener("click", init3D);

saveButton.addEventListener("click", () => {
  alert("Project saved soon!");
});

window.addEventListener("resize", () => {
  if (!renderer) return;

  camera.aspect = viewport.clientWidth / viewport.clientHeight;
  camera.updateProjectionMatrix();

  renderer.setSize(viewport.clientWidth, viewport.clientHeight);
});
