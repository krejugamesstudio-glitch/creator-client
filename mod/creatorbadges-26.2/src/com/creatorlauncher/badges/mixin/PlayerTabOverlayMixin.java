package com.creatorlauncher.badges.mixin;

import com.creatorlauncher.badges.BadgeList;
import net.minecraft.client.gui.components.PlayerTabOverlay;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin({PlayerTabOverlay.class})
public abstract class PlayerTabOverlayMixin {
   @Inject(
      method = {"getNameForDisplay"},
      at = {@At("RETURN")},
      cancellable = true
   )
   private void creatorbadges$addBadge(PlayerInfo entry, CallbackInfoReturnable<Component> cir) {
      if (BadgeList.has(entry.getProfile().id())) {
         cir.setReturnValue(BadgeList.withBadge(entry.getProfile().id(), (Component)cir.getReturnValue()));
      }
   }
}
