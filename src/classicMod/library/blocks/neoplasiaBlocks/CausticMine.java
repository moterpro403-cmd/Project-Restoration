package classicMod.library.blocks.neoplasiaBlocks;

import arc.graphics.Color;
import arc.graphics.g2d.Draw;
import mindustry.content.Liquids;
import mindustry.entities.*;
import mindustry.gen.Unit;

public class CausticMine extends NeoplasmBlock {

    public Effect explosionEffect;
    public Color explosionColor;

    public float damage;
    public float radius = 60f;

    public CausticMine(String name) {
        super(name);

        destructible = true;
        solid = false;
        targetable = false;
    }

    public class CausticMineBuild extends NeoplasmBuilding {
        private boolean detonated;

        @Override
        public void unitOn(Unit unit) {
            if (detonated || dead || unit == null || unit.team == this.team) return;
            detonated = true;
            triggered();

            Units.nearbyEnemies(team, x - radius, y - radius, radius * 2f, radius * 2f, u -> {
                if (u != null && u.isValid() && u.hittable() && u.within(this, radius)) {
                    u.damage(damage);
                }
            });

            if (tile != null) {
                Puddles.deposit(tile, Liquids.neoplasm, 40f);
            }

            kill();
        }

        @Override
        public void drawCracks() {
        }

        public void triggered() {
            if (explosionEffect != null) {
                explosionEffect.at(this.x, this.y, explosionColor != null ? explosionColor : Color.white);
            }
        }

        @Override
        public void draw() {
            drawBeat(1f, 1f, 0.25f);
            Draw.rect(region, x, y);
            Draw.reset();
        }
    }
}
