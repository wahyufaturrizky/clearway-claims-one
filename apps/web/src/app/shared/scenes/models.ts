import {
  BoxGeometry, BufferGeometry, ConeGeometry, CylinderGeometry, DirectionalLight, Group, HemisphereLight,
  IcosahedronGeometry, Mesh, MeshStandardMaterial, Scene,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const COLORS = { signal: 0xffc53d, road: 0x0b3540, petrol: 0x0f6072, glass: 0x0a2129, paper: 0xf4f7f7, red: 0xc23b2a, green: 0x2e9e62 };

export function part(geometry: BufferGeometry, color: number, x = 0, y = 0, z = 0, glow = 0): Mesh {
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ color, roughness: 0.55, emissive: color, emissiveIntensity: glow }));
  mesh.position.set(x, y, z);
  return mesh;
}

export interface Car {
  body: Group;
  wheels: Mesh[];
}

/** Two units long, standing on y = 0 and facing +x. */
export function buildCar(color = COLORS.signal): Car {
  const body = new Group();
  body.add(
    part(new RoundedBoxGeometry(2, 0.42, 0.96, 3, 0.13), color, 0, 0.44),
    part(new RoundedBoxGeometry(1.1, 0.44, 0.84, 3, 0.15), color, -0.12, 0.78),
    part(new BoxGeometry(0.82, 0.25, 0.86), COLORS.glass, -0.12, 0.79),
    part(new RoundedBoxGeometry(1.13, 0.25, 0.7, 2, 0.08), COLORS.glass, -0.12, 0.78),
    part(new BoxGeometry(0.06, 0.12, 0.2), 0xfff6d8, 0.98, 0.48, 0.3, 1),
    part(new BoxGeometry(0.06, 0.12, 0.2), 0xfff6d8, 0.98, 0.48, -0.3, 1),
    part(new BoxGeometry(0.06, 0.1, 0.22), 0xff4530, -0.98, 0.5, 0.3, 0.9),
    part(new BoxGeometry(0.06, 0.1, 0.22), 0xff4530, -0.98, 0.5, -0.3, 0.9),
  );
  const wheels = [[0.6, 0.45], [0.6, -0.45], [-0.6, 0.45], [-0.6, -0.45]].map(([x, z]) => {
    const wheel = part(new CylinderGeometry(0.23, 0.23, 0.18, 20).rotateX(Math.PI / 2), 0x101c20, x, 0.23, z);
    wheel.add(part(new BoxGeometry(0.22, 0.07, 0.2), 0xc9d4d7), part(new BoxGeometry(0.07, 0.22, 0.2), 0xc9d4d7));
    body.add(wheel);
    return wheel;
  });
  return { body, wheels };
}

export function buildTree(height = 1): Group {
  const tree = new Group();
  tree.add(
    part(new CylinderGeometry(0.05, 0.07, 0.4, 6), 0x6b4d38, 0, 0.2),
    part(new ConeGeometry(0.36, 0.8, 7), 0x1f7a6b, 0, 0.7),
    part(new ConeGeometry(0.27, 0.6, 7), 0x2a9280, 0, 1.08),
  );
  tree.scale.setScalar(height);
  return tree;
}

export function buildHouse(): Group {
  const house = new Group();
  const roof = part(new ConeGeometry(1.22, 0.72, 4).rotateY(Math.PI / 4), COLORS.petrol, 0, 1.36);
  house.add(
    part(new BoxGeometry(1.5, 1, 1.5), COLORS.paper, 0, 0.5),
    roof,
    part(new BoxGeometry(0.2, 0.55, 0.2), 0xb9c8cc, 0.42, 1.5, -0.2),
    part(new BoxGeometry(0.34, 0.6, 0.06), COLORS.road, 0, 0.3, 0.76),
    part(new BoxGeometry(0.3, 0.3, 0.06), COLORS.signal, -0.46, 0.62, 0.76, 0.7),
    part(new BoxGeometry(0.3, 0.3, 0.06), COLORS.signal, 0.46, 0.62, 0.76, 0.7),
    part(new BoxGeometry(0.06, 0.3, 0.5), COLORS.signal, 0.76, 0.6, 0, 0.7),
    part(new BoxGeometry(0.06, 0.3, 0.5), COLORS.signal, -0.76, 0.6, 0, 0.7),
  );
  const tree = buildTree(0.9);
  tree.position.set(1.15, 0, 0.5);
  const bush = part(new IcosahedronGeometry(0.22, 0), 0x2a9280, -1, 0.16, 0.7);
  house.add(tree, bush);
  return house;
}

export function addDaylight(scene: Scene) {
  const sun = new DirectionalLight(0xffffff, 2.4);
  sun.position.set(3, 6, 5);
  scene.add(new HemisphereLight(0xffffff, 0xa9c4c9, 2), sun);
}
