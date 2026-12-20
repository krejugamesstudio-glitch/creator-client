package com.creatorlauncher.badges;

import java.util.List;
import java.util.Locale;

public final class Cosmetics {
   public static final List<String> SUBS = List.of("pets", "statrack");
   // The puppy is left out for now. The chibi is the one limited item: for the first players of Creator Client.
   public static final List<Cosmetics.Item> ITEMS = List.of(
      new Cosmetics.Item("chibi", "pets", Cosmetics.Rarity.LIMITED, true),
      new Cosmetics.Item("fox", "pets", Cosmetics.Rarity.LEGENDARY),
      new Cosmetics.Item("axolotl", "pets", Cosmetics.Rarity.EPIC),
      new Cosmetics.Item("bee", "pets", Cosmetics.Rarity.RARE),
      new Cosmetics.Item("kitten", "pets", Cosmetics.Rarity.UNCOMMON),
      new Cosmetics.Item("chick", "pets", Cosmetics.Rarity.COMMON),
      new Cosmetics.Item("st-kills", "statrack", Cosmetics.Rarity.LEGENDARY),
      new Cosmetics.Item("st-blocks", "statrack", Cosmetics.Rarity.EPIC),
      new Cosmetics.Item("st-wins", "statrack", Cosmetics.Rarity.RARE),
      new Cosmetics.Item("st-time", "statrack", Cosmetics.Rarity.UNCOMMON),
      new Cosmetics.Item("st-deaths", "statrack", Cosmetics.Rarity.COMMON)
   );

   private Cosmetics() {
   }

   public static int mix(int argb, int toward, float k) {
      int r = (int)((argb >> 16 & 0xFF) * (1.0F - k) + (toward >> 16 & 0xFF) * k);
      int g = (int)((argb >> 8 & 0xFF) * (1.0F - k) + (toward >> 8 & 0xFF) * k);
      int b = (int)((argb & 0xFF) * (1.0F - k) + (toward & 0xFF) * k);
      return 0xFF000000 | r << 16 | g << 8 | b;
   }

   public record Item(String id, String sub, Cosmetics.Rarity rarity, boolean ready) {
      Item(String id, String sub, Cosmetics.Rarity rarity) {
         this(id, sub, rarity, false);
      }

      public String key() {
         return "creatorbadges.item." + this.id.replace('-', '_');
      }

      /** Its description, or "coming soon" for items without a model yet. */
      public String descKey() {
         return this.ready ? "creatorbadges.desc." + this.id.replace('-', '_') : "creatorbadges.desc.soon";
      }
   }

   public static enum Rarity {
      LIMITED(0, 0xFF19B7A6),
      LEGENDARY(1500, 0xFFF2B01E),
      EPIC(700, 0xFFA33EE8),
      RARE(250, 0xFF3A6CF0),
      UNCOMMON(150, 0xFF3CBF3C),
      COMMON(100, 0xFFB9B9B9),
      DEFAULT(0, 0xFF8A8A8A);

      public final int price;
      public final int color;

      private Rarity(int price, int color) {
         this.price = price;
         this.color = color;
      }

      public String key() {
         return "creatorbadges.rarity." + this.name().toLowerCase(Locale.ROOT);
      }
   }
}
