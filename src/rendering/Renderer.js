/**
 * Renderer.js — apresentação em tela cheia para a arte 2.5D da Boca
 *
 * A arte vem dos assets pixel-art em camadas (fundos, língua e dentes
 * desenhados em src/sprites/bocaScene.js), não de reduzir a cena 3D.
 * Por isso o canvas usa todo o viewport do aparelho, na proporção real
 * dele, sem letterbox e sem margens pretas. As texturas continuam com
 * NearestFilter e sem mipmaps para preservar os clusters de pixel.
 */
import * as THREE from 'three';
import { getSettings, resolveGraphics } from '../settings.js';

export class Renderer {
    constructor(canvas) {
        this.canvas = canvas;
        this.displayRect = { x: 0, y: 0, width: 1, height: 1, scale: 1 };
        this.renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: false,
            alpha: false,
            depth: true,
            stencil: false,
            powerPreference: 'high-performance',
        });
        this.renderer.setPixelRatio(1);
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.toneMapping = THREE.NoToneMapping;
        this.renderer.shadowMap.enabled = false;
        this.renderer.autoClear = true;

        this._onResize = () => this.resize();
        window.addEventListener('resize', this._onResize);
        window.addEventListener('orientationchange', this._onResize);
        window.visualViewport?.addEventListener('resize', this._onResize);
        this.resize();
    }

    attach(sceneManager) {
        this._sceneManager = sceneManager;
        this.resize();
    }

    /**
     * Canvas = viewport inteiro. O backing store acompanha o DPR com
     * o teto do nível gráfico das opções (Automática = teto 2, o
     * comportamento seguro de sempre; Alta libera o DPR do aparelho;
     * Média 1,5; Baixa 1). CSS e HUD usam 100dvw/100dvh e safe
     * areas. Não há retângulo centralizado nem escala inteira
     * forçando barras pretas num aparelho estreito e alto.
     */
    resize() {
        const viewport = window.visualViewport;
        const cssW = Math.max(1, Math.round(viewport?.width || window.innerWidth || 360));
        const cssH = Math.max(1, Math.round(viewport?.height || window.innerHeight || 740));
        const { dpr } = resolveGraphics(
            getSettings().graphics, window.devicePixelRatio || 1);
        const backingW = Math.max(1, Math.round(cssW * dpr));
        const backingH = Math.max(1, Math.round(cssH * dpr));

        this.renderer.setPixelRatio(1);
        this.renderer.setSize(backingW, backingH, false);
        this.canvas.style.width = '100dvw';
        this.canvas.style.height = '100dvh';

        this.displayRect = {
            x: 0,
            y: 0,
            width: cssW,
            height: cssH,
            backingW,
            backingH,
            dpr,
            aspect: cssW / cssH,
            scale: dpr,
        };

        const rootStyle = document.documentElement.style;
        rootStyle.setProperty('--game-left', '0px');
        rootStyle.setProperty('--game-top', '0px');
        rootStyle.setProperty('--game-width', '100dvw');
        rootStyle.setProperty('--game-height', '100dvh');

        // A câmera e as camadas 2.5D se adaptam à proporção real.
        this._sceneManager?.handleResize?.(cssW, cssH);
        return this.displayRect;
    }

    setSize() {
        return this.resize();
    }

    render() {
        if (!this._sceneManager) return;
        const { backingW, backingH } = this.displayRect;
        this.renderer.setRenderTarget(null);
        this.renderer.setScissorTest(false);
        this.renderer.setViewport(0, 0, backingW, backingH);
        this.renderer.render(this._sceneManager.scene, this._sceneManager.camera);
    }

    getPipelineInfo() {
        return {
            mode: 'full-viewport-2.5d-assets',
            renderTarget: null,
            displayRect: { ...this.displayRect },
        };
    }
}
