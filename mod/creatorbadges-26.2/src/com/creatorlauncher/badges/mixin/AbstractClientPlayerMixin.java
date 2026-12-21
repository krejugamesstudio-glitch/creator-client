package com.creatorlauncher.badges.mixin;

import com.creatorlauncher.badges.Midas;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.world.entity.player.PlayerSkin;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Players wearing the Midas statrack get their skin swapped for the gilded copy (for everyone with Creator Client). */
@Mixin(AbstractClientPlayer.class)
public abstract class AbstractClientPlayerMixin {
   @Inject(method = "getSkin", at = @At("RETURN"), cancellable = true)
   private void creatorbadges$midas(CallbackInfoReturnable<PlayerSkin> cir) {
      PlayerSkin gold = Midas.apply((AbstractClientPlayer)(Object)this, cir.getReturnValue());
      if (gold != cir.getReturnValue()) {
         cir.setReturnValue(gold);
         return;
      }

      // or the Glitch statrack (a player wears one statrack at a time)
      PlayerSkin glitch = com.creatorlauncher.badges.Glitch.apply((AbstractClientPlayer)(Object)this, cir.getReturnValue());
      if (glitch != cir.getReturnValue()) {
         cir.setReturnValue(glitch);
      }
   }
}
