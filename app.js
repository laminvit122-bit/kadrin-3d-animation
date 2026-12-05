
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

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
let clock;
let mixer;

let currentModel = null;
let animationPlaying = true;

let cameraAngle = 0.7;
let cameraHeight = 2.5;
let cameraDistance = 6;

let pointers = new Map();
let previousPinchDistance = null;
let previousX = 0;
let previousY = 0;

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

  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(viewport.clientWidth, viewport.clientHeight);

  viewport.appendChild(renderer.domElement);

  scene.add(new THREE.AmbientLight(0xffffff, 1.3));

  const light = new THREE.DirectionalLight(0xffffff, 2);
  light.position.set(4, 7, 5);
  scene.add(light);

  scene.add(new THREE.GridHelper(
    20, 20, 0x6255a8, 0x303047
  ));

  const cube = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({
      color: "#9875ff",
      roughness: 0.7
    })
  );

  cube.position.y = 0.5;
  cube.name = "Preview Cube";
  scene.add(cube);

  clock = new THREE.Clock();

  updateCamera();
  setupControls();
  animate();

  console.log("Kadrin 3D workspace initialized");
}

function updateCamera() {
  if (!camera) return;

  camera.position.set(
    Math.sin(cameraAngle) * cameraDistance,
    cameraHeight,
    Math.cos(cameraAngle) * cameraDistance
  );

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
      y: event.clientY
    });

    if (pointers.size === 1) {
      const dx = event.clientX - previousX;
      const dy = event.clientY - previousY;

      cameraAngle -= dx * 0.008;

      cameraHeight = THREE.MathUtils.clamp(
        cameraHeight + dy * 0.015,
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
        cameraDistance = THREE.MathUtils.clamp(
          cameraDistance -
          (distance - previousPinchDistance) * 0.015,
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
    }
  }

  canvas.addEventListener("pointerup", releasePointer);
  canvas.addEventListener("pointercancel", releasePointer);
}

function getPinchDistance() {
  const points = [...pointers.values()];

  if (points.length < 2) return 0;

  return Math.hypot(
    points[0].x - points[1].x,
    points[0].y - points[1].y
  );
}

function animate() {
  requestAnimationFrame(animate);

  const delta = clock.getDelta();

  if (mixer && animationPlaying) {
    mixer.update(delta);
  }

  renderer.render(scene, camera);
}

function importModel(file) {
  if (!file) return;

  if (!renderer) createProject();

  const extension = file.name.split(".").pop().toLowerCase();

  if (!["glb", "gltf"].includes(extension)) {
    alert("Please select a GLB or GLTF model.");
    return;
  }

  const reader = new FileReader();

  reader.onload = event => {
    loader.parse(
      event.target.result,
      "",
      gltf => {
        if (currentModel) {
          scene.remove(currentModel);
          disposeObject(currentModel);
        }

        currentModel = gltf.scene;

        const bounds = new THREE.Box3().setFromObject(currentModel);
        const size = bounds.getSize(new THREE.Vector3());
        const center = bounds.getCenter(new THREE.Vector3());

        currentModel.position.sub(center);

        const largest = Math.max(size.x, size.y, size.z);

        if (largest > 0) {
          currentModel.scale.multiplyScalar(3 / largest);
        }

        scene.add(currentModel);

        mixer = null;

        if (gltf.animations.length > 0) {
          mixer = new THREE.AnimationMixer(currentModel);

          gltf.animations.forEach(clip => {
            mixer.clipAction(clip).play();
          });

          animationPlaying = true;
          animateButton.textContent = "Pause";
        } else {
          animateButton.textContent = "Animate";
        }

        projectName.textContent = file.name;

        cameraAngle = 0.7;
        cameraHeight = 2.5;
        cameraDistance = 6;

        updateCamera();

        alert("Model imported successfully!");
      },
      error => {
        console.error(error);
        alert("Model loading failed. Check the file.");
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
    child.geometry?.dispose();

    if (child.material) {
      const materials = Array.isArray(child.material)
        ? child.material
        : [child.material];

      materials.forEach(material => material.dispose());
    }
  });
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

  const data = {
    application: "Kadrin 3D Animation",
    projectName: projectName.textContent,
    camera: {
      angle: cameraAngle,
      height: cameraHeight,
      distance: cameraDistance
    }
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

createButton.addEventListener("click", createProject);

modelsButton.addEventListener("click", () => {
  modelInput.click();
});

modelInput.addEventListener("change", event => {
  importModel(event.target.files[0]);
  modelInput.value = "";
});

animateButton.addEventListener("click", toggleAnimation);

saveButton.addEventListener("click", saveProject);

timelineButton.addEventListener("click", () => {
  alert("Timeline editor is under development.");
});

settingsButton.addEventListener("click", () => {
  alert("Settings are under development.");
});

window.addEventListener("resize", () => {
  if (!renderer) return;

  camera.aspect = viewport.clientWidth / viewport.clientHeight;
  camera.updateProjectionMatrix();

  renderer.setSize(
    viewport.clientWidth,
    viewport.clientHeight
  );
});

console.log("Kadrin application loaded");
