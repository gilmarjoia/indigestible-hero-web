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
  varying vec3 vLightDir;   // View-space light direction

  uniform vec3 uWorldLightDir;

  void main() {
    vNormal    = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos   = -mvPos.xyz;
    
    // Transform global world light direction to view space
    // We use viewMatrix (3x3 part) for the global direction
    vLightDir   = normalize((viewMatrix * vec4(uWorldLightDir, 0.0)).xyz);
    
    gl_Position = projectionMatrix * mvPos;
  }
`;

const fragmentShader = /* glsl */`
  uniform vec3  uColor;
  uniform vec3  uAmbient;
  uniform float uShininess;
  uniform float uSpecularStrength;

  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vLightDir;

  void main() {
    vec3 N = normalize(vNormal);
    vec3 L = normalize(vLightDir);
    vec3 V = normalize(vViewPos);

    // --- Toon diffuse (3-step quantization for better shape definition) ---
    float NdotL = dot(N, L);
    float toon;
    if (NdotL > 0.4) toon = 1.1;
    else if (NdotL > -0.1) toon = 0.7;
    else toon = 0.45;
    
    vec3 diffuse = uColor * toon;

    // --- Blinn-Phong specular (1 hard step) ---
    vec3  H        = normalize(L + V);
    float spec     = pow(max(dot(N, H), 0.0), uShininess);
    float toonSpec = step(0.9, spec) * uSpecularStrength;
    vec3  specular = vec3(toonSpec);

    // --- Ambient ---
    // Boosted ambient to ensure nothing is ever pitch black
    vec3 ambient = uAmbient * 1.5 + uColor * 0.1;

    gl_FragColor = vec4(clamp(ambient + diffuse + specular, 0.0, 1.0), 1.0);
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
      uWorldLightDir: { value: new THREE.Vector3(0.5, 1.0, 0.5).normalize() },
      uAmbient: { value: new THREE.Color(opts.ambient ?? 0x442222) },
      uShininess: { value: opts.shininess ?? 32 },
      uSpecularStrength: { value: opts.specularStrength ?? 0.6 },
    },
  });
}

/** Update the ambient colour on an existing ToonMaterial */
export function setToonAmbient(mat, ambientHex) {
  mat.uniforms.uAmbient.value.setHex(ambientHex);
}
