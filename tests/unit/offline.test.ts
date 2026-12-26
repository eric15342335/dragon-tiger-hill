import { describe, expect, it } from 'vitest';

import { worker } from '../../vite.offline';

const bundle = (script: string) => ({
  'index.html': { type: 'asset' as const, source: '<!doctype html>' },
  'assets/index-a.js': { type: 'chunk' as const, code: script },
  'assets/index-a.js.map': { type: 'asset' as const, source: '{}' },
});
const version = (source: string) => /VERSION = '(\w+)'/u.exec(source)?.[1];

describe('the offline worker', () => {
  it('saves every file but the source maps, and the page by its folder', () => {
    expect(worker(bundle('a'))).toContain('const FILES = ["./assets/index-a.js","./"];');
  });
  it('leaves the spare songs to be saved when they are played', () => {
    const spare = { type: 'asset' as const, source: 'x' };
    const source = worker({ ...bundle('a'), 'assets/audio/more/walk-2-a.mp3': spare });
    expect(source).toContain('const FILES = ["./assets/index-a.js","./"];');
    expect(source).toContain('const SONGS = ["./assets/audio/more/walk-2-a.mp3"];');
  });
  it('names a new cache when any file changes', () => {
    expect(version(worker(bundle('a')))).toBe(version(worker(bundle('a'))));
    expect(version(worker(bundle('a')))).not.toBe(version(worker(bundle('b'))));
  });
});
