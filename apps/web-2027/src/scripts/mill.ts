import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
} from "three";

const BODY_HEIGHT = 7;
const LEG_LENGTH = 2.3;
const LEG_CORNERS = [
  [-1, 1],
  [-0.4, -1],
  [0.4, 1],
  [1, -1],
] as const;

const box = new BoxGeometry(1, 1, 1);
const tower = new CylinderGeometry(1.5, 2.3, BODY_HEIGHT, 4, 1).rotateY(
  Math.PI / 4
);
const roof = new ConeGeometry(2, 1.7, 4).rotateY(Math.PI / 4);

const cream = new MeshLambertMaterial({ color: "#f3e6c8", flatShading: true });
const maroon = new MeshLambertMaterial({ color: "#7a2233", flatShading: true });
const wood = new MeshLambertMaterial({ color: "#a9805e", flatShading: true });
const dark = new MeshBasicMaterial({ color: "#1a0d18" });
const redEye = new MeshBasicMaterial({ color: "#ff2a1f", fog: false });

function block(
  material: MeshBasicMaterial | MeshLambertMaterial,
  size: [number, number, number],
  position: [number, number, number]
): Mesh {
  const mesh = new Mesh(box, material);
  mesh.scale.set(...size);
  mesh.position.set(...position);
  return mesh;
}

function buildBlade(angle: number): Group {
  const blade = new Group();
  blade.add(
    block(wood, [0.16, 5.2, 0.12], [0, 2.6, 0]),
    block(cream, [1.15, 3.7, 0.08], [0, 3.3, 0.02])
  );
  for (const y of [2.2, 3.3, 4.4]) {
    blade.add(block(wood, [1.15, 0.09, 0.1], [0, y, 0.04]));
  }
  blade.add(block(wood, [0.09, 3.7, 0.1], [0, 3.3, 0.04]));
  blade.rotation.z = angle;
  return blade;
}

export interface Mill {
  readonly blades: Group;
  readonly group: Group;
  /** Stands the mill up on its legs: 0 is a building, 1 is a giant. */
  setAwake: (awake: number, time: number) => void;
}

export function buildMill(): Mill {
  const group = new Group();
  const body = new Group();
  const blades = new Group();
  group.add(body);

  const towerMesh = new Mesh(tower, cream);
  towerMesh.position.y = BODY_HEIGHT / 2;
  const roofMesh = new Mesh(roof, maroon);
  roofMesh.position.y = BODY_HEIGHT + 0.85;
  body.add(towerMesh, roofMesh);

  // The front wall leans back, so its details sit progressively closer to it.
  const door = block(dark, [1, 1.7, 0.2], [0, 0.85, 1.52]);
  const windows = [-0.6, 0.6].map((x) =>
    block(dark, [0.45, 0.5, 0.2], [x, 4, 1.28])
  );
  const eyes = [-0.6, 0.6].map((x) =>
    block(redEye, [0.55, 0.32, 0.2], [x, 4, 1.32])
  );
  const mouth = block(dark, [1.3, 0.16, 0.2], [0, 2.2, 1.45]);
  body.add(door, mouth, ...windows, ...eyes);

  for (let i = 0; i < 4; i++) {
    blades.add(buildBlade((i * Math.PI) / 2));
  }
  blades.add(block(dark, [0.6, 0.6, 0.4], [0, 0, 0.1]));
  blades.position.set(0, BODY_HEIGHT + 0.2, 1.95);
  body.add(blades);

  const legs = LEG_CORNERS.map(([x, z]) => {
    const hip = new Group();
    const knee = new Group();
    hip.position.set(x * 1.3, 0.1, z * 0.9);
    hip.add(block(wood, [0.42, LEG_LENGTH, 0.42], [0, -LEG_LENGTH / 2, 0]));
    knee.position.y = -LEG_LENGTH;
    knee.add(
      block(maroon, [0.6, 0.5, 0.6], [0, 0, 0]),
      block(wood, [0.36, LEG_LENGTH, 0.36], [0, -LEG_LENGTH / 2, 0])
    );
    hip.add(knee);
    group.add(hip);
    return { hip, knee, side: x };
  });

  function setAwake(awake: number, time: number) {
    const lift = awake * LEG_LENGTH * 1.78;
    body.position.y = lift + Math.sin(time * 5) * 0.12 * awake;
    body.rotation.z = Math.sin(time * 2.5) * 0.035 * awake;
    const isAwake = awake > 0.5;
    door.visible = !isAwake;
    mouth.visible = isAwake;
    for (const eye of eyes) {
      eye.visible = isAwake;
    }
    for (const window of windows) {
      window.visible = !isAwake;
    }
    for (const [index, { hip, knee, side }] of legs.entries()) {
      const stride = Math.sin(time * 5 + index * 1.7) * 0.13 * awake;
      hip.visible = awake > 0.02;
      hip.position.y = lift + 0.1;
      // Folded flat under the tower, then unfolding outwards.
      const fold = (1 - awake) * 1.4;
      hip.rotation.z = side * 0.55 + stride + Math.sign(side) * fold;
      knee.rotation.z = -side * 0.6 - stride - Math.sign(side) * fold * 2;
    }
  }

  setAwake(0, 0);
  return { blades, group, setAwake };
}
