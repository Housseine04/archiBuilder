/** Every thing that stands has two dots in `uStanding`, in rows of 512 things. See `OWNER` in types.ts. */
export const ROW = 512

export const standing = /* glsl */`
uniform highp sampler2D uStanding;
struct Thing { float base; float estimated; float down; };

Thing thingOf(float owner) {
  ivec2 at = ivec2(int(owner) % ${ROW} * 2, int(owner) / ${ROW});
  vec4 b = texelFetch(uStanding, at + ivec2(1, 0), 0);
  return Thing(texelFetch(uStanding, at, 0).w, b.y, b.z);
}

bool isLightPass() { return projectionMatrix[2][3] == 0.0; }

/** 1 when it was lowered because it hides the building. The light always sees it standing. */
float sunk(Thing thing) { return isLightPass() ? 0.0 : thing.down; }

/** Seen from above, what went down leaves its outline as a thin sheet. Seen from the street, nothing is left. */
float sheetOf(Thing thing) { return thing.base + mix(-0.6, 0.15, smoothstep(4.0, 14.0, cameraPosition.z - thing.base)); }

/** What a light sees before its near side still holds it back: it is laid on that side. */
vec4 kept(vec4 at) {
  if (isLightPass()) at.z = max(at.z, -at.w);
  return at;
}
`

/** The sun and the sky over the whole neighbourhood, from a second and coarser pair of maps. */
export const wideLight = /* glsl */`
uniform mat4 uWideSunMatrix;
uniform vec2 uWideSunTexel;
uniform sampler2DShadow uWideSunMap;
uniform vec4 uWideSkyBall[SKY];
uniform sampler2DShadow uWideSkyMap;
/** Middle of the neighbourhood, then where it starts to melt into the horizon and where it is gone. */
uniform vec4 uMelts;

float farSun(vec3 p, vec3 n) {
  float lean = clamp(1.0 - dot(n, uSunTo), 0.0, 1.0);
  vec3 at = (uWideSunMatrix * vec4(p + n * uWideSunTexel.y * (1.0 + 2.0 * lean), 1.0)).xyz;
  if (any(lessThan(at.xy, vec2(0.0))) || any(greaterThan(at.xy, vec2(1.0)))) return 1.0;
  float seen = 0.0;
  for (int i = 0; i < 9; i++) {
    vec2 step = vec2(float(i % 3), float(i / 3)) - 1.0;
    seen += textureLod(uWideSunMap, vec3(at.xy + step * uWideSunTexel.x, min(at.z, 1.0)), 0.0);
  }
  return seen / 9.0;
}

/** The finer map of the building where it reaches, without a seam where it ends. */
float wideSun(vec3 p, vec3 n) {
  vec3 near = (uSunMatrix * vec4(p, 1.0)).xyz;
  vec3 edge = min(near, 1.0 - near);
  float fine = smoothstep(0.01, 0.06, min(edge.x, min(edge.y, 1.0 - near.z)));
  if (fine == 0.0) return farSun(p, n);
  return fine == 1.0 ? sunSeen(p, n) : mix(farSun(p, n), sunSeen(p, n), fine);
}

float wideSky(vec3 p, vec3 n) {
  vec3 from = p + n * 0.6;
  float seen = 0.0;
  float whole = 0.0001;
  int count = uFine ? 4 : 1;
  for (int i = 0; i < SKY; i++) {
    float facing = dot(n, uSkyTo[i]);
    if (facing <= 0.0) continue;
    vec3 q = (from - uWideSkyBall[i].xyz) / uWideSkyBall[i].w;
    vec3 at = vec3(dot(q, uSkyRight[i]), dot(q, cross(uSkyTo[i], uSkyRight[i])), -dot(q, uSkyTo[i])) * 0.5 + 0.5;
    vec2 tile = vec2(float(i % 6), float(i / 6));
    for (int j = 0; j < count; j++) {
      float turn = 6.2831853 * (float(i) * 0.618034 + float(j) * 0.381966);
      vec2 spot = clamp(at.xy + vec2(cos(turn), sin(turn)) * 2.4 * sqrt((float(j) + 0.5) / float(count)) / uWideSkyBall[i].w, 0.004, 0.996);
      seen += facing * textureLod(uWideSkyMap, vec3((tile + spot) / vec2(6.0, 4.0), min(at.z, 1.0) - 0.002), 0.0) / float(count);
    }
    whole += facing;
  }
  float open = seen / whole;
  vec2 far = (p.xy - uSkyBall[0].xy) / uSkyBall[0].w;
  float near = 1.0 - smoothstep(1.0, 2.2, dot(far, far));
  return near > 0.0 ? mix(open, min(open, skySeen(p, n)), near) : open;
}

/** Card without any shine. \`down\` is 1 for what was lowered: it lies in the light, as if nothing had stood there. */
vec3 matte(vec3 colour, vec3 p, vec3 n, float down) {
  float gone = smoothstep(uMelts.z, uMelts.w, distance(p.xy, uMelts.xy));
  if (gone == 1.0) return uHorizon;
  float open = mix(wideSky(p, n), 0.9, down);
  float side = 0.9 + 0.1 * dot(n, vec3(0.5, -0.62, 0.6));
  vec3 result = colour * cornerLight(colour) * (
    uSkyLight * (0.5 + 0.5 * n.z) * open
    + uEarthLight * (0.5 - 0.5 * n.z) * (0.35 + 0.65 * open)
    + uInnerLight * side * (1.0 - 0.75 * open));
  float facing = dot(n, uSunTo);
  if (facing > 0.0 && uSunColour.r > 0.0) result += colour * uSunColour * facing * max(wideSun(p, n), down);
  return mix(result, uHorizon, gone);
}
`

const volumeVertex = /* glsl */`
attribute float owner;
varying vec3 vWorld;
varying vec3 vNormal;
flat varying float vEstimated;
flat varying float vDown;
void main() {
  Thing thing = thingOf(owner);
  vDown = sunk(thing);
  vWorld = position;
  vWorld.z = mix(vWorld.z, min(vWorld.z, sheetOf(thing)), vDown);
  vNormal = normal;
  vEstimated = thing.estimated;
  gl_Position = kept(projectionMatrix * viewMatrix * vec4(vWorld, 1.0));
}
`

export const volume = {
  vertex: volumeVertex,
  fragment: /* glsl */`
varying vec3 vWorld;
varying vec3 vNormal;
flat varying float vEstimated;
flat varying float vDown;
uniform vec3 uMeasured;
uniform vec3 uEstimated;
void main() {
  gl_FragColor = vec4(film(matte(mix(uMeasured, uEstimated, vEstimated), vWorld, normalize(vNormal), vDown)), 1.0);
}
`,
}

export const relief = {
  vertex: /* glsl */`
/** From a place of the project to one of the picture of the ground. */
uniform mat3 uToPicture;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vAt;
void main() {
  vWorld = position;
  vNormal = normal;
  vAt = (uToPicture * vec3(position.xy, 1.0)).xy;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}
`,
  fragment: /* glsl */`
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vAt;
uniform sampler2D uPicture;
/** Metres from the edge to the last distance that the picture keeps. */
uniform float uRange;
uniform vec3 uPlot;
uniform vec3 uStreet;
uniform vec3 uPavement;
uniform vec3 uGreen;
uniform vec3 uWater;
void main() {
  vec3 n = normalize(vNormal);
  vec4 edge = (texture2D(uPicture, vAt) * 255.0 - 128.0) / 127.0 * uRange;
  vec4 wide = max(fwidth(edge), 0.01);
  vec4 cover = clamp(0.5 + edge / wide, 0.0, 1.0);
  vec3 colour = mix(uPlot, uGreen, cover.b);
  colour = mix(colour, uPavement, cover.g);
  colour = mix(colour, uStreet, cover.r);
  colour = mix(colour, uWater, cover.a);
  // A thin shade along kerbs and banks, as if each sheet of card had a thickness.
  vec2 rim = clamp(1.0 - abs(edge.ra + 0.06) / (0.09 + wide.ra), 0.0, 1.0) * 0.09 / (0.09 + wide.ra);
  colour *= 1.0 - 0.28 * max(rim.x * (1.0 - cover.a), rim.y);
  if (n.z < 0.1) colour = uPlot;
  gl_FragColor = vec4(film(matte(colour, vWorld, n, 0.0)), 1.0);
}
`,
}

/** One square turned to the eye for each tree, on which a true ball is worked out. */
const crownVertex = /* glsl */`
attribute vec4 ball;
attribute float owner;
varying vec3 vWorld;
flat varying vec4 vBall;
/** From the distance before the eye to the depth of the picture. */
flat varying vec3 vDepth;
flat varying vec3 vWay;
void main() {
  Thing thing = thingOf(owner);
  float down = sunk(thing);
  vBall = vec4(ball.xy, mix(ball.z, thing.base, down), ball.w * (1.0 - down));
  bool isLight = isLightPass();
  vec3 to = isLight ? vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]) : cameraPosition - vBall.xyz;
  float far = length(to);
  to /= far;
  vec3 right = normalize(abs(to.z) > 0.999 ? vec3(1.0, 0.0, 0.0) : vec3(-to.y, to.x, 0.0));
  float grown = isLight ? 1.0 : far / sqrt(max(far * far - vBall.w * vBall.w, 0.0001));
  vWorld = vBall.xyz + (right * position.x + cross(to, right) * position.y) * vBall.w * grown * 1.06;
  vWay = isLight ? -to : vec3(0.0);
  vDepth = vec3(projectionMatrix[2][2], projectionMatrix[3][2], isLight ? 1.0 : 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  if (isLight) gl_Position.z = clamp(gl_Position.z, -1.0, 1.0);
}
`

const crownBall = /* glsl */`
varying vec3 vWorld;
flat varying vec4 vBall;
flat varying vec3 vDepth;
flat varying vec3 vWay;
float cover;
vec3 onBall() {
  vec3 way = vDepth.z > 0.5 ? vWay : normalize(vWorld - cameraPosition);
  vec3 from = vWorld - vBall.xyz;
  float along = dot(from, way);
  float miss = length(from - along * way);
  cover = clamp(0.5 + (vBall.w - miss) / max(fwidth(miss), 0.00001), 0.0, 1.0);
  if (cover == 0.0 || vBall.w < 0.01) discard;
  vec3 hit = vWorld - way * (along + sqrt(max(vBall.w * vBall.w - miss * miss, 0.0)));
  float deep = (viewMatrix * vec4(hit, 1.0)).z;
  // The light stops at the middle of the ball, so that the ball does not shade its own bright side.
  gl_FragDepth = vDepth.z > 0.5 ? gl_FragCoord.z : 0.5 - 0.5 * (vDepth.x * deep + vDepth.y) / deep;
  return hit;
}
`

export const crown = {
  vertex: crownVertex,
  ball: crownBall,
  fragment: /* glsl */`
uniform vec3 uCrown;
void main() {
  vec3 hit = onBall();
  vec3 n = normalize(hit - vBall.xyz);
  gl_FragColor = vec4(film(matte(uCrown, hit, n, 0.0)), cover);
}
`,
}

export const edge = {
  vertex: /* glsl */`
attribute vec3 from;
attribute vec3 to;
attribute float owner;
uniform vec2 uPixel;
uniform float uWidth;
uniform float uNearer;
uniform vec4 uMelts;
varying float vShown;
void main() {
  Thing thing = thingOf(owner);
  float down = sunk(thing);
  float floorAt = sheetOf(thing) + 0.01;
  vec3 p = vec3(from.xy, mix(from.z, min(from.z, floorAt), down));
  vec3 q = vec3(to.xy, mix(to.z, min(to.z, floorAt), down));
  vec4 a = projectionMatrix * vec4((viewMatrix * vec4(p, 1.0)).xyz * (1.0 - uNearer), 1.0);
  vec4 b = projectionMatrix * vec4((viewMatrix * vec4(q, 1.0)).xyz * (1.0 - uNearer), 1.0);
  const float least = 0.3;
  if (a.w < least && b.w < least) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  if (a.w < least) a = mix(a, b, (least - a.w) / (b.w - a.w));
  if (b.w < least) b = mix(b, a, (least - b.w) / (a.w - b.w));
  vec2 way = (b.xy / b.w - a.xy / a.w) / uPixel;
  way = length(way) > 0.0001 ? normalize(way) : vec2(1.0, 0.0);
  gl_Position = mix(a, b, position.x);
  vec2 middle = mix(p.xy, q.xy, position.x);
  vShown = (1.0 - smoothstep(uMelts.z, uMelts.w * 0.97, distance(middle, uMelts.xy))) * clamp(70.0 / gl_Position.w, 0.35, 1.0);
  gl_Position.xy += vec2(-way.y, way.x) * position.y * uWidth * uPixel * gl_Position.w;
}
`,
  fragment: /* glsl */`
varying float vShown;
uniform vec4 uLine;
void main() {
  gl_FragColor = vec4(uLine.rgb, 1.0) * uLine.a * vShown;
}
`,
}

/** Only how far things are, for the light and for the corners. */
export const caster = { vertex: volumeVertex, fragment: 'void main() { gl_FragColor = vec4(1.0); }' }
export const crownCaster = { vertex: crownVertex, fragment: 'void main() { onBall(); if (cover < 0.5) discard; gl_FragColor = vec4(1.0); }' }
