package com.creatorlauncher.badges;

import java.util.List;
import java.util.Locale;

public final class Cosmetics {
   public static final List<String> SUBS = List.of("pets", "statrack");
   // Only cosmetics that really exist (no empty "coming soon" slots). The chibi is the one limited item, for the
   // first players of Creator Client; Midas is a statrack (the skin turns to gold with kills). The puppy is left out for now.
   public static final List<Cosmetics.Item> ITEMS = List.of(
      new Cosmetics.Item("chibi", "pets", Cosmetics.Rarity.LIMITED, true),
      new Cosmetics.Item("midas", "statrack", Cosmetics.Rarity.EPIC, true),
      new Cosmetics.Item("glitch", "statrack", Cosmetics.Rarity.LEGENDARY, true)
   );

   /** Is this item worn now? Pets and statracks each have their own slot. */
   public static boolean worn(Cosmetics.Item it) {
      return it.sub().equals("pets") ? LauncherLink.pet().equals(it.id()) : LauncherLink.statrack().equals(it.id());
   }

   /** Is it yours? The chibi is everyone's; the rest is bought with coins (in the launcher or the game's wardrobe). */
   public static boolean owned(Cosmetics.Item it) {
      return it.id().equals("chibi") || LauncherLink.owned().contains(it.id());
   }

   /** Puts the item on, or takes it off if it is worn. */
   public static void toggle(Cosmetics.Item it) {
      boolean on = worn(it);
      if (it.sub().equals("pets")) {
         LauncherLink.setPet(on ? "" : it.id());
      } else {
         LauncherLink.setStatrack(on ? "" : it.id());
      }
   }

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
      // prices in coins: Zwykły 100, Rzadki 250, Bardzo rzadki 500, Epicki 1000, Legendarny 2000
      LIMITED(0, 0xFF19B7A6),
      LEGENDARY(2000, 0xFFF2B01E),
      EPIC(1000, 0xFFA33EE8),
      VERY_RARE(500, 0xFF3A6CF0),
      RARE(250, 0xFF3CBF3C),
      COMMON(100, 0xFFB9B9B9),
      DEFAULT(0, 0xFF8A8A8A);

      public final int price;
      public final int color;

      /** Lists go from the most common to the rarest (legendary near the bottom, limited last). */
      public int rank() {
         return switch (this) {
            case DEFAULT -> 0;
            case COMMON -> 1;
            case RARE -> 2;
            case VERY_RARE -> 3;
            case EPIC -> 4;
            case LEGENDARY -> 5;
            case LIMITED -> 6;
         };
      }

      private Rarity(int price, int color) {
         this.price = price;
         this.color = color;
      }

      public String key() {
         return "creatorbadges.rarity." + this.name().toLowerCase(Locale.ROOT);
      }
   }
}
