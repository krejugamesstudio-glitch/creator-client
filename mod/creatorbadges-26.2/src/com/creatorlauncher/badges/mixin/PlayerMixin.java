package com.creatorlauncher.badges.mixin;

import com.creatorlauncher.badges.BadgeList;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.network.chat.Component;
import net.minecraft.world.entity.player.Player;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin({Player.class})
public abstract class PlayerMixin {
   @Inject(
      method = {"getDisplayName"},
      at = {@At("RETURN")},
      cancellable = true
   )
   private void creatorbadges$addBadge(CallbackInfoReturnable<Component> cir) {
      if ((Object) this instanceof AbstractClientPlayer player) {
         if (BadgeList.has(player.getUUID())) {
            cir.setReturnValue(BadgeList.withBadge(player.getUUID(), (Component)cir.getReturnValue()));
         }
      }
   }
}
