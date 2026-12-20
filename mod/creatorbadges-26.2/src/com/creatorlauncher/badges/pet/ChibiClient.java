package com.creatorlauncher.badges.pet;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.blaze3d.platform.NativeImage;
import com.mojang.blaze3d.vertex.PoseStack;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.UUID;
import net.fabricmc.fabric.api.client.rendering.v1.level.LevelRenderContext;
import net.minecraft.client.Camera;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.client.renderer.texture.OverlayTexture;
import net.minecraft.client.resources.DefaultPlayerSkin;
import net.minecraft.core.BlockPos;
import net.minecraft.resources.Identifier;
import net.minecraft.util.LightCoordsUtil;
import net.minecraft.util.Mth;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.phys.Vec3;

public final class ChibiClient {
   private static final Identifier ATLAS = Identifier.fromNamespaceAndPath("creatorbadges", "chibi_atlas");
   private static final float PX = 0.03939394F;
   private static ChibiFrames frames;
   private static ChibiPlayer player;
   private static volatile int[] skin;
   private static UUID skinFor;
   private static boolean atlasReady;
   private static boolean loadFailed;

   private ChibiClient() {
   }

   private static boolean ready() {
      if (frames != null) {
         return true;
      } else if (loadFailed) {
         return false;
      } else {
         try {
            boolean var1;
            try (InputStream in = ChibiClient.class.getResourceAsStream("/assets/creatorbadges/chibi_frames.bin.gz")) {
               frames = ChibiFrames.load(in);
               player = new ChibiPlayer(frames);
               var1 = true;
            }

            return var1;
         } catch (Exception var5) {
            loadFailed = true;
            return false;
         }
      }
   }

   static void reset() {
      if (player != null) {
         player.reset();
      }
   }

   static void tick(Minecraft mc, LocalPlayer p, ClientLevel w, PetBrain b) {
      if (ready()) {
         if (!p.getUUID().equals(skinFor)) {
            skinFor = p.getUUID();
            fetchSkin(mc, p.getUUID());
         }

         b.hitHeight = 1.3;
         Camera cam = mc.gameRenderer.mainCamera();
         float rel = PetBrain.wrap(b.yaw - cam.yRot());
         boolean block = p.getMainHandItem().getItem() instanceof BlockItem;
         player.tick(b, p.isShiftKeyDown(), p.isDeadOrDying() || p.getHealth() <= 0.0F, block, rel);
         if (player.teleportFx) {
            player.teleportFx = false;
            portalBurst(w, player.ghostX, player.ghostY, player.ghostZ, 48, true);
            portalBurst(w, b.x, b.y, b.z, 48, true);
            portalTicks = 12;
         }

         if (portalTicks > 0) {
            portalTicks--;
            portalBurst(w, b.x, b.y, b.z, 3, false);
         }
      }
   }

   private static int portalTicks;

   /** Purple portal particles around the chibi, like an Enderman teleporting (and its sound on the big bursts). */
   private static void portalBurst(ClientLevel w, double x, double y, double z, int count, boolean sound) {
      java.util.Random rnd = new java.util.Random();
      for (int i = 0; i < count; i++) {
         w.addParticle(
            net.minecraft.core.particles.ParticleTypes.PORTAL,
            x + (rnd.nextDouble() - 0.5) * 0.7,
            y + rnd.nextDouble() * 1.3 - 0.15,
            z + (rnd.nextDouble() - 0.5) * 0.7,
            (rnd.nextDouble() - 0.5) * 2.0,
            -rnd.nextDouble(),
            (rnd.nextDouble() - 0.5) * 2.0
         );
      }

      if (sound) {
         w.playLocalSound(x, y, z, net.minecraft.sounds.SoundEvents.ENDERMAN_TELEPORT, net.minecraft.sounds.SoundSource.NEUTRAL, 0.35F, 1.25F + rnd.nextFloat() * 0.2F, false);
      }
   }

   private static void fetchSkin(Minecraft mc, UUID id) {
      skin = defaultSkin(mc, id);
      Thread t = new Thread(
         () -> {
            try {
               HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8L)).build();
               String url = "https://sessionserver.mojang.com/session/minecraft/profile/" + id.toString().replace("-", "");
               HttpResponse<String> res = http.send(
                  HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(10L)).GET().build(), BodyHandlers.ofString()
               );
               if (res.statusCode() != 200) {
                  return;
               }

               String textures = null;

               for (JsonElement e : JsonParser.parseString(res.body()).getAsJsonObject().getAsJsonArray("properties")) {
                  JsonObject o = e.getAsJsonObject();
                  if ("textures".equals(o.get("name").getAsString())) {
                     textures = new String(Base64.getDecoder().decode(o.get("value").getAsString()), StandardCharsets.UTF_8);
                  }
               }

               if (textures == null) {
                  return;
               }

               JsonObject tex = JsonParser.parseString(textures).getAsJsonObject().getAsJsonObject("textures");
               if (tex == null || !tex.has("SKIN")) {
                  return;
               }

               String skinUrl = tex.getAsJsonObject("SKIN").get("url").getAsString().replace("http://", "https://");
               HttpResponse<byte[]> img = http.send(
                  HttpRequest.newBuilder(URI.create(skinUrl)).timeout(Duration.ofSeconds(10L)).GET().build(), BodyHandlers.ofByteArray()
               );
               if (img.statusCode() != 200) {
                  return;
               }

               int[] px = read(new ByteArrayInputStream(img.body()));
               if (px != null && id.equals(skinFor)) {
                  skin = px;
               }
            } catch (Exception var9) {
            }
         },
         "creatorbadges-chibi-skin"
      );
      t.setDaemon(true);
      t.start();
   }

   private static int[] defaultSkin(Minecraft mc, UUID id) {
      try {
         int[] var3;
         try (InputStream in = mc.getResourceManager().open(DefaultPlayerSkin.get(id).body().texturePath())) {
            var3 = read(in);
         }

         return var3;
      } catch (Exception var7) {
         return null;
      }
   }

   private static int[] read(InputStream in) throws IOException {
      NativeImage img = NativeImage.read(in);

      int[] var10;
      label63: {
         int[] px;
         try {
            int w = img.getWidth();
            int h = img.getHeight();
            if (w == 64 && (h == 64 || h == 32)) {
               px = new int[64 * h];

               for (int y = 0; y < h; y++) {
                  for (int x = 0; x < 64; x++) {
                     px[y * 64 + x] = img.getPixel(x, y);
                  }
               }

               var10 = ChibiFrames.fixLegacy(px, h);
               break label63;
            }

            px = null;
         } catch (Throwable var8) {
            if (img != null) {
               try {
                  img.close();
               } catch (Throwable var7) {
                  var8.addSuppressed(var7);
               }
            }

            throw var8;
         }

         if (img != null) {
            img.close();
         }

         return px;
      }

      if (img != null) {
         img.close();
      }

      return var10;
   }

   private static void updateAtlas(Minecraft mc) {
      int[] s = skin;
      if (s != null) {
         skin = null;
         int[] argb = frames.atlas(s);
         int aw = frames.atlasW();
         int ah = frames.atlasH();
         NativeImage img = new NativeImage(aw, ah, true);

         for (int y = 0; y < ah; y++) {
            for (int x = 0; x < aw; x++) {
               img.setPixel(x, y, argb[y * aw + x]);
            }
         }

         mc.getTextureManager().register(ATLAS, new DynamicTexture(() -> "creatorbadges chibi", img));
         atlasReady = true;
      }
   }

   static void render(LevelRenderContext ctx, PetBrain b) {
      Minecraft mc = Minecraft.getInstance();
      if (mc.player != null && mc.level != null && ready()) {
         updateAtlas(mc);
         if (atlasReady) {
            float pt = mc.getDeltaTracker().getGameTimeDeltaPartialTick(false);
            Camera cam = mc.gameRenderer.mainCamera();
            Vec3 cp = cam.position();
            double yr = Math.toRadians(cam.yRot());
            float rx = (float)(-Math.cos(yr));
            float rz = (float)(-Math.sin(yr));
            int f = player.frame(pt);
            if (f >= 0) {
               double x = Mth.lerp(pt, b.prevX, b.x);
               double y = Mth.lerp(pt, b.prevY, b.y);
               double z = Mth.lerp(pt, b.prevZ, b.z);
               quad(ctx, mc, cp, x, y, z, rx, rz, f, player.mirror, -1);
            }

            int g = player.ghostFrame(pt);
            if (g >= 0) {
               // the copy left behind is tinted purple while it dissolves
               quad(ctx, mc, cp, player.ghostX, player.ghostY, player.ghostZ, rx, rz, g, player.ghostMirror, 0xFFD8A8FF);
            }
         }
      }
   }

   private static void quad(LevelRenderContext ctx, Minecraft mc, Vec3 cp, double x, double y, double z, float rx, float rz, int frame, boolean mirror, int tint) {
      int[] cell = frames.cell(frame);
      float aw = frames.atlasW();
      float ah = frames.atlasH();
      float u0 = cell[0] / aw;
      float u1 = (cell[0] + frames.w) / aw;
      float v0 = cell[1] / ah;
      float v1 = (cell[1] + frames.h) / ah;
      float left = -1.339394F;
      float right = (frames.w - 34) * 0.03939394F;
      float top = 2.1272726F;
      float bottom = (54 - frames.h) * 0.03939394F;
      if (mirror) {
         float t = u0;
         u0 = u1;
         u1 = t;
         float l = -right;
         right = -left;
         left = l;
      }

      int light = LightCoordsUtil.getLightCoords(mc.level, BlockPos.containing(x, y + 0.5, z));
      double along = (x - cp.x) * rx + (z - cp.z) * rz;
      double snap = (float)Math.round(along / 0.03939394F) * 0.03939394F - along;
      x += rx * snap;
      z += rz * snap;
      y = (float)Math.round(y / 0.03939394F) * 0.03939394F;
      float[][] c = new float[][]{{left, bottom, u0, v1}, {right, bottom, u1, v1}, {right, top, u1, v0}, {left, top, u0, v0}};
      PoseStack ms = ctx.poseStack();
      ms.pushPose();
      ms.translate(x - cp.x, y - cp.y, z - cp.z);
      ctx.submitNodeCollector()
         .submitCustomGeometry(
            ms,
            RenderTypes.entityCutout(ATLAS),
            (pose, vc) -> {
               for (float[] k : c) {
                  vc.addVertex(pose, rx * k[0], k[1], rz * k[0])
                     .setColor(tint)
                     .setUv(k[2], k[3])
                     .setOverlay(OverlayTexture.NO_OVERLAY)
                     .setLight(light)
                     .setNormal(pose, 0.0F, 1.0F, 0.0F);
               }
            }
         );
      ms.popPose();
   }
}
