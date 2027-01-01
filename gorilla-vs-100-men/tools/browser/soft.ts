/**
 * A machine without a graphics chip can draw with WebGPU, slowly, but it cannot put the result on the page: the browser
 * gives up. With `?soft` in the address the game draws to a texture, and its pixels are copied to a plain canvas.
 */
export interface SoftContext {
  canvas: HTMLCanvasElement;
  configure(options: GPUCanvasConfiguration): void;
  unconfigure(): void;
  getConfiguration(): GPUCanvasConfiguration | null;
  getCurrentTexture(): GPUTexture;
  present(): void;
  /** Copies the last picture to the plain canvas. */
  show(): Promise<void>;
}

const query = new URLSearchParams(location.search);
export const SOFT = query.has('soft');
/** Who lets time go on step by step (clock.ts) also asks for the pictures. Otherwise each one is shown, and the next one waits for that. */
const ASKS = query.has('step');
let shown: Promise<void> = Promise.resolve();
if (SOFT && !ASKS) {
  const ask = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) => ask(() => void shown.then(() => callback(performance.now())));
}
/** The context that was opened last. */
export let softly: SoftContext | null = null;

export function createSoftContext(canvas: HTMLCanvasElement): SoftContext {
  let options: GPUCanvasConfiguration | null = null;
  let texture: GPUTexture | null = null;
  softly = {
    canvas,
    configure(next) {
      options = next;
      texture?.destroy();
      texture = null;
    },
    unconfigure() {
      options = null;
    },
    getConfiguration: () => options,
    getCurrentTexture() {
      const { device, format } = options!;
      if (!texture || texture.width !== canvas.width || texture.height !== canvas.height) {
        texture?.destroy();
        texture = device.createTexture({ size: [canvas.width, canvas.height], format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
      }
      return texture;
    },
    present() {
      if (!ASKS) shown = softly!.show().catch(() => {});
    },
    async show() {
      if (!texture || !options) return;
      const { width, height } = texture;
      const { device, format } = options;
      const row = Math.ceil((width * 4) / 256) * 256;
      const buffer = device.createBuffer({ size: row * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      const encoder = device.createCommandEncoder();
      encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: row }, [width, height]);
      device.queue.submit([encoder.finish()]);
      await buffer.mapAsync(GPUMapMode.READ);
      const from = new Uint8Array(buffer.getMappedRange());
      const picture = new ImageData(width, height);
      const turned = format.startsWith('bgra');
      for (let y = 0; y < height; y += 1) {
        for (let x = 0, a = y * row, b = y * width * 4; x < width; x += 1, a += 4, b += 4) {
          picture.data[b] = from[a + (turned ? 2 : 0)]!;
          picture.data[b + 1] = from[a + 1]!;
          picture.data[b + 2] = from[a + (turned ? 0 : 2)]!;
          picture.data[b + 3] = 255;
        }
      }
      buffer.destroy();
      canvas.getContext('2d')!.putImageData(picture, 0, 0);
    },
  };
  return softly;
}
