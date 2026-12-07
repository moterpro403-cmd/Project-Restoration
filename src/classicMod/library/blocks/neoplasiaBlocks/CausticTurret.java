package classicMod.library.blocks.neoplasiaBlocks;

import arc.graphics.g2d.Draw;
import arc.math.Mathf;
import mindustry.content.Fx;
import mindustry.entities.Units;
import mindustry.entities.bullet.BulletType;
import mindustry.gen.*;

public class CausticTurret extends NeoplasmBlock {

    public int bulletCount = 7;
    public float bulletAnglePer = 15f;
    public int perBeat = 1;
    public BulletType bulletType;
    public float range = 60f;

    public CausticTurret(String name) {
        super(name);
    }

    public class CausticTurretBuild extends NeoplasmBuilding {

        int beatCount = 0;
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
            if (shoot && beatCount >= perBeat) {
                beatCount = 0;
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
            }
            super.updateBeat();
        }

        @Override
        public void update() {
            Healthc enemyUnit = Units.closestEnemy(team, x, y, range, u -> u.type.killable && u.type.hittable);
            target = enemyUnit != null
                    ? enemyUnit
                    : Units.findEnemyTile(team, x, y, range, Building::isValid);

            super.update();
        }
    }
}
