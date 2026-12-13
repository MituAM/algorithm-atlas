// A small typed request/response layer over postMessage. The worker exposes an
// object of functions; the page calls them by name and gets a promise back.
// Typed arrays in results are transferred, not copied.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Api = Record<string, (arg: any) => unknown>;

interface Request {
  id: number;
  method: string;
  arg: unknown;
}

type Response = { id: number; ok: true; result: unknown } | { id: number; ok: false; error: string };

export function exposeApi(api: Api): void {
  const scope = self as unknown as DedicatedWorkerGlobalScope;
  scope.onmessage = async (event: MessageEvent<Request>) => {
    const { id, method, arg } = event.data;
    try {
      const fn = api[method];
      if (!fn) throw new Error(`Unknown worker method "${method}"`);
      const result = await fn(arg);
      scope.postMessage({ id, ok: true, result } satisfies Response, transferables(result));
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      scope.postMessage({ id, ok: false, error } satisfies Response);
    }
  };
}

export class WorkerClient<A extends Api> {
  private nextId = 0;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

  constructor(private readonly worker: Worker) {
    worker.onmessage = (event: MessageEvent<Response>) => {
      const msg = event.data;
      const entry = this.pending.get(msg.id);
      if (!entry) return;
      this.pending.delete(msg.id);
      if (msg.ok) entry.resolve(msg.result);
      else entry.reject(new Error(msg.error));
    };
    worker.onerror = (event) => {
      const error = new Error(event.message || 'Worker failed');
      for (const entry of this.pending.values()) entry.reject(error);
      this.pending.clear();
    };
  }

  call<K extends keyof A & string>(
    method: K,
    arg: Parameters<A[K]>[0],
    transfer: Transferable[] = [],
  ): Promise<Awaited<ReturnType<A[K]>>> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      this.worker.postMessage({ id, method, arg } satisfies Request, transfer);
    });
  }

  terminate(): void {
    this.worker.terminate();
    for (const entry of this.pending.values()) entry.reject(new Error('Worker terminated'));
    this.pending.clear();
  }
}

/** Buffers of every typed array reachable from `value`, without duplicates. */
export function transferables(value: unknown, found = new Set<ArrayBuffer>()): ArrayBuffer[] {
  if (ArrayBuffer.isView(value)) {
    if (value.buffer instanceof ArrayBuffer) found.add(value.buffer);
  } else if (Array.isArray(value)) {
    for (const item of value) transferables(item, found);
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value)) transferables(item, found);
  }
  return [...found];
}
