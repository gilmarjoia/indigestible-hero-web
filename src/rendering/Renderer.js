/**
 * Renderer.js — WebGLRenderer, renderização direta da cena
 *
 * REESCRITO 2026-12-05 (reformulação visual): o pipeline antigo era
 *   RenderPass (toon) → OutlinePass (Sobel) → tela
 * e foi REMOVIDO. O OutlinePass era a causa das "manchas pretas" da
 * captura do usuário: limiar de profundidade 0.001 + Sobel sobre
 * normais de geometria de poucos segmentos (esfera 8×8 do milho,
 * caixas) pintava de preto cada faceta — o milho virava uma mancha
 * preta e os obstáculos, rabiscos pretos. O contorno agora é só o
 * cel shading do MeshToonMaterial (degraus de luz) + antialiasing.
 *
 * Renderização direta: sem EffectComposer, sem passe de normais, sem
 * render target extra — mais rápido no celular e sem artefatos.
 * O arquivo OutlinePass.js continua no repositório, mas NÃO é mais
 * importado nem usado por nada.
 */
import * as THREE from 'three';

export class Renderer {
    constructor(canvas) {
        this.renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: true,   // bordas suaves — sem isso tudo fica serrilhado no celular
            powerPreference: 'high-performance',
        });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.toneMapping = THREE.NoToneMapping;
        this.renderer.shadowMap.enabled = false; // sem sombras em tempo real (celular)
    }

    /** Wire up the SceneManager once it's created. */
    attach(sceneManager) {
        this._sceneManager = sceneManager;
    }

    render() {
        if (!this._sceneManager) return;
        this.renderer.render(this._sceneManager.scene, this._sceneManager.camera);
    }

    setSize(w, h) {
        this.renderer.setSize(w, h);
    }
}
