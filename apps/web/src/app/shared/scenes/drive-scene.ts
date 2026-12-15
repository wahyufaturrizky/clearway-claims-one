import { Component, DestroyRef, ElementRef, afterNextRender, inject, input } from '@angular/core';
import {
  BoxGeometry, Color, ConeGeometry, DirectionalLight, Fog, Group, HemisphereLight, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, PerspectiveCamera, PlaneGeometry, PointLight, Scene, SphereGeometry,
} from 'three';
import { COLORS, buildCar, buildHouse, buildTree, part } from './models';
import { approach, startStage } from './stage';

const DEPTH = 90;
const BEHIND = 8;

/** An endless evening drive. It leans with the pointer, speeds up with `pace`, and a click makes the car hop. */
@Component({
  selector: 'app-drive-scene',
  host: { 'aria-hidden': 'true', '(pointerdown)': 'hop()' },
  template: '',
  styles: ':host { position: absolute; inset: 0; animation: appear 0.6s both; } @keyframes appear { from { opacity: 0; } }',
})
export class DriveScene {
  /** 1 is cruising. */
  readonly pace = input(1);
  private lift = 0;
  private jump = 0;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroy = inject(DestroyRef);
    afterNextRender(() => this.start(host, destroy));
  }

  protected hop() {
    if (this.lift === 0) this.jump = 4.2;
  }

  private start(host: HTMLElement, destroy: DestroyRef) {
    const scene = new Scene();
    scene.background = new Color(0x0e4654);
    scene.fog = new Fog(0x0e4654, 24, 105);
    const camera = new PerspectiveCamera(46, 1, 0.1, 140);

    const moon = new DirectionalLight(0xffe2a8, 1.4);
    moon.position.set(-8, 10, -12);
    const front = new DirectionalLight(0xffffff, 1.5);
    front.position.set(3, 7, 12);
    scene.add(new HemisphereLight(0x9fd3de, 0x0b2a33, 1.7), moon, front);
    const disc = new Mesh(new SphereGeometry(4.2, 32, 20), new MeshBasicMaterial({ color: COLORS.signal, fog: false }));
    disc.position.set(5, 5.5, -86);
    scene.add(disc);

    const ground = part(new PlaneGeometry(260, 150).rotateX(-Math.PI / 2), 0x0c3a45, 0, -0.03, -50);
    (ground.material as MeshStandardMaterial).roughness = 1;
    const shape = new PlaneGeometry(5.6, DEPTH + BEHIND, 1, 90).rotateX(-Math.PI / 2).translate(0, 0, (BEHIND - DEPTH) / 2);
    const road = new Mesh(shape, new MeshStandardMaterial({ color: 0x06212a, roughness: 1 }));
    const flat = Float32Array.from(shape.attributes['position'].array);
    scene.add(ground, road);
    for (let i = 0; i < 12; i++) {
      const hill = part(new ConeGeometry(7 + (i % 4) * 3, 5 + (i % 3) * 3.5, 5), i % 2 ? 0x0c414e : 0x0a3843, (i - 5.5) * 13, 1, -66 - (i % 3) * 5);
      hill.rotation.y = i;
      scene.add(hill);
    }

    /** Things that pass by: each keeps its own distance from the middle of the road. */
    const passing: { item: Object3D; side: number; z: number }[] = [];
    const place = (item: Object3D, side: number, z: number) => {
      scene.add(item);
      passing.push({ item, side, z });
    };
    const span = DEPTH + BEHIND;
    for (let i = 0; i < 28; i++) place(part(new BoxGeometry(0.15, 0.02, 1.7), COLORS.signal, 0, 0.02, 0, 0.6), 0, -DEPTH + i * (span / 28));
    for (let i = 0; i < 46; i++) {
      const side = (i % 2 ? 1 : -1) * (4.6 + ((i * 7) % 10));
      place(buildTree(1.3 + ((i * 3) % 5) * 0.28), side, -DEPTH + i * (span / 46));
    }
    for (let i = 0; i < 6; i++) {
      const house = buildHouse();
      house.scale.setScalar(1.5);
      house.rotation.y = i % 2 ? -1.1 : 1.1;
      place(house, i % 2 ? 6.6 : -6.6, -DEPTH + 6 + i * (span / 6));
    }

    const { body, wheels } = buildCar();
    const car = new Group();
    body.rotation.y = Math.PI / 2;
    const beam = new PointLight(0xfff1c4, 26, 13);
    beam.position.set(0, 1.1, -3.4);
    car.add(body, beam);
    car.position.x = 1.35;
    scene.add(car);

    let travelled = 0;
    let speed = 9;
    let leanX = 0, leanY = 0, pointerX = 0, pointerY = 0;
    const bend = (z: number) => {
      const curve = (d: number) => Math.sin(d * 0.028) * 5 + Math.sin(d * 0.011) * 6;
      // Subtracting the value at the car keeps the car where it is while the road turns around it.
      return (curve(travelled - z) - curve(travelled)) * Math.min(1, Math.abs(z) / 24);
    };

    const stage = startStage({
      host, scene, camera,
      resize: (width, height) => {
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      },
      update: (seconds) => {
        speed = approach(speed, 9 * this.pace(), 2.5, seconds);
        travelled += speed * seconds;
        leanX = approach(leanX, pointerX, 3, seconds);
        leanY = approach(leanY, pointerY, 3, seconds);

        const points = shape.attributes['position'];
        for (let i = 0; i < points.count; i++) points.setX(i, flat[i * 3] + bend(flat[i * 3 + 2]));
        points.needsUpdate = true;
        for (const p of passing) {
          p.z += speed * seconds;
          while (p.z > BEHIND) p.z -= span;
          p.item.position.set(p.side + bend(p.z), p.item.position.y, p.z);
          if (p.side === 0) p.item.rotation.y = Math.atan2(bend(p.z - 1) - bend(p.z), -1) + Math.PI;
        }

        this.jump -= 14 * seconds;
        this.lift = Math.max(0, this.lift + this.jump * seconds);
        if (this.lift === 0) this.jump = 0;
        car.position.y = this.lift + Math.sin(travelled * 0.9) * 0.012;
        car.rotation.y = -Math.atan2(bend(-4), 4) * 0.7;
        car.rotation.z = -leanX * 0.04;
        car.rotation.x = this.lift * 0.12;
        for (const wheel of wheels) wheel.rotation.z -= speed * seconds * 3;

        camera.fov = 46 + (speed - 9) * 0.5;
        camera.updateProjectionMatrix();
        camera.position.set(-0.9 + leanX * 1.1, 4.1 - leanY * 0.6, 8.2);
        camera.lookAt(-0.5 + leanX * 0.5, -0.3, -6);
        return true;
      },
    });
    const track = (event: PointerEvent) => {
      pointerX = (event.clientX / innerWidth) * 2 - 1;
      pointerY = (event.clientY / innerHeight) * 2 - 1;
    };
    addEventListener('pointermove', track);
    destroy.onDestroy(() => {
      removeEventListener('pointermove', track);
      stage?.dispose();
    });
  }
}
