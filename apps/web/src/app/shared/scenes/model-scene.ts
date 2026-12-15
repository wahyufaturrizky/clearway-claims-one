import { Component, DestroyRef, ElementRef, afterNextRender, effect, inject, input } from '@angular/core';
import { CylinderGeometry, Group, PerspectiveCamera, Scene } from 'three';
import { ClaimType } from '../../core/models';
import { COLORS, addDaylight, buildCar, buildHouse, part } from './models';
import { Stage, approach, startStage } from './stage';

/** Shows what the claim is about on a turntable. Drag to spin it. */
@Component({
  selector: 'app-model-scene',
  host: {
    'aria-hidden': 'true',
    '(pointerdown)': 'grab($event)',
    '(pointermove)': 'drag($event)',
    '(pointerup)': 'held = false',
    '(pointercancel)': 'held = false',
  },
  template: '',
  styles: ':host { display: block; overflow: hidden; cursor: grab; touch-action: pan-y; } :host:active { cursor: grabbing; }',
})
export class ModelScene {
  readonly type = input.required<ClaimType>();
  protected held = false;
  private spin = 0.5;
  private lastX = 0;
  private stage: Stage | null = null;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => this.start(host));
    effect(() => {
      this.type();
      this.spin = 9;
      this.stage?.wake();
    });
    inject(DestroyRef).onDestroy(() => this.stage?.dispose());
  }

  protected grab(event: PointerEvent) {
    this.held = true;
    this.lastX = event.clientX;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  protected drag(event: PointerEvent) {
    if (!this.held) return;
    this.spin = (event.clientX - this.lastX) * 0.6;
    this.lastX = event.clientX;
  }

  private start(host: HTMLElement) {
    const scene = new Scene();
    addDaylight(scene);
    const camera = new PerspectiveCamera(30, 1, 0.1, 50);
    const table = new Group();
    table.add(part(new CylinderGeometry(1.75, 1.75, 0.12, 64), COLORS.road, 0, -0.06), part(new CylinderGeometry(1.82, 1.82, 0.05, 64), COLORS.signal, 0, -0.1));
    const car = buildCar().body;
    const house = buildHouse();
    table.add(car, house);
    table.rotation.y = -0.5;
    scene.add(table);
    const size = { MOTOR: this.type() === 'MOTOR' ? 1 : 0, PROPERTY: this.type() === 'PROPERTY' ? 1 : 0 };

    this.stage = startStage({
      host, scene, camera,
      resize: (width, height) => {
        camera.aspect = width / height;
        camera.position.set(0, 2.3, 7.6);
        camera.lookAt(0, 0.65, 0);
        camera.updateProjectionMatrix();
      },
      update: (seconds) => {
        this.spin = approach(this.spin, this.held ? 0 : 0.5, 3.2, seconds);
        // A still frame keeps the angle that shows the model best.
        if (seconds < 1) table.rotation.y += this.spin * seconds;
        for (const [type, model, full] of [['MOTOR', car, 1.25], ['PROPERTY', house, 1]] as const) {
          size[type] = approach(size[type], this.type() === type ? 1 : 0, 7, seconds);
          model.visible = size[type] > 0.02;
          model.scale.setScalar(Math.max(size[type], 0.001) * full);
        }
        return true;
      },
    });
  }
}
