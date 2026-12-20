package com.creatorlauncher.badges;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;
import net.minecraft.util.FormattedCharSequence;

/**
 * In-game settings (the "Ustawienia" button): categories on the left, rows with a title, a description and a switch on the right.
 * Badge and pet rows change the launcher's settings (the same as in Creator Client); the rest is kept by the mod.
 */
public final class CreatorSettingsScreen extends Screen {
   private static final int BG = 0xF0181818;
   private static final int SIDE = 0xF01D1D1D;
   private static final int LINE = 0xFF0E0E0E;
   private static final int NAV_W = 96;
   private static final int VALUE_W = 78;
   private static final int NICK_W = 100;
   private static final List<String> CATS = List.of("badges", "pet", "menu");
   private final Screen parent;
   private String cat = "badges";
   private int x0;
   private int y0;
   private int pw;
   private int ph;
   private net.minecraft.client.gui.components.EditBox nickBox;

   public CreatorSettingsScreen(Screen parent) {
      super(Component.translatable("creatorbadges.settings.title"));
      this.parent = parent;
   }

   @Override
   protected void init() {
      this.pw = Math.min(this.width - 16, 420);
      this.ph = Math.min(this.height - 16, 236);
      this.x0 = (this.width - this.pw) / 2;
      this.y0 = (this.height - this.ph) / 2;
      this.addRenderableWidget(Button.builder(Component.literal("✕"), b -> this.onClose()).bounds(this.x0 + this.pw - 21, this.y0 + 2, 18, 18).build());
      LauncherLink.refreshSettings();
      LauncherLink.refreshCosmetics();
      this.nickBox = null;
      if (this.cat.equals("pet")) {
         // where the "Nick dla chibi" row is: the second row of this tab
         List<Row> rows = this.rows();
         int y = this.y0 + 44 + this.rowHeight(rows.get(0)) + 6;
         int h = this.rowHeight(rows.get(1));
         this.nickBox = new net.minecraft.client.gui.components.EditBox(this.font, this.contentX() + this.contentW() - 8 - NICK_W, y + h / 2 - 8, NICK_W, 16,
            Component.translatable("creatorbadges.set.chibiNick"));
         this.nickBox.setMaxLength(16);
         this.nickBox.setValue(LauncherLink.chibiNick());
         this.addRenderableWidget(this.nickBox);
      }
   }

   /** Saves the chibi nick if it changed and is a real nick (empty = your own skin). */
   private void saveNick() {
      if (this.nickBox != null) {
         String v = this.nickBox.getValue().trim();
         if (!v.equals(LauncherLink.chibiNick()) && (v.isEmpty() || SkinFetcher.NICK.matcher(v).matches())) {
            LauncherLink.setChibiNick(v);
         }
      }
   }

   private boolean nickBad() {
      String v = this.nickBox == null ? "" : this.nickBox.getValue().trim();
      return !v.isEmpty() && !SkinFetcher.NICK.matcher(v).matches();
   }

   // ---------- rows ----------
   private record Row(String key, BooleanSupplier enabled, Supplier<Component> note, BooleanSupplier on, Supplier<Component> value, Runnable click) {
   }

   private static boolean launcherOk() {
      return LauncherLink.settings() != null && !LauncherLink.offline();
   }

   private static boolean anyLinked() {
      LauncherLink.Settings s = LauncherLink.settings();
      return s != null && !s.linked().isEmpty();
   }

   private static Component needLauncher() {
      return launcherOk() ? null : Component.translatable("creatorbadges.set.needLauncher");
   }

   private static Component needLink() {
      if (!launcherOk()) {
         return needLauncher();
      } else {
         return anyLinked() ? null : Component.translatable("creatorbadges.set.needLink");
      }
   }

   private static Component platformName(String id) {
      return Component.literal(switch (id) {
         case "youtube" -> "YouTube";
         case "tiktok" -> "TikTok";
         default -> "-";
      });
   }

   private List<Row> rows() {
      List<Row> list = new ArrayList<>();
      switch (this.cat) {
         case "badges" -> {
            list.add(new Row("ownBadge", () -> launcherOk() && anyLinked(), CreatorSettingsScreen::needLink,
               () -> LauncherLink.settings() != null && LauncherLink.settings().showOwnBadge() && anyLinked(), null,
               () -> LauncherLink.setBadge(!LauncherLink.settings().showOwnBadge(), null)));
            list.add(new Row("platform", () -> launcherOk() && anyLinked(), CreatorSettingsScreen::needLink, null,
               () -> platformName(LauncherLink.settings() == null ? "" : LauncherLink.settings().badgePlatform()), () -> {
                  List<String> linked = LauncherLink.settings().linked();
                  int i = linked.indexOf(LauncherLink.settings().badgePlatform());
                  LauncherLink.setBadge(true, linked.get((i + 1) % linked.size()));
               }));
            list.add(new Row("others", () -> true, () -> null, ModConfig::showOthers, null, () -> ModConfig.setShowOthers(!ModConfig.showOthers())));
         }
         case "pet" -> {
            list.add(new Row("chibi", CreatorSettingsScreen::launcherOk, CreatorSettingsScreen::needLauncher,
               () -> "chibi".equals(LauncherLink.pet()), null, () -> LauncherLink.setPet("chibi".equals(LauncherLink.pet()) ? "" : "chibi")));
            // a text box sits on the right of this row (see init); no switch
            list.add(new Row("chibiNick", CreatorSettingsScreen::launcherOk,
               () -> launcherOk() ? (this.nickBad() ? Component.translatable("creatorbadges.set.badNick") : null) : needLauncher(), null, null, () -> {
               }));
         }
         default -> list.add(new Row("left", () -> true, () -> null, ModConfig::buttonsLeft, null, () -> ModConfig.setButtonsLeft(!ModConfig.buttonsLeft())));
      }

      return list;
   }

   private int contentX() {
      return this.x0 + NAV_W + 10;
   }

   private int contentW() {
      return this.pw - NAV_W - 18;
   }

   private List<FormattedCharSequence> descLines(Row r) {
      // the text stops before the control on the right: a switch (22 wide) or the platform picker (VALUE_W wide)
      int wrap = this.contentW() - 16 - (r.value() != null ? VALUE_W + 8 : r.on() != null ? 30 : NICK_W + 8);
      List<FormattedCharSequence> lines = new ArrayList<>(this.font.split(Component.translatable("creatorbadges.set." + r.key() + ".desc"), wrap));
      Component note = r.enabled().getAsBoolean() && !r.key().equals("chibiNick") ? null : r.note().get();
      if (note != null) {
         lines.addAll(this.font.split(note.copy().withColor(0xFFB347), wrap));
      }

      return lines;
   }

   private int rowHeight(Row r) {
      return 22 + this.descLines(r).size() * 10;
   }

   // ---------- drawing ----------
   @Override
   public void extractBackground(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
      super.extractBackground(g, mouseX, mouseY, delta);
      g.fill(this.x0 - 2, this.y0 - 2, this.x0 + this.pw + 2, this.y0 + this.ph + 2, LINE);
      g.fill(this.x0, this.y0, this.x0 + this.pw, this.y0 + this.ph, BG);
      g.fill(this.x0, this.y0, this.x0 + this.pw, this.y0 + 22, SIDE);
      g.fill(this.x0, this.y0 + 22, this.x0 + this.pw, this.y0 + 24, LINE);
      g.fill(this.x0, this.y0 + 24, this.x0 + NAV_W, this.y0 + this.ph, SIDE);
      g.fill(this.x0 + NAV_W, this.y0 + 24, this.x0 + NAV_W + 2, this.y0 + this.ph, LINE);
   }

   @Override
   public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
      super.extractRenderState(g, mouseX, mouseY, delta);
      g.text(this.font, this.title, this.x0 + 8, this.y0 + 7, Ui.TEXT, true);
      int ry = this.y0 + 32;

      for (String c : CATS) {
         boolean on = c.equals(this.cat);
         boolean hover = mouseX >= this.x0 && mouseX < this.x0 + NAV_W && mouseY >= ry && mouseY < ry + 16;
         if (on || hover) {
            g.fill(this.x0, ry, this.x0 + NAV_W, ry + 16, on ? 0xFF2E2E2E : 0xFF262626);
         }

         if (on) {
            g.fill(this.x0, ry, this.x0 + 2, ry + 16, Ui.GREEN);
         }

         g.text(this.font, Component.translatable("creatorbadges.set.cat." + c), this.x0 + 10, ry + 4, on ? Ui.TEXT : 0xFFB5B5B5, true);
         ry += 18;
      }

      g.text(this.font, Component.translatable("creatorbadges.set.sameInLauncher"), this.x0 + 8, this.y0 + this.ph - 26, 0xFF7A7A7A, false);
      g.text(this.font, Component.literal("Creator Client"), this.x0 + 8, this.y0 + this.ph - 14, 0xFF5F5F5F, false);
      int cx = this.contentX();
      int cw = this.contentW();
      int y = this.y0 + 30;
      g.text(this.font, Component.translatable("creatorbadges.set.cat." + this.cat), cx, y, 0xFFFF9F1C, true);
      y += 14;

      for (Row r : this.rows()) {
         int h = this.rowHeight(r);
         boolean enabled = r.enabled().getAsBoolean();
         boolean hover = enabled && mouseX >= cx && mouseX < cx + cw && mouseY >= y && mouseY < y + h;
         g.fill(cx, y, cx + cw, y + h, hover ? 0xFF2B2B2B : 0xFF222222);
         Ui.outline(g, cx, y, cw, h, hover ? 0xFF555555 : 0xFF343434);
         g.text(this.font, Component.translatable("creatorbadges.set." + r.key()), cx + 8, y + 7, enabled ? Ui.TEXT : 0xFF9A9A9A, true);
         int ly = y + 19;

         for (FormattedCharSequence line : this.descLines(r)) {
            g.text(this.font, line, cx + 8, ly, Ui.MUTED, false);
            ly += 10;
         }

         int midY = y + h / 2;
         if (r.value() != null) {
            Component v = r.value().get();
            int vw = VALUE_W;
            int vx = cx + cw - 8 - vw;
            Ui.tile(g, vx, midY - 8, vw, 16, enabled ? (hover ? 0xFF4A4A4A : 0xFF3A3A3A) : 0xFF2A2A2A);
            g.centeredText(this.font, Component.literal("‹ ").append(v).append(" ›"), vx + vw / 2, midY - 4, enabled ? Ui.TEXT : 0xFF8A8A8A);
         } else if (r.on() != null) {
            Ui.toggle(g, cx + cw - 30, midY - 6, r.on().getAsBoolean(), enabled);
         }

         y += h + 6;
      }

      if (this.cat.equals("badges")) {
         // how your name looks with the badge right now
         Minecraft mc = Minecraft.getInstance();
         UUID me = mc.getUser().getProfileId();
         Component name = Component.literal(mc.getUser().getName());
         Component shown = BadgeList.has(me) ? BadgeList.withBadge(me, name) : name;
         g.text(this.font, Component.translatable("creatorbadges.set.preview"), cx, y + 4, 0xFF8A8A8A, false);
         int px = cx + this.font.width(Component.translatable("creatorbadges.set.preview")) + 6;
         int pw2 = this.font.width(shown) + 8;
         g.fill(px, y, px + pw2, y + 15, 0x66000000);
         g.text(this.font, shown, px + 4, y + 4, Ui.TEXT, false);
      }
   }

   // ---------- clicks ----------
   @Override
   public boolean mouseClicked(MouseButtonEvent ev, boolean dbl) {
      if (super.mouseClicked(ev, dbl)) {
         return true;
      } else if (ev.button() != 0) {
         return false;
      } else {
         double mx = ev.x();
         double my = ev.y();
         int ry = this.y0 + 32;

         for (String c : CATS) {
            if (mx >= this.x0 && mx < this.x0 + NAV_W && my >= ry && my < ry + 16) {
               this.saveNick();
               this.cat = c;
               this.rebuildWidgets();
               this.click();
               return true;
            }

            ry += 18;
         }

         int cx = this.contentX();
         int cw = this.contentW();
         int y = this.y0 + 44;

         for (Row r : this.rows()) {
            int h = this.rowHeight(r);
            if (mx >= cx && mx < cx + cw && my >= y && my < y + h) {
               if (r.enabled().getAsBoolean()) {
                  r.click().run();
                  this.click();
               }

               return true;
            }

            y += h + 6;
         }

         return false;
      }
   }

   private void click() {
      AbstractWidget.playButtonClickSound(Minecraft.getInstance().getSoundManager());
   }

   @Override
   public void onClose() {
      this.saveNick();
      this.minecraft.gui.setScreen(this.parent);
   }
}
