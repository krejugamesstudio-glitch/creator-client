package com.creatorlauncher.badges.mixin;

import com.creatorlauncher.badges.Borderless;
import com.mojang.blaze3d.platform.Window;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin({Window.class})
public abstract class WindowMixin {
   @Redirect(
      method = {"setMode"},
      require = 0,
      at = {@At(
         value = "INVOKE",
         target = "Lorg/lwjgl/glfw/GLFW;glfwSetWindowMonitor(JJIIIII)V",
         remap = false
      )}
   )
   private void creatorbadges$borderless(long window, long monitor, int x, int y, int w, int h, int refresh) {
      Borderless.setWindowMonitor(window, monitor, x, y, w, h, refresh);
   }

   @Inject(
      method = {"<init>"},
      at = {@At("TAIL")},
      require = 0
   )
   private void creatorbadges$startBorderless(CallbackInfo ci) {
      Borderless.afterCreate(((Window) (Object) this).handle());
   }
}
