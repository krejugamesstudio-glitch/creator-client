package com.creatorlauncher.badges.mixin;

import com.creatorlauncher.badges.NameTags;
import net.minecraft.client.renderer.SubmitNodeCollection;
import net.minecraft.client.renderer.state.OptionsRenderState;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyVariable;
import org.spongepowered.asm.mixin.injection.Redirect;

/** Player name tags: a light text shadow instead of the dark box. */
@Mixin(SubmitNodeCollection.class)
public abstract class SubmitNodeCollectionMixin {
   @ModifyVariable(method = "submitNameTag", at = @At("HEAD"), argsOnly = true)
   private Component creatorbadges$shadow(Component text) {
      return NameTags.player && text != null ? NameTags.shadowed(text) : text;
   }

   @Redirect(method = "submitNameTag",
      at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/state/OptionsRenderState;getBackgroundOpacity(F)F"))
   private float creatorbadges$noBox(OptionsRenderState options, float normal) {
      return NameTags.player ? 0.0F : options.getBackgroundOpacity(normal);
   }
}
