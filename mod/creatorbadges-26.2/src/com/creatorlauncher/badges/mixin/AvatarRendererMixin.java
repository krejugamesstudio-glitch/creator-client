package com.creatorlauncher.badges.mixin;

import com.creatorlauncher.badges.NameTags;
import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.player.AvatarRenderer;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.client.renderer.state.level.CameraRenderState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Marks the name tags that belong to players (see NameTags). */
@Mixin(AvatarRenderer.class)
public abstract class AvatarRendererMixin {
   private static final String CREATORBADGES$NAME = "submitNameDisplay(Lnet/minecraft/client/renderer/entity/state/AvatarRenderState;"
      + "Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;"
      + "Lnet/minecraft/client/renderer/state/level/CameraRenderState;)V";

   @Inject(method = CREATORBADGES$NAME, at = @At("HEAD"))
   private void creatorbadges$nameStart(AvatarRenderState state, PoseStack pose, SubmitNodeCollector out, CameraRenderState camera, CallbackInfo ci) {
      NameTags.player = true;
   }

   @Inject(method = CREATORBADGES$NAME, at = @At("RETURN"))
   private void creatorbadges$nameEnd(AvatarRenderState state, PoseStack pose, SubmitNodeCollector out, CameraRenderState camera, CallbackInfo ci) {
      NameTags.player = false;
   }
}
