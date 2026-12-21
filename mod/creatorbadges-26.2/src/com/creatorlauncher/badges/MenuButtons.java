package com.creatorlauncher.badges;

import net.fabricmc.fabric.api.client.screen.v1.ScreenEvents;
import net.fabricmc.fabric.api.client.screen.v1.Screens;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.Tooltip;
import net.minecraft.client.gui.narration.NarrationElementOutput;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;

/**
 * Our own buttons in the main menu and the pause menu: Szafka (cosmetics), Znajomi (friends and chat), Wizytowka (player cards)
 * and Ustawienia (settings).
 * A column on the right side, or on the left when Essential is installed (it uses the right side) or the player chose so.
 */
public final class MenuButtons {
   static final Identifier WARDROBE = Identifier.fromNamespaceAndPath("creatorbadges", "textures/gui/menu-wardrobe.png");
   static final Identifier SETTINGS = Identifier.fromNamespaceAndPath("creatorbadges", "textures/gui/menu-settings.png");
   static final Identifier FRIENDS = Identifier.fromNamespaceAndPath("creatorbadges", "textures/gui/menu-friends.png");
   static final Identifier CARD = Identifier.fromNamespaceAndPath("creatorbadges", "textures/gui/menu-card.png");
   private static final int W = 104;
   private static final int H = 20;
   private static final int GAP = 4;

   private MenuButtons() {
   }

   public static void init() {
      ScreenEvents.AFTER_INIT.register((client, screen, width, height) -> {
         if (screen instanceof TitleScreen || screen instanceof PauseScreen) {
            add(client, screen, width, height);
         }
      });
   }

   private static void add(Minecraft mc, Screen screen, int width, int height) {
      boolean left = ModConfig.buttonsLeft();
      // the vanilla menu buttons are about 204 wide in the middle; when there is no room beside them, only icons
      boolean compact = width / 2 - 102 - 8 < W + 6;
      int w = compact ? H : W;
      int x = left ? 6 : width - 6 - w;
      int y = height / 2 - (4 * H + 3 * GAP) / 2;
      int step = H + GAP;
      Screens.getWidgets(screen).add(new SideButton(x, y, w, H, Component.translatable("creatorbadges.menu.wardrobe"), WARDROBE, compact,
         () -> mc.gui.setScreen(new WardrobeScreen(screen))));
      Screens.getWidgets(screen).add(new SideButton(x, y + step, w, H, Component.translatable("creatorbadges.menu.friends"), FRIENDS, compact,
         () -> mc.gui.setScreen(new FriendsScreen(screen))));
      Screens.getWidgets(screen).add(new SideButton(x, y + 2 * step, w, H, Component.translatable("creatorbadges.menu.card"), CARD, compact,
         () -> mc.gui.setScreen(new CardScreen(screen, ""))));
      Screens.getWidgets(screen).add(new SideButton(x, y + 3 * step, w, H, Component.translatable("creatorbadges.menu.settings"), SETTINGS, compact,
         () -> mc.gui.setScreen(new CreatorSettingsScreen(screen))));
   }

   /** A dark bevelled tile with the label on the left and the icon on the right; green strip on hover. */
   static final class SideButton extends AbstractWidget {
      private final Identifier icon;
      private final boolean compact;
      private final Runnable action;

      SideButton(int x, int y, int w, int h, Component label, Identifier icon, boolean compact, Runnable action) {
         super(x, y, w, h, label);
         this.icon = icon;
         this.compact = compact;
         this.action = action;
         if (compact) {
            this.setTooltip(Tooltip.create(label));
         }
      }

      @Override
      protected void extractWidgetRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
         boolean hot = this.isHoveredOrFocused();
         int x = this.getX();
         int y = this.getY();
         Ui.tile(g, x, y, this.width, this.height, hot ? 0xF0484848 : 0xE6303030);
         if (hot) {
            g.fill(x + 1, y + 1, x + 3, y + this.height - 1, Ui.GREEN);
         }

         int is = this.height - 6;
         int ix = this.compact ? x + (this.width - is) / 2 : x + this.width - is - 5;
         g.blit(RenderPipelines.GUI_TEXTURED, this.icon, ix, y + 3, 0.0F, 0.0F, is, is, 96, 96, 96, 96);
         if (!this.compact) {
            g.text(Minecraft.getInstance().font, this.getMessage(), x + 8, y + (this.height - 8) / 2, hot ? Ui.TEXT : 0xFFE2E2E2, true);
         }
      }

      @Override
      public void onClick(MouseButtonEvent event, boolean doubleClick) {
         this.action.run();
      }

      @Override
      protected void updateWidgetNarration(NarrationElementOutput out) {
         this.defaultButtonNarrationText(out);
      }
   }
}
