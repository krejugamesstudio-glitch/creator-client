package com.creatorlauncher.badges;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;
import net.minecraft.util.FormattedCharSequence;
import org.lwjgl.glfw.GLFW;

/**
 * "Znajomi" in the game: your Creator Client friends on the left (online first, requests on top),
 * the chat with the one you picked on the right. The launcher does the talking to the server.
 */
public final class FriendsScreen extends Screen {
   private static final int BG = 0xF0181818;
   private static final int SIDE = 0xF01D1D1D;
   private static final int LINE = 0xFF0E0E0E;
   private static final int LIST_W = 150;
   private static final int ROW = 22;
   private final Screen parent;
   private int x0;
   private int y0;
   private int pw;
   private int ph;
   private EditBox addBox;
   private EditBox input;
   private Button cardBtn;
   private Button sendBtn;
   private final List<Friend> friends = new ArrayList<>();
   private final List<Msg> messages = new ArrayList<>();
   private String open = "";
   private long lastId;
   private boolean loaded;
   private boolean noLauncher;
   private Component note;
   private int noteTicks;
   private int listScroll;
   private int chatScroll;
   private int ticks;

   private record Friend(String uuid, String name, String state, boolean online, int unread) {
   }

   private record Msg(long id, boolean mine, String body) {
   }

   public FriendsScreen(Screen parent) {
      super(Component.translatable("creatorbadges.friends.title"));
      this.parent = parent;
   }

   @Override
   protected void init() {
      this.pw = Math.min(this.width - 16, 460);
      this.ph = Math.min(this.height - 16, 260);
      this.x0 = (this.width - this.pw) / 2;
      this.y0 = (this.height - this.ph) / 2;
      this.addRenderableWidget(Button.builder(Component.literal("✕"), b -> this.onClose()).bounds(this.x0 + this.pw - 21, this.y0 + 2, 18, 18).build());
      String keepAdd = this.addBox == null ? "" : this.addBox.getValue();
      String keepInput = this.input == null ? "" : this.input.getValue();
      this.addBox = new EditBox(this.font, this.x0 + 6, this.y0 + 26, LIST_W - 34, 16, Component.translatable("creatorbadges.friends.addHint"));
      this.addBox.setMaxLength(16);
      this.addBox.setHint(Component.translatable("creatorbadges.friends.addHint").withColor(0x808080));
      this.addBox.setValue(keepAdd);
      this.addRenderableWidget(this.addBox);
      this.addRenderableWidget(Button.builder(Component.literal("+"), b -> this.add()).bounds(this.x0 + LIST_W - 25, this.y0 + 25, 20, 18).build());
      int cx = this.x0 + LIST_W;
      int cw = this.pw - LIST_W;
      this.input = new EditBox(this.font, cx + 6, this.y0 + this.ph - 22, cw - 60, 16, Component.translatable("creatorbadges.friends.type"));
      this.input.setMaxLength(500);
      this.input.setValue(keepInput);
      this.addRenderableWidget(this.input);
      this.sendBtn = this.addRenderableWidget(Button.builder(Component.translatable("creatorbadges.friends.send"), b -> this.send())
         .bounds(cx + cw - 52, this.y0 + this.ph - 23, 48, 18).build());
      this.cardBtn = Button.builder(Component.translatable("creatorbadges.friends.card"), b -> {
         Friend f = this.openFriend();
         if (f != null) {
            this.minecraft.gui.setScreen(new CardScreen(this, f.name()));
         }
      }).bounds(this.x0 + this.pw - 92, this.y0 + 24, 66, 18).build();
      this.addRenderableWidget(this.cardBtn);
      this.updateChatWidgets();
      if (!this.loaded) {
         this.refresh();
      }
   }

   private Friend openFriend() {
      for (Friend f : this.friends) {
         if (f.uuid().equals(this.open) && f.state().equals("friend")) {
            return f;
         }
      }
      return null;
   }

   private void updateChatWidgets() {
      boolean chat = this.openFriend() != null;
      this.input.visible = chat;
      this.input.active = chat;
      this.cardBtn.visible = chat;
      this.sendBtn.visible = chat;
   }

   private void say(Component c) {
      this.note = c;
      this.noteTicks = 100;
   }

   // ---------- talking to the launcher ----------
   private void refresh() {
      LauncherLink.friends().thenAccept(o -> Minecraft.getInstance().execute(() -> {
         this.loaded = true;
         if (o == null) {
            this.noLauncher = true;
            return;
         }
         this.noLauncher = false;
         if (o.has("error")) {
            this.say(Component.translatable("creatorbadges.friends.offline"));
            return;
         }
         this.friends.clear();
         JsonElement list = o.get("friends");
         if (list instanceof JsonArray arr) {
            for (JsonElement e : arr) {
               if (e instanceof JsonObject f) {
                  this.friends.add(new Friend(f.get("uuid").getAsString(), f.get("name").getAsString(), f.get("state").getAsString(),
                     f.has("online") && f.get("online").getAsBoolean(), f.has("unread") ? f.get("unread").getAsInt() : 0));
               }
            }
         }
         // requests first, then friends online, then offline, then requests you sent
         this.friends.sort((a, b) -> Integer.compare(this.order(a), this.order(b)));
         this.updateChatWidgets();
      }));
   }

   private int order(Friend f) {
      return switch (f.state()) {
         case "in" -> 0;
         case "friend" -> f.online() ? 1 : 2;
         default -> 3;
      };
   }

   private void pollChat() {
      if (this.open.isEmpty()) {
         return;
      }
      String uuid = this.open;
      LauncherLink.messages(uuid, this.lastId).thenAccept(o -> Minecraft.getInstance().execute(() -> {
         if (o == null || o.has("error") || !uuid.equals(this.open)) {
            return;
         }
         JsonElement list = o.get("messages");
         if (list instanceof JsonArray arr && !arr.isEmpty()) {
            for (JsonElement e : arr) {
               if (e instanceof JsonObject m) {
                  long id = m.get("id").getAsLong();
                  if (id > this.lastId) {
                     this.messages.add(new Msg(id, m.get("mine").getAsBoolean(), m.get("body").getAsString()));
                     this.lastId = id;
                  }
               }
            }
            while (this.messages.size() > 200) {
               this.messages.remove(0);
            }
            this.chatScroll = 0;
         }
      }));
   }

   private void openChat(Friend f) {
      if (!f.state().equals("friend")) {
         return;
      }
      this.open = f.uuid();
      this.messages.clear();
      this.lastId = 0;
      this.chatScroll = 0;
      this.updateChatWidgets();
      this.setFocused(this.input);
      this.input.setFocused(true);
      this.pollChat();
   }

   private void add() {
      String nick = this.addBox.getValue().trim();
      if (!SkinFetcher.NICK.matcher(nick).matches()) {
         this.say(Component.translatable("creatorbadges.friends.badNick"));
         return;
      }
      LauncherLink.addFriend(nick).thenAccept(o -> Minecraft.getInstance().execute(() -> {
         if (o == null) {
            this.say(Component.translatable("creatorbadges.set.needLauncher"));
         } else if (o.has("error")) {
            String err = o.get("error").getAsString();
            this.say(Component.translatable(switch (err) {
               case "NOT_FOUND" -> "creatorbadges.friends.notOnClient";
               case "SELF" -> "creatorbadges.friends.self";
               default -> "creatorbadges.friends.offline";
            }));
         } else {
            this.addBox.setValue("");
            boolean now = "friend".equals(o.has("state") ? o.get("state").getAsString() : "");
            this.say(Component.translatable(now ? "creatorbadges.friends.now" : "creatorbadges.friends.sent", o.get("name").getAsString()));
            this.refresh();
         }
      }));
   }

   private void send() {
      Friend f = this.openFriend();
      String text = this.input.getValue().trim();
      if (f == null || text.isEmpty()) {
         return;
      }
      this.input.setValue("");
      LauncherLink.send(f.uuid(), text).thenAccept(o -> Minecraft.getInstance().execute(() -> {
         if (o == null || o.has("error")) {
            this.input.setValue(text);
            String err = o == null ? "" : o.get("error").getAsString();
            this.say(Component.translatable(err.equals("SLOW_DOWN") ? "creatorbadges.friends.slow" : "creatorbadges.friends.offline"));
         } else {
            this.pollChat();
         }
      }));
   }

   @Override
   public void tick() {
      super.tick();
      this.ticks++;
      if (this.noteTicks > 0 && --this.noteTicks == 0) {
         this.note = null;
      }
      if (this.ticks % 200 == 0) {
         this.refresh();
      }
      if (this.ticks % 60 == 0) {
         this.pollChat();
      }
   }

   @Override
   public boolean keyPressed(KeyEvent ev) {
      boolean enter = ev.key() == GLFW.GLFW_KEY_ENTER || ev.key() == GLFW.GLFW_KEY_KP_ENTER;
      if (enter && this.input.isFocused()) {
         this.send();
         return true;
      }
      if (enter && this.addBox.isFocused()) {
         this.add();
         return true;
      }
      return super.keyPressed(ev);
   }

   // ---------- drawing ----------
   @Override
   public void extractBackground(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
      super.extractBackground(g, mouseX, mouseY, delta);
      g.fill(this.x0 - 1, this.y0 - 1, this.x0 + this.pw + 1, this.y0 + this.ph + 1, 0xFF000000);
      g.fill(this.x0, this.y0, this.x0 + this.pw, this.y0 + this.ph, BG);
      g.fill(this.x0, this.y0, this.x0 + LIST_W, this.y0 + this.ph, SIDE);
      g.fill(this.x0 + LIST_W, this.y0, this.x0 + LIST_W + 1, this.y0 + this.ph, LINE);
      g.fill(this.x0, this.y0 + 21, this.x0 + this.pw, this.y0 + 22, LINE);
   }

   @Override
   public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
      super.extractRenderState(g, mouseX, mouseY, delta);
      g.text(this.font, this.title, this.x0 + 8, this.y0 + 7, 0xFFFFFFFF, true);
      this.drawList(g, mouseX, mouseY);
      this.drawChat(g);
      if (this.note != null) {
         int w = this.font.width(this.note) + 10;
         int nx = this.x0 + (this.pw - w) / 2;
         int ny = this.y0 + this.ph + 4;
         g.fill(nx, ny, nx + w, ny + 13, 0xE0000000);
         g.centeredText(this.font, this.note, this.x0 + this.pw / 2, ny + 3, 0xFFFFE08A);
      }
   }

   private int listTop() {
      return this.y0 + 48;
   }

   private int listRows() {
      return Math.max(1, (this.y0 + this.ph - 4 - this.listTop()) / ROW);
   }

   private void drawList(GuiGraphicsExtractor g, int mouseX, int mouseY) {
      int x = this.x0;
      int y = this.listTop();
      if (this.noLauncher) {
         this.wrapped(g, Component.translatable("creatorbadges.set.needLauncher"), x + 8, y + 4, LIST_W - 16, 0xFFB0B0B0);
         return;
      }
      if (!this.loaded) {
         g.text(this.font, Component.translatable("creatorbadges.card.looking"), x + 8, y + 4, 0xFFB0B0B0, false);
         return;
      }
      if (this.friends.isEmpty()) {
         this.wrapped(g, Component.translatable("creatorbadges.friends.none"), x + 8, y + 4, LIST_W - 16, 0xFF9A9A9A);
         return;
      }
      this.listScroll = Math.max(0, Math.min(this.listScroll, this.friends.size() - this.listRows()));
      g.enableScissor(x, y, x + LIST_W, this.y0 + this.ph - 2);
      for (int i = this.listScroll; i < this.friends.size() && i < this.listScroll + this.listRows() + 1; i++) {
         Friend f = this.friends.get(i);
         int ry = y + (i - this.listScroll) * ROW;
         boolean hot = mouseX >= x && mouseX < x + LIST_W && mouseY >= ry && mouseY < ry + ROW;
         if (f.uuid().equals(this.open)) {
            g.fill(x, ry, x + LIST_W, ry + ROW, 0xFF2B2B2B);
            g.fill(x, ry, x + 2, ry + ROW, Ui.GREEN);
         } else if (hot && f.state().equals("friend")) {
            g.fill(x, ry, x + LIST_W, ry + ROW, 0xFF242424);
         }
         Faces.draw(g, f.uuid(), x + 6, ry + 4, 14);
         if (f.state().equals("friend")) {
            Faces.dot(g, x + 18, ry + 16, f.online());
         }
         int nameMax = LIST_W - 30 - (f.state().equals("in") ? 30 : f.unread() > 0 ? 18 : 4);
         g.text(this.font, this.font.plainSubstrByWidth(f.name(), nameMax), x + 26, ry + 3, 0xFFFFFFFF, false);
         Component sub = switch (f.state()) {
            case "in" -> Component.translatable("creatorbadges.friends.wants");
            case "out" -> Component.translatable("creatorbadges.friends.pending");
            default -> Component.translatable(f.online() ? "creatorbadges.card.online" : "creatorbadges.card.offline");
         };
         g.text(this.font, this.font.plainSubstrByWidth(sub.getString(), LIST_W - 32), x + 26, ry + 12, 0xFF8A8A8A, false);
         if (f.state().equals("in")) {
            // accept and decline
            this.mini(g, x + LIST_W - 30, ry + 4, "✔", 0xFF2F7A2F, mouseX, mouseY);
            this.mini(g, x + LIST_W - 15, ry + 4, "✕", 0xFF7A2F2F, mouseX, mouseY);
         } else if (f.unread() > 0) {
            String n = f.unread() > 9 ? "9+" : String.valueOf(f.unread());
            int bw = this.font.width(n) + 6;
            g.fill(x + LIST_W - 6 - bw, ry + 6, x + LIST_W - 6, ry + 16, 0xFFD33333);
            g.text(this.font, n, x + LIST_W - 3 - bw, ry + 7, 0xFFFFFFFF, false);
         }
      }
      g.disableScissor();
   }

   private void mini(GuiGraphicsExtractor g, int x, int y, String s, int color, int mouseX, int mouseY) {
      boolean hot = mouseX >= x && mouseX < x + 13 && mouseY >= y && mouseY < y + 13;
      Ui.tile(g, x, y, 13, 13, hot ? Cosmetics.mix(color, 0xFFFFFFFF, 0.2F) : color);
      g.centeredText(this.font, s, x + 7, y + 3, 0xFFFFFFFF);
   }

   private void wrapped(GuiGraphicsExtractor g, Component c, int x, int y, int w, int color) {
      List<FormattedCharSequence> lines = this.font.split(c, w);
      for (int i = 0; i < lines.size(); i++) {
         g.text(this.font, lines.get(i), x, y + i * 10, color, false);
      }
   }

   private void drawChat(GuiGraphicsExtractor g) {
      int cx = this.x0 + LIST_W + 1;
      int cw = this.pw - LIST_W - 1;
      Friend f = this.openFriend();
      if (f == null) {
         List<FormattedCharSequence> lines = this.font.split(Component.translatable("creatorbadges.friends.pick"), cw - 40);
         int y = this.y0 + this.ph / 2 - lines.size() * 5;
         for (int i = 0; i < lines.size(); i++) {
            g.centeredText(this.font, lines.get(i), cx + cw / 2, y + i * 10, 0xFF9A9A9A);
         }
         return;
      }
      // the friend on top
      Faces.draw(g, f.uuid(), cx + 8, this.y0 + 26, 16);
      Faces.dot(g, cx + 21, this.y0 + 39, f.online());
      g.text(this.font, f.name(), cx + 30, this.y0 + 26, 0xFFFFFFFF, true);
      g.text(this.font, Component.translatable(f.online() ? "creatorbadges.card.online" : "creatorbadges.card.offline"), cx + 30, this.y0 + 35, 0xFF8A8A8A, false);
      g.fill(cx, this.y0 + 46, cx + cw, this.y0 + 47, LINE);
      g.fill(cx, this.y0 + this.ph - 27, cx + cw, this.y0 + this.ph - 26, LINE);

      // messages, newest at the bottom (bubbles: yours on the right in green)
      int top = this.y0 + 50;
      int bottom = this.y0 + this.ph - 30;
      int maxW = (int)(cw * 0.7F);
      List<Object[]> lines = new ArrayList<>(); // {sequence, mine, bubble width, first line, last line}
      for (Msg m : this.messages) {
         List<FormattedCharSequence> split = this.font.split(Component.literal(m.body()), maxW - 8);
         int bw = 0;
         for (FormattedCharSequence s : split) {
            bw = Math.max(bw, this.font.width(s));
         }
         for (int i = 0; i < split.size(); i++) {
            lines.add(new Object[]{split.get(i), m.mine(), bw + 8, i == 0, i == split.size() - 1});
         }
      }
      if (lines.isEmpty()) {
         g.centeredText(this.font, Component.translatable("creatorbadges.friends.hi", f.name()), cx + cw / 2, (top + bottom) / 2, 0xFF8A8A8A);
         return;
      }
      int lineH = 10;
      int gap = 0;
      for (Object[] l : lines) {
         if ((boolean)l[4]) {
            gap += 4;
         }
      }
      int total = lines.size() * lineH + gap;
      int view = bottom - top;
      this.chatScroll = Math.max(0, Math.min(this.chatScroll, Math.max(0, total - view)));
      int y = bottom - total + this.chatScroll;
      g.enableScissor(cx, top, cx + cw, bottom);
      for (Object[] l : lines) {
         boolean mine = (boolean)l[1];
         int bw = (int)l[2];
         int bx = mine ? cx + cw - 8 - bw : cx + 8;
         int padTop = (boolean)l[3] ? 2 : 0;
         int padBottom = (boolean)l[4] ? 2 : 0;
         g.fill(bx, y - padTop, bx + bw, y + lineH + padBottom, mine ? 0xFF2F6B2F : 0xFF303030);
         g.text(this.font, (FormattedCharSequence)l[0], bx + 4, y + 1, 0xFFFFFFFF, false);
         y += lineH + ((boolean)l[4] ? 4 : 0);
      }
      g.disableScissor();
   }

   // ---------- clicks and scrolling ----------
   @Override
   public boolean mouseClicked(MouseButtonEvent ev, boolean dbl) {
      if (super.mouseClicked(ev, dbl)) {
         return true;
      }
      if (ev.button() != 0) {
         return false;
      }
      double mx = ev.x();
      double my = ev.y();
      int x = this.x0;
      int y = this.listTop();
      if (mx < x || mx >= x + LIST_W || my < y) {
         return false;
      }
      int i = this.listScroll + (int)((my - y) / ROW);
      if (i < 0 || i >= this.friends.size()) {
         return false;
      }
      Friend f = this.friends.get(i);
      int ry = y + (i - this.listScroll) * ROW;
      if (f.state().equals("in") && my >= ry + 4 && my < ry + 17) {
         if (mx >= x + LIST_W - 30 && mx < x + LIST_W - 17) {
            this.click();
            LauncherLink.acceptFriend(f.uuid()).thenRun(() -> Minecraft.getInstance().execute(this::refresh));
            return true;
         }
         if (mx >= x + LIST_W - 15 && mx < x + LIST_W - 2) {
            this.click();
            LauncherLink.removeFriend(f.uuid()).thenRun(() -> Minecraft.getInstance().execute(this::refresh));
            return true;
         }
      }
      if (f.state().equals("friend")) {
         this.click();
         this.openChat(f);
         return true;
      }
      return false;
   }

   @Override
   public boolean mouseScrolled(double mx, double my, double sx, double sy) {
      if (mx < this.x0 + LIST_W) {
         this.listScroll -= (int)Math.signum(sy);
      } else {
         this.chatScroll += (int)(sy * 12);
      }
      return true;
   }

   private void click() {
      AbstractWidget.playButtonClickSound(Minecraft.getInstance().getSoundManager());
   }

   @Override
   public void onClose() {
      this.minecraft.gui.setScreen(this.parent);
   }
}
