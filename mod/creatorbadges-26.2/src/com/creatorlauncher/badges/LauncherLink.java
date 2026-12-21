package com.creatorlauncher.badges;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpClient.Builder;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse.BodyHandlers;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CompletableFuture;
import net.fabricmc.loader.api.FabricLoader;

public final class LauncherLink {
   private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2L)).proxy(Builder.NO_PROXY).build();
   private static volatile LauncherLink.Wallet wallet;
   private static volatile String pet = "";
   private static volatile String statrack = "";
   private static volatile String chibiNick = "";
   private static volatile int midasKills;
   private static volatile int glitchKills;
   private static volatile String cosmeticsUrl = "";
   private static volatile java.util.Set<String> owned = java.util.Set.of("chibi");
   private static volatile boolean offline;
   private static volatile LauncherLink.Settings settings;

   private LauncherLink() {
   }

   public static LauncherLink.Wallet wallet() {
      return wallet;
   }

   public static boolean offline() {
      return offline;
   }

   private static LauncherLink.Target target() {
      Path file = FabricLoader.getInstance().getConfigDir().resolve("creatorlauncher").resolve("launcher.json");

      try {
         JsonObject o = JsonParser.parseString(Files.readString(file, StandardCharsets.UTF_8)).getAsJsonObject();
         return new LauncherLink.Target(o.get("port").getAsInt(), o.get("token").getAsString());
      } catch (Exception var2) {
         return null;
      }
   }

   private static CompletableFuture<JsonObject> call(String method, String path) {
      LauncherLink.Target t = target();
      if (t == null) {
         offline = true;
         return CompletableFuture.completedFuture(null);
      } else {
         HttpRequest req = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + t.port() + path))
            .timeout(Duration.ofSeconds(4L))
            .header("X-Token", t.token())
            .method(method, BodyPublishers.noBody())
            .build();
         return HTTP.sendAsync(req, BodyHandlers.ofString(StandardCharsets.UTF_8)).thenApply(res -> {
            if (res.statusCode() != 200) {
               throw new IllegalStateException("HTTP " + res.statusCode());
            } else {
               offline = false;
               return JsonParser.parseString(res.body()).getAsJsonObject();
            }
         }).exceptionally(err -> {
            offline = true;
            return null;
         });
      }
   }

   private static LauncherLink.Wallet parse(JsonObject o) {
      List<LauncherLink.Offer> offers = new ArrayList<>();
      JsonElement arr = o.get("offers");
      if (arr instanceof JsonArray) {
         for (JsonElement e : (JsonArray)arr) {
            JsonObject x = e.getAsJsonObject();
            offers.add(new LauncherLink.Offer(x.get("id").getAsString(), x.get("coins").getAsInt(), x.get("pln").getAsDouble(), x.get("lockedIn").getAsLong()));
         }
      }

      return new LauncherLink.Wallet(
         o.has("coins") ? o.get("coins").getAsInt() : 0,
         o.has("giftIn") ? o.get("giftIn").getAsLong() : 0L,
         o.has("giftFirst") && o.get("giftFirst").getAsBoolean(),
         o.has("topChance") ? o.get("topChance").getAsInt() : 1,
         offers,
         System.currentTimeMillis()
      );
   }

   public static CompletableFuture<LauncherLink.Wallet> refresh() {
      return call("GET", "/wallet").thenApply(o -> {
         if (o != null) {
            wallet = parse(o);
         }

         return wallet;
      });
   }

   public static CompletableFuture<LauncherLink.GiftResult> claimGift() {
      return call("POST", "/gift").thenApply(o -> {
         if (o == null) {
            return new LauncherLink.GiftResult(0, "OFFLINE");
         } else {
            if (o.has("wallet")) {
               wallet = parse(o.getAsJsonObject("wallet"));
            }

            return o.has("error") ? new LauncherLink.GiftResult(0, o.get("error").getAsString()) : new LauncherLink.GiftResult(o.get("added").getAsInt(), null);
         }
      });
   }

   public static String pet() {
      return pet;
   }

   public static String statrack() {
      return statrack;
   }

   /** The nick whose skin the chibi wears ("" = your own skin). */
   public static String chibiNick() {
      return chibiNick;
   }

   public static int midasKills() {
      return midasKills;
   }

   public static int glitchKills() {
      return glitchKills;
   }

   /** The cosmetics server that shares the Midas gold with other players ("" = not set up). */
   public static String cosmeticsUrl() {
      return cosmeticsUrl;
   }

   private static void applyCosmetics(JsonObject o) {
      if (o != null) {
         if (o.has("pet")) {
            pet = o.get("pet").getAsString();
         }

         if (o.has("statrack")) {
            statrack = o.get("statrack").getAsString();
         }

         if (o.has("chibiNick")) {
            chibiNick = o.get("chibiNick").getAsString();
         }

         if (o.has("midasKills")) {
            midasKills = Math.max(midasKills, o.get("midasKills").getAsInt());
         }

         if (o.has("glitchKills")) {
            glitchKills = Math.max(glitchKills, o.get("glitchKills").getAsInt());
         }

         if (o.get("owned") instanceof JsonArray arr) {
            java.util.Set<String> set = new java.util.HashSet<>();
            for (JsonElement e : arr) {
               set.add(e.getAsString());
            }
            owned = java.util.Set.copyOf(set);
         }

         if (o.has("cosmeticsUrl")) {
            cosmeticsUrl = o.get("cosmeticsUrl").getAsString();
         }
      }
   }

   public static java.util.Set<String> owned() {
      return owned;
   }

   /** Buys with coins (the launcher takes them). Answers "" when bought, else the error code (NOT_ENOUGH, ...). */
   public static CompletableFuture<String> buy(String id) {
      return social("POST", "/buy?id=" + enc(id), null).thenApply(o -> {
         if (o == null) {
            return "OFFLINE";
         }
         applyCosmetics(o);
         refresh();
         return o.has("ok") ? "" : o.has("error") ? o.get("error").getAsString() + (o.has("need") ? ":" + o.get("need").getAsInt() : "") : "OFFLINE";
      });
   }

   public static CompletableFuture<String> refreshCosmetics() {
      return call("GET", "/cosmetics").thenApply(o -> {
         applyCosmetics(o);
         return pet;
      });
   }

   public static CompletableFuture<String> setStatrack(String id) {
      statrack = id == null ? "" : id;
      return call("POST", "/cosmetics?statrack=" + (statrack.isEmpty() ? "none" : statrack)).thenApply(o -> {
         applyCosmetics(o);
         return statrack;
      });
   }

   public static CompletableFuture<String> setChibiNick(String nick) {
      chibiNick = nick == null ? "" : nick;
      return call("POST", "/cosmetics?chibiNick=" + java.net.URLEncoder.encode(chibiNick, StandardCharsets.UTF_8)).thenApply(o -> {
         applyCosmetics(o);
         return chibiNick;
      });
   }

   /** One more kill for the statrack worn: counted at once here, saved by the launcher. */
   public static void addKill() {
      if ("glitch".equals(statrack)) {
         glitchKills++;
      } else if ("midas".equals(statrack)) {
         midasKills++;
      } else {
         return;
      }

      call("POST", "/kill?add=1").thenAccept(o -> {
         if (o != null) {
            if (o.has("midasKills")) {
               midasKills = Math.max(midasKills, o.get("midasKills").getAsInt());
            }

            if (o.has("glitchKills")) {
               glitchKills = Math.max(glitchKills, o.get("glitchKills").getAsInt());
            }
         }
      });
   }

   public static CompletableFuture<String> setPet(String id) {
      pet = id == null ? "" : id;
      return call("POST", "/cosmetics?pet=" + (pet.isEmpty() ? "none" : pet)).thenApply(o -> {
         applyCosmetics(o);
         return pet;
      });
   }

   /** The badge settings from the launcher (null until the first answer, or when the game was not started by it). */
   public static LauncherLink.Settings settings() {
      return settings;
   }

   public static CompletableFuture<LauncherLink.Settings> refreshSettings() {
      return call("GET", "/settings").thenApply(LauncherLink::applySettings);
   }

   /** Changes the badge from the game: on/off and/or the platform. The launcher saves it, so its Settings page shows the same. */
   public static CompletableFuture<LauncherLink.Settings> setBadge(Boolean show, String platform) {
      StringBuilder q = new StringBuilder();
      if (show != null) {
         q.append("showOwnBadge=").append(show ? "1" : "0");
      }

      if (platform != null) {
         q.append(q.isEmpty() ? "" : "&").append("badgePlatform=").append(platform);
      }

      return call("POST", "/settings?" + q).thenApply(LauncherLink::applySettings);
   }

   private static LauncherLink.Settings applySettings(JsonObject o) {
      if (o == null || !o.has("showOwnBadge")) {
         return settings;
      } else {
         List<String> linked = new ArrayList<>();
         if (o.get("linked") instanceof JsonArray arr) {
            for (JsonElement e : arr) {
               linked.add(e.getAsString());
            }
         }

         settings = new LauncherLink.Settings(
            o.get("showOwnBadge").getAsBoolean(), o.has("badgePlatform") ? o.get("badgePlatform").getAsString() : "", List.copyOf(linked)
         );
         // our own badge changes right away, without restarting the game
         JsonElement self = o.get("self");
         BadgeList.setSelf(self instanceof JsonObject so ? so : null);
         return settings;
      }
   }

   public static CompletableFuture<Boolean> open(String page) {
      return call("POST", "/open?page=" + page).thenApply(o -> o != null);
   }

   // ---------- friends, chat and cards (the launcher holds the sign-in and talks to the server) ----------
   /** Like call(), but an answer with an error code still comes back as JSON ({"error": ...}); null only when the launcher is not there. */
   private static CompletableFuture<JsonObject> social(String method, String path, String body) {
      LauncherLink.Target t = target();
      if (t == null) {
         return CompletableFuture.completedFuture(null);
      }
      HttpRequest req = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + t.port() + path))
         .timeout(Duration.ofSeconds(8L))
         .header("X-Token", t.token())
         .header("Content-Type", "text/plain; charset=utf-8")
         .method(method, body == null ? BodyPublishers.noBody() : BodyPublishers.ofString(body, StandardCharsets.UTF_8))
         .build();
      return HTTP.sendAsync(req, BodyHandlers.ofString(StandardCharsets.UTF_8)).thenApply(res -> {
         JsonObject o = JsonParser.parseString(res.body()).getAsJsonObject();
         if (res.statusCode() != 200 && !o.has("error")) {
            o.addProperty("error", "HTTP_" + res.statusCode());
         }
         return o;
      }).exceptionally(err -> null);
   }

   private static String enc(String v) {
      return java.net.URLEncoder.encode(v == null ? "" : v, StandardCharsets.UTF_8);
   }

   public static CompletableFuture<JsonObject> friends() {
      return social("GET", "/social/friends", null);
   }

   public static CompletableFuture<JsonObject> card(String nick) {
      return social("GET", "/social/card?name=" + enc(nick), null);
   }

   public static CompletableFuture<JsonObject> messages(String uuid, long after) {
      return social("GET", "/social/messages?with=" + enc(uuid) + "&after=" + after, null);
   }

   public static CompletableFuture<JsonObject> send(String uuid, String text) {
      return social("POST", "/social/send?to=" + enc(uuid), text);
   }

   public static CompletableFuture<JsonObject> addFriend(String nick) {
      return social("POST", "/social/add?name=" + enc(nick), null);
   }

   public static CompletableFuture<JsonObject> acceptFriend(String uuid) {
      return social("POST", "/social/accept?uuid=" + enc(uuid), null);
   }

   public static CompletableFuture<JsonObject> removeFriend(String uuid) {
      return social("POST", "/social/remove?uuid=" + enc(uuid), null);
   }

   public static String time(long ms) {
      long s = Math.max(0L, ms / 1000L);
      return s >= 3600L ? String.format("%d:%02d:%02d", s / 3600L, s / 60L % 60L, s % 60L) : String.format("%d:%02d", s / 60L, s % 60L);
   }

   public static String pln(double v) {
      return String.format(Locale.ROOT, "%.2f", v).replace('.', ',') + " PLN";
   }

   public record Settings(boolean showOwnBadge, String badgePlatform, List<String> linked) {
   }

   public record GiftResult(int added, String error) {
   }

   public record Offer(String id, int coins, double pln, long lockedIn) {
   }

   private record Target(int port, String token) {
   }

   public record Wallet(int coins, long giftIn, boolean giftFirst, int topChance, List<LauncherLink.Offer> offers, long fetchedAt) {
      public long giftLeft() {
         return Math.max(0L, this.giftIn - (System.currentTimeMillis() - this.fetchedAt));
      }

      public long lockLeft(LauncherLink.Offer o) {
         return Math.max(0L, o.lockedIn() - (System.currentTimeMillis() - this.fetchedAt));
      }

      public LauncherLink.Offer offer(String id) {
         for (LauncherLink.Offer o : this.offers) {
            if (o.id().equals(id)) {
               return o;
            }
         }

         return null;
      }
   }
}
