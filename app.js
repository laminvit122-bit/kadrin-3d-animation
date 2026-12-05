
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";

const $ = id => document.getElementById(id);
const STORAGE_KEY = "kadrin_projects_v1";

let projects = [];
try {
  projects = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  if (!Array.isArray(projects)) projects = [];
} catch {
  projects = [];
}

let activeProject = null;
let scene, camera, renderer, clock;
let modelRoot, mapObject = null;
let selectedObject = null;
let transformControls = null;
let mixer = null;
let actions = [];
let animationPlaying = false;
let yaw = 0;
let pitch = -0.25;
let pointerStart = null;
let pointerMoved = false;
let draggingTransform = false;
let animationFrameStarted = false;
let selectionOutline = null;
let toolbar = null;

const pressedMoves = new Set();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const loader = new GLTFLoader();
const exporter = new GLTFExporter();

function saveProjects() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
}

function renderProjects() {
  const list = $("projectsList");
  list.innerHTML = "";

  $("projectCount").textContent =
    projects.length + (projects.length === 1 ? " проект" : " проектов");

  if (!projects.length) {
    list.innerHTML = `
      <div class="empty-projects">
        <div class="empty-icon">▱</div>
        <p>Проекты ещё не созданы :(</p>
        <small>Создай свой первый 3D-проект!</small>
      </div>`;
    return;
  }

  projects.forEach(project => {
    const card = document.createElement("button");
    card.className = "project-card";

    const preview = document.createElement("div");
    preview.className = "project-preview";
    preview.textContent = project.type === "animation" ? "▶" : "◇";

    const name = document.createElement("strong");
    name.textContent = project.name;

    const type = document.createElement("small");
    type.textContent =
      project.type === "animation" ? "Анимация" : "Моделирование";

    card.append(preview, name, type);
    card.addEventListener("click", () => openProject(project.id));
    list.appendChild(card);
  });
}

function openProjectModal() {
  $("projectNameInput").value = "";
  $("projectModal").classList.remove("hidden");
}

function closeProjectModal() {
  $("projectModal").classList.add("hidden");
}

function createProject(type) {
  const name = $("projectNameInput").value.trim() ||
    (type === "modeling" ? "Моя модель" : "Моя анимация");

  const project = {
    id: Date.now().toString(),
    name,
    type,
    created: new Date().toLocaleDateString()
  };

  projects.unshift(project);
  saveProjects();
  renderProjects();
  closeProjectModal();
  openProject(project.id);
}

function openProject(id) {
  const project = projects.find(item => item.id === id);
  if (!project) return;

  activeProject = project;

  $("homeScreen").classList.add("hidden");
  $("editorScreen").classList.remove("hidden");

  $("editorProjectName").textContent = project.name;
  $("editorModeName").textContent =
    project.type === "modeling" ? "MODELING" : "ANIMATION";
  $("sceneLabel").textContent =
    project.type === "modeling" ? "MODELING" : "ANIMATION";

  $("editorPanel").classList.toggle(
    "hidden",
    project.type !== "modeling"
  );

  initializeScene();
  resizeRenderer();

  if (project.type === "animation" && !mapObject) {
    $("mapModal").classList.remove("hidden");
  } else {
    $("mapModal").classList.add("hidden");
  }

  if (project.type === "modeling" && modelRoot && !modelRoot.children.length) {
    addPrimitive("box");
  }
}

function returnHome() {
  $("editorScreen").classList.add("hidden");
  $("homeScreen").classList.remove("hidden");
  $("mapModal").classList.add("hidden");
  $("editorPanel").classList.add("hidden");
  pressedMoves.clear();
  renderProjects();
}

function initializeScene() {
  if (renderer) return;

  const viewport = $("viewport");

  try {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x171725);

    camera = new THREE.PerspectiveCamera(
      60,
      Math.max(1, viewport.clientWidth) /
        Math.max(1, viewport.clientHeight),
      0.1,
      3000
    );

    camera.position.set(0, 12, 24);

    renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: false,
      powerPreference: "low-power"
    });

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(
      Math.max(1, viewport.clientWidth),
      Math.max(1, viewport.clientHeight)
    );

    renderer.domElement.style.position = "absolute";
    renderer.domElement.style.left = "0";
    renderer.domElement.style.top = "0";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.zIndex = "0";

    viewport.insertBefore(renderer.domElement, viewport.firstChild);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x55556b, 2));

    const light = new THREE.DirectionalLight(0xffffff, 1.5);
    light.position.set(20, 40, 20);
    scene.add(light);

    const grid = new THREE.GridHelper(1000, 200, 0x9870ff, 0x49415f);
    scene.add(grid);

    modelRoot = new THREE.Group();
    modelRoot.name = "Kadrin Model";
    scene.add(modelRoot);

    transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setMode("translate");

    if (typeof transformControls.getHelper === "function") {
      scene.add(transformControls.getHelper());
    } else {
      scene.add(transformControls);
    }

    transformControls.addEventListener("dragging-changed", event => {
      draggingTransform = event.value;
      if (draggingTransform) pointerStart = null;
    });

    transformControls.addEventListener("change", updateSelectionOutline);

    clock = new THREE.Clock();

    createSelectionToolbar();
    setupCamera();
    updateCamera();

    if (!animationFrameStarted) {
      animationFrameStarted = true;
      animate();
    }

  } catch (error) {
    console.error("Kadrin 3D error:", error);
    alert("Ошибка 3D-движка: " + error.message);
  }
}

/* Нижняя панель управления объектом */

function createSelectionToolbar() {
  if (toolbar) return;

  const style = document.createElement("style");
  style.textContent = `
    #kadrinSelectionToolbar {
      display:none;
      flex-shrink:0;
      padding:9px 10px;
      background:#191824;
      border-top:1px solid #554078;
      gap:7px;
      align-items:center;
      justify-content:space-between;
      z-index:5;
    }
    #kadrinSelectionToolbar button {
      flex:1;
      min-width:0;
      padding:11px 5px;
      border-radius:9px;
      background:#302c40;
      color:#ded8ee;
      font-size:11px;
    }
    #kadrinSelectionToolbar button.active {
      background:#7952d5;
      color:white;
    }
    #kadrinColorInput {
      width:38px;
      height:36px;
      padding:2px;
      border:1px solid #69518e;
      border-radius:8px;
      background:#292438;
    }
    #kadrinSelectionToolbar .color-label {
      color:#aaa2bd;
      font-size:9px;
      text-align:center;
    }
  `;
  document.head.appendChild(style);

  toolbar = document.createElement("div");
  toolbar.id = "kadrinSelectionToolbar";

  toolbar.innerHTML = `
    <button data-mode="translate" class="active">↔ Позиция</button>
    <button data-mode="rotate">⟳ Вращение</button>
    <button data-mode="scale">□ Масштаб</button>
    <label class="color-label">
      Цвет
      <input id="kadrinColorInput" type="color" value="#9da3ad">
    </label>
  `;

  $("editorScreen").insertBefore(toolbar, $("editorPanel"));

  toolbar.querySelectorAll("[data-mode]").forEach(button => {
    button.addEventListener("click", () => {
      if (!selectedObject) return;

      const mode = button.dataset.mode;
      transformControls.setMode(mode);

      toolbar.querySelectorAll("[data-mode]").forEach(item => {
        item.classList.toggle("active", item === button);
      });
    });
  });

  $("kadrinColorInput").addEventListener("input", event => {
    if (!selectedObject) return;

    const color = event.target.value;

    selectedObject.traverse(child => {
      if (!child.isMesh || !child.material) return;

      const materials = Array.isArray(child.material)
        ? child.material
        : [child.material];

      materials.forEach(item => {
        if (item.color) item.color.set(color);
      });
    });
  });
}

/* Фиолетовая обводка выделенного объекта */

function clearSelectionOutline() {
  if (!selectionOutline) return;

  scene.remove(selectionOutline);

  selectionOutline.traverse(child => {
    child.geometry?.dispose();
    child.material?.dispose();
  });

  selectionOutline = null;
}

function buildSelectionOutline(object) {
  clearSelectionOutline();

  if (!object) return;

  selectionOutline = new THREE.Group();
  selectionOutline.name = "Kadrin Selection Outline";

  object.updateWorldMatrix(true, true);

  object.traverse(child => {
    if (!child.isMesh || !child.geometry) return;

    const edges = new THREE.EdgesGeometry(child.geometry, 20);
    const line = new THREE.LineSegments(
      edges,
      new THREE.LineBasicMaterial({
        color: 0xb58aff,
        depthTest: false,
        transparent: true,
        opacity: 1
      })
    );

    line.matrixAutoUpdate = false;
    line.matrix.copy(child.matrixWorld);
    line.renderOrder = 999;
    selectionOutline.add(line);
  });

  scene.add(selectionOutline);
  updateSelectionOutline();
}

function updateSelectionOutline() {
  if (!selectionOutline || !selectedObject) return;

  selectedObject.updateWorldMatrix(true, true);

  let index = 0;

  selectedObject.traverse(child => {
    if (!child.isMesh || !child.geometry) return;

    const line = selectionOutline.children[index++];
    if (line) line.matrix.copy(child.matrixWorld);
  });
}

/* Камера */

function setupCamera() {
  const canvas = renderer.domElement;

  canvas.addEventListener("pointerdown", event => {
    if (draggingTransform) return;

    pointerStart = {
      x: event.clientX,
      y: event.clientY
    };
    pointerMoved = false;
  });

  canvas.addEventListener("pointermove", event => {
    if (!pointerStart || draggingTransform) return;

    const dx = event.clientX - pointerStart.x;
    const dy = event.clientY - pointerStart.y;

    if (Math.abs(dx) + Math.abs(dy) > 2) {
      pointerMoved = true;
    }

    // Камера поворачивается в ту же сторону, куда движется палец.
    yaw += dx * 0.005;

    pitch = THREE.MathUtils.clamp(
      pitch - dy * 0.005,
      -1.45,
      1.45
    );

    pointerStart.x = event.clientX;
    pointerStart.y = event.clientY;

    updateCamera();
  });

  canvas.addEventListener("pointerup", event => {
    if (!pointerStart) return;

    if (!pointerMoved && !draggingTransform) {
      selectAt(event);
    }

    pointerStart = null;
  });

  canvas.addEventListener("pointercancel", () => {
    pointerStart = null;
  });

  canvas.addEventListener("wheel", event => {
    event.preventDefault();

    const direction = cameraDirection();
    camera.position.addScaledVector(direction, -event.deltaY * 0.025);
    updateCamera();
  }, { passive: false });

  document.querySelectorAll("[data-move]").forEach(button => {
    const direction = button.dataset.move;

    button.addEventListener("pointerdown", event => {
      event.preventDefault();
      pressedMoves.add(direction);
    });

    ["pointerup", "pointercancel", "lostpointercapture"].forEach(type => {
      button.addEventListener(type, () => {
        pressedMoves.delete(direction);
      });
    });
  });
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

function updateMovement(delta) {
  if (!camera || !pressedMoves.size) return;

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

  if (movement.lengthSq()) {
    camera.position.addScaledVector(movement.normalize(), 9 * delta);
    updateCamera();
  }
}

/* Объекты */

function material(color = "#9da3ad") {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.65
  });
}

function addPrimitive(type) {
  if (!modelRoot) return;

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

  const isCube = type === "box";

  const cubeCount = modelRoot.children.filter(
    child => child.userData.kadrinPrimitiveType === "box"
  ).length;

  const object = new THREE.Mesh(geometry, material("#9da3ad"));

  object.userData.kadrinPrimitiveType = type;
  object.name = name + " " + (modelRoot.children.length + 1);

  if (isCube) {
    object.position.set(0, 0.5 + cubeCount * 1.05, 0);
  } else {
    object.position.set(0, 0.8, 0);
  }

  modelRoot.add(object);
  selectObject(object);
  refreshObjectList();
}

function selectAt(event) {
  if (!renderer || activeProject?.type !== "modeling") return;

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

  if (transformControls) {
    if (object) {
      transformControls.attach(object);
      toolbar.style.display = "flex";
      buildSelectionOutline(object);
    } else {
      transformControls.detach();
      toolbar.style.display = "none";
      clearSelectionOutline();
    }
  }

  refreshObjectList();
}

function refreshObjectList() {
  const container = $("objectItems");
  if (!container) return;

  container.innerHTML = "";
  if (!modelRoot) return;

  modelRoot.children.forEach(object => {
    const button = document.createElement("button");
    button.className = "object-item";
    button.textContent = object.name;
    button.addEventListener("click", () => selectObject(object));
    container.appendChild(button);
  });
}

function disposeObject(object) {
  object.traverse(child => {
    child.geometry?.dispose();

    if (child.material) {
      const materials = Array.isArray(child.material)
        ? child.material
        : [child.material];

      materials.forEach(item => item.dispose());
    }
  });
}

function duplicateSelected() {
  if (!selectedObject) return alert("Выбери объект.");

  const clone = selectedObject.clone(true);
  clone.name = selectedObject.name + " Copy";
  clone.position.x += 1.2;

  modelRoot.add(clone);
  selectObject(clone);
  refreshObjectList();
}

function deleteSelected() {
  if (!selectedObject) return alert("Выбери объект.");

  transformControls?.detach();
  clearSelectionOutline();

  modelRoot.remove(selectedObject);
  disposeObject(selectedObject);
  selectedObject = null;

  toolbar.style.display = "none";
  refreshObjectList();
}

/* Тестовая карта */

function createSampleMap() {
  if (!scene) return;

  if (mapObject) {
    scene.remove(mapObject);
    disposeObject(mapObject);
  }

  const group = new THREE.Group();

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(100, 100),
    material("#426b3b")
  );
  ground.rotation.x = -Math.PI / 2;
  group.add(ground);

  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 100),
    material("#77736a")
  );
  road.rotation.x = -Math.PI / 2;
  road.position.y = 0.02;
  group.add(road);

  for (let i = 0; i < 20; i++) {
    const tree = new THREE.Group();

    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.3, 2, 7),
      material("#65452e")
    );
    trunk.position.y = 1;
    tree.add(trunk);

    const leaves = new THREE.Mesh(
      new THREE.ConeGeometry(1.5, 3.5, 8),
      material("#285c39")
    );
    leaves.position.y = 3.2;
    tree.add(leaves);

    tree.position.set(
      (i % 2 ? 1 : -1) * (10 + Math.random() * 20),
      0,
      -40 + Math.random() * 80
    );

    group.add(tree);
  }

  mapObject = group;
  scene.add(mapObject);

  $("mapModal").classList.add("hidden");

  camera.position.set(0, 18, 32);
  yaw = 0;
  pitch = -0.48;
  updateCamera();
}

function importFile(file, isMap = false) {
  if (!file) return;

  const reader = new FileReader();

  reader.onload = event => {
    loader.parse(
      event.target.result,
      "",
      gltf => {
        if (isMap) {
          if (mapObject) {
            scene.remove(mapObject);
            disposeObject(mapObject);
          }

          mapObject = gltf.scene;
          scene.add(mapObject);
          $("mapModal").classList.add("hidden");

          camera.position.set(0, 18, 32);
          yaw = 0;
          pitch = -0.48;
          updateCamera();
        } else {
          const object = gltf.scene;
          object.name = file.name;
          modelRoot.add(object);

          mixer = null;
          actions = [];

          if (gltf.animations.length) {
            mixer = new THREE.AnimationMixer(object);
            actions = gltf.animations.map(clip =>
              mixer.clipAction(clip)
            );
          }

          selectObject(object);
        }
      },
      error => {
        console.error(error);
        alert("Не удалось загрузить файл.");
      }
    );
  };

  reader.onerror = () => alert("Не удалось прочитать файл.");
  reader.readAsArrayBuffer(file);
}

/* Экспорт */

function exportModel() {
  if (!modelRoot || !modelRoot.children.length) {
    return alert("Нет объектов для экспорта.");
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
      alert("Ошибка экспорта.");
    },
    { binary: true }
  );
}

/* Анимация */

function togglePlayback() {
  if (activeProject?.type !== "animation") return;

  if (!mapObject) {
    $("mapModal").classList.remove("hidden");
    return;
  }

  if (!mixer || !actions.length) {
    alert("У модели пока нет встроенной анимации. Систему анимации добавим следующим этапом.");
    return;
  }

  animationPlaying = !animationPlaying;

  actions.forEach(action => {
    action.paused = !animationPlaying;
    if (animationPlaying) action.play();
  });

  $("playButton").textContent =
    animationPlaying ? "Ⅱ Pause" : "▶ Play";
}

function resizeRenderer() {
  if (!renderer || !camera) return;

  const viewport = $("viewport");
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
  updateSelectionOutline();

  if (mixer && animationPlaying) {
    mixer.update(delta);
  }

  renderer.render(scene, camera);
}

/* Кнопки интерфейса */

$("newProjectButton").addEventListener("click", openProjectModal);
$("closeProjectModal").addEventListener("click", closeProjectModal);

$("createModelingButton").addEventListener("click", () => {
  createProject("modeling");
});

$("createAnimationButton").addEventListener("click", () => {
  createProject("animation");
});

$("backHomeButton").addEventListener("click", returnHome);

$("addButton").addEventListener("click", () => {
  if (activeProject?.type !== "modeling") return;
  $("editorPanel").classList.remove("hidden");
});

$("closeEditorPanel").addEventListener("click", () => {
  $("editorPanel").classList.add("hidden");
});

document.querySelectorAll("[data-shape]").forEach(button => {
  button.addEventListener("click", () => {
    addPrimitive(button.dataset.shape);
  });
});

document.querySelectorAll("[data-transform]").forEach(button => {
  button.addEventListener("click", () => {
    transformControls?.setMode(button.dataset.transform);
  });
});

$("duplicateButton").addEventListener("click", duplicateSelected);
$("deleteButton").addEventListener("click", deleteSelected);

$("objectsButton").addEventListener("click", () => {
  $("objectList").classList.toggle("hidden");
  refreshObjectList();
});

$("exportButton").addEventListener("click", exportModel);

$("importButton").addEventListener("click", () => {
  $("modelInput").click();
});

$("modelInput").addEventListener("change", event => {
  const file = event.target.files[0];
  if (file) importFile(file, false);
  event.target.value = "";
});

$("mapButton").addEventListener("click", () => {
  $("mapModal").classList.remove("hidden");
});

$("closeMapModal").addEventListener("click", () => {
  $("mapModal").classList.add("hidden");
});

$("sampleMapButton").addEventListener("click", createSampleMap);

$("importMapButton").addEventListener("click", () => {
  $("mapInput").click();
});

$("mapInput").addEventListener("change", event => {
  const file = event.target.files[0];
  if (file) importFile(file, true);
  event.target.value = "";
});

$("playButton").addEventListener("click", togglePlayback);

window.addEventListener("resize", resizeRenderer);

renderProjects();
console.log("Kadrin successfully initialized");
