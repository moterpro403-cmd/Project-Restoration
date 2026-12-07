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
    });
}
