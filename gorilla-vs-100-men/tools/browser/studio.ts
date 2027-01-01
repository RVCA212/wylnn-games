/** Single pieces of the game in front of a camera, for a look at them while they are made. See tools/shot.mjs. */
import { installHost } from './host';
import * as THREE from 'three/webgpu';
import './webgpu';
import { createSoftContext } from './soft';

installHost(() => {});

export interface Room {
  renderer: THREE.WebGPURenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
}
const query = new URLSearchParams(location.search);
const sets: Record<string, () => Promise<{ show: (room: Room, options: Record<string, any>) => Promise<void> | void }>> = {
  gorilla: async () => import('./gorilla'),
  men: async () => import('./men'),
  fight: async () => import('./fight'),
};

async function open() {
  const canvas = document.createElement('canvas');
  document.getElementById('root')!.append(canvas);
  const context = createSoftContext(canvas);
  const renderer = new THREE.WebGPURenderer({ canvas, context: context as unknown as GPUCanvasContext, antialias: true, alpha: false });
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  await renderer.init();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 300);
  const room = { renderer, scene, camera };
  const set = await sets[query.get('set') ?? 'gorilla']!();
  return {
    async shot(options: Record<string, any>) {
      const { width = 900, height = 700, pixels = 1 } = options;
      renderer.setPixelRatio(pixels);
      renderer.setSize(width, height);
      camera.aspect = width / height;
      const { far = 6, turn = 30, high = 1.5, aim = 1.3, fov = 40, x = 0, z = 0 } = options;
      const angle = (turn * Math.PI) / 180;
      camera.fov = fov;
      camera.position.set(x + Math.sin(angle) * far, high, z + Math.cos(angle) * far);
      camera.lookAt(x, aim, z);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      await set.show(room, options);
      await renderer.compileAsync(scene, camera);
      renderer.render(scene, camera);
      await context.show();
    },
  };
}

(globalThis as Record<string, unknown>).studio = open();
