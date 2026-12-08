package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.graphics.g2d.Draw;
import arc.graphics.g2d.TextureRegion;
import arc.math.Mathf;
import arc.util.Time;
import arc.util.io.*;
import classicMod.content.*;
import mindustry.content.Fx;
import mindustry.entities.Units;
import mindustry.entities.bullet.BulletType;
import mindustry.gen.*;
import mindustry.graphics.Pal;
import mindustry.world.blocks.defense.turrets.Turret;

public class CausticTurret extends NeoplasmBlock {

    public TextureRegion sacRegion;
    public int bulletCount = 7;
    public float bulletAnglePer = 15f;
    public int perBeat = 1;
    public BulletType bulletType;
    public float range = 60f;
    public boolean preferTurrets = false;

    public CausticTurret(String name) {
        super(name);
    }

    @Override
    public void load() {
        super.load();
        sacRegion = Core.atlas.find(name + "-sac");
    }

    @Override
    protected TextureRegion[] icons() {
        if (Core.atlas.find(name + "-sac").found()) {
            return new TextureRegion[]{Core.atlas.find(name), Core.atlas.find(name + "-sac")};
        }
        return super.icons();
    }

    public class CausticTurretBuild extends NeoplasmBuilding {

        int beatCount = 0;
        int combatBeats = 0;
        boolean shoot = false;
        float targetScanTimer = 12f;
        float fireRecoil = 0f;

        Healthc target;

        @Override
        public void draw() {
            drawBeat(1f, 1f, 0.25f);
            Draw.rect(region, x, y);

            // Animated inflating caustic bladder (e.g. Mortar Sac) swelling toward launch and recoiling on shot!
            if (sacRegion != null && sacRegion.found()) {
                int effPerBeat = Math.max(1, NeoplasmColonyManager.isAdrenalActive(team) ? perBeat - 1 : perBeat);
                float charge = Mathf.clamp((float) beatCount / effPerBeat);
                float wobble = Mathf.sin(Time.time + id * 11f, 8f, 0.035f + charge * 0.03f);
                float sacScl = Mathf.clamp(0.64f + charge * 0.46f + wobble - fireRecoil * 0.34f, 0.45f, 1.24f);
                drawBeat(sacScl, sacScl, 0.28f);
                Draw.rect(sacRegion, x, y);
            }
            Draw.reset();
        }

        private void scanForTarget() {
            boolean canHitAir = bulletType == null || bulletType.collidesAir;
            boolean canHitGround = bulletType == null || bulletType.collidesGround;
            if (preferTurrets && canHitGround) {
                Building enemyTurret = Units.findEnemyTile(team, x, y, range, b -> b.isValid() && b instanceof Turret.TurretBuild);
                if (enemyTurret != null) {
                    target = enemyTurret;
                    return;
                }
            }
            Healthc enemyUnit = Units.closestEnemy(team, x, y, range, u ->
                    u.type.killable && u.type.hittable && ((u.isFlying() && canHitAir) || (!u.isFlying() && canHitGround)));
            target = enemyUnit != null
                    ? enemyUnit
                    : (canHitGround ? Units.findEnemyTile(team, x, y, range, Building::isValid) : null);
        }

        @Override
        public void updateBeat() {
            growCord(pipe);
            beatCount++;
            if (target == null || !target.isValid() || !within(target, range + 8f)) {
                scanForTarget();
            }
            shoot = target != null && target.isValid() && bulletType != null;

            int effectivePerBeat = NeoplasmColonyManager.isAdrenalActive(team)
                    ? Math.max(1, perBeat - 1)
                    : Math.max(1, perBeat);
            if (isElementallySlowed()) effectivePerBeat++;

            if (shoot && beatCount >= effectivePerBeat) {
                beatCount = 0;
                combatBeats++;
                fireRecoil = 1f;
                if (bulletType.smokeEffect != null) {
                    bulletType.smokeEffect.at(this.x + Mathf.random(1), this.y + Mathf.random(1));
                } else {
                    Fx.neoplasiaSmoke.at(this.x + Mathf.random(1), this.y + Mathf.random(1));
                }
                if (bulletType.shootEffect != null) {
                    bulletType.shootEffect.at(this.x + Mathf.random(1), this.y + Mathf.random(1));
                }

                float targetAngle = angleTo(target);
                float lifeScl = bulletType.scaleLife && bulletType.speed > 0.01f && bulletType.lifetime > 0.01f
                        ? Mathf.clamp(dst(target) / (bulletType.speed * bulletType.lifetime), 0.12f, 1.05f)
                        : 1f;
                if (bulletCount > 1) {
                    float centerOffset = (bulletCount - 1) * 0.5f;
                    for (int i = 0; i < bulletCount; i++) {
                        float angle = targetAngle + (i - centerOffset) * bulletAnglePer;
                        if (bulletType.scaleLife) {
                            bulletType.create(this, team, x, y, angle, 1f, lifeScl);
                        } else {
                            bulletType.create(this, x, y, angle);
                        }
                    }
                } else if (bulletCount == 1) {
                    if (bulletType.scaleLife) {
                        bulletType.create(this, team, x, y, targetAngle, 1f, lifeScl);
                    } else {
                        bulletType.create(this, x, y, targetAngle);
                    }
                }

                // Natural organic maturation: veteran Tole spitters evolve into Bloom nests under sustained combat!
                if (block == RBlocks.tole && combatBeats >= 12 && NeoplasmColonyManager.getStage(team) >= 2) {
                    boolean nearbyBloom = Units.closestBuilding(team, x, y, 90f, b -> b.block == RBlocks.bloom) != null;
                    if (!nearbyBloom && ReplaceTo(RBlocks.bloom)) {
                        RFx.sporeHatch.at(x, y, Pal.neoplasm1);
                        return;
                    }
                }
            }
            super.updateBeat();
        }

        @Override
        public void update() {
            if (fireRecoil > 0f) {
                fireRecoil = Math.max(0f, fireRecoil - delta() / 22f);
            }
            targetScanTimer += delta();
            boolean invalidTarget = target != null && (!target.isValid() || !within(target, range + 8f));
            if (invalidTarget) target = null;

            // Throttled 5Hz target scanning cuts quadtree searches by ~12x on mobile during large sieges.
            if (targetScanTimer >= 12f) {
                targetScanTimer = 0f;
                scanForTarget();
            }

            super.update();
        }

        @Override
        public byte version() {
            return 1;
        }

        @Override
        public void write(Writes write) {
            super.write(write);
            write.i(beatCount);
            write.i(combatBeats);
        }

        @Override
        public void read(Reads read, byte revision) {
            super.read(read, revision);
            if (revision >= 1) {
                beatCount = Math.max(0, read.i());
                combatBeats = Math.max(0, read.i());
            }
        }
    }
}
