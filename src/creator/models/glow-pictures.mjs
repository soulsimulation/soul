// The average colour of the pictures a model shines through, for its lights (lights.mjs). Loaded when a model has such a picture.
import { LIMITS } from './limits.mjs';
import { pictureOf } from './pictures.mjs';
import { average, rasterOf } from './raster.mjs';

/** `(image) => [r, g, b]` as light, each picture read once; null for one no world takes, which is not opened. `bytesOf(image)`: its file. */
export function averages(bytesOf) {
  const known = new Map();
  let points = 0;
  return (image) => {
    if (known.has(image)) return known.get(image);
    known.set(image, null);
    const picture = pictureOf(Buffer.from(bytesOf(image)), '');
    if (Math.max(picture.width, picture.height) > LIMITS.side || (points += picture.width * picture.height) > LIMITS.points) return null;
    known.set(image, average(rasterOf(picture, 64), true));
    return known.get(image);
  };
}
