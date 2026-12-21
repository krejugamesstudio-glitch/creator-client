package com.creatorlauncher.badges;

import com.mojang.blaze3d.platform.NativeImage;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.Identifier;

/** Players' faces (8x8 face + hat layer) for the friends list and the cards, downloaded once per player. */
public final class Faces {
   private static final Map<String, Identifier> READY = new ConcurrentHashMap<>();
   private static final Map<String, Boolean> ASKED = new ConcurrentHashMap<>();

   private Faces() {
   }

   private static UUID uuidOf(String hex) {
      String h = hex == null ? "" : hex.replace("-", "");
      if (!h.matches("[0-9a-fA-F]{32}")) {
         return null;
      }
      return new UUID(Long.parseUnsignedLong(h.substring(0, 16), 16), Long.parseUnsignedLong(h.substring(16), 16));
   }

   /** The face texture of this player (null while it is still downloading). */
   public static Identifier of(String uuidHex) {
      UUID id = uuidOf(uuidHex);
      if (id == null) {
         return null;
      }
      String key = id.toString().replace("-", "");
      Identifier ready = READY.get(key);
      if (ready != null || ASKED.putIfAbsent(key, true) != null) {
         return ready;
      }
      SkinFetcher.byUuid(id).thenAccept(pixels -> Minecraft.getInstance().execute(() -> {
         int[] skin = pixels != null ? pixels : SkinFetcher.defaultSkin(id);
         if (skin == null || skin.length < 64 * 64) {
            return;
         }
         NativeImage img = new NativeImage(8, 8, true);
         for (int y = 0; y < 8; y++) {
            for (int x = 0; x < 8; x++) {
               int face = skin[(8 + y) * 64 + 8 + x] | 0xFF000000;
               int hat = skin[(8 + y) * 64 + 40 + x];
               img.setPixel(x, y, (hat >>> 24) > 16 ? hat | 0xFF000000 : face);
            }
         }
         Identifier tex = Identifier.fromNamespaceAndPath("creatorbadges", "face/" + key);
         Minecraft.getInstance().getTextureManager().register(tex, new DynamicTexture(() -> "creatorbadges face", img));
         READY.put(key, tex);
      }));
      return null;
   }

   /** The face at x, y, `size` pixels big, with a black frame (a grey square while it loads). */
   public static void draw(GuiGraphicsExtractor g, String uuidHex, int x, int y, int size) {
      g.fill(x - 1, y - 1, x + size + 1, y + size + 1, 0xFF000000);
      Identifier tex = of(uuidHex);
      if (tex == null) {
         g.fill(x, y, x + size, y + size, 0xFF4A4A4A);
      } else {
         g.blit(RenderPipelines.GUI_TEXTURED, tex, x, y, 0.0F, 0.0F, size, size, 8, 8, 8, 8);
      }
   }

   /** The small online / offline square. */
   public static void dot(GuiGraphicsExtractor g, int x, int y, boolean online) {
      g.fill(x - 1, y - 1, x + 5, y + 5, 0xFF000000);
      g.fill(x, y, x + 4, y + 4, online ? 0xFF4FD84F : 0xFF6B6B6B);
   }
}
