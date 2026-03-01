/**
 * ToonMaterial.js — Custom cel-shading ShaderMaterial
 *
 * Features:
 *  • NdotL quantized to 2 discrete steps (lit/shadow)
 *  • Blinn-Phong specular with single hard step (wet-wall gloss)
 *  • Receives a color uniform for easy biome-tinting
 */
import * as THREE from 'three';

const vertexShader = /* glsl */`
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec2 vUv;

  void main() {
    vUv        = uv;
    vNormal    = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos   = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const fragmentShader = /* glsl */`
  uniform vec3  uColor;
  uniform vec3  uLightDir;   // world-space, normalised
  uniform vec3  uAmbient;
  uniform float uShininess;
  uniform float uSpecularStrength;

  varying vec3 vNormal;
  varying vec3 vViewPos;

  void main() {
    vec3 N = normalize(vNormal);
    vec3 L = normalize(uLightDir);
    vec3 V = normalize(vViewPos);

    // --- Toon diffuse (2-step quantization) ---
    float NdotL    = dot(N, L);
    float toonStep = step(0.05, NdotL);   // shadow / lit boundary
    vec3  diffuse  = uColor * mix(0.3, 1.0, toonStep);

    // --- Blinn-Phong specular (1 hard step) ---
    vec3  H        = normalize(L + V);
    float spec     = pow(max(dot(N, H), 0.0), uShininess);
    float toonSpec = step(0.85, spec) * uSpecularStrength; // wet-wall gloss
    vec3  specular = vec3(toonSpec);

    // --- Ambient ---
    vec3 ambient = uAmbient * uColor * 0.4;

    gl_FragColor = vec4(ambient + diffuse + specular, 1.0);
  }
`;

/**
 * @param {number} color  — hex colour of the object
 * @param {object} opts   — optional overrides
 */
export function createToonMaterial(color = 0xff9944, opts = {}) {
    return new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
            uColor: { value: new THREE.Color(color) },
            uLightDir: { value: new THREE.Vector3(0.6, 1.0, 0.5).normalize() },
            uAmbient: { value: new THREE.Color(opts.ambient ?? 0xff7043) },
            uShininess: { value: opts.shininess ?? 32 },
            uSpecularStrength: { value: opts.specularStrength ?? 0.6 },
        },
    });
}

/** Update the ambient colour on an existing ToonMaterial */
export function setToonAmbient(mat, ambientHex) {
    mat.uniforms.uAmbient.value.setHex(ambientHex);
}
