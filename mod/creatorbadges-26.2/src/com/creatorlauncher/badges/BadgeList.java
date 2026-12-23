package com.creatorlauncher.badges;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Collection;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.ChatFormatting;
import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.FontDescription;
import net.minecraft.network.chat.MutableComponent;
import net.minecraft.network.chat.Style;
import net.minecraft.network.chat.FontDescription.Resource;
import net.minecraft.resources.Identifier;

public final class BadgeList {
   private static final Map<String, String> GLYPHS = Map.of("youtube", "\ue001", "tiktok", "\ue002", "kick", "\ue003");
   /** A 2 px gap between the icon and the nick (a space from the badge font). */
   private static final String GAP = "\ue010";
   private static final Map<String, Pattern> LINKS = Map.of(
      "youtube", Pattern.compile("^https://(www\\.)?youtube\\.com/[^\\s]*$"), "tiktok", Pattern.compile("^https://(www\\.)?tiktok\\.com/@[A-Za-z0-9._]+/?$"),
      "kick", Pattern.compile("^https://(www\\.)?kick\\.com/[A-Za-z0-9_-]+/?$")
   );
   private static final FontDescription FONT = new Resource(Identifier.fromNamespaceAndPath("creatorbadges", "badge"));
   private static final Map<UUID, BadgeList.Entry> BY_UUID = new ConcurrentHashMap<>();

   private BadgeList() {
   }

   public static void load() {
      BY_UUID.clear();
      Path file = FabricLoader.getInstance().getConfigDir().resolve("creatorlauncher").resolve("badges.json");
      if (!Files.isRegularFile(file)) {
         CreatorBadges.LOGGER.info("No badge list found at {}", file);
      } else {
         try (Reader reader = Files.newBufferedReader(file, StandardCharsets.UTF_8)) {
            JsonObject root = JsonParser.parseReader(reader).getAsJsonObject();

            for (JsonElement element : root.getAsJsonArray("players")) {
               JsonObject o = element.getAsJsonObject();

               try {
                  UUID id = UUID.fromString(o.get("uuid").getAsString());
                  String name = o.has("name") ? o.get("name").getAsString() : "";
                  String url = o.has("url") ? o.get("url").getAsString() : (o.has("youtube") ? o.get("youtube").getAsString() : "");
                  String platform = o.has("platform") ? o.get("platform").getAsString().toLowerCase(Locale.ROOT) : platformOf(url);
                  if (GLYPHS.containsKey(platform)) {
                     if (!isLink(platform, url)) {
                        url = "";
                     }

                     BY_UUID.put(id, new BadgeList.Entry(id, name, platform, url));
                  }
               } catch (Exception var11) {
                  CreatorBadges.LOGGER.warn("Skipping a bad badge entry: {}", o);
               }
            }

            CreatorBadges.LOGGER.info("Loaded {} creator badge(s)", BY_UUID.size());
         } catch (Exception var13) {
            CreatorBadges.LOGGER.warn("Could not read the badge list", var13);
         }
      }
   }

   public static boolean has(UUID id) {
      if (id == null || !BY_UUID.containsKey(id)) {
         return false;
      } else {
         // other players' badges can be switched off in Ustawienia; your own follows the launcher setting
         return ModConfig.showOthers() || id.equals(selfId());
      }
   }

   private static UUID selfId() {
      try {
         return Minecraft.getInstance().getUser().getProfileId();
      } catch (Exception e) {
         return null;
      }
   }

   /** Puts (or takes away) your own badge after it was changed in the game. `self` is {uuid, name, platform, url} or null. */
   public static void setSelf(JsonObject self) {
      UUID me = selfId();
      if (self == null) {
         if (me != null) {
            BY_UUID.remove(me);
         }
      } else {
         try {
            UUID id = UUID.fromString(self.get("uuid").getAsString());
            String platform = self.get("platform").getAsString().toLowerCase(Locale.ROOT);
            String url = self.has("url") ? self.get("url").getAsString() : "";
            if (GLYPHS.containsKey(platform)) {
               BY_UUID.put(id, new BadgeList.Entry(id, self.has("name") ? self.get("name").getAsString() : "", platform, isLink(platform, url) ? url : ""));
            }
         } catch (Exception e) {
            CreatorBadges.LOGGER.warn("Bad own badge from the launcher: {}", self);
         }
      }
   }

   public static Optional<BadgeList.Entry> get(UUID id) {
      return Optional.ofNullable(id == null ? null : BY_UUID.get(id));
   }

   public static Optional<BadgeList.Entry> byName(String name) {
      String wanted = name.toLowerCase(Locale.ROOT);
      return BY_UUID.values().stream().filter(e -> e.name().toLowerCase(Locale.ROOT).equals(wanted)).findFirst();
   }

   public static Collection<String> names() {
      return BY_UUID.values().stream().map(BadgeList.Entry::name).filter(n -> !n.isEmpty()).toList();
   }

   public static boolean isLink(String platform, String url) {
      Pattern p = LINKS.get(platform);
      return p != null && url != null && p.matcher(url).matches();
   }

   private static String platformOf(String url) {
      for (Map.Entry<String, Pattern> e : LINKS.entrySet()) {
         if (url != null && e.getValue().matcher(url).matches()) {
            return e.getKey();
         }
      }

      return "";
   }

   public static Component withBadge(UUID id, Component name) {
      BadgeList.Entry entry = BY_UUID.get(id);
      if (entry == null) {
         return name;
      } else {
         MutableComponent badge = Component.literal(GLYPHS.get(entry.platform()) + GAP)
            // the icon has its own small shadow in the texture, so the game must not add another one
            .setStyle(Style.EMPTY.withFont(FONT).withColor(ChatFormatting.WHITE).withShadowColor(0));
         return Component.empty().append(badge).append(name);
      }
   }

   public record Entry(UUID uuid, String name, String platform, String url) {
   }
}
