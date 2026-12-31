/** Work on many rows at once, on all processors. The numbers lie in memory that all workers share. */
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';

type Task = (args: any, from: number, to: number) => void;
const tasks = new Map<string, Task>();

/** Names a piece of work. It gets its arguments and the rows that it has to do. */
export function task<A>(name: string, work: (args: A, from: number, to: number) => void): string {
  tasks.set(name, work as Task);
  return name;
}

export const floats = (n: number): Float32Array => new Float32Array(new SharedArrayBuffer(n * 4));
export const bytes = (n: number): Uint8Array => new Uint8Array(new SharedArrayBuffer(n));

if (!isMainThread) {
  parentPort!.on('message', ({ name, args, rows, chunk, next }: { name: string; args: unknown; rows: number; chunk: number; next: Int32Array }) => {
    const work = tasks.get(name)!;
    for (;;) {
      const from = Atomics.add(next, 0, chunk);
      if (from >= rows) break;
      work(args, from, Math.min(rows, from + chunk));
    }
    parentPort!.postMessage('done');
  });
}

let workers: Worker[] = [];

/** Runs a named piece of work over all rows. */
export async function parallel(name: string, args: unknown, rows: number, chunk = 16): Promise<void> {
  if (!workers.length) workers = Array.from({ length: Math.max(1, availableParallelism()) }, () => new Worker(fileURLToPath(import.meta.url)));
  const next = new Int32Array(new SharedArrayBuffer(4));
  await Promise.all(
    workers.map(
      (worker) =>
        new Promise<void>((resolve, reject) => {
          const fail = (error: Error): void => reject(error);
          worker.once('error', fail);
          worker.once('message', () => {
            worker.off('error', fail);
            resolve();
          });
          worker.postMessage({ name, args, rows, chunk, next });
        }),
    ),
  );
}

export async function rest(): Promise<void> {
  await Promise.all(workers.map((worker) => worker.terminate()));
  workers = [];
}
