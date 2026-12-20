package com.creatorlauncher.badges;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import net.fabricmc.loader.api.FabricLoader;

/**
 * Settings that only the game needs (kept in config/creatorlauncher/mod.json):
 * whether other players' badges show, and on which side of the menu our buttons sit.
 * The badge and pet choices live in the launcher (see LauncherLink) so both places stay the same.
 */
public final class ModConfig {
   private static boolean showOthers = true;
   /** "auto" = left when Essential is installed (it uses the right side), otherwise right. */
   private static String side = "auto";

   private ModConfig() {
   }

   private static Path file() {
      return FabricLoader.getInstance().getConfigDir().resolve("creatorlauncher").resolve("mod.json");
   }

   public static void load() {
      try {
         JsonObject o = JsonParser.parseString(Files.readString(file(), StandardCharsets.UTF_8)).getAsJsonObject();
         if (o.has("showOthers")) {
            showOthers = o.get("showOthers").getAsBoolean();
         }

         if (o.has("buttonsSide")) {
            String s = o.get("buttonsSide").getAsString();
            side = s.equals("left") || s.equals("right") ? s : "auto";
         }
      } catch (Exception ignored) {
         // first start: defaults
      }
   }

   private static void save() {
      try {
         JsonObject o = new JsonObject();
         o.addProperty("showOthers", showOthers);
         o.addProperty("buttonsSide", side);
         Files.createDirectories(file().getParent());
         Files.writeString(file(), o.toString(), StandardCharsets.UTF_8);
      } catch (Exception e) {
         CreatorBadges.LOGGER.warn("Could not save {}", file(), e);
      }
   }

   public static boolean showOthers() {
      return showOthers;
   }

   public static void setShowOthers(boolean value) {
      showOthers = value;
      save();
   }

   public static boolean essential() {
      FabricLoader l = FabricLoader.getInstance();
      return l.isModLoaded("essential") || l.isModLoaded("essential-container");
   }

   public static boolean buttonsLeft() {
      return side.equals("left") || side.equals("auto") && essential();
   }

   public static void setButtonsLeft(boolean left) {
      side = left ? "left" : "right";
      save();
   }
}
