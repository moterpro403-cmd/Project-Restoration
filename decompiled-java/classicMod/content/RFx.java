/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.graphics.Color
 *  arc.graphics.g2d.Draw
 *  arc.graphics.g2d.Fill
 *  arc.graphics.g2d.Lines
 *  arc.math.Angles
 *  mindustry.content.Fx
 *  mindustry.content.Liquids
 *  mindustry.entities.Effect
 *  mindustry.graphics.Drawf
 *  mindustry.graphics.Pal
 */
package classicMod.content;

import arc.graphics.Color;
import arc.graphics.g2d.Draw;
import arc.graphics.g2d.Fill;
import arc.graphics.g2d.Lines;
import arc.math.Angles;
import mindustry.content.Fx;
import mindustry.content.Liquids;
import mindustry.entities.Effect;
import mindustry.graphics.Drawf;
import mindustry.graphics.Pal;

public class RFx
extends Fx {
    public static final Effect missilePoreLaunch = new Effect(280.0f, e -> {
        Draw.color((Color)Pal.neoplasm2);
        Draw.alpha((float)0.6f);
        rand.setSeed((long)e.id);
        for (int i = 0; i < 12; ++i) {
            float len = rand.random(25.0f);
            float rot = rand.range(120.0f) + e.rotation;
            e.scaled(e.lifetime * rand.random(0.3f, 1.0f), b -> {
                v.trns(rot, len * b.finpow());
                Fill.circle((float)(e.x + RFx.v.x), (float)(e.y + RFx.v.y), (float)(7.4f * b.fout() + 0.2f));
            });
        }
    });
    public static final Effect smokeHydro = new Effect(80.0f, e -> {
        Draw.color((Color)Liquids.hydrogen.color);
        Draw.alpha((float)0.6f);
        rand.setSeed((long)e.id);
        for (int i = 0; i < 24; ++i) {
            float len = rand.random(50.0f);
            float rot = rand.range(180.0f) + e.rotation;
            e.scaled(e.lifetime * rand.random(0.3f, 1.0f), b -> {
                v.trns(rot, len * b.finpow());
                Fill.circle((float)(e.x + RFx.v.x), (float)(e.y + RFx.v.y), (float)(5.3f * b.fout() + 0.2f));
            });
        }
    }).followParent(false);
    public static final Effect smokeColor = new Effect(280.0f, e -> {
        Draw.color((Color)e.color);
        Draw.alpha((float)0.6f);
        rand.setSeed((long)e.id);
        for (int i = 0; i < 12; ++i) {
            float len = rand.random(25.0f);
            float rot = rand.range(120.0f) + e.rotation;
            e.scaled(e.lifetime * rand.random(0.3f, 1.0f), b -> {
                v.trns(rot, len * b.finpow());
                Fill.circle((float)(e.x + RFx.v.x), (float)(e.y + RFx.v.y), (float)(5.3f * b.fslope() + 0.2f));
            });
        }
    });
    public static final Effect smokeTrailColor = new Effect(80.0f, e -> {
        Draw.color((Color)e.color);
        Draw.alpha((float)0.6f);
        rand.setSeed((long)e.id);
        for (int i = 0; i < 2; ++i) {
            float len = rand.random(25.0f);
            float rot = rand.range(10.0f) + e.rotation;
            e.scaled(e.lifetime * rand.random(0.3f, 1.0f), b -> {
                v.trns(rot, len * b.finpow());
                Fill.circle((float)(e.x + RFx.v.x), (float)(e.y + RFx.v.y), (float)(2.3f * b.fout() + 0.2f));
            });
        }
    });
    public static final Effect kalyxSmoke = new Effect(70.0f, e -> {
        Draw.color((Color)Pal.neoplasm1, (Color)Pal.neoplasmMid, (float)e.fout());
        Draw.alpha((float)0.6f);
        rand.setSeed((long)e.id);
        for (int i = 0; i < 12; ++i) {
            float len = rand.random(50.0f);
            float rot = rand.range(30.0f) + e.rotation;
            e.scaled(e.lifetime * rand.random(0.3f, 1.0f), b -> {
                v.trns(rot, len * b.finpow());
                Fill.circle((float)(e.x + RFx.v.x), (float)(e.y + RFx.v.y), (float)(5.3f * b.foutpow() + 0.2f));
            });
        }
    }).followParent(false);
    public static final Effect kalyxShoot = new Effect(9.0f, e -> {
        Draw.color((Color)Pal.neoplasm1, (Color)Pal.neoplasm2, (float)e.fin());
        float w = 1.2f + 12.0f * e.fout();
        Drawf.tri((float)e.x, (float)e.y, (float)w, (float)(50.0f * e.fout()), (float)e.rotation);
        Drawf.tri((float)e.x, (float)e.y, (float)w, (float)(8.0f * e.fout()), (float)(e.rotation + 180.0f));
    });
    public static final Effect adrenalPulse = new Effect(45.0f, 160.0f, e -> {
        Draw.color((Color)Pal.neoplasm1, (Color)Pal.neoplasm2, (float)e.fin());
        Lines.stroke((float)(e.fout() * 3.2f));
        Lines.circle((float)e.x, (float)e.y, (float)(10.0f + e.finpow() * 68.0f));
        Drawf.light((float)e.x, (float)e.y, (float)75.0f, (Color)Pal.neoplasm1, (float)(e.fout() * 0.6f));
    });
    public static final Effect causticCorrode = new Effect(32.0f, e -> {
        Draw.color((Color)Pal.neoplasm1, (Color)Pal.neoplasm2, (float)e.fin());
        rand.setSeed((long)e.id);
        for (int i = 0; i < 5; ++i) {
            float a = rand.random(360.0f);
            float d = rand.random(6.0f) * e.finpow();
            Fill.circle((float)(e.x + Angles.trnsx((float)a, (float)d)), (float)(e.y + Angles.trnsy((float)a, (float)d)), (float)(2.1f * e.fout() + 0.3f));
        }
    });
    public static final Effect sporeHatch = new Effect(40.0f, e -> {
        Color col = e.color != null ? e.color : Pal.neoplasm1;
        Draw.color((Color)col, (Color)Pal.neoplasm2, (float)e.fin());
        Lines.stroke((float)(e.fout() * 2.0f));
        Lines.circle((float)e.x, (float)e.y, (float)(4.0f + e.finpow() * 22.0f));
        rand.setSeed((long)e.id);
        for (int i = 0; i < 8; ++i) {
            float a = rand.random(360.0f);
            float d = rand.random(18.0f) * e.finpow();
            Fill.circle((float)(e.x + Angles.trnsx((float)a, (float)d)), (float)(e.y + Angles.trnsy((float)a, (float)d)), (float)(3.2f * e.fout()));
        }
    });
    public static final Effect arteryHeal = new Effect(24.0f, e -> {
        Draw.color((Color)Pal.neoplasm1, (Color)Color.white, (float)e.fout());
        Lines.stroke((float)(e.fout() * 1.4f));
        Lines.circle((float)e.x, (float)e.y, (float)(2.0f + e.finpow() * 8.0f));
    });
    public static final Effect waterCausticReact = new Effect(34.0f, e -> {
        Draw.color((Color)Liquids.water.color, (Color)Pal.neoplasm1, (float)e.fin());
        Lines.stroke((float)(e.fout() * 1.6f));
        Lines.circle((float)e.x, (float)e.y, (float)(3.0f + e.finpow() * 12.0f));
        rand.setSeed((long)e.id);
        for (int i = 0; i < 6; ++i) {
            float a = rand.random(360.0f);
            float d = rand.random(12.0f) * e.finpow();
            Fill.circle((float)(e.x + Angles.trnsx((float)a, (float)d)), (float)(e.y + Angles.trnsy((float)a, (float)d)), (float)(2.2f * e.fout() + 0.3f));
        }
    });
    public static final Effect thermalCauterize = new Effect(42.0f, e -> {
        Draw.color((Color)Pal.lightFlame, (Color)Pal.darkFlame, (float)e.fin());
        Lines.stroke((float)(e.fout() * 2.0f));
        Lines.circle((float)e.x, (float)e.y, (float)(3.0f + e.finpow() * 14.0f));
        rand.setSeed((long)e.id);
        for (int i = 0; i < 7; ++i) {
            float a = rand.random(360.0f);
            float d = rand.random(13.0f) * e.finpow();
            Fill.circle((float)(e.x + Angles.trnsx((float)a, (float)d)), (float)(e.y + Angles.trnsy((float)a, (float)d)), (float)(2.4f * e.fout() + 0.25f));
        }
    });
    public static final Effect veinNecrosis = new Effect(36.0f, e -> {
        Draw.color((Color)Pal.neoplasm2, (Color)Color.darkGray, (float)e.fin());
        rand.setSeed((long)e.id);
        for (int i = 0; i < 4; ++i) {
            float a = rand.random(360.0f);
            float d = rand.random(7.0f) * e.finpow();
            Fill.circle((float)(e.x + Angles.trnsx((float)a, (float)d)), (float)(e.y + Angles.trnsy((float)a, (float)d)), (float)(1.8f * e.fout() + 0.2f));
        }
    });
    public static final Effect synapseMend = new Effect(44.0f, 120.0f, e -> {
        Color moss = Color.valueOf((String)"92dd7e");
        Color olive = Color.valueOf((String)"8ead44");
        Draw.color((Color)moss, (Color)olive, (float)e.fin());
        Lines.stroke((float)(e.fout() * 2.4f));
        Lines.circle((float)e.x, (float)e.y, (float)(8.0f + e.finpow() * 88.0f));
        rand.setSeed((long)e.id);
        for (int i = 0; i < 10; ++i) {
            float a = rand.random(360.0f);
            float d = rand.random(72.0f) * e.finpow();
            Fill.circle((float)(e.x + Angles.trnsx((float)a, (float)d)), (float)(e.y + Angles.trnsy((float)a, (float)d)), (float)(2.5f * e.fout() + 0.3f));
        }
    });
    public static final Effect lancerBeamHit = new Effect(24.0f, e -> {
        Color spec = Color.valueOf((String)"fbc0ff");
        Color violet = Color.valueOf((String)"c370c9");
        Draw.color((Color)spec, (Color)violet, (float)e.fin());
        Lines.stroke((float)(e.fout() * 1.8f));
        Lines.circle((float)e.x, (float)e.y, (float)(2.0f + e.finpow() * 14.0f));
        rand.setSeed((long)e.id);
        for (int i = 0; i < 6; ++i) {
            float a = e.rotation + rand.range(55.0f);
            float d = rand.random(16.0f) * e.finpow();
            Lines.lineAngle((float)(e.x + Angles.trnsx((float)a, (float)(d * 0.4f))), (float)(e.y + Angles.trnsy((float)a, (float)(d * 0.4f))), (float)a, (float)(5.0f * e.fout()));
        }
    });
    public static final Effect mortarSplat = new Effect(38.0f, 80.0f, e -> {
        Draw.color((Color)Pal.neoplasm1, (Color)Pal.neoplasm2, (float)e.fin());
        Lines.stroke((float)(e.fout() * 2.2f));
        Lines.circle((float)e.x, (float)e.y, (float)(4.0f + e.finpow() * 32.0f));
        rand.setSeed((long)e.id);
        for (int i = 0; i < 12; ++i) {
            float a = rand.random(360.0f);
            float d = rand.random(28.0f) * e.finpow();
            Fill.circle((float)(e.x + Angles.trnsx((float)a, (float)d)), (float)(e.y + Angles.trnsy((float)a, (float)d)), (float)(3.6f * e.fout() + 0.4f));
        }
    });
    public static final Effect heartDeathThroe = new Effect(56.0f, 160.0f, e -> {
        Color moss = Color.valueOf((String)"92dd7e");
        Draw.color((Color)Pal.neoplasm1, (Color)Pal.neoplasm2, (float)e.fin());
        Lines.stroke((float)(e.fout() * 3.8f));
        Lines.circle((float)e.x, (float)e.y, (float)(10.0f + e.finpow() * 68.0f));
        Draw.color((Color)moss, (Color)Pal.neoplasm2, (float)e.fin());
        Lines.stroke((float)(e.fout() * 2.2f));
        Lines.circle((float)e.x, (float)e.y, (float)(4.0f + e.finpow() * 48.0f));
        rand.setSeed((long)e.id);
        for (int i = 0; i < 18; ++i) {
            float a = rand.random(360.0f);
            float d = rand.random(62.0f) * e.finpow();
            Fill.circle((float)(e.x + Angles.trnsx((float)a, (float)d)), (float)(e.y + Angles.trnsy((float)a, (float)d)), (float)(4.2f * e.fout() + 0.5f));
        }
    });
}

