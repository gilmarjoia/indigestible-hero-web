/**
 * Renderer.js — pipeline visual 2.5D em pixel art 16-bit
 *
 * Reconstrução do pipeline (2026-12-15):
 *  1. A cena do jogo é renderizada num THREE.WebGLRenderTarget fixo
 *     de 240×426 px (retrato), independente do tamanho da tela e da
 *     simulação de gameplay.
 *  2. Um passe de apresentação em tela cheia amostra esse alvo com
 *     NearestFilter e amplia a imagem sem interpolação bilinear.
 *  3. A ampliação usa escala inteira sempre que o viewport permite;
 *     se não permitir, preserva a proporção com letterboxing.
 *  4. Não há scanlines, vinheta, blur, bloom ou antialiasing. O HUD
 *     continua sendo HTML/DOM em resolução nativa, fora deste buffer.
 */
import * as THREE from 'three';

export const INTERNAL_WIDTH = 240;
export const INTERNAL_HEIGHT = 426;

export class Renderer {
    constructor(canvas) {
        this.canvas = canvas;
        this.internalWidth = INTERNAL_WIDTH;
        this.internalHeight = INTERNAL_HEIGHT;
        this.displayRect = { x: 0, y: 0, width: INTERNAL_WIDTH, height: INTERNAL_HEIGHT, scale: 1 };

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

        // Alvo interno fixo. samples: 0 desliga MSAA no render target;
        // NearestFilter nos dois sentidos impede suavização na leitura.
        this.renderTarget = new THREE.WebGLRenderTarget(
            INTERNAL_WIDTH,
            INTERNAL_HEIGHT,
            {
                minFilter: THREE.NearestFilter,
                magFilter: THREE.NearestFilter,
                generateMipmaps: false,
                depthBuffer: true,
                stencilBuffer: false,
                samples: 0,
            },
        );
        this.renderTarget.texture.name = 'IndigestibleHeroPixelArt240x426';
        this.renderTarget.texture.generateMipmaps = false;

        // Passe de apresentação: um quad em clip-space. O shader só
        // copia o texel mais próximo; a conversão final de cor é a do
        // próprio Three.js. Nenhum efeito CRT é aplicado aqui.
        this._presentScene = new THREE.Scene();
        this._presentCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        this._presentMaterial = new THREE.ShaderMaterial({
            uniforms: {
                tDiffuse: { value: this.renderTarget.texture },
            },
            vertexShader: /* glsl */`
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = vec4(position.xy, 0.0, 1.0);
                }
            `,
            fragmentShader: /* glsl */`
                uniform sampler2D tDiffuse;
                varying vec2 vUv;
                void main() {
                    gl_FragColor = texture2D(tDiffuse, vUv);
                    #include <colorspace_fragment>
                }
            `,
            depthTest: false,
            depthWrite: false,
        });
        const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this._presentMaterial);
        quad.frustumCulled = false;
        this._presentScene.add(quad);

        this._onResize = () => this.resize();
        window.addEventListener('resize', this._onResize);
        window.addEventListener('orientationchange', this._onResize);
        this.resize();
    }

    /** Liga o SceneManager depois que ele é criado. */
    attach(sceneManager) {
        this._sceneManager = sceneManager;
    }

    /**
     * Ajusta apenas o canvas de apresentação. A cena continua sempre
     * em 240×426; o retângulo visível é centralizado e, quando cabe,
     * ampliado por um fator inteiro em pixels físicos do canvas.
     */
    resize() {
        const cssW = Math.max(1, window.innerWidth || INTERNAL_WIDTH);
        const cssH = Math.max(1, window.innerHeight || INTERNAL_HEIGHT);
        const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
        const backingW = Math.max(1, Math.round(cssW * dpr));
        const backingH = Math.max(1, Math.round(cssH * dpr));

        this.renderer.setPixelRatio(1);
        this.renderer.setSize(backingW, backingH, false);

        const fitScale = Math.min(backingW / INTERNAL_WIDTH, backingH / INTERNAL_HEIGHT);
        const integerScale = Math.floor(fitScale);
        const scale = integerScale >= 1 ? integerScale : fitScale;
        const width = Math.max(1, Math.floor(INTERNAL_WIDTH * scale));
        const height = Math.max(1, Math.floor(INTERNAL_HEIGHT * scale));
        const x = Math.floor((backingW - width) / 2);
        const y = Math.floor((backingH - height) / 2); // origem inferior do WebGL

        this.displayRect = { x, y, width, height, scale, backingW, backingH, dpr };
        // O HUD DOM acompanha o retângulo do jogo (em px CSS), mas
        // continua renderizado na resolução nativa da interface.
        const rootStyle = document.documentElement.style;
        rootStyle.setProperty('--game-left', `${x / dpr}px`);
        rootStyle.setProperty('--game-top', `${(backingH - y - height) / dpr}px`);
        rootStyle.setProperty('--game-width', `${width / dpr}px`);
        rootStyle.setProperty('--game-height', `${height / dpr}px`);
        return this.displayRect;
    }

    /** Compatibilidade com chamadas antigas; dimensões são ignoradas. */
    setSize() {
        return this.resize();
    }

    render() {
        if (!this._sceneManager) return;
        const gl = this.renderer;

        // 1) Cena do jogo no alvo interno fixo.
        gl.setRenderTarget(this.renderTarget);
        gl.setScissorTest(false);
        gl.setViewport(0, 0, INTERNAL_WIDTH, INTERNAL_HEIGHT);
        gl.render(this._sceneManager.scene, this._sceneManager.camera);

        // 2) Apresentação nearest no retângulo centralizado. Primeiro
        // limpa o canvas inteiro (letterbox), depois desenha só o jogo.
        gl.setRenderTarget(null);
        gl.setScissorTest(false);
        gl.setViewport(0, 0, this.displayRect.backingW, this.displayRect.backingH);
        gl.setClearColor(0x12030a, 1);
        gl.clear(true, true, true);

        const { x, y, width, height } = this.displayRect;
        gl.setViewport(x, y, width, height);
        gl.setScissor(x, y, width, height);
        gl.setScissorTest(true);
        gl.render(this._presentScene, this._presentCamera);
        gl.setScissorTest(false);
    }

    /** Informações de verificação (capturas/testes), sem efeito no jogo. */
    getPipelineInfo() {
        return {
            internalWidth: this.internalWidth,
            internalHeight: this.internalHeight,
            renderTargetWidth: this.renderTarget.width,
            renderTargetHeight: this.renderTarget.height,
            minFilter: this.renderTarget.texture.minFilter,
            magFilter: this.renderTarget.texture.magFilter,
            generateMipmaps: this.renderTarget.texture.generateMipmaps,
            samples: this.renderTarget.samples,
            displayRect: { ...this.displayRect },
        };
    }
}
