import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Fog,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Raycaster,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  TextureLoader,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
} from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import yearSvg from "../assets/27.svg?raw";
import riderSheet from "../assets/rider.png";
import { buildMill } from "./mill";
import {
  groundFragment,
  groundVertex,
  skyFragment,
  skyVertex,
  sunFragment,
  sunVertex,
} from "./shaders";

const { clamp, damp, lerp, smoothstep } = MathUtils;

const START_Z = 12;
const FLIGHT = 230;
const SUN_Z = -430;
const EYE_HEIGHT = 3.4;
const PITCH = 0.15;
const INTERNAL_LINES = 300;
const RIDER_FRAMES = 8;
const RIDER_WIDTH = riderSheet.width / RIDER_FRAMES;
/** Transparent rows under the hooves in every frame of the sheet. */
const RIDER_FOOT_ROWS = 6;
/** How far each frame lifts the rider above the lowest one, in sprite pixels. */
const RIDER_BOB = [0, 1, 2, 3, 4, 3, 2, 1];
/**
 * The drawn lance climbs one pixel every eight. The laser continues those same
 * steps from his hand, measured from the sprite's centre in the lowest frame.
 */
const LASER = { count: 64, step: 8, x: 12, y: 6 };
const LANE_WRAP = 170;
const STREAKS = 220;
const STREAK_DEPTH = 160;
const DUST = 18;
const LEAP_SECONDS = 0.75;
const LEAP_HEIGHT = 2.6;
/** How long the lance stays lit after clicking the rider. */
const SHOT_SECONDS = 1.3;
/** Ground mesh step; the mesh only ever moves by whole steps so it never shimmers. */
const GROUND_STEP = 2;
const CONTROLS = "a, button, input, label, [data-panel]";

/** x, z and size of the mills along the way. */
const MILL_SPOTS = [
  [-34, -52, 1],
  [22, -70, 1.2],
  [58, -46, 0.9],
  [-70, -88, 1.3],
  [-15, -118, 1.2],
  [17, -150, 1.4],
  [78, -122, 1.3],
  [-24, -178, 1.5],
] as const;

/** Mirrors terrain() in the ground shader so mills stand on the hills it draws. */
function terrainHeight(x: number, z: number, travel: number): number {
  const wx = x + travel;
  const swell =
    0.5 +
    0.5 *
      Math.sin(wx * 0.07 + Math.sin(z * 0.05) * 1.3) *
      Math.cos(z * 0.06 + wx * 0.02);
  const ridge = 0.5 + 0.5 * Math.sin(wx * 0.23 + z * 0.17);
  return smoothstep(Math.abs(x), 24, 78) * (2 + swell * 13 + ridge * 3);
}

function buildSun(radius: number, top: string, bottom: string): Mesh {
  return new Mesh(
    new PlaneGeometry(radius * 2, radius * 2),
    new ShaderMaterial({
      fragmentShader: sunFragment,
      uniforms: {
        uBottom: { value: new Color(bottom).convertLinearToSRGB() },
        uTop: { value: new Color(top).convertLinearToSRGB() },
      },
      vertexShader: sunVertex,
    })
  );
}

/** The traced 27 from the wordmark, extruded; one unit tall and centred. */
function buildYear(): Group {
  const { paths } = new SVGLoader().parse(yearSvg);
  const content = new Group();
  for (const path of paths) {
    const material = new MeshBasicMaterial({
      color: path.color,
      fog: false,
      side: DoubleSide,
    });
    const side = new MeshBasicMaterial({
      color: path.color.clone().multiplyScalar(0.22),
      fog: false,
      side: DoubleSide,
    });
    const geometry = new ExtrudeGeometry(path.toShapes(), {
      bevelEnabled: false,
      curveSegments: 6,
      depth: 22,
    });
    content.add(new Mesh(geometry, [material, side]));
  }
  content.position.set(-1518, 130, -11);
  content.scale.y = -1;
  const year = new Group();
  year.add(content);
  year.scale.setScalar(1 / 210);
  const pivot = new Group();
  pivot.add(year);
  return pivot;
}

function buildStreaks(): LineSegments<BufferGeometry, LineBasicMaterial> {
  const positions = new Float32Array(STREAKS * 6);
  const colors = new Float32Array(STREAKS * 6);
  const palette = ["#ffd35a", "#ff7a1f", "#e0163c", "#00ecd4", "#fff3d0"].map(
    (value) => new Color(value)
  );
  for (let i = 0; i < STREAKS; i++) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 7 + Math.random() * 34;
    const x = Math.cos(angle) * radius;
    const y = Math.abs(Math.sin(angle)) * radius * 0.7 + 0.6;
    positions.set([x, y, 0, x, y, 0], i * 6);
    const color = palette[i % palette.length];
    color.toArray(colors, i * 6);
    color.toArray(colors, i * 6 + 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  const streaks = new LineSegments(
    geometry,
    new LineBasicMaterial({
      blending: AdditiveBlending,
      fog: false,
      transparent: true,
      vertexColors: true,
    })
  );
  streaks.frustumCulled = false;
  return streaks;
}

/** Throws when WebGL is unavailable; the page keeps its CSS sky in that case. */
export async function startWorld(
  canvas: HTMLCanvasElement,
  lock: HTMLElement,
  destination: HTMLElement
) {
  const renderer = new WebGLRenderer({ antialias: false, canvas });
  // Reading the logs back waits for each shader, undoing compileAsync below.
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  // Cached here while the GPU is idle; asked for mid-frame, it waits for the shaders.
  renderer.capabilities.getMaxAnisotropy();
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  /** Reduced motion, or paused from the footer. */
  const still = () =>
    calm.matches || document.documentElement.dataset.motion === "off";
  const scene = new Scene();
  scene.fog = new Fog("#3a0f22", 40, 250);
  const camera = new PerspectiveCamera(50, 1, 0.1, 900);
  camera.rotation.order = "YXZ";

  const key = new DirectionalLight("#ffe9c4", 2.6);
  key.position.set(-4, 3, 6);
  scene.add(key, new HemisphereLight("#8a5a78", "#3a1420", 1.6));

  const sky = new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    fragmentShader: skyFragment,
    uniforms: {
      uDrift: { value: new Vector2() },
      uHorizon: { value: 0.35 },
      uNight: { value: 0 },
      uResolution: { value: new Vector2() },
      uSun: { value: new Vector3() },
      uTime: { value: 0 },
    },
    vertexShader: skyVertex,
  });
  const skyMesh = new Mesh(new PlaneGeometry(2, 2), sky);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -1;
  scene.add(skyMesh);

  const sun = buildSun(66, "#f6d684", "#ee7a26");
  const smallSun = buildSun(25, "#f2682a", "#c81e2c");
  scene.add(sun, smallSun);

  const ground = new ShaderMaterial({
    fragmentShader: groundFragment,
    uniforms: {
      uCamera: { value: camera.position },
      uPointer: { value: new Vector3(0, 0, -999) },
      uPointerForce: { value: 0 },
      uShock: { value: new Vector4(0, 0, 0, 0) },
      uSun: { value: new Vector3() },
      uTime: { value: 0 },
      uTravel: { value: 0 },
    },
    vertexShader: groundVertex,
  });
  const groundMesh = new Mesh(
    new PlaneGeometry(340, 320, 170, 160).rotateX(-Math.PI / 2),
    ground
  );
  groundMesh.frustumCulled = false;
  scene.add(groundMesh);
  // Carries the flat on to the horizon, past the end of the detailed mesh.
  const horizon = new Mesh(
    new PlaneGeometry(2400, 500).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color: "#4a1220", fog: false })
  );
  scene.add(horizon);

  const mills = MILL_SPOTS.map(([x, z, size], index) => {
    const mill = buildMill();
    mill.group.scale.setScalar(size);
    mill.group.position.z = z;
    mill.group.rotation.y = x > 0 ? -0.3 : 0.3;
    mill.blades.rotation.z = index;
    scene.add(mill.group);
    return { ...mill, awake: 0, clicked: false, x };
  });
  const giant = { ...buildMill(), awake: 0, clicked: false };
  giant.group.rotation.y = -0.28;
  scene.add(giant.group);

  const riderTexture = new TextureLoader().load(riderSheet.src);
  riderTexture.magFilter = NearestFilter;
  riderTexture.minFilter = NearestFilter;
  riderTexture.generateMipmaps = false;
  riderTexture.colorSpace = SRGBColorSpace;
  riderTexture.repeat.x = 1 / RIDER_FRAMES;
  const rider = new Mesh(
    new PlaneGeometry(RIDER_WIDTH, riderSheet.height),
    new MeshBasicMaterial({
      alphaTest: 0.5,
      fog: false,
      map: riderTexture,
    })
  );
  const beam = new Group();
  const pixelBox = new BoxGeometry(1, 1, 1);
  const laserGlow = new MeshBasicMaterial({ color: "#00c9b7", fog: false });
  const laserCore = new MeshBasicMaterial({ color: "#eafffa", fog: false });
  const laser = Array.from({ length: LASER.count }, (_, index) => {
    const segment = new Group();
    const glow = new Mesh(pixelBox, laserGlow);
    const core = new Mesh(pixelBox, laserCore);
    glow.scale.set(LASER.step, 4, 1);
    core.scale.set(LASER.step, 2, 1);
    core.position.z = 1;
    segment.add(glow, core);
    segment.position.set((index + 0.5) * LASER.step, index, 0);
    beam.add(segment);
    return { core, segment };
  });
  const impact = new Group();
  for (const [width, height] of [
    [15, 3],
    [3, 15],
    [9, 9],
  ]) {
    const ray = new Mesh(pixelBox, laserCore);
    ray.scale.set(width, height, 1);
    impact.add(ray);
  }
  impact.position.z = 3;
  beam.add(impact);
  rider.add(beam);
  scene.add(rider);

  const dust = new Points(
    new BufferGeometry().setAttribute(
      "position",
      new BufferAttribute(new Float32Array(DUST * 3), 3)
    ),
    new PointsMaterial({
      color: "#c9765a",
      fog: false,
      size: 2,
      sizeAttenuation: false,
    })
  );
  const dustPositions = dust.geometry.getAttribute("position");
  dust.frustumCulled = false;
  scene.add(dust);

  const streaks = buildStreaks();
  const streakPositions = streaks.geometry.getAttribute("position");
  scene.add(streaks);

  const year = buildYear();
  scene.add(year);

  const pointer = new Vector2();
  const look = new Vector2();
  let pointerActive = false;
  /** A mouse over the open sky, where hovering a mill can lock on to it. */
  let scanning = false;
  let overControls = false;
  const raycaster = new Raycaster();
  const floor = new Plane(new Vector3(0, 1, 0), 0);
  const hit = new Vector3();
  const projected = new Vector3();

  function aim(event: MouseEvent) {
    pointer.set(
      (event.clientX / window.innerWidth) * 2 - 1,
      1 - (event.clientY / window.innerHeight) * 2
    );
    pointerActive = true;
  }

  function scan(event: PointerEvent) {
    aim(event);
    overControls =
      event.target instanceof Element &&
      event.target.closest(CONTROLS) !== null;
    scanning = event.pointerType === "mouse" && !overControls;
  }

  const overRider = () =>
    rider.visible && raycaster.intersectObject(rider, false).length > 0;

  const findMill = () =>
    [giant, ...mills].find(
      ({ group }) =>
        group.visible && raycaster.intersectObject(group).length > 0
    );

  function strike(event: MouseEvent) {
    if (event.target instanceof Element && event.target.closest(CONTROLS)) {
      return;
    }
    aim(event);
    raycaster.setFromCamera(pointer, camera);
    if (overRider()) {
      // Let a leap finish first, so repeated clicks never snap him back down.
      if (sinceLeap > LEAP_SECONDS) {
        sinceLeap = 0;
      }
      return;
    }
    const target = findMill();
    if (target) {
      target.clicked = !target.clicked;
      ground.uniforms.uShock.value.set(
        target.group.position.x,
        target.group.position.z,
        0,
        1
      );
    } else if (raycaster.ray.intersectPlane(floor, hit)) {
      ground.uniforms.uShock.value.set(hit.x, hit.z, 0, 1);
    }
  }

  window.addEventListener("pointermove", scan, { passive: true });
  window.addEventListener("click", strike);
  document.documentElement.addEventListener("pointerleave", () => {
    pointerActive = false;
    scanning = false;
  });

  function resize() {
    const { clientHeight, clientWidth } = canvas;
    // Phones are tall and narrow: go by height alone and the pixels get too big.
    const pixel =
      clientWidth < clientHeight
        ? 2
        : Math.max(2, Math.round(clientHeight / INTERNAL_LINES));
    const width = Math.ceil(clientWidth / pixel);
    const height = Math.ceil(clientHeight / pixel);
    renderer.setSize(width, height, false);
    sky.uniforms.uResolution.value.set(width, height);
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  const slope = Math.tan(MathUtils.degToRad(camera.fov / 2));
  /** 0 at the top of the page, 1 once the last stop fills the screen. */
  const scrollProgress = () =>
    clamp(window.scrollY / Math.max(1, destination.offsetTop), 0, 1);

  let progress = scrollProgress();
  let drift = 0;
  let gallop = 0;
  /** Seconds since the rider was last clicked. */
  let sinceLeap = Number.POSITIVE_INFINITY;

  /** Segments between his hand and the giant, or all of them with no target. */
  function laserReach(unit: number): number {
    if (!giant.group.visible || giant.awake < 0.5 || progress > 0.5) {
      return LASER.count;
    }
    const depth =
      (START_Z - giant.group.position.z) / (START_Z - rider.position.z);
    const edge = (giant.group.position.x - 1.6) / depth;
    const gap = (edge - rider.position.x) / unit - LASER.x;
    return clamp(Math.round(gap / LASER.step), 1, LASER.count);
  }

  function placeLaser(time: number, unit: number) {
    const reach = laserReach(unit);
    // Scrolling keeps the lance lit; a click fires one bolt that flies away.
    const held = smoothstep(progress, 0.19, 0.25) * reach;
    const head = Math.max(held, smoothstep(sinceLeap, 0.1, 0.4) * reach);
    const tail =
      held > 0 ? 0 : smoothstep(sinceLeap, 0.6, SHOT_SECONDS) * LASER.count;
    beam.visible = head > tail;
    const pulse = still() ? 0 : Math.floor(time * 24);
    for (const [index, { core, segment }] of laser.entries()) {
      segment.visible = index >= tail && index < head;
      core.visible = MathUtils.euclideanModulo(index - pulse, 5) !== 0;
    }
    impact.visible = reach < LASER.count && head >= reach;
    impact.position.set(reach * LASER.step, reach, 3);
    impact.scale.setScalar(pulse % 4 < 2 ? 1 : 0.6);
  }

  function placeRider(time: number, delta: number, halfWidth: number) {
    const charge = smoothstep(progress, 0.44, 0.58);
    // On phones he rides further out, clear of the button at the bottom.
    const z = camera.aspect < 0.8 ? -5 : 0;
    const reach = halfWidth * ((START_Z - z) / START_Z);
    const unit = (2 * slope * (START_Z - z)) / sky.uniforms.uResolution.value.y;
    rider.scale.setScalar(unit);
    rider.position.set(
      Math.max(-reach + 47 * unit, -reach * 0.62) +
        charge * charge * (reach * 2 + 14),
      (riderSheet.height / 2 - RIDER_FOOT_ROWS) * unit,
      z
    );
    rider.visible = charge < 1;

    const wasAirborne = sinceLeap < LEAP_SECONDS;
    sinceLeap += delta;
    const airborne = sinceLeap < LEAP_SECONDS && !still();
    if (airborne) {
      const leap = Math.sin((sinceLeap / LEAP_SECONDS) * Math.PI);
      rider.position.y += leap * LEAP_HEIGHT;
    } else if (wasAirborne && !still()) {
      ground.uniforms.uShock.value.set(rider.position.x, z, 0, 1);
    }
    if (!still()) {
      gallop += delta * (13 + charge * 10);
    }
    const frame = Math.floor(gallop) % RIDER_FRAMES;
    riderTexture.offset.x = frame / RIDER_FRAMES;
    beam.position.set(LASER.x, LASER.y + RIDER_BOB[frame], 1);

    dust.visible = rider.visible && !airborne && !still();
    for (let i = 0; i < DUST; i++) {
      const seed = (i * 0.618) % 1;
      const age = (time * 1.4 + seed) % 1;
      const scatter = Math.sin(i * 12.9);
      dustPositions.setXYZ(
        i,
        rider.position.x - 1.2 - age * (3.5 + scatter),
        0.1 + age * (0.5 + 0.45 * Math.abs(scatter)),
        z + scatter * 0.6
      );
    }
    dustPositions.needsUpdate = true;

    placeLaser(time, unit);
  }

  function placeMills(time: number, delta: number, flight: number) {
    const spin = still() ? 0 : delta * (0.7 + flight * 1.6);
    const travel = drift + progress * 70;
    for (const mill of mills) {
      const wrapped =
        MathUtils.euclideanModulo(mill.x - travel + LANE_WRAP / 2, LANE_WRAP) -
        LANE_WRAP / 2;
      // Keep a clear lane for the camera once it starts flying forward.
      const clearance = Math.max(0, 13 - Math.abs(wrapped)) * flight;
      mill.group.position.x = wrapped + (wrapped < 0 ? -clearance : clearance);
      mill.group.position.y =
        terrainHeight(mill.group.position.x, mill.group.position.z, travel) -
        0.4;
      const wakes = mill.clicked !== flight > 0.02;
      mill.awake = damp(mill.awake, wakes ? 1 : 0, 5, delta);
      mill.setAwake(mill.awake, still() ? 0 : time);
      mill.blades.rotation.z -= spin;
    }
  }

  function placeGiant(time: number, delta: number, halfWidth: number) {
    const arrival = smoothstep(progress, 0.03, 0.18);
    const fall = smoothstep(progress, 0.5, 0.58);
    const depth = halfWidth < 6 ? -20 : -7;
    const reach = halfWidth * ((START_Z - depth) / START_Z);
    giant.group.position.set(
      lerp(reach + 26, reach * 0.42, arrival) + fall * 5,
      -fall * 2,
      depth
    );
    giant.group.rotation.z = -fall * 1.5;
    const wakes = giant.clicked !== progress > 0.16;
    giant.awake = damp(giant.awake, wakes ? 1 : 0, 5, delta);
    giant.setAwake(giant.awake, still() ? 0 : time);
    giant.blades.rotation.z -= still() ? 0 : delta * (1 + giant.awake);
    giant.group.visible = arrival > 0 && fall < 1;
  }

  function placeStreaks(speed: number) {
    streaks.visible = speed > 0.01;
    if (!streaks.visible) {
      return;
    }
    streaks.position.set(0, 0, camera.position.z);
    streaks.material.opacity = Math.min(1, speed * 1.4);
    for (let i = 0; i < streakPositions.count; i += 2) {
      // Each streak stays put in the world and recycles ahead once passed.
      const seed = (i / streakPositions.count) * STREAK_DEPTH * 7;
      const z =
        MathUtils.euclideanModulo(seed - camera.position.z, STREAK_DEPTH) -
        STREAK_DEPTH;
      streakPositions.setZ(i, z);
      streakPositions.setZ(i + 1, z - speed * 26);
    }
    streakPositions.needsUpdate = true;
  }

  function placeSky(time: number, night: number, travel: number) {
    const reach = slope * camera.aspect * (START_Z - SUN_Z);
    const sunX = lerp(Math.min(reach * 0.22, 78), 0, night);
    sun.position.set(sunX, lerp(62, -22, night), SUN_Z);
    smallSun.position.set(
      sunX + Math.min(reach * 0.5, 104),
      lerp(92, 40, night),
      SUN_Z - 1
    );
    sky.uniforms.uNight.value = night;
    sky.uniforms.uTime.value = still() ? 0 : time;
    sky.uniforms.uDrift.value.set(travel * 0.25 + look.x * 5, look.y * 3);
    ground.uniforms.uSun.value.set(sunX, 66, SUN_Z);
    const { x: width, y: height } = sky.uniforms.uResolution.value;
    projected.copy(sun.position).project(camera);
    sky.uniforms.uSun.value.set(
      (projected.x * 0.5 + 0.5) * width,
      (projected.y * 0.5 + 0.5) * height,
      (66 / ((camera.position.z - SUN_Z) * slope)) * height * 0.5
    );
    projected
      .set(camera.position.x, 0, camera.position.z - 500)
      .project(camera);
    sky.uniforms.uHorizon.value = projected.y * 0.5 + 0.5;
  }

  function placeYear(time: number, halfWidth: number) {
    const arrival = smoothstep(progress, 0.8, 1);
    year.visible = arrival > 0;
    const narrow = camera.aspect < 0.8;
    const size = Math.min(6.4, halfWidth * (narrow ? 0.88 : 0.98));
    year.scale.setScalar(size);
    year.position.set(
      0,
      EYE_HEIGHT + (narrow ? 8.6 : 6.4) + (1 - arrival) * 3,
      START_Z - FLIGHT - 18 - (1 - arrival) * 90
    );
    year.rotation.set(
      -look.y * 0.18,
      look.x * 0.4 + (still() ? 0 : Math.sin(time * 0.6) * 0.08),
      0
    );
  }

  function placePointer(delta: number) {
    const { uPointer, uPointerForce, uShock } = ground.uniforms;
    raycaster.setFromCamera(look, camera);
    const onFloor = raycaster.ray.intersectPlane(floor, hit);
    const near = onFloor !== null && hit.distanceTo(camera.position) < 60;
    if (near) {
      uPointer.value.copy(hit);
    }
    uPointerForce.value = damp(
      uPointerForce.value,
      pointerActive && !overControls && near ? 1 : 0,
      6,
      delta
    );
    uShock.value.z += delta * 26;
    uShock.value.w = damp(uShock.value.w, 0, 2.2, delta);
  }

  /** Brackets whichever mill the mouse is over; clicking it wakes the giant. */
  function placeLock() {
    raycaster.setFromCamera(pointer, camera);
    const onRider = scanning && overRider();
    const target = scanning && !onRider ? findMill() : undefined;
    lock.hidden = !target;
    document.documentElement.style.cursor = target || onRider ? "pointer" : "";
    if (!target) {
      return;
    }
    const { position, scale } = target.group;
    const lift = target.awake * 4;
    projected
      .set(position.x, position.y + (5.4 + lift) * scale.y, position.z)
      .project(camera);
    const radius =
      ((5.6 * scale.y) / ((camera.position.z - position.z) * slope)) *
      canvas.clientHeight *
      0.5;
    const x = (projected.x * 0.5 + 0.5) * canvas.clientWidth;
    const y = (0.5 - projected.y * 0.5) * canvas.clientHeight;
    lock.style.width = `${radius * 2}px`;
    lock.style.height = `${radius * 2}px`;
    lock.style.transform = `translate(${x - radius}px, ${y - radius}px)`;
    lock.dataset.target = target.awake > 0.5 ? "gigante" : "molino";
  }

  // Off the main thread: on a first visit this can take a second or more.
  await renderer.compileAsync(scene, camera);
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const delta = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    const time = now / 1000;
    const target = scrollProgress();
    const previous = progress;
    progress = still() ? target : damp(progress, target, 5, delta);
    const speed = delta > 0 ? Math.abs(progress - previous) / delta : 0;
    look.x = damp(look.x, pointerActive ? pointer.x : 0, 4, delta);
    look.y = damp(look.y, pointerActive ? pointer.y : 0, 4, delta);

    const flight = smoothstep(progress, 0.5, 0.62);
    const night = smoothstep(progress, 0.74, 0.97);
    if (!still()) {
      drift += delta * 5 * (1 - flight);
    }
    const travel = drift + progress * 70;
    ground.uniforms.uTravel.value = travel;

    const run = clamp((progress - 0.5) / 0.48, 0, 1);
    const sway = still() ? 0 : 1;
    camera.position.set(
      look.x * 0.9 * sway,
      EYE_HEIGHT + look.y * 0.35 * sway,
      START_Z - run * run * (3 - 2 * run) * FLIGHT
    );
    camera.rotation.set(PITCH + look.y * 0.02 * sway, -look.x * 0.05 * sway, 0);
    camera.updateMatrixWorld();
    groundMesh.position.set(
      -MathUtils.euclideanModulo(travel, GROUND_STEP),
      0,
      Math.round((camera.position.z - 148) / GROUND_STEP) * GROUND_STEP
    );
    horizon.position.set(0, -0.3, camera.position.z - 250);
    ground.uniforms.uTime.value = still() ? 0 : time;

    const halfWidth = slope * camera.aspect * START_Z;
    placeRider(time, delta, halfWidth);
    placeMills(time, delta, flight);
    placeGiant(time, delta, halfWidth);
    placeStreaks(
      clamp(Math.sin(run * Math.PI) * 0.45 + speed * 2 * flight, 0, 1) *
        (1 - night)
    );
    placeYear(time, slope * camera.aspect * 18);
    placeSky(time, night, travel);
    placePointer(delta);
    placeLock();
    renderer.render(scene, camera);
  });
}
