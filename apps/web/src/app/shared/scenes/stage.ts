import { Camera, Mesh, Scene, WebGLRenderer } from 'three';

export interface Stage {
  /** Starts drawing again after `update` let the scene rest. */
  wake(): void;
  dispose(): void;
}

interface StageOptions {
  host: HTMLElement;
  scene: Scene;
  camera: Camera;
  resize(width: number, height: number): void;
  /** Moves the scene on. Return false when nothing is moving, so an idle page uses no GPU. */
  update(seconds: number): boolean;
}

/**
 * Runs one Three.js scene. It pauses off screen, draws a single finished frame for people who prefer reduced
 * motion, and returns null without WebGL. Every scene is decoration, so the page must make sense without it.
 */
export function startStage({ host, scene, camera, resize, update }: StageOptions): Stage | null {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  host.appendChild(renderer.domElement);

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0;
  let last = 0;
  let visible = true;

  const draw = (now: number) => {
    frame = 0;
    // Ten seconds is long enough for every movement to reach its end.
    const seconds = still.matches ? 10 : Math.min(Math.max(now - last, 0) / 1000, 0.1);
    last = now;
    const moving = update(seconds);
    renderer.render(scene, camera);
    if (moving && visible && !still.matches) frame = requestAnimationFrame(draw);
  };
  const wake = () => {
    if (frame || !visible) return;
    last = performance.now();
    frame = requestAnimationFrame(draw);
  };

  const sizes = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    renderer.setSize(width, height);
    resize(width, height);
    wake();
  });
  sizes.observe(host);
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    wake();
  });
  visibility.observe(host);

  return {
    wake,
    dispose() {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      visibility.disconnect();
      scene.traverse((item) => {
        if (!(item instanceof Mesh)) return;
        item.geometry.dispose();
        for (const material of [item.material].flat()) material.dispose();
      });
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}

/** Moves a value towards its target at the same speed on every screen. */
export function approach(value: number, target: number, speed: number, seconds: number): number {
  const next = target + (value - target) * Math.exp(-speed * seconds);
  return Math.abs(next - target) < 0.001 ? target : next;
}
