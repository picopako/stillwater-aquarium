import * as T from "three";

// One light-weight pass per eye. Three supplies that eye's cameraPosition;
// screen derivatives recover the water face normal without a CPU vertex-normal rebuild.
export function createImmersiveOptics() {
  const clock = { value: 0 };
  const vertexShader = `
    varying vec3 p;
    varying vec3 n;
    void main() {
      p = (modelMatrix * vec4(position, 1.0)).xyz;
      n = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }
  `;
  const fragmentShader = `
    uniform bool water;
    uniform float elapsed;
    varying vec3 p;
    varying vec3 n;
    void main() {
      vec3 view = normalize(cameraPosition - p);
      vec3 normal = water ? normalize(cross(dFdx(p), dFdy(p))) : normalize(n);
      if (dot(normal, view) < 0.0) normal = -normal;
      float grazing = pow(1.0 - abs(dot(normal, view)), 4.0);
      vec3 reflected = reflect(-view, normal);
      float lamp = pow(max(dot(reflected, normalize(vec3(-.12, .94, .31))), 0.0), water ? 36.0 : 90.0);
      float ripples = .5 + .5 * sin(p.x * 5.2 + p.z * 7.0 + elapsed * .8);
      vec3 color = mix(vec3(.14, .34, .29), vec3(.71, .91, .83), .45 * grazing + .5 * lamp);
      float opacity = water ? (.045 + .15 * grazing + .14 * lamp + .008 * ripples) : (.016 + .075 * grazing + .10 * lamp);
      gl_FragColor = vec4(color, opacity);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `;
  const material = (water) => {
    const m = new T.ShaderMaterial({
      vertexShader, fragmentShader,
      transparent: true, depthWrite: false,
      side: T.DoubleSide,
      uniforms: { water: { value: water }, elapsed: clock },
    });
    // Single pass already flips the normal for rear faces.
    m.forceSinglePass = true;
    return m;
  };
  return {
    glass: material(false),
    water: material(true),
    update(elapsed) { clock.value = elapsed; },
  };
}
