package com.creatorlauncher.badges;

import com.creatorlauncher.badges.mixin.RenderTypeAccessor;
import com.mojang.blaze3d.pipeline.BindGroupLayout;
import com.mojang.blaze3d.pipeline.RenderPipeline;
import com.mojang.blaze3d.vertex.VertexFormat;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.client.renderer.rendertype.RenderSetup;
import net.minecraft.client.renderer.rendertype.RenderType;
import net.minecraft.resources.Identifier;

/**
 * The Glitch statrack look: a copy of Minecraft's translucent entity pipeline that uses our shader
 * (shaders/core/glitch). Only marked skins (textures creatorbadges:glitch/...) are drawn with it.
 */
public final class GlitchRender {
   private static RenderPipeline pipeline;
   private static final Map<Identifier, RenderType> TYPES = new ConcurrentHashMap<>();
   private static boolean failed;

   private GlitchRender() {
   }

   public static boolean isGlitch(Identifier tex) {
      return tex != null && "creatorbadges".equals(tex.getNamespace()) && tex.getPath().startsWith("glitch/");
   }

   private static RenderPipeline pipeline() {
      if (pipeline == null) {
         RenderPipeline base = RenderPipelines.ENTITY_TRANSLUCENT;
         RenderPipeline.Builder b = RenderPipeline.builder()
            .withLocation(Identifier.fromNamespaceAndPath("creatorbadges", "pipeline/glitch"))
            .withVertexShader(Identifier.fromNamespaceAndPath("creatorbadges", "core/glitch"))
            .withFragmentShader(Identifier.fromNamespaceAndPath("creatorbadges", "core/glitch"))
            .withCull(base.isCull())
            .withPolygonMode(base.getPolygonMode())
            .withColorTargetState(base.getColorTargetState())
            .withDepthStencilState(base.getDepthStencilState())
            .withPrimitiveTopology(base.getPrimitiveTopology());
         for (Map.Entry<String, String> d : base.getShaderDefines().values().entrySet()) {
            try {
               b.withShaderDefine(d.getKey(), Integer.parseInt(d.getValue()));
            } catch (NumberFormatException e) {
               b.withShaderDefine(d.getKey(), Float.parseFloat(d.getValue()));
            }
         }

         for (String flag : base.getShaderDefines().flags()) {
            b.withShaderDefine(flag);
         }

         for (BindGroupLayout layout : base.getBindGroupLayouts()) {
            b.withBindGroupLayout(layout);
         }

         VertexFormat[] formats = base.getVertexFormatBindings();
         for (int i = 0; i < formats.length; i++) {
            if (formats[i] != null) {
               b.withVertexBinding(i, formats[i]);
            }
         }

         pipeline = b.build();
      }

      return pipeline;
   }

   /** The render type for a Glitch skin, or null to keep Minecraft's own (also if anything went wrong once). */
   public static RenderType typeFor(Identifier tex) {
      if (failed || !isGlitch(tex)) {
         return null;
      }

      try {
         return TYPES.computeIfAbsent(tex, t -> RenderTypeAccessor.creatorbadges$create(
            "creatorbadges_glitch",
            RenderSetup.builder(pipeline())
               .withTexture("Sampler0", t)
               .useLightmap()
               .useOverlay()
               .affectsCrumbling()
               .sortOnUpload()
               .setOutline(RenderSetup.OutlineProperty.AFFECTS_OUTLINE)
               .createRenderSetup()
         ));
      } catch (Throwable e) {
         failed = true;
         CreatorBadges.LOGGER.warn("Glitch shader is off: {}", e.toString());
         return null;
      }
   }
}
