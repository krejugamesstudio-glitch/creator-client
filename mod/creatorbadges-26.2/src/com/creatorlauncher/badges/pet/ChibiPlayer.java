package com.creatorlauncher.badges.pet;

import java.util.Random;

public final class ChibiPlayer {
   private static final int VANISH_GONE = 14;
   private static final int VANISH_BACK = 20;
   private static final int ENDER_GONE = 13;
   private static final int JUMP_UP = 3;
   private static final int JUMP_TOP = 9;
   private static final int JUMP_LAND = 10;
   private static final String[] FUN = new String[]{
      "wave", "cheer", "clap", "joy", "dance", "bounce", "idlesway", "happysway", "spin", "bow", "nod", "standtall", "shake"
   };
   private final ChibiFrames frames;
   private String clip = "idle";
   private long clipMs;
   private boolean loop = true;
   private String oneShot;
   private boolean hidden;
   private boolean vanishing;
   private int lastHappy;
   private int idleTicks;
   private int nextFun = 80;
   private final Random rnd = new Random();
   public boolean mirror;
   public double ghostX;
   public double ghostY;
   public double ghostZ;
   public long ghostMs = -1L;
   public boolean ghostMirror;
   /** Set when the chibi teleported to the player: ChibiClient adds the purple portal particles and the Enderman sound. */
   public boolean teleportFx;

   public ChibiPlayer(ChibiFrames frames) {
      this.frames = frames;
   }

   public void reset() {
      this.clip = "idle";
      this.clipMs = 0L;
      this.oneShot = null;
      this.hidden = false;
      this.vanishing = false;
      this.ghostMs = -1L;
   }

   public void tick(PetBrain b, boolean sneaking, boolean playerDead, boolean holdingBlock, float rel) {
      double moved = Math.hypot(b.x - b.prevX, b.z - b.prevZ);
      boolean moving = moved > 0.015 && !b.anim.equals("sit") && !b.anim.equals("lie") && !b.anim.equals("stand");
      if (moving && (this.mirror ? rel > 20.0F : rel < -20.0F)) {
         this.mirror = !this.mirror;
      }

      if (this.ghostMs >= 0L) {
         // the copy left behind dissolves twice as fast as on death
         this.ghostMs += 100L;
         if (this.ghostMs > this.frames.clips.get("vanish").timeOf(16)) {
            this.ghostMs = -1L;
         }
      }

      if (playerDead && !this.hidden && !this.vanishing) {
         this.play("vanish", false);
         this.oneShot = "vanish";
         this.vanishing = true;
      }

      if (this.vanishing) {
         this.clipMs += 50L;
         ChibiFrames.Clip v = this.frames.clips.get("vanish");
         if (v.frameAt(this.clipMs, false) >= 14) {
            this.vanishing = false;
            this.hidden = true;
         }
      } else if (this.hidden) {
         if (!playerDead) {
            this.hidden = false;
            this.play("vanish", false);
            this.clipMs = this.frames.clips.get("vanish").timeOf(20);
            this.oneShot = "vanish";
         }
      } else {
         if (b.teleported) {
            b.teleported = false;
            if ("void".equals(b.teleportReason)) {
               this.play("hurt", false);
               this.oneShot = "hurt";
            } else {
               this.ghostX = b.fromX;
               this.ghostY = b.fromY;
               this.ghostZ = b.fromZ;
               // Enderman-style teleport: it dissolves where it was and builds up again next to you, with purple
               // portal particles at both places (no "enderman" clip any more: that one carried a block)
               this.ghostMs = this.frames.clips.get("vanish").timeOf(1);
               this.ghostMirror = this.mirror;
               this.play("vanish", false);
               this.clipMs = this.frames.clips.get("vanish").timeOf(18);
               this.oneShot = "vanish";
               this.teleportFx = true;
            }
         }

         if (b.happyTicks > this.lastHappy && !moving) {
            this.play("love", false);
            this.oneShot = "love";
         }

         this.lastHappy = b.happyTicks;
         if (this.oneShot != null) {
            ChibiFrames.Clip c = this.frames.clips.get(this.oneShot.equals("land") ? "mcjump" : this.oneShot);
            boolean done = this.clipMs >= c.total;
            boolean calm = this.oneShot.equals("love") || this.oneShot.equals("land") || isFun(this.oneShot);
            boolean interrupt = calm && (moving || b.burnTicks > 0 || !b.onGround || b.inWater);
            if (!done && !interrupt) {
               this.clipMs += 50L;
               return;
            }

            this.oneShot = null;
         }

         String want;
         if (b.burnTicks > 0) {
            want = moving ? "firepanic" : "onfire";
         } else if (b.inWater && !b.onGround) {
            want = "crawl";
         } else if (!b.onGround) {
            want = "air";
         } else if (moving) {
            want = b.anim.equals("run") ? "run" : (b.anim.equals("sneak") ? "sneakwalk" : (holdingBlock ? "blockwalk" : "walk"));
         } else if (sneaking) {
            want = "crouch";
         } else if (holdingBlock) {
            want = "holdblock";
         } else {
            want = "idle";
         }

         if (this.clip.equals("air") && !want.equals("air") && b.onGround) {
            this.play("land", false);
            this.clipMs = this.frames.clips.get("mcjump").timeOf(10);
            this.oneShot = "land";
         } else {
            if (want.equals("idle")) {
               if (++this.idleTicks > this.nextFun) {
                  this.idleTicks = 0;
                  this.nextFun = 60 + this.rnd.nextInt(80);
                  String fun = FUN[this.rnd.nextInt(FUN.length)];
                  this.play(fun, false);
                  this.oneShot = fun;
                  return;
               }
            } else {
               this.idleTicks = 0;
            }

            if (!want.equals(this.clip)) {
               this.play(want, true);
               if (want.equals("air")) {
                  this.clipMs = this.frames.clips.get("mcjump").timeOf(3);
               }
            } else {
               this.clipMs += 50L;
            }
         }
      }
   }

   private static boolean isFun(String name) {
      for (String f : FUN) {
         if (f.equals(name)) {
            return true;
         }
      }

      return false;
   }

   private void play(String name, boolean loops) {
      this.clip = name;
      this.clipMs = 0L;
      this.loop = loops;
   }

   public int frame(float pt) {
      if (this.hidden) {
         return -1;
      } else if (this.clip.equals("crouch")) {
         return this.frames.clips.get("sneakwalk").start;
      } else if (this.clip.equals("holdblock")) {
         return this.frames.clips.get("blockwalk").start;
      } else if (!this.clip.equals("air") && !this.clip.equals("land")) {
         ChibiFrames.Clip c = this.frames.clips.get(this.clip);
         return c == null ? -1 : c.start + c.frameAt(this.clipMs + (long)(pt * 50.0F), this.loop);
      } else {
         ChibiFrames.Clip j = this.frames.clips.get("mcjump");
         int f = j.frameAt(this.clipMs + (long)(pt * 50.0F), false);
         if (this.clip.equals("air")) {
            f = Math.min(f, 9);
         }

         return j.start + f;
      }
   }

   public int ghostFrame(float pt) {
      if (this.ghostMs < 0L) {
         return -1;
      } else {
         ChibiFrames.Clip c = this.frames.clips.get("vanish");
         int f = c.frameAt(this.ghostMs + (long)(pt * 100.0F), false);
         return f >= 16 ? -1 : c.start + f;
      }
   }
}
