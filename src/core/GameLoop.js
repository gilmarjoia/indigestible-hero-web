/**
 * GameLoop.js — requestAnimationFrame-driven game loop
 * Publishes update(dt) and render() to registered systems.
 */
export class GameLoop {
    constructor() {
        this._systems = [];
        this._running = false;
        this._lastTime = 0;
        this._rafId = null;
        this._tick = this._tick.bind(this);
        this.MAX_DT = 0.05; // cap at 50 ms (prevents spiral-of-death)
    }

    /** Register an object with optional update(dt) and render() methods. */
    register(system) {
        this._systems.push(system);
        return this;
    }

    unregister(system) {
        this._systems = this._systems.filter(s => s !== system);
    }

    start() {
        if (this._running) return;
        this._running = true;
        this._lastTime = performance.now();
        this._rafId = requestAnimationFrame(this._tick);
    }

    stop() {
        this._running = false;
        if (this._rafId) {
            cancelAnimationFrame(this._rafId);
            this._rafId = null;
        }
    }

    _tick(now) {
        if (!this._running) return;
        const dt = Math.min((now - this._lastTime) / 1000, this.MAX_DT);
        this._lastTime = now;

        for (const sys of this._systems) {
            if (sys.update) sys.update(dt);
        }
        for (const sys of this._systems) {
            if (sys.render) sys.render();
        }

        this._rafId = requestAnimationFrame(this._tick);
    }
}
