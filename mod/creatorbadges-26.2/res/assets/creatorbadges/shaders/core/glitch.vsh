#version 330

#if defined(PER_FACE_LIGHTING) || !defined(NO_CARDINAL_LIGHTING)
#moj_import <minecraft:light.glsl>
#endif
#moj_import <minecraft:fog.glsl>
#moj_import <minecraft:dynamictransforms.glsl>
#moj_import <minecraft:projection.glsl>
#moj_import <minecraft:sample_lightmap.glsl>
#moj_import <minecraft:globals.glsl>

in vec3 Position;
in vec4 Color;
in vec2 UV0;
in ivec2 UV1;
in ivec2 UV2;
in vec3 Normal;

uniform sampler2D Sampler0;

#ifndef NO_OVERLAY
uniform sampler2D Sampler1;
#endif

#ifndef EMISSIVE
uniform sampler2D Sampler2;
#endif

out float sphericalVertexDistance;
out float cylindricalVertexDistance;

#ifdef PER_FACE_LIGHTING
out vec4 vertexPerFaceColorBack;
out vec4 vertexPerFaceColorFront;
#else
out vec4 vertexColor;
#endif

#ifndef EMISSIVE
out vec4 lightMapColor;
#endif

#ifndef NO_OVERLAY
out vec4 overlayColor;
#endif

out vec2 texCoord0;

// Creator Client - Glitch statrack: now and then the whole model twitches sideways for a moment.
// How far the statrack is (0..1) and a per-player number sit in skin pixel (1,1), which no model face uses.
float ghash(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }

void main() {
    vec4 mark = texelFetch(Sampler0, ivec2(1, 1), 0);
    float prog = mark.r;
    float seed = floor(mark.g * 255.0 + 0.5);
    float t = GameTime * 1200.0;
    float slot = floor(t * 1.25);
    float burst = ghash(slot + seed * 3.7) < 0.14 + 0.3 * prog ? 1.0 : 0.0;
    float tick = floor(t * 3.0);
    float jump = (burst > 0.0 && ghash(tick * 3.1 + seed) < 0.22 + 0.12 * prog) ? (ghash(tick + seed * 1.3) - 0.5) * (0.06 + 0.04 * prog) : 0.0;
    vec4 viewP = ModelViewMat * vec4(Position, 1.0);
    viewP.x += jump * step(0.004, prog);
    gl_Position = ProjMat * viewP;

    sphericalVertexDistance = fog_spherical_distance(Position);
    cylindricalVertexDistance = fog_cylindrical_distance(Position);

#ifdef PER_FACE_LIGHTING
    vec2 light = minecraft_compute_light(Light0_Direction, Light1_Direction, Normal);
    vertexPerFaceColorBack = minecraft_mix_light_separate(-light, Color);
    vertexPerFaceColorFront = minecraft_mix_light_separate(light, Color);
#elif defined(NO_CARDINAL_LIGHTING)
    vertexColor = Color;
#else
    vertexColor = minecraft_mix_light(Light0_Direction, Light1_Direction, Normal, Color);
#endif

#ifndef EMISSIVE
    lightMapColor = sample_lightmap(Sampler2, UV2);
#endif

#ifndef NO_OVERLAY
    overlayColor = texelFetch(Sampler1, UV1, 0);
#endif

    texCoord0 = UV0;

#ifdef APPLY_TEXTURE_MATRIX
    texCoord0 = (TextureMat * vec4(UV0, 0.0, 1.0)).xy;
#endif
}
