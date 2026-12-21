package com.creatorlauncher.badges;

import com.mojang.blaze3d.platform.NativeImage;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import net.minecraft.client.Minecraft;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.client.renderer.texture.AbstractTexture;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.core.ClientAsset;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.player.PlayerSkin;

/**
 * Statrack "Glitch": the skin breaks up like a bad video signal, more often and harder the more you kill
 * (stage I from the first kill, everything at 1000 kills). All the effects are drawn by the shader (GlitchRender):
 * this class only makes a copy of the skin with how far the statrack is written into skin pixel (1,1), which no
 * model face uses, so the shader knows it per player.
 */
public final class Glitch {
   /** Kills needed for stage I..V (V = full glitch). */
   public static final int[] STAGES = {1, 25, 50, 100, 175, 275, 400, 550, 750, 1000}; // 10 stages, like Midas
   public static final int FULL = 1000;
   private static final Map<UUID, Integer> OTHERS = new ConcurrentHashMap<>();
   /** While the Wardrobe shows Glitch: your own progress (0..1) runs through the stages; -1 = off. */
   public static volatile float previewProgress = -1.0F;

   private Glitch() {
   }

   public static boolean worn() {
      return "glitch".equals(LauncherLink.statrack());
   }

   public static int stage(int kills) {
      int s = 0;
      while (s < STAGES.length && kills >= STAGES[s]) {
         s++;
      }

      return s;
   }

   /** Kills of other players around you, from the cosmetics server (Midas.sync fills it). */
   static void setOthers(Map<UUID, Integer> kills) {
      OTHERS.clear();
      OTHERS.putAll(kills);
   }

   private static UUID self() {
      try {
         return Minecraft.getInstance().getUser().getProfileId();
      } catch (Exception e) {
         return null;
      }
   }

   /** How far a player's Glitch is (0..1); 0 = none. */
   public static float progressOf(UUID id) {
      if (id == null) {
         return 0.0F;
      }

      if (id.equals(self())) {
         if (previewProgress >= 0.0F) {
            return previewProgress;
         }

         if (!worn()) {
            return 0.0F;
         }

         if (Midas.devLevel >= 0) {
            return Midas.devLevel / 10.0F;
         }

         return stage(LauncherLink.glitchKills()) / (float)STAGES.length;
      }

      Integer k = OTHERS.get(id);
      return k == null ? 0.0F : stage(k) / (float)STAGES.length;
   }

   // ---------- the marked skin ----------
   private static final class Live {
      final Identifier id;
      DynamicTexture tex;
      int[] base;
      String source = "";
      boolean loading;
      int builtMark = -1;

      Live(Identifier id) {
         this.id = id;
      }
   }

   private static final Map<UUID, Live> LIVE = new ConcurrentHashMap<>();

   /** Called from AbstractClientPlayer.getSkin(): the same skin, marked for the Glitch shader. */
   public static PlayerSkin apply(AbstractClientPlayer player, PlayerSkin skin) {
      if (skin == null) {
         return null;
      }

      UUID id = player.getUUID();
      float p = progressOf(id);
      if (p <= 0.0F) {
         return skin;
      }

      Identifier marked = update(id, id, skin.body().texturePath(), p);
      return marked == null ? skin : new PlayerSkin(new ClientAsset.ResourceTexture(marked, marked), skin.cape(), skin.elytra(), skin.model(), skin.secure());
   }

   /** The Wardrobe card: you, with the Glitch at `progress`. */
   public static Identifier card(UUID slot, UUID owner, Identifier source, float progress) {
      return update(slot, owner, source, progress);
   }

   private static Identifier update(UUID slot, UUID owner, Identifier source, float progress) {
      Live live = LIVE.computeIfAbsent(slot, k -> new Live(Identifier.fromNamespaceAndPath("creatorbadges", "glitch/" + k.toString().replace("-", ""))));
      Minecraft mc = Minecraft.getInstance();
      String key = String.valueOf(source);
      if (!key.equals(live.source)) {
         live.source = key;
         live.base = pixelsOf(mc, source);
         live.builtMark = -1;
         if (live.base == null && !live.loading) {
            live.loading = true;
            SkinFetcher.byUuid(owner).thenAccept(dl -> {
               int[] b = dl != null ? dl : SkinFetcher.defaultSkin(owner);
               mc.execute(() -> {
                  live.base = b;
                  live.loading = false;
                  live.builtMark = -1;
               });
            });
         }
      }

      if (live.base == null) {
         return null;
      }

      // red = progress, green = a number of its own per player (so not everyone glitches at the same moment)
      int prog = Math.max(1, Math.min(255, Math.round(progress * 255.0F)));
      int seed = (owner.hashCode() >>> 3) & 0xFF;
      int mark = 0xFF000000 | prog << 16 | seed << 8 | 0x47;
      if (mark != live.builtMark) {
         live.builtMark = mark;
         if (live.tex == null) {
            NativeImage img = new NativeImage(64, 64, true);
            live.tex = new DynamicTexture(() -> "creatorbadges glitch", img);
            mc.getTextureManager().register(live.id, live.tex);
         }

         NativeImage img = live.tex.getPixels();
         for (int y = 0; y < 64; y++) {
            for (int x = 0; x < 64; x++) {
               img.setPixel(x, y, live.base[y * 64 + x]);
            }
         }

         img.setPixel(1, 1, mark);
         live.tex.upload();
      }

      return live.id;
   }

   private static int[] pixelsOf(Minecraft mc, Identifier source) {
      try {
         AbstractTexture t = mc.getTextureManager().getTexture(source);
         if (t instanceof DynamicTexture dt && dt.getPixels() != null) {
            NativeImage img = dt.getPixels();
            if (img.getWidth() == 64 && (img.getHeight() == 64 || img.getHeight() == 32)) {
               int[] px = new int[64 * img.getHeight()];
               for (int y = 0; y < img.getHeight(); y++) {
                  for (int x = 0; x < 64; x++) {
                     px[y * 64 + x] = img.getPixel(x, y);
                  }
               }

               return com.creatorlauncher.badges.pet.ChibiFrames.fixLegacy(px, img.getHeight());
            }
         }
      } catch (Exception ignored) {
      }

      return null;
   }
}
