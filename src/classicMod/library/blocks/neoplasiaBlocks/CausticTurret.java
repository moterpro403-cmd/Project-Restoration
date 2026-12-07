package classicMod.library.blocks.neoplasiaBlocks;

import arc.graphics.g2d.Draw;
import arc.math.Mathf;
import classicMod.content.*;
import mindustry.content.Fx;
import mindustry.entities.Units;
import mindustry.entities.bullet.BulletType;
import mindustry.gen.*;
import mindustry.graphics.Pal;
import mindustry.world.blocks.defense.turrets.Turret;

public class CausticTurret extends NeoplasmBlock {

    public int bulletCount = 7;
    public float bulletAnglePer = 15f;
    public int perBeat = 1;
    public BulletType bulletType;
    public float range = 60f;
    public boolean preferTurrets = false;

    public CausticTurret(String name) {
        super(name);
    }

    public class CausticTurretBuild extends NeoplasmBuilding {

        int beatCount = 0;
        int combatBeats = 0;
        boolean shoot = false;

        Healthc target;

        @Override
        public void draw() {
            drawBeat(1f, 1f, 0.25f);
            Draw.rect(region, x, y);
            Draw.reset();
        }

        @Override
        public void updateBeat() {
            growCord(pipe);
            beatCount++;
            shoot = target != null && target.isValid() && bulletType != null;

            int effectivePerBeat = NeoplasmColonyManager.isAdrenalActive(team)
                    ? Math.max(1, perBeat - 1)
                    : Math.max(1, perBeat);

            if (shoot && beatCount >= effectivePerBeat) {
                beatCount = 0;
                combatBeats++;
                if (bulletType.smokeEffect != null) {
                    bulletType.smokeEffect.at(this.x + Mathf.random(1), this.y + Mathf.random(1));
                } else {
                    Fx.neoplasiaSmoke.at(this.x + Mathf.random(1), this.y + Mathf.random(1));
                }
                if (bulletType.shootEffect != null) {
                    bulletType.shootEffect.at(this.x + Mathf.random(1), this.y + Mathf.random(1));
                }

                float targetAngle = angleTo(target);
                if (bulletCount > 1) {
                    float centerOffset = (bulletCount - 1) * 0.5f;
                    for (int i = 0; i < bulletCount; i++) {
                        float angle = targetAngle + (i - centerOffset) * bulletAnglePer;
                        bulletType.create(this, x, y, angle);
                    }
                } else if (bulletCount == 1) {
                    bulletType.create(this, x, y, targetAngle);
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
            if (preferTurrets) {
                Building enemyTurret = Units.findEnemyTile(team, x, y, range, b -> b.isValid() && b instanceof Turret.TurretBuild);
                if (enemyTurret != null) {
                    target = enemyTurret;
                } else {
                    Healthc enemyUnit = Units.closestEnemy(team, x, y, range, u -> u.type.killable && u.type.hittable);
                    target = enemyUnit != null
                            ? enemyUnit
                            : Units.findEnemyTile(team, x, y, range, Building::isValid);
                }
            } else {
                Healthc enemyUnit = Units.closestEnemy(team, x, y, range, u -> u.type.killable && u.type.hittable);
                target = enemyUnit != null
                        ? enemyUnit
                        : Units.findEnemyTile(team, x, y, range, Building::isValid);
            }

            super.update();
        }
    }
}
