package classicMod.library.ai;

import arc.math.*;
import arc.math.geom.*;
import arc.util.*;
import mindustry.Vars;
import mindustry.entities.Predict;
import mindustry.entities.Units;
import mindustry.entities.units.AIController;
import mindustry.gen.*;
import mindustry.world.blocks.defense.turrets.Turret;

/**
 * Predictive homing AI for Pore Missiles: leads moving targets via Predict.intercept,
 * locks onto enemy turrets and units, and detonates reliably on contact with host authority.
 */
public class MissileTargetAI extends AIController {

    float targetRot;
    public boolean canCollideAir = true, canCollideGround = true;
    float timeDelta = 0f;

    protected void targetClosest() {
        float searchRange = Math.max(unit.range(), unit.type().range);
        if (searchRange <= 0f) searchRange = 460f;

        // Prioritize enemy turrets first, then closest hostile unit/structure.
        Building turret = Units.findEnemyTile(unit.team(), unit.x(), unit.y(), searchRange,
                b -> b.isValid() && b instanceof Turret.TurretBuild);
        if (turret != null) {
            target = turret;
            return;
        }

        Teamc newTarget = Units.closestTarget(unit.team(), unit.x(), unit.y(), searchRange,
                u -> (unit.type().targetAir && u.isFlying()) || (unit.type().targetGround && !u.isFlying()));
        if (newTarget != null) {
            target = newTarget;
        }
    }

    @Override
    public void updateUnit() {
        if (target == null || !target.isAdded() || retarget()) {
            targetClosest();
        }
        super.updateUnit();
    }

    float angleTo(Position other, Position self) {
        return Angles.angle(self.getX(), self.getY(), other.getX(), other.getY());
    }

    @Override
    public void updateVisuals() {
        if (this.unit.isFlying()) {
            this.unit.wobble();
            this.unit.lookAt(targetRot);
        }
    }

    @Override
    public void updateMovement() {
        unloadPayloads();
        float time = (unit instanceof TimedKillc t) ? t.time() : 1000000f;
        timeDelta += Time.delta;
        targetRot = unit.rotation;
        if (timeDelta >= unit.type.homingDelay && target != null) {
            if (target instanceof Unit) {
                Vec2 pred = Predict.intercept(unit, target, Math.max(unit.speed(), 1f));
                targetRot = Angles.angle(unit.x, unit.y, pred.x, pred.y);
            } else {
                targetRot = angleTo(target, unit);
            }
        }

        float accelFrac = unit.type.missileAccelTime <= 0f ? 1f : Mathf.pow(Math.min(time / unit.type.missileAccelTime, 1f), 2f);
        unit.moveAt(vec.trns(unit.rotation, accelFrac * unit.speed()));

        if (Vars.net.client()) return;

        if (target instanceof Unit targetUnit && targetUnit.isValid()) {
            float hitRad = targetUnit.hitSize * 0.5f + unit.hitSize * 0.5f + 5f;
            if (((canCollideAir && targetUnit.isFlying()) || (canCollideGround && !targetUnit.isFlying()))
                    && unit.within(targetUnit, hitRad)) {
                unit.kill();
                return;
            }
        }

        Unit impact = Units.closestEnemy(unit.team(), unit.x(), unit.y(), unit.hitSize + 8f,
                u -> u.isValid() && ((canCollideAir && u.isFlying()) || (canCollideGround && !u.isFlying())));
        if (impact != null) {
            unit.kill();
            return;
        }

        Building build = unit.buildOn();
        if (build != null && build.team != unit.team && (build == target || !build.block.underBullets)) {
            unit.kill();
        }
    }

    @Override
    public boolean retarget() {
        return timer.get(0, 6f);
    }
}
