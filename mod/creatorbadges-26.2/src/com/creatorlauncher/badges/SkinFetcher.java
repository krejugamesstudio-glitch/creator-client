package com.creatorlauncher.badges;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.blaze3d.platform.NativeImage;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse.BodyHandlers;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import net.minecraft.client.Minecraft;
import net.minecraft.client.resources.DefaultPlayerSkin;

/** Downloads skins from Mojang as 64x64 ARGB pixels (by player UUID or by nick), with a small cache. */
public final class SkinFetcher {
   public static final Pattern NICK = Pattern.compile("^[A-Za-z0-9_]{3,16}$");
   private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8L)).build();
   private static final Map<UUID, CompletableFuture<int[]>> BY_UUID = new ConcurrentHashMap<>();
   private static final Map<String, CompletableFuture<UUID>> BY_NICK = new ConcurrentHashMap<>();

   private SkinFetcher() {
   }

   /** The skin of a player (null when it cannot be downloaded: then use the default skin). */
   public static CompletableFuture<int[]> byUuid(UUID id) {
      return BY_UUID.computeIfAbsent(id, k -> CompletableFuture.supplyAsync(() -> download(k)));
   }

   /** The skin of whoever has this nick now (null if there is no such player). */
   public static CompletableFuture<int[]> byNick(String nick) {
      if (nick == null || !NICK.matcher(nick).matches()) {
         return CompletableFuture.completedFuture(null);
      } else {
         return BY_NICK.computeIfAbsent(nick.toLowerCase(Locale.ROOT), k -> CompletableFuture.supplyAsync(() -> uuidOf(k)))
            .thenCompose(id -> id == null ? CompletableFuture.completedFuture(null) : byUuid(id));
      }
   }

   private static UUID uuidOf(String nick) {
      try {
         var res = HTTP.send(
            HttpRequest.newBuilder(URI.create("https://api.mojang.com/users/profiles/minecraft/" + URLEncoder.encode(nick, StandardCharsets.UTF_8)))
               .timeout(Duration.ofSeconds(10L))
               .GET()
               .build(),
            BodyHandlers.ofString()
         );
         if (res.statusCode() != 200) {
            return null;
         } else {
            String raw = JsonParser.parseString(res.body()).getAsJsonObject().get("id").getAsString();
            return UUID.fromString(raw.replaceFirst("(\\w{8})(\\w{4})(\\w{4})(\\w{4})(\\w{12})", "$1-$2-$3-$4-$5"));
         }
      } catch (Exception e) {
         return null;
      }
   }

   private static int[] download(UUID id) {
      try {
         String url = "https://sessionserver.mojang.com/session/minecraft/profile/" + id.toString().replace("-", "");
         var res = HTTP.send(HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(10L)).GET().build(), BodyHandlers.ofString());
         if (res.statusCode() != 200) {
            return null;
         } else {
            String textures = null;

            for (JsonElement e : JsonParser.parseString(res.body()).getAsJsonObject().getAsJsonArray("properties")) {
               JsonObject o = e.getAsJsonObject();
               if ("textures".equals(o.get("name").getAsString())) {
                  textures = new String(Base64.getDecoder().decode(o.get("value").getAsString()), StandardCharsets.UTF_8);
               }
            }

            JsonObject tex = textures == null ? null : JsonParser.parseString(textures).getAsJsonObject().getAsJsonObject("textures");
            if (tex == null || !tex.has("SKIN")) {
               return null;
            } else {
               String skinUrl = tex.getAsJsonObject("SKIN").get("url").getAsString().replace("http://", "https://");
               var img = HTTP.send(HttpRequest.newBuilder(URI.create(skinUrl)).timeout(Duration.ofSeconds(10L)).GET().build(), BodyHandlers.ofByteArray());
               return img.statusCode() == 200 ? read(new ByteArrayInputStream(img.body())) : null;
            }
         }
      } catch (Exception e) {
         return null;
      }
   }

   /** The built-in default skin for this UUID (Steve, Alex, ...). */
   public static int[] defaultSkin(UUID id) {
      try (InputStream in = Minecraft.getInstance().getResourceManager().open(DefaultPlayerSkin.get(id).body().texturePath())) {
         return read(in);
      } catch (Exception e) {
         return null;
      }
   }

   public static boolean slim(int[] skin) {
      return com.creatorlauncher.badges.pet.ChibiFrames.isSlim(skin);
   }

   /** 64x64 ARGB pixels; old 64x32 skins are converted. */
   public static int[] read(InputStream in) throws java.io.IOException {
      try (NativeImage img = NativeImage.read(in)) {
         int w = img.getWidth();
         int h = img.getHeight();
         if (w != 64 || h != 64 && h != 32) {
            return null;
         } else {
            int[] px = new int[64 * h];

            for (int y = 0; y < h; y++) {
               for (int x = 0; x < 64; x++) {
                  px[y * 64 + x] = img.getPixel(x, y);
               }
            }

            return com.creatorlauncher.badges.pet.ChibiFrames.fixLegacy(px, h);
         }
      }
   }
}
