/**
 * OutlinePass.js — Sobel edge-detection post-process pass
 *
 * DESATIVADO 2026-12-05 (reformulação visual) — NÃO É MAIS USADO.
 * Este passe era a causa das "manchas pretas" da captura do usuário:
 * limiar de profundidade 0.001 + Sobel sobre normais de geometria de
 * poucos segmentos pintava de preto cada faceta (o milho virava uma
 * mancha preta, os obstáculos viraram rabiscos). O arquivo é mantido
 * aqui só como referência histórica; Renderer.js não o importa mais e
 * o contorno agora é só o cel shading do MeshToonMaterial.
 */
import * as THREE from 'three';

const outlineVert = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position, 1.0);
  }
`;

const outlineFrag = /* glsl */`
  uniform sampler2D tDiffuse;      // color buffer from previous pass
  uniform sampler2D tDepth;        // depth buffer
  uniform sampler2D tNormal;       // world-space normals
  uniform vec2      uResolution;
  uniform float     uDepthThresh;
  uniform float     uNormalThresh;
  uniform float     uEdgeWidth;

  varying vec2 vUv;

  // 3×3 Sobel taps
  vec3 sampleNormal(vec2 uv) { return texture2D(tNormal, uv).rgb * 2.0 - 1.0; }
  float sampleDepth(vec2 uv) {
    float d = texture2D(tDepth, uv).r;
    // linearise (approximate – works fine for outline detection)
    return d;
  }

  float sobelEdge() {
    vec2 texel = uEdgeWidth / uResolution;

    // Depth Sobel
    float d00 = sampleDepth(vUv + vec2(-texel.x,  texel.y));
    float d10 = sampleDepth(vUv + vec2(      0.0, texel.y));
    float d20 = sampleDepth(vUv + vec2( texel.x,  texel.y));
    float d01 = sampleDepth(vUv + vec2(-texel.x,  0.0));
    float d21 = sampleDepth(vUv + vec2( texel.x,  0.0));
    float d02 = sampleDepth(vUv + vec2(-texel.x, -texel.y));
    float d12 = sampleDepth(vUv + vec2(      0.0,-texel.y));
    float d22 = sampleDepth(vUv + vec2( texel.x, -texel.y));

    float gxD = (-d00 - 2.0*d01 - d02) + (d20 + 2.0*d21 + d22);
    float gyD = (-d00 - 2.0*d10 - d20) + (d02 + 2.0*d12 + d22);
    float depthEdge = sqrt(gxD*gxD + gyD*gyD);

    // Normal Sobel (magnitude of gradient across x/y)
    vec3 n00 = sampleNormal(vUv + vec2(-texel.x,  texel.y));
    vec3 n20 = sampleNormal(vUv + vec2( texel.x,  texel.y));
    vec3 n02 = sampleNormal(vUv + vec2(-texel.x, -texel.y));
    vec3 n22 = sampleNormal(vUv + vec2( texel.x, -texel.y));
    vec3 n01 = sampleNormal(vUv + vec2(-texel.x,  0.0));
    vec3 n21 = sampleNormal(vUv + vec2( texel.x,  0.0));
    vec3 n10 = sampleNormal(vUv + vec2(      0.0, texel.y));
    vec3 n12 = sampleNormal(vUv + vec2(      0.0,-texel.y));

    vec3 gxN = (-n00 - 2.0*n01 - n02) + (n20 + 2.0*n21 + n22);
    vec3 gyN = (-n00 - 2.0*n10 - n20) + (n02 + 2.0*n12 + n22);
    float normalEdge = sqrt(dot(gxN,gxN) + dot(gyN,gyN));

    float edge = step(uDepthThresh,  depthEdge)
               + step(uNormalThresh, normalEdge);
    return clamp(edge, 0.0, 1.0);
  }

  void main() {
    vec4  color = texture2D(tDiffuse, vUv);
    float edge  = sobelEdge();
    gl_FragColor = mix(color, vec4(0.0, 0.0, 0.0, 1.0), edge);
  }
`;

/**
 * Creates a ShaderPass-compatible object for THREE.EffectComposer.
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.WebGLRenderTarget} normalDepthTarget
 */
export function createOutlinePass(renderer, normalDepthTarget) {
    const { width, height } = renderer.getSize(new THREE.Vector2());

    const uniforms = {
        tDiffuse: { value: null },           // set by EffectComposer
        tDepth: { value: normalDepthTarget.depthTexture },
        tNormal: { value: normalDepthTarget.texture },
        uResolution: { value: new THREE.Vector2(width, height) },
        uDepthThresh: { value: 0.001 },
        uNormalThresh: { value: 0.3 },
        uEdgeWidth: { value: 1.5 },
    };

    const material = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: outlineVert,
        fragmentShader: outlineFrag,
    });

    // EffectComposer ShaderPass duck-type
    const pass = {
        material,
        uniforms,
        enabled: true,
        renderToScreen: false,
        fsQuad: new FullScreenQuad(material),

        render(renderer, writeBuffer, readBuffer) {
            uniforms.tDiffuse.value = readBuffer.texture;
            if (this.renderToScreen) {
                renderer.setRenderTarget(null);
            } else {
                renderer.setRenderTarget(writeBuffer);
                renderer.clear();
            }
            this.fsQuad.render(renderer);
        },

        setSize(w, h) {
            uniforms.uResolution.value.set(w, h);
        },

        dispose() {
            material.dispose();
            this.fsQuad.dispose();
        },
    };

    return pass;
}

// Minimal FullScreenQuad (mirrors Three.js post-processing helper)
class FullScreenQuad {
    constructor(material) {
        this._material = material;
        this._mesh = new THREE.Mesh(
            new THREE.PlaneGeometry(2, 2),
            material,
        );
        this._scene = new THREE.Scene();
        this._camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        this._scene.add(this._mesh);
    }
    render(renderer) {
        renderer.render(this._scene, this._camera);
    }
    dispose() {
        this._mesh.geometry.dispose();
    }
}
