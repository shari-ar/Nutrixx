import type { ActiveFoodCatalog } from '@/config/active-food-catalog';
import { installCatalogV2 } from '@/lib/catalog-v2-install';

const controller = new AbortController();

self.addEventListener(
  'message',
  (event: MessageEvent<ActiveFoodCatalog | 'cancel'>) => {
    if (event.data === 'cancel') {
      controller.abort();
      return;
    }
    void installCatalogV2(event.data, controller.signal, (percent) =>
      self.postMessage({ percent }),
    ).then(
      (releaseId) => self.postMessage({ releaseId }),
      (cause: unknown) =>
        self.postMessage({
          error:
            cause instanceof Error
              ? cause.message
              : 'Catalog installation failed.',
        }),
    );
  },
);
