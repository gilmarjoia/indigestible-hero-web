/**
 * ObjectPool.js — Generic object pool to avoid GC pauses
 *
 * Usage:
 *   const pool = new ObjectPool(() => new Coin(scene), 20);
 *   const coin = pool.acquire();
 *   ...
 *   pool.release(coin);
 */
export class ObjectPool {
    /**
     * @param {() => T}   factory   — creates a new pooled object
     * @param {number}    size      — initial pool capacity
     */
    constructor(factory, size = 16) {
        this._factory = factory;
        this._free = [];
        this._active = new Set();

        // Pre-allocate
        for (let i = 0; i < size; i++) {
            this._free.push(factory());
        }
    }

    /** Get an object from the pool (creates a new one if exhausted). */
    acquire() {
        const obj = this._free.length > 0
            ? this._free.pop()
            : this._factory();
        this._active.add(obj);
        return obj;
    }

    /** Return an object to the pool. */
    release(obj) {
        if (!this._active.has(obj)) return;
        this._active.delete(obj);
        this._free.push(obj);
    }

    /** Iterate over all active objects. */
    forEachActive(fn) {
        for (const obj of this._active) fn(obj);
    }

    /** Release all active objects at once. */
    releaseAll() {
        for (const obj of this._active) this._free.push(obj);
        this._active.clear();
    }

    get activeCount() { return this._active.size; }
    get freeCount() { return this._free.length; }
}
