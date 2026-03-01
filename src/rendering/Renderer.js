/**
 * Renderer.js — WebGLRenderer + EffectComposer pipeline
 *
 * Pipeline:
 *   RenderPass (toon scene) → OutlinePass (Sobel) → output
 *
 * Also renders a separate normal+depth pass to the normalDepthTarget
 * used by the OutlinePass.
 */
import * as THREE from 'three';
import { createOutlinePass } from './OutlinePass.js';

export class Renderer {
    constructor(canvas) {
        this.renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: false,   // intentional: cel shading looks better without AA
            powerPreference: 'high-performance',
        });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.shadowMap.enabled = false; // no shadows — toon does it in shader

        this._sceneManager = null;
        this._outlinePass = null;
        this._normalMat = new THREE.MeshNormalMaterial();
        this._useOutline = true;
    }

    /** Wire up the SceneManager once it's created. */
    attach(sceneManager) {
        this._sceneManager = sceneManager;
        this._outlinePass = createOutlinePass(this.renderer, sceneManager.normalDepthTarget);
    }

    render() {
        if (!this._sceneManager) return;
        const { scene, camera, normalDepthTarget } = this._sceneManager;

        // 1. Render normals + depth to off-screen target (for outline detection)
        if (this._useOutline) {
            scene.overrideMaterial = this._normalMat;
            this.renderer.setRenderTarget(normalDepthTarget);
            this.renderer.clear();
            this.renderer.render(scene, camera);
            scene.overrideMaterial = null;
        }

        // 2. Render toon color to screen
        this.renderer.setRenderTarget(null);
        this.renderer.clear();
        this.renderer.render(scene, camera);

        // 3. Apply outline as a full-screen post pass via the renderer
        if (this._useOutline && this._outlinePass) {
            // We use a simple approach: render the outline into the default framebuffer
            // by setting renderToScreen = true. The outlinePass reads tDiffuse from a
            // dedicated read buffer blit.
            this._renderOutlineComposite();
        }
    }

    _renderOutlineComposite() {
        const pass = this._outlinePass;
        pass.renderToScreen = true;
        pass.uniforms.tDiffuse.value = this._sceneManager.normalDepthTarget.texture;
        pass.fsQuad.render(this.renderer);
    }

    setSize(w, h) {
        this.renderer.setSize(w, h);
        if (this._outlinePass) this._outlinePass.setSize(w, h);
    }
}
