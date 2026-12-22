// Everything renders to a tiny buffer that CSS scales up, so one fragment is one
// visible "pixel" and ordered dithering reads as it does in the 2027 trailer.
const DITHER = /* glsl */ `
float bayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
float bayer(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
`;

export const skyVertex = /* glsl */ `
void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }
`;

export const skyFragment = /* glsl */ `
uniform vec2 uResolution;
uniform vec2 uDrift;
uniform float uHorizon;
uniform float uNight;
uniform float uTime;
uniform vec3 uSun;
${DITHER}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = smoothstep(0.0, 1.0, fract(p));
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float cloud(vec2 p) {
  return noise(p) * 0.5 + noise(p * 2.1 + 7.0) * 0.3 + noise(p * 4.7 + 3.0) * 0.2;
}
vec3 ramp(float i) {
  if (i < 1.0) return vec3(0.561, 0.125, 0.184);
  if (i < 2.0) return vec3(0.431, 0.094, 0.180);
  if (i < 3.0) return vec3(0.302, 0.078, 0.184);
  if (i < 4.0) return vec3(0.192, 0.067, 0.176);
  if (i < 5.0) return vec3(0.106, 0.051, 0.133);
  if (i < 6.0) return vec3(0.059, 0.039, 0.086);
  return vec3(0.031, 0.035, 0.055);
}
void main() {
  vec2 px = floor(gl_FragCoord.xy);
  float h = (px.y / uResolution.y - uHorizon) / (1.0 - uHorizon);
  float dither = bayer(px);
  float halo = 1.0 - smoothstep(0.9, 2.3, distance(px, uSun.xy) / uSun.z);
  float level = h * 9.0 + uNight * 3.6 - halo * 2.2;
  vec3 color = ramp(floor(level + dither - 0.5));

  // The galaxy: a tilted band of dust, brighter in its core.
  vec2 sky = (px + floor(uDrift)) / uResolution.y;
  float across = sky.y - 0.62 - sky.x * 0.22 + 0.06 * sin(sky.x * 5.0);
  float band = exp(-across * across * 38.0) * smoothstep(0.1, 0.4, h);
  float dust = band * cloud(sky * 7.0) * 1.5 + dither * 0.22;
  if (dust > 0.52) color = vec3(0.129, 0.071, 0.208);
  if (dust > 0.72) color = vec3(0.216, 0.106, 0.290);
  if (dust > 0.92) color = vec3(0.357, 0.169, 0.353);

  vec2 starPx = px + floor(uDrift);
  float star = hash(starPx);
  float twinkle = step(0.25, fract(star * 91.7 + uTime * 0.12));
  float density = mix(0.9992, 0.9955, clamp(h * 1.4 + uNight * 0.4, 0.0, 1.0)) - band * 0.006;
  if (star > density && twinkle > 0.5) color = mix(vec3(0.62, 0.5, 0.55), vec3(1.0, 0.95, 0.85), fract(star * 7919.0));

  // One shooting star every few seconds, each on its own path.
  float turn = floor(uTime / 4.5);
  float flight = fract(uTime / 4.5) * 5.0;
  vec2 head = vec2(hash(vec2(turn, 1.0)) * 1.4 + 0.2, 1.0 - hash(vec2(turn, 2.0)) * 0.25);
  vec2 heading = normalize(vec2(-1.0, -0.42));
  vec2 trail = px / uResolution.y - head - heading * flight * 0.55;
  float behind = dot(trail, -heading);
  if (uTime > 0.0 && flight < 1.0 && behind > 0.0 && behind < 0.16 &&
      abs(dot(trail, vec2(-heading.y, heading.x))) < 0.0028 && h > 0.15)
    color = mix(vec3(0.84, 1.0, 0.96), vec3(0.0, 0.6, 0.55), behind / 0.16);

  float hx = (px.x + uDrift.x * 3.0) / uResolution.y;
  float hills = 0.028 + 0.018 * sin(hx * 4.1) + 0.012 * sin(hx * 9.7 + 1.3) + 0.004 * sin(hx * 31.0);
  if (h < hills) color = vec3(0.114, 0.039, 0.098);
  gl_FragColor = vec4(color, 1.0);
}
`;

export const sunVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv * 2.0 - 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const sunFragment = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uBottom;
varying vec2 vUv;
void main() {
  if (length(vUv) > 1.0) discard;
  float y = vUv.y * 0.5 + 0.5;
  // Slits widen towards the bottom, like the cuts through the wordmark.
  if (y < 0.5 && fract(y * 11.0) < (0.5 - y) * 0.85) discard;
  float band = floor(y * 5.0) / 4.0;
  gl_FragColor = vec4(mix(uBottom, uTop, band), 1.0);
}
`;

export const groundVertex = /* glsl */ `
uniform float uTravel;
uniform vec3 uCamera;
uniform vec3 uPointer;
uniform float uPointerForce;
uniform vec4 uShock;
varying vec3 vWorld;
varying float vHeat;
varying float vRise;
// Mirrored by terrainHeight() in world.ts, which stands the mills on the hills.
float terrain(vec2 p) {
  float x = p.x + uTravel;
  float swell = 0.5 + 0.5 * sin(x * 0.07 + sin(p.y * 0.05) * 1.3) * cos(p.y * 0.06 + x * 0.02);
  float ridge = 0.5 + 0.5 * sin(x * 0.23 + p.y * 0.17);
  return smoothstep(24.0, 78.0, abs(p.x)) * (2.0 + swell * 13.0 + ridge * 3.0);
}
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  float d = distance(world.xz, uPointer.xz);
  float swell = exp(-d * d / 14.0) * uPointerForce;
  float ring = distance(world.xz, uShock.xy) - uShock.z;
  float shock = exp(-ring * ring / 5.0) * uShock.w;
  vRise = terrain(world.xz);
  // Near the camera the ground only lights up: raised, it would hide the rider.
  float room = smoothstep(19.0, 36.0, uCamera.z - world.z);
  world.y += vRise + (swell * 1.5 + shock * 2.0) * room;
  vHeat = clamp(swell + shock, 0.0, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const groundFragment = /* glsl */ `
uniform float uTravel;
uniform float uTime;
uniform vec3 uCamera;
uniform vec3 uSun;
varying vec3 vWorld;
varying float vHeat;
varying float vRise;
${DITHER}
void main() {
  vec2 cell = vec2(vWorld.x + uTravel, vWorld.z) / 3.0;
  vec2 width = fwidth(cell);
  vec2 lines = 1.0 - smoothstep(0.35, 0.95, abs(fract(cell - 0.5) - 0.5) / max(width, 0.0001));
  // Drop each family of lines before it is dense enough to fill in solid.
  lines *= 1.0 - smoothstep(0.22, 0.5, width);
  float line = max(lines.x, lines.y);
  float depth = max(uCamera.z - vWorld.z, 0.0);
  float far = clamp(distance(vWorld, uCamera) / 270.0, 0.0, 1.0);
  float hill = clamp(vRise / 14.0, 0.0, 1.0);

  vec3 base = mix(vec3(0.05, 0.024, 0.05), vec3(0.29, 0.07, 0.11), far);
  base = mix(base, vec3(0.16, 0.05, 0.16), hill * 0.8);
  vec3 stroke = mix(vec3(0.78, 0.27, 0.15), vec3(1.0, 0.47, 0.17), far);
  stroke = mix(stroke, vec3(0.86, 0.13, 0.38), hill);

  // Sunlight broken into bars across the flat, straight under the big sun.
  float toSun = depth / (uCamera.z - uSun.z);
  float offset = (vWorld.x - uCamera.x - (uSun.x - uCamera.x) * toSun) / (4.0 + uSun.y * toSun);
  float glare = exp(-offset * offset) * (1.0 - hill) * smoothstep(4.0, 60.0, depth);
  float bars = 0.55 + 0.45 * sin(log(depth + 1.0) * 26.0 + uTime * 1.5);
  if (glare * bars > bayer(gl_FragCoord.xy) * 0.9 + 0.12) base = mix(base, vec3(0.93, 0.42, 0.15), 0.72);

  vec3 color = mix(base, mix(stroke, vec3(0.0, 0.925, 0.83), vHeat), max(line, vHeat * 0.25));
  gl_FragColor = vec4(color, 1.0);
}
`;
