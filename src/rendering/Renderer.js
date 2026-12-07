/**
 * Renderer.js — WebGLRenderer, renderização direta da cena
 *
 * REESCRITO 2026-12-07 (reformulação retrô SNES): o jogo agora é
 * renderizado numa resolução interna BAIXA (altura interna de 270 px,
 * largura conforme a proporção da tela) e ampliado pelo CSS com
 * `image-rendering: pixelated` (ver style.css #gameCanvas) — é isso
 * que faz o pixel grande aparecer, como num jogo de 16 bits. O
 * pixelRatio é sempre 1 (o buffer interno já é pequeno) e o
 * antialiasing fica desligado: com pixels grandes, AA só borraria.
 *
 * Renderização direta: sem EffectComposer, sem passe de normais, sem
 * render target extra — mais rápido no celular e sem artefatos.
 * O arquivo OutlinePass.js continua no repositório, mas NÃO é mais
 * importado nem usado por nada.
 */
import * as THREE from 'three';

// Altura interna do buffer (px). 270 = proporção 16:9 com 480×270,
// o clássico "480p retrô": pixels bem visíveis sem perder legibilidade.
const INTERNAL_HEIGHT = 270;

export class Renderer {
    constructor(canvas) {
        this.renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: false,   // pixel retrô: sem AA, o pixel fica duro
            powerPreference: 'high-performance',
        });
        this.renderer.setPixelRatio(1);
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.toneMapping = THREE.NoToneMapping;
        this.renderer.shadowMap.enabled = false; // sem sombras em tempo real (celular)
        this._resizeToWindow();
    }

    /** Buffer interno baixo (270 px de altura) — o CSS amplia com nearest. */
    _resizeToWindow() {
        const w = window.innerWidth, h = window.innerHeight;
        const aspect = w / h;
        const ih = INTERNAL_HEIGHT;
        const iw = Math.max(160, Math.round(ih * aspect));
        // `false` = não mexe no style do canvas: o CSS (100% + pixelated)
        // amplia o buffer pequeno para a tela cheia.
        this.renderer.setSize(iw, ih, false);
        this._internalW = iw;
        this._internalH = ih;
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
        this._resizeToWindow();
    }
}
