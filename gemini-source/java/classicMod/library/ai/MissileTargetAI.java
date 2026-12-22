/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.math.Angles
 *  arc.math.Mathf
 *  arc.math.geom.Position
 *  arc.math.geom.Vec2
 *  arc.util.Time
 *  mindustry.Vars
 *  mindustry.entities.Predict
 *  mindustry.entities.Units
 *  mindustry.entities.units.AIController
 *  mindustry.game.Team
 *  mindustry.gen.Building
 *  mindustry.gen.Teamc
 *  mindustry.gen.TimedKillc
 *  mindustry.gen.Unit
 *  mindustry.world.blocks.defense.turrets.Turret$TurretBuild
 */
package classicMod.library.ai;

import arc.math.Angles;
import arc.math.Mathf;
import arc.math.geom.Position;
import arc.math.geom.Vec2;
import arc.util.Time;
import mindustry.Vars;
import mindustry.entities.Predict;
import mindustry.entities.Units;
import mindustry.entities.units.AIController;
import mindustry.game.Team;
import mindustry.gen.Building;
import mindustry.gen.Teamc;
import mindustry.gen.TimedKillc;
import mindustry.gen.Unit;
import mindustry.world.blocks.defense.turrets.Turret;

public class MissileTargetAI
extends AIController {
    float targetRot;
    public boolean canCollideAir = true;
    public boolean canCollideGround = true;
    float timeDelta = 0.0f;

    protected void targetClosest() {
        Building turret;
        float searchRange = Math.max(this.unit.range(), this.unit.type().range);
        if (searchRange <= 0.0f) {
            searchRange = 460.0f;
        }
        if ((turret = Units.findEnemyTile((Team)this.unit.team(), (float)this.unit.x(), (float)this.unit.y(), (float)searchRange, b -> b.isValid() && b instanceof Turret.TurretBuild)) != null) {
            this.target = turret;
            return;
        }
        Teamc newTarget = Units.closestTarget((Team)this.unit.team(), (float)this.unit.x(), (float)this.unit.y(), (float)searchRange, u -> this.unit.type().targetAir && u.isFlying() || this.unit.type().targetGround && !u.isFlying());
        if (newTarget != null) {
            this.target = newTarget;
        }
    }

    public void updateUnit() {
        if (this.target == null || !this.target.isAdded() || this.retarget()) {
            this.targetClosest();
        }
        super.updateUnit();
    }

    float angleTo(Position other, Position self) {
        return Angles.angle((float)self.getX(), (float)self.getY(), (float)other.getX(), (float)other.getY());
    }

    public void updateVisuals() {
        if (this.unit.isFlying()) {
            this.unit.wobble();
            this.unit.lookAt(this.targetRot);
        }
    }

    public void updateMovement() {
        Unit impact;
        Unit targetUnit;
        float f;
        this.unloadPayloads();
        Unit unit = this.unit;
        if (unit instanceof TimedKillc) {
            TimedKillc t = (TimedKillc)unit;
            f = t.time();
        } else {
            f = 1000000.0f;
        }
        float time = f;
        this.timeDelta += Time.delta;
        this.targetRot = this.unit.rotation;
        if (this.timeDelta >= this.unit.type.homingDelay && this.target != null) {
            if (this.target instanceof Unit) {
                Vec2 pred = Predict.intercept((Position)this.unit, (Position)this.target, (float)Math.max(this.unit.speed(), 1.0f));
                this.targetRot = Angles.angle((float)this.unit.x, (float)this.unit.y, (float)pred.x, (float)pred.y);
            } else {
                this.targetRot = this.angleTo((Position)this.target, (Position)this.unit);
            }
        }
        float accelFrac = this.unit.type.missileAccelTime <= 0.0f ? 1.0f : Mathf.pow((float)Math.min(time / this.unit.type.missileAccelTime, 1.0f), (float)2.0f);
        this.unit.moveAt(vec.trns(this.unit.rotation, accelFrac * this.unit.speed()));
        if (Vars.net.client()) {
            return;
        }
        Teamc teamc = this.target;
        if (teamc instanceof Unit && (targetUnit = (Unit)teamc).isValid()) {
            float hitRad = targetUnit.hitSize * 0.5f + this.unit.hitSize * 0.5f + 5.0f;
            if ((this.canCollideAir && targetUnit.isFlying() || this.canCollideGround && !targetUnit.isFlying()) && this.unit.within((Position)targetUnit, hitRad)) {
                this.unit.kill();
                return;
            }
        }
        if ((impact = Units.closestEnemy((Team)this.unit.team(), (float)this.unit.x(), (float)this.unit.y(), (float)(this.unit.hitSize + 8.0f), u -> u.isValid() && (this.canCollideAir && u.isFlying() || this.canCollideGround && !u.isFlying()))) != null) {
            this.unit.kill();
            return;
        }
        Building build = this.unit.buildOn();
        if (!(build == null || build.team == this.unit.team || build != this.target && build.block.underBullets)) {
            this.unit.kill();
        }
    }

    public boolean retarget() {
        return this.timer.get(0, 6.0f);
    }
}

