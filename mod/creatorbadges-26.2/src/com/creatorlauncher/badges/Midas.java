package com.creatorlauncher.badges;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.blaze3d.platform.NativeImage;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse.BodyHandlers;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.event.player.AttackEntityCallback;
import net.minecraft.ChatFormatting;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.client.renderer.texture.AbstractTexture;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.core.ClientAsset;
import net.minecraft.core.particles.ParticleTypes;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.Mob;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.entity.player.PlayerSkin;

/**
 * Statrack "Midas": while it is worn, every mob you kill counts, and your skin slowly turns to gold.
 * The gold starts at the hands (Midas touch), climbs the arms, then the chest, the legs and last the head.
 * Other players with Creator Client see it too: the launcher reports your kills to the cosmetics server
 * and the mod reads the levels of the players around you from it.
 */
public final class Midas {
   /** Kills needed for gold level 1..10 (10 = all gold). */
   public static final int[] LEVELS = {10, 25, 50, 100, 175, 275, 400, 550, 750, 1000};
   private static final Map<UUID, Integer> OTHERS = new ConcurrentHashMap<>();
   private static final Map<UUID, Gilded> TEXTURES = new ConcurrentHashMap<>();
   private static final Map<Integer, Long> HIT = new ConcurrentHashMap<>();
   private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5L)).build();
   private static final Random RND = new Random();
   private static int syncTicks = 40;
   private static int sparkleTicks;
   /** While the Wardrobe shows Midas, your own skin runs through the gold stages (-1 = off, otherwise level 0..10). */
   public static volatile int preview = -1;

   private record Gilded(String key, Identifier id, boolean ready) {
   }

   private Midas() {
   }

   public static int level(int kills) {
      int l = 0;

      while (l < LEVELS.length && kills >= LEVELS[l]) {
         l++;
      }

      return l;
   }

   public static boolean worn() {
      return "midas".equals(LauncherLink.statrack());
   }

   private static UUID self() {
      try {
         return Minecraft.getInstance().getUser().getProfileId();
      } catch (Exception e) {
         return null;
      }
   }

   /** Gold level 0..10 of a player: yours from your kills, others' from the cosmetics server. */
   public static int levelOf(UUID id) {
      if (id == null) {
         return 0;
      } else if (id.equals(self())) {
         if (preview >= 0) {
            return preview;
         }

         return worn() ? level(LauncherLink.midasKills()) : 0;
      } else {
         return OTHERS.getOrDefault(id, 0);
      }
   }

   public static void init() {
      // a hit on a mob is remembered for a few seconds; if it dies in that time, it was your kill
      AttackEntityCallback.EVENT.register((player, world, hand, entity, hit) -> {
         if (world.isClientSide() && worn() && entity instanceof Mob) {
            HIT.put(entity.getId(), System.currentTimeMillis());
         }

         return InteractionResult.PASS;
      });
      ClientTickEvents.END_CLIENT_TICK.register(Midas::tick);
   }

   private static void tick(Minecraft mc) {
      if (mc.level == null || mc.player == null) {
         HIT.clear();
         return;
      }

      long now = System.currentTimeMillis();
      Iterator<Map.Entry<Integer, Long>> it = HIT.entrySet().iterator();

      while (it.hasNext()) {
         Map.Entry<Integer, Long> e = it.next();
         Entity ent = mc.level.getEntity(e.getKey());
         if (ent instanceof LivingEntity le && le.isDeadOrDying()) {
            it.remove();
            kill(mc);
         } else if (now - e.getValue() > 4000L || ent == null) {
            it.remove();
         }
      }

      if (--syncTicks <= 0) {
         syncTicks = 600;
         sync(mc);
      }

      // gold dust around players from level 4 up
      if (!mc.isPaused() && ++sparkleTicks >= 6) {
         sparkleTicks = 0;

         for (Player p : mc.level.players()) {
            int l = levelOf(p.getUUID());
            if (l >= 4 && RND.nextInt(11) < l && !(p == mc.player && mc.options.getCameraType().isFirstPerson())) {
               mc.level.addParticle(ParticleTypes.WAX_ON, p.getX() + (RND.nextDouble() - 0.5) * 0.7, p.getY() + 0.2 + RND.nextDouble() * 1.6,
                  p.getZ() + (RND.nextDouble() - 0.5) * 0.7, 0.0, 0.02, 0.0);
            }
         }
      }
   }

   private static void kill(Minecraft mc) {
      int before = level(LauncherLink.midasKills());
      LauncherLink.addMidasKill();
      int after = level(LauncherLink.midasKills());
      if (after > before && mc.player != null) {
         mc.player.sendOverlayMessage(Component.translatable("creatorbadges.midas.levelUp", after, LEVELS.length).withStyle(ChatFormatting.GOLD));
         mc.player.playSound(net.minecraft.sounds.SoundEvents.PLAYER_LEVELUP, 0.6F, 1.4F);
      }
   }

   /** Reads the gold levels of the players on this server from the cosmetics server. */
   private static void sync(Minecraft mc) {
      String base = LauncherLink.cosmeticsUrl();
      if (base == null || base.isEmpty() || mc.getConnection() == null) {
         return;
      }

      List<String> ids = new ArrayList<>();
      UUID me = self();

      for (PlayerInfo p : mc.getConnection().getOnlinePlayers()) {
         UUID id = p.getProfile().id();
         if (!id.equals(me) && ids.size() < 100) {
            ids.add(id.toString().replace("-", ""));
         }
      }

      if (ids.isEmpty()) {
         return;
      }

      HttpRequest req = HttpRequest.newBuilder(URI.create(base.replaceAll("/+$", "") + "/api/midas?ids=" + String.join(",", ids)))
         .timeout(Duration.ofSeconds(8L))
         .GET()
         .build();
      HTTP.sendAsync(req, BodyHandlers.ofString()).thenAccept(res -> {
         if (res.statusCode() == 200) {
            JsonObject o = JsonParser.parseString(res.body()).getAsJsonObject();
            OTHERS.clear();

            for (String key : o.keySet()) {
               try {
                  UUID id = UUID.fromString(key.replaceFirst("(\\w{8})(\\w{4})(\\w{4})(\\w{4})(\\w{12})", "$1-$2-$3-$4-$5"));
                  int l = level(o.get(key).getAsInt());
                  if (l > 0) {
                     OTHERS.put(id, l);
                  }
               } catch (Exception ignored) {
               }
            }
         }
      }).exceptionally(err -> null);
   }

   // ---------- the gold skin ----------

   /** Called from AbstractClientPlayer.getSkin(): the same skin, gilded to this player's level (once its texture is ready). */
   public static PlayerSkin apply(AbstractClientPlayer player, PlayerSkin skin) {
      int l = levelOf(player.getUUID());
      if (l <= 0 || skin == null) {
         return skin;
      } else {
         Identifier gold = texture(player.getUUID(), player.getUUID(), skin.body().texturePath(), l / (float)LEVELS.length);
         return gold == null ? skin : new PlayerSkin(new ClientAsset.ResourceTexture(gold, gold), skin.cape(), skin.elytra(), skin.model(), skin.secure());
      }
   }

   /**
    * A gilded copy of the skin `source` at `progress` (0..1), kept under `id` (a player, or the wardrobe card);
    * `owner` is whose skin it is, for downloading it when the texture cannot be read. Null while it is being made.
    */
   public static Identifier texture(UUID id, UUID owner, Identifier source, float progress) {
      int step = Math.round(progress * 20.0F);
      String key = source + "|" + step;
      Gilded g = TEXTURES.get(id);
      if (g != null && g.key().equals(key)) {
         return g.ready() ? g.id() : null;
      } else {
         Identifier out = Identifier.fromNamespaceAndPath("creatorbadges", "midas/" + id.toString().replace("-", "") + "_" + step);
         TEXTURES.put(id, new Gilded(key, out, false));
         Gilded old = g;
         Minecraft mc = Minecraft.getInstance();
         int[] px = pixelsOf(mc, source);
         if (px != null) {
            upload(mc, id, key, out, gild(px, step / 20.0F), old);
         } else {
            // the skin texture has no pixels we can read (a built-in one): download the skin, or use the default
            SkinFetcher.byUuid(owner).thenAccept(dl -> {
               int[] base = dl != null ? dl : SkinFetcher.defaultSkin(owner);
               if (base != null) {
                  int[] gilded = gild(base, step / 20.0F);
                  mc.execute(() -> upload(mc, id, key, out, gilded, old));
               }
            });
         }

         return null;
      }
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

   private static void upload(Minecraft mc, UUID id, String key, Identifier out, int[] px, Gilded old) {
      Gilded now = TEXTURES.get(id);
      if (now == null || !now.key().equals(key)) {
         return;
      }

      NativeImage img = new NativeImage(64, 64, true);

      for (int y = 0; y < 64; y++) {
         for (int x = 0; x < 64; x++) {
            img.setPixel(x, y, px[y * 64 + x]);
         }
      }

      mc.getTextureManager().register(out, new DynamicTexture(() -> "creatorbadges midas", img));
      TEXTURES.put(id, new Gilded(key, out, true));
      if (old != null && old.ready() && !old.id().equals(out)) {
         mc.getTextureManager().release(old.id());
      }
   }

   // gold colours from dark to light, picked by the brightness of the skin pixel (so the face and clothes stay readable)
   private static final int[][] GOLD = {{0x3A, 0x22, 0x00}, {0x86, 0x55, 0x00}, {0xD9, 0x9A, 0x12}, {0xFF, 0xD2, 0x4A}, {0xFF, 0xF4, 0xC2}};

   private static int goldOf(float lum) {
      float t = Math.max(0.0F, Math.min(0.999F, lum * 1.15F + 0.08F)) * (GOLD.length - 1);
      int i = (int)t;
      float f = t - i;
      int r = (int)(GOLD[i][0] + (GOLD[i + 1][0] - GOLD[i][0]) * f);
      int g = (int)(GOLD[i][1] + (GOLD[i + 1][1] - GOLD[i][1]) * f);
      int b = (int)(GOLD[i][2] + (GOLD[i + 1][2] - GOLD[i][2]) * f);
      return r << 16 | g << 8 | b;
   }

   /** How late a skin pixel turns gold (0 = first, at the hands; 1 = last, the top of the head). */
   static float spread(int u, int v) {
      int[][] arms = {{40, 16}, {40, 32}, {32, 48}, {48, 48}};
      int[][] legs = {{0, 16}, {0, 32}, {16, 48}, {0, 48}};
      int[][] body = {{16, 16}, {16, 32}};

      for (int[] a : arms) {
         if (u >= a[0] && u < a[0] + 16 && v >= a[1] && v < a[1] + 16) {
            return limb(u - a[0], v - a[1], 0.0F, 0.30F);
         }
      }

      for (int[] a : body) {
         if (u >= a[0] && u < a[0] + 24 && v >= a[1] && v < a[1] + 16) {
            int ly = v - a[1];
            if (ly < 4) {
               return u - a[0] < 12 ? 0.32F : 0.50F;
            }

            return 0.32F + 0.18F * (ly - 4) / 11.0F;
         }
      }

      for (int[] a : legs) {
         if (u >= a[0] && u < a[0] + 16 && v >= a[1] && v < a[1] + 16) {
            return limb(u - a[0], v - a[1], 0.75F, 0.50F);
         }
      }

      if (v < 16) {
         int lx = u % 32;
         if (v < 8) {
            return lx < 16 ? 1.0F : 0.80F;
         }

         return 0.80F + 0.20F * (15 - v) / 7.0F;
      }

      return 1.0F;
   }

   /** A limb: `end` at the hand/foot, `start` at the shoulder/hip. */
   private static float limb(int lx, int ly, float end, float start) {
      if (ly < 4) {
         return lx < 8 ? start : end;
      }

      float t = (ly - 4) / 11.0F;
      return start + (end - start) * t;
   }

   /** The skin with gold spread over it up to `progress` (0..1). */
   public static int[] gild(int[] src, float progress) {
      int[] out = new int[64 * 64];

      for (int y = 0; y < 64; y++) {
         for (int x = 0; x < 64; x++) {
            int c = src[y * 64 + x];
            int a = c >>> 24;
            if (a == 0) {
               continue;
            }

            float g = Math.max(0.0F, Math.min(1.0F, (progress * 1.2F - spread(x, y)) / 0.12F));
            if (g <= 0.0F) {
               out[y * 64 + x] = c;
               continue;
            }

            int r = c >> 16 & 0xFF;
            int gr = c >> 8 & 0xFF;
            int b = c & 0xFF;
            int gold = goldOf((0.3F * r + 0.59F * gr + 0.11F * b) / 255.0F);
            // a few pixels catch the light, like polished metal
            if (g > 0.6F && (x * 7 + y * 13) % 17 == 0) {
               gold = Cosmetics.mix(0xFF000000 | gold, 0xFFFFFFFF, 0.35F) & 0xFFFFFF;
            }

            float k = g * 0.93F;
            int nr = (int)(r + ((gold >> 16 & 0xFF) - r) * k);
            int ng = (int)(gr + ((gold >> 8 & 0xFF) - gr) * k);
            int nb = (int)(b + ((gold & 0xFF) - b) * k);
            out[y * 64 + x] = a << 24 | nr << 16 | ng << 8 | nb;
         }
      }

      return out;
   }
}
