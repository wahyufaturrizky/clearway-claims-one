import { Component, DestroyRef, ElementRef, afterNextRender, effect, inject, input } from '@angular/core';
import { BoxGeometry, CylinderGeometry, Group, Mesh, OrthographicCamera, Scene } from 'three';
import { ClaimStatus } from '../../core/models';
import { COLORS, addDaylight, buildCar, buildTree, part } from './models';
import { Stage, approach, startStage } from './stage';

const STOP: Record<ClaimStatus, number> = { SUBMITTED: 0, UNDER_REVIEW: 1, INFO_REQUESTED: 1, AWAITING_SIGN_OFF: 1, APPROVED: 2, REJECTED: 2, SETTLED: 3 };
const VIEW_HEIGHT = 3.1;

/** Drives a car to the claim's current stop, and on to the next one when the status changes. */
@Component({
  selector: 'app-journey-scene',
  host: { 'aria-hidden': 'true', '(pointerdown)': 'hop()' },
  template: '',
  styles: ':host { display: block; height: 132px; overflow: hidden; cursor: pointer; }',
})
export class JourneyScene {
  readonly status = input.required<ClaimStatus>();
  private stage: Stage | null = null;
  private lift = 0;
  private jump = 0;
  private party = 0;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => this.start(host));
    effect(() => {
      if (this.status() === 'SETTLED') this.party = 2.6;
      this.stage?.wake();
    });
    inject(DestroyRef).onDestroy(() => this.stage?.dispose());
  }

  protected hop() {
    if (this.lift === 0) this.jump = 4;
    this.stage?.wake();
  }

  private start(host: HTMLElement) {
    const scene = new Scene();
    addDaylight(scene);
    const camera = new OrthographicCamera();
    // Tilting only up and down keeps every stop exactly above its label.
    camera.position.set(0, 6, 12);
    camera.lookAt(0, 0.62, 0);

    const road = part(new BoxGeometry(1, 0.08, 1.7), COLORS.road, 0, -0.04);
    scene.add(road);
    const dashes = Array.from({ length: 60 }, () => part(new BoxGeometry(0.42, 0.02, 0.07), COLORS.signal, 0, 0.02, 0, 0.4));
    const trees = Array.from({ length: 14 }, (_, i) => buildTree(0.75 + (i % 3) * 0.2));
    const flags = Array.from({ length: 4 }, () => {
      const flag = new Group();
      const cloth = part(new BoxGeometry(0.52, 0.32, 0.04), 0xb9c8cc, 0.28, 1.34);
      flag.add(part(new CylinderGeometry(0.035, 0.035, 1.5, 8), 0x6d8188, 0, 0.75), cloth);
      return { flag, cloth };
    });
    const gate = new Group();
    const arm = part(new BoxGeometry(0.1, 0.12, 1.7), COLORS.red, 0, 0.62, 0, 0.3);
    gate.add(arm, part(new BoxGeometry(0.16, 0.7, 0.16), 0x40545b, 0, 0.35, 0.85));
    const { body, wheels } = buildCar();
    const confetti = Array.from({ length: 46 }, (_, i) =>
      part(new BoxGeometry(0.09, 0.09, 0.02), [COLORS.signal, COLORS.petrol, COLORS.green, COLORS.red][i % 4], 0, 0, 0, 0.3));
    scene.add(...dashes, ...trees, ...flags.map((f) => f.flag), gate, body, ...confetti);

    let width = 0;
    let at = 0;
    let gateSize = 0;
    const stops = () => (this.status() === 'REJECTED' ? 3 : 4);
    const xOf = (stop: number) => ((stop + 0.5) / stops() - 0.5) * width;
    const paint = (mesh: Mesh, color: number) => (mesh.material as Mesh['material'] & { color: { setHex(hex: number): void } }).color.setHex(color);

    this.stage = startStage({
      host, scene, camera,
      resize: (pixels, height) => {
        width = (VIEW_HEIGHT * pixels) / height;
        Object.assign(camera, { left: -width / 2, right: width / 2, top: VIEW_HEIGHT / 2, bottom: -VIEW_HEIGHT / 2, near: 0.1, far: 40 });
        camera.updateProjectionMatrix();
        road.scale.x = width;
        dashes.forEach((dash, i) => dash.position.setX((i - 29.5) * 0.85));
        trees.forEach((tree, i) => tree.position.set(((i + 0.2 + (i % 3) * 0.25) / 14 - 0.5) * width, 0, -1.7 - (i % 2) * 0.4));
      },
      update: (seconds) => {
        const status = this.status();
        const target = STOP[status];
        // Steady speed with a soft stop, unlike an easing curve that would start with a jolt.
        const gap = target - at;
        const step = Math.sign(gap) * Math.min(Math.abs(gap), Math.min(1.7, 0.12 + Math.abs(gap) * 2.4) * seconds);
        at += step;
        const arrived = at === target;
        this.jump -= 14 * seconds;
        this.lift = Math.max(0, this.lift + this.jump * seconds);
        if (this.lift === 0) this.jump = 0;
        body.position.set(xOf(at), this.lift, 0.1);
        body.rotation.z = this.lift * 0.15 + (step ? 0.025 : 0);
        for (const wheel of wheels) wheel.rotation.z -= (step * width) / stops() / 0.23;

        // Keep the view of each flag clear, and thin the trees out on narrow screens.
        for (const [i, tree] of trees.entries()) {
          const clear = [0, 1, 2, 3].every((stop) => stop >= stops() || Math.abs(tree.position.x - xOf(stop) - 0.2) > 0.75);
          tree.visible = clear && (width > 14 || i % 2 === 0);
        }
        flags.forEach(({ flag, cloth }, i) => {
          flag.visible = i < stops();
          flag.position.set(xOf(i) - 0.1, 0, -1);
          const reached = at > i - 0.1;
          paint(cloth, !reached ? 0xb9c8cc : status === 'REJECTED' && i === 2 ? COLORS.red : i < 2 ? COLORS.signal : COLORS.green);
        });

        const closed = (status === 'INFO_REQUESTED' || status === 'REJECTED') && arrived;
        gateSize = approach(gateSize, closed ? 1 : 0, 8, seconds);
        gate.visible = gateSize > 0.01;
        gate.scale.setScalar(Math.max(gateSize, 0.001));
        gate.position.x = xOf(at) + 1.45;
        paint(arm, status === 'REJECTED' ? COLORS.red : COLORS.signal);

        if (arrived) this.party = Math.max(0, this.party - seconds);
        const age = 2.6 - this.party;
        const bursting = status === 'SETTLED' && arrived && this.party > 0;
        confetti.forEach((piece, i) => {
          piece.visible = bursting;
          const angle = i * 2.4, force = 0.8 + (i % 7) * 0.22;
          piece.position.set(body.position.x + Math.cos(angle) * force * age, 0.9 + (2.6 + (i % 5) * 0.4) * age - 2.6 * age * age, Math.sin(angle) * force * age);
          piece.rotation.set(age * (3 + (i % 4)), age * 4, i);
        });
        return !arrived || this.lift > 0 || this.jump > 0 || bursting || gateSize !== (closed ? 1 : 0);
      },
    });
  }
}
