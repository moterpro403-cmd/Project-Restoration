package classicMod.library.blocks.neoplasiaBlocks;

import arc.graphics.g2d.Draw;
import arc.math.*;
import arc.util.io.*;
import classicMod.content.RBlocks;
import mindustry.Vars;
import mindustry.content.Fx;
import mindustry.entities.Units;
import mindustry.entities.bullet.*;
import mindustry.gen.*;
import mindustry.world.Block;
import mindustry.world.Tile;

public class CausticTurret extends NeoplasmBlock {

    public int bulletCount = 7;
    public float bulletAnglePer = 15f;
    public int perBeat = 1;
    public BulletType bulletType;
    public float range = 60f;
    /** Ticks a connected turret must survive before evolving into its larger form (Anuke's turret maturation). */
    public float evolveTime = 60f * 100f;

    public CausticTurret(String name) {
        super(name);
    }

    public class CausticTurretBuild extends NeoplasmBuilding {

        int beat = 0;
        boolean shoot = false;
        float targetTimer = 0f;
        float matureTime = 0f;

        Healthc target;

        @Override
        public void draw() {
            drawBeat(1f, 1f, 0.25f);
            Draw.rect(region, x, y);
            Draw.reset();
        }

        private Block nextEvolutionBlock() {
            if (block == RBlocks.tole) return RBlocks.bloom;
            if (block == RBlocks.bloom) return RBlocks.pore;
            return null;
        }

        private float evolutionSpacing(Block next) {
            return next == RBlocks.pore ? 440f : 120f;
        }

        private void tryEvolve() {
            if ((Vars.net != null && Vars.net.client()) || tile == null || Vars.world == null) return;
            Block next = nextEvolutionBlock();
            if (next == null) return;

            if (Units.closestBuilding(team, x, y, evolutionSpacing(next),
                    b -> b != this && b instanceof CausticTurretBuild && b.block == next) != null) {
                return;
            }

            int nextSize = next.size;
            int offset = -(nextSize - 1) / 2;
            for (int dy = 0; dy < nextSize; dy++) {
                for (int dx = 0; dx < nextSize; dx++) {
                    Tile t = Vars.world.tile(tile.x + offset + dx, tile.y + offset + dy);
                    if (t == null) return;
                    if (t.build == this) continue;
                    if (!isClearForReplacement(t)) return;
                }
            }

            setNeoplasmBlock(tile, next, team, rotation);
            Fx.neoplasiaSmoke.at(x, y);
        }

        @Override
        public void updateBeat() {
            growCord(pipe);
            beat++;
            shoot = target != null && bulletType != null;
            if (shoot && beat >= Math.max(1, perBeat)) {
                beat = 0;
                if (bulletType.smokeEffect != null) {
                    bulletType.smokeEffect.at(this.x + Mathf.random(1), this.y + Mathf.random(1));
                } else {
                    Fx.neoplasiaSmoke.at(this.x + Mathf.random(1), this.y + Mathf.random(1));
                }
                if (bulletType.shootEffect != null) {
                    bulletType.shootEffect.at(this.x + Mathf.random(1), this.y + Mathf.random(1));
                }

                float targetAngle = angleTo(target);
                int count = Math.max(1, bulletCount);
                if (count > 1) {
                    float centerOffset = (count - 1) * 0.5f;
                    for (int i = 0; i < count; i++) {
                        float angle = targetAngle + (i - centerOffset) * bulletAnglePer;
                        bulletType.create(this, x, y, angle);
                    }
                } else {
                    bulletType.create(this, x, y, targetAngle);
                }
            }

            if (grown && matureTime >= evolveTime && tile != null && NeoplasmCordNetwork.isConnected(team, tile)) {
                matureTime = 0f;
                tryEvolve();
            }
            super.updateBeat();
        }

        @Override
        public void update() {
            targetTimer += delta();
            if (target == null || !target.isValid() || !within(target, range) || targetTimer >= 6f) {
                targetTimer = 0f;
                Unit enemyUnit = Units.closestEnemy(team, x, y, range, u -> u.type.killable && u.type.hittable);
                target = enemyUnit != null ? enemyUnit : Units.findEnemyTile(team, x, y, range, Building::isValid);
            }

            if (grown && tile != null && NeoplasmCordNetwork.isConnected(team, tile)) {
                matureTime += delta();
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
            write.f(matureTime);
        }

        @Override
        public void read(Reads read, byte revision) {
            super.read(read, revision);
            if (revision >= 1) {
                matureTime = read.f();
            }
        }
    }
}
