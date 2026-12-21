package com.creatorlauncher.badges.mixin;

import com.creatorlauncher.badges.MidasRender;
import net.minecraft.client.renderer.entity.LivingEntityRenderer;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.client.renderer.entity.state.LivingEntityRenderState;
import net.minecraft.client.renderer.rendertype.RenderType;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Players with a gilded (Midas) skin are drawn with the metal shader; every other model stays vanilla. */
@Mixin(LivingEntityRenderer.class)
public abstract class LivingEntityRendererMixin {
   @SuppressWarnings({"unchecked", "rawtypes"})
   @Inject(method = "getRenderType", at = @At("RETURN"), cancellable = true)
   private void creatorbadges$midasMetal(LivingEntityRenderState state, boolean bodyVisible, boolean translucent, boolean glowing,
      CallbackInfoReturnable<RenderType> cir) {
      if (cir.getReturnValue() != null && !translucent && state instanceof AvatarRenderState) {
         net.minecraft.resources.Identifier tex = ((LivingEntityRenderer)(Object)this).getTextureLocation(state);
         RenderType metal = MidasRender.typeFor(tex);
         if (metal == null) {
            metal = com.creatorlauncher.badges.GlitchRender.typeFor(tex);
         }

         if (metal != null) {
            cir.setReturnValue(metal);
         }
      }
   }
}
