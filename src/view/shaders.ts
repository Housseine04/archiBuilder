/** The picture is made by these few programs. Everything is in project axes: x and y in plan, z up. */

export const SKY_ACROSS = 6
export const SKY_DOWN = 4
/** Directions from which the light of the sky is tested. */
export const SKY = SKY_ACROSS * SKY_DOWN

const cut = /* glsl */`
float kept = 1.0;
#ifdef CUT
  uniform vec4 uCut;
  /** The edge of a cut covers a part of its pixels, so that it is as smooth as the other edges. */
  void hideCut() {
    float beyond = dot(vWorld, uCut.xyz) - uCut.w;
    kept = clamp(0.5 - beyond / max(fwidth(beyond), 0.000001), 0.0, 1.0);
    if (kept == 0.0) discard;
  }
  #define HIDE_CUT hideCut();
#else
  #define HIDE_CUT
#endif
`

/** What a colour becomes on the screen: exposure, a soft shoulder that keeps the hue of a finish, sRGB, and a grain too fine to see. */
const film = /* glsl */`
uniform float uExposure;
vec3 film(vec3 c) {
  c *= uExposure;
  float peak = max(c.r, max(c.g, c.b));
  const float start = 0.76;
  const float room = 1.0 - start;
  if (peak > start) {
    float to = 1.0 - room * room / (peak + room - start);
    c *= to / peak;
    c = mix(c, vec3(to), 1.0 - 1.0 / (0.15 * (peak - to) + 1.0));
  }
  c = max(c, 0.0);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  return c + (grain - 0.5) / 255.0;
}
`

/** The colour of the sky and of the far ground in a direction. A rough surface sees it blurred. */
const sky = /* glsl */`
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uEarth;
vec3 skyAt(vec3 to, float rough) {
  float up = max(to.z, 0.0);
  vec3 above = mix(uHorizon, uZenith, 1.0 - pow(1.0 - up, 2.5));
  return mix(uEarth, above, smoothstep(-0.04 - rough, 0.04 + rough, to.z));
}
`

const light = /* glsl */`
#define SKY ${SKY}
uniform vec3 uSunTo;
uniform vec3 uSunColour;
uniform mat4 uSunMatrix;
/** Width of a texel of the sun map: on the map, in metres. */
uniform vec2 uSunTexel;
uniform sampler2DShadow uSunMap;
uniform vec4 uSkyBall[SKY];
uniform vec3 uSkyTo[SKY];
uniform vec3 uSkyRight[SKY];
uniform sampler2DShadow uSkyMap;
/** False while something moves, or in one of many pictures that are added up: a quarter of the work, more grain. */
uniform bool uFine;
uniform vec3 uSkyLight;
uniform vec3 uEarthLight;
uniform vec3 uInnerLight;

float sunSeen(vec3 p, vec3 n) {
  float lean = clamp(1.0 - dot(n, uSunTo), 0.0, 1.0);
  vec3 at = (uSunMatrix * vec4(p + n * uSunTexel.y * (1.0 + 2.0 * lean), 1.0)).xyz;
  if (any(lessThan(at.xy, vec2(0.0))) || any(greaterThan(at.xy, vec2(1.0)))) return 1.0;
  at.z = min(at.z, 1.0);
  float seen = 0.0;
  for (int i = 0; i < 16; i++) {
    vec2 step = vec2(float(i & 3), float(i >> 2)) - 1.5;
    seen += textureLod(uSunMap, vec3(at.xy + step * uSunTexel.x, at.z), 0.0);
  }
  return seen / 16.0;
}

/** Whether one direction of the sky is free, at a place of its own part of the map. */
float tileSeen(int i, vec2 at, float far) {
  if (any(lessThan(at, vec2(0.004))) || any(greaterThan(at, vec2(0.996)))) return 1.0;
  vec2 tile = vec2(float(i % ${SKY_ACROSS}), float(i / ${SKY_ACROSS}));
  return textureLod(uSkyMap, vec3((tile + at) / vec2(${SKY_ACROSS}.0, ${SKY_DOWN}.0), min(far, 1.0) - 0.0008), 0.0);
}

/** The share of the sky light that reaches a surface: 1 when nothing stands in the way. */
float skySeen(vec3 p, vec3 n) {
  p += n * 0.05;
  vec2 far = (p.xy - uSkyBall[0].xy) / uSkyBall[0].w;
  if (dot(far, far) > 12.0) return 1.0;
  float seen = 0.0;
  float whole = 0.0001;
  // Every lookup is moved a little, differently in each of sixteen pixels: the edges of so few lights melt together.
  ivec2 cell = ivec2(gl_FragCoord.xy) & 3;
  float dice = float(((cell.x ^ cell.y) & 1) * 8 + (cell.y & 1) * 4 + (((cell.x ^ cell.y) >> 1) & 1) * 2 + (cell.y >> 1)) / 16.0;
  int count = uFine ? 4 : 1;
  for (int i = 0; i < SKY; i++) {
    float facing = dot(n, uSkyTo[i]);
    if (facing <= 0.0) continue;
    vec3 q = (p - uSkyBall[i].xyz) / uSkyBall[i].w;
    vec3 at = vec3(dot(q, uSkyRight[i]), dot(q, cross(uSkyTo[i], uSkyRight[i])), -dot(q, uSkyTo[i])) * 0.5 + 0.5;
    float open = 0.0;
    for (int j = 0; j < count; j++) {
      float turn = 6.2831853 * (dice + float(i) * 0.618034 + float(j) * 0.381966);
      open += tileSeen(i, at.xy + vec2(cos(turn), sin(turn)) * 0.14 / uSkyBall[i].w * sqrt((float(j) + 0.5) / float(count)), at.z);
    }
    open /= float(count);
    seen += facing * open;
    whole += facing;
  }
  return seen / whole;
}

uniform sampler2D uCorners;
/** From a pixel of the picture to a place in the map of the corners. */
uniform vec4 uCornersAt;

/** The light that comes from everywhere, held back in corners. Pale surfaces pass it on, so they darken less. */
vec3 cornerLight(vec3 colour) {
  float a = texture2D(uCorners, gl_FragCoord.xy * uCornersAt.xy + uCornersAt.zw).r;
  return max(vec3(a), ((a * (2.0404 * colour - 0.3324) + (-4.7951 * colour + 0.6417)) * a + (2.7552 * colour + 0.6903)) * a);
}

/** \`g\` is the face, \`n\` the same with the relief of the finish, \`v\` goes to the eye. */
vec3 shade(vec3 colour, float rough, float metal, vec3 p, vec3 g, vec3 n, vec3 v, float open) {
  vec3 f0 = mix(vec3(0.04), colour, metal);
  vec3 body = colour * (1.0 - metal);
  float nv = max(dot(n, v), 0.001);
  vec3 corner = cornerLight(body);
  // Light that has met several walls still comes a little more from one side, so that two walls never look the same.
  float side = 0.9 + 0.1 * dot(n, vec3(0.5, -0.62, 0.6));
  vec3 result = body * corner * (
    uSkyLight * (0.5 + 0.5 * n.z) * open
    + uEarthLight * (0.5 - 0.5 * n.z) * (0.35 + 0.65 * open)
    + uInnerLight * side * (1.0 - 0.75 * open));

  vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  vec2 k = vec2(-1.04, 1.04) * a + r.zw;
  result += skyAt(reflect(-v, n), rough) * (f0 * k.x + k.y) * (0.12 + 0.88 * open) * corner.g;

  float nl = dot(n, uSunTo);
  if (nl > 0.0 && dot(g, uSunTo) > 0.0 && uSunColour.r > 0.0) {
    vec3 h = normalize(v + uSunTo);
    float nh = max(dot(n, h), 0.0);
    float a2 = max(rough * rough * rough * rough, 0.0004);
    float d = a2 / pow(nh * nh * (a2 - 1.0) + 1.0, 2.0);
    float s = 0.5 / mix(2.0 * nl * nv, nl + nv, rough * rough);
    vec3 f = f0 + (1.0 - f0) * pow(1.0 - max(dot(v, h), 0.0), 5.0);
    result += (body + min(d * s, 60.0) * f) * uSunColour * nl * sunSeen(p, g);
  }
  return result;
}
`

/** For what stands around the building, which has programs of its own. */
export const chunks = { film, sky, light }

const piece = /* glsl */`
attribute vec4 paint;
uniform highp sampler2D uLooks;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vAt;
flat varying vec4 vLook;
flat varying vec3 vPaint;

void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vNormal = normal;
  vLook = texelFetch(uLooks, ivec2(int(paint.a * 255.0 + 0.5), 0), 0);
  vPaint = mix(paint.rgb / 12.92, pow((paint.rgb + 0.055) / 1.055, vec3(2.4)), step(0.04045, paint.rgb));
  vec3 n = normalize(normal);
  vec3 across = abs(n.z) > 0.999 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(-n.y, n.x, 0.0));
  vAt = vec2(dot(position, across), dot(position, cross(n, across))) * vLook.x;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`

const pieceIn = /* glsl */`
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vAt;
flat varying vec4 vLook;
flat varying vec3 vPaint;
${cut}
`

/** Marks what waits for an answer. Stripes in space, so that they hold still when the camera moves. */
const hatch = /* glsl */`
uniform vec3 uIncomplete;
float hatchAt(vec3 p) {
  float at = (p.x + p.y + p.z) * 5.0;
  float wide = max(fwidth(at), 0.0001);
  float wave = abs(fract(at) - 0.5) * 2.0;
  return mix(smoothstep(0.5 - wide, 0.5 + wide, wave), 0.5, smoothstep(0.4, 1.0, wide));
}
`

export const solid = {
  vertex: piece,
  fragment: /* glsl */`
${pieceIn}${film}${sky}${light}${hatch}
uniform highp sampler2DArray uColours;
uniform highp sampler2DArray uNormals;
uniform float uMuted;
uniform vec3 uMutedColour;

void main() {
  HIDE_CUT
  vec3 g = normalize(vNormal);
  vec3 n = g;
  vec3 colour = vPaint;
  vec2 dx = dFdx(vAt);
  vec2 dy = dFdy(vAt);
  if (vLook.y > -0.5) {
    vec3 at = vec3(vAt, vLook.y);
    colour = textureGrad(uColours, at, dx, dy).rgb;
    vec3 relief = textureGrad(uNormals, at, dx, dy).xyz * 2.0 - 1.0;
    vec3 across = abs(g.z) > 0.999 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(-g.y, g.x, 0.0));
    n = normalize(mix(across * relief.x + cross(g, across) * relief.y + g * relief.z, g, uMuted));
  }
  if (vLook.y < -1.5) colour = mix(vec3(0.82), uIncomplete, hatchAt(vWorld));
  colour = mix(colour, uMutedColour, uMuted);
  vec3 v = normalize(cameraPosition - vWorld);
  if (!gl_FrontFacing) { g = -g; n = -n; }
  gl_FragColor = vec4(film(shade(colour, mix(vLook.z, 0.9, uMuted), vLook.w * (1.0 - uMuted), vWorld, g, n, v, skySeen(vWorld, g))), kept);
}
`,
}

/** Clear in front of the eye, a mirror of the sky when seen at an angle. */
export const glass = {
  vertex: piece,
  fragment: /* glsl */`
${pieceIn}${film}${sky}${light}${hatch}
uniform float uMuted;

void main() {
  HIDE_CUT
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  vec3 v = normalize(cameraPosition - vWorld);
  if (vLook.y < -1.5) {
    float line = hatchAt(vWorld);
    gl_FragColor = vec4(film(uIncomplete), 1.0) * mix(0.16, 0.85, line) * kept;
    return;
  }
  float open = skySeen(vWorld, n);
  float bend = 0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  bend = 2.0 * bend / (1.0 + bend);
  vec3 mirror = skyAt(reflect(-v, n), 0.02) * (0.15 + 0.85 * min(open * 1.6, 1.0));
  vec3 h = normalize(v + uSunTo);
  float glint = pow(max(dot(n, h), 0.0), 900.0);
  if (glint > 0.001) mirror += uSunColour * glint * 30.0 * sunSeen(vWorld, n);
  // From a room the daylight behind is much stronger than anything the pane sends back.
  float body = mix(0.03, 0.2, smoothstep(0.05, 0.5, open));
  bend *= mix(0.45, 1.0, smoothstep(0.05, 0.5, open));
  vec3 tint = vPaint * (uSkyLight * open * 0.5 + uInnerLight) * 0.5;
  float cover = mix(body, 1.0, bend) * (1.0 - 0.5 * uMuted);
  gl_FragColor = vec4(film((tint * body * (1.0 - bend) + mirror * bend) / mix(body, 1.0, bend)), 1.0) * cover * kept;
}
`,
}

export const ground = {
  vertex: /* glsl */`
varying vec3 vWorld;
varying vec3 vNormal;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vNormal = normal;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`,
  fragment: /* glsl */`
varying vec3 vWorld;
varying vec3 vNormal;
${cut}${film}${sky}${light}
uniform vec3 uGroundColour;
uniform vec3 uSoilColour;
/** Where the ground starts to melt into the horizon, and where it is gone. */
uniform vec2 uGroundEnd;

void main() {
  HIDE_CUT
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vWorld);
  float away = smoothstep(uGroundEnd.x, uGroundEnd.y, distance(vWorld.xy, uSkyBall[0].xy));
  // Where it was dug upright, the earth itself is seen.
  vec3 colour = mix(uSoilColour, uGroundColour, smoothstep(0.1, 0.3, n.z));
  vec3 near = shade(colour, 0.95, 0.0, vWorld, n, n, v, skySeen(vWorld, n));
  gl_FragColor = vec4(film(mix(near, uHorizon, away)), kept);
}
`,
}

/** The cut face of the earth: one tone, which melts away at both ends like the ground over it. */
export const soil = {
  vertex: ground.vertex,
  fragment: /* glsl */`
varying vec3 vWorld;
${film}
uniform vec3 uTone;
uniform vec3 uHorizon;
uniform vec4 uSkyBall[${SKY}];
uniform vec2 uGroundEnd;
void main() {
  gl_FragColor = vec4(mix(uTone, film(uHorizon), smoothstep(uGroundEnd.x, uGroundEnd.y, distance(vWorld.xy, uSkyBall[0].xy))), 1.0);
}
`,
}

export const backdrop = {
  vertex: /* glsl */`
varying vec3 vTo;
void main() {
  // A sheet over the whole picture, as far as it reaches. A box around the eye has corners level with it, whose depth is lost.
  gl_Position = vec4(position.xy, 0.99999, 1.0);
  vec2 slope = (position.xy + projectionMatrix[2].xy) / vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
  vTo = vec3(slope, -1.0) * mat3(viewMatrix);
}
`,
  fragment: /* glsl */`
varying vec3 vTo;
${film}${sky}
uniform vec3 uSunTo;
uniform vec3 uSunColour;
void main() {
  vec3 to = normalize(vTo);
  vec3 colour = skyAt(vec3(to.xy, max(to.z, 0.0)), 0.0);
  colour = mix(uHorizon, colour, smoothstep(0.0, 0.05, to.z));
  float near = max(dot(to, uSunTo), 0.0);
  colour += uSunColour * (0.05 * pow(near, 12.0) + 0.12 * pow(near, 180.0)) * step(0.0, uSunTo.z);
  gl_FragColor = vec4(film(colour), 1.0);
}
`,
}

/** Lines are thin rectangles, so that they have the same width on every screen and in a large image. */
export const line = {
  vertex: /* glsl */`
attribute vec3 from;
attribute vec3 to;
/** One CSS pixel in the units of the picture, which is 2 wide and 2 high. */
uniform vec2 uPixel;
uniform float uWidth;
/** How much nearer to the eye than the faces that the line borders, as a part of the distance. */
uniform float uNearer;
varying vec3 vWorld;

/** The part of the line that is kept, from 0 to 1. */
vec2 part;
/** Leaves out what lies on the negative side of a limit, given how far both ends are from it. */
void trim(float a, float b) {
  if (a < 0.0 && b < 0.0) part = vec2(1.0, 0.0);
  else if (a < 0.0) part.x = max(part.x, a / (a - b));
  else if (b < 0.0) part.y = min(part.y, a / (a - b));
}

void main() {
  vec4 p = modelMatrix * vec4(from, 1.0);
  vec4 q = modelMatrix * vec4(to, 1.0);
  vec4 a = projectionMatrix * vec4((viewMatrix * p).xyz * (1.0 - uNearer), 1.0);
  vec4 b = projectionMatrix * vec4((viewMatrix * q).xyz * (1.0 - uNearer), 1.0);
  // Only the part near the picture is kept. A line that begins behind the eye would be so long that its depth is lost.
  part = vec2(0.0, 1.0);
  trim(a.w - 0.02, b.w - 0.02);
  trim(1.1 * a.w + a.x, 1.1 * b.w + b.x);
  trim(1.1 * a.w - a.x, 1.1 * b.w - b.x);
  trim(1.1 * a.w + a.y, 1.1 * b.w + b.y);
  trim(1.1 * a.w - a.y, 1.1 * b.w - b.y);
  if (part.x >= part.y) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vWorld = mix(p, q, mix(part.x, part.y, position.x)).xyz;
  vec4 whole = b - a;
  b = a + whole * part.y;
  a += whole * part.x;
  vec2 way = (b.xy / b.w - a.xy / a.w) / uPixel;
  way = length(way) > 0.0001 ? normalize(way) : vec2(1.0, 0.0);
  gl_Position = mix(a, b, position.x);
  gl_Position.xy += vec2(-way.y, way.x) * position.y * uWidth * uPixel * gl_Position.w;
}
`,
  fragment: /* glsl */`
varying vec3 vWorld;
${cut}
uniform vec4 uLine;
void main() {
  HIDE_CUT
  gl_FragColor = vec4(uLine.rgb, 1.0) * uLine.a * kept;
}
`,
}

/** Writes no colour: only how far things are, or how many surfaces lie in front. */
export const shape = {
  vertex: /* glsl */`
varying vec3 vMiddle;
centroid varying vec3 vInside;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vMiddle = vInside = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`,
  fragment: /* glsl */`
/** In the middle of the pixel, and where the face covers it. */
varying vec3 vMiddle;
centroid varying vec3 vInside;
vec3 vWorld;
${cut}
uniform vec4 uTone;
void main() {
  // A face seen from its edge goes metres away within one pixel, and would leave a hair beyond the cut.
  bool isEdgeOn = distance(vMiddle, vInside) > 4.0 * min(length(dFdx(vMiddle)), length(dFdy(vMiddle)));
  vWorld = isEdgeOn ? vInside : vMiddle;
  HIDE_CUT
  gl_FragColor = uTone * vec4(1.0, 1.0, 1.0, kept);
}
`,
}

export const label = {
  vertex: /* glsl */`
attribute vec3 at;
attribute vec4 place;
attribute vec2 size;
attribute float shown;
uniform vec2 uPixel;
varying vec2 vAt;
varying float vShown;
void main() {
  vAt = place.xy + (position.xy + 0.5) * place.zw;
  vShown = shown;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  gl_Position.xy += position.xy * size * uPixel * gl_Position.w;
  gl_Position.z = -gl_Position.w;
}
`,
  fragment: /* glsl */`
uniform sampler2D uAtlas;
varying vec2 vAt;
varying float vShown;
void main() {
  gl_FragColor = texture2D(uAtlas, vAt) * vShown;
}
`,
}

/** Copies a picture, multiplied: used to add up the samples of a soft image. */
export const copy = {
  vertex: /* glsl */`
varying vec2 vAt;
void main() {
  vAt = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`,
  fragment: /* glsl */`
uniform sampler2D uPicture;
uniform sampler2D uBefore;
uniform vec2 uShare;
varying vec2 vAt;
void main() {
  gl_FragColor = texture2D(uPicture, vAt) * uShare.x + texture2D(uBefore, vAt) * uShare.y;
}
`,
}

/** Finds corners in the depth of the picture. After McGuire, Mara and Luebke, "Scalable Ambient Obscurance". */
const measuredDepth = /* glsl */`
uniform sampler2D uDepth;
uniform vec2 uSize;
uniform mat4 uFromScreen;
vec3 spotAt(vec2 pixel) {
  vec2 at = pixel / uSize;
  vec4 spot = uFromScreen * vec4(vec3(at, texture2D(uDepth, at).r) * 2.0 - 1.0, 1.0);
  return spot.xyz / spot.w;
}
`

export const corners = {
  vertex: /* glsl */`
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`,
  find: /* glsl */`
${measuredDepth}
uniform float uTurn;
uniform float uReach;
const float REACH = 1.1;
const float COUNT = 14.0;
void main() {
  vec2 pixel = gl_FragCoord.xy;
  vec3 here = spotAt(pixel);
  gl_FragColor = vec4(1.0);
  if (here.z < -400.0) return;
  vec3 left = here - spotAt(pixel - vec2(1.0, 0.0));
  vec3 right = spotAt(pixel + vec2(1.0, 0.0)) - here;
  vec3 low = here - spotAt(pixel - vec2(0.0, 1.0));
  vec3 high = spotAt(pixel + vec2(0.0, 1.0)) - here;
  vec3 n = normalize(cross(abs(left.z) < abs(right.z) ? left : right, abs(low.z) < abs(high.z) ? low : high));
  float reach = REACH * uReach / -here.z;
  if (reach < 1.5) return;
  reach = min(reach, uSize.y * 0.4);
  float world = reach * -here.z / uReach;
  // Sixteen different turns in a square of four pixels: the next step averages exactly these.
  vec2 cell = floor(mod(pixel, 4.0));
  float turn = 6.2831853 * (fract((cell.x + cell.y * 4.0) * 0.618034 + uTurn));
  float sum = 0.0;
  for (float i = 0.5; i < COUNT; i += 1.0) {
    float part = i / COUNT;
    float angle = part * 5.0 * 6.2831853 + turn;
    vec3 way = spotAt(floor(pixel + vec2(cos(angle), sin(angle)) * reach * part) + 0.5) - here;
    float far = dot(way, way);
    float up = dot(way, n) - 0.004 + here.z * 0.0009;
    float near = max(world * world - far, 0.0) / (world * world);
    sum += near * near * max(up, 0.0) / (sqrt(far) + 0.03);
  }
  gl_FragColor = vec4(clamp(1.0 - sum * 4.2 / COUNT, 0.0, 1.0));
}
`,
  soften: /* glsl */`
${measuredDepth}
uniform sampler2D uRough;
void main() {
  float here = spotAt(gl_FragCoord.xy).z;
  float sum = 0.0;
  float whole = 0.0;
  for (int i = 0; i < 16; i++) {
    vec2 pixel = gl_FragCoord.xy + vec2(float(i & 3), float(i >> 2)) - 1.5 + vec2(-0.5, -0.5);
    float weight = max(0.0, 1.0 - abs(spotAt(pixel).z - here) * 6.0 / (0.3 - here * 0.05)) + 0.0001;
    sum += texture2D(uRough, pixel / uSize).r * weight;
    whole += weight;
  }
  gl_FragColor = vec4(sum / whole);
}
`,
}
