package com.creatorlauncher.badges.pet;

import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.zip.GZIPInputStream;

public final class ChibiFrames {
   public static final int COLS = 16;
   public static final int FEET_Y = 54;
   public static final int MID_X = 34;
   public final int w;
   public final int h;
   public final int frames;
   public final Map<String, ChibiFrames.Clip> clips = new LinkedHashMap<>();
   private final byte[] data;

   private ChibiFrames(int w, int h, int frames, byte[] data) {
      this.w = w;
      this.h = h;
      this.frames = frames;
      this.data = data;
   }

   public static ChibiFrames load(InputStream gz) throws IOException {
      ChibiFrames var18;
      try (DataInputStream in = new DataInputStream(new GZIPInputStream(gz))) {
         byte[] magic = new byte[4];
         in.readFully(magic);
         if (magic[0] != 67 || magic[1] != 72 || magic[2] != 66 || magic[3] != 70) {
            throw new IOException("not a chibi file");
         }

         int w = in.readUnsignedShort();
         int h = in.readUnsignedShort();
         int n = in.readUnsignedShort();
         int clipCount = in.readUnsignedShort();
         Map<String, ChibiFrames.Clip> clips = new LinkedHashMap<>();

         for (int i = 0; i < clipCount; i++) {
            byte[] name = new byte[in.readUnsignedByte()];
            in.readFully(name);
            int start = in.readUnsignedShort();
            int count = in.readUnsignedShort();
            int[] delays = new int[count];

            for (int k = 0; k < count; k++) {
               delays[k] = in.readUnsignedShort();
            }

            String s = new String(name, StandardCharsets.UTF_8);
            clips.put(s, new ChibiFrames.Clip(s, start, count, delays));
         }

         byte[] data = new byte[n * h * w * 12];
         in.readFully(data);
         ChibiFrames f = new ChibiFrames(w, h, n, data);
         f.clips.putAll(clips);
         var18 = f;
      }

      return var18;
   }

   public int atlasW() {
      return 16 * this.w;
   }

   public int atlasH() {
      return (this.frames + 16 - 1) / 16 * this.h;
   }

   public int[] cell(int frame) {
      return new int[]{frame % 16 * this.w, frame / 16 * this.h};
   }

   public int[] atlas(int[] skin) {
      return this.atlas(skin, isSlim(skin));
   }

   public static boolean isSlim(int[] skin) {
      for (int y = 20; y < 32; y++) {
         if (skin[y * 64 + 54] >>> 24 != 0 || skin[y * 64 + 55] >>> 24 != 0) {
            return false;
         }
      }

      return true;
   }

   private static int slimU(int u, int v) {
      int[][] arms = new int[][]{{40, 16}, {40, 32}, {32, 48}, {48, 48}};

      for (int[] a : arms) {
         int lx = u - a[0];
         int ly = v - a[1];
         if (lx >= 0 && lx < 16 && ly >= 0 && ly < 16) {
            if (ly < 4) {
               if (lx >= 4 && lx < 8) {
                  return a[0] + 4 + Math.min(lx - 4, 2);
               }

               if (lx >= 8 && lx < 12) {
                  return a[0] + 7 + Math.min(lx - 8, 2);
               }

               return u;
            }

            if (lx < 4) {
               return u;
            }

            if (lx < 8) {
               return a[0] + 4 + Math.min(lx - 4, 2);
            }

            if (lx < 12) {
               return a[0] + 7 + (lx - 8);
            }

            return a[0] + 11 + Math.min(lx - 12, 2);
         }
      }

      return u;
   }

   public int[] atlas(int[] skin, boolean slim) {
      int aw = this.atlasW();
      int ah = this.atlasH();
      int[] out = new int[aw * ah];

      for (int f = 0; f < this.frames; f++) {
         int cx = f % 16 * this.w;
         int cy = f / 16 * this.h;

         for (int y = 0; y < this.h; y++) {
            for (int x = 0; x < this.w; x++) {
               int o = ((f * this.h + y) * this.w + x) * 12;
               int t = this.data[o] & 255;
               if (t != 0) {
                  int c;
                  if (t == 2) {
                     c = (this.data[o + 4] & 255) << 24 | (this.data[o + 1] & 255) << 16 | (this.data[o + 2] & 255) << 8 | this.data[o + 3] & 255;
                  } else {
                     int bu = this.data[o + 1] & 255;
                     int bv = this.data[o + 2] & 255;
                     int ou = this.data[o + 3] & 255;
                     int ov = this.data[o + 4] & 255;
                     int ar = this.data[o + 5] & 255;
                     int ag = this.data[o + 6] & 255;
                     int ab = this.data[o + 7] & 255;
                     int fo = this.data[o + 8] & 255;
                     int br = this.data[o + 9] & 255;
                     int bg = this.data[o + 10] & 255;
                     int bb = this.data[o + 11] & 255;
                     if (slim) {
                        if (bu < 64 && bv < 64) {
                           bu = slimU(bu, bv);
                        }

                        if (ou < 64 && ov < 64) {
                           ou = slimU(ou, ov);
                        }
                     }

                     int src;
                     if (ou < 64 && ov < 64 && skin[ov * 64 + ou] >>> 24 >= 128) {
                        src = skin[ov * 64 + ou];
                        if (fo != 0) {
                           ab = fo;
                           ag = fo;
                           ar = fo;
                           bb = 0;
                           bg = 0;
                           br = 0;
                        }
                     } else {
                        if (bu >= 64 || bv >= 64) {
                           continue;
                        }

                        src = skin[bv * 64 + bu];
                     }

                     int r = clamp((src >> 16 & 0xFF) * ar / 200 + br);
                     int g = clamp((src >> 8 & 0xFF) * ag / 200 + bg);
                     int b = clamp((src & 0xFF) * ab / 200 + bb);
                     c = 0xFF000000 | r << 16 | g << 8 | b;
                  }

                  out[(cy + y) * aw + cx + x] = c;
               }
            }
         }
      }

      return out;
   }

   public static int[] fixLegacy(int[] src, int height) {
      if (height == 64) {
         return src;
      } else {
         int[] s = new int[4096];
         System.arraycopy(src, 0, s, 0, 2048);
         copy(s, 4, 16, 20, 48, 4, 4);
         copy(s, 8, 16, 24, 48, 4, 4);
         copy(s, 0, 20, 24, 52, 4, 12);
         copy(s, 4, 20, 20, 52, 4, 12);
         copy(s, 8, 20, 16, 52, 4, 12);
         copy(s, 12, 20, 28, 52, 4, 12);
         copy(s, 44, 16, 36, 48, 4, 4);
         copy(s, 48, 16, 40, 48, 4, 4);
         copy(s, 40, 20, 40, 52, 4, 12);
         copy(s, 44, 20, 36, 52, 4, 12);
         copy(s, 48, 20, 32, 52, 4, 12);
         copy(s, 52, 20, 44, 52, 4, 12);
         return s;
      }
   }

   private static void copy(int[] s, int sx, int sy, int dx, int dy, int w, int h) {
      for (int y = 0; y < h; y++) {
         for (int x = 0; x < w; x++) {
            s[(dy + y) * 64 + dx + w - 1 - x] = s[(sy + y) * 64 + sx + x];
         }
      }
   }

   private static int clamp(int v) {
      return v < 0 ? 0 : Math.min(255, v);
   }

   public static final class Clip {
      public final String name;
      public final int start;
      public final int count;
      public final int[] delays;
      public final int total;

      Clip(String name, int start, int count, int[] delays) {
         this.name = name;
         this.start = start;
         this.count = count;
         this.delays = delays;
         int t = 0;

         for (int d : delays) {
            t += Math.max(1, d);
         }

         this.total = t;
      }

      public int frameAt(long ms, boolean loop) {
         if (ms < 0L) {
            ms = 0L;
         }

         if (loop) {
            ms %= this.total;
         } else if (ms >= this.total) {
            return this.count - 1;
         }

         for (int i = 0; i < this.count; i++) {
            ms -= Math.max(1, this.delays[i]);
            if (ms < 0L) {
               return i;
            }
         }

         return this.count - 1;
      }

      public long timeOf(int frame) {
         long t = 0L;

         for (int i = 0; i < frame && i < this.count; i++) {
            t += Math.max(1, this.delays[i]);
         }

         return t;
      }
   }
}
