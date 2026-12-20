package com.creatorlauncher.badges.pet;

import com.creatorlauncher.badges.LauncherLink;
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.math.Axis;
import java.util.List;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.rendering.v1.level.LevelRenderContext;
import net.fabricmc.fabric.api.client.rendering.v1.level.LevelRenderEvents;
import net.fabricmc.fabric.api.event.client.player.ClientPreAttackCallback;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.client.renderer.texture.OverlayTexture;
import net.minecraft.core.BlockPos;
import net.minecraft.core.particles.ParticleTypes;
import net.minecraft.resources.Identifier;
import net.minecraft.tags.BlockTags;
import net.minecraft.tags.FluidTags;
import net.minecraft.util.LightCoordsUtil;
import net.minecraft.util.Mth;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.level.material.FluidState;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.HitResult;
import net.minecraft.world.phys.Vec3;
import net.minecraft.world.phys.HitResult.Type;

public final class PetClient {
   private static final Identifier TEXTURE = Identifier.fromNamespaceAndPath("creatorbadges", "textures/entity/dog.png");
   private static final float SCALE = 0.72F;
   private static final PetBrain BRAIN = new PetBrain();
   private static final PetBrain.PlayerState PLAYER = new PetBrain.PlayerState();
   private static DogModel model;
   private static ClientLevel lastLevel;
   private static float animClock;
   private static int pollTicks;
   private static String lastPet = "";

   private PetClient() {
   }

   public static void init() {
      ClientTickEvents.END_CLIENT_TICK.register(PetClient::tick);
      LevelRenderEvents.COLLECT_SUBMITS.register(PetClient::render);
      ClientPreAttackCallback.EVENT
         .register(
            (ClientPreAttackCallback)(mc, player, clicks) -> {
               if (enabled() && BRAIN.placed && mc.level != null && clicks > 0) {
                  Vec3 v = player.getDeltaMovement();
                  if (player.onGround() && !(v.x * v.x + v.z * v.z > 4.0E-4)) {
                     Vec3 eye = player.getEyePosition(1.0F);
                     Vec3 look = player.getViewVector(1.0F);
                     double reach = 4.5;
                     HitResult aim = mc.hitResult;
                     if (aim != null && aim.getType() != Type.MISS) {
                        reach = Math.min(reach, aim.getLocation().distanceTo(eye) + 0.05);
                     }

                     double d = BRAIN.hit(eye.x, eye.y, eye.z, look.x, look.y, look.z, reach);
                     if (d < 0.0) {
                        return false;
                     } else {
                        BRAIN.pet();

                        for (int i = 0; i < 6; i++) {
                           double a = i / 6.0 * Math.PI * 2.0;
                           mc.level
                              .addParticle(
                                 ParticleTypes.HEART, BRAIN.x + Math.cos(a) * 0.35, BRAIN.y + 0.75 + i % 2 * 0.15, BRAIN.z + Math.sin(a) * 0.35, 0.0, 0.05, 0.0
                              );
                        }

                        return true;
                     }
                  } else {
                     return false;
                  }
               } else {
                  return false;
               }
            }
         );
   }

   private static boolean enabled() {
      // only the chibi for now (the puppy is left out of the wardrobe)
      return "chibi".equals(LauncherLink.pet());
   }

   private static boolean chibi() {
      return "chibi".equals(LauncherLink.pet());
   }

   private static void tick(Minecraft mc) {
      if (pollTicks-- <= 0) {
         pollTicks = 200;
         LauncherLink.refreshCosmetics();
      }

      LocalPlayer p = mc.player;
      final ClientLevel level = mc.level;
      if (p == null || level == null || !enabled()) {
         BRAIN.reset();
         lastLevel = null;
      } else if (!mc.isPaused()) {
         if (level != lastLevel || !LauncherLink.pet().equals(lastPet)) {
            BRAIN.reset();
            ChibiClient.reset();
            lastLevel = level;
            lastPet = LauncherLink.pet();
         }

         PLAYER.x = p.getX();
         PLAYER.y = p.getY();
         PLAYER.z = p.getZ();
         PLAYER.prevX = p.xo;
         PLAYER.prevZ = p.zo;
         PLAYER.velY = p.getDeltaMovement().y;
         PLAYER.yaw = p.getYRot();
         PLAYER.onGround = p.onGround();
         PLAYER.flying = p.getAbilities().flying || p.isFallFlying();
         PLAYER.sneaking = p.isCrouching();
         PLAYER.sprinting = p.isSprinting();
         PLAYER.riding = p.isPassenger();
         PLAYER.inWater = p.isInWater() || p.isInLava();
         BRAIN.tick(PLAYER, new PetBrain.Level() {
            @Override
            public double[] collide(double x, double y, double z, double w, double h, double dx, double dy, double dz) {
               AABB box = new AABB(x - w / 2.0, y, z - w / 2.0, x + w / 2.0, y + h, z + w / 2.0);
               Vec3 m = Entity.collideBoundingBox((Entity)null, new Vec3(dx, dy, dz), box, level, List.of());
               return new double[]{m.x, m.y, m.z};
            }

            @Override
            public boolean free(double x, double y, double z, double w, double h) {
               return level.noCollision(new AABB(x - w / 2.0, y, z - w / 2.0, x + w / 2.0, y + h, z + w / 2.0));
            }

            @Override
            public double bottomY() {
               return level.getMinY();
            }

            @Override
            public int fluid(double x, double y, double z) {
               BlockPos bp = BlockPos.containing(x, y, z);
               FluidState fs = level.getFluidState(bp);
               if (level.getBlockState(bp).is(BlockTags.FIRE)) {
                  return 2;
               } else if (!fs.isEmpty() && !(y - bp.getY() > fs.getHeight(level, bp) + 0.05)) {
                  return fs.is(FluidTags.LAVA) ? 2 : (fs.is(FluidTags.WATER) ? 1 : 0);
               } else {
                  return 0;
               }
            }
         });
         if (chibi()) {
            ChibiClient.tick(mc, p, level, BRAIN);
         }
      }
   }

   private static void render(LevelRenderContext ctx) {
      Minecraft mc = Minecraft.getInstance();
      if (enabled() && BRAIN.placed && mc.level != null && ctx.poseStack() != null) {
         if (chibi()) {
            ChibiClient.render(ctx, BRAIN);
         } else {
            if (model == null) {
               model = new DogModel();
            }

            float pt = mc.getDeltaTracker().getGameTimeDeltaPartialTick(false);
            animClock = animClock + mc.getDeltaTracker().getRealtimeDeltaTicks() / 20.0F;
            double x = Mth.lerp(pt, BRAIN.prevX, BRAIN.x);
            double y = Mth.lerp(pt, BRAIN.prevY, BRAIN.y);
            double z = Mth.lerp(pt, BRAIN.prevZ, BRAIN.z);
            float yaw = BRAIN.prevYaw + PetBrain.wrap(BRAIN.yaw - BRAIN.prevYaw) * pt;
            float head = Mth.lerp(pt, BRAIN.prevHead, BRAIN.head);
            float stride = Mth.lerp(pt, BRAIN.prevStride, BRAIN.stride);
            boolean run = BRAIN.anim.equals("run");
            boolean sneak = BRAIN.anim.equals("sneak");
            float strideLen = run ? 1.9F : (sneak ? 0.7F : 1.15F);
            float phase = stride / strideLen * (float) (Math.PI * 2);
            float perTick = BRAIN.stride - BRAIN.prevStride;
            float amp = Math.max(0.35F, Math.min(1.0F, perTick / (run ? 0.25F : (sneak ? 0.07F : 0.19F))));
            float headRad = (float)Math.toRadians(head);
            float happy = Math.max(0.0F, Math.min(1.0F, (BRAIN.happyTicks - pt) / 15.0F));
            DogPose now = DogPose.of(BRAIN.anim, animClock, phase, headRad, happy, amp);
            float k = Math.min(1.0F, (BRAIN.animTicks + pt) / 7.0F);
            k = k * k * (3.0F - 2.0F * k);
            DogPose pose = k >= 1.0F ? now : DogPose.mix(DogPose.of(BRAIN.lastAnim, animClock, phase, headRad, happy, amp), now, k);
            model.apply(pose);
            Vec3 cam = mc.gameRenderer.mainCamera().position();
            PoseStack ms = ctx.poseStack();
            ms.pushPose();
            ms.translate(x - cam.x, y - cam.y, z - cam.z);
            ms.mulPose(Axis.YP.rotationDegrees(180.0F - yaw));
            ms.scale(0.72F, 0.72F, 0.72F);
            ms.scale(-1.0F, -1.0F, 1.0F);
            ms.translate(0.0F, -1.501F, 0.0F);
            int light = LightCoordsUtil.getLightCoords(mc.level, BlockPos.containing(x, y + 0.3, z));
            ctx.submitNodeCollector().submitModelPart(model.root, ms, RenderTypes.entityCutout(TEXTURE), light, OverlayTexture.NO_OVERLAY, null);
            ms.popPose();
         }
      }
   }
}
