/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.graphics.Color
 *  arc.graphics.g2d.Draw
 *  arc.graphics.g2d.TextureRegion
 *  arc.math.Mathf
 *  mindustry.Vars
 *  mindustry.content.Liquids
 *  mindustry.content.StatusEffects
 *  mindustry.entities.Effect
 *  mindustry.entities.Puddles
 *  mindustry.entities.Units
 *  mindustry.game.Team
 *  mindustry.gen.Unit
 *  mindustry.type.Liquid
 *  mindustry.world.Tile
 */
package classicMod.library.blocks.neoplasiaBlocks;

import arc.graphics.Color;
import arc.graphics.g2d.Draw;
import arc.graphics.g2d.TextureRegion;
import arc.math.Mathf;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmBlock;
import mindustry.Vars;
import mindustry.content.Liquids;
import mindustry.content.StatusEffects;
import mindustry.entities.Effect;
import mindustry.entities.Puddles;
import mindustry.entities.Units;
import mindustry.game.Team;
import mindustry.gen.Unit;
import mindustry.type.Liquid;
import mindustry.world.Tile;

public class CausticMine
extends NeoplasmBlock {
    public Effect explosionEffect;
    public Color explosionColor;
    public float damage;

    public CausticMine(String name) {
        super(name);
        this.destructible = true;
        this.solid = false;
        this.targetable = false;
    }

    public class CausticMineBuild
    extends NeoplasmBlock.NeoplasmBuilding {
        private boolean detonated;

        public CausticMineBuild() {
            super(CausticMine.this);
            this.detonated = false;
        }

        public void unitOn(Unit unit) {
            if (this.detonated || unit == null || unit.team == this.team) {
                return;
            }
            this.detonated = true;
            this.triggered();
            if (Vars.net.client()) {
                return;
            }
            float radius = 64.0f;
            float radius2 = radius * radius;
            boolean[] hitTrigger = new boolean[]{false};
            Units.nearbyEnemies((Team)this.team, (float)(this.x - radius), (float)(this.y - radius), (float)(radius * 2.0f), (float)(radius * 2.0f), enemy -> {
                if (enemy != null && enemy.isValid() && enemy.dst2(this.x, this.y) <= radius2) {
                    if (enemy == unit) {
                        hitTrigger[0] = true;
                    }
                    enemy.damage(CausticMine.this.damage);
                    enemy.apply(StatusEffects.corroded, 240.0f);
                }
            });
            if (!hitTrigger[0] && unit.isValid()) {
                unit.damage(CausticMine.this.damage);
                unit.apply(StatusEffects.corroded, 240.0f);
            }
            for (int i = 0; i < 6; ++i) {
                Tile puddleTile = Vars.world.tileWorld(this.x + Mathf.range((float)24.0f), this.y + Mathf.range((float)24.0f));
                if (puddleTile == null) continue;
                Puddles.deposit((Tile)puddleTile, (Liquid)Liquids.neoplasm, (float)18.0f);
            }
            this.kill();
        }

        public void drawCracks() {
        }

        public void triggered() {
            if (CausticMine.this.explosionEffect != null) {
                CausticMine.this.explosionEffect.at(this.x, this.y, CausticMine.this.explosionColor != null ? CausticMine.this.explosionColor : Color.white);
            }
        }

        @Override
        public void draw() {
            this.drawBeat(1.0f, 1.0f, 0.25f);
            Draw.rect((TextureRegion)CausticMine.this.region, (float)this.x, (float)this.y);
            Draw.reset();
        }
    }
}

