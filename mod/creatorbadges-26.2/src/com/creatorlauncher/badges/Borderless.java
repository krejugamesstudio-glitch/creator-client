package com.creatorlauncher.badges;

import java.util.Locale;
import org.lwjgl.glfw.GLFW;
import org.lwjgl.glfw.GLFWVidMode;

public final class Borderless {
   public static final boolean ON = System.getProperty("os.name", "").toLowerCase(Locale.ROOT).contains("win");

   private Borderless() {
   }

   public static void setWindowMonitor(long window, long monitor, int x, int y, int w, int h, int refresh) {
      if (!ON) {
         GLFW.glfwSetWindowMonitor(window, monitor, x, y, w, h, refresh);
      } else {
         if (monitor != 0L) {
            int[] mx = new int[1];
            int[] my = new int[1];
            GLFW.glfwGetMonitorPos(monitor, mx, my);
            GLFWVidMode mode = GLFW.glfwGetVideoMode(monitor);
            int mw = mode != null ? mode.width() : w;
            int mh = mode != null ? mode.height() : h;
            GLFW.glfwSetWindowAttrib(window, 131077, 0);
            GLFW.glfwSetWindowMonitor(window, 0L, mx[0], my[0], mw, mh, -1);
         } else {
            GLFW.glfwSetWindowAttrib(window, 131077, 1);
            GLFW.glfwSetWindowMonitor(window, 0L, x, y, w, h, refresh);
         }
      }
   }

   public static void afterCreate(long window) {
      if (ON && window != 0L) {
         long monitor = GLFW.glfwGetWindowMonitor(window);
         if (monitor != 0L) {
            setWindowMonitor(window, monitor, 0, 0, 0, 0, 0);
         }
      }
   }
}
