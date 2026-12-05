
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

import { GLTFLoader } from "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js";

const viewport = document.getElementById("viewport");
const welcome = document.getElementById("welcome");

const createButton = document.getElementById("createButton");
const saveButton = document.getElementById("saveButton");
const modelsButton = document.getElementById("modelsButton");
const animateButton = document.getElementById("animateButton");
const timelineButton = document.getElementById("timelineButton");
const settingsButton = document.getElementById("settingsButton");

const modelInput = document.getElementById("modelInput");
const projectName = document.getElementById("projectName");

let scene;
let camera;
let renderer;
let mixer;
let clock;

let currentModel = null;
let currentModelName = "";
let animationActions = [];

let cameraAngle = 0.7;
let cameraHeight = 2.5;
let cameraDistance = 6;

let animationPlaying = true;
let isDragging = false;
let previousX = 0;
let previousY = 0;

const pointers = new Map();
let previousPinchDistance = null;

const loader = new GLTFLoader();

function createProject() {
  if (renderer) return;

  welcome?.remove();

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

  renderer.setPixelRatio(
    Math.min(window.devicePixelRatio, 1.5)
  );

  renderer.setSize(
    viewport.clientWidth,
    viewport.clientHeight
  );

  viewport.appendChild(renderer.domElement);

  scene.add(new THREE.AmbientLight(0xffffff, 1.3));

  const light = new THREE.DirectionalLight(0xffffff, 2);
  light.position.set(4, 7, 5);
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
    roughness: 0.7
  });

  const cube = new THREE.Mesh(geometry, material);
  cube.position.y = 0.5;
  cube.name = "Preview Cube";

  scene.add(cube);

  clock = new THREE.Clock();

  updateCamera();
  setupControls();
  animate();
}

function updateCamera() {
  if (!camera) return;

  camera.position.x =
    Math.sin(cameraAngle) * cameraDistance;

  camera.position.z =
    Math.cos(cameraAngle) * cameraDistance;

  camera.position.y = cameraHeight;

  camera.lookAt(0, 0.7, 0);
}

function setupControls() {
  const canvas = renderer.domElement;

  canvas.style.touchAction = "none";

  canvas.addEventListener("pointerdown", event => {
    pointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY
    });

    canvas.setPointerCapture(event.pointerId);

    if (pointers.size === 1) {
      isDragging = true;
      previousX = event.clientX;
      previousY = event.clientY;
    }

    if (pointers.size === 2) {
      isDragging = false;
      previousPinchDistance = getPinchDistance();
    }
  });

  canvas.addEventListener("pointermove", event => {
    if (!pointers.has(event.pointerId)) return;

    const oldPointer = pointers.get(event.pointerId);

    pointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY
    });

    if (pointers.size === 1 && isDragging) {
      const deltaX = event.clientX - previousX;
      const deltaY = event.clientY - previousY;

      cameraAngle -= deltaX * 0.008;

      cameraHeight = THREE.MathUtils.clamp(
        cameraHeight + deltaY * 0.015,
        0.5,
        8
      );

      previousX = event.clientX;
      previousY = event.clientY;

      updateCamera();
    }

    if (pointers.size === 2) {
      const distance = getPinchDistance();

      if (previousPinchDistance !== null) {
        const change = distance - previousPinchDistance;

        cameraDistance = THREE.MathUtils.clamp(
          cameraDistance - change * 0.015,
          2,
          20
        );

        updateCamera();
      }

      previousPinchDistance = distance;
    }
  });

  function releasePointer(event) {
    pointers.delete(event.pointerId);

    if (pointers.size < 2) {
      previousPinchDistance = null;
    }

    if (pointers.size === 1) {
      const remaining = [...pointers.values()][0];
      previousX = remaining.x;
      previousY = remaining.y;
      isDragging = true;
    } else {
      isDragging = false;
    }
  }

  canvas.addEventListener("pointerup", releasePointer);
  canvas.addEventListener("pointercancel", releasePointer);

  canvas.addEventListener("wheel", event => {
    event.preventDefault();

    cameraDistance = THREE.MathUtils.clamp(
      cameraDistance + event.deltaY * 0.01,
      2,
      20
    );

    updateCamera();
  }, { passive: false });
}

function getPinchDistance() {
  const values = [...pointers.values()];

  if (values.length < 2) return 0;

  const dx = values[0].x - values[1].x;
  const dy = values[0].y - values[1].y;

  return Math.sqrt(dx * dx + dy * dy);
}

function loadModel(file) {
  if (!file) return;

  if (!renderer) {
    createProject();
  }

  const extension = file.name.split(".").pop().toLowerCase();

  if (!["glb", "gltf"].includes(extension)) {
    alert("Please select a GLB or GLTF file.");
    return;
  }

  const reader = new FileReader();

  reader.onload = event => {
    const data = event.target.result;

    loader.parse(
      data,
      "",
      gltf => {
        if (currentModel) {
          scene.remove(currentModel);
          disposeObject(currentModel);
        }

        currentModel = gltf.scene;
        currentModelName = file.name;

        const box = new THREE.Box3().setFromObject(currentModel);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());

        currentModel.position.sub(center);

        const maxDimension = Math.max(
          size.x,
          size.y,
          size.z
        );

        if (maxDimension > 0) {
          const scale = 3 / maxDimension;
          currentModel.scale.multiplyScalar(scale);
        }

        scene.add(currentModel);

        mixer = null;
        animationActions = [];

        if (gltf.animations && gltf.animations.length > 0) {
          mixer = new THREE.AnimationMixer(currentModel);

          animationActions = gltf.animations.map(clip => {
            const action = mixer.clipAction(clip);
            action.play();
            return action;
          });

          animationPlaying = true;
          animateButton.textContent = "Pause";
        } else {
          animateButton.textContent = "Animate";
        }

        projectName.textContent = file.name;

        cameraDistance = 6;
        cameraHeight = 2.5;
        cameraAngle = 0.7;

        updateCamera();

        alert(
          gltf.animations.length
            ? "Model imported with animations!"
            : "Model imported successfully!"
        );
      },
      error => {
        console.error(error);
        alert("Could not load this model. Check the file.");
      }
    );
  };

  reader.onerror = () => {
    alert("Could not read the selected file.");
  };

  reader.readAsArrayBuffer(file);
}

function disposeObject(object) {
  object.traverse(child => {
    if (child.geometry) {
      child.geometry.dispose();
    }

    if (child.material) {
      const materials = Array.isArray(child.material)
        ? child.material
        : [child.material];

      materials.forEach(material => material.dispose());
    }
  });
}

function animate() {
  requestAnimationFrame(animate);

  const delta = clock.getDelta();

  if (mixer && animationPlaying) {
    mixer.update(delta);
  }

  renderer.render(scene, camera);
}

function toggleAnimation() {
  if (!mixer) {
    alert("This model has no built-in animations.");
    return;
  }

  animationPlaying = !animationPlaying;

  animateButton.textContent = animationPlaying
    ? "Pause"
    : "Play";
}

function saveProject() {
  if (!renderer) {
    alert("Create a project first.");
    return;
  }

  const project = {
    application: "Kadrin 3D Animation",
    projectName: projectName.textContent,
    model: currentModelName,
    camera: {
      angle: cameraAngle,
      height: cameraHeight,
      distance: cameraDistance
    }
  };

  const blob = new Blob(
    [JSON.stringify(project, null, 2)],
    { type: "application/json" }
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = "kadrin-project.json";
  link.click();

  URL.revokeObjectURL(url);
}

createButton.addEventListener("click", createProject);

modelsButton.addEventListener("click", () => {
  modelInput.click();
});

modelInput.addEventListener("change", event => {
  const file = event.target.files[0];

  if (file) loadModel(file);

  event.target.value = "";
});

animateButton.addEventListener("click", toggleAnimation);

saveButton.addEventListener("click", saveProject);

timelineButton.addEventListener("click", () => {
  alert("Timeline editor is coming in a future update.");
});

settingsButton.addEventListener("click", () => {
  alert("Kadrin settings are coming soon.");
});

window.addEventListener("resize", () => {
  if (!renderer) return;

  camera.aspect =
    viewport.clientWidth / viewport.clientHeight;

  camera.updateProjectionMatrix();

  renderer.setSize(
    viewport.clientWidth,
    viewport.clientHeight
  );
});
