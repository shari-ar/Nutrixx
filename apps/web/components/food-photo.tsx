'use client';

import Image from 'next/image';
import { useState } from 'react';

import { catalogFoodPhoto } from '@/lib/food-photos';

import type { LocalFoodPhotoV1 } from '@nutrixx/food-knowledge';

export function FoodPhoto({
  photo,
  photoKey,
  detail = false,
}: {
  photo?: LocalFoodPhotoV1 | undefined;
  photoKey?: string | undefined;
  detail?: boolean;
}) {
  const catalog = photoKey ? catalogFoodPhoto(photoKey) : undefined;
  const src = photo
    ? `data:image/jpeg;base64,${photo.jpegBase64}`
    : detail
      ? catalog?.detailPath
      : catalog?.thumbnailPath;
  const [failed, setFailed] = useState<string>();
  const visible = src && failed !== src;

  return (
    <span className={detail ? 'my-3 block max-w-sm' : 'block shrink-0'}>
      <span
        className={`relative grid place-items-center overflow-hidden rounded-xl bg-default text-xs text-muted ${detail ? 'aspect-[4/3]' : 'size-14'}`}
      >
        {visible ? (
          <Image
            alt=""
            className="object-cover"
            fill
            onError={() => setFailed(src)}
            sizes={detail ? '(max-width: 384px) 100vw, 384px' : '56px'}
            src={src}
            unoptimized
          />
        ) : (
          <span aria-hidden="true">{detail ? 'No photo' : '—'}</span>
        )}
      </span>
      {!photo && catalog && visible && (detail || catalog.illustrative) ? (
        <span className="mt-1 block text-xs text-muted">
          {catalog.illustrative ? 'Illustrative image' : null}
          {detail
            ? `${catalog.illustrative ? ' · ' : ''}${catalog.credit} · ${catalog.license}`
            : null}
        </span>
      ) : null}
    </span>
  );
}

export function FoodPhotoField({
  photo,
}: {
  photo?: LocalFoodPhotoV1 | undefined;
}) {
  return (
    <fieldset className="space-y-2 sm:col-span-2">
      <legend className="text-sm font-medium">Photo (optional)</legend>
      {photo ? <FoodPhoto photo={photo} /> : null}
      <input
        accept="image/jpeg,image/png,image/webp"
        aria-label={photo ? 'Replace photo' : 'Add photo'}
        className="block max-w-full text-sm"
        name="photo"
        type="file"
      />
      {photo ? (
        <label className="block text-sm">
          <input className="mr-2" name="removePhoto" type="checkbox" />
          Remove current photo
        </label>
      ) : null}
      <p className="text-xs text-muted">
        JPEG, PNG, or WebP, up to 8 MB. Saved in this browser.
      </p>
    </fieldset>
  );
}
