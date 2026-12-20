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

   public static CompletableFuture<String> refreshCosmetics() {
      return call("GET", "/cosmetics").thenApply(o -> {
         if (o != null && o.has("pet")) {
            pet = o.get("pet").getAsString();
         }

         return pet;
      });
   }

   public static CompletableFuture<String> setPet(String id) {
      pet = id == null ? "" : id;
      return call("POST", "/cosmetics?pet=" + (pet.isEmpty() ? "none" : pet)).thenApply(o -> {
         if (o != null && o.has("pet")) {
            pet = o.get("pet").getAsString();
         }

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
