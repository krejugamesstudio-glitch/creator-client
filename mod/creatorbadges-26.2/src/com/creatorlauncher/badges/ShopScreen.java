package com.creatorlauncher.badges;

import java.util.List;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import net.minecraft.util.Util;

public final class ShopScreen extends Screen {
   private static final List<ShopScreen.Card> CARDS = List.of(
      new ShopScreen.Card("big", -1533412, Identifier.fromNamespaceAndPath("creatorbadges", "textures/gui/skarbiec.png")),
      new ShopScreen.Card("gift", -12673468, Identifier.fromNamespaceAndPath("creatorbadges", "textures/gui/prezent.png")),
      new ShopScreen.Card("small", -12945706, Identifier.fromNamespaceAndPath("creatorbadges", "textures/gui/maly.png")),
      new ShopScreen.Card("barrel", -7712808, Identifier.fromNamespaceAndPath("creatorbadges", "textures/gui/beczka.png"))
   );
   private static final Identifier LOCK = Identifier.fromNamespaceAndPath("creatorbadges", "textures/gui/lock.png");
   private final Screen parent;
   private final Button[] buttons = new Button[4];
   private int x0;
   private int y0;
   private int pw;
   private int ph;
   private int cw;
   private Component note = Component.translatable("creatorbadges.shop.payInLauncher");
   private int noteColor = -6645094;
   private boolean busy;
   private int ticks;

   public ShopScreen(Screen parent) {
      super(Component.translatable("creatorbadges.shop"));
      this.parent = parent;
   }

   protected void init() {
      this.pw = Math.min(this.width - 16, 430);
      this.ph = Math.min(this.height - 16, 236);
      this.x0 = (this.width - this.pw) / 2;
      this.y0 = (this.height - this.ph) / 2;
      this.cw = (this.pw - 16 - 18) / 4;
      this.addRenderableWidget(Button.builder(Component.literal("✕"), b -> this.onClose()).bounds(this.x0 + this.pw - 23, this.y0 + 3, 20, 20).build());

      for (int i = 0; i < 4; i++) {
         String id = CARDS.get(i).id();
         int cx = this.x0 + 8 + i * (this.cw + 6);
         this.buttons[i] = (Button)this.addRenderableWidget(
            Button.builder(Component.literal("…"), b -> this.press(id)).bounds(cx + 6, this.y0 + this.ph - 54, this.cw - 12, 20).build()
         );
      }

      LauncherLink.refresh().thenAccept(w -> {
         if (this.minecraft != null) {
            this.minecraft.execute(this::updateButtons);
         }
      });
      this.updateButtons();
   }

   private void press(String id) {
      if (!this.busy) {
         if (id.equals("gift")) {
            this.busy = true;
            LauncherLink.claimGift().thenAccept(r -> this.minecraft.execute(() -> {
               this.busy = false;
               if (r.error() == null) {
                  this.note = Component.translatable("creatorbadges.gift.got", new Object[]{r.added()});
                  this.noteColor = -10558614;
               } else {
                  this.note = Component.translatable(r.error().equals("OFFLINE") ? "creatorbadges.offline" : "creatorbadges.gift.notYet");
                  this.noteColor = -42149;
               }

               this.updateButtons();
            }));
         } else {
            this.note = Component.translatable("creatorbadges.shop.opening");
            this.noteColor = -11713;
            LauncherLink.open("shop").thenAccept(ok -> {
               if (!ok) {
                  Util.getPlatform().openUri("creatorlauncher://sklep");
               }
            });
         }
      }
   }

   private void updateButtons() {
      LauncherLink.Wallet w = LauncherLink.wallet();

      for (int i = 0; i < 4; i++) {
         Button b = this.buttons[i];
         if (b != null) {
            String id = CARDS.get(i).id();
            if (w == null) {
               b.setMessage(Component.literal("…"));
               b.active = false;
            } else if (id.equals("gift")) {
               long left = w.giftLeft();
               b.setMessage(
                  left > 0L
                     ? Component.translatable("creatorbadges.again", new Object[]{LauncherLink.time(left)})
                     : Component.translatable("creatorbadges.gift.claim")
               );
               b.active = left <= 0L && !this.busy;
            } else {
               LauncherLink.Offer o = w.offer(id);
               long left = o == null ? 0L : w.lockLeft(o);
               b.setMessage(
                  left > 0L
                     ? Component.translatable("creatorbadges.again", new Object[]{LauncherLink.time(left)})
                     : Component.literal(o == null ? "?" : LauncherLink.pln(o.pln()))
               );
               b.active = left <= 0L;
            }
         }
      }
   }

   public void tick() {
      if (++this.ticks % 10 == 0) {
         this.updateButtons();
      }

      if (this.ticks % 100 == 0) {
         LauncherLink.refresh();
      }
   }

   public void extractBackground(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
      super.extractBackground(g, mouseX, mouseY, delta);
      g.fill(this.x0 - 2, this.y0 - 2, this.x0 + this.pw + 2, this.y0 + this.ph + 2, -15856114);
      g.fill(this.x0, this.y0, this.x0 + this.pw, this.y0 + this.ph, -266527459);
      g.fill(this.x0, this.y0 + 26, this.x0 + this.pw, this.y0 + 28, -15856114);
      LauncherLink.Wallet w = LauncherLink.wallet();

      for (int i = 0; i < 4; i++) {
         ShopScreen.Card c = CARDS.get(i);
         int cx = this.x0 + 8 + i * (this.cw + 6);
         int cy = this.y0 + 34;
         int ch = this.ph - 34 - 26;
         boolean locked = false;
         if (w != null && !c.id().equals("gift")) {
            LauncherLink.Offer o = w.offer(c.id());
            locked = o != null && w.lockLeft(o) > 0L;
         }

         int col = locked ? -9737365 : c.color();
         g.fill(cx - 1, cy - 1, cx + this.cw + 1, cy + ch + 1, -16777216);
         g.fill(cx, cy, cx + this.cw, cy + ch, col);
         g.fill(cx, cy, cx + this.cw, cy + 2, Cosmetics.mix(col, -1, 0.35F));
         g.fill(cx, cy + ch - 2, cx + this.cw, cy + ch, Cosmetics.mix(col, -16777216, 0.35F));
         int art = Math.min(this.cw - 16, 56);
         g.blit(RenderPipelines.GUI_TEXTURED, c.art(), cx + (this.cw - art) / 2, cy + 40, 0.0F, 0.0F, art, art, 128, 128, 128, 128);
         if (locked) {
            g.blit(RenderPipelines.GUI_TEXTURED, LOCK, cx + (this.cw - 28) / 2, cy + 52, 0.0F, 0.0F, 28, 28, 64, 64, 64, 64);
         }
      }
   }

   public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
      super.extractRenderState(g, mouseX, mouseY, delta);
      LauncherLink.Wallet w = LauncherLink.wallet();
      g.blit(RenderPipelines.GUI_TEXTURED, WardrobeScreen.DOLLAR, this.x0 + 8, this.y0 + 7, 0.0F, 0.0F, 9, 12, 32, 32, 32, 32);
      g.text(
         this.font,
         Component.translatable("creatorbadges.balance", new Object[]{w == null ? "…" : String.valueOf(w.coins())}),
         this.x0 + 21,
         this.y0 + 9,
         -1,
         true
      );
      g.centeredText(this.font, this.title, this.x0 + this.pw / 2, this.y0 + 9, -11713);

      for (int i = 0; i < 4; i++) {
         ShopScreen.Card c = CARDS.get(i);
         int cx = this.x0 + 8 + i * (this.cw + 6);
         int cy = this.y0 + 34;
         g.centeredText(this.font, Component.translatable("creatorbadges.offer." + c.id()), cx + this.cw / 2, cy + 8, -1);
         Component sub;
         if (c.id().equals("gift")) {
            sub = w != null && w.giftFirst()
               ? Component.translatable("creatorbadges.gift.first")
               : Component.translatable("creatorbadges.gift.chance", new Object[]{w == null ? 1 : w.topChance()});
         } else {
            LauncherLink.Offer o = w == null ? null : w.offer(c.id());
            sub = Component.translatable("creatorbadges.coins", new Object[]{o == null ? "?" : String.valueOf(o.coins())});
         }

         String s = this.font.plainSubstrByWidth(sub.getString(), this.cw - 6);
         g.centeredText(this.font, s, cx + this.cw / 2, cy + 22, -3408);
      }

      Component n = (Component)(LauncherLink.offline() && w == null ? Component.translatable("creatorbadges.offline") : this.note);
      int nc = LauncherLink.offline() && w == null ? -42149 : this.noteColor;
      g.centeredText(this.font, n, this.x0 + this.pw / 2, this.y0 + this.ph - 17, nc);
   }

   public void onClose() {
      this.minecraft.gui.setScreen(this.parent);
   }

   private record Card(String id, int color, Identifier art) {
   }
}
