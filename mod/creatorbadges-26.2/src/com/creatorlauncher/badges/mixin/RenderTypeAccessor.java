package com.creatorlauncher.badges.mixin;

import net.minecraft.client.renderer.rendertype.RenderSetup;
import net.minecraft.client.renderer.rendertype.RenderType;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Invoker;

/** Lets the mod make its own render type (RenderType.create is not public). */
@Mixin(RenderType.class)
public interface RenderTypeAccessor {
   @Invoker("create")
   static RenderType creatorbadges$create(String name, RenderSetup setup) {
      throw new AssertionError();
   }
}
