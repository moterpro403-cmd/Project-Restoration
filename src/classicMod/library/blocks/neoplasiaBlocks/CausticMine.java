package classicMod.library.blocks.neoplasiaBlocks;

import arc.graphics.Color;
import arc.graphics.g2d.Draw;
import mindustry.entities.*;
import mindustry.gen.Unit;

public class CausticMine extends NeoplasmBlock {

    public Effect explosionEffect;
    public Color explosionColor;

    public float damage;

    public CausticMine(String name) {
        super(name);

        destructible = true;
        solid = false;
        targetable = false;
    }

    public class CausticMineBuild extends NeoplasmBuilding {
        private boolean detonated = false;

        @Override
        public void unitOn(Unit unit) {
            if (detonated || unit == null || unit.team == this.team) return;
            detonated = true;
            triggered();

            float radius = 60f;
            float radius2 = radius * radius;
            boolean[] hitTrigger = {false};
            Units.nearbyEnemies(team, x - radius, y - radius, radius * 2f, radius * 2f, enemy -> {
                if (enemy != null && enemy.isValid() && enemy.dst2(x, y) <= radius2) {
                    if (enemy == unit) hitTrigger[0] = true;
                    enemy.damage(damage);
                }
            });
            if (!hitTrigger[0] && unit.isValid()) {
                unit.damage(damage);
            }

            damage(health);
        }

        @Override
        public void drawCracks() {
            // no
        }

        public void triggered() {
            if (explosionEffect != null) {
                explosionEffect.at(this.x, this.y, (explosionColor != null) ? explosionColor : Color.white);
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
