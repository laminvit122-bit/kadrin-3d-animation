
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const $ = id => document.getElementById(id);

const viewport = $("viewport");
const startScreen = $("startScreen");
const projectName = $("projectName");
const sceneLabel = $("sceneLabel");
const cameraControls = $("cameraControls");
const cameraHint = $("cameraHint");
const mapModal = $("mapModal");

const loader = new GLTFLoader();

let scene;
let camera;
let renderer;
let clock;
let mixer;

let currentModel = null;
let mapObject = null;

let currentMode = "modeling";
let animationPlaying = false;
let animationActions = [];

let yaw = 0;
let pitch = -0.18;
let moveSpeed = 9;

const pressedMoves = new Set();
const pointers = new Map();

let previousPinchDistance = null;
let previousX = 0;
let previousY = 0;

const cameraDirection = new THREE.Vector3();
const cameraRight = new THREE.Vector3();
const moveVector = new THREE.Vector3();

function enterModeling() {
  currentMode = "modeling";
  startWorkspace();
  sceneLabel.textContent = "MODELING";
}

function enterAnimation() {
  if (!mapObject) {
    mapModal.classList.remove("hidden");
    return;
  }

  currentMode = "animation";
  startWorkspace();
  sceneLabel.textContent = "ANIMATION";
}

function startWorkspace() {
  startScreen.classList.add("hidden");

  if (!renderer) {
    initializeScene();
  }

  sceneLabel.style.display = "block";
  cameraControls.style.display = "flex";
  cameraHint.style.display = "block";

  updateCamera();
}

function initializeScene() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color("#11121d");

  camera = new THREE.PerspectiveCamera(
    65,
    viewport.clientWidth / viewport.clientHeight,
    0.1,
    3000
  );

  camera.position.set(0, 5, 15);

  renderer = new THREE.WebGLRenderer({
    antialias: false,
    powerPreference: "low-power"
  });

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));

  renderer.setSize(
    viewport.clientWidth,
    viewport.clientHeight
  );

  viewport.insertBefore(renderer.domElement, sceneLabel);

  scene.add(new THREE.HemisphereLight(
    0xffffff,
    0x55556b,
    1.8
  ));

  const light = new THREE.DirectionalLight(0xffffff, 1.8);
  light.position.set(30, 60, 20);
  scene.add(light);

  // Большая рабочая сетка
  const grid = new THREE.GridHelper(
    1000,
    200,
    0x7955d9,
    0x29263e
  );

  grid.position.y = 0;
  scene.add(grid);

  // Небольшая центральная ось
  const axes = new THREE.AxesHelper(5);
  axes.position.y = 0.02;
  scene.add(axes);

  clock = new THREE.Clock();

  setupCameraControls();
  animate();

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", clearMovement);
}

function getCameraDirection() {
  cameraDirection.set(
    Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    -Math.cos(yaw) * Math.cos(pitch)
  ).normalize();

  return cameraDirection;
}

function updateCamera() {
  if (!camera) return;

  getCameraDirection();

  const target = camera.position.clone().add(cameraDirection);

  camera.lookAt(target);
}

function setupCameraControls() {
  const canvas = renderer.domElement;

  canvas.style.touchAction = "none";

  canvas.addEventListener("contextmenu", event => {
    event.preventDefault();
  });

  canvas.addEventListener("pointerdown", event => {
    pointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
      button: event.button
    });

    canvas.setPointerCapture(event.pointerId);

    if (pointers.size === 1) {
      previousX = event.clientX;
      previousY = event.clientY;
    }

    if (pointers.size === 2) {
      previousPinchDistance = getPinchDistance();
    }
  });

  canvas.addEventListener("pointermove", event => {
    if (!pointers.has(event.pointerId)) return;

    pointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
      button: event.button
    });

    // Один палец или левая кнопка мыши — обзор
    if (pointers.size === 1) {
      const dx = event.clientX - previousX;
      const dy = event.clientY - previousY;

      yaw -= dx * 0.005;
      pitch -= dy * 0.005;

      pitch = THREE.MathUtils.clamp(
        pitch,
        -1.55,
        1.55
      );

      previousX = event.clientX;
      previousY = event.clientY;

      updateCamera();
    }

    // Два пальца — масштабирование и перемещение
    if (pointers.size === 2) {
      const distance = getPinchDistance();

      if (previousPinchDistance !== null) {
        const difference = distance - previousPinchDistance;

        const forward = getCameraDirection().clone();

        camera.position.addScaledVector(
          forward,
          difference * 0.025
        );

        const center = getPointerCenter();
        const oldCenter = getPointerCenterPrevious();

        if (oldCenter) {
          const dx = center.x - oldCenter.x;
          const dy = center.y - oldCenter.y;

          getCameraRight();

          camera.position.addScaledVector(
            cameraRight,
            -dx * 0.025
          );

          camera.position.y += dy * 0.025;
        }

        previousPinchDistance = distance;
        updateCamera();
      }
    }
  });

  function releasePointer(event) {
    pointers.delete(event.pointerId);

    if (pointers.size < 2) {
      previousPinchDistance = null;
    }

    if (pointers.size === 1) {
      const point = [...pointers.values()][0];
      previousX = point.x;
      previousY = point.y;
    }
  }

  canvas.addEventListener("pointerup", releasePointer);
  canvas.addEventListener("pointercancel", releasePointer);

  canvas.addEventListener("wheel", event => {
    event.preventDefault();

    camera.position.addScaledVector(
      getCameraDirection(),
      -event.deltaY * 0.025
    );

    updateCamera();
  }, { passive: false });

  // Сенсорные кнопки перемещения
  document.querySelectorAll("[data-move]").forEach(button => {
    const direction = button.dataset.move;

    button.addEventListener("pointerdown", event => {
      event.preventDefault();
      pressedMoves.add(direction);
      button.setPointerCapture(event.pointerId);
    });

    const release = () => pressedMoves.delete(direction);

    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("lostpointercapture", release);
  });
}

let previousPointerCenter = null;

function getPointerCenter() {
  const values = [...pointers.values()];

  if (values.length < 2) return { x: 0, y: 0 };

  return {
    x: (values[0].x + values[1].x) / 2,
    y: (values[0].y + values[1].y) / 2
  };
}

function getPointerCenterPrevious() {
  const center = getPointerCenter();
  const old = previousPointerCenter;

  previousPointerCenter = center;

  return old;
}

function getPinchDistance() {
  const values = [...pointers.values()];

  if (values.length < 2) return 0;

  return Math.hypot(
    values[0].x - values[1].x,
    values[0].y - values[1].y
  );
}

function getCameraRight() {
  getCameraDirection();

  cameraRight.crossVectors(
    cameraDirection,
    camera.up
  ).normalize();

  return cameraRight;
}

function onKeyDown(event) {
  const key = event.key.toLowerCase();

  if ([
    "w", "a", "s", "d",
    "q", "e", "arrowup",
    "arrowdown", "arrowleft", "arrowright"
  ].includes(key)) {
    event.preventDefault();
    pressedMoves.add(key);
  }
}

function onKeyUp(event) {
  pressedMoves.delete(event.key.toLowerCase());
}

function clearMovement() {
  pressedMoves.clear();
}

function updateMovement(delta) {
  if (!camera || pressedMoves.size === 0) return;

  const distance = moveSpeed * delta;

  const forward = getCameraDirection().clone();
  const right = getCameraRight().clone();

  moveVector.set(0, 0, 0);

  if (pressedMoves.has("forward") || pressedMoves.has("w") || pressedMoves.has("arrowup")) {
    moveVector.add(forward);
  }

  if (pressedMoves.has("backward") || pressedMoves.has("s") || pressedMoves.has("arrowdown")) {
    moveVector.sub(forward);
  }

  if (pressedMoves.has("right") || pressedMoves.has("d")) {
    moveVector.add(right);
  }

  if (pressedMoves.has("left") || pressedMoves.has("a")) {
    moveVector.sub(right);
  }

  if (pressedMoves.has("up") || pressedMoves.has("e")) {
    moveVector.y += 1;
  }

  if (pressedMoves.has("down") || pressedMoves.has("q")) {
    moveVector.y -= 1;
  }

  if (moveVector.lengthSq() > 0) {
    moveVector.normalize();
    camera.position.addScaledVector(moveVector, distance);
    updateCamera();
  }
}

function createSampleMap() {
  if (!scene) {
    initializeScene();
  }

  removeMap();

  const group = new THREE.Group();
  group.name = "Kadrin Sample Field";

  // Земля
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(100, 100),
    new THREE.MeshStandardMaterial({
      color: "#426b3b",
      roughness: 1
    })
  );

  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  group.add(ground);

  // Дорожка
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 100),
    new THREE.MeshStandardMaterial({
      color: "#77736a",
      roughness: 1
    })
  );

  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.01, 0);
  group.add(road);

  // Небольшие холмы
  for (let i = 0; i < 9; i++) {
    const hill = new THREE.Mesh(
      new THREE.SphereGeometry(1, 12, 8),
      new THREE.MeshStandardMaterial({
        color: i % 2 ? "#557d45" : "#668b50"
      })
    );

    const side = i % 2 ? 1 : -1;

    hill.position.set(
      side * (12 + Math.random() * 15),
      -0.3,
      -35 + i * 9
    );

    hill.scale.set(
      8 + Math.random() * 5,
      3 + Math.random() * 3,
      8 + Math.random() * 5
    );

    group.add(hill);
  }

  // Деревья
  for (let i = 0; i < 24; i++) {
    const side = i % 2 ? 1 : -1;

    const x = side * (10 + Math.random() * 23);
    const z = -40 + Math.random() * 80;

    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.25, 0.35, 2.5, 7),
      new THREE.MeshStandardMaterial({ color: "#65452e" })
    );

    trunk.position.set(x, 1.2, z);
    group.add(trunk);

    const leaves = new THREE.Mesh(
      new THREE.ConeGeometry(1.8, 4, 8),
      new THREE.MeshStandardMaterial({ color: "#285c39" })
    );

    leaves.position.set(x, 3.5, z);
    group.add(leaves);
  }

  scene.add(group);
  mapObject = group;

  projectName.textContent = "Sample Field";
  currentMode = "animation";
  sceneLabel.textContent = "ANIMATION";
  sceneLabel.style.display = "block";

  mapModal.classList.add("hidden");
  startWorkspace();

  camera.position.set(0, 9, 24);
  yaw = 0;
  pitch = -0.2;
  updateCamera();
}

function removeMap() {
  if (!mapObject) return;

  scene.remove(mapObject);
  disposeObject(mapObject);
  mapObject = null;
}

function importModel(file, isMap = false) {
  if (!file) return;

  if (!renderer) {
    initializeScene();
  }

  const extension = file.name.split(".").pop().toLowerCase();

  if (!["glb", "gltf"].includes(extension)) {
    alert("Выбери файл GLB или GLTF.");
    return;
  }

  const reader = new FileReader();

  reader.onload = event => {
    loader.parse(
      event.target.result,
      "",
      gltf => {
        const object = gltf.scene;

        if (isMap) {
          removeMap();

          mapObject = object;
          mapObject.name = file.name;
          scene.add(mapObject);

          currentMode = "animation";
          sceneLabel.textContent = "ANIMATION";
          sceneLabel.style.display = "block";

          projectName.textContent = file.name;

          mapModal.classList.add("hidden");
          startWorkspace();

          alert("Карта импортирована!");
        } else {
          if (currentModel) {
            scene.remove(currentModel);
            disposeObject(currentModel);
          }

          currentModel = object;
          currentModel.name = file.name;

          const bounds = new THREE.Box3().setFromObject(object);
          const size = bounds.getSize(new THREE.Vector3());
          const center = bounds.getCenter(new THREE.Vector3());

          object.position.sub(center);

          const maxDimension = Math.max(size.x, size.y, size.z);

          if (maxDimension > 0) {
            object.scale.multiplyScalar(3 / maxDimension);
          }

          scene.add(object);

          if (mixer) mixer.stopAllAction();

          mixer = null;
          animationActions = [];

          if (gltf.animations.length > 0) {
            mixer = new THREE.AnimationMixer(object);

            animationActions = gltf.animations.map(clip => {
              const action = mixer.clipAction(clip);
              return action;
            });

            if (currentMode === "animation") {
              animationActions.forEach(action => action.play());
              animationPlaying = true;
            }
          }

          projectName.textContent = file.name;

          alert("Модель импортирована!");
        }
      },
      error => {
        console.error(error);
        alert("Не удалось загрузить файл. Попробуй GLB.");
      }
    );
  };

  reader.onerror = () => alert("Ошибка чтения файла.");

  reader.readAsArrayBuffer(file);
}

function disposeObject(object) {
  object.traverse(child => {
    child.geometry?.dispose();

    if (child.material) {
      const materials = Array.isArray(child.material)
        ? child.material
        : [child.material];

      materials.forEach(material => material.dispose());
    }
  });
}

function togglePlayback() {
  if (currentMode !== "animation") {
    enterAnimation();
    return;
  }

  if (!mapObject) {
    mapModal.classList.remove("hidden");
    return;
  }

  if (!mixer || animationActions.length === 0) {
    alert("У этой модели пока нет встроенных анимаций.");
    return;
  }

  animationPlaying = !animationPlaying;

  animationActions.forEach(action => {
    if (animationPlaying) action.play();
    else action.paused = true;
  });

  $("animateButton").textContent = animationPlaying
    ? "Pause"
    : "Play";
}

function saveProject() {
  const data = {
    application: "Kadrin 3D Animation",
    project: projectName.textContent,
    mode: currentMode,
    mapLoaded: Boolean(mapObject),
    camera: camera ? {
      position: camera.position.toArray(),
      yaw,
      pitch
    } : null
  };

  const blob = new Blob(
    [JSON.stringify(data, null, 2)],
    { type: "application/json" }
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = "kadrin-project.json";
  link.click();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function animate() {
  requestAnimationFrame(animate);

  const delta = Math.min(clock.getDelta(), 0.05);

  updateMovement(delta);

  if (mixer && animationPlaying) {
    mixer.update(delta);
  }

  renderer.render(scene, camera);
}

// Главные кнопки
$("modelingStart").addEventListener("click", enterModeling);
$("animationStart").addEventListener("click", enterAnimation);

$("modelsButton").addEventListener("click", () => {
  if (!renderer) enterModeling();
  $("modelInput").click();
});

$("mapButton").addEventListener("click", () => {
  if (!renderer) initializeScene();
  mapModal.classList.remove("hidden");
});

$("animateButton").addEventListener("click", togglePlayback);

$("timelineButton").addEventListener("click", () => {
  alert("Редактор таймлайна будет добавлен следующим этапом.");
});

$("homeButton").addEventListener("click", () => {
  clearMovement();
  startScreen.classList.remove("hidden");
});

$("saveButton").addEventListener("click", saveProject);

// Выбор карты
$("sampleMapButton").addEventListener("click", createSampleMap);

$("importMapButton").addEventListener("click", () => {
  $("mapInput").click();
});

$("cancelMapButton").addEventListener("click", () => {
  mapModal.classList.add("hidden");
});

// Импорт персонажа или объекта
$("modelInput").addEventListener("change", event => {
  const file = event.target.files[0];
  if (file) importModel(file, false);
  event.target.value = "";
});

// Импорт карты
$("mapInput").addEventListener("change", event => {
  const file = event.target.files[0];
  if (file) importModel(file, true);
  event.target.value = "";
});

// Изменение размеров экрана
window.addEventListener("resize", () => {
  if (!renderer || !camera) return;

  camera.aspect = viewport.clientWidth / viewport.clientHeight;
  camera.updateProjectionMatrix();

  renderer.setSize(
    viewport.clientWidth,
    viewport.clientHeight
  );
});

console.log("Kadrin 3D Animation loaded");
