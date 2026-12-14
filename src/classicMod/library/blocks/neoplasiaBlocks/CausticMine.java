package classicMod.library.blocks.neoplasiaBlocks;

import arc.graphics.Color;
import arc.graphics.g2d.Draw;
import arc.math.Mathf;
import mindustry.Vars;
import mindustry.content.*;
import mindustry.entities.*;
import mindustry.gen.Unit;
import mindustry.world.Tile;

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
            if (Vars.net.client()) return;

            float radius = 64f;
            float radius2 = radius * radius;
            boolean[] hitTrigger = {false};
            Units.nearbyEnemies(team, x - radius, y - radius, radius * 2f, radius * 2f, enemy -> {
                if (enemy != null && enemy.isValid() && enemy.dst2(x, y) <= radius2) {
                    if (enemy == unit) hitTrigger[0] = true;
                    enemy.damage(damage);
                    enemy.apply(StatusEffects.corroded, 240f);
                }
            });
            if (!hitTrigger[0] && unit.isValid()) {
                unit.damage(damage);
                unit.apply(StatusEffects.corroded, 240f);
            }

            // Splash volatile neoplasm puddles around the blast!
            for (int i = 0; i < 6; i++) {
                Tile puddleTile = Vars.world.tileWorld(x + Mathf.range(24f), y + Mathf.range(24f));
                if (puddleTile != null) {
                    Puddles.deposit(puddleTile, Liquids.neoplasm, 18f);
                }
            }

            kill();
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
