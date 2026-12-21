package com.creatorlauncher.badges;

import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.inventory.InventoryScreen;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.player.PlayerModelType;
import net.minecraft.world.entity.player.PlayerSkin;
import net.minecraft.client.resources.DefaultPlayerSkin;

public final class WardrobeScreen extends Screen {
   static final Identifier DOLLAR = Identifier.fromNamespaceAndPath("creatorbadges", "textures/gui/dollar.png");
   private static final int BG = -266856424;
   private static final int SIDE = -266527459;
   private static final int LINE = -15856114;
   /** Width of the right column (player preview and the chosen item's card). */
   private static final int RIGHT = 132;
   private final Screen parent;
   private String sub = "pets";
   private Cosmetics.Item selected;
   private Button buy;
   private int x0;
   private int y0;
   private int pw;
   private int ph;
   // the statrack preview: each level shown for a while; a click on the level label picks the next level by hand
   private static final long LEVEL_HOLD = 2800L;
   private String previewFor = "";
   private long previewStart;
   private int manualLevel = -1;
   private int previewLevel;
   private int previewLevels = 10;
   private int labelX0;
   private int labelX1;
   private int labelY0;

   public WardrobeScreen(Screen parent) {
      super(Component.translatable("creatorbadges.wardrobe"));
      this.parent = parent;
   }

   protected void init() {
      this.pw = Math.min(this.width - 16, 440);
      this.ph = Math.min(this.height - 16, 250);
      this.x0 = (this.width - this.pw) / 2;
      this.y0 = (this.height - this.ph) / 2;
      this.buy = (Button)this.addRenderableWidget(Button.builder(Component.translatable("creatorbadges.soon"), b -> {
         if (this.selected != null && this.selected.ready()) {
            if (Cosmetics.owned(this.selected)) {
               Cosmetics.toggle(this.selected);
            } else if (!this.selected.id().equals(this.buyArmed)) {
               // first click: "Na pewno?", the second one buys
               this.buyArmed = this.selected.id();
               this.buyArmedAt = System.currentTimeMillis();
            } else {
               this.buyArmed = "";
               Cosmetics.Item it = this.selected;
               LauncherLink.buy(it.id()).thenAccept(err -> {
                  if (this.minecraft != null) {
                     this.minecraft.execute(() -> {
                        if (err.isEmpty()) {
                           this.buyMsg = Component.translatable("creatorbadges.bought").withColor(0x6FE07A);
                        } else if (err.startsWith("NOT_ENOUGH")) {
                           this.buyMsg = Component.translatable("creatorbadges.notEnough", err.contains(":") ? err.substring(err.indexOf(':') + 1) : "?").withColor(0xFF7B7B);
                        } else {
                           this.buyMsg = Component.translatable(err.equals("SHOP_SOON") ? "creatorbadges.shopSoon" : "creatorbadges.set.needLauncher").withColor(0xFF7B7B);
                        }
                        this.buyMsgFor = it.id();
                        this.updateBuy();
                     });
                  }
               });
            }
         }

         this.updateBuy();
      }).bounds(this.x0 + this.pw - RIGHT + 4, this.y0 + this.ph - 26, RIGHT - 8, 20).build());
      this.updateBuy();
      LauncherLink.refresh();
      LauncherLink.refreshCosmetics().thenAccept(p -> {
         if (this.minecraft != null) {
            this.minecraft.execute(this::updateBuy);
         }
      });
   }

   private String buyArmed = "";
   private long buyArmedAt;
   private Component buyMsg;
   private String buyMsgFor = "";

   private void updateBuy() {
      if (this.buy != null) {
         if (!this.buyArmed.isEmpty() && System.currentTimeMillis() - this.buyArmedAt > 4000L) {
            this.buyArmed = "";
         }
         this.buy.visible = this.selected != null;
         this.buy.active = this.selected != null && this.selected.ready();
         Component msg;
         if (this.selected == null || !this.selected.ready()) {
            msg = Component.translatable("creatorbadges.soon");
         } else if (!Cosmetics.owned(this.selected)) {
            msg = this.selected.id().equals(this.buyArmed)
               ? Component.translatable("creatorbadges.buySure")
               : Component.translatable("creatorbadges.buy", this.selected.rarity().price);
         } else {
            msg = Component.translatable(Cosmetics.worn(this.selected) ? "creatorbadges.unequip" : "creatorbadges.equip");
         }
         this.buy.setMessage(msg);
      }
   }

   @Override
   public void tick() {
      super.tick();
      this.updateBuy();
   }

   private List<Cosmetics.Item> items() {
      List<Cosmetics.Item> list = new ArrayList<>();

      for (Cosmetics.Item it : Cosmetics.ITEMS) {
         if (it.sub().equals(this.sub)) {
            list.add(it);
         }
      }

      list.sort(java.util.Comparator.comparingInt(i -> i.rarity().rank()));
      return list;
   }

   private int gridX() {
      return this.x0 + 98;
   }

   private int gridW() {
      return this.pw - 98 - RIGHT - 6;
   }

   private int cols() {
      return Math.max(1, (this.gridW() + 6) / 56);
   }

   private int balanceX() {
      return this.x0 + this.pw - 8 - this.balanceW();
   }

   private int balanceW() {
      return this.font.width(this.coinsText()) + 34;
   }

   private String coinsText() {
      LauncherLink.Wallet w = LauncherLink.wallet();
      return w == null ? "…" : String.valueOf(w.coins());
   }

   public void extractBackground(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
      super.extractBackground(g, mouseX, mouseY, delta);
      g.fill(this.x0 - 2, this.y0 - 2, this.x0 + this.pw + 2, this.y0 + this.ph + 2, -15856114);
      g.fill(this.x0, this.y0, this.x0 + this.pw, this.y0 + this.ph, -266856424);
      g.fill(this.x0, this.y0, this.x0 + this.pw, this.y0 + 22, -266527459);
      g.fill(this.x0, this.y0 + 22, this.x0 + this.pw, this.y0 + 24, -15856114);
      g.fill(this.x0, this.y0 + 24, this.x0 + 92, this.y0 + this.ph, -266527459);
      g.fill(this.x0 + 92, this.y0 + 24, this.x0 + 94, this.y0 + this.ph, -15856114);
      g.fill(this.x0 + this.pw - RIGHT, this.y0 + 24, this.x0 + this.pw, this.y0 + this.ph, -266527459);
      g.fill(this.x0 + this.pw - RIGHT - 2, this.y0 + 24, this.x0 + this.pw - RIGHT, this.y0 + this.ph, -15856114);
   }

   public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
      super.extractRenderState(g, mouseX, mouseY, delta);
      g.text(this.font, this.title, this.x0 + 8, this.y0 + 7, -1, true);
      g.text(
         this.font,
         Component.literal("›  ").append(Component.translatable("creatorbadges.sub." + this.sub)),
         this.x0 + 10 + this.font.width(this.title),
         this.y0 + 7,
         -24804,
         true
      );
      int bx = this.balanceX();
      int bw = this.balanceW();
      boolean bh = mouseX >= bx && mouseX < bx + bw && mouseY >= this.y0 + 3 && mouseY < this.y0 + 19;
      g.fill(bx - 1, this.y0 + 2, bx + bw + 1, this.y0 + 20, -15856114);
      g.fill(bx, this.y0 + 3, bx + bw, this.y0 + 19, bh ? -12882748 : -13673816);
      g.blit(RenderPipelines.GUI_TEXTURED, DOLLAR, bx + 4, this.y0 + 5, 0.0F, 0.0F, 9, 12, 32, 32, 32, 32);
      g.text(this.font, this.coinsText(), bx + 15, this.y0 + 7, -1, true);
      g.fill(bx + bw - 14, this.y0 + 5, bx + bw - 2, this.y0 + 17, -12810969);
      g.centeredText(this.font, "+", bx + bw - 8, this.y0 + 7, -1);
      g.text(this.font, Component.translatable("creatorbadges.cosmetics"), this.x0 + 8, this.y0 + 32, -24804, true);
      int ry = this.y0 + 46;

      for (String s : Cosmetics.SUBS) {
         boolean on = s.equals(this.sub);
         boolean hover = mouseX >= this.x0 && mouseX < this.x0 + 92 && mouseY >= ry && mouseY < ry + 16;
         if (on || hover) {
            g.fill(this.x0, ry, this.x0 + 92, ry + 16, on ? -13750738 : -14277082);
         }

         if (on) {
            g.fill(this.x0, ry, this.x0 + 2, ry + 16, -1);
         }

         g.text(this.font, Component.translatable("creatorbadges.sub." + s), this.x0 + 12, ry + 4, on ? -1 : -4868683, true);
         ry += 18;
      }

      List<Cosmetics.Item> list = this.items();
      int cols = this.cols();

      for (int i = 0; i < list.size(); i++) {
         Cosmetics.Item it = list.get(i);
         int cx = this.gridX() + i % cols * 56;
         int cy = this.y0 + 32 + i / cols * 66;
         boolean hoverx = mouseX >= cx && mouseX < cx + 50 && mouseY >= cy && mouseY < cy + 60;
         int c = it.rarity().color;
         if (it.rarity() == Cosmetics.Rarity.LIMITED) {
            this.glow(g, cx, cy, c);
         }

         g.fill(cx, cy, cx + 50, cy + 46, Cosmetics.mix(c, -15066598, hoverx ? 0.62F : 0.74F));
         g.fill(cx, cy + 46, cx + 50, cy + 48, c);
         if (it.rarity() == Cosmetics.Rarity.LIMITED) {
            this.shine(g, cx, cy);
         }
         if (it == this.selected) {
            g.fill(cx - 1, cy - 1, cx + 51, cy, -1);
            g.fill(cx - 1, cy + 48, cx + 51, cy + 49, -1);
            g.fill(cx - 1, cy, cx, cy + 48, -1);
            g.fill(cx + 50, cy, cx + 51, cy + 48, -1);
         }

         if (it.ready()) {
            if (it.id().equals("midas")) {
               this.drawMidas(g, cx + 25, cy + 2);
            } else if (it.id().equals("glitch")) {
               this.drawGlitch(g, cx + 25, cy + 2);
            } else {
               this.drawChibi(g, cx + 25, cy + 2);
            }

            boolean worn = Cosmetics.worn(it);
            if (Cosmetics.owned(it)) {
               g.text(this.font, Component.translatable(worn ? "creatorbadges.equipped" : "creatorbadges.owned"), cx + 3, cy + 36, worn ? -8586116 : -1, true);
            } else {
               g.blit(RenderPipelines.GUI_TEXTURED, DOLLAR, cx + 3, cy + 36, 0.0F, 0.0F, 6, 8, 32, 32, 32, 32);
               g.text(this.font, String.valueOf(it.rarity().price), cx + 11, cy + 36, -1, true);
            }
         } else {
            g.centeredText(this.font, "?", cx + 25, cy + 15, 1728053247);
            g.blit(RenderPipelines.GUI_TEXTURED, DOLLAR, cx + 3, cy + 36, 0.0F, 0.0F, 6, 8, 32, 32, 32, 32);
            g.text(this.font, String.valueOf(it.rarity().price), cx + 11, cy + 36, -1, true);
         }

         String name = this.font.plainSubstrByWidth(Component.translatable(it.key()).getString(), 52);
         g.text(this.font, name, cx, cy + 51, -2236963, true);
      }

      int rx = this.x0 + this.pw - RIGHT;
      int infoTop = this.y0 + this.ph - 128;
      // Midas chosen or worn: like a progressive skin, your preview runs through the gold stages every ~5 s
      boolean chibiShow = this.selected != null && this.selected.id().equals("chibi");
      boolean glitchShow = !chibiShow && (this.selected != null && this.selected.id().equals("glitch") || this.selected == null && Glitch.worn());
      boolean midasShow = !chibiShow && !glitchShow && (this.selected != null && this.selected.id().equals("midas") || Midas.worn());
      float stageProgress = -1.0F;
      this.labelX1 = this.labelX0;
      if (midasShow || glitchShow) {
         // level by level, each one held for a while (or the one picked by hand with a click on the label)
         long now = System.currentTimeMillis();
         String showing = glitchShow ? "glitch" : "midas";
         if (!showing.equals(this.previewFor)) {
            this.previewFor = showing;
            this.manualLevel = -1;
            this.previewStart = now;
         }
         this.previewLevels = glitchShow ? Glitch.STAGES.length : Midas.LEVELS.length;
         this.previewLevel = this.manualLevel >= 0 ? this.manualLevel : (int)((now - this.previewStart) / LEVEL_HOLD % (this.previewLevels + 1));
         stageProgress = this.previewLevel / (float)this.previewLevels;
      } else {
         this.previewFor = "";
      }

      Midas.previewProgress = midasShow ? stageProgress : -1.0F;
      Glitch.previewProgress = glitchShow ? stageProgress : -1.0F;
      if (this.minecraft != null && this.selected != null && this.selected.id().equals("chibi")) {
         // the chibi chosen: show it big instead of your character
         com.creatorlauncher.badges.pet.ChibiClient.drawGui(g, rx + RIGHT / 2, infoTop - 8, Math.max(40, infoTop - 8 - (this.y0 + 30)));
      } else if (this.minecraft != null && this.minecraft.player != null) {
         InventoryScreen.extractEntityInInventoryFollowsMouse(
            g, rx + 5, this.y0 + 28, rx + RIGHT - 5, infoTop - 4, 30, 0.0625F, mouseX, mouseY, this.minecraft.player
         );
      }

      if (glitchShow && stageProgress >= 0.0F) {
         int l = this.previewLevel;
         Component stage = l == 0
            ? Component.translatable("creatorbadges.glitch.stage0")
            : Component.translatable("creatorbadges.glitch.stage", l, Glitch.STAGES.length);
         stage = Component.literal("◀ ").append(stage).append(" ▶");
         int sw = this.font.width(stage) + 8;
         this.labelX0 = rx + RIGHT / 2 - sw / 2;
         this.labelX1 = rx + RIGHT / 2 + sw / 2;
         this.labelY0 = infoTop - 16;
         boolean hot = mouseX >= this.labelX0 && mouseX < this.labelX1 && mouseY >= this.labelY0 && mouseY < this.labelY0 + 11;
         g.fill(rx + RIGHT / 2 - sw / 2, infoTop - 16, rx + RIGHT / 2 + sw / 2, infoTop - 5, hot ? 0xDD333333 : 0xAA000000);
         if (this.manualLevel >= 0) {
            Ui.outline(g, this.labelX0 - 1, this.labelY0 - 1, sw + 2, 13, 0xFFFFFFFF);
         }
         g.centeredText(this.font, stage, rx + RIGHT / 2, infoTop - 14, 0xFFFF6AD5);
      }

      if (midasShow && stageProgress >= 0.0F) {
         int l = this.previewLevel;
         Component stage = l == 0
            ? Component.translatable("creatorbadges.midas.stage0")
            : Component.translatable("creatorbadges.midas.stage", l, Midas.LEVELS.length);
         stage = Component.literal("◀ ").append(stage).append(" ▶");
         int sw = this.font.width(stage) + 8;
         this.labelX0 = rx + RIGHT / 2 - sw / 2;
         this.labelX1 = rx + RIGHT / 2 + sw / 2;
         this.labelY0 = infoTop - 16;
         boolean hot = mouseX >= this.labelX0 && mouseX < this.labelX1 && mouseY >= this.labelY0 && mouseY < this.labelY0 + 11;
         g.fill(rx + RIGHT / 2 - sw / 2, infoTop - 16, rx + RIGHT / 2 + sw / 2, infoTop - 5, hot ? 0xDD333333 : 0xAA000000);
         if (this.manualLevel >= 0) {
            Ui.outline(g, this.labelX0 - 1, this.labelY0 - 1, sw + 2, 13, 0xFFFFFFFF);
         }
         g.centeredText(this.font, stage, rx + RIGHT / 2, infoTop - 14, 0xFFFFD24A);
      }

      if (this.selected != null) {
         // the chosen item: name, its rarity tag, a short description (and the limited note)
         Cosmetics.Rarity r = this.selected.rarity();
         int bx0 = rx + 4;
         int bx1 = rx + RIGHT - 4;
         int by1 = this.y0 + this.ph - 30;
         if (r == Cosmetics.Rarity.LIMITED) {
            float p = Ui.pulse(1600L);
            Ui.outline(g, bx0 - 1, infoTop - 1, bx1 - bx0 + 2, by1 - infoTop + 2, Ui.withAlpha(r.color, 0.35F + 0.5F * p));
         }

         g.fill(bx0, infoTop, bx1, by1, -14277082);
         g.fill(bx0, by1 - 2, bx1, by1, r.color);
         g.text(this.font, this.font.plainSubstrByWidth(Component.translatable(this.selected.key()).getString(), bx1 - bx0 - 6), bx0 + 4, infoTop + 4, -1, true);
         Ui.tag(g, this.font, bx0 + 4, infoTop + 15, Component.translatable(r.key()), r.color);
         List<net.minecraft.util.FormattedCharSequence> lines = new ArrayList<>(this.font.split(Component.translatable(this.selected.descKey()), bx1 - bx0 - 8));
         if (r == Cosmetics.Rarity.LIMITED) {
            lines.addAll(this.font.split(Component.translatable("creatorbadges.limitedNote").withColor(r.color & 0xFFFFFF), bx1 - bx0 - 8));
         }

         if (this.selected.id().equals("glitch")) {
            int kills = LauncherLink.glitchKills();
            int st = Glitch.stage(kills);
            List<net.minecraft.util.FormattedCharSequence> top = new ArrayList<>(this.font.split(Component.translatable("creatorbadges.glitch.stats", kills, st, Glitch.STAGES.length).withColor(0xFF6AD5), bx1 - bx0 - 8));
            top.addAll(this.font.split((st >= Glitch.STAGES.length
                  ? Component.translatable("creatorbadges.glitch.max")
                  : Component.translatable("creatorbadges.glitch.next", Glitch.STAGES[st] - kills))
               .withColor(0x2BE8FF), bx1 - bx0 - 8));
            lines.addAll(0, top);
         }

         if (this.selected.id().equals("midas")) {
            // your kills, the gold level and how far the next one is
            int kills = LauncherLink.midasKills();
            int lvl = Midas.level(kills);
            List<net.minecraft.util.FormattedCharSequence> top = new ArrayList<>(this.font.split(Component.translatable("creatorbadges.midas.stats", kills, lvl, Midas.LEVELS.length).withColor(0xFFD24A), bx1 - bx0 - 8));
            top.addAll(this.font.split((lvl >= Midas.LEVELS.length
                  ? Component.translatable("creatorbadges.midas.max")
                  : Component.translatable("creatorbadges.midas.next", Midas.LEVELS[lvl] - kills))
               .withColor(0xC9A24A), bx1 - bx0 - 8));
            lines.addAll(0, top);
         }

         int ly = infoTop + 31;
         for (net.minecraft.util.FormattedCharSequence line : lines) {
            if (ly + 9 > by1 - 3) {
               break;
            }

            g.text(this.font, line, bx0 + 4, ly, -5592406, false);
            ly += 10;
         }

         if (this.buyMsg != null && this.selected.id().equals(this.buyMsgFor)) {
            g.text(this.font, this.buyMsg, bx0 + 4, this.y0 + this.ph - 38, 0xFFFFFFFF, true);
         }

         if (!this.selected.ready() || !Cosmetics.owned(this.selected)) {
            String price = String.valueOf(r.price);
            int pwid = this.font.width(price) + 10;
            g.blit(RenderPipelines.GUI_TEXTURED, DOLLAR, bx1 - pwid - 3, infoTop + 16, 0.0F, 0.0F, 6, 8, 32, 32, 32, 32);
            g.text(this.font, price, bx1 - pwid + 5, infoTop + 16, -11713, true);
         }
      } else {
         g.centeredText(this.font, Component.translatable("creatorbadges.pick"), rx + RIGHT / 2, this.y0 + this.ph - 20, -6645094);
      }
   }

   /** The pulsing coloured glow around a limited item's card. */
   private void glow(GuiGraphicsExtractor g, int cx, int cy, int color) {
      float p = Ui.pulse(1600L);
      Ui.outline(g, cx - 1, cy - 1, 52, 50, Ui.withAlpha(color, 0.55F + 0.45F * p));
      Ui.outline(g, cx - 2, cy - 2, 54, 52, Ui.withAlpha(color, 0.25F + 0.45F * p));
      Ui.outline(g, cx - 3, cy - 3, 56, 54, Ui.withAlpha(color, 0.08F + 0.25F * p));
   }

   /** A light streak running across a limited item's picture, plus a few twinkles. */
   private void shine(GuiGraphicsExtractor g, int cx, int cy) {
      long t = System.currentTimeMillis();
      int band = (int)(t % 2600L * 110L / 2600L) - 40;
      g.enableScissor(cx, cy, cx + 50, cy + 46);
      for (int yy = 0; yy < 46; yy += 2) {
         int bx = cx + band + yy / 2;
         g.fill(bx, cy + yy, bx + 3, cy + yy + 2, 0x30FFFFFF);
         g.fill(bx + 3, cy + yy, bx + 5, cy + yy + 2, 0x18FFFFFF);
      }

      g.disableScissor();
      int[][] stars = {{7, 6}, {41, 11}, {35, 37}, {11, 33}};
      for (int i = 0; i < stars.length; i++) {
         float a = Ui.pulse(1300L + i * 370L);
         if (a > 0.55F) {
            int sx = cx + stars[i][0];
            int sy = cy + stars[i][1];
            int col = Ui.withAlpha(0xFFFFFF, (a - 0.55F) * 2.0F);
            g.fill(sx, sy - 1, sx + 1, sy + 2, col);
            g.fill(sx - 1, sy, sx + 2, sy + 1, col);
         }
      }
   }

   private static final java.util.UUID CARD = java.util.UUID.nameUUIDFromBytes("creatorbadges-midas-card".getBytes());
   private static final java.util.UUID GLITCH_CARD = java.util.UUID.nameUUIDFromBytes("creatorbadges-glitch-card".getBytes());

   /** The Glitch card: you, glitching at stage III (the shader animates it). */
   private void drawGlitch(GuiGraphicsExtractor g, int mx, int top) {
      if (this.minecraft != null) {
         PlayerSkin s = mySkin();
         Identifier marked = Glitch.card(GLITCH_CARD, this.minecraft.getUser().getProfileId(), this.myPlainSkin(s), 0.6F);
         this.drawFigure(g, mx, top, marked != null ? marked : s.body().texturePath(), s.model() == PlayerModelType.SLIM);
      }
   }

   private PlayerSkin mySkin() {
      // in the main menu there is no player yet: the default skin for your account stands in
      return this.minecraft.player != null ? this.minecraft.player.getSkin() : DefaultPlayerSkin.get(this.minecraft.getUser().getProfileId());
   }

   /** Your skin without the Midas gold (the cards show it plain and gild only what they need). */
   private Identifier myPlainSkin(PlayerSkin s) {
      return this.minecraft.player != null ? Midas.plain(this.minecraft.player.getUUID(), s.body().texturePath()) : s.body().texturePath();
   }

   /** The Midas card: you, already half gold (the real skin turns gold with your kills). */
   private void drawMidas(GuiGraphicsExtractor g, int mx, int top) {
      if (this.minecraft != null) {
         PlayerSkin s = mySkin();
         Identifier gold = Midas.card(CARD, this.minecraft.getUser().getProfileId(), this.myPlainSkin(s), 0.6F);
         this.drawFigure(g, mx, top, gold != null ? gold : s.body().texturePath(), s.model() == PlayerModelType.SLIM);
      }
   }

   private void drawChibi(GuiGraphicsExtractor g, int mx, int top) {
      if (this.minecraft != null) {
         PlayerSkin s = mySkin();
         this.drawFigure(g, mx, top, this.myPlainSkin(s), s.model() == PlayerModelType.SLIM);
      }
   }

   private void drawFigure(GuiGraphicsExtractor g, int mx, int top, Identifier skin, boolean slim) {
      {
         int aw = slim ? 3 : 4;
         int by = top + 19;
         g.blit(RenderPipelines.GUI_TEXTURED, skin, mx - 5 - aw, by, 44.0F, 20.0F, aw, 8, aw, 8, 64, 64);
         g.blit(RenderPipelines.GUI_TEXTURED, skin, mx + 4, by, 36.0F, 52.0F, aw, 8, aw, 8, 64, 64);
         g.blit(RenderPipelines.GUI_TEXTURED, skin, mx - 4, by, 20.0F, 20.0F, 8, 9, 8, 9, 64, 64);
         g.blit(RenderPipelines.GUI_TEXTURED, skin, mx - 4, by + 9, 4.0F, 27.0F, 4, 5, 4, 5, 64, 64);
         g.blit(RenderPipelines.GUI_TEXTURED, skin, mx, by + 9, 20.0F, 59.0F, 4, 5, 4, 5, 64, 64);
         g.blit(RenderPipelines.GUI_TEXTURED, skin, mx - 10, top, 8.0F, 8.0F, 20, 20, 8, 8, 64, 64);
         g.blit(RenderPipelines.GUI_TEXTURED, skin, mx - 10, top, 40.0F, 8.0F, 20, 20, 8, 8, 64, 64);
      }
   }

   public boolean mouseClicked(MouseButtonEvent ev, boolean dbl) {
      if (super.mouseClicked(ev, dbl)) {
         return true;
      } else {
         double mx = ev.x();
         double my = ev.y();
         int button = ev.button();
         if (button != 0) {
            return false;
         }
         // the level label: left half = previous level, right half = next level
         if (this.labelX1 > this.labelX0 && mx >= this.labelX0 && mx < this.labelX1 && my >= this.labelY0 && my < this.labelY0 + 11) {
            int step = mx < (this.labelX0 + this.labelX1) / 2.0 ? -1 : 1;
            this.manualLevel = (this.previewLevel + step + this.previewLevels + 1) % (this.previewLevels + 1);
            net.minecraft.client.gui.components.AbstractWidget.playButtonClickSound(net.minecraft.client.Minecraft.getInstance().getSoundManager());
            return true;
         } else {
            int bx = this.balanceX();
            if (mx >= bx && mx < bx + this.balanceW() && my >= this.y0 + 3 && my < this.y0 + 19) {
               this.minecraft.gui.setScreen(new ShopScreen(this));
               return true;
            } else {
               int ry = this.y0 + 46;

               for (String s : Cosmetics.SUBS) {
                  if (mx >= this.x0 && mx < this.x0 + 92 && my >= ry && my < ry + 16) {
                     this.sub = s;
                     this.selected = null;
                     this.updateBuy();
                     return true;
                  }

                  ry += 18;
               }

               List<Cosmetics.Item> list = this.items();
               int cols = this.cols();

               for (int i = 0; i < list.size(); i++) {
                  int cx = this.gridX() + i % cols * 56;
                  int cy = this.y0 + 32 + i / cols * 66;
                  if (mx >= cx && mx < cx + 50 && my >= cy && my < cy + 60) {
                     this.selected = list.get(i);
                     this.updateBuy();
                     return true;
                  }
               }

               return false;
            }
         }
      }
   }

   public void onClose() {
      this.minecraft.gui.setScreen(this.parent);
   }

   @Override
   public void removed() {
      // back to your real gold level once the Wardrobe closes
      Midas.previewProgress = -1.0F;
      Glitch.previewProgress = -1.0F;
      super.removed();
   }
}
