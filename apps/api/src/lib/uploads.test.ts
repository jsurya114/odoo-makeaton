// Proves a photo is judged by its bytes, stored under a name we choose, and never read from outside its folder.

import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createPhotoStorage, detectImage } from './uploads.ts';

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('WEBP')]);

describe('detectImage', () => {
  it.each([
    ['a JPEG', jpeg, 'jpg'],
    ['a PNG', png, 'png'],
    ['a WebP', webp, 'webp'],
  ])('recognises %s', (_name, bytes, kind) => {
    expect(detectImage(bytes)).toBe(kind);
  });

  it.each([
    ['a script', Buffer.from('<script>alert(1)</script>')],
    ['an HTML page', Buffer.from('<!doctype html><html></html>')],
    ['an SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')],
    ['an empty file', Buffer.alloc(0)],
    [
      'a RIFF file that is not WebP',
      Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVE')]),
    ],
  ])('refuses %s', (_name, bytes) => {
    expect(detectImage(bytes)).toBeNull();
  });
});

describe('createPhotoStorage', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'photos-'));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('stores a photo under a name of our own and reads it back', async () => {
    const storage = createPhotoStorage(root);
    const stored = await storage.save('job-cards', '7', jpeg, 'jpg');
    expect(stored).toMatch(/^job-cards[\\/]7-[0-9a-f]{12}\.jpg$/);
    expect(await readFile(storage.resolve(stored)!)).toEqual(jpeg);
  });

  it('never gives the same name twice', async () => {
    const storage = createPhotoStorage(root);
    expect(await storage.save('job-cards', '7', jpeg, 'jpg')).not.toBe(
      await storage.save('job-cards', '7', jpeg, 'jpg'),
    );
  });

  it.each(['../secret.txt', '../../etc/passwd', '/etc/passwd', 'job-cards/../../outside.jpg'])(
    'refuses the path %s',
    (stored) => {
      expect(createPhotoStorage(root).resolve(stored)).toBeNull();
    },
  );

  it('removes a photo, and does not mind one that is already gone', async () => {
    const storage = createPhotoStorage(root);
    const stored = await storage.save('job-cards', '7', jpeg, 'jpg');
    await storage.remove(stored);
    await expect(storage.remove(stored)).resolves.toBeUndefined();
  });
});
