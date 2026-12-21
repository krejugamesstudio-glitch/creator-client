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
   private static final Map<Integer, Long> HIT = new ConcurrentHashMap<>();
   private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5L)).build();
   private static final Random RND = new Random();
   private static int syncTicks = 40;
   private static int sparkleTicks;

   private Midas() {
   }

   public static int level(int kills) {
      int l = 0;

      while (l < LEVELS.length && kills >= LEVELS[l]) {
         l++;
      }

      return l;
   }

   /** Developer accounts (nick, lower case). /statrack is open to everyone for now, so nothing uses this at the moment. */
   private static final java.util.Set<String> DEVS = java.util.Set.of("monaszi");
   /** Statrack level set with /statrack poziom (-1 = off: your real kills count). Only on your screen. */
   public static volatile int devLevel = -1;

   public static boolean isDev() {
      try {
         return DEVS.contains(Minecraft.getInstance().getUser().getName().toLowerCase(java.util.Locale.ROOT));
      } catch (Exception e) {
         return false;
      }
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
         if (!worn()) {
            return 0;
         }
         return devLevel >= 0 ? devLevel : level(LauncherLink.midasKills());
      } else {
         return OTHERS.getOrDefault(id, 0);
      }
   }

   public static void init() {
      // a hit on a mob or a player is remembered for a few seconds; if it dies in that time, it was your kill.
      // Every statrack counts kills (whatever was killed).
      AttackEntityCallback.EVENT.register((player, world, hand, entity, hit) -> {
         if (world.isClientSide() && (worn() || Glitch.worn()) && (entity instanceof Mob || entity instanceof Player) && entity != player) {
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
      if (Glitch.worn()) {
         int before = Glitch.stage(LauncherLink.glitchKills());
         LauncherLink.addKill();
         int after = Glitch.stage(LauncherLink.glitchKills());
         if (after > before && mc.player != null) {
            mc.player.sendOverlayMessage(Component.translatable("creatorbadges.glitch.levelUp", after, Glitch.STAGES.length).withStyle(ChatFormatting.LIGHT_PURPLE));
            mc.player.playSound(net.minecraft.sounds.SoundEvents.PLAYER_LEVELUP, 0.6F, 0.7F);
         }
         return;
      }

      int before = level(LauncherLink.midasKills());
      LauncherLink.addKill();
      int after = level(LauncherLink.midasKills());
      if (after > before && mc.player != null) {
         mc.player.sendOverlayMessage(Component.translatable("creatorbadges.midas.levelUp", after, LEVELS.length).withStyle(ChatFormatting.GOLD));
         mc.player.playSound(net.minecraft.sounds.SoundEvents.PLAYER_LEVELUP, 0.6F, 1.4F);
      }
   }

   /** Reads the statracks of the players on this server from the cosmetics server (Midas gold and Glitch). */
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

      HttpRequest req = HttpRequest.newBuilder(URI.create(base.replaceAll("/+$", "") + "/api/statrack?ids=" + String.join(",", ids)))
         .timeout(Duration.ofSeconds(8L))
         .GET()
         .build();
      HTTP.sendAsync(req, BodyHandlers.ofString()).thenAccept(res -> {
         if (res.statusCode() == 200) {
            // {uuid: {s: "midas" | "glitch", k: kills}}
            JsonObject o = JsonParser.parseString(res.body()).getAsJsonObject();
            Map<UUID, Integer> gold = new java.util.HashMap<>();
            Map<UUID, Integer> glitch = new java.util.HashMap<>();

            for (String key : o.keySet()) {
               try {
                  UUID id = UUID.fromString(key.replaceFirst("(\\w{8})(\\w{4})(\\w{4})(\\w{4})(\\w{12})", "$1-$2-$3-$4-$5"));
                  JsonObject e = o.getAsJsonObject(key);
                  String kind = e.get("s").getAsString();
                  int kills = e.get("k").getAsInt();
                  if ("midas".equals(kind) && level(kills) > 0) {
                     gold.put(id, level(kills));
                  } else if ("glitch".equals(kind) && kills > 0) {
                     glitch.put(id, kills);
                  }
               } catch (Exception ignored) {
               }
            }

            OTHERS.clear();
            OTHERS.putAll(gold);
            Glitch.setOthers(glitch);
         }
      }).exceptionally(err -> null);
   }

   // ---------- the gold skin ----------
   // One live texture per player (creatorbadges:midas/<uuid>): rebuilt only when the amount of gold changes, so a new
   // level fades in smoothly. The shine and the metal look come from the shader (MidasRender), not from the texture.

   private static final class Live {
      final Identifier id;
      DynamicTexture tex;
      int[] base;
      String source = "";
      boolean loading;
      float shown;
      float built = -1.0F;
      long lastTime = System.currentTimeMillis();
      long lastBuild;

      Live(Identifier id) {
         this.id = id;
      }
   }

   private static final Map<UUID, Live> LIVE = new ConcurrentHashMap<>();
   /** While the Wardrobe shows Midas: your own gold amount (0..1) runs through the stages; -1 = off. */
   public static volatile float previewProgress = -1.0F;

   /** How much gold (0..1) a player should have right now. */
   private static float targetOf(UUID id) {
      if (id.equals(self()) && previewProgress >= 0.0F) {
         return previewProgress;
      } else {
         return levelOf(id) / (float)LEVELS.length;
      }
   }

   /** Called from AbstractClientPlayer.getSkin(): the same skin, gilded (once its texture is ready). */
   public static PlayerSkin apply(AbstractClientPlayer player, PlayerSkin skin) {
      if (skin == null) {
         return null;
      }

      UUID id = player.getUUID();
      float target = targetOf(id);
      Live live = LIVE.get(id);
      if (target <= 0.0F && (live == null || live.built <= 0.0F)) {
         return skin;
      }

      Identifier gold = update(id, id, skin.body().texturePath(), target, id.equals(self()) && previewProgress >= 0.0F);
      return gold == null ? skin : new PlayerSkin(new ClientAsset.ResourceTexture(gold, gold), skin.cape(), skin.elytra(), skin.model(), skin.secure());
   }

   /** The player's own skin before any gold (`fallback` while it is not known yet). */
   public static Identifier plain(UUID id, Identifier fallback) {
      Live live = LIVE.get(id);
      Identifier p = live == null || live.source == null ? null : Identifier.tryParse(live.source);
      return p == null ? fallback : p;
   }

   /** The Wardrobe card: you, gilded to `progress`. */
   public static Identifier card(UUID slot, UUID owner, Identifier source, float progress) {
      return update(slot, owner, source, progress, true);
   }

   /**
    * Keeps the live texture of `slot` up to date and returns it (null until it has some gold).
    * `instant` = jump straight to the target (the Wardrobe preview is already smooth), otherwise fade towards it.
    */
   private static Identifier update(UUID slot, UUID owner, Identifier source, float target, boolean instant) {
      Live live = LIVE.computeIfAbsent(slot, k -> new Live(Identifier.fromNamespaceAndPath("creatorbadges", "midas/" + k.toString().replace("-", ""))));
      Minecraft mc = Minecraft.getInstance();
      String key = String.valueOf(source);
      if (!key.equals(live.source)) {
         // a new skin: read it again (the player changed skin, or the first time)
         live.source = key;
         live.base = pixelsOf(mc, source);
         live.built = -1.0F;
         if (live.base == null && !live.loading) {
            live.loading = true;
            SkinFetcher.byUuid(owner).thenAccept(dl -> {
               int[] b = dl != null ? dl : SkinFetcher.defaultSkin(owner);
               mc.execute(() -> {
                  live.base = b;
                  live.loading = false;
                  live.built = -1.0F;
               });
            });
         }
      }

      if (live.base == null) {
         return null;
      }

      long now = System.currentTimeMillis();
      long dt = Math.min(200L, now - live.lastTime);
      live.lastTime = now;
      if (instant) {
         live.shown = target;
      } else {
         // a whole level (0.1) fades in over about a second
         float step = dt * 0.0001F;
         live.shown = live.shown < target ? Math.min(target, live.shown + step) : Math.max(target, live.shown - step * 3.0F);
      }

      if (Math.abs(live.shown - live.built) > 0.003F && now - live.lastBuild >= 40L) {
         live.lastBuild = now;
         live.built = live.shown;
         int[] px = gild(live.base, live.shown);
         if (live.tex == null) {
            NativeImage img = new NativeImage(64, 64, true);
            live.tex = new DynamicTexture(() -> "creatorbadges midas", img);
            mc.getTextureManager().register(live.id, live.tex);
         }

         NativeImage img = live.tex.getPixels();
         for (int y = 0; y < 64; y++) {
            for (int x = 0; x < 64; x++) {
               img.setPixel(x, y, px[y * 64 + x]);
            }
         }

         live.tex.upload();
      }

      return live.built > 0.0F ? live.id : null;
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

   // real gold, from deep shadow to warm highlight (no pale yellow, no white): picked by the brightness of the pixel,
   // so the face, hair and clothes stay readable in gold
   private static final int[][] GOLD = {{0x3C, 0x22, 0x04}, {0x6E, 0x42, 0x07}, {0xA5, 0x6B, 0x0E}, {0xCF, 0x93, 0x1F}, {0xE9, 0xB8, 0x45}, {0xF4, 0xCD, 0x6E}};

   private static int goldOf(float lum, float light) {
      float t = Math.max(0.0F, Math.min(0.999F, (lum - 0.06F) * 1.3F * light + 0.05F)) * (GOLD.length - 1);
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

   private static float limb(int lx, int ly, float end, float start) {
      if (ly < 4) {
         return lx < 8 ? start : end;
      }

      float t = (ly - 4) / 11.0F;
      return start + (end - start) * t;
   }

   /** Where a pixel sits on its face of the box, top (0) to bottom (1): metal is a bit lighter at the top. */
   private static float faceY(int u, int v) {
      if (v < 16) {
         return v < 8 ? 0.15F : (v - 8) / 7.0F;
      }

      int ly = v % 16;
      return ly < 4 ? 0.15F : (ly - 4) / 11.0F;
   }

   /**
    * The skin with gold spread over it up to `progress` (0..1). Gold pixels get an alpha of 250..254 (254 = a little,
    * 250 = all gold): the shader reads it and adds the metal look. A thin brighter seam runs along the edge of the gold.
    */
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
            float light = 1.1F - 0.2F * faceY(x, y);
            int gold = goldOf((0.3F * r + 0.59F * gr + 0.11F * b) / 255.0F, light);
            int gR = gold >> 16 & 0xFF;
            int gG = gold >> 8 & 0xFF;
            int gB = gold & 0xFF;
            if (g < 1.0F) {
               // the gold edge glows a little while it spreads
               float seam = 1.0F - Math.abs(g - 0.5F) * 2.0F;
               gR = Math.min(244, (int)(gR + 40 * seam));
               gG = Math.min(205, (int)(gG + 30 * seam));
            }

            int nr = (int)(r + (gR - r) * g);
            int ng = (int)(gr + (gG - gr) * g);
            int nb = (int)(b + (gB - b) * g);
            int na = a < 255 ? a : 255 - Math.max(1, Math.round(g * 5.0F));
            out[y * 64 + x] = na << 24 | nr << 16 | ng << 8 | nb;
         }
      }

      return out;
   }
}
