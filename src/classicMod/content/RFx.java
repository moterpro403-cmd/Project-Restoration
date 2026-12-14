package classicMod.content;

import arc.graphics.Color;
import arc.graphics.g2d.*;
import arc.math.*;
import mindustry.content.*;
import mindustry.entities.Effect;
import mindustry.graphics.*;

import static arc.graphics.g2d.Draw.color;
import static arc.graphics.g2d.Lines.stroke;
import static mindustry.graphics.Pal.*;

public class RFx extends Fx {
    public static final Effect
    missilePoreLaunch = new Effect(280.0F, e -> {
        Draw.color(neoplasm2);
        Draw.alpha(0.6F);
        rand.setSeed(e.id);

        for (int i = 0; i < 12; ++i) {
            float len = rand.random(25.0F);
            float rot = rand.range(120.0F) + e.rotation;
            e.scaled(e.lifetime * rand.random(0.3F, 1.0F), b -> {
                v.trns(rot, len * b.finpow());
                Fill.circle(e.x + v.x, e.y + v.y, 7.4F * b.fout() + 0.2F);
            });
        }
    }),

    smokeHydro = new Effect(80.0F, e -> {
        color(Liquids.hydrogen.color);
        Draw.alpha(0.6F);
        rand.setSeed(e.id);

        for (int i = 0; i < 24; ++i) {
            float len = rand.random(50.0F);
            float rot = rand.range(180.0F) + e.rotation;
            e.scaled(e.lifetime * rand.random(0.3F, 1.0F), b -> {
                v.trns(rot, len * b.finpow());
                Fill.circle(e.x + v.x, e.y + v.y, 5.3F * b.fout() + 0.2F);
            });
        }
    }).followParent(false),

    smokeColor = new Effect(280.0F, e -> {
        Draw.color(e.color);
        Draw.alpha(0.6F);
        rand.setSeed(e.id);

        for (int i = 0; i < 12; ++i) {
            float len = rand.random(25.0F);
            float rot = rand.range(120.0F) + e.rotation;
            e.scaled(e.lifetime * rand.random(0.3F, 1.0F), b -> {
                v.trns(rot, len * b.finpow());
                Fill.circle(e.x + v.x, e.y + v.y, 5.3F * b.fslope() + 0.2F);
            });
        }
    }),

    smokeTrailColor = new Effect(80.0F, e -> {
        Draw.color(e.color);
        Draw.alpha(0.6F);
        rand.setSeed(e.id);

        for (int i = 0; i < 2; ++i) {
            float len = rand.random(25.0F);
            float rot = rand.range(10.0F) + e.rotation;
            e.scaled(e.lifetime * rand.random(0.3F, 1.0F), b -> {
                v.trns(rot, len * b.finpow());
                Fill.circle(e.x + v.x, e.y + v.y, 2.3F * b.fout() + 0.2F);
            });
        }
    }),

    kalyxSmoke = new Effect(70.0F, e -> {
        Draw.color(neoplasm1, neoplasmMid, e.fout());
        Draw.alpha(0.6F);
        rand.setSeed(e.id);

        for (int i = 0; i < 12; ++i) {
            float len = rand.random(50.0F);
            float rot = rand.range(30.0F) + e.rotation;
            e.scaled(e.lifetime * rand.random(0.3F, 1.0F), b -> {
                v.trns(rot, len * b.finpow());
                Fill.circle(e.x + v.x, e.y + v.y, 5.3F * b.foutpow() + 0.2F);
            });
        }
    }).followParent(false),

    kalyxShoot = new Effect(9.0F, e -> {
        Draw.color(neoplasm1, neoplasm2, e.fin());
        float w = 1.2F + 12.0F * e.fout();
        Drawf.tri(e.x, e.y, w, 50.0F * e.fout(), e.rotation);
        Drawf.tri(e.x, e.y, w, 8.0F * e.fout(), e.rotation + 180.0F);
    }),

    adrenalPulse = new Effect(45f, 160f, e -> {
        color(neoplasm1, neoplasm2, e.fin());
        stroke(e.fout() * 3.2f);
        Lines.circle(e.x, e.y, 10f + e.finpow() * 68f);
        Drawf.light(e.x, e.y, 75f, neoplasm1, e.fout() * 0.6f);
    }),

    causticCorrode = new Effect(32f, e -> {
        color(neoplasm1, neoplasm2, e.fin());
        rand.setSeed(e.id);
        for (int i = 0; i < 5; i++) {
            float a = rand.random(360f);
            float d = rand.random(6f) * e.finpow();
            Fill.circle(e.x + Angles.trnsx(a, d), e.y + Angles.trnsy(a, d), 2.1f * e.fout() + 0.3f);
        }
    }),

    sporeHatch = new Effect(40f, e -> {
        Color col = e.color != null ? e.color : neoplasm1;
        color(col, neoplasm2, e.fin());
        stroke(e.fout() * 2f);
        Lines.circle(e.x, e.y, 4f + e.finpow() * 22f);
        rand.setSeed(e.id);
        for (int i = 0; i < 8; i++) {
            float a = rand.random(360f);
            float d = rand.random(18f) * e.finpow();
            Fill.circle(e.x + Angles.trnsx(a, d), e.y + Angles.trnsy(a, d), 3.2f * e.fout());
        }
    }),

    arteryHeal = new Effect(24f, e -> {
        color(neoplasm1, Color.white, e.fout());
        stroke(e.fout() * 1.4f);
        Lines.circle(e.x, e.y, 2f + e.finpow() * 8f);
    }),

    waterCausticReact = new Effect(34f, e -> {
        color(Liquids.water.color, neoplasm1, e.fin());
        stroke(e.fout() * 1.6f);
        Lines.circle(e.x, e.y, 3f + e.finpow() * 12f);
        rand.setSeed(e.id);
        for (int i = 0; i < 6; i++) {
            float a = rand.random(360f);
            float d = rand.random(12f) * e.finpow();
            Fill.circle(e.x + Angles.trnsx(a, d), e.y + Angles.trnsy(a, d), 2.2f * e.fout() + 0.3f);
        }
    }),

    thermalCauterize = new Effect(42f, e -> {
        color(Pal.lightFlame, Pal.darkFlame, e.fin());
        stroke(e.fout() * 2f);
        Lines.circle(e.x, e.y, 3f + e.finpow() * 14f);
        rand.setSeed(e.id);
        for (int i = 0; i < 7; i++) {
            float a = rand.random(360f);
            float d = rand.random(13f) * e.finpow();
            Fill.circle(e.x + Angles.trnsx(a, d), e.y + Angles.trnsy(a, d), 2.4f * e.fout() + 0.25f);
        }
    }),

    veinNecrosis = new Effect(36f, e -> {
        color(neoplasm2, Color.darkGray, e.fin());
        rand.setSeed(e.id);
        for (int i = 0; i < 4; i++) {
            float a = rand.random(360f);
            float d = rand.random(7f) * e.finpow();
            Fill.circle(e.x + Angles.trnsx(a, d), e.y + Angles.trnsy(a, d), 1.8f * e.fout() + 0.2f);
        }
    }),

    synapseMend = new Effect(44f, 120f, e -> {
        Color moss = Color.valueOf("92dd7e");
        Color olive = Color.valueOf("8ead44");
        color(moss, olive, e.fin());
        stroke(e.fout() * 2.4f);
        Lines.circle(e.x, e.y, 8f + e.finpow() * 88f);
        rand.setSeed(e.id);
        for (int i = 0; i < 10; i++) {
            float a = rand.random(360f);
            float d = rand.random(72f) * e.finpow();
            Fill.circle(e.x + Angles.trnsx(a, d), e.y + Angles.trnsy(a, d), 2.5f * e.fout() + 0.3f);
        }
    }),

    lancerBeamHit = new Effect(24f, e -> {
        Color spec = Color.valueOf("fbc0ff");
        Color violet = Color.valueOf("c370c9");
        color(spec, violet, e.fin());
        stroke(e.fout() * 1.8f);
        Lines.circle(e.x, e.y, 2f + e.finpow() * 14f);
        rand.setSeed(e.id);
        for (int i = 0; i < 6; i++) {
            float a = e.rotation + rand.range(55f);
            float d = rand.random(16f) * e.finpow();
            Lines.lineAngle(e.x + Angles.trnsx(a, d * 0.4f), e.y + Angles.trnsy(a, d * 0.4f), a, 5f * e.fout());
        }
    }),

    mortarSplat = new Effect(38f, 80f, e -> {
        color(neoplasm1, neoplasm2, e.fin());
        stroke(e.fout() * 2.2f);
        Lines.circle(e.x, e.y, 4f + e.finpow() * 32f);
        rand.setSeed(e.id);
        for (int i = 0; i < 12; i++) {
            float a = rand.random(360f);
            float d = rand.random(28f) * e.finpow();
            Fill.circle(e.x + Angles.trnsx(a, d), e.y + Angles.trnsy(a, d), 3.6f * e.fout() + 0.4f);
        }
    }),

    heartDeathThroe = new Effect(56f, 160f, e -> {
        Color moss = Color.valueOf("92dd7e");
        color(neoplasm1, neoplasm2, e.fin());
        stroke(e.fout() * 3.8f);
        Lines.circle(e.x, e.y, 10f + e.finpow() * 68f);
        color(moss, neoplasm2, e.fin());
        stroke(e.fout() * 2.2f);
        Lines.circle(e.x, e.y, 4f + e.finpow() * 48f);
        rand.setSeed(e.id);
        for (int i = 0; i < 18; i++) {
            float a = rand.random(360f);
            float d = rand.random(62f) * e.finpow();
            Fill.circle(e.x + Angles.trnsx(a, d), e.y + Angles.trnsy(a, d), 4.2f * e.fout() + 0.5f);
        }
    }),

    sporeCystLaunch = new Effect(30f, e -> {
        Color moss = Color.valueOf("92dd7e");
        Color violet = Color.valueOf("c370c9");
        color(moss, violet, e.fin());
        stroke(e.fout() * 2f);
        Lines.circle(e.x, e.y, 3f + e.finpow() * 14f);
        rand.setSeed(e.id);
        for (int i = 0; i < 7; i++) {
            float a = e.rotation + rand.range(45f);
            float d = rand.random(18f) * e.finpow();
            Fill.circle(e.x + Angles.trnsx(a, d), e.y + Angles.trnsy(a, d), 2.8f * e.fout() + 0.3f);
        }
    }),

    sporeCystSeed = new Effect(38f, e -> {
        Color moss = Color.valueOf("92dd7e");
        color(moss, neoplasm1, e.fin());
        stroke(e.fout() * 2.2f);
        Lines.circle(e.x, e.y, 2f + e.finpow() * 16f);
        rand.setSeed(e.id);
        for (int i = 0; i < 6; i++) {
            float a = rand.random(360f);
            float d = rand.random(12f) * e.finpow();
            Fill.circle(e.x + Angles.trnsx(a, d), e.y + Angles.trnsy(a, d), 2.3f * e.fout() + 0.3f);
        }
    }),

    mawDigest = new Effect(28f, e -> {
        Color moss = Color.valueOf("92dd7e");
        color(moss, neoplasm2, e.fin());
        stroke(e.fout() * 1.6f);
        Lines.circle(e.x, e.y, 4f + e.finpow() * 18f);
        rand.setSeed(e.id);
        for (int i = 0; i < 6; i++) {
            float a = rand.random(360f);
            float d = rand.random(14f) * e.fout();
            Fill.circle(e.x + Angles.trnsx(a, d), e.y + Angles.trnsy(a, d), 2.0f * e.fout() + 0.3f);
        }
    }),

    sovereignCollapse = new Effect(76f, 240f, e -> {
        Color moss = Color.valueOf("92dd7e");
        Color violet = Color.valueOf("c370c9");
        color(neoplasm1, neoplasm2, e.fin());
        stroke(e.fout() * 5.0f);
        Lines.circle(e.x, e.y, 16f + e.finpow() * 112f);
        color(violet, moss, e.fin());
        stroke(e.fout() * 3.0f);
        Lines.circle(e.x, e.y, 8f + e.finpow() * 82f);
        rand.setSeed(e.id);
        for (int i = 0; i < 28; i++) {
            float a = rand.random(360f);
            float d = rand.random(96f) * e.finpow();
            Fill.circle(e.x + Angles.trnsx(a, d), e.y + Angles.trnsy(a, d), 5.0f * e.fout() + 0.6f);
        }
    }),

    blightBurst = new Effect(28f, e -> {
        Color moss = Color.valueOf("92dd7e");
        color(moss, neoplasm1, e.fin());
        stroke(e.fout() * 1.8f);
        Lines.circle(e.x, e.y, 2f + e.finpow() * 22f);
        rand.setSeed(e.id);
        for (int i = 0; i < 8; i++) {
            float a = rand.random(360f);
            float d = rand.random(20f) * e.finpow();
            Fill.circle(e.x + Angles.trnsx(a, d), e.y + Angles.trnsy(a, d), 2.6f * e.fout() + 0.3f);
        }
    }),

    weaverMend = new Effect(36f, 110f, e -> {
        Color moss = Color.valueOf("92dd7e");
        Color violet = Color.valueOf("c370c9");
        color(moss, violet, e.fin());
        stroke(e.fout() * 2.0f);
        Lines.circle(e.x, e.y, 6f + e.finpow() * 44f);
        rand.setSeed(e.id);
        for (int i = 0; i < 7; i++) {
            float a = rand.random(360f);
            float d = rand.random(36f) * e.finpow();
            Fill.circle(e.x + Angles.trnsx(a, d), e.y + Angles.trnsy(a, d), 2.4f * e.fout() + 0.3f);
        }
    });
}
