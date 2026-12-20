#version 330

// Creator Client - Midas statrack: the same as Minecraft's entity shader, plus a metal look on the gold pixels.
// The gold pixels are marked in the skin texture by an alpha of 250..254 (the amount of gold); everything else is
// drawn exactly like vanilla. Only players wearing Midas use this program, so it costs almost nothing.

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
in vec3 viewNormal;
in vec3 viewPos;

out vec4 fragColor;

void main() {
    vec4 color = texture(Sampler0, texCoord0);
    // 250..254 = gold (254 a little, 250 all); 255 and real transparency stay as they are
    float gold = (color.a > 0.975 && color.a < 0.9995) ? clamp((1.0 - color.a) * 51.0, 0.0, 1.0) : 0.0;
    if (gold > 0.0) {
        color.a = 1.0;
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
    vec4 lit = color * faceVertexColor * ColorModulator;
    float goldGlint = 0.0;
    if (gold > 0.0) {
        vec3 n = normalize(gl_FrontFacing ? viewNormal : -viewNormal);
        vec3 v = normalize(-viewPos);
        float ndv = clamp(dot(n, v), 0.0, 1.0);
        vec3 r = reflect(-v, n);
        // a simple studio around the metal: warm light from above, dark below, a bright band at eye height
        float sky = smoothstep(-0.6, 0.9, r.y);
        float band = exp(-pow((r.y - 0.25) * 4.0, 2.0));
        vec3 albedo = color.rgb;
        // the metal is never darker than the gold itself; the reflections only add light on top
        vec3 metal = albedo * (0.9 + 0.22 * sky + 0.2 * band);
        // a little more colour, so it reads as gold and not as brown or yellow paint
        float l = dot(metal, vec3(0.299, 0.587, 0.114));
        metal = max(mix(vec3(l), metal, 1.06), vec3(0.0));
        // the edges catch the light (Fresnel)
        metal += vec3(0.95, 0.62, 0.2) * pow(1.0 - ndv, 3.0) * 0.28;
        // a shine running over the skin about every 2.5 s (GameTime grows by 1/1200 a second)
        float phase = fract((texCoord0.x * 1.3 + texCoord0.y) * 0.9 - GameTime * 480.0);
        float glint = smoothstep(0.0, 0.035, phase) * (1.0 - smoothstep(0.035, 0.11, phase));
        metal += vec3(1.0, 0.8, 0.42) * glint * 0.4;
        goldGlint = glint;
        // keep some of Minecraft's light from the sides, and never go white
        metal *= mix(vec3(1.0), faceVertexColor.rgb, 0.4);
        metal = min(metal, vec3(1.0, 0.84, 0.5));
        lit.rgb = mix(lit.rgb, metal * ColorModulator.rgb, gold);
    }
#ifndef NO_OVERLAY
    lit.rgb = mix(overlayColor.rgb, lit.rgb, overlayColor.a);
#endif
#ifndef EMISSIVE
    // gold keeps its warm colour in the dark: only the brightness of the (bluish) night light is used on it,
    // and the passing shine stays faintly visible
    float lightLum = dot(lightMapColor.rgb, vec3(0.299, 0.587, 0.114));
    vec3 litGold = lit.rgb * max(lightLum, 0.0) + lit.rgb * goldGlint * 0.22;
    lit.rgb = mix(lit.rgb * lightMapColor.rgb, litGold, gold);
    lit.a *= lightMapColor.a;
#endif
    fragColor = apply_fog(lit, sphericalVertexDistance, cylindricalVertexDistance, FogEnvironmentalStart, FogEnvironmentalEnd, FogRenderDistanceStart, FogRenderDistanceEnd, FogColor);
}
