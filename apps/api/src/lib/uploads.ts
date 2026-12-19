// Job card photos on a local folder (no cloud storage). A file is trusted for what its first bytes say it is,
// never for the name or type the client gave, and is stored under a name we choose.

import { randomBytes } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

export type ImageKind = 'jpg' | 'png' | 'webp';

/** Reads the file signature. Returns null for anything that is not a JPEG, PNG or WebP image. */
export function detectImage(bytes: Buffer): ImageKind | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (
    bytes.length >= 8 &&
    bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return 'png';
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
    bytes.subarray(8, 12).toString('ascii') === 'WEBP'
  )
    return 'webp';
  return null;
}

export const CONTENT_TYPES: Record<ImageKind, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export interface PhotoStorage {
  /** Saves the photo and returns the path to keep in the database, relative to the upload folder. */
  save(folder: string, name: string, bytes: Buffer, kind: ImageKind): Promise<string>;
  /** Turns a stored path into a file path, or null when it would leave the upload folder. */
  resolve(storedPath: string): string | null;
  /** Removes a replaced photo. A file that is already gone is not an error. */
  remove(storedPath: string): Promise<void>;
}

export function createPhotoStorage(root: string): PhotoStorage {
  const base = path.resolve(root);
  const resolve = (storedPath: string): string | null => {
    const full = path.resolve(base, storedPath);
    return full.startsWith(base + path.sep) ? full : null;
  };
  return {
    async save(folder, name, bytes, kind) {
      const stored = path.join(folder, `${name}-${randomBytes(6).toString('hex')}.${kind}`);
      const full = resolve(stored);
      if (!full) throw new Error('Photo path leaves the upload folder');
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, bytes, { flag: 'wx' });
      return stored;
    },
    resolve,
    async remove(storedPath) {
      const full = resolve(storedPath);
      if (!full) return;
      await unlink(full).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      });
    },
  };
}
