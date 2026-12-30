import * as z from 'zod';

export const LocalFoodPhotoV1Schema = z.strictObject({
  jpegBase64: z
    .base64()
    .max(200_000)
    .refine((value) => value.startsWith('/9j/'), 'Expected a JPEG photo.'),
});

export type LocalFoodPhotoV1 = z.infer<typeof LocalFoodPhotoV1Schema>;
