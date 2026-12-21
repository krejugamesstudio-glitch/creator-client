package com.creatorlauncher.badges;

import com.google.gson.JsonObject;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.network.chat.Component;
import org.lwjgl.glfw.GLFW;

/** "Wizytowka" in the game: type a player's nick and their card shows up (your own card opens first). */
public final class CardScreen extends Screen {
   private final Screen parent;
   private String nick;
   private EditBox box;
   private JsonObject card;
   private Component status;
   private int asked;

   public CardScreen(Screen parent, String nick) {
      super(Component.translatable("creatorbadges.card.title"));
      this.parent = parent;
      this.nick = nick == null || nick.isEmpty() ? Minecraft.getInstance().getUser().getName() : nick;
   }

   @Override
   protected void init() {
      int bw = 180;
      int x = (this.width - bw - 4 - 60 - 4 - 40) / 2;
      int y = 10;
      this.box = new EditBox(this.font, x, y, bw, 18, Component.translatable("creatorbadges.card.nickHint"));
      this.box.setMaxLength(16);
      this.box.setHint(Component.translatable("creatorbadges.card.nickHint").withColor(0x808080));
      this.box.setValue(this.nick);
      this.addRenderableWidget(this.box);
      this.addRenderableWidget(Button.builder(Component.translatable("creatorbadges.card.show"), b -> this.look(this.box.getValue()))
         .bounds(x + bw + 4, y - 1, 60, 20).build());
      this.addRenderableWidget(Button.builder(Component.translatable("creatorbadges.card.me"), b -> {
         this.box.setValue(Minecraft.getInstance().getUser().getName());
         this.look(this.box.getValue());
      }).bounds(x + bw + 68, y - 1, 40, 20).build());
      this.addRenderableWidget(Button.builder(Component.literal("✕"), b -> this.onClose()).bounds(this.width - 24, 4, 20, 20).build());
      if (this.card == null && this.status == null) {
         this.look(this.nick);
      }
   }

   private void look(String value) {
      String v = value == null ? "" : value.trim();
      if (!SkinFetcher.NICK.matcher(v).matches()) {
         this.status = Component.translatable("creatorbadges.friends.badNick");
         this.card = null;
         return;
      }
      this.nick = v;
      this.status = Component.translatable("creatorbadges.card.looking");
      this.card = null;
      int id = ++this.asked;
      LauncherLink.card(v).thenAccept(o -> Minecraft.getInstance().execute(() -> {
         if (id != this.asked) {
            return;
         }
         if (o == null) {
            this.status = Component.translatable("creatorbadges.set.needLauncher");
         } else if (o.has("error")) {
            String err = o.get("error").getAsString();
            this.status = Component.translatable(err.equals("NOT_FOUND") ? "creatorbadges.card.notFound" : "creatorbadges.friends.offline");
         } else {
            this.card = o;
            this.status = null;
         }
      }));
   }

   @Override
   public boolean keyPressed(KeyEvent ev) {
      if ((ev.key() == GLFW.GLFW_KEY_ENTER || ev.key() == GLFW.GLFW_KEY_KP_ENTER) && this.box.isFocused()) {
         this.look(this.box.getValue());
         return true;
      }
      return super.keyPressed(ev);
   }

   @Override
   public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
      super.extractRenderState(g, mouseX, mouseY, delta);
      int x = (this.width - CardView.W) / 2;
      if (this.card != null) {
         int h = CardView.height(this.font, this.card);
         int y = Math.max(36, 36 + (this.height - 36 - h) / 2 - 4);
         CardView.draw(g, this.font, this.card, x, y, mouseX, mouseY);
      } else if (this.status != null) {
         g.centeredText(this.font, this.status, this.width / 2, this.height / 2, 0xFFD0D0D0);
      }
   }

   @Override
   public void onClose() {
      this.minecraft.gui.setScreen(this.parent);
   }
}
