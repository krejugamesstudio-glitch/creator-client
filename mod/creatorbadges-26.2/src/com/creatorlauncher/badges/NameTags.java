package com.creatorlauncher.badges;

import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.Style;

/** Player names above the head: no dark box behind them, just the icon and the nick with a light shadow. */
public final class NameTags {
   // Drawn twice by the game (through walls and normally), together about 45% black.
   private static final int SHADOW = 0x5A000000;
   /** True only while a player's name is being submitted, so mobs and item names stay vanilla. */
   public static boolean player;

   private NameTags() {
   }

   public static Component shadowed(Component text) {
      return Component.empty().setStyle(Style.EMPTY.withShadowColor(SHADOW)).append(text);
   }
}
