package com.creatorlauncher.badges;

import java.util.Locale;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.network.chat.Component;

/** Small pixel-style pieces shared by our screens: rarity tags, on/off switches, bevelled tiles. */
public final class Ui {
   public static final int BLACK = 0xFF000000;
   public static final int GREEN = 0xFF3FAA46;
   public static final int TEXT = 0xFFFFFFFF;
   public static final int MUTED = 0xFFA8A8A8;
   public static final int TAG_H = 12;
   private static final Locale PL = Locale.forLanguageTag("pl");

   private Ui() {
   }

   /** A rarity tag: coloured bar with a light top edge, a darker bottom/right edge and the name in capitals. Returns its width. */
   public static int tag(GuiGraphicsExtractor g, Font font, int x, int y, Component text, int color) {
      String s = text.getString().toUpperCase(PL);
      int w = font.width(s) + 12;
      int dark = Cosmetics.mix(color, BLACK, 0.42F);
      int light = Cosmetics.mix(color, 0xFFFFFFFF, 0.35F);
      g.fill(x, y, x + w, y + TAG_H, color);
      g.fill(x, y, x + w, y + 1, light);
      g.fill(x, y + 1, x + 1, y + TAG_H - 2, light);
      g.fill(x, y + TAG_H - 2, x + w, y + TAG_H, dark);
      g.fill(x + w - 1, y, x + w, y + TAG_H - 2, dark);
      g.fill(x + 3, y + 4, x + 5, y + 6, light);
      g.text(font, s, x + 7, y + 2, TEXT, true);
      return w;
   }

   public static int tagWidth(Font font, Component text) {
      return font.width(text.getString().toUpperCase(PL)) + 12;
   }

   /** A square pixel on/off switch, 22x12. */
   public static void toggle(GuiGraphicsExtractor g, int x, int y, boolean on, boolean enabled) {
      int body = on ? GREEN : 0xFF555555;
      if (!enabled) {
         body = Cosmetics.mix(body, 0xFF1E1E1E, 0.55F);
      }

      g.fill(x, y, x + 22, y + 12, BLACK);
      g.fill(x + 1, y + 1, x + 21, y + 11, body);
      g.fill(x + 1, y + 1, x + 21, y + 2, 0x40000000);
      int kx = on ? x + 12 : x + 2;
      g.fill(kx, y + 2, kx + 8, y + 10, enabled ? 0xFFE6E6E6 : 0xFF8A8A8A);
      g.fill(kx + 6, y + 3, kx + 8, y + 10, 0x40000000);
      g.fill(kx, y + 8, kx + 8, y + 10, 0x40000000);
   }

   /** A bevelled tile in a black frame (light top-left, dark bottom-right), like the launcher's buttons. */
   public static void tile(GuiGraphicsExtractor g, int x, int y, int w, int h, int body) {
      g.fill(x, y, x + w, y + h, BLACK);
      g.fill(x + 1, y + 1, x + w - 1, y + h - 1, body);
      g.fill(x + 1, y + 1, x + w - 1, y + 2, 0x33FFFFFF);
      g.fill(x + 1, y + 2, x + 2, y + h - 1, 0x22FFFFFF);
      g.fill(x + 1, y + h - 2, x + w - 1, y + h - 1, 0x55000000);
      g.fill(x + w - 2, y + 1, x + w - 1, y + h - 2, 0x55000000);
   }

   /** A 1px outline. */
   public static void outline(GuiGraphicsExtractor g, int x, int y, int w, int h, int color) {
      g.fill(x, y, x + w, y + 1, color);
      g.fill(x, y + h - 1, x + w, y + h, color);
      g.fill(x, y + 1, x + 1, y + h - 1, color);
      g.fill(x + w - 1, y + 1, x + w, y + h - 1, color);
   }

   /** 0..1, going up and down once every `periodMs`: used for the glow of limited items. */
   public static float pulse(long periodMs) {
      double t = System.currentTimeMillis() % periodMs / (double)periodMs;
      return (float)(0.5 - 0.5 * Math.cos(t * Math.PI * 2.0));
   }

   public static int withAlpha(int rgb, float alpha) {
      int a = Math.max(0, Math.min(255, (int)(alpha * 255.0F)));
      return a << 24 | rgb & 0xFFFFFF;
   }
}
