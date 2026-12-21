package com.creatorlauncher.badges;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import net.minecraft.util.FormattedCharSequence;

/**
 * A player's card (Wizytowka) drawn in the game: the same parts as in the launcher.
 * The style band on top with the face, nick, pronouns and linked accounts; the bio; three badges that upgrade by
 * themselves (playtime, coins spent, gifts claimed); what the player wears.
 */
public final class CardView {
   public static final int W = 272;
   private static final String[] TIERS = {"none", "wood", "stone", "iron", "gold", "diamond", "netherite"};
   private static final String[] BADGES = {"playtime", "coins", "gifts"};
   private static final int[][] STEPS = {
      {60, 600, 3000, 6000, 15000, 30000}, // minutes in the game
      {100, 500, 1000, 2500, 5000, 10000}, // coins spent
      {1, 7, 30, 60, 100, 365}, // gifts claimed
   };

   private CardView() {
   }

   private static String str(JsonObject o, String k) {
      JsonElement e = o == null ? null : o.get(k);
      return e != null && e.isJsonPrimitive() ? e.getAsString() : "";
   }

   private static int num(JsonObject o, String k) {
      try {
         JsonElement e = o == null ? null : o.get(k);
         return e != null && e.isJsonPrimitive() ? e.getAsInt() : 0;
      } catch (Exception err) {
         return 0;
      }
   }

   private static JsonObject obj(JsonObject o, String k) {
      JsonElement e = o == null ? null : o.get(k);
      return e instanceof JsonObject j ? j : new JsonObject();
   }

   /** The colours of the style band: base, a second colour for its lower half, an accent. */
   private static int[] style(String id) {
      return switch (id) {
         case "ocean" -> new int[]{0xFF1F8FC4, 0xFF0B3C6B, 0x30FFFFFF};
         case "nether" -> new int[]{0xFF8A2424, 0xFF2E0808, 0x66FF8C14};
         case "end" -> new int[]{0xFF2B1840, 0xFF0A0612, 0xFFE9D2FF};
         case "gold" -> new int[]{0xFFF8D84A, 0xFFA8790E, 0x66FFFFFF};
         case "glitch" -> new int[]{0xFF101418, 0xFF0A0C10, 0xFF28E6FF};
         default -> new int[]{0xFF474747, 0xFF262626, 0x18FFFFFF};
      };
   }

   /** Draws the card at x, y; returns its height. */
   public static int draw(GuiGraphicsExtractor g, Font font, JsonObject c, int x, int y) {
      JsonObject card = obj(c, "card");
      JsonObject stats = obj(c, "stats");
      JsonObject eq = obj(c, "equipped");
      String styleId = str(card, "style");
      int[] st = style(styleId);
      int w = W;
      List<FormattedCharSequence> bio = font.split(str(card, "bio").isEmpty()
         ? Component.translatable("creatorbadges.card.noBio").withColor(0x8A8A8A)
         : Component.literal(str(card, "bio")), w - 16);
      if (bio.size() > 4) {
         bio = bio.subList(0, 4);
      }
      int bandH = 58;
      int bioH = bio.size() * 10 + 10;
      int h = bandH + bioH + 14 + 58 + 14 + 18 + 6;

      // frame and the style band (two halves blended in steps, like pixel art)
      g.fill(x - 2, y - 2, x + w + 2, y + h + 2, 0xFF000000);
      g.fill(x, y, x + w, y + h, 0xF01E1E1E);
      for (int i = 0; i < bandH; i += 2) {
         g.fill(x, y + i, x + w, y + Math.min(bandH, i + 2), Cosmetics.mix(st[0], st[1], i / (float)bandH));
      }
      switch (styleId) {
         case "end" -> {
            int[][] stars = {{30, 8}, {120, 14}, {200, 6}, {240, 30}, {160, 42}, {90, 36}};
            for (int[] s : stars) {
               g.fill(x + s[0], y + s[1], x + s[0] + 1, y + s[1] + 1, st[2]);
            }
         }
         case "glitch" -> {
            g.fill(x + 40, y, x + 43, y + bandH, 0x55FF28C8);
            g.fill(x + 180, y, x + 182, y + bandH, 0x5528E6FF);
            g.fill(x, y + 24, x + w, y + 28, 0x332850FF);
            for (int i = 1; i < bandH; i += 3) {
               g.fill(x, y + i, x + w, y + i + 1, 0x40000000);
            }
         }
         case "nether" -> g.fill(x + w - 70, y + bandH - 14, x + w, y + bandH, st[2]);
         case "ocean" -> {
            for (int i = 6; i < bandH; i += 12) {
               g.fill(x, y + i, x + w, y + i + 1, st[2]);
            }
         }
         case "gold" -> g.fill(x + 120, y, x + 132, y + bandH, st[2]);
         default -> {
         }
      }
      g.fill(x, y + bandH - 2, x + w, y + bandH, 0x66000000);

      // face, nick (bigger), online, pronouns, accounts
      Faces.draw(g, str(c, "uuid"), x + 10, y + 10, 38);
      String name = str(c, "name");
      g.pose().pushMatrix();
      g.pose().translate(x + 58, y + 10);
      g.pose().scale(1.5F, 1.5F);
      g.text(font, name, 0, 0, 0xFFFFFFFF, true);
      g.pose().popMatrix();
      int nameW = (int)(font.width(name) * 1.5F);
      Faces.dot(g, x + 58 + nameW + 5, y + 13, c.has("online") && c.get("online").getAsBoolean());
      int ly = y + 26;
      String pron = str(card, "pronouns");
      if (!pron.isEmpty()) {
         int pw = font.width(pron) + 6;
         g.fill(x + 58, ly, x + 58 + pw, ly + 11, 0x80000000);
         g.text(font, pron, x + 61, ly + 2, 0xFFFFFFFF, false);
         ly += 13;
      }
      JsonElement socials = card.get("socials");
      if (socials instanceof JsonArray arr) {
         int sx = x + 58;
         for (JsonElement e : arr) {
            if (!(e instanceof JsonObject s)) {
               continue;
            }
            String platform = str(s, "platform");
            String label = (platform.equals("youtube") ? "▶ " : "♪ ") + (str(s, "name").isEmpty() ? platform : str(s, "name"));
            int lw = font.width(label) + 6;
            if (sx + lw > x + w - 6) {
               break;
            }
            g.fill(sx, ly, sx + lw, ly + 11, 0x99000000);
            g.text(font, label, sx + 3, ly + 2, platform.equals("youtube") ? 0xFFFF6B6B : 0xFF7FEFEF, false);
            sx += lw + 4;
         }
      }

      // bio
      int by = y + bandH;
      g.fill(x, by, x + w, by + bioH, 0xFF232323);
      for (int i = 0; i < bio.size(); i++) {
         g.text(font, bio.get(i), x + 8, by + 5 + i * 10, 0xFFE6E6E6, false);
      }

      // badges
      int sy = by + bioH + 3;
      g.text(font, Component.translatable("creatorbadges.card.badges"), x + 8, sy, 0xFFA8A8A8, false);
      int cy = sy + 11;
      int cw = (w - 8 * 4) / 3;
      int[] values = {num(stats, "playMinutes"), num(stats, "coinsSpent"), num(stats, "gifts")};
      for (int i = 0; i < 3; i++) {
         int cx = x + 8 + i * (cw + 8);
         int v = Math.max(0, values[i]);
         int tier = 0;
         for (int s : STEPS[i]) {
            if (v >= s) {
               tier++;
            }
         }
         int prev = tier == 0 ? 0 : STEPS[i][tier - 1];
         float pct = tier >= STEPS[i].length ? 1.0F : Math.max(0.0F, Math.min(1.0F, (v - prev) / (float)(STEPS[i][tier] - prev)));
         Ui.tile(g, cx, cy, cw, 56, 0xFF2A2A2A);
         Identifier icon = Identifier.fromNamespaceAndPath("creatorbadges", "textures/gui/badges/" + BADGES[i] + "-" + tier + ".png");
         g.blit(RenderPipelines.GUI_TEXTURED, icon, cx + (cw - 24) / 2, cy + 3, 0.0F, 0.0F, 24, 24, 24, 24, 24, 24);
         Component label = Component.translatable("creatorbadges.card.badge." + BADGES[i]);
         g.centeredText(font, label, cx + cw / 2, cy + 28, tier > 0 ? 0xFFFFFFFF : 0xFF8A8A8A);
         String val = switch (i) {
            case 0 -> Component.translatable("creatorbadges.card.hours", v / 60).getString();
            case 1 -> Component.translatable("creatorbadges.card.coins", v).getString();
            default -> Component.translatable("creatorbadges.card.gifts", v).getString();
         };
         String tierName = Component.translatable("creatorbadges.card.tier." + TIERS[tier]).getString();
         String small = font.width(tierName + " · " + val) <= cw - 4 ? tierName + " · " + val : tierName;
         g.centeredText(font, small, cx + cw / 2, cy + 38, 0xFFB0B0B0);
         g.fill(cx + 6, cy + 49, cx + cw - 6, cy + 52, 0xFF151515);
         g.fill(cx + 6, cy + 49, cx + 6 + Math.round((cw - 12) * pct), cy + 52, 0xFF4FD84F);
      }

      // what the player wears
      int wy = cy + 56 + 4;
      g.text(font, Component.translatable("creatorbadges.card.worn"), x + 8, wy, 0xFFA8A8A8, false);
      int chipX = x + 8;
      int chipY = wy + 11;
      List<Cosmetics.Item> worn = new ArrayList<>();
      for (Cosmetics.Item it : Cosmetics.ITEMS) {
         if (it.id().equals(str(eq, "pet")) || it.id().equals(str(eq, "statrack"))) {
            worn.add(it);
         }
      }
      if (worn.isEmpty()) {
         g.text(font, Component.translatable("creatorbadges.card.nothing"), chipX, chipY + 2, 0xFF8A8A8A, false);
      }
      for (Cosmetics.Item it : worn) {
         String label = Component.translatable(it.key()).getString();
         if (it.sub().equals("statrack")) {
            label += " " + Component.translatable("creatorbadges.card.kills", num(eq, "statrackKills")).getString();
         }
         int lw = font.width(label) + 8;
         g.fill(chipX, chipY, chipX + lw, chipY + 13, it.rarity().color);
         g.fill(chipX + 1, chipY + 1, chipX + lw - 1, chipY + 12, 0xFF333333);
         g.text(font, label, chipX + 4, chipY + 3, 0xFFFFFFFF, false);
         chipX += lw + 4;
      }
      return h;
   }

   /** The card's height for a card without drawing it (for centring on the screen). */
   public static int height(Font font, JsonObject c) {
      String bio = str(obj(c, "card"), "bio");
      int lines = Math.min(4, font.split(bio.isEmpty() ? Component.translatable("creatorbadges.card.noBio") : Component.literal(bio), W - 16).size());
      return 58 + lines * 10 + 10 + 14 + 58 + 14 + 18 + 6;
   }
}
