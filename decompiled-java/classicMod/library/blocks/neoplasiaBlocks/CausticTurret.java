/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.Core
 *  arc.graphics.g2d.Draw
 *  arc.graphics.g2d.TextureRegion
 *  arc.math.Mathf
 *  arc.math.geom.Position
 *  arc.util.Time
 *  arc.util.io.Reads
 *  arc.util.io.Writes
 *  mindustry.content.Fx
 *  mindustry.entities.Units
 *  mindustry.entities.bullet.BulletType
 *  mindustry.game.Team
 *  mindustry.gen.Building
 *  mindustry.gen.Entityc
 *  mindustry.gen.Healthc
 *  mindustry.gen.Teamc
 *  mindustry.gen.Unit
 *  mindustry.graphics.Pal
 *  mindustry.world.blocks.defense.turrets.Turret$TurretBuild
 */
package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.graphics.g2d.Draw;
import arc.graphics.g2d.TextureRegion;
import arc.math.Mathf;
import arc.math.geom.Position;
import arc.util.Time;
import arc.util.io.Reads;
import arc.util.io.Writes;
import classicMod.content.RBlocks;
import classicMod.content.RFx;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmBlock;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import mindustry.content.Fx;
import mindustry.entities.Units;
import mindustry.entities.bullet.BulletType;
import mindustry.game.Team;
import mindustry.gen.Building;
import mindustry.gen.Entityc;
import mindustry.gen.Healthc;
import mindustry.gen.Teamc;
import mindustry.gen.Unit;
import mindustry.graphics.Pal;
import mindustry.world.blocks.defense.turrets.Turret;

public class CausticTurret
extends NeoplasmBlock {
    public TextureRegion sacRegion;
    public int bulletCount = 7;
    public float bulletAnglePer = 15.0f;
    public int perBeat = 1;
    public BulletType bulletType;
    public float range = 60.0f;
    public boolean preferTurrets = false;

    public CausticTurret(String name) {
        super(name);
    }

    public void load() {
        super.load();
        this.sacRegion = Core.atlas.find(this.name + "-sac");
    }

    protected TextureRegion[] icons() {
        if (Core.atlas.find(this.name + "-sac").found()) {
            return new TextureRegion[]{Core.atlas.find(this.name), Core.atlas.find(this.name + "-sac")};
        }
        return super.icons();
    }

    public class CausticTurretBuild
    extends NeoplasmBlock.NeoplasmBuilding {
        int beatCount;
        int combatBeats;
        boolean shoot;
        float targetScanTimer;
        float fireRecoil;
        Healthc target;

        public CausticTurretBuild() {
            super(CausticTurret.this);
            this.beatCount = 0;
            this.combatBeats = 0;
            this.shoot = false;
            this.targetScanTimer = 12.0f;
            this.fireRecoil = 0.0f;
        }

        @Override
        public void draw() {
            this.drawBeat(1.0f, 1.0f, 0.25f);
            Draw.rect((TextureRegion)CausticTurret.this.region, (float)this.x, (float)this.y);
            if (CausticTurret.this.sacRegion != null && CausticTurret.this.sacRegion.found()) {
                int effPerBeat = Math.max(1, NeoplasmColonyManager.isAdrenalActive(this.team) ? CausticTurret.this.perBeat - 1 : CausticTurret.this.perBeat);
                float charge = Mathf.clamp((float)((float)this.beatCount / (float)effPerBeat));
                float wobble = Mathf.sin((float)(Time.time + (float)this.id * 11.0f), (float)8.0f, (float)(0.035f + charge * 0.03f));
                float sacScl = Mathf.clamp((float)(0.64f + charge * 0.46f + wobble - this.fireRecoil * 0.34f), (float)0.45f, (float)1.24f);
                this.drawBeat(sacScl, sacScl, 0.28f);
                Draw.rect((TextureRegion)CausticTurret.this.sacRegion, (float)this.x, (float)this.y);
            }
            Draw.reset();
        }

        private void scanForTarget() {
            Building enemyTurret;
            boolean canHitGround;
            boolean canHitAir = CausticTurret.this.bulletType == null || CausticTurret.this.bulletType.collidesAir;
            boolean bl = canHitGround = CausticTurret.this.bulletType == null || CausticTurret.this.bulletType.collidesGround;
            if (CausticTurret.this.preferTurrets && canHitGround && (enemyTurret = Units.findEnemyTile((Team)this.team, (float)this.x, (float)this.y, (float)CausticTurret.this.range, b -> b.isValid() && b instanceof Turret.TurretBuild)) != null) {
                this.target = enemyTurret;
                return;
            }
            Unit enemyUnit = Units.closestEnemy((Team)this.team, (float)this.x, (float)this.y, (float)CausticTurret.this.range, u -> u.type.killable && u.type.hittable && (u.isFlying() && canHitAir || !u.isFlying() && canHitGround));
            this.target = enemyUnit != null ? enemyUnit : (canHitGround ? Units.findEnemyTile((Team)this.team, (float)this.x, (float)this.y, (float)CausticTurret.this.range, Building::isValid) : null);
        }

        @Override
        public void updateBeat() {
            int effectivePerBeat;
            this.growCord(this.pipe);
            ++this.beatCount;
            if (this.target == null || !this.target.isValid() || !this.within((Position)this.target, CausticTurret.this.range + 8.0f)) {
                this.scanForTarget();
            }
            this.shoot = this.target != null && this.target.isValid() && CausticTurret.this.bulletType != null;
            int n = effectivePerBeat = NeoplasmColonyManager.isAdrenalActive(this.team) ? Math.max(1, CausticTurret.this.perBeat - 1) : Math.max(1, CausticTurret.this.perBeat);
            if (this.isElementallySlowed()) {
                ++effectivePerBeat;
            }
            if (this.shoot && this.beatCount >= effectivePerBeat) {
                float lifeScl;
                this.beatCount = 0;
                ++this.combatBeats;
                this.fireRecoil = 1.0f;
                if (CausticTurret.this.bulletType.smokeEffect != null) {
                    CausticTurret.this.bulletType.smokeEffect.at(this.x + (float)Mathf.random((int)1), this.y + (float)Mathf.random((int)1));
                } else {
                    Fx.neoplasiaSmoke.at(this.x + (float)Mathf.random((int)1), this.y + (float)Mathf.random((int)1));
                }
                if (CausticTurret.this.bulletType.shootEffect != null) {
                    CausticTurret.this.bulletType.shootEffect.at(this.x + (float)Mathf.random((int)1), this.y + (float)Mathf.random((int)1));
                }
                float targetAngle = this.angleTo((Position)this.target);
                float f = lifeScl = CausticTurret.this.bulletType.scaleLife && CausticTurret.this.bulletType.speed > 0.01f && CausticTurret.this.bulletType.lifetime > 0.01f ? Mathf.clamp((float)(this.dst((Position)this.target) / (CausticTurret.this.bulletType.speed * CausticTurret.this.bulletType.lifetime)), (float)0.12f, (float)1.05f) : 1.0f;
                if (CausticTurret.this.bulletCount > 1) {
                    float centerOffset = (float)(CausticTurret.this.bulletCount - 1) * 0.5f;
                    for (int i = 0; i < CausticTurret.this.bulletCount; ++i) {
                        float angle = targetAngle + ((float)i - centerOffset) * CausticTurret.this.bulletAnglePer;
                        if (CausticTurret.this.bulletType.scaleLife) {
                            CausticTurret.this.bulletType.create((Entityc)this, this.team, this.x, this.y, angle, 1.0f, lifeScl);
                            continue;
                        }
                        CausticTurret.this.bulletType.create((Teamc)this, this.x, this.y, angle);
                    }
                } else if (CausticTurret.this.bulletCount == 1) {
                    if (CausticTurret.this.bulletType.scaleLife) {
                        CausticTurret.this.bulletType.create((Entityc)this, this.team, this.x, this.y, targetAngle, 1.0f, lifeScl);
                    } else {
                        CausticTurret.this.bulletType.create((Teamc)this, this.x, this.y, targetAngle);
                    }
                }
                if (this.block == RBlocks.tole && this.combatBeats >= 12 && NeoplasmColonyManager.getStage(this.team) >= 2) {
                    boolean nearbyBloom;
                    boolean bl = nearbyBloom = Units.closestBuilding((Team)this.team, (float)this.x, (float)this.y, (float)90.0f, b -> b.block == RBlocks.bloom) != null;
                    if (!nearbyBloom && this.ReplaceTo(RBlocks.bloom)) {
                        RFx.sporeHatch.at(this.x, this.y, Pal.neoplasm1);
                        return;
                    }
                }
            }
            super.updateBeat();
        }

        @Override
        public void update() {
            boolean invalidTarget;
            if (this.fireRecoil > 0.0f) {
                this.fireRecoil = Math.max(0.0f, this.fireRecoil - this.delta() / 22.0f);
            }
            this.targetScanTimer += this.delta();
            boolean bl = invalidTarget = this.target != null && (!this.target.isValid() || !this.within((Position)this.target, CausticTurret.this.range + 8.0f));
            if (invalidTarget) {
                this.target = null;
            }
            if (this.targetScanTimer >= 12.0f) {
                this.targetScanTimer = 0.0f;
                this.scanForTarget();
            }
            super.update();
        }

        public byte version() {
            return 1;
        }

        @Override
        public void write(Writes write) {
            super.write(write);
            write.i(this.beatCount);
            write.i(this.combatBeats);
        }

        @Override
        public void read(Reads read, byte revision) {
            super.read(read, revision);
            if (revision >= 1) {
                this.beatCount = Math.max(0, read.i());
                this.combatBeats = Math.max(0, read.i());
            }
        }
    }
}

