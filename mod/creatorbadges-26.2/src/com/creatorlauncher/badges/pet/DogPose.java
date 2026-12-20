package com.creatorlauncher.badges.pet;

public final class DogPose {
   public float y;
   public float bx;
   public float bz;
   public float breath;
   public float hx;
   public float hy;
   public float hz;
   public float elx;
   public float elz;
   public float erx;
   public float erz;
   public float fl;
   public float fr;
   public float bl;
   public float br;
   public float blx;
   public float brx;
   public float blz;
   public float brz;
   public float tx;
   public float ty;
   public float tongue;
   public float pant;
   public float eyes;

   private static float sin(double v) {
      return (float)Math.sin(v);
   }

   private static float pulse(float t, float period, float dur, float off) {
      float u = (t + off) % period / dur;
      return !(u < 0.0F) && !(u > 1.0F) ? sin(u * Math.PI) : 0.0F;
   }

   private static float blink(float t, float period, float off) {
      return pulse(t, period, 0.16F, off) > 0.0F ? 0.08F : 1.0F;
   }

   public static DogPose of(String anim, float t, float phase, float head) {
      return of(anim, t, phase, head, 0.0F, 1.0F);
   }

   public static DogPose of(String anim, float t, float phase, float head, float happy, float amp) {
      DogPose o = new DogPose();
      switch (anim) {
         case "run":
            o.stride(phase, 0.78F * amp, 9.6F, 0.7F * amp, t);
            break;
         case "walk":
            o.stride(phase, 0.55F * amp, 9.55F, 0.35F * amp, t);
            break;
         case "swim":
         case "drown":
            o.stride(t * 9.0F, 0.75F, 9.2F, 0.0F, t);
            o.hx = -0.25F;
            o.tx = -0.1F;
            o.ty = 0.2F * sin(t * 6.0F);
            break;
         case "stand":
            o.stride(0.0F, 0.0F, 9.55F, 0.0F, t);
            o.ty = 0.3F * sin(t * 8.0F);
            o.tx = -0.15F;
            o.pant = sin(t * 8.0F);
            break;
         case "sneak":
            o.stride(phase, 0.38F * amp, 8.4F, 0.12F, t);
            o.hx = 0.32F;
            o.elx = 0.55F;
            o.erx = 0.55F;
            o.elz = 0.55F;
            o.erz = -0.55F;
            o.tx = 0.25F;
            o.ty = 0.1F * sin(phase);
            o.tongue = 0.0F;
            break;
         case "jump":
            o.y = 9.9F;
            o.bx = -0.18F;
            o.breath = 1.0F;
            o.hx = -0.1F;
            o.elx = 1.0F;
            o.elz = 0.35F;
            o.erx = 1.0F;
            o.erz = -0.35F;
            o.fl = -0.85F;
            o.fr = -0.75F;
            o.bl = 0.95F;
            o.br = 0.85F;
            o.tx = -0.45F;
            o.ty = 0.0F;
            o.tongue = 1.0F;
            o.pant = 0.0F;
            o.eyes = 1.0F;
            break;
         case "lie":
            float look = pulse(t, 8.0F, 2.6F, 3.0F);
            float thump = pulse(t, 5.5F, 1.2F, 1.0F);
            float b = sin(t * 1.7F);
            o.y = 3.95F + 0.06F * b;
            o.breath = 1.0F + 0.022F * b;
            o.hx = 0.36F - 0.32F * look + 0.02F * b;
            o.hy = 0.2F * look;
            o.elx = 0.25F + 0.2F * pulse(t, 3.7F, 0.3F, 0.5F);
            o.elz = 0.32F;
            o.erx = 0.25F;
            o.erz = -0.32F;
            o.fl = -1.57F;
            o.fr = -1.57F;
            o.bl = -1.47F;
            o.br = -1.47F;
            o.blx = 1.0F;
            o.brx = -1.0F;
            o.blz = 0.4F;
            o.brz = 0.4F;
            o.tx = -0.04F;
            o.ty = 0.75F + 0.3F * thump * sin(t * 11.0F);
            o.tongue = 0.0F;
            o.eyes = look > 0.05F ? blink(t, 2.9F, 0.0F) : 0.45F * blink(t, 4.1F, 0.0F);
            break;
         default:
            float wag = 0.38F + 0.14F * sin(t * 0.7F) + 0.45F * happy;
            float tilt = Math.max(pulse(t, 6.5F, 1.7F, 2.0F), happy);
            o.y = 6.75F;
            o.bx = -0.6F;
            o.breath = 1.0F + 0.016F * sin(t * 2.6F);
            o.hx = 0.5F + 0.03F * sin(t * 2.6F);
            o.hy = 0.25F * pulse(t, 9.0F, 2.4F, 6.0F);
            o.hz = 0.22F * tilt;
            o.elx = 0.05F + 0.15F * tilt;
            o.elz = 0.14F + 0.06F * pulse(t, 4.3F, 0.35F, 1.0F);
            o.erx = 0.05F;
            o.erz = -0.14F - 0.05F * tilt;
            o.fl = 0.6F;
            o.fr = 0.6F;
            o.bl = -0.97F;
            o.br = -0.97F;
            o.blx = 0.7F;
            o.brx = -0.7F;
            o.blz = 0.6F;
            o.brz = 0.6F;
            o.tx = -0.12F - 0.3F * happy;
            o.ty = wag * sin(t * (9.0F + 9.0F * happy));
            o.y = o.y + 0.25F * happy * Math.max(0.0F, sin(t * 10.0F));
            o.tongue = 1.0F;
            o.pant = sin(t * 8.0F);
            o.eyes = blink(t, 3.8F, 0.0F);
      }

      o.hy += head;
      return o;
   }

   private void stride(float p, float amp, float baseY, float bob, float t) {
      float s = sin(p);
      this.y = baseY + bob * Math.max(0.0F, sin(p + 0.4F));
      this.bx = 0.09F * amp * sin(p + 1.4F);
      this.bz = 0.03F * amp * s;
      this.breath = 1.0F;
      this.hx = -0.12F * amp * sin(p + 1.4F) + 0.05F;
      this.hy = 0.0F;
      this.hz = 0.03F * amp * s;
      this.elx = 0.35F + 0.5F * amp + 0.25F * amp * sin(p * 2.0F);
      this.elz = 0.3F;
      this.erx = 0.35F + 0.5F * amp + 0.25F * amp * sin(p * 2.0F + 0.6F);
      this.erz = -0.3F;
      this.fl = 0.95F * amp * s;
      this.fr = 0.95F * amp * sin(p + 0.55F);
      this.bl = -0.95F * amp * sin(p - 0.35F);
      this.br = -0.95F * amp * sin(p + 0.2F);
      this.tx = -0.28F * amp + 0.12F * amp * sin(p * 2.0F);
      this.ty = 0.22F * sin(p);
      this.tongue = 1.0F;
      this.pant = sin(p * 2.0F);
      this.eyes = blink(t, 4.4F, 1.0F);
   }

   public static DogPose mix(DogPose a, DogPose b, float k) {
      DogPose o = new DogPose();
      o.y = a.y + (b.y - a.y) * k;
      o.bx = a.bx + (b.bx - a.bx) * k;
      o.bz = a.bz + (b.bz - a.bz) * k;
      o.breath = a.breath + (b.breath - a.breath) * k;
      o.hx = a.hx + (b.hx - a.hx) * k;
      o.hy = a.hy + (b.hy - a.hy) * k;
      o.hz = a.hz + (b.hz - a.hz) * k;
      o.elx = a.elx + (b.elx - a.elx) * k;
      o.elz = a.elz + (b.elz - a.elz) * k;
      o.erx = a.erx + (b.erx - a.erx) * k;
      o.erz = a.erz + (b.erz - a.erz) * k;
      o.fl = a.fl + (b.fl - a.fl) * k;
      o.fr = a.fr + (b.fr - a.fr) * k;
      o.bl = a.bl + (b.bl - a.bl) * k;
      o.br = a.br + (b.br - a.br) * k;
      o.blx = a.blx + (b.blx - a.blx) * k;
      o.brx = a.brx + (b.brx - a.brx) * k;
      o.blz = a.blz + (b.blz - a.blz) * k;
      o.brz = a.brz + (b.brz - a.brz) * k;
      o.tx = a.tx + (b.tx - a.tx) * k;
      o.ty = a.ty + (b.ty - a.ty) * k;
      o.tongue = a.tongue + (b.tongue - a.tongue) * k;
      o.pant = a.pant + (b.pant - a.pant) * k;
      o.eyes = a.eyes + (b.eyes - a.eyes) * k;
      return o;
   }
}
