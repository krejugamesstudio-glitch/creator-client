#version 330

// Creator Client - Glitch statrack: Minecraft's entity shader plus a broken-signal look that grows with kills.
// Skin pixel (1,1) (used by no model face) holds how far the statrack is (red, 0..1) and a per-player number (green).
// Rows of pixels jump sideways, single pixels turn into noise, scan lines run down, now and then the face shows a
// blue screen or a warning sign, and at the top stage the player blinks out for a moment. Only players wearing
// Glitch use this program.

#moj_import <minecraft:fog.glsl>
#moj_import <minecraft:dynamictransforms.glsl>
#moj_import <minecraft:globals.glsl>

uniform sampler2D Sampler0;

in float sphericalVertexDistance;
in float cylindricalVertexDistance;
#ifdef PER_FACE_LIGHTING
in vec4 vertexPerFaceColorBack;
in vec4 vertexPerFaceColorFront;
#else
in vec4 vertexColor;
#endif
#ifndef EMISSIVE
in vec4 lightMapColor;
#endif
#ifndef NO_OVERLAY
in vec4 overlayColor;
#endif
in vec2 texCoord0;

out vec4 fragColor;

// the warning sign (27x26 pixels, from the picture you sent): 0 = empty, n = colour n-1
const vec3 WARN_PAL[6] = vec3[](vec3(0.125, 0.094, 0.125), vec3(0.973, 0.973, 0.784), vec3(0.941, 0.878, 0.125), vec3(0.910, 0.722, 0.157), vec3(0.314, 0.314, 0.314), vec3(0.753, 0.565, 0.094));
const int WARN[702] = int[](0,0,0,0,0,0,0,0,0,0,0,0,1,1,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,2,3,4,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,3,3,3,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,2,3,3,3,4,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,3,3,3,3,3,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,2,3,3,3,3,3,4,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,3,3,3,3,3,3,3,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,2,3,3,3,3,3,3,3,4,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,3,3,3,3,3,3,3,3,3,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,2,3,3,3,5,1,1,3,3,3,4,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,3,3,3,3,5,1,1,3,3,3,3,1,0,0,0,0,0,0,0,0,0,0,0,0,0,1,2,3,3,3,3,1,1,1,3,3,3,3,4,1,0,0,0,0,0,0,0,0,0,0,0,0,1,3,3,3,3,3,5,1,1,3,3,3,3,4,1,0,0,0,0,0,0,0,0,0,0,0,1,2,3,3,3,3,3,1,1,1,3,3,3,3,4,4,1,0,0,0,0,0,0,0,0,0,0,1,3,3,2,2,3,3,5,1,1,3,3,3,3,4,4,1,0,0,0,0,0,0,0,0,0,1,2,3,3,2,2,3,3,5,1,1,3,3,3,4,4,4,4,1,0,0,0,0,0,0,0,0,1,3,3,3,2,2,3,3,5,1,1,3,3,3,4,4,4,4,1,0,0,0,0,0,0,0,1,2,3,3,3,3,3,3,3,3,3,3,3,3,3,4,4,4,4,4,1,0,0,0,0,0,0,1,3,3,3,3,2,2,3,3,3,3,3,3,3,3,4,4,4,4,4,1,0,0,0,0,0,1,2,3,3,3,3,3,3,3,3,5,1,1,3,3,4,4,4,4,4,4,4,1,0,0,0,0,1,3,3,3,3,3,3,3,3,3,5,1,1,3,4,4,4,4,4,6,6,4,1,0,0,0,1,2,3,3,3,3,3,3,3,3,4,5,1,1,4,4,4,4,4,6,6,6,4,4,1,0,0,1,3,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,6,6,6,6,4,4,1,0,1,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,1,1,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1);

float ghash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float ghash1(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }
bool inRect(vec2 p, float x, float y, float w, float h) { return p.x >= x && p.x < x + w && p.y >= y && p.y < y + h; }

// the face pictures, 32x32 over the 8x8 face: 0 = blue screen with a sad face, 1 = the warning sign
vec4 facePicture(int which, vec2 p) {
    if (which == 0) {
        bool white = inRect(p, 6.0, 8.0, 3.0, 3.0) || inRect(p, 6.0, 17.0, 3.0, 3.0)
            || inRect(p, 16.0, 6.0, 2.0, 2.0) || inRect(p, 14.0, 8.0, 2.0, 4.0) || inRect(p, 13.0, 12.0, 2.0, 6.0)
            || inRect(p, 14.0, 18.0, 2.0, 4.0) || inRect(p, 16.0, 22.0, 2.0, 2.0)
            || inRect(p, 6.0, 26.0, 18.0, 1.0) || inRect(p, 6.0, 28.0, 12.0, 1.0);
        return vec4(white ? vec3(1.0) : vec3(0.04, 0.31, 0.84), 1.0);
    }
    vec2 q = p - vec2(2.0, 3.0);
    if (q.x < 0.0 || q.y < 0.0 || q.x >= 27.0 || q.y >= 26.0) return vec4(0.0);
    int i = WARN[int(q.y) * 27 + int(q.x)];
    return i == 0 ? vec4(0.0) : vec4(WARN_PAL[i - 1], 1.0);
}

void main() {
    vec4 mark = texelFetch(Sampler0, ivec2(1, 1), 0);
    float prog = mark.r;
    float seed = floor(mark.g * 255.0 + 0.5);
    float t = GameTime * 1200.0;                     // seconds (GameTime grows by 1/1200 a second)
    float slot = floor(t * 1.25);
    float burst = ghash1(slot + seed * 3.7) < 0.14 + 0.3 * prog ? 0.55 + 0.45 * ghash1(slot + 0.5 + seed) : 0.0;
    float level = max(0.0, (prog - 0.55) / 0.45) * 0.3;
    float g = clamp(burst * (0.5 + 0.5 * prog) + level, 0.0, 1.0) * step(0.004, prog);

    // at the top stage the player blinks out for a moment
    if (prog > 0.8 && ghash1(floor(t * 3.0) * 1.91 + seed) < 0.015 * prog) discard;

    vec2 tp = texCoord0 * 64.0;                      // skin pixel coordinates (y down)
    bool picture = false;
    vec4 color;
    // a face picture now and then (more often at higher stages)
    float os = floor(t / 3.2);
    float since = t - os * 3.2;
    float start = ghash1(os + 0.3 + seed) * 1.8;
    bool show = prog > 0.02 && ghash1(os + 4.77 + seed) < 0.2 + 0.45 * prog && since > start && since < start + 1.3 && ghash1(floor(t * 5.0) + 0.4 + seed) > 0.15;
    bool innerFace = tp.x >= 8.0 && tp.x < 16.0 && tp.y >= 8.0 && tp.y < 16.0;
    bool outerFace = tp.x >= 40.0 && tp.x < 48.0 && tp.y >= 8.0 && tp.y < 16.0;
    if (show && (innerFace || outerFace)) {
        vec2 l = (tp - vec2(innerFace ? 8.0 : 40.0, 8.0)) * 4.0;   // 0..32
        float orow = floor(l.y / 3.0), oslot = floor(t * 4.0);
        float tear = ghash(vec2(orow, oslot + 5.0));
        float torn = step(ghash(vec2(oslot, 2.0 + seed)), 0.45);
        if (tear < 0.14 * torn) l.x += floor((ghash(vec2(orow, oslot + 11.0)) - 0.5) * 6.0) * 2.0;
        vec4 pic = (l.x >= 0.0 && l.x < 32.0) ? facePicture(ghash1(os + 4.9 + seed) < 0.6 ? 0 : 1, floor(l)) : vec4(0.0);
        if (pic.a > 0.5) {
            if (tear > 0.95 && torn > 0.5) pic.rgb = pic.rgb * vec3(0.4, 1.0, 1.0) + vec3(0.0, 0.15, 0.2);
            else if (tear > 0.91 && torn > 0.5) pic.rgb = pic.rgb * vec3(1.0, 0.35, 1.0) + vec3(0.2, 0.0, 0.15);
            color = pic;
            picture = true;
        }
    }

    if (!picture) {
        vec2 uv = texCoord0;
        float row = floor(tp.y);
        float pslot = floor(t * 3.0) + seed;
        // rows of pixels jump sideways by one pixel
        float band = floor(row / (1.0 + floor(ghash(vec2(pslot, 3.0)) * 3.0)));
        if (ghash(vec2(band, pslot)) < g * 0.16) uv.x += (ghash(vec2(band, pslot + 7.0)) > 0.5 ? 1.0 : -1.0) / 64.0;
        color = texture(Sampler0, uv);
        // single pixels turn into noise colours (from stage II)
        vec2 cell = floor(uv * 64.0);
        if (ghash(cell + pslot * 1.37) < g * 0.022 * step(0.25, prog) && color.a > 0.1) {
            float k = ghash(cell + pslot * 2.11);
            color.rgb = k < 0.33 ? vec3(1.0, 0.1, 0.75) : k < 0.66 ? vec3(0.1, 0.95, 1.0) : (k < 0.85 ? vec3(1.0) : vec3(0.02));
        }
        // a few rows tinted magenta or cyan for a moment (split colour)
        float tint = ghash(vec2(row, pslot + 21.0));
        if (tint < g * 0.05) color.rgb *= vec3(1.0, 0.45, 1.0);
        else if (tint > 1.0 - g * 0.05) color.rgb *= vec3(0.45, 1.0, 1.0);
    }

#ifdef ALPHA_CUTOUT
    if (color.a < ALPHA_CUTOUT) {
        discard;
    }
#endif
#ifdef PER_FACE_LIGHTING
    vec4 faceVertexColor = gl_FrontFacing ? vertexPerFaceColorFront : vertexPerFaceColorBack;
#else
    vec4 faceVertexColor = vertexColor;
#endif
    vec4 lit = picture ? vec4(color.rgb, 1.0) * ColorModulator : color * faceVertexColor * ColorModulator;
    // scan lines running down (from stage III)
    float sl = mod(gl_FragCoord.y + t * 15.0, 6.0);
    lit.rgb *= 1.0 - (sl < 2.0 ? 0.13 * smoothstep(0.45, 1.0, prog) * (0.5 + 0.5 * g) : 0.0);
#ifndef NO_OVERLAY
    lit.rgb = mix(overlayColor.rgb, lit.rgb, overlayColor.a);
#endif
#ifndef EMISSIVE
    // the face picture glows (a screen), everything else takes the world's light
    if (!picture) lit.rgb *= lightMapColor.rgb;
    lit.a *= lightMapColor.a;
#endif
    fragColor = apply_fog(lit, sphericalVertexDistance, cylindricalVertexDistance, FogEnvironmentalStart, FogEnvironmentalEnd, FogRenderDistanceStart, FogRenderDistanceEnd, FogColor);
}
