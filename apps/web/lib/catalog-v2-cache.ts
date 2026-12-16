import { CATALOG_TRANSFER_DB } from '@/config/catalog-transfer';

import type {
  FoodCatalogManifestV1,
  FoodCatalogPayloadV1,
} from '@nutrixx/food-knowledge';

interface TransferState {
  readonly digest: string;
  readonly manifest: FoodCatalogManifestV1;
  readonly next: number;
  readonly active: boolean;
}

interface StoredPart {
  readonly index: number;
  readonly foods: string[];
  readonly payload: FoodCatalogPayloadV1;
}

function read<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function withCatalogV2<T>(
  factory: IDBFactory,
  operation: (cache: CatalogV2Cache) => Promise<T>,
): Promise<T> {
  const request = factory.open(CATALOG_TRANSFER_DB, 2);
  request.onupgradeneeded = () => {
    const database = request.result;
    if (database.objectStoreNames.contains('parts'))
      database.deleteObjectStore('parts');
    database
      .createObjectStore('parts', { keyPath: 'index' })
      .createIndex('foods', 'foods', { multiEntry: true });
    database.createObjectStore('state');
  };
  const database = await read(request);
  database.onversionchange = () => database.close();
  try {
    return await operation(new CatalogV2Cache(database));
  } finally {
    database.close();
  }
}

class CatalogV2Cache {
  constructor(private readonly database: IDBDatabase) {}

  public state(): Promise<TransferState | undefined> {
    return read(
      this.database.transaction('state').objectStore('state').get('current'),
    );
  }

  public part(index: number): Promise<StoredPart | undefined> {
    return read(
      this.database.transaction('parts').objectStore('parts').get(index),
    );
  }

  public foodPart(key: string): Promise<StoredPart | undefined> {
    return read(
      this.database
        .transaction('parts')
        .objectStore('parts')
        .index('foods')
        .get(key),
    );
  }

  public async *parts(
    state: TransferState,
  ): AsyncGenerator<FoodCatalogPayloadV1> {
    for (let index = 0; index < state.next; index++) {
      const part = await this.part(index);
      if (!part) throw new Error('An installed catalog part is missing.');
      yield part.payload;
    }
  }

  public write(
    state: TransferState | undefined,
    part?: FoodCatalogPayloadV1,
  ): Promise<void> {
    const tx = this.database.transaction(['parts', 'state'], 'readwrite', {
      durability: 'strict',
    });
    const completion = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () =>
        reject(tx.error ?? new Error('Catalog storage was interrupted.'));
    });
    const parts = tx.objectStore('parts');
    const metadata = tx.objectStore('state');
    if (!state) {
      parts.clear();
      metadata.clear();
    } else {
      if (part)
        parts.add({
          index: state.next - 1,
          foods: part.foods.map((food) => `${food.foodId}:${food.revision}`),
          payload: part,
        } satisfies StoredPart);
      metadata.put(state, 'current');
    }
    return completion;
  }
}

export async function activeCatalogV2(factory: IDBFactory) {
  return withCatalogV2(factory, async (cache) => {
    const state = await cache.state();
    return state?.active ? state.manifest : null;
  });
}
