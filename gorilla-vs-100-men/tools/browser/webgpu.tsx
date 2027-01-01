/** A canvas of the browser in place of the one of `react-native-webgpu`. */
import { createElement, useImperativeHandle, useRef, type Ref } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { SOFT, createSoftContext } from './soft';

interface CanvasHandle {
  getContext(kind: 'webgpu'): unknown;
}

// The phone takes the bytes of a picture, a browser wants them in a Blob.
const decode = globalThis.createImageBitmap.bind(globalThis);
globalThis.createImageBitmap = ((source: unknown, ...rest: unknown[]) =>
  (decode as (...all: unknown[]) => Promise<ImageBitmap>)(source instanceof ArrayBuffer || ArrayBuffer.isView(source) ? new Blob([source as ArrayBuffer]) : source, ...rest)) as typeof createImageBitmap;

export const useCanvasRef = () => useRef<CanvasHandle>(null);

export function Canvas({ ref, style }: { ref?: Ref<CanvasHandle>; style?: StyleProp<ViewStyle> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useImperativeHandle(ref, () => ({
    getContext(kind) {
      if (SOFT) return createSoftContext(canvas.current!);
      const context = canvas.current!.getContext(kind as 'webgpu') as unknown as Record<string, unknown>;
      // On the phone a picture appears with `present()`. Here it does so by itself.
      context.present ??= () => {};
      return context;
    },
  }));
  return createElement('canvas', { ref: canvas, style: { display: 'block', width: '100%', height: '100%', ...(StyleSheet.flatten(style) as object) } });
}
