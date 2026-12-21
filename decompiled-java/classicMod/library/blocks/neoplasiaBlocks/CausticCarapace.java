/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.Core
 *  arc.graphics.g2d.Draw
 *  arc.graphics.g2d.TextureRegion
 *  arc.math.Mathf
 *  arc.util.Time
 *  mindustry.Vars
 *  mindustry.content.Liquids
 *  mindustry.content.StatusEffects
 *  mindustry.entities.Puddles
 *  mindustry.entities.Units
 *  mindustry.game.Team
 *  mindustry.type.Liquid
 *  mindustry.world.Tile
 */
package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.graphics.g2d.Draw;
import arc.graphics.g2d.TextureRegion;
import arc.math.Mathf;
import arc.util.Time;
import classicMod.content.NeoplasmSettings;
import classicMod.content.RFx;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmBlock;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import mindustry.Vars;
import mindustry.content.Liquids;
import mindustry.content.StatusEffects;
import mindustry.entities.Puddles;
import mindustry.entities.Units;
import mindustry.game.Team;
import mindustry.type.Liquid;
import mindustry.world.Tile;

public class CausticCarapace
extends NeoplasmBlock {
    public TextureRegion platesRegion;
    public float ruptureDamage = 38.0f;
    public float ruptureRadius = 36.0f;

    public CausticCarapace(String name) {
        super(name);
        this.absorbLasers = true;
        this.insulated = true;
    }

    public void load() {
        super.load();
        this.platesRegion = Core.atlas.find(this.name + "-plates");
    }

    protected TextureRegion[] icons() {
        if (Core.atlas.find(this.name + "-plates").found()) {
            return new TextureRegion[]{Core.atlas.find(this.name), Core.atlas.find(this.name + "-plates")};
        }
        return super.icons();
    }

    public class CausticCarapaceBuild
    extends NeoplasmBlock.NeoplasmBuilding {
        public float braceFlash;

        public CausticCarapaceBuild() {
            super(CausticCarapace.this);
            this.braceFlash = 0.0f;
        }

        @Override
        public void update() {
            super.update();
            if (this.braceFlash > 0.0f) {
                this.braceFlash = Math.max(0.0f, this.braceFlash - this.delta() / 18.0f);
            }
        }

        public void damage(float amount) {
            if (amount > 0.0f) {
                this.braceFlash = 1.0f;
            }
            super.damage(amount);
        }

        @Override
        public void updateBeat() {
            this.corrodeAdjacentEnemies(6.0f * NeoplasmSettings.difficultyCorrosionMult());
            if (this.health < this.maxHealth) {
                float extraHeal = NeoplasmColonyManager.isAdrenalActive(this.team) ? 0.025f : 0.012f;
                this.heal(this.maxHealth * extraHeal);
            }
            super.updateBeat();
        }

        @Override
        public void death() {
            if (!this.deathImminent() && !Vars.net.client()) {
                float r2 = CausticCarapace.this.ruptureRadius * CausticCarapace.this.ruptureRadius;
                Units.nearbyEnemies((Team)this.team, (float)(this.x - CausticCarapace.this.ruptureRadius), (float)(this.y - CausticCarapace.this.ruptureRadius), (float)(CausticCarapace.this.ruptureRadius * 2.0f), (float)(CausticCarapace.this.ruptureRadius * 2.0f), u -> {
                    if (u != null && u.isValid() && u.dst2(this.x, this.y) <= r2) {
                        u.damage(CausticCarapace.this.ruptureDamage);
                        u.apply(StatusEffects.corroded, 180.0f);
                    }
                });
                for (int i = 0; i < 4; ++i) {
                    Tile pt = Vars.world.tileWorld(this.x + Mathf.range((float)16.0f), this.y + Mathf.range((float)16.0f));
                    if (pt == null) continue;
                    Puddles.deposit((Tile)pt, (Liquid)Liquids.neoplasm, (float)14.0f);
                }
                RFx.causticCorrode.at(this.x, this.y);
            }
            super.death();
        }

        @Override
        public void draw() {
            this.drawBeat(1.0f, 1.0f, 0.2f);
            Draw.rect((TextureRegion)CausticCarapace.this.region, (float)this.x, (float)this.y);
            if (CausticCarapace.this.platesRegion != null && CausticCarapace.this.platesRegion.found()) {
                float flex = 1.0f - this.braceFlash * 0.08f + Mathf.sin((float)(Time.time + (float)this.id * 13.0f), (float)26.0f, (float)0.025f);
                this.drawBeat(flex, flex, 0.09f);
                Draw.rect((TextureRegion)CausticCarapace.this.platesRegion, (float)this.x, (float)this.y);
            }
            Draw.reset();
        }
    }
}

