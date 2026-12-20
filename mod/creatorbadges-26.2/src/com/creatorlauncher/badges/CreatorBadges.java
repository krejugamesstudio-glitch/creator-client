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
               if (Midas.isDev()) {
                  // developer only: /statrack ustaw <0-10> shows that gold level at once, /statrack reset goes back to your kills
                  LiteralArgumentBuilder<FabricClientCommandSource> st = ClientCommands.literal("statrack");
                  for (String verb : new String[]{"ustaw", "set"}) {
                     st.then(ClientCommands.literal(verb)
                        .then(ClientCommands.argument("poziom", com.mojang.brigadier.arguments.IntegerArgumentType.integer(0, Midas.LEVELS.length))
                           .executes(ctx -> {
                              int lvl = com.mojang.brigadier.arguments.IntegerArgumentType.getInteger(ctx, "poziom");
                              Midas.devLevel = lvl;
                              ctx.getSource().sendFeedback(net.minecraft.network.chat.Component.translatable("creatorbadges.dev.set", lvl, Midas.LEVELS.length).withColor(0xFFD24A));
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

               for (String cmd : new String[]{"yt", "creator"}) {
                  dispatcher.register(
                     (LiteralArgumentBuilder)ClientCommands.literal(cmd)
                        .then(
                           ClientCommands.argument("nick", StringArgumentType.word())
                              .suggests((ctx, builder) -> SharedSuggestionProvider.suggest(suggestions(), builder))
                              .executes(CreatorBadges::openChannel)
                        )
                  );
               }
            }
         );
   }

   private static List<String> suggestions() {
      List<String> names = new ArrayList<>();
      Minecraft client = Minecraft.getInstance();
      if (client.getConnection() != null) {
         for (PlayerInfo entry : client.getConnection().getOnlinePlayers()) {
            if (BadgeList.has(entry.getProfile().id())) {
               names.add(entry.getProfile().name());
            }
         }
      }

      for (String name : BadgeList.names()) {
         if (!names.contains(name)) {
            names.add(name);
         }
      }

      return names;
   }

   private static int openChannel(CommandContext<FabricClientCommandSource> ctx) {
      String nick = StringArgumentType.getString(ctx, "nick");
      Optional<BadgeList.Entry> entry = Optional.empty();
      Minecraft client = Minecraft.getInstance();
      if (client.getConnection() != null) {
         for (PlayerInfo p : client.getConnection().getOnlinePlayers()) {
            if (p.getProfile().name().toLowerCase(Locale.ROOT).equals(nick.toLowerCase(Locale.ROOT))) {
               entry = BadgeList.get(p.getProfile().id());
               break;
            }
         }
      }

      if (entry.isEmpty()) {
         entry = BadgeList.byName(nick);
      }

      if (entry.isEmpty()) {
         ((FabricClientCommandSource)ctx.getSource()).sendError(Component.translatable("creatorbadges.yt.unknown", new Object[]{nick}));
         return 0;
      } else {
         String url = entry.get().url();
         if (!BadgeList.isLink(entry.get().platform(), url)) {
            ((FabricClientCommandSource)ctx.getSource())
               .sendFeedback(Component.translatable("creatorbadges.yt.nochannel", new Object[]{nick}).withStyle(ChatFormatting.GRAY));
            return 0;
         } else {
            ((FabricClientCommandSource)ctx.getSource())
               .sendFeedback(Component.translatable("creatorbadges.yt.opening", new Object[]{nick}).withStyle(ChatFormatting.GREEN));
            Util.getPlatform().openUri(url);
            return 1;
         }
      }
   }
}
