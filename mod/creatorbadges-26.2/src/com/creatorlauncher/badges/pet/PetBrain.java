package com.creatorlauncher.badges.pet;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.PriorityQueue;

public final class PetBrain {
   public static final double W = 0.3;
   public static final double H = 0.6;
   private static final double STEP = 0.6;
   private static final double FOLLOW = 3.5;
   public double x;
   public double y;
   public double z;
   public double prevX;
   public double prevY;
   public double prevZ;
   public double vx;
   public double vy;
   public double vz;
   public float yaw;
   public float prevYaw;
   public float head;
   public float prevHead;
   public float stride;
   public float prevStride;
   public boolean onGround;
   public boolean placed;
   public boolean inWater;
   public boolean drowning;
   public int burnTicks;
   public boolean teleported;
   public double fromX;
   public double fromY;
   public double fromZ;
   public double hitHeight = 0.75;
   public String teleportReason = "";
   private int underTicks;
   public String anim = "sit";
   public String lastAnim = "sit";
   public int animTicks;
   public int happyTicks;
   private final ArrayDeque<double[]> trail = new ArrayDeque<>();
   private int stopTicks;
   private int standTicks;
   private int stuckTicks;
   private int restTicks;
   private int playerAirTicks;
   private int jumpTicks;
   private int airTicks;
   private int noWayTicks;
   private int repathTicks;
   private boolean hasRest;
   private double restX;
   private double restY;
   private double restZ;
   private List<double[]> path;
   private int pathIndex;
   private double pathGoalX = Double.NaN;
   private double pathGoalY;
   private double pathGoalZ;

   public void reset() {
      this.placed = false;
      this.hitHeight = 0.75;
      this.trail.clear();
      this.path = null;
   }

   public void pet() {
      this.happyTicks = 50;
      this.restTicks = 0;
   }

   public double hit(double ox, double oy, double oz, double dx, double dy, double dz, double max) {
      double r = 0.42;
      double[] lo = new double[]{this.x - r, this.y, this.z - r};
      double[] hi = new double[]{this.x + r, this.y + this.hitHeight, this.z + r};
      double[] o = new double[]{ox, oy, oz};
      double[] d = new double[]{dx, dy, dz};
      double t0 = 0.0;
      double t1 = max;

      for (int i = 0; i < 3; i++) {
         if (Math.abs(d[i]) < 1.0E-9) {
            if (o[i] < lo[i] || o[i] > hi[i]) {
               return -1.0;
            }
         } else {
            double a = (lo[i] - o[i]) / d[i];
            double b = (hi[i] - o[i]) / d[i];
            if (a > b) {
               double s = a;
               a = b;
               b = s;
            }

            t0 = Math.max(t0, a);
            t1 = Math.min(t1, b);
            if (t0 > t1) {
               return -1.0;
            }
         }
      }

      return t0;
   }

   public void tick(PetBrain.PlayerState p, PetBrain.Level lv) {
      this.prevX = this.x;
      this.prevY = this.y;
      this.prevZ = this.z;
      this.prevYaw = this.yaw;
      this.prevHead = this.head;
      this.prevStride = this.stride;
      if (this.happyTicks > 0) {
         this.happyTicks--;
      }

      if (!this.placed) {
         this.appearNear(p, lv);
         this.placed = true;
         this.prevX = this.x;
         this.prevY = this.y;
         this.prevZ = this.z;
         this.prevYaw = this.yaw;
      }

      boolean playerAway = p.flying || p.riding;
      boolean playerGrounded = (p.onGround || p.inWater) && !playerAway;
      int fFeet = lv.fluid(this.x, this.y + 0.1, this.z);
      int fMid = lv.fluid(this.x, this.y + 0.45, this.z);
      int fHead = lv.fluid(this.x, this.y + 0.8, this.z);
      this.inWater = fMid == 1 || fFeet == 1 && !this.onGround;
      boolean inLava = fFeet == 2 || fMid == 2;

      for (int i = 0; i < 4 && !inLava; i++) {
         double cx = this.x + ((i & 1) == 0 ? -0.2 : 0.2);
         double cz = this.z + ((i & 2) == 0 ? -0.2 : 0.2);
         inLava = lv.fluid(cx, this.y + 0.1, cz) == 2 || lv.fluid(cx, this.y + 0.5, cz) == 2;
      }

      if (inLava) {
         this.burnTicks = 120;
      } else if (fFeet == 1 || fMid == 1) {
         this.burnTicks = 0;
      } else if (this.burnTicks > 0) {
         this.burnTicks--;
      }

      this.underTicks = fHead == 1 ? this.underTicks + 1 : 0;
      this.drowning = this.underTicks > 60;
      this.playerAirTicks = playerGrounded ? 0 : this.playerAirTicks + 1;
      if (playerGrounded) {
         double[] last = this.trail.peekLast();
         if (last != null && dist2(last[0], last[1], last[2], p.x, p.y, p.z) > 9.0) {
            this.trail.clear();
            last = null;
         }

         if (last == null || dist2(last[0], last[1], last[2], p.x, p.y, p.z) > 0.09) {
            this.trail.addLast(new double[]{p.x, p.y, p.z});
         }

         while (this.trail.size() > 240) {
            this.trail.removeFirst();
         }
      }

      double pMove = Math.hypot(p.x - p.prevX, p.z - p.prevZ);
      this.stopTicks = pMove < 0.02 && playerGrounded ? this.stopTicks + 1 : 0;
      double toPlayer = Math.sqrt(dist2(this.x, this.y, this.z, p.x, p.y, p.z));
      if (!playerGrounded || !(toPlayer > 22.0) && this.noWayTicks <= 40 && this.stuckTicks <= 60 && !(this.y < lv.bottomY() - 4.0) && this.underTicks <= 130) {
         double tx = this.x;
         double ty = this.y;
         double tz = this.z;
         double speed = 0.0;
         boolean resting = false;
         if (playerAway || this.playerAirTicks > 25) {
            this.hasRest = false;
            this.path = null;
         } else if (this.stopTicks > 2) {
            if (!this.hasRest) {
               this.chooseRestSpot(p, lv);
            }

            tx = this.restX;
            ty = this.restY;
            tz = this.restZ;
            double rd = Math.hypot(this.restX - this.x, this.restZ - this.z);
            resting = rd < 0.3 && Math.abs(this.restY - this.y) < 0.7;
            speed = resting ? 0.0 : (rd > 5.0 ? 0.24 : 0.2);
         } else {
            this.hasRest = false;
            double[] tp = this.trailPoint(3.5);
            if (tp != null) {
               tx = tp[0];
               ty = tp[1];
               tz = tp[2];
            }

            speed = p.sprinting ? 0.255 : (p.sneaking ? 0.07 : 0.2);
            double hd = Math.hypot(p.x - this.x, p.z - this.z);
            if (hd > 5.0) {
               speed *= 1.18;
            } else if (hd < 2.3) {
               speed *= 0.45;
            }

            if (hd < 3.5 && Math.hypot(tx - p.x, tz - p.z) > hd - 0.3) {
               speed = 0.0;
            }
         }

         double sx = tx;
         double sz = tz;
         double nextRise = ty - this.y;
         double upX = Double.NaN;
         double upZ = 0.0;
         double upRise = 0.0;
         double far = Math.hypot(tx - this.x, tz - this.z);
         boolean fluidNow = this.inWater || inLava;
         if (fluidNow) {
            speed *= inLava ? 0.4 : 0.6;
         }

         if (speed > 0.0 && !fluidNow && (far > 1.6 || Math.abs(ty - this.y) > 0.7)) {
            boolean goalMoved = Double.isNaN(this.pathGoalX) || dist2(tx, ty, tz, this.pathGoalX, this.pathGoalY, this.pathGoalZ) > 2.25;
            if (--this.repathTicks <= 0 || goalMoved || this.path == null) {
               this.repathTicks = 10;
               this.pathGoalX = tx;
               this.pathGoalY = ty;
               this.pathGoalZ = tz;
               this.path = this.findPath(lv, tx, ty, tz);
               this.pathIndex = 0;
            }

            if (this.path == null) {
               this.noWayTicks++;
               speed = 0.0;
            } else {
               for (this.noWayTicks = 0; this.pathIndex < this.path.size() - 1; this.pathIndex++) {
                  double[] wp = this.path.get(this.pathIndex);
                  if (!(Math.hypot(wp[0] - this.x, wp[2] - this.z) < 0.4) || !(Math.abs(wp[1] - this.y) < 0.7)) {
                     break;
                  }
               }

               if (this.pathIndex < this.path.size()) {
                  double[] wp = this.path.get(this.pathIndex);
                  sx = wp[0];
                  sz = wp[2];
                  nextRise = wp[1] - this.y;

                  for (int k = this.pathIndex; k < Math.min(this.path.size(), this.pathIndex + 3); k++) {
                     double[] q = this.path.get(k);
                     if (q[1] - this.y > 0.6 && Math.hypot(q[0] - this.x, q[2] - this.z) < 2.0) {
                        upX = q[0];
                        upZ = q[2];
                        upRise = q[1] - this.y;
                        break;
                     }
                  }

                  for (int kx = Math.min(this.path.size() - 1, this.pathIndex + 6); kx > this.pathIndex; kx--) {
                     double[] q = this.path.get(kx);
                     if (Math.abs(q[1] - this.y) <= 0.6 && this.straightWalk(lv, q[0], q[2])) {
                        sx = q[0];
                        sz = q[2];
                        nextRise = q[1] - this.y;
                        break;
                     }
                  }
               }
            }
         } else {
            this.noWayTicks = 0;
         }

         if (Double.isNaN(upX) && speed > 0.0 && ty - this.y > 0.6) {
            upX = tx;
            upZ = tz;
            upRise = ty - this.y;
         }

         double dx = sx - this.x;
         double dz = sz - this.z;
         double d = Math.hypot(dx, dz);
         double wantX = 0.0;
         double wantZ = 0.0;
         if (d > 0.08 && speed > 0.0) {
            double finalD = Math.hypot(tx - this.x, tz - this.z);
            double s = Math.min(speed, Math.max(0.035, finalD * 0.3));
            double ux = dx / d;
            double uz = dz / d;
            if (this.onGround && upRise <= 0.6) {
               double rx = 0.0;
               double rz = 0.0;

               for (int i = 0; i < 8; i++) {
                  double a = i * Math.PI / 4.0;
                  double cx = Math.sin(a);
                  double cz = Math.cos(a);
                  if (!lv.free(this.x + cx * 0.55, this.y + 0.62, this.z + cz * 0.55, 0.15, 0.1)) {
                     rx -= cx;
                     rz -= cz;
                  }
               }

               double along = rx * ux + rz * uz;
               rx -= along * ux;
               rz -= along * uz;
               ux += rx * 0.3;
               uz += rz * 0.3;
               double n = Math.hypot(ux, uz);
               ux /= n;
               uz /= n;
            }

            wantX = ux * s;
            wantZ = uz * s;
         }

         double grip = this.onGround ? 0.4 : 0.25;
         this.vx = this.vx + (wantX - this.vx) * grip;
         this.vz = this.vz + (wantZ - this.vz) * grip;
         double ud = Double.isNaN(upX) ? 0.0 : Math.hypot(upX - this.x, upZ - this.z);
         if (this.onGround && this.jumpTicks == 0 && upRise > 0.65 && ud > 0.05) {
            double fx = (upX - this.x) / ud;
            double fz = (upZ - this.z) / ud;
            double reach = 0.75;
            boolean blockAhead = !lv.free(this.x + fx * reach, this.y + 0.05, this.z + fz * reach, 0.2, 0.5);
            boolean roomAbove = lv.free(this.x, this.y + 1.05, this.z, 0.3, 0.6) && lv.free(this.x + fx * reach, this.y + 1.05, this.z + fz * reach, 0.3, 0.6);
            if (blockAhead && roomAbove) {
               this.vy = 0.42;
               this.jumpTicks = 8;
               this.onGround = false;
            }
         }

         if (fluidNow) {
            boolean headUnder = lv.fluid(this.x, this.y + 0.55, this.z) != 0;
            this.vy = this.vy * 0.8 + (headUnder ? 0.045 : -0.02);
            double fl = Math.hypot(wantX, wantZ);
            if (fl > 1.0E-4
               && !lv.free(this.x + wantX / fl * 0.4, this.y + 0.3, this.z + wantZ / fl * 0.4, 0.3, 0.4)
               && lv.free(this.x + wantX / fl * 0.4, this.y + 1.15, this.z + wantZ / fl * 0.4, 0.3, 0.6)) {
               this.vy = 0.3;
            }
         }

         boolean wasOnGround = this.onGround;
         double[] m = lv.collide(this.x, this.y, this.z, 0.3, 0.6, this.vx, this.vy, this.vz);
         boolean hitSide = Math.abs(m[0] - this.vx) > 1.0E-4 || Math.abs(m[2] - this.vz) > 1.0E-4;
         boolean jumpNeeded = false;
         if (hitSide && wasOnGround && wantX * wantX + wantZ * wantZ > 1.0E-4) {
            double[] up = lv.collide(this.x, this.y, this.z, 0.3, 0.6, 0.0, 0.6, 0.0);
            double[] side = lv.collide(this.x, this.y + up[1], this.z, 0.3, 0.6, this.vx, 0.0, this.vz);
            double[] down = lv.collide(this.x + side[0], this.y + up[1], this.z + side[2], 0.3, 0.6, 0.0, -up[1] - 0.05, 0.0);
            double rise = up[1] + down[1];
            if (Math.hypot(side[0], side[2]) > Math.hypot(m[0], m[2]) + 0.001 && rise > -1.0E-4 && rise <= 0.6001) {
               m = new double[]{side[0], rise, side[2]};
               hitSide = false;
               this.vy = 0.0;
            } else {
               jumpNeeded = nextRise > 0.6 || upRise > 0.6;
            }
         }

         if ((m[0] != 0.0 || m[2] != 0.0) && bodyFree(lv, this.x, this.y, this.z, this.yaw)) {
            float dir = Math.hypot(m[0], m[2]) > 0.02 ? (float)Math.toDegrees(Math.atan2(-m[0], m[2])) : this.yaw;
            float look = this.yaw + clamp(wrap(dir - this.yaw), -9.0F, 9.0F);
            if (!bodyFree(lv, this.x + m[0], this.y + m[1], this.z + m[2], look)) {
               if (bodyFree(lv, this.x + m[0], this.y + m[1], this.z, look)) {
                  m[2] = 0.0;
               } else if (bodyFree(lv, this.x, this.y + m[1], this.z + m[2], look)) {
                  m[0] = 0.0;
               } else {
                  m[0] = 0.0;
                  m[2] = 0.0;
               }
            }
         }

         boolean landed = this.vy < 0.0 && Math.abs(m[1] - this.vy) > 1.0E-5;
         if (Math.abs(m[1] - this.vy) > 1.0E-5) {
            this.vy = 0.0;
         }

         this.x = this.x + m[0];
         this.y = this.y + m[1];
         this.z = this.z + m[2];
         this.onGround = landed || this.vy <= 0.0 && !lv.free(this.x, this.y - 0.05, this.z, 0.3, 0.6);
         this.airTicks = this.onGround ? 0 : this.airTicks + 1;
         if (!fluidNow) {
            this.vy = (this.vy - 0.08) * 0.98;
         }

         if (jumpNeeded && this.onGround && this.jumpTicks == 0) {
            this.vy = 0.42;
            this.jumpTicks = 8;
         }

         double moved = Math.hypot(m[0], m[2]);
         this.stride += (float)moved;
         if (speed > 0.0 && d > 0.6 && moved < 0.01 && this.onGround) {
            this.stuckTicks++;
         } else {
            this.stuckTicks = 0;
         }

         double sp = Math.hypot(this.vx, this.vz);
         if ((this.onGround || fluidNow) && moved > 0.03 && sp > 0.03) {
            float target = (float)Math.toDegrees(Math.atan2(-this.vx, this.vz));
            float diff = wrap(target - this.yaw);
            if (Math.abs(diff) > 3.0F) {
               this.yaw = this.yaw + clamp(diff * 0.3F, -9.0F, 9.0F);
            }
         }

         float wantHead = 0.0F;
         if (resting || this.anim.equals("sit") || this.anim.equals("lie")) {
            float toP = (float)Math.toDegrees(Math.atan2(-(p.x - this.x), p.z - this.z));
            wantHead = clamp(wrap(toP - this.yaw), -45.0F, 45.0F);
         }

         this.head = this.head + (wantHead - this.head) * 0.15F;
         if (this.jumpTicks > 0) {
            this.jumpTicks--;
         }

         String next;
         if (this.drowning) {
            next = "drown";
         } else if (this.inWater && !this.onGround) {
            next = "swim";
         } else if (this.onGround || this.jumpTicks <= 0 && this.airTicks <= 2) {
            if (moved > 0.015) {
               next = p.sneaking && !resting ? "sneak" : ((!p.sprinting || !(moved > 0.12)) && !(moved > 0.27) ? "walk" : "run");
            } else {
               this.restTicks++;
               this.standTicks++;
               next = this.restTicks > 600
                  ? "lie"
                  : (this.standTicks <= 14 && !this.anim.equals("sit") && !this.anim.equals("lie") ? "stand" : (this.anim.equals("lie") ? "lie" : "sit"));
            }
         } else {
            next = "jump";
         }

         if (moved > 0.015 || !this.onGround) {
            this.standTicks = 0;
         }

         if (moved > 0.015 || !this.onGround) {
            this.restTicks = 0;
         }

         if (!next.equals(this.anim)) {
            this.lastAnim = this.anim;
            this.anim = next;
            this.animTicks = 0;
         } else {
            this.animTicks++;
         }
      } else {
         this.fromX = this.x;
         this.fromY = this.y;
         this.fromZ = this.z;
         this.teleportReason = this.y < lv.bottomY() - 4.0 ? "void" : "far";
         this.appearNear(p, lv);
         this.teleported = true;
         this.underTicks = 0;
         this.prevX = this.x;
         this.prevY = this.y;
         this.prevZ = this.z;
         this.stuckTicks = 0;
         this.noWayTicks = 0;
         this.path = null;
      }
   }

   private boolean straightWalk(PetBrain.Level lv, double bx, double bz) {
      double len = Math.hypot(bx - this.x, bz - this.z);
      int n = Math.max(1, (int)Math.ceil(len / 0.3));
      double fy = this.y;

      for (int i = 1; i <= n; i++) {
         double cx = this.x + (bx - this.x) * i / n;
         double cz = this.z + (bz - this.z) * i / n;
         if (!lv.free(cx, fy + 0.05, cz, 0.8, 0.6)) {
            double up = floorNear(lv, cx, fy, cz, 1.2);
            if (Double.isNaN(up) || up - fy > 0.6) {
               return false;
            }
         }

         double f = floorNear(lv, cx, fy, cz, 1.2);
         if (Double.isNaN(f) || Math.abs(f - fy) > 0.6) {
            return false;
         }

         fy = f;
      }

      return true;
   }

   private static double floorNear(PetBrain.Level lv, double cx, double fromY, double cz, double maxDrop) {
      for (double start : new double[]{fromY + 1.3, fromY + 0.65, fromY + 0.05}) {
         if (lv.free(cx, start, cz, 0.3, 0.6)) {
            double[] m = lv.collide(cx, start, cz, 0.3, 0.6, 0.0, -(start - fromY) - maxDrop, 0.0);
            double drop = -(start - fromY) - maxDrop;
            if (m[1] <= drop + 1.0E-6) {
               return Double.NaN;
            }

            return start + m[1];
         }
      }

      return Double.NaN;
   }

   private List<double[]> findPath(PetBrain.Level lv, double gx, double gy, double gz) {
      int goalX = (int)Math.floor(gx);
      int goalZ = (int)Math.floor(gz);
      int startX = (int)Math.floor(this.x);
      int startZ = (int)Math.floor(this.z);
      if (Math.abs(goalX - startX) <= 28 && Math.abs(goalZ - startZ) <= 28) {
         record Node(int bx, int bz, double fy, double g, Node from) {
         }

         PriorityQueue<Object[]> open = new PriorityQueue<>((a, b) -> Double.compare((Double)a[0], (Double)b[0]));
         Map<Long, Double> best = new HashMap<>();
         Node start = new Node(startX, startZ, this.y, 0.0, null);
         open.add(new Object[]{heur(startX, startZ, this.y, gx, gy, gz), start});
         best.put(key(startX, startZ, this.y), 0.0);
         int[][] dirs = new int[][]{{1, 0}, {-1, 0}, {0, 1}, {0, -1}, {1, 1}, {1, -1}, {-1, 1}, {-1, -1}};
         int visited = 0;
         Node found = null;

         while (!open.isEmpty() && visited < 1400) {
            Node n = (Node)open.poll()[1];
            visited++;
            if (Math.abs(n.bx - goalX) <= 0 && Math.abs(n.bz - goalZ) <= 0 && Math.abs(n.fy - gy) < 1.3
               || Math.abs(n.bx - goalX) <= 1 && Math.abs(n.bz - goalZ) <= 1 && Math.abs(n.fy - gy) < 0.7) {
               found = n;
               break;
            }

            for (int[] dd : dirs) {
               int nx = n.bx + dd[0];
               int nz = n.bz + dd[1];
               double fy = floorNear(lv, nx + 0.5, n.fy, nz + 0.5, 3.2);
               if (!Double.isNaN(fy)) {
                  double rise = fy - n.fy;
                  if (!(rise > 1.25) && !(rise < -3.2) && (!(rise > 0.601) || lv.free(n.bx + 0.5, fy + 0.02, n.bz + 0.5, 0.3, 0.6))) {
                     if (dd[0] != 0 && dd[1] != 0) {
                        double a = floorNear(lv, n.bx + dd[0] + 0.5, n.fy, n.bz + 0.5, 1.0);
                        double b = floorNear(lv, n.bx + 0.5, n.fy, n.bz + dd[1] + 0.5, 1.0);
                        if (Double.isNaN(a) || Double.isNaN(b) || Math.abs(a - n.fy) > 0.6 || Math.abs(b - n.fy) > 0.6 || Math.abs(rise) > 0.6) {
                           continue;
                        }
                     }

                     double cost = (dd[0] != 0 && dd[1] != 0 ? 1.414 : 1.0) + (rise > 0.6 ? 0.6 : 0.0) + (rise < -1.2 ? 0.8 : 0.0);
                     double g = n.g + cost;
                     long k = key(nx, nz, fy);
                     Double old = best.get(k);
                     if (old == null || !(old <= g)) {
                        best.put(k, g);
                        open.add(new Object[]{g + heur(nx, nz, fy, gx, gy, gz), new Node(nx, nz, fy, g, n)});
                     }
                  }
               }
            }
         }

         if (found == null) {
            return null;
         } else {
            List<double[]> out = new ArrayList<>();

            for (Node n = found; n != null && n.from() != null; n = n.from()) {
               out.add(new double[]{n.bx() + 0.5, n.fy(), n.bz() + 0.5});
            }

            Collections.reverse(out);
            if (out.isEmpty()) {
               out.add(new double[]{gx, gy, gz});
            } else {
               out.set(out.size() - 1, new double[]{gx, out.get(out.size() - 1)[1], gz});
            }

            return out;
         }
      } else {
         return null;
      }
   }

   private static double heur(int bx, int bz, double fy, double gx, double gy, double gz) {
      return Math.hypot(bx + 0.5 - gx, bz + 0.5 - gz) + Math.abs(fy - gy) * 0.5;
   }

   private static long key(int bx, int bz, double fy) {
      long ly = (long)Math.floor(fy * 2.0 + 0.01) & 4095L;
      return (bx & 16777215L) << 36 | (bz & 16777215L) << 12 | ly;
   }

   private double[] trailPoint(double len) {
      double[] prev = null;
      double acc = 0.0;
      Iterator<double[]> it = this.trail.descendingIterator();

      while (it.hasNext()) {
         double[] q = it.next();
         if (prev != null) {
            acc += Math.sqrt(dist2(prev[0], prev[1], prev[2], q[0], q[1], q[2]));
            if (acc >= len) {
               return q;
            }
         }

         prev = q;
      }

      return this.trail.peekFirst();
   }

   private void chooseRestSpot(PetBrain.PlayerState p, PetBrain.Level lv) {
      double here = Math.hypot(this.x - p.x, this.z - p.z);
      if (here >= 1.05 && here <= 2.0 && Math.abs(this.y - p.y) < 0.7 && roomFor(lv, this.x, this.y, this.z)) {
         this.restX = this.x;
         this.restY = this.y;
         this.restZ = this.z;
         this.hasRest = true;
      } else {
         double ang = Math.atan2(this.x - p.x, this.z - p.z);
         double[] turns = new double[]{0.0, 0.55, -0.55, 1.1, -1.1, 1.7, -1.7, 2.4, -2.4, Math.PI};

         for (double t : turns) {
            for (double r : new double[]{1.35, 1.1}) {
               double cx = p.x + Math.sin(ang + t) * r;
               double cz = p.z + Math.cos(ang + t) * r;
               double gy = ground(lv, cx, p.y + 1.2, cz);
               if (!Double.isNaN(gy) && Math.abs(gy - p.y) < 0.7 && roomFor(lv, cx, gy, cz)) {
                  this.restX = cx;
                  this.restY = gy;
                  this.restZ = cz;
                  this.hasRest = true;
                  return;
               }
            }
         }

         this.restX = this.x;
         this.restY = this.y;
         this.restZ = this.z;
         this.hasRest = true;
      }
   }

   private static boolean roomFor(PetBrain.Level lv, double cx, double cy, double cz) {
      return lv.free(cx, cy + 0.05, cz, 0.3, 0.6) && lv.free(cx, cy + 0.62, cz, 0.8, 0.12);
   }

   private static boolean bodyFree(PetBrain.Level lv, double px, double py, double pz, float yawDeg) {
      double r = Math.toRadians(yawDeg);
      double fx = -Math.sin(r);
      double fz = Math.cos(r);
      return lv.free(px + fx * 0.4, py + 0.62, pz + fz * 0.4, 0.22, 0.12) && lv.free(px - fx * 0.3, py + 0.62, pz - fz * 0.3, 0.18, 0.12);
   }

   private void appearNear(PetBrain.PlayerState p, PetBrain.Level lv) {
      double[] tp = this.trailPoint(2.5);
      double tpd = tp == null ? 0.0 : dist2(tp[0], tp[1], tp[2], p.x, p.y, p.z);
      if (tp != null && tpd > 2.25 && tpd < 16.0) {
         double gy = ground(lv, tp[0], tp[1] + 1.0, tp[2]);
         if (!Double.isNaN(gy) && Math.abs(gy - p.y) < 1.3) {
            this.set(tp[0], gy, tp[2], p);
            return;
         }
      }

      double r = Math.toRadians(p.yaw);
      double fx = -Math.sin(r);
      double fz = Math.cos(r);
      double[][] tries = new double[][]{{0.0, -2.0}, {1.5, -1.5}, {-1.5, -1.5}, {1.5, 0.0}, {-1.5, 0.0}, {0.0, 1.5}, {0.0, 0.0}};

      for (double[] t : tries) {
         double cx = p.x + -fz * t[0] + fx * t[1];
         double cz = p.z + fx * t[0] + fz * t[1];
         double gy = ground(lv, cx, p.y + 1.5, cz);
         if (!Double.isNaN(gy) && Math.abs(gy - p.y) < 1.3) {
            this.set(cx, gy, cz, p);
            return;
         }
      }

      this.set(p.x, p.y, p.z, p);
   }

   private void set(double nx, double ny, double nz, PetBrain.PlayerState p) {
      this.x = nx;
      this.y = ny;
      this.z = nz;
      this.vx = 0.0;
      this.vy = 0.0;
      this.vz = 0.0;
      this.yaw = (float)Math.toDegrees(Math.atan2(-(p.x - nx), p.z - nz));
      this.onGround = true;
      this.hasRest = false;
   }

   private static double ground(PetBrain.Level lv, double x, double fromY, double z) {
      if (!lv.free(x, fromY, z, 0.3, 0.6)) {
         return Double.NaN;
      } else {
         double[] m = lv.collide(x, fromY, z, 0.3, 0.6, 0.0, -6.0, 0.0);
         return m[1] <= -5.999 ? Double.NaN : fromY + m[1];
      }
   }

   private static double dist2(double ax, double ay, double az, double bx, double by, double bz) {
      double a = ax - bx;
      double b = ay - by;
      double c = az - bz;
      return a * a + b * b + c * c;
   }

   public static float wrap(float deg) {
      deg %= 360.0F;
      if (deg >= 180.0F) {
         deg -= 360.0F;
      }

      if (deg < -180.0F) {
         deg += 360.0F;
      }

      return deg;
   }

   private static float approach(float from, float to, float max) {
      float diff = clamp(wrap(to - from), -max, max);
      return from + diff;
   }

   private static float clamp(float v, float lo, float hi) {
      return Math.max(lo, Math.min(hi, v));
   }

   public interface Level {
      double[] collide(double var1, double var3, double var5, double var7, double var9, double var11, double var13, double var15);

      boolean free(double var1, double var3, double var5, double var7, double var9);

      double bottomY();

      default int fluid(double x, double y, double z) {
         return 0;
      }
   }

   public static final class PlayerState {
      public double x;
      public double y;
      public double z;
      public double prevX;
      public double prevZ;
      public double velY;
      public float yaw;
      public boolean onGround;
      public boolean flying;
      public boolean sneaking;
      public boolean sprinting;
      public boolean riding;
      public boolean inWater;
   }
}
