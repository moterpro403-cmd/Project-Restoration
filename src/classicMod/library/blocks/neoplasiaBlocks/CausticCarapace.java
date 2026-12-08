package classicMod.library.blocks.neoplasiaBlocks;

import arc.graphics.g2d.Draw;
import arc.math.Mathf;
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
    public float ruptureDamage = 38f;
    public float ruptureRadius = 36f;

    public CausticCarapace(String name) {
        super(name);
        absorbLasers = true;
        insulated = true;
    }

    public class CausticCarapaceBuild extends NeoplasmBuilding {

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
            drawBeat(1f, 1f, 0.14f);
            Draw.rect(region, x, y);
            Draw.reset();
        }
    }
}
