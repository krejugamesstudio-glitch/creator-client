package com.creatorlauncher.badges;

import com.creatorlauncher.badges.pet.PetClient;
import com.mojang.brigadier.arguments.StringArgumentType;
import com.mojang.brigadier.builder.LiteralArgumentBuilder;
import com.mojang.brigadier.context.CommandContext;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.command.v2.ClientCommandRegistrationCallback;
import net.fabricmc.fabric.api.client.command.v2.ClientCommands;
import net.fabricmc.fabric.api.client.command.v2.FabricClientCommandSource;
import net.minecraft.ChatFormatting;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.commands.SharedSuggestionProvider;
import net.minecraft.network.chat.Component;
import net.minecraft.util.Util;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public final class CreatorBadges implements ClientModInitializer {
   public static final Logger LOGGER = LoggerFactory.getLogger("CreatorBadges");

   public void onInitializeClient() {
      ModConfig.load();
      BadgeList.load();
      PetClient.init();
      // Szafka and Ustawienia buttons beside the main menu and the pause menu (the old top-left Wardrobe and coin buttons are gone)
      MenuButtons.init();
      Midas.init();
      LauncherLink.refreshCosmetics();
      LauncherLink.refreshSettings();
      ClientCommandRegistrationCallback.EVENT
         .register(
            (ClientCommandRegistrationCallback)(dispatcher, buildContext) -> {
               {
                  // for everyone (for now): /statrack poziom <0-10> shows that level of the statrack you wear at once,
                  // only on your own screen (others still see your real kills); /statrack reset goes back to your kills
                  LiteralArgumentBuilder<FabricClientCommandSource> st = ClientCommands.literal("statrack");
                  for (String verb : new String[]{"poziom", "ustaw", "set", "level"}) {
                     st.then(ClientCommands.literal(verb)
                        .then(ClientCommands.argument("poziom", com.mojang.brigadier.arguments.IntegerArgumentType.integer(0, Midas.LEVELS.length))
                           .executes(ctx -> {
                              int lvl = com.mojang.brigadier.arguments.IntegerArgumentType.getInteger(ctx, "poziom");
                              String worn = LauncherLink.statrack();
                              if (!"midas".equals(worn) && !"glitch".equals(worn)) {
                                 ctx.getSource().sendFeedback(net.minecraft.network.chat.Component.translatable("creatorbadges.dev.noStatrack").withColor(0xFF7B7B));
                                 return 1;
                              }
                              Midas.devLevel = lvl;
                              ctx.getSource().sendFeedback(net.minecraft.network.chat.Component.translatable("creatorbadges.dev.set",
                                 net.minecraft.network.chat.Component.translatable("creatorbadges.item." + worn), lvl, Midas.LEVELS.length).withColor(0xFFD24A));
                              return 1;
                           })));
                  }
                  st.then(ClientCommands.literal("reset").executes(ctx -> {
                     Midas.devLevel = -1;
                     ctx.getSource().sendFeedback(net.minecraft.network.chat.Component.translatable("creatorbadges.dev.reset").withColor(0xFFD24A));
                     return 1;
                  }));
                  st.executes(ctx -> {
                     ctx.getSource().sendFeedback(net.minecraft.network.chat.Component.translatable("creatorbadges.dev.help", Midas.LEVELS.length).withColor(0xC9A24A));
                     return 1;
                  });
                  dispatcher.register(st);
               }

            }
         );
   }
}
