/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.math.Angles
 *  arc.math.Mathf
 *  arc.math.geom.Position
 *  arc.util.Time
 *  mindustry.Vars
 *  mindustry.entities.Units
 *  mindustry.game.Team
 *  mindustry.gen.Groups
 *  mindustry.gen.Teamc
 *  mindustry.gen.Unit
 *  mindustry.world.meta.BlockFlag
 */
package classicMod.library.ai;

import arc.math.Angles;
import arc.math.Mathf;
import arc.math.geom.Position;
import arc.util.Time;
import classicMod.content.NeoplasmSettings;
import classicMod.content.RUnitTypes;
import classicMod.library.ai.NeoplasmAIController;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import mindustry.Vars;
import mindustry.entities.Units;
import mindustry.game.Team;
import mindustry.gen.Groups;
import mindustry.gen.Teamc;
import mindustry.gen.Unit;
import mindustry.world.meta.BlockFlag;

public class NeoplasmFlyingAI
extends NeoplasmAIController {
    public void updateMovement() {
        boolean isSupportDrone;
        this.unloadPayloads();
        if (this.tryRetreatToSanctuary()) {
            this.faceMovement();
            return;
        }
        boolean bl = isSupportDrone = this.unit.type == RUnitTypes.leech || this.unit.type != null && "restored-mind-ferro-drone".equals(this.unit.type.name);
        if (isSupportDrone && !this.shouldRallyAtFront() && this.updateMedicMovement()) {
            return;
        }
        int role = this.getUnitRole();
        if (this.target != null && this.unit.hasWeapons()) {
            if (this.shouldRallyAtFront()) {
                if (!this.unit.within(NeoplasmFlyingAI.rallyTmp.x, NeoplasmFlyingAI.rallyTmp.y, 56.0f)) {
                    this.routeAirTo(NeoplasmFlyingAI.rallyTmp.x, NeoplasmFlyingAI.rallyTmp.y);
                } else {
                    vec.set(NeoplasmFlyingAI.rallyTmp.x, NeoplasmFlyingAI.rallyTmp.y).sub((Position)this.unit).rotate(90.0f * (float)this.ensureStrafeSign()).setLength(this.unit.speed() * 0.55f);
                    this.unit.movePref(vec);
                }
                this.faceMovement();
            } else if (this.unit.type.circleTarget) {
                this.circleAttack(115.0f);
            } else if (role == 5) {
                float dist = this.unit.dst((Position)this.target);
                if (dist < 90.0f) {
                    float awayX = this.unit.x + (this.unit.x - this.target.getX());
                    float awayY = this.unit.y + (this.unit.y - this.target.getY());
                    this.routeAirTo(awayX, awayY);
                } else if (dist <= 138.0f) {
                    this.performThreatAwareAirStrafe(0.85f);
                } else {
                    this.routeAir();
                }
                this.unit.lookAt((Position)this.target);
            } else {
                float holdDist = Math.max(this.unit.type.range * 0.72f, 56.0f);
                if ((role == 2 || role == 1) && this.unit.within((Position)this.target, holdDist * 0.52f)) {
                    float backX = this.unit.x + (this.unit.x - this.target.getX());
                    float backY = this.unit.y + (this.unit.y - this.target.getY());
                    this.routeAirTo(backX, backY);
                } else if (this.unit.within((Position)this.target, holdDist)) {
                    this.performThreatAwareAirStrafe(0.8f);
                } else {
                    this.routeAir();
                }
                this.unit.lookAt((Position)this.target);
            }
        }
        if (this.target == null) {
            if (Vars.state.rules.waves && this.unit.team == Vars.state.rules.defaultTeam) {
                this.moveTo((Position)this.getClosestSpawner(), Vars.state.rules.dropZoneRadius + 130.0f);
            } else {
                NeoplasmColonyManager.ColonyState colSt = NeoplasmColonyManager.get(this.unit.team);
                if (colSt != null && colSt.sanctX >= 0.0f) {
                    float ang = Time.time * 0.015f + (float)(this.unit.id % 8);
                    this.routeAirTo(colSt.sanctX + Mathf.cos((float)ang) * 90.0f, colSt.sanctY + Mathf.sin((float)ang) * 90.0f);
                    this.faceMovement();
                }
            }
        }
    }

    private boolean updateMedicMovement() {
        float destY;
        Unit anchor;
        Unit bestInjured = null;
        float bestInjScore = Float.MAX_VALUE;
        Unit bestEscort = null;
        float bestEscortDist = Float.MAX_VALUE;
        for (Unit a : Groups.unit) {
            float sc;
            if (a == null || a == this.unit || !a.isValid() || a.team != this.unit.team || a.type == RUnitTypes.blob || a.type.weapons.size == 0) continue;
            float d = this.unit.dst((Position)a);
            if (d <= 360.0f && a.health < a.maxHealth * 0.9f && (sc = d - a.maxHealth * 0.035f) < bestInjScore) {
                bestInjScore = sc;
                bestInjured = a;
            }
            if (bestInjured != null || !(d <= 480.0f) || !(a.maxHealth >= 400.0f) || !(d < bestEscortDist)) continue;
            bestEscortDist = d;
            bestEscort = a;
        }
        Unit unit = anchor = bestInjured != null ? bestInjured : bestEscort;
        if (anchor == null) {
            return false;
        }
        NeoplasmColonyManager.ColonyState state = NeoplasmColonyManager.get(this.unit.team);
        float safeAng = state != null && state.sanctX >= 0.0f && !anchor.within(state.sanctX, state.sanctY, 24.0f) ? anchor.angleTo(state.sanctX, state.sanctY) : anchor.rotation + 180.0f;
        float destX = anchor.x + Angles.trnsx((float)safeAng, (float)44.0f);
        if (!this.unit.within(destX, destY = anchor.y + Angles.trnsy((float)safeAng, (float)44.0f), 28.0f)) {
            this.routeAirTo(destX, destY);
        } else {
            vec.set(anchor).sub((Position)this.unit).rotate(90.0f * (float)this.ensureStrafeSign()).setLength(this.unit.speed() * 0.55f);
            this.unit.movePref(vec);
        }
        if (this.target != null && this.unit.within((Position)this.target, this.unit.type.range)) {
            this.unit.lookAt((Position)this.target);
        } else {
            this.faceMovement();
        }
        return true;
    }

    private void performThreatAwareAirStrafe(float speedMult) {
        if (this.target == null) {
            return;
        }
        float baseAng = this.unit.angleTo((Position)this.target);
        int sign = this.ensureStrafeSign();
        float ang1 = baseAng + 90.0f * (float)sign;
        float ang2 = baseAng - 90.0f * (float)sign;
        if (NeoplasmSettings.globalDeathAvoidance) {
            float t1 = this.sampleAirThreatAt(this.unit.x + Angles.trnsx((float)ang1, (float)36.0f), this.unit.y + Angles.trnsy((float)ang1, (float)36.0f));
            float t2 = this.sampleAirThreatAt(this.unit.x + Angles.trnsx((float)ang2, (float)36.0f), this.unit.y + Angles.trnsy((float)ang2, (float)36.0f));
            if (t2 + 0.6f < t1) {
                this.strafeSign = -sign;
                ang1 = ang2;
            }
        }
        this.unit.movePref(vec.trns(ang1, this.unit.speed() * speedMult));
    }

    public void circleAttack(float circleLength) {
        vec.set((Position)this.target).sub((Position)this.unit);
        float ang = this.unit.angleTo((Position)this.target);
        float diff = Angles.angleDist((float)ang, (float)this.unit.rotation());
        if (diff > 70.0f && vec.len() < circleLength) {
            float rightT;
            float leftT;
            float exitAng = this.unit.vel().angle();
            float worldW = Vars.world.unitWidth();
            float worldH = Vars.world.unitHeight();
            if (this.unit.x < 48.0f || this.unit.y < 48.0f || this.unit.x > worldW - 48.0f || this.unit.y > worldH - 48.0f) {
                exitAng = Angles.moveToward((float)exitAng, (float)this.unit.angleTo(worldW * 0.5f, worldH * 0.5f), (float)8.0f);
            } else if (NeoplasmSettings.globalDeathAvoidance && Math.abs((leftT = this.sampleAirThreatAt(this.unit.x + Angles.trnsx((float)(exitAng + 35.0f), (float)52.0f), this.unit.y + Angles.trnsy((float)(exitAng + 35.0f), (float)52.0f))) - (rightT = this.sampleAirThreatAt(this.unit.x + Angles.trnsx((float)(exitAng - 35.0f), (float)52.0f), this.unit.y + Angles.trnsy((float)(exitAng - 35.0f), (float)52.0f)))) > 0.4f) {
                exitAng += leftT < rightT ? 6.0f : -6.0f;
            }
            vec.setAngle(exitAng);
            vec.setLength(this.unit.speed());
            this.unit.movePref(vec);
        } else if (vec.len() > circleLength * 1.4f) {
            this.routeAir();
        } else {
            vec.setAngle(Angles.moveToward((float)this.unit.vel().angle(), (float)vec.angle(), (float)6.0f));
            vec.setLength(this.unit.speed());
            this.unit.movePref(vec);
        }
    }

    public Teamc findTarget(float x, float y, float range, boolean air, boolean ground) {
        Teamc near;
        Teamc result = this.findMainTarget(x, y, range, air, ground);
        if (this.checkTarget(result, x, y, range) && (near = this.target(x, y, range, air, ground)) != null) {
            return near;
        }
        return result != null ? result : Units.closestTarget((Team)this.unit.team, (float)x, (float)y, (float)600.0f, u -> u.isValid() && u.checkTarget(air, ground), t -> ground && t.isValid());
    }

    public Teamc findMainTarget(float x, float y, float range, boolean air, boolean ground) {
        Teamc preyUnit;
        if (this.getUnitRole() == 5 && (preyUnit = Units.closestTarget((Team)this.unit.team, (float)x, (float)y, (float)360.0f, u -> u.isValid() && u.checkTarget(air, ground), t -> false)) != null) {
            return preyUnit;
        }
        Teamc core = this.targetFlag(x, y, BlockFlag.core, true);
        if (core != null && Mathf.within((float)x, (float)y, (float)core.getX(), (float)core.getY(), (float)range)) {
            return core;
        }
        for (BlockFlag flag : this.unit.type.targetFlags) {
            Teamc result;
            if (!(flag == null ? (result = this.target(x, y, range, air, ground)) != null : ground && (result = this.targetFlag(x, y, flag, true)) != null)) continue;
            return result;
        }
        return core;
    }
}

