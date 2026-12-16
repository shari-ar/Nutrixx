import type { ActiveFoodCatalog } from '@/config/active-food-catalog';

export async function installStaticCatalog(
  target: ActiveFoodCatalog,
  signal: AbortSignal,
  progress: (percent: number) => void,
  prepare: () => Promise<void>,
): Promise<string> {
  if (!target.transferSha256)
    throw new Error('The offline catalog is not available.');
  return navigator.locks.request(
    'nutrixx-catalog-install',
    { signal },
    async () => {
      signal.throwIfAborted();
      await prepare();
      signal.throwIfAborted();
      return new Promise<string>((resolve, reject) => {
        const worker = new Worker(
          new URL('../workers/catalog-install.worker.ts', import.meta.url),
        );
        const cleanup = () => {
          signal.removeEventListener('abort', abort);
          worker.terminate();
        };
        const abort = () => {
          cleanup();
          reject(signal.reason);
        };
        signal.addEventListener('abort', abort, { once: true });
        worker.onerror = () => {
          cleanup();
          reject(new Error('The catalog installation worker stopped.'));
        };
        worker.onmessage = (
          event: MessageEvent<{
            percent?: number;
            releaseId?: string;
            error?: string;
          }>,
        ) => {
          const { percent, releaseId, error } = event.data;
          if (percent !== undefined) {
            progress(percent);
            return;
          }
          cleanup();
          if (releaseId === target.releaseId) resolve(releaseId);
          else reject(new Error(error ?? 'Unexpected catalog release.'));
        };
        worker.postMessage(target);
      });
    },
  );
}
