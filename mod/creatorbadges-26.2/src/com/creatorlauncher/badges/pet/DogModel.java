package com.creatorlauncher.badges.pet;

import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.client.model.geom.PartPose;
import net.minecraft.client.model.geom.builders.CubeListBuilder;
import net.minecraft.client.model.geom.builders.LayerDefinition;
import net.minecraft.client.model.geom.builders.MeshDefinition;
import net.minecraft.client.model.geom.builders.PartDefinition;

public final class DogModel {
   public final ModelPart root;
   public final ModelPart body;
   public final ModelPart bodyBox;
   public final ModelPart tag;
   public final ModelPart head;
   public final ModelPart tail;
   public final ModelPart tongue;
   public final ModelPart earL;
   public final ModelPart earR;
   public final ModelPart eyeL;
   public final ModelPart eyeR;
   public final ModelPart legFL;
   public final ModelPart legFR;
   public final ModelPart legBL;
   public final ModelPart legBR;

   public DogModel() {
      MeshDefinition data = new MeshDefinition();
      PartDefinition r = data.getRoot();
      PartDefinition body = r.addOrReplaceChild("body", CubeListBuilder.create(), PartPose.offset(0.0F, 14.5F, 0.0F));
      body.addOrReplaceChild("bodyBox", CubeListBuilder.create().texOffs(0, 0).addBox(-3.5F, -3.5F, -6.0F, 7.0F, 7.0F, 12.0F), PartPose.ZERO);
      body.addOrReplaceChild("collar", CubeListBuilder.create().texOffs(0, 32).addBox(-3.8F, -3.4F, -6.15F, 7.6F, 2.6F, 1.4F), PartPose.ZERO);
      body.addOrReplaceChild("band", CubeListBuilder.create().texOffs(26, 32).addBox(-3.85F, -1.25F, -6.2F, 7.7F, 0.5F, 1.5F), PartPose.ZERO);
      body.addOrReplaceChild("tag", CubeListBuilder.create().texOffs(52, 32).addBox(-0.8F, -0.9F, -0.2F, 1.6F, 1.8F, 0.4F), PartPose.offset(0.0F, 0.0F, -6.35F));
      leg(body, "legFL", 2.0F, -4.0F);
      leg(body, "legFR", -2.0F, -4.0F);
      leg(body, "legBL", 2.0F, 4.0F);
      leg(body, "legBR", -2.0F, 4.0F);
      PartDefinition tail = body.addOrReplaceChild(
         "tail", CubeListBuilder.create().texOffs(96, 0).addBox(-1.0F, -1.0F, 0.0F, 2.0F, 2.0F, 7.0F), PartPose.offset(0.0F, -2.4F, 5.6F)
      );
      PartDefinition head = body.addOrReplaceChild(
         "head",
         CubeListBuilder.create()
            .texOffs(38, 0)
            .addBox(-4.0F, -5.5F, -6.0F, 8.0F, 7.0F, 7.0F)
            .texOffs(68, 0)
            .addBox(-2.0F, -2.0F, -9.0F, 4.0F, 3.0F, 3.0F)
            .texOffs(62, 32)
            .addBox(-1.0F, -2.1F, -9.6F, 2.0F, 1.2F, 1.0F),
         PartPose.offset(0.0F, -2.5F, -5.5F)
      );
      head.addOrReplaceChild(
         "tongue",
         CubeListBuilder.create().texOffs(72, 32).addBox(-0.9F, 0.0F, -0.8F, 1.8F, 0.5F, 1.6F).texOffs(84, 32).addBox(-0.9F, 0.2F, -0.8F, 1.8F, 1.4F, 0.5F),
         PartPose.offset(0.0F, 0.9F, -8.4F)
      );
      eye(head, "eyeL", 2.1F, -0.35F);
      eye(head, "eyeR", -2.1F, 0.35F);
      head.addOrReplaceChild("earL", CubeListBuilder.create().texOffs(0, 20).addBox(-0.6F, -0.1F, -2.0F, 1.2F, 5.0F, 4.0F), PartPose.offset(4.1F, -5.2F, -2.6F));
      head.addOrReplaceChild(
         "earR", CubeListBuilder.create().texOffs(0, 20).addBox(-0.6F, -0.1F, -2.0F, 1.2F, 5.0F, 4.0F), PartPose.offset(-4.1F, -5.2F, -2.6F)
      );
      ModelPart baked = LayerDefinition.create(data, 128, 64).bakeRoot();
      this.root = baked;
      this.body = baked.getChild("body");
      this.bodyBox = this.body.getChild("bodyBox");
      this.tag = this.body.getChild("tag");
      this.tail = this.body.getChild("tail");
      this.head = this.body.getChild("head");
      this.tongue = this.head.getChild("tongue");
      this.earL = this.head.getChild("earL");
      this.earR = this.head.getChild("earR");
      this.eyeL = this.head.getChild("eyeL");
      this.eyeR = this.head.getChild("eyeR");
      this.legFL = this.body.getChild("legFL");
      this.legFR = this.body.getChild("legFR");
      this.legBL = this.body.getChild("legBL");
      this.legBR = this.body.getChild("legBR");
   }

   private static void leg(PartDefinition body, String name, float x, float z) {
      body.addOrReplaceChild(name, CubeListBuilder.create().texOffs(82, 0).addBox(-1.5F, 0.0F, -1.5F, 3.0F, 7.0F, 3.0F), PartPose.offset(x, 2.5F, z));
   }

   private static void eye(PartDefinition head, String name, float x, float hx) {
      head.addOrReplaceChild(
         name,
         CubeListBuilder.create()
            .texOffs(94, 32)
            .addBox(-0.7F, -0.8F, -0.15F, 1.4F, 1.6F, 0.3F)
            .texOffs(104, 32)
            .addBox(hx - 0.25F, -0.65F, -0.25F, 0.5F, 0.5F, 0.1F),
         PartPose.offset(x, -3.1F, -6.05F)
      );
   }

   public void apply(DogPose p) {
      this.body.y = 24.0F - p.y;
      this.body.xRot = p.bx;
      this.body.zRot = -p.bz;
      this.bodyBox.xScale = 1.0F + (p.breath - 1.0F) * 0.6F;
      this.bodyBox.yScale = p.breath;
      this.head.xRot = p.hx;
      this.head.yRot = -p.hy;
      this.head.zRot = -p.hz;
      this.earL.xRot = p.elx;
      this.earL.zRot = -p.elz;
      this.earR.xRot = p.erx;
      this.earR.zRot = -p.erz;
      this.legFL.xRot = p.fl;
      this.legFR.xRot = p.fr;
      this.legBL.xRot = p.bl;
      this.legBR.xRot = p.br;
      this.legBL.x = 2.0F + p.blx;
      this.legBR.x = -2.0F + p.brx;
      this.legBL.z = 4.0F - p.blz;
      this.legBR.z = 4.0F - p.brz;
      this.tail.xRot = p.tx;
      this.tail.yRot = -p.ty;
      float tg = Math.max(0.001F, p.tongue);
      this.tongue.xScale = tg;
      this.tongue.yScale = tg * (1.0F + 0.12F * p.pant);
      this.tongue.zScale = tg;
      this.tongue.visible = p.tongue > 0.02F;
      this.eyeL.yScale = Math.max(0.06F, p.eyes);
      this.eyeR.yScale = Math.max(0.06F, p.eyes);
      this.tag.xRot = -p.bx * 0.8F + 0.12F * (float)Math.sin(p.pant * 1.3F);
   }
}
