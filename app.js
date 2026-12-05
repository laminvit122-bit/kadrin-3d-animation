
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
import { GLTFLoader } from "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js";
import { GLTFExporter } from "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/exporters/GLTFExporter.js";
import { TransformControls } from "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/TransformControls.js";

const $ = id => document.getElementById(id);

const viewport = $("viewport");
const startScreen = $("startScreen");
const editorPanel = $("editorPanel");
const projectName = $("projectName");
const sceneLabel = $("sceneLabel");
const cameraControls = $("cameraControls");
const cameraHint = $("cameraHint");
const mapModal = $("mapModal");

let scene, camera, renderer, clock;
let modelRoot, mapObject = null;
let selectedObject = null;
let mixer = null;
let animationActions = [];
let animationPlaying = false;
let transformControls = null;
let currentMode = "modeling";
let yaw = 0;
let pitch = -0.18;
let pointerStart = null;
let pointerMoved = false;
let isTransformDragging = false;

const pressedMoves = new Set();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const loader = new GLTFLoader();
const exporter = new GLTFExporter();

function showError(message) {
  let box = $("kadrinError");

  if (!box) {
    box = document.createElement("div");
    box.id = "kadrinError";
    box.style.cssText = `
      position:absolute;z-index:100;left:12px;right:12px;top:55px;
      padding:14px;background:#401c2b;color:#fff;
      border:1px solid #ff557c;border-radius:10px;
      font-size:12px;line-height:1.5;white-space:pre-wrap;
    `;
    viewport.appendChild(box);
  }

  box.textContent = message;
}

function initializeScene() {
  if (renderer) return;

  try {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x11121d);

    camera = new THREE.PerspectiveCamera(
      65,
      Math.max(1, viewport.clientWidth) /
      Math.max(1, viewport.clientHeight),
      0.1,
      3000
    );

    camera.position.set(0, 7, 18);

    renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: false,
      powerPreference: "low-power"
    });

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(viewport.clientWidth, viewport.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    viewport.insertBefore(renderer.domElement, viewport.firstChild);

    // Освещение
    scene.add(new THREE.HemisphereLight(0xffffff, 0x55556b, 2));

    const light = new THREE.DirectionalLight(0xffffff, 2);
    light.position.set(20, 40, 20);
    scene.add(light);

    // Большая сетка
    const grid = new THREE.GridHelper(
      1000,
      200,
      0x8955ff,
      0x38304f
    );

    grid.position.y = 0;
    scene.add(grid);

    const axes = new THREE.AxesHelper(8);
    axes.position.y = 0.025;
    scene.add(axes);

    // Центральная точка-ориентир
    const center = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({
        color: 0x9875ff,
        roughness: 0.5
      })
    );

    center.name = "Cube 1";
    center.position.set(0, 0.5, 0);

    modelRoot = new THREE.Group();
    modelRoot.name = "Kadrin Model";
    modelRoot.add(center);
    scene.add(modelRoot);

    // Управление объектами
    transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setMode("translate");
    transformControls.setSize(0.8);
    scene.add(transformControls.getHelper());

    transformControls.addEventListener("dragging-changed", event => {
      isTransformDragging = event.value;
    });

    clock = new THREE.Clock();

    setupCamera();
    selectObject(center);
    animate();

    console.log("Kadrin 3D scene initialized");
  } catch (error) {
    console.error(error);
    showError("Ошибка запуска 3D-сцены:\n" + error.message);
  }
}

function startWorkspace(mode) {
  startScreen.classList.add("hidden");
  initializeScene();

  if (!renderer) return;

  currentMode = mode;

  sceneLabel.textContent =
    mode === "modeling" ? "MODELING" : "ANIMATION";

  sceneLabel.style.display = "block";
  cameraControls.style.display = "flex";
  cameraHint.style.display = "block";

  updateCamera();
  resizeRenderer();
}

function enterModeling() {
  startWorkspace("modeling");
  editorPanel.classList.remove("hidden");
}

function enterAnimation() {
  if (!mapObject) {
    initializeScene();
    mapModal.classList.remove("hidden");
    return;
  }

  startWorkspace("animation");
  editorPanel.classList.add("hidden");
}

function cameraDirection() {
  return new THREE.Vector3(
    Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    -Math.cos(yaw) * Math.cos(pitch)
  ).normalize();
}

function updateCamera() {
  if (!camera) return;

  camera.lookAt(
    camera.position.clone().add(cameraDirection())
  );
}

function setupCamera() {
  const canvas = renderer.domElement;
  canvas.style.touchAction = "none";

  canvas.addEventListener("pointerdown", event => {
    if (isTransformDragging) return;

    pointerStart = {
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY
    };

    pointerMoved = false;

    try {
      canvas.setPointerCapture(event.pointerId);
    } catch (_) {}
  });

  canvas.addEventListener("pointermove", event => {
    if (!pointerStart || isTransformDragging) return;

    const dx = event.clientX - pointerStart.x;
    const dy = event.clientY - pointerStart.y;

    if (Math.abs(dx) + Math.abs(dy) > 2) {
      pointerMoved = true;
    }

    yaw -= dx * 0.005;
    pitch = THREE.MathUtils.clamp(
      pitch - dy * 0.005,
      -1.55,
      1.55
    );

    pointerStart.x = event.clientX;
    pointerStart.y = event.clientY;

    updateCamera();
  });

  canvas.addEventListener("pointerup", event => {
    if (!pointerStart) return;

    if (!pointerMoved && !isTransformDragging) {
      selectAt(event);
    }

    pointerStart = null;
  });

  canvas.addEventListener("pointercancel", () => {
    pointerStart = null;
  });

  canvas.addEventListener("wheel", event => {
    event.preventDefault();

    camera.position.addScaledVector(
      cameraDirection(),
      -event.deltaY * 0.025
    );

    updateCamera();
  }, { passive: false });

  document.querySelectorAll("[data-move]").forEach(button => {
    const direction = button.dataset.move;

    button.addEventListener("pointerdown", event => {
      event.preventDefault();
      pressedMoves.add(direction);
    });

    const release = () => pressedMoves.delete(direction);

    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("lostpointercapture", release);
  });
}

function updateMovement(delta) {
  if (!camera || pressedMoves.size === 0) return;

  const forward = cameraDirection();
  const right = new THREE.Vector3()
    .crossVectors(forward, camera.up)
    .normalize();

  const movement = new THREE.Vector3();

  if (pressedMoves.has("forward")) movement.add(forward);
  if (pressedMoves.has("backward")) movement.sub(forward);
  if (pressedMoves.has("right")) movement.add(right);
  if (pressedMoves.has("left")) movement.sub(right);
  if (pressedMoves.has("up")) movement.y += 1;
  if (pressedMoves.has("down")) movement.y -= 1;

  if (movement.lengthSq() > 0) {
    camera.position.addScaledVector(
      movement.normalize(),
      9 * delta
    );

    updateCamera();
  }
}

function createMaterial(color) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.65,
    metalness: 0.05
  });
}

function addPrimitive(type) {
  if (!renderer) enterModeling();

  if (currentMode !== "modeling") {
    alert("Переключись в режим моделирования.");
    return;
  }

  let geometry;
  let name;

  switch (type) {
    case "box":
      geometry = new THREE.BoxGeometry(1, 1, 1);
      name = "Cube";
      break;
    case "sphere":
      geometry = new THREE.SphereGeometry(0.6, 24, 16);
      name = "Sphere";
      break;
    case "cylinder":
      geometry = new THREE.CylinderGeometry(0.5, 0.5, 1.5, 24);
      name = "Cylinder";
      break;
    case "cone":
      geometry = new THREE.ConeGeometry(0.6, 1.4, 24);
      name = "Cone";
      break;
    case "plane":
      geometry = new THREE.PlaneGeometry(2, 2);
      name = "Plane";
      break;
    case "torus":
      geometry = new THREE.TorusGeometry(0.65, 0.2, 12, 32);
      name = "Torus";
      break;
    default:
      return;
  }

  const colors = [
    "#9875ff", "#4f8cff", "#45c6ad",
    "#e58bff", "#ffad66"
  ];

  const color = colors[modelRoot.children.length % colors.length];

  const object = new THREE.Mesh(
    geometry,
    createMaterial(color)
  );

  object.name = `${name} ${modelRoot.children.length + 1}`;
  object.position.set(0, 0.8, 0);

  modelRoot.add(object);
  selectObject(object);
  refreshObjectList();
}

function selectAt(event) {
  if (!renderer || currentMode !== "modeling") return;

  const rect = renderer.domElement.getBoundingClientRect();

  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera(pointer, camera);

  const hits = raycaster.intersectObjects(modelRoot.children, true);

  if (!hits.length) {
    selectObject(null);
    return;
  }

  let object = hits[0].object;

  while (object.parent && object.parent !== modelRoot) {
    object = object.parent;
  }

  selectObject(object);
}

function selectObject(object) {
  selectedObject = object;

  if (object) {
    transformControls.attach(object);
    $("selectionTip").textContent = "Выбран: " + object.name;
  } else {
    transformControls.detach();
    $("selectionTip").textContent =
      "Выбери фигуру или добавь новую.";
  }

  refreshObjectList();
}

function setTransformMode(mode) {
  if (!transformControls) return;

  transformControls.setMode(mode);

  document.querySelectorAll("[data-transform]").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.transform === mode
    );
  });
}

function duplicateSelected() {
  if (!selectedObject) {
    alert("Сначала выбери объект.");
    return;
  }

  const clone = selectedObject.clone(true);
  clone.name = selectedObject.name + " Copy";
  clone.position.x += 1.2;

  modelRoot.add(clone);
  selectObject(clone);
}

function disposeObject(object) {
  object.traverse(child => {
    if (child.geometry) child.geometry.dispose();

    if (child.material) {
      const materials = Array.isArray(child.material)
        ? child.material
        : [child.material];

      materials.forEach(material => material.dispose());
    }
  });
}

function deleteSelected() {
  if (!selectedObject) {
    alert("Сначала выбери объект.");
    return;
  }

  transformControls.detach();
  modelRoot.remove(selectedObject);
  disposeObject(selectedObject);

  selectedObject = null;
  $("selectionTip").textContent = "Объект удалён.";

  refreshObjectList();
}

function refreshObjectList() {
  const container = $("objectItems");
  container.innerHTML = "";

  if (!modelRoot) return;

  modelRoot.children.forEach(object => {
    const button = document.createElement("button");

    button.className = "object-item";

    if (object === selectedObject) {
      button.classList.add("selected");
    }

    button.textContent = object.name;

    button.addEventListener("click", () => {
      selectObject(object);
    });

    container.appendChild(button);
  });
}

function toggleObjectList() {
  $("objectList").classList.toggle("hidden");
  refreshObjectList();
}

function importModel(file, isMap = false) {
  if (!file) return;

  initializeScene();

  const reader = new FileReader();

  reader.onload = event => {
    loader.parse(
      event.target.result,
      "",
      gltf => {
        const object = gltf.scene;

        if (isMap) {
          if (mapObject) {
            scene.remove(mapObject);
            disposeObject(mapObject);
          }

          mapObject = object;
          mapObject.name = file.name;
          scene.add(mapObject);

          mapModal.classList.add("hidden");
          projectName.textContent = file.name;

          enterAnimation();
          return;
        }

        object.name = file.name;
        modelRoot.add(object);

        mixer = null;
        animationActions = [];

        if (gltf.animations.length) {
          mixer = new THREE.AnimationMixer(object);

          animationActions = gltf.animations.map(clip =>
            mixer.clipAction(clip)
          );
        }

        selectObject(object);
        projectName.textContent = file.name;
      },
      error => {
        console.error(error);
        alert("Не удалось загрузить модель.");
      }
    );
  };

  reader.onerror = () => alert("Ошибка чтения файла.");
  reader.readAsArrayBuffer(file);
}

function createSampleMap() {
  initializeScene();

  if (mapObject) {
    scene.remove(mapObject);
    disposeObject(mapObject);
  }

  const group = new THREE.Group();
  group.name = "Sample Field";

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(100, 100),
    createMaterial("#426b3b")
  );

  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  group.add(ground);

  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 100),
    createMaterial("#77736a")
  );

  road.rotation.x = -Math.PI / 2;
  road.position.y = 0.01;
  group.add(road);

  for (let i = 0; i < 20; i++) {
    const tree = new THREE.Group();

    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.3, 2, 7),
      createMaterial("#65452e")
    );

    trunk.position.y = 1;
    tree.add(trunk);

    const leaves = new THREE.Mesh(
      new THREE.ConeGeometry(1.5, 3.5, 8),
      createMaterial("#285c39")
    );

    leaves.position.y = 3.2;
    tree.add(leaves);

    const side = i % 2 ? 1 : -1;

    tree.position.set(
      side * (10 + Math.random() * 20),
      0,
      -40 + Math.random() * 80
    );

    group.add(tree);
  }

  scene.add(group);
  mapObject = group;

  mapModal.classList.add("hidden");
  startWorkspace("animation");

  camera.position.set(0, 9, 24);
  yaw = 0;
  pitch = -0.2;
  updateCamera();

  projectName.textContent = "Sample Field";
}

function exportModel() {
  if (!modelRoot || !modelRoot.children.length) {
    alert("Сначала создай модель.");
    return;
  }

  exporter.parse(
    modelRoot,
    result => {
      const blob = new Blob([result], {
        type: "model/gltf-binary"
      });

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download = "kadrin-model.glb";
      link.click();

      setTimeout(() => URL.revokeObjectURL(url), 1500);
    },
    error => {
      console.error(error);
      alert("Не удалось экспортировать модель.");
    },
    { binary: true }
  );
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

  if (!mixer || !animationActions.length) {
    alert("У модели пока нет встроенной анимации. Редактор анимации добавим позже.");
    return;
  }

  animationPlaying = !animationPlaying;

  animationActions.forEach(action => {
    action.paused = !animationPlaying;
    if (animationPlaying) action.play();
  });

  $("animateButton").textContent =
    animationPlaying ? "Pause" : "Play";
}

function resizeRenderer() {
  if (!renderer || !camera) return;

  const width = viewport.clientWidth;
  const height = viewport.clientHeight;

  if (!width || !height) return;

  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
}

function animate() {
  requestAnimationFrame(animate);

  if (!renderer || !scene || !camera) return;

  const delta = Math.min(clock.getDelta(), 0.05);

  updateMovement(delta);

  if (mixer && animationPlaying) {
    mixer.update(delta);
  }

  renderer.render(scene, camera);
}

// Кнопки главного экрана
$("modelingStart").addEventListener("click", enterModeling);
$("animationStart").addEventListener("click", enterAnimation);

// Добавление фигур
$("addButton").addEventListener("click", () => {
  if (!renderer) enterModeling();

  if (currentMode !== "modeling") {
    alert("Фигуры можно добавлять в режиме моделирования.");
    return;
  }

  editorPanel.classList.remove("hidden");
});

document.querySelectorAll("[data-shape]").forEach(button => {
  button.addEventListener("click", () => {
    addPrimitive(button.dataset.shape);
  });
});

// Панель инструментов
$("closeEditorButton").addEventListener("click", () => {
  editorPanel.classList.add("hidden");
});

document.querySelectorAll("[data-transform]").forEach(button => {
  button.addEventListener("click", () => {
    setTransformMode(button.dataset.transform);
  });
});

$("duplicateButton").addEventListener("click", duplicateSelected);
$("deleteButton").addEventListener("click", deleteSelected);
$("objectsButton").addEventListener("click", toggleObjectList);

// Импорт моделей
$("modelsButton").addEventListener("click", () => {
  initializeScene();
  $("modelInput").click();
});

$("modelInput").addEventListener("change", event => {
  const file = event.target.files[0];
  if (file) importModel(file, false);
  event.target.value = "";
});

// Импорт карты
$("mapButton").addEventListener("click", () => {
  initializeScene();
  mapModal.classList.remove("hidden");
});

$("sampleMapButton").addEventListener("click", createSampleMap);

$("importMapButton").addEventListener("click", () => {
  $("mapInput").click();
});

$("mapInput").addEventListener("change", event => {
  const file = event.target.files[0];
  if (file) importModel(file, true);
  event.target.value = "";
});

$("cancelMapButton").addEventListener("click", () => {
  mapModal.classList.add("hidden");
});

// Анимация
$("animateButton").addEventListener("click", togglePlayback);

// Главная
$("homeButton").addEventListener("click", () => {
  pressedMoves.clear();
  startScreen.classList.remove("hidden");
  editorPanel.classList.add("hidden");
});

// Экспорт
$("saveButton").addEventListener("click", exportModel);

// Размер экрана
window.addEventListener("resize", resizeRenderer);

console.log("Kadrin 3D Animation ready");
