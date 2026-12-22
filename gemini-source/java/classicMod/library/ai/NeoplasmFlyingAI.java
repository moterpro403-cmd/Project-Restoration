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
 *  mindustry.world.Tile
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
import mindustry.world.Tile;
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
                this.orbitPointSmooth(NeoplasmFlyingAI.rallyTmp.x, NeoplasmFlyingAI.rallyTmp.y, 52.0f, 0.52f);
                this.faceMovement();
            } else if (this.unit.type.circleTarget) {
                this.circleAttack(Math.max(this.unit.type.circleTargetRadius, 115.0f));
                this.faceMovement();
            } else if (role == 5) {
                boolean isHacker = this.unit.type != null && "restored-mind-ferro-hacker".equals(this.unit.type.name);
                float idealDist = isHacker ? 94.0f : 114.0f;
                this.engageAirTargetSmooth(this.target, idealDist, 0.72f);
                this.orientAirInCombat(this.target);
            } else if (role == 1) {
                float idealDist = Math.max(this.unit.type.range * 0.76f, 88.0f);
                this.engageAirTargetSmooth(this.target, idealDist, 0.44f);
                this.orientAirInCombat(this.target);
            } else if (role == 2) {
                float idealDist = Math.max(this.unit.type.range * 0.78f, 82.0f);
                this.engageAirTargetSmooth(this.target, idealDist, 0.5f);
                this.orientAirInCombat(this.target);
            } else {
                float idealDist = Math.max(this.unit.type.range * 0.72f, 64.0f);
                float orbitSpd = this.unit.maxHealth >= 3000.0f ? 0.52f : 0.74f;
                this.engageAirTargetSmooth(this.target, idealDist, orbitSpd);
                this.orientAirInCombat(this.target);
            }
        }
        if (this.target == null) {
            if (Vars.state.rules.waves && this.unit.team == Vars.state.rules.defaultTeam) {
                Tile spawner = this.getClosestSpawner();
                if (spawner != null) {
                    this.orbitPointSmooth(spawner.worldx(), spawner.worldy(), Vars.state.rules.dropZoneRadius + 130.0f, 0.5f);
                    this.faceMovement();
                }
            } else {
                NeoplasmColonyManager.ColonyState colSt = NeoplasmColonyManager.get(this.unit.team);
                if (colSt != null && colSt.sanctX >= 0.0f) {
                    float orbitR = 68.0f + (float)(this.unit.id % 5) * 16.0f;
                    this.orbitPointSmooth(colSt.sanctX, colSt.sanctY, orbitR, 0.48f);
                    this.faceMovement();
                }
            }
        }
    }

    private void orientAirInCombat(Teamc tgt) {
        if (tgt != null && !this.unit.type.circleTarget && this.unit.type.faceTarget && this.unit.within((Position)tgt, Math.max(this.unit.range() * 1.15f, 96.0f))) {
            this.faceTarget();
        } else {
            this.faceMovement();
        }
    }

    private void engageAirTargetSmooth(Teamc tgt, float idealDist, float orbitSpeedMult) {
        float vy;
        float dist;
        this.strafeFlipCd = Math.max(0.0f, this.strafeFlipCd - Time.delta);
        int sign = this.ensureStrafeSign();
        if (this.smoothOrbitSign == 0.0f) {
            this.smoothOrbitSign = sign;
        }
        if ((dist = this.unit.dst((Position)tgt)) > idealDist * 1.48f) {
            this.routeAir();
            return;
        }
        this.smoothAvoidOffset = Mathf.lerpDelta((float)this.smoothAvoidOffset, (float)0.0f, (float)0.08f);
        float toTgt = this.unit.angleTo((Position)tgt);
        if (NeoplasmSettings.globalDeathAvoidance && this.strafeFlipCd <= 0.0f) {
            float ang1 = toTgt + 90.0f * (float)sign;
            float ang2 = toTgt - 90.0f * (float)sign;
            float t1 = this.sampleAirThreatAt(this.unit.x + Angles.trnsx((float)ang1, (float)44.0f), this.unit.y + Angles.trnsy((float)ang1, (float)44.0f));
            float t2 = this.sampleAirThreatAt(this.unit.x + Angles.trnsx((float)ang2, (float)44.0f), this.unit.y + Angles.trnsy((float)ang2, (float)44.0f));
            if (t2 + 1.5f < t1) {
                this.strafeSign = -sign;
                this.strafeFlipCd = 210.0f;
            }
        }
        this.smoothOrbitSign = Mathf.lerpDelta((float)this.smoothOrbitSign, (float)this.strafeSign, (float)0.055f);
        float band = Math.max(36.0f, idealDist * 0.48f);
        float radial = Mathf.clamp((float)((dist - idealDist) / band), (float)-0.78f, (float)1.0f);
        float tangent = (1.0f - Math.abs(radial) * 0.62f) * orbitSpeedMult;
        float vx = Angles.trnsx((float)toTgt, (float)radial) + Angles.trnsx((float)(toTgt + 90.0f), (float)(tangent * this.smoothOrbitSign));
        float mag = Mathf.len((float)vx, (float)(vy = Angles.trnsy((float)toTgt, (float)radial) + Angles.trnsy((float)(toTgt + 90.0f), (float)(tangent * this.smoothOrbitSign))));
        if (mag > 0.001f) {
            float desiredAng = Angles.angle((float)vx, (float)vy);
            float effMult = Mathf.lerp((float)orbitSpeedMult, (float)1.0f, (float)Math.max(0.0f, radial));
            this.steerAirHeading(desiredAng, this.unit.speed() * Math.min(1.0f, effMult * Mathf.clamp((float)mag, (float)0.3f, (float)1.0f)));
        }
    }

    private void orbitPointSmooth(float cx, float cy, float radius, float speedMult) {
        float vy;
        int sign = this.ensureStrafeSign();
        if (this.smoothOrbitSign == 0.0f) {
            this.smoothOrbitSign = sign;
        }
        this.smoothOrbitSign = Mathf.lerpDelta((float)this.smoothOrbitSign, (float)sign, (float)0.05f);
        float dist = this.unit.dst(cx, cy);
        if (dist > radius * 1.65f) {
            this.routeAirTo(cx, cy, 0.0f, Math.min(1.0f, speedMult + 0.3f));
            return;
        }
        this.smoothAvoidOffset = Mathf.lerpDelta((float)this.smoothAvoidOffset, (float)0.0f, (float)0.08f);
        float toCenter = this.unit.angleTo(cx, cy);
        float band = Math.max(32.0f, radius * 0.55f);
        float radial = Mathf.clamp((float)((dist - radius) / band), (float)-0.7f, (float)1.0f);
        float tangent = 1.0f - Math.abs(radial) * 0.55f;
        float vx = Angles.trnsx((float)toCenter, (float)radial) + Angles.trnsx((float)(toCenter + 90.0f), (float)(tangent * this.smoothOrbitSign));
        if (vx * vx + (vy = Angles.trnsy((float)toCenter, (float)radial) + Angles.trnsy((float)(toCenter + 90.0f), (float)(tangent * this.smoothOrbitSign))) * vy > 1.0E-4f) {
            float effMult = Mathf.lerp((float)speedMult, (float)Math.min(1.0f, speedMult + 0.3f), (float)Math.max(0.0f, radial));
            this.steerAirHeading(Angles.angle((float)vx, (float)vy), this.unit.speed() * effMult);
        }
    }

    private boolean updateMedicMovement() {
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
        float destY = anchor.y + Angles.trnsy((float)safeAng, (float)44.0f);
        this.routeAirTo(destX, destY, 44.0f, 0.92f);
        this.orientAirInCombat(this.target);
        return true;
    }

    public void circleAttack(float circleLength) {
        if (this.target == null) {
            return;
        }
        vec.set((Position)this.target).sub((Position)this.unit);
        float dist = vec.len();
        float toTgt = this.unit.angleTo((Position)this.target);
        float curAng = this.unit.vel().len2() > 0.04f ? this.unit.vel().angle() : this.unit.rotation();
        float diff = Angles.angleDist((float)toTgt, (float)curAng);
        float turnRate = 4.2f * Time.delta;
        if (diff > 70.0f && dist < circleLength) {
            float rightT;
            float leftT;
            float exitAng = curAng;
            float worldW = Vars.world.unitWidth();
            float worldH = Vars.world.unitHeight();
            if (this.unit.x < 56.0f || this.unit.y < 56.0f || this.unit.x > worldW - 56.0f || this.unit.y > worldH - 56.0f) {
                exitAng = Angles.moveToward((float)exitAng, (float)this.unit.angleTo(worldW * 0.5f, worldH * 0.5f), (float)(turnRate * 1.3f));
            } else if (NeoplasmSettings.globalDeathAvoidance && Math.abs((leftT = this.sampleAirThreatAt(this.unit.x + Angles.trnsx((float)(exitAng + 35.0f), (float)52.0f), this.unit.y + Angles.trnsy((float)(exitAng + 35.0f), (float)52.0f))) - (rightT = this.sampleAirThreatAt(this.unit.x + Angles.trnsx((float)(exitAng - 35.0f), (float)52.0f), this.unit.y + Angles.trnsy((float)(exitAng - 35.0f), (float)52.0f)))) > 0.6f) {
                exitAng += (leftT < rightT ? 2.6f : -2.6f) * Time.delta;
            }
            this.smoothAirAngle = exitAng;
            this.hasSmoothAirAngle = true;
            this.unit.movePref(vec.trns(exitAng, this.unit.speed()));
        } else if (dist > circleLength * 1.45f) {
            this.routeAir();
        } else {
            float nextAng;
            this.smoothAirAngle = nextAng = Angles.moveToward((float)curAng, (float)toTgt, (float)turnRate);
            this.hasSmoothAirAngle = true;
            this.unit.movePref(vec.trns(nextAng, this.unit.speed()));
        }
    }

    public Teamc findTarget(float x, float y, float range, boolean air, boolean ground) {
        Teamc near;
        Teamc result = this.findMainTarget(x, y, range, air, ground);
        if (this.checkTarget(result, x, y, range) && (near = this.target(x, y, range, air, ground)) != null) {
            return near;
        }
        return result != null ? result : Units.closestTarget((Team)this.unit.team, (float)x, (float)y, (float)this.fullMapRange(), u -> u.isValid() && u.checkTarget(air, ground), t -> ground && t.isValid());
    }

    public Teamc findMainTarget(float x, float y, float range, boolean air, boolean ground) {
        Teamc midThreat;
        Teamc preyUnit;
        if (this.getUnitRole() == 5 && (preyUnit = Units.closestTarget((Team)this.unit.team, (float)x, (float)y, (float)360.0f, u -> u.isValid() && u.checkTarget(air, ground), t -> false)) != null) {
            return preyUnit;
        }
        Teamc immediate = this.target(x, y, Math.max(range, 160.0f), air, ground);
        if (immediate != null) {
            return immediate;
        }
        Teamc core = this.targetFlag(x, y, BlockFlag.core, true);
        if (core != null && Mathf.within((float)x, (float)y, (float)core.getX(), (float)core.getY(), (float)range)) {
            return core;
        }
        if (this.unit.type != null && this.unit.type.targetFlags != null) {
            for (BlockFlag flag : this.unit.type.targetFlags) {
                Teamc result;
                if (!(flag == null ? (result = this.target(x, y, range, air, ground)) != null : ground && (result = this.targetFlag(x, y, flag, true)) != null)) continue;
                return result;
            }
        }
        if ((midThreat = Units.closestTarget((Team)this.unit.team, (float)x, (float)y, (float)Math.max(range * 1.6f, 360.0f), u -> u.isValid() && u.checkTarget(air, ground), t -> ground && t.isValid())) != null) {
            return midThreat;
        }
        if (core != null) {
            return core;
        }
        if (ground) {
            for (BlockFlag f : new BlockFlag[]{BlockFlag.turret, BlockFlag.factory, BlockFlag.reactor, BlockFlag.generator}) {
                Teamc fb = this.targetFlag(x, y, f, true);
                if (fb == null) continue;
                return fb;
            }
        }
        return Units.closestTarget((Team)this.unit.team, (float)x, (float)y, (float)this.fullMapRange(), u -> u.isValid() && u.checkTarget(air, ground), t -> ground && t.isValid());
    }
}

