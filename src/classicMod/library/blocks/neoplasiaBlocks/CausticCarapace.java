package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.graphics.g2d.Draw;
import arc.graphics.g2d.TextureRegion;
import arc.math.Mathf;
import arc.util.Time;
import classicMod.content.NeoplasmSettings;
import classicMod.content.RFx;
import mindustry.Vars;
import mindustry.content.Liquids;
import mindustry.content.StatusEffects;
import mindustry.entities.Puddles;
import mindustry.entities.Units;
import mindustry.world.Tile;

/**
 * Chitin Carapace: Armored living bio-wall fortification grown on high-threat frontlines.
 * Absorbs beams, regenerates on heartbeats, corrodes touching enemy blocks,
 * and ruptures into a corrosive neoplasm splash when broken.
 */
public class CausticCarapace extends NeoplasmBlock {
    public TextureRegion platesRegion;
    public float ruptureDamage = 38f;
    public float ruptureRadius = 36f;

    public CausticCarapace(String name) {
        super(name);
        absorbLasers = true;
        insulated = true;
    }

    @Override
    public void load() {
        super.load();
        platesRegion = Core.atlas.find(name + "-plates");
    }

    @Override
    protected TextureRegion[] icons() {
        if (Core.atlas.find(name + "-plates").found()) {
            return new TextureRegion[]{Core.atlas.find(name), Core.atlas.find(name + "-plates")};
        }
        return super.icons();
    }

    public class CausticCarapaceBuild extends NeoplasmBuilding {
        public float braceFlash = 0f;

        @Override
        public void update() {
            super.update();
            if (braceFlash > 0f) {
                braceFlash = Math.max(0f, braceFlash - delta() / 18f);
            }
        }

        @Override
        public void damage(float amount) {
            if (amount > 0f) {
                braceFlash = 1f;
            }
            super.damage(amount);
        }

        @Override
        public void updateBeat() {
            corrodeAdjacentEnemies(6f * NeoplasmSettings.difficultyCorrosionMult());
            if (health < maxHealth) {
                float extraHeal = NeoplasmColonyManager.isAdrenalActive(team) ? 0.025f : 0.012f;
                heal(maxHealth * extraHeal);
            }
            super.updateBeat();
        }

        @Override
        public void death() {
            if (!deathImminent() && !Vars.net.client()) {
                float r2 = ruptureRadius * ruptureRadius;
                Units.nearbyEnemies(team, x - ruptureRadius, y - ruptureRadius, ruptureRadius * 2f, ruptureRadius * 2f, u -> {
                    if (u != null && u.isValid() && u.dst2(x, y) <= r2) {
                        u.damage(ruptureDamage);
                        u.apply(StatusEffects.corroded, 180f);
                    }
                });
                for (int i = 0; i < 4; i++) {
                    Tile pt = Vars.world.tileWorld(x + Mathf.range(16f), y + Mathf.range(16f));
                    if (pt != null) Puddles.deposit(pt, Liquids.neoplasm, 14f);
                }
                RFx.causticCorrode.at(x, y);
            }
            super.death();
        }

        @Override
        public void draw() {
            // Layer 1: Living fleshy tissue pulsing gently underneath
            drawBeat(1f, 1f, 0.20f);
            Draw.rect(region, x, y);

            // Layer 2: Heavy armored chitin plates flexing out-of-phase and tightening inward on hit
            if (platesRegion != null && platesRegion.found()) {
                float flex = 1f - braceFlash * 0.08f + Mathf.sin(Time.time + id * 13f, 26f, 0.025f);
                drawBeat(flex, flex, 0.09f);
                Draw.rect(platesRegion, x, y);
            }

            Draw.reset();
        }
    }
}
