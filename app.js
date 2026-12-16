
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
let scene, camera, renderer, clock, modelRoot, mapObject = null;
let selectedObject = null;
let transformControls = null;
let mixer = null;
let actions = [];
let animationPlaying = false;
let selectionOutline = null;
let toolbar = null;
let materialPanel = null;
let orbitEnabled = false;
let orbitTarget = new THREE.Vector3();
let orbitDistance = 8;
let yaw = 0;
let pitch = -0.25;
let pointerStart = null;
let pointerMoved = false;
let draggingTransform = false;
let pinchDistance = 0;
let gestureMode = "none";
let animationFrameStarted = false;
let playbackStartedAt = 0;

const activePointers = new Map();
const pressedMoves = new Set();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const loader = new GLTFLoader();
const exporter = new GLTFExporter();
const textureLoader = new THREE.TextureLoader();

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

  projects.forEach((project, index) => {
    const card = document.createElement("button");
    card.className = "project-card";
    card.style.animationDelay = `${Math.min(index * 0.06, 0.4)}s`;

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

/* Окна */

function showModal(id) {
  const modal = $(id);
  if (!modal) return;

  modal.classList.remove("hidden", "is-closing");
  void modal.offsetWidth;
  modal.classList.add("is-opening");
}

function hideModal(id, callback) {
  const modal = $(id);
  if (!modal) {
    callback?.();
    return;
  }

  modal.classList.remove("is-opening");
  modal.classList.add("is-closing");

  setTimeout(() => {
    modal.classList.add("hidden");
    modal.classList.remove("is-closing");
    callback?.();
  }, 240);
}

/* Проекты */

function openProjectModal() {
  $("projectNameInput").value = "";
  showModal("projectModal");
}

function closeProjectModal(callback) {
  hideModal("projectModal", callback);
}

function chooseProject(type) {
  const button = type === "modeling"
    ? $("createModelingButton")
    : $("createAnimationButton");

  button.classList.add("selected");
  closeProjectModal(() => createProject(type, true));
}

function createProject(type, modalAlreadyClosed = false) {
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

  if (!modalAlreadyClosed) {
    closeProjectModal(() => openProject(project.id));
  } else {
    openProject(project.id);
  }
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

  $("editorPanel").classList.add("hidden");
  $("objectList").classList.add("hidden");

  selectObject(null);
  initializeScene();

  requestAnimationFrame(() => {
    resizeRenderer();
    requestAnimationFrame(resizeRenderer);
  });

  if (project.type === "animation" && !mapObject) {
    showModal("mapModal");
  } else {
    $("mapModal").classList.add("hidden");
  }

  if (project.type === "modeling" && modelRoot && !modelRoot.children.length) {
    addPrimitive("box");
  }

  updateFixationButton();
}

function returnHome() {
  $("editorScreen").classList.add("hidden");
  $("homeScreen").classList.remove("hidden");
  $("mapModal").classList.add("hidden");
  $("editorPanel").classList.add("hidden");

  selectObject(null);
  pressedMoves.clear();
  activePointers.clear();
  pointerStart = null;
  gestureMode = "none";
  renderProjects();
}

/* 3D-сцена */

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
      1000
    );

    camera.position.set(0, 12, 24);

    renderer = new THREE.WebGLRenderer({
      antialias: true,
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
    renderer.domElement.style.touchAction = "none";

    viewport.insertBefore(renderer.domElement, viewport.firstChild);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x55556b, 2));

    const light = new THREE.DirectionalLight(0xffffff, 1.5);
    light.position.set(20, 40, 20);
    scene.add(light);

    // Исправленная сетка: меньше линий и меньше графических артефактов.
    const grid = new THREE.GridHelper(
      200,
      100,
      0x9870ff,
      0x49415f
    );

    grid.material.forEach(material => {
      material.transparent = true;
      material.opacity = 0.65;
      material.depthWrite = false;
    });

    grid.renderOrder = -1;
    scene.add(grid);

    modelRoot = new THREE.Group();
    modelRoot.name = "Kadrin Model";
    scene.add(modelRoot);

    transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setMode("translate");

    scene.add(
      typeof transformControls.getHelper === "function"
        ? transformControls.getHelper()
        : transformControls
    );

    transformControls.addEventListener("dragging-changed", event => {
      draggingTransform = event.value;
      if (draggingTransform) {
        pointerStart = null;
        gestureMode = "none";
      }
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

/* Иконки панели */

const ICONS = {
  move: '<svg viewBox="0 0 24 24"><path d="M12 2v20M2 12h20M12 2l-3 3m3-3 3 3M12 22l-3-3m3 3 3-3M2 12l3-3m-3 3 3 3m16-3-3-3m3 3-3 3"/></svg>',
  rotate: '<svg viewBox="0 0 24 24"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.6 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12.4-3"/></svg>',
  scale: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M4 4l7 7m9-7-7 7m7 9-7-7m-9 7 7-7"/></svg>',
  material: '<svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 9 9c0-1.1-.9-2-2-2h-2a2 2 0 0 1-2-2V6a3 3 0 0 0-3-3Z"/><circle cx="7.5" cy="10" r="1"/><circle cx="10" cy="6.5" r="1"/><circle cx="15.5" cy="7.5" r="1"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg>',
  hide: '<svg viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c5 0 8.5 4.5 9 7-.2 1-1 2.1-2.2 3.2M6.2 6.2C3.8 7.8 2.3 10.2 2 12c.3 1.5 3.8 7 10 7 1.1 0 2.1-.2 3-.5"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M3 6h18M8 6V4h8v2m3 0-1 15H6L5 6m4 4v7m6-7v7"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg>',
  texture: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>'
};

function createSelectionToolbar() {
  if (toolbar) return;

  const style = document.createElement("style");
  style.textContent = `
    #kadrinSelectionToolbar {
      display:none; flex-shrink:0; flex-wrap:wrap; gap:8px;
      padding:10px; background:#191824; border-top:1px solid #554078;
      align-items:center; justify-content:space-around; z-index:8;
    }
    #kadrinSelectionToolbar .tool-icon {
      min-width:62px; min-height:58px; flex:1;
      display:flex; flex-direction:column; align-items:center;
      justify-content:center; gap:5px; border-radius:11px;
      border:1px solid #39334c; background:#292638;
      color:#dcd5ef; font-size:10px; padding:7px 3px;
      transition:transform .18s ease, background .18s ease,
        box-shadow .18s ease, border-color .18s ease;
    }
    #kadrinSelectionToolbar .tool-icon svg {
      width:23px; height:23px; fill:none; stroke:currentColor;
      stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round;
    }
    #kadrinSelectionToolbar .tool-icon.active {
      background:#6544a9; border-color:#b99aff; color:white;
      box-shadow:0 0 14px #8959ed99;
    }
    #kadrinSelectionToolbar .tool-icon.danger {
      color:#ff858b; border-color:#62333d;
    }
    #kadrinSelectionToolbar .tool-icon.danger:active {
      background:#71323c;
    }
    #kadrinSelectionToolbar .tool-icon.fixation-active {
      background:#6544a9; color:white;
    }
    #kadrinMaterialPanel {
      display:none; width:100%; padding:11px; border-radius:10px;
      background:#11111b; border:1px solid #45375f; gap:9px;
    }
    #kadrinMaterialPanel.open { display:grid; }
    #kadrinMaterialPanel .material-row {
      display:flex; align-items:center; justify-content:space-between;
      gap:10px; color:#dcd5ef; font-size:12px;
    }
    #kadrinMaterialPanel input[type=color] {
      width:42px; height:34px; border:0; background:transparent;
    }
    #kadrinMaterialPanel button {
      padding:10px; border-radius:8px; background:#6848b2;
      color:white; font-size:11px;
    }
    #kadrinHidePanel {
      display:none; width:100%; padding:10px; gap:8px;
      border-radius:10px; background:#11111b; border:1px solid #45375f;
    }
    #kadrinHidePanel.open { display:grid; }
    #kadrinHidePanel button {
      padding:10px; border-radius:8px; background:#302d40;
      color:#eee; font-size:11px;
    }
    #kadrinHidePanel input {
      width:100%; padding:10px; border-radius:8px;
      border:1px solid #514071; background:#242132; color:white;
    }
    #kadrinSelectionToolbar .tool-icon:active {
      transform:scale(.94);
    }
    #addButton.kadrin-add-hidden { display:none !important; }
    @media (prefers-reduced-motion: reduce) {
      #kadrinSelectionToolbar *, #kadrinSelectionToolbar *::before {
        animation:none !important; transition:none !important;
      }
    }
  `;
  document.head.appendChild(style);

  toolbar = document.createElement("div");
  toolbar.id = "kadrinSelectionToolbar";
  toolbar.innerHTML = `
    <button class="tool-icon active" data-mode="translate">${ICONS.move}<span>Позиция</span></button>
    <button class="tool-icon" data-mode="rotate">${ICONS.rotate}<span>Вращение</span></button>
    <button class="tool-icon" data-mode="scale">${ICONS.scale}<span>Масштаб</span></button>
    <button class="tool-icon" id="kadrinMaterialButton">${ICONS.material}<span>Материал</span></button>
    <button class="tool-icon" id="kadrinCopyButton">${ICONS.copy}<span>Копировать</span></button>
    <button class="tool-icon" id="kadrinHideButton">${ICONS.hide}<span>Скрыть</span></button>
    <button class="tool-icon danger" id="kadrinDeleteButton">${ICONS.trash}<span>Удалить</span></button>
    <div id="kadrinMaterialPanel">
      <div class="material-row"><strong>Материал объекта</strong><button id="kadrinTextureButton">${ICONS.texture} Текстура</button></div>
      <div class="material-row"><span>Цвет</span><input id="kadrinColorInput" type="color" value="#9da3ad"></div>
      <small style="color:#9992aa">Загрузка текстуры заменит текущую текстуру выбранной модели.</small>
    </div>
    <div id="kadrinHidePanel">
      <strong style="font-size:12px">Скрытие объекта</strong>
      <button id="kadrinHideNow">Скрыть сейчас</button>
      <div style="color:#aaa;font-size:11px">Скрыть через сколько секунд после начала воспроизведения:</div>
      <input id="kadrinHideSeconds" type="number" min="0.1" max="3600" step="0.1" value="5">
      <button id="kadrinHideTimed">Установить скрытие по времени</button>
    </div>
  `;

  $("editorScreen").insertBefore(toolbar, $("editorPanel"));

  materialPanel = $("kadrinMaterialPanel");

  toolbar.querySelectorAll("[data-mode]").forEach(button => {
    button.addEventListener("click", () => {
      if (!selectedObject) return;
      transformControls.setMode(button.dataset.mode);
      toolbar.querySelectorAll("[data-mode]").forEach(item =>
        item.classList.toggle("active", item === button)
      );
    });
  });

  $("kadrinMaterialButton").addEventListener("click", () => {
    materialPanel.classList.toggle("open");
    $("kadrinHidePanel").classList.remove("open");
  });

  $("kadrinColorInput").addEventListener("input", event => {
    if (!selectedObject) return;
    selectedObject.traverse(child => {
      if (!child.isMesh || !child.material) return;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach(mat => {
        if (mat.color) mat.color.set(event.target.value);
      });
    });
  });

  $("kadrinTextureButton").addEventListener("click", () => $("kadrinTextureInput").click());
  $("kadrinCopyButton").addEventListener("click", duplicateSelected);
  $("kadrinDeleteButton").addEventListener("click", deleteSelected);

  $("kadrinHideButton").addEventListener("click", () => {
    $("kadrinHidePanel").classList.toggle("open");
    materialPanel.classList.remove("open");
  });

  $("kadrinHideNow").addEventListener("click", hideSelectedNow);
  $("kadrinHideTimed").addEventListener("click", setTimedHide);
  $("kadrinFixationButton")?.addEventListener("click", toggleFixation);
}

/* Скрытие и текстуры */

function hideSelectedNow() {
  if (!selectedObject) return;
  const object = selectedObject;
  object.visible = false;
  object.userData.kadrinHidden = true;
  object.userData.kadrinHideAt = null;
  selectObject(null);
  refreshObjectList();
}

function setTimedHide() {
  if (!selectedObject) return;

  const seconds = Number($("kadrinHideSeconds").value);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    alert("Укажи время больше нуля.");
    return;
  }

  if (!mixer) {
    alert("Для скрытия по времени нужна модель со встроенной анимацией. Импортируй анимированную GLB-модель и нажми Play.");
    return;
  }

  selectedObject.userData.kadrinHideAfter = seconds;
  selectedObject.userData.kadrinHideAt = null;
  $("kadrinHidePanel").classList.remove("open");
  alert(`Объект скроется через ${seconds} сек. после запуска анимации.`);
}

function applyTexture(file) {
  if (!file || !selectedObject) return;

  const url = URL.createObjectURL(file);
  textureLoader.load(
    url,
    texture => {
      texture.colorSpace = THREE.SRGBColorSpace;
      selectedObject.traverse(child => {
        if (!child.isMesh || !child.material) return;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach(oldMat => {
          const newMat = oldMat.clone();
          newMat.map = texture;
          newMat.color?.set(0xffffff);
          newMat.needsUpdate = true;
          if (Array.isArray(child.material)) {
            const index = child.material.indexOf(oldMat);
            child.material[index] = newMat;
          } else {
            child.material = newMat;
          }
        });
      });
      URL.revokeObjectURL(url);
    },
    undefined,
    error => {
      console.error(error);
      URL.revokeObjectURL(url);
      alert("Не удалось загрузить текстуру.");
    }
  );
}

/* Панель выделения */

function updateFixationButton() {
  const button = $("kadrinFixationButton");
  if (!button) return;
  button.classList.toggle("fixation-active", orbitEnabled);
  button.textContent = orbitEnabled ? "◎ Закреплено" : "◎ Фиксация";
}

function toggleFixation() {
  if (!selectedObject) return;

  if (orbitEnabled) {
    orbitEnabled = false;
    updateFixationButton();
    updateCamera();
    return;
  }

  selectedObject.updateWorldMatrix(true, false);
  selectedObject.getWorldPosition(orbitTarget);

  const offset = camera.position.clone().sub(orbitTarget);
  orbitDistance = Math.max(2, offset.length());
  if (orbitDistance > 100) orbitDistance = 8;

  yaw = Math.atan2(offset.x, offset.z);
  pitch = Math.asin(THREE.MathUtils.clamp(offset.y / orbitDistance, -1, 1));
  orbitEnabled = true;
  pressedMoves.clear();
  updateFixationButton();
  updateCamera();
}

function updateOrbitTarget() {
  if (!orbitEnabled || !selectedObject) return;
  selectedObject.updateWorldMatrix(true, false);
  selectedObject.getWorldPosition(orbitTarget);
  updateCamera();
}

/* Обводка выделения */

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
    const edges = new THREE.EdgesGeometry(child.geometry, 10);

    const glow = new THREE.LineSegments(
      edges,
      new THREE.LineBasicMaterial({
        color: 0x873cff,
        depthTest: false,
        transparent: true,
        opacity: 0.95
      })
    );
    glow.matrixAutoUpdate = false;
    glow.matrix.copy(child.matrixWorld);
    glow.renderOrder = 998;

    const mid = new THREE.LineSegments(
      edges.clone(),
      new THREE.LineBasicMaterial({
        color: 0x9c5cff,
        depthTest: false,
        transparent: true,
        opacity: 1
      })
    );
    mid.matrixAutoUpdate = false;
    mid.matrix.copy(child.matrixWorld);
    mid.renderOrder = 999;

    const line = new THREE.LineSegments(
      edges.clone(),
      new THREE.LineBasicMaterial({
        color: 0xf0dcff,
        depthTest: false,
        transparent: true,
        opacity: 1
      })
    );
    line.matrixAutoUpdate = false;
    line.matrix.copy(child.matrixWorld);
    line.renderOrder = 1000;

    selectionOutline.add(glow, mid, line);
  });

  scene.add(selectionOutline);
}

function updateSelectionOutline() {
  if (!selectionOutline || !selectedObject) return;
  selectedObject.updateWorldMatrix(true, true);

  let index = 0;
  selectedObject.traverse(child => {
    if (!child.isMesh || !child.geometry) return;
    for (let i = 0; i < 3; i++) {
      const line = selectionOutline.children[index++];
      if (line) line.matrix.copy(child.matrixWorld);
    }
  });
}

function animateSelectionOutline() {
  if (!selectionOutline || !clock) return;
  const pulse = (Math.sin(clock.elapsedTime * 2.5) + 1) / 2;

  selectionOutline.children.forEach((line, index) => {
    if (!line.material) return;
    line.material.opacity = index % 3 === 0
      ? 0.35 + pulse * 0.65
      : 0.8 + pulse * 0.2;
  });
}

function selectObject(object) {
  selectedObject = object;

  if (transformControls) {
    if (object) {
      transformControls.attach(object);
      toolbar.style.display = "flex";
      $("editorPanel").classList.add("hidden");
      $("addButton").classList.add("kadrin-add-hidden");
      materialPanel?.classList.remove("open");
      $("kadrinHidePanel")?.classList.remove("open");
      buildSelectionOutline(object);
      if (orbitEnabled) updateOrbitTarget();
    } else {
      transformControls.detach();
      toolbar.style.display = "none";
      $("addButton").classList.remove("kadrin-add-hidden");
      materialPanel?.classList.remove("open");
      $("kadrinHidePanel")?.classList.remove("open");
      clearSelectionOutline();

      if (orbitEnabled) {
        orbitEnabled = false;
        updateFixationButton();
        updateCamera();
      }
    }
  }

  refreshObjectList();
}

/* Камера */

function setupCamera() {
  const canvas = renderer.domElement;

  canvas.addEventListener("pointerdown", event => {
    if (draggingTransform) return;

    activePointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY
    });

    if (activePointers.size === 1) {
      gestureMode = "rotate";
      pointerStart = { x: event.clientX, y: event.clientY };
      pointerMoved = false;
    } else if (activePointers.size === 2) {
      gestureMode = "pinch";
      pointerStart = null;
      pointerMoved = true;
      pinchDistance = getPinchDistance();
    }
  });

  canvas.addEventListener("pointermove", event => {
    if (!activePointers.has(event.pointerId) || draggingTransform) return;

    activePointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY
    });

    if (activePointers.size >= 2 || gestureMode === "pinch") {
      const nextDistance = getPinchDistance();
      if (pinchDistance > 0 && nextDistance > 0) {
        const difference = nextDistance - pinchDistance;
        if (orbitEnabled) {
          orbitDistance = THREE.MathUtils.clamp(
            orbitDistance - difference * 0.025, 1.5, 250
          );
        } else {
          camera.position.addScaledVector(cameraDirection(), difference * 0.025);
        }
        updateCamera();
      }
      pinchDistance = nextDistance;
      pointerMoved = true;
      return;
    }

    if (gestureMode !== "rotate" || !pointerStart) return;

    const dx = event.clientX - pointerStart.x;
    const dy = event.clientY - pointerStart.y;
    if (Math.abs(dx) + Math.abs(dy) > 2) pointerMoved = true;

    yaw += dx * 0.005;
    pitch = THREE.MathUtils.clamp(pitch - dy * 0.005, -1.45, 1.45);
    pointerStart.x = event.clientX;
    pointerStart.y = event.clientY;
    updateCamera();
  });

  function finishPointer(event) {
    const wasSingleTap =
      activePointers.size === 1 &&
      gestureMode === "rotate" &&
      !pointerMoved &&
      !draggingTransform;

    activePointers.delete(event.pointerId);
    if (wasSingleTap) selectAt(event);

    if (activePointers.size === 1) {
      const remaining = [...activePointers.values()][0];
      pointerStart = { x: remaining.x, y: remaining.y };
      gestureMode = "rotate";
      pointerMoved = true;
    } else if (activePointers.size === 0) {
      pointerStart = null;
      pinchDistance = 0;
      gestureMode = "none";
    } else {
      gestureMode = "pinch";
      pinchDistance = getPinchDistance();
    }
  }

  canvas.addEventListener("pointerup", finishPointer);
  canvas.addEventListener("pointercancel", finishPointer);

  canvas.addEventListener("wheel", event => {
    event.preventDefault();
    if (orbitEnabled) {
      orbitDistance = THREE.MathUtils.clamp(
        orbitDistance + event.deltaY * 0.015, 1.5, 250
      );
    } else {
      camera.position.addScaledVector(cameraDirection(), -event.deltaY * 0.025);
    }
    updateCamera();
  }, { passive: false });

  document.querySelectorAll("[data-move]").forEach(button => {
    const direction = button.dataset.move;
    button.addEventListener("pointerdown", event => {
      event.preventDefault();
      if (!orbitEnabled) pressedMoves.add(direction);
    });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(type => {
      button.addEventListener(type, () => pressedMoves.delete(direction));
    });
  });
}

function getPinchDistance() {
  const points = [...activePointers.values()];
  if (points.length < 2) return 0;
  const dx = points[0].x - points[1].x;
  const dy = points[0].y - points[1].y;
  return Math.sqrt(dx * dx + dy * dy);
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

  if (orbitEnabled) {
    const offset = new THREE.Vector3(
      Math.sin(yaw) * Math.cos(pitch) * orbitDistance,
      Math.sin(pitch) * orbitDistance,
      Math.cos(yaw) * Math.cos(pitch) * orbitDistance
    );
    camera.position.copy(orbitTarget).add(offset);
    camera.lookAt(orbitTarget);
  } else {
    camera.lookAt(camera.position.clone().add(cameraDirection()));
  }
}

function updateMovement(delta) {
  if (!camera || !pressedMoves.size || orbitEnabled) return;

  const forward = cameraDirection();
  const right = new THREE.Vector3().crossVectors(forward, camera.up).normalize();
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
  return new THREE.MeshStandardMaterial({ color, roughness: 0.65 });
}

function addPrimitive(type) {
  if (!modelRoot) return;

  let geometry;
  let name;

  switch (type) {
    case "box": geometry = new THREE.BoxGeometry(1, 1, 1); name = "Cube"; break;
    case "sphere": geometry = new THREE.SphereGeometry(0.6, 24, 16); name = "Sphere"; break;
    case "cylinder": geometry = new THREE.CylinderGeometry(0.5, 0.5, 1.5, 24); name = "Cylinder"; break;
    case "cone": geometry = new THREE.ConeGeometry(0.6, 1.4, 24); name = "Cone"; break;
    case "plane": geometry = new THREE.PlaneGeometry(2, 2); name = "Plane"; break;
    case "torus": geometry = new THREE.TorusGeometry(0.65, 0.2, 12, 32); name = "Torus"; break;
    default: return;
  }

  const cubeCount = modelRoot.children.filter(
    child => child.userData.kadrinPrimitiveType === "box"
  ).length;

  const object = new THREE.Mesh(geometry, material("#9da3ad"));
  object.userData.kadrinPrimitiveType = type;
  object.name = name + " " + (modelRoot.children.length + 1);

  if (type === "box") object.position.set(0, 0.5 + cubeCount * 1.05, 0);
  else object.position.set(0, 0.8, 0);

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
  const visibleObjects = modelRoot.children.filter(object => object.visible);
  const hits = raycaster.intersectObjects(visibleObjects, true);

  if (!hits.length) {
    selectObject(null);
    return;
  }

  let object = hits[0].object;
  while (object.parent && object.parent !== modelRoot) object = object.parent;
  selectObject(object);
}

function refreshObjectList() {
  const container = $("objectItems");
  if (!container) return;

  container.innerHTML = "";
  if (!modelRoot) return;

  modelRoot.children.forEach(object => {
    const button = document.createElement("button");
    button.className = "object-item";
    button.textContent = (object.visible ? "◉ " : "○ ") + object.name;
    if (object === selectedObject) button.classList.add("active");

    button.addEventListener("click", () => {
      object.visible = true;
      object.userData.kadrinHidden = false;
      object.userData.kadrinHideAt = null;
      selectObject(object);
      refreshObjectList();
    });

    container.appendChild(button);
  });
}

function disposeObject(object) {
  object.traverse(child => {
    child.geometry?.dispose();
    if (child.material) {
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach(item => item.dispose());
    }
  });
}

function duplicateSelected() {
  if (!selectedObject) return;

  const clone = selectedObject.clone(true);
  clone.traverse(child => {
    if (!child.isMesh || !child.material) return;
    child.material = Array.isArray(child.material)
      ? child.material.map(item => item.clone())
      : child.material.clone();
  });

  clone.name = selectedObject.name + " Copy";
  clone.position.x += 1.2;
  clone.visible = true;
  clone.userData.kadrinHidden = false;
  clone.userData.kadrinHideAfter = null;
  clone.userData.kadrinHideAt = null;

  modelRoot.add(clone);
  selectObject(clone);
  refreshObjectList();
}

function deleteSelected() {
  if (!selectedObject) return;

  const object = selectedObject;
  transformControls?.detach();
  clearSelectionOutline();
  modelRoot.remove(object);
  disposeObject(object);
  selectedObject = null;

  if (orbitEnabled) {
    orbitEnabled = false;
    updateFixationButton();
    updateCamera();
  }

  toolbar.style.display = "none";
  $("addButton").classList.remove("kadrin-add-hidden");
  $("editorPanel").classList.add("hidden");
  refreshObjectList();
}

/* Карта */

function createSampleMap() {
  if (!scene) return;

  if (mapObject) {
    scene.remove(mapObject);
    disposeObject(mapObject);
  }

  const group = new THREE.Group();

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(100, 100), material("#426b3b")
  );
  ground.rotation.x = -Math.PI / 2;
  group.add(ground);

  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 100), material("#77736a")
  );
  road.rotation.x = -Math.PI / 2;
  road.position.y = 0.02;
  group.add(road);

  for (let i = 0; i < 20; i++) {
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.3, 2, 7), material("#65452e")
    );
    trunk.position.y = 1;
    tree.add(trunk);

    const leaves = new THREE.Mesh(
      new THREE.ConeGeometry(1.5, 3.5, 8), material("#285c39")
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
  hideModal("mapModal");

  orbitEnabled = false;
  updateFixationButton();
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
          hideModal("mapModal");
          orbitEnabled = false;
          updateFixationButton();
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
            actions = gltf.animations.map(clip => mixer.clipAction(clip));
          }

          selectObject(object);
          refreshObjectList();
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
    alert("Нет объектов для экспорта.");
    return;
  }

  exporter.parse(
    modelRoot,
    result => {
      const blob = new Blob([result], { type: "model/gltf-binary" });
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

/* Воспроизведение */

function togglePlayback() {
  if (activeProject?.type !== "animation") return;

  if (!mapObject) {
    showModal("mapModal");
    return;
  }

  if (!mixer || !actions.length) {
    alert("У модели пока нет встроенной анимации. Импортируй анимированную GLB-модель.");
    return;
  }

  animationPlaying = !animationPlaying;

  if (animationPlaying) {
    playbackStartedAt = mixer.time;
    modelRoot.children.forEach(object => {
      const delay = object.userData.kadrinHideAfter;
      if (Number.isFinite(delay)) {
        object.userData.kadrinHideAt = playbackStartedAt + delay;
      }
    });
  }

  actions.forEach(action => {
    action.paused = !animationPlaying;
    if (animationPlaying) action.play();
  });

  $("playButton").textContent = animationPlaying ? "Ⅱ Pause" : "▶ Play";
}

/* Размер сцены и цикл */

function resizeRenderer() {
  if (!renderer || !camera) return;

  const viewport = $("viewport");
  const width = viewport.clientWidth;
  const height = viewport.clientHeight;
  if (!width || !height) return;

  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
}

function animate() {
  requestAnimationFrame(animate);
  if (!renderer || !scene || !camera) return;

  const delta = Math.min(clock.getDelta(), 0.05);
  updateMovement(delta);
  updateSelectionOutline();
  animateSelectionOutline();

  if (mixer && animationPlaying) {
    mixer.update(delta);

    modelRoot.children.forEach(object => {
      const hideAt = object.userData.kadrinHideAt;
      if (Number.isFinite(hideAt) && mixer.time >= hideAt && object.visible) {
        object.visible = false;
        object.userData.kadrinHidden = true;
        if (object === selectedObject) selectObject(null);
        refreshObjectList();
      }
    });
  }

  renderer.render(scene, camera);
}

/* Кнопки интерфейса */

$("newProjectButton").addEventListener("click", openProjectModal);
$("closeProjectModal").addEventListener("click", () => closeProjectModal());

$("createModelingButton").addEventListener("click", () => chooseProject("modeling"));
$("createAnimationButton").addEventListener("click", () => chooseProject("animation"));
$("backHomeButton").addEventListener("click", returnHome);

$("addButton").addEventListener("click", () => {
  if (activeProject?.type !== "modeling" || selectedObject) return;
  $("editorPanel").classList.remove("hidden");
  requestAnimationFrame(() => {
    resizeRenderer();
    requestAnimationFrame(resizeRenderer);
  });
});

$("closeEditorPanel").addEventListener("click", () => {
  $("editorPanel").classList.add("hidden");
  requestAnimationFrame(() => {
    resizeRenderer();
    requestAnimationFrame(resizeRenderer);
  });
});

document.querySelectorAll("[data-shape]").forEach(button => {
  button.addEventListener("click", () => addPrimitive(button.dataset.shape));
});

document.querySelectorAll("[data-transform]").forEach(button => {
  button.addEventListener("click", () => {
    if (selectedObject) transformControls?.setMode(button.dataset.transform);
  });
});

$("duplicateButton").addEventListener("click", duplicateSelected);
$("deleteButton").addEventListener("click", deleteSelected);

$("objectsButton").addEventListener("click", () => {
  $("objectList").classList.toggle("hidden");
  refreshObjectList();
});

$("exportButton").addEventListener("click", exportModel);

$("importButton").addEventListener("click", () => $("modelInput").click());
$("modelInput").addEventListener("change", event => {
  const file = event.target.files[0];
  if (file) importFile(file, false);
  event.target.value = "";
});

$("mapButton").addEventListener("click", () => showModal("mapModal"));
$("closeMapModal").addEventListener("click", () => hideModal("mapModal"));
$("sampleMapButton").addEventListener("click", createSampleMap);
$("importMapButton").addEventListener("click", () => $("mapInput").click());

$("mapInput").addEventListener("change", event => {
  const file = event.target.files[0];
  if (file) importFile(file, true);
  event.target.value = "";
});

$("playButton").addEventListener("click", togglePlayback);

const textureInput = document.createElement("input");
textureInput.type = "file";
textureInput.accept = "image/*";
textureInput.id = "kadrinTextureInput";
textureInput.hidden = true;
textureInput.addEventListener("change", event => {
  applyTexture(event.target.files[0]);
  event.target.value = "";
});
document.body.appendChild(textureInput);

renderProjects();
console.log("Kadrin successfully initialized");
