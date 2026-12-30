import {
  LocalFoodPhotoV1Schema,
  type LocalFoodPhotoV1,
} from '@nutrixx/food-knowledge';

interface CatalogFoodPhoto {
  readonly thumbnailPath: `/catalog-photos/${string}`;
  readonly detailPath: `/catalog-photos/${string}`;
  readonly credit: string;
  readonly license: string;
  readonly illustrative?: boolean;
}

const catalogFoodPhotos: ReadonlyMap<string, CatalogFoodPhoto> = new Map([]);

export function catalogFoodPhoto(key: string) {
  return catalogFoodPhotos.get(key);
}

export class FoodPhotoInputError extends Error {}

export async function readFoodPhoto(
  form: FormData,
): Promise<LocalFoodPhotoV1 | null | undefined> {
  const file = form.get('photo');
  if (!(file instanceof File) || file.size === 0)
    return form.has('removePhoto') ? null : undefined;

  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw new FoodPhotoInputError('Choose a JPEG, PNG, or WebP photo.');
  if (file.size > 8 * 1024 * 1024)
    throw new FoodPhotoInputError('Choose a photo smaller than 8 MB.');

  try {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    try {
      const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) throw new Error('Canvas is unavailable.');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.82, 0.65, 0.45]) {
        const result = LocalFoodPhotoV1Schema.safeParse({
          jpegBase64: canvas.toDataURL('image/jpeg', quality).split(',')[1],
        });
        if (result.success) return result.data;
      }
      throw new FoodPhotoInputError('Choose a photo with less detail.');
    } finally {
      bitmap.close();
    }
  } catch (error) {
    if (error instanceof FoodPhotoInputError) throw error;
    throw new FoodPhotoInputError(
      'This photo could not be opened. Choose another file.',
    );
  }
}
