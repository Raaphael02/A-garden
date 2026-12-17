import { describe, expect, it, vi } from 'vitest';
import { AreaResourceCache } from './areaResourceCache';

describe('AreaResourceCache', () => {
  it('erzeugt jeden Eintrag nur einmal und liefert bei Wiedereintritt dieselbe Instanz', () => {
    const dispose = vi.fn();
    const cache = new AreaResourceCache<object>(9, dispose);
    const create = vi.fn(() => ({}));

    const first = cache.getOrCreate('first-meadow', create);
    cache.getOrCreate('secret-grove', create);
    const again = cache.getOrCreate('first-meadow', create);

    expect(again).toBe(first);
    expect(create).toHaveBeenCalledTimes(2);
    expect(dispose).not.toHaveBeenCalled();
    expect(cache.stats()).toMatchObject({ entries: 2, hits: 1, misses: 2 });
  });

  it('disposed nur den ältesten Eintrag bei Eviction (LRU)', () => {
    const disposed: string[] = [];
    const cache = new AreaResourceCache<string>(2, (entry) => {
      disposed.push(entry);
    });
    cache.getOrCreate('a', () => 'A');
    cache.getOrCreate('b', () => 'B');
    // 'a' erneut anfassen -> 'b' ist jetzt der älteste Eintrag.
    cache.getOrCreate('a', () => 'A2');
    cache.getOrCreate('c', () => 'C');

    expect(disposed).toEqual(['B']);
    expect(cache.has('a')).toBe(true);
    expect(cache.has('b')).toBe(false);
    expect(cache.has('c')).toBe(true);
    expect(cache.stats().evictions).toBe(1);
  });

  it('evictet das gepinnte aktive Gebiet nie', () => {
    const disposed: string[] = [];
    const cache = new AreaResourceCache<string>(2, (entry) => {
      disposed.push(entry);
    });
    cache.pin('active');
    cache.getOrCreate('active', () => 'ACTIVE');
    cache.getOrCreate('x', () => 'X');
    cache.getOrCreate('y', () => 'Y');

    expect(disposed).toEqual(['X']);
    expect(cache.has('active')).toBe(true);
  });

  it('bleibt lieber über Kapazität, als Pin oder neuen Eintrag zu disposen', () => {
    const disposed: string[] = [];
    const cache = new AreaResourceCache<string>(1, (entry) => {
      disposed.push(entry);
    });
    cache.pin('active');
    cache.getOrCreate('active', () => 'ACTIVE');
    const created = cache.getOrCreate('new', () => 'NEW');

    expect(created).toBe('NEW');
    expect(disposed).toEqual([]);
    expect(cache.stats().entries).toBe(2);
  });

  it('set lässt den vorhandenen Eintrag gewinnen und disposed den doppelten', () => {
    const disposed: string[] = [];
    const cache = new AreaResourceCache<string>(9, (entry) => {
      disposed.push(entry);
    });
    expect(cache.set('a', 'A')).toBe('A');
    // Gebiet wurde während des Idle-Vorbauens betreten und synchron
    // gebaut: der halbfertige Preload-Stand darf nicht doppelt leben.
    expect(cache.set('a', 'A-preload')).toBe('A');
    expect(disposed).toEqual(['A-preload']);
    expect(cache.getOrCreate('a', () => 'A3')).toBe('A');
  });

  it('clear disposed alle Einträge genau einmal', () => {
    const dispose = vi.fn();
    const cache = new AreaResourceCache<object>(9, dispose);
    cache.getOrCreate('a', () => ({}));
    cache.getOrCreate('b', () => ({}));
    cache.clear();
    expect(dispose).toHaveBeenCalledTimes(2);
    expect(cache.stats().entries).toBe(0);
    cache.clear();
    expect(dispose).toHaveBeenCalledTimes(2);
  });
});
