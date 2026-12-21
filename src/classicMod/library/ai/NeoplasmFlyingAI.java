package classicMod.library.ai;

import arc.math.*;
import arc.util.*;
import classicMod.content.NeoplasmSettings;
import classicMod.content.RUnitTypes;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import mindustry.entities.Units;
import mindustry.gen.*;
import mindustry.world.meta.*;

import static mindustry.Vars.*;

/**
 * Threat-aware aerial combat AI for Rift Squid, Kalyx, Blight Wasp, Spore Infector,
 * Spore Matriarch, Bio-Leech Medic, Pallium, and Infested Erekir air units.
 */
public class NeoplasmFlyingAI extends NeoplasmAIController {

    @Override
    public void updateMovement() {
        unloadPayloads();

        if (tryRetreatToSanctuary()) {
            faceMovement();
            return;
        }

        boolean isSupportDrone = unit.type == RUnitTypes.leech
                || (unit.type != null && "restored-mind-ferro-drone".equals(unit.type.name));
        if (isSupportDrone && !shouldRallyAtFront()) {
            if (updateMedicMovement()) {
                return;
            }
        }

        int role = getUnitRole();
        if (target != null && unit.hasWeapons()) {
            if (shouldRallyAtFront()) {
                orbitPointSmooth(rallyTmp.x, rallyTmp.y, 52f, 0.52f);
                faceMovement();
            } else if (unit.type.circleTarget) {
                circleAttack(Math.max(unit.type.circleTargetRadius, 115f));
                faceMovement();
            } else if (role == ROLE_INFECTOR) {
                boolean isHacker = unit.type != null && "restored-mind-ferro-hacker".equals(unit.type.name);
                float idealDist = isHacker ? 94f : 114f;
                engageAirTargetSmooth(target, idealDist, 0.72f);
                orientAirInCombat(target);
            } else if (role == ROLE_SPEARHEAD) {
                float idealDist = Math.max(unit.type.range * 0.76f, 88f);
                engageAirTargetSmooth(target, idealDist, 0.44f);
                orientAirInCombat(target);
            } else if (role == ROLE_ARTILLERY) {
                float idealDist = Math.max(unit.type.range * 0.78f, 82f);
                engageAirTargetSmooth(target, idealDist, 0.50f);
                orientAirInCombat(target);
            } else {
                float idealDist = Math.max(unit.type.range * 0.72f, 64f);
                float orbitSpd = (unit.maxHealth >= 3000f) ? 0.52f : 0.74f;
                engageAirTargetSmooth(target, idealDist, orbitSpd);
                orientAirInCombat(target);
            }
        }

        if (target == null) {
            if (state.rules.waves && unit.team == state.rules.defaultTeam) {
                var spawner = getClosestSpawner();
                if (spawner != null) {
                    orbitPointSmooth(spawner.worldx(), spawner.worldy(), state.rules.dropZoneRadius + 130f, 0.50f);
                    faceMovement();
                }
            } else {
                NeoplasmColonyManager.ColonyState colSt = NeoplasmColonyManager.get(unit.team);
                if (colSt != null && colSt.sanctX >= 0f) {
                    float orbitR = 68f + (unit.id % 5) * 16f;
                    orbitPointSmooth(colSt.sanctX, colSt.sanctY, orbitR, 0.48f);
                    faceMovement();
                }
            }
        }
    }

    /** Naturally points nose along flight velocity while cruising/flanking, and aims smoothly at target once in weapon range. */
    private void orientAirInCombat(Teamc tgt) {
        if (tgt != null && !unit.type.circleTarget && unit.type.faceTarget && unit.within(tgt, Math.max(unit.range() * 1.15f, 96f))) {
            faceTarget();
        } else {
            faceMovement();
        }
    }

    /**
     * Continuous radial-spring + tangential orbit engagement: smoothly transitions from long-range
     * banked approach into a steady orbital standoff with zero 90°/180° threshold snaps.
     */
    private void engageAirTargetSmooth(Teamc tgt, float idealDist, float orbitSpeedMult) {
        strafeFlipCd = Math.max(0f, strafeFlipCd - Time.delta);
        int sign = ensureStrafeSign();
        if (smoothOrbitSign == 0f) smoothOrbitSign = sign;

        float dist = unit.dst(tgt);
        if (dist > idealDist * 1.48f) {
            routeAir();
            return;
        }

        // Smoothly bleed off cruise threat offset once inside active orbital engagement
        smoothAvoidOffset = Mathf.lerpDelta(smoothAvoidOffset, 0f, 0.08f);

        float toTgt = unit.angleTo(tgt);
        if (NeoplasmSettings.globalDeathAvoidance && strafeFlipCd <= 0f) {
            float ang1 = toTgt + 90f * sign;
            float ang2 = toTgt - 90f * sign;
            float t1 = sampleAirThreatAt(unit.x + Angles.trnsx(ang1, 44f), unit.y + Angles.trnsy(ang1, 44f));
            float t2 = sampleAirThreatAt(unit.x + Angles.trnsx(ang2, 44f), unit.y + Angles.trnsy(ang2, 44f));
            if (t2 + 1.5f < t1) {
                strafeSign = -sign;
                strafeFlipCd = 210f; // 3.5s commitment prevents rapid back-and-forth jitter
            }
        }
        smoothOrbitSign = Mathf.lerpDelta(smoothOrbitSign, strafeSign, 0.055f);

        float band = Math.max(36f, idealDist * 0.48f);
        float radial = Mathf.clamp((dist - idealDist) / band, -0.78f, 1.0f);
        float tangent = (1.0f - Math.abs(radial) * 0.62f) * orbitSpeedMult;

        float vx = Angles.trnsx(toTgt, radial) + Angles.trnsx(toTgt + 90f, tangent * smoothOrbitSign);
        float vy = Angles.trnsy(toTgt, radial) + Angles.trnsy(toTgt + 90f, tangent * smoothOrbitSign);
        float mag = Mathf.len(vx, vy);
        if (mag > 0.001f) {
            float desiredAng = Angles.angle(vx, vy);
            float effMult = Mathf.lerp(orbitSpeedMult, 1.0f, Math.max(0f, radial));
            steerAirHeading(desiredAng, unit.speed() * Math.min(1.0f, effMult * Mathf.clamp(mag, 0.30f, 1.0f)));
        }
    }

    /** Continuous calm circular orbit around a sanctuary, rally point, or spawner with zero overshoot shaking. */
    private void orbitPointSmooth(float cx, float cy, float radius, float speedMult) {
        int sign = ensureStrafeSign();
        if (smoothOrbitSign == 0f) smoothOrbitSign = sign;
        smoothOrbitSign = Mathf.lerpDelta(smoothOrbitSign, sign, 0.05f);

        float dist = unit.dst(cx, cy);
        if (dist > radius * 1.65f) {
            routeAirTo(cx, cy, 0f, Math.min(1.0f, speedMult + 0.30f));
            return;
        }
        smoothAvoidOffset = Mathf.lerpDelta(smoothAvoidOffset, 0f, 0.08f);
        float toCenter = unit.angleTo(cx, cy);
        float band = Math.max(32f, radius * 0.55f);
        float radial = Mathf.clamp((dist - radius) / band, -0.70f, 1.0f);
        float tangent = 1.0f - Math.abs(radial) * 0.55f;

        float vx = Angles.trnsx(toCenter, radial) + Angles.trnsx(toCenter + 90f, tangent * smoothOrbitSign);
        float vy = Angles.trnsy(toCenter, radial) + Angles.trnsy(toCenter + 90f, tangent * smoothOrbitSign);
        if (vx * vx + vy * vy > 0.0001f) {
            float effMult = Mathf.lerp(speedMult, Math.min(1.0f, speedMult + 0.30f), Math.max(0f, radial));
            steerAirHeading(Angles.angle(vx, vy), unit.speed() * effMult);
        }
    }

    private boolean updateMedicMovement() {
        Unit bestInjured = null;
        float bestInjScore = Float.MAX_VALUE;
        Unit bestEscort = null;
        float bestEscortDist = Float.MAX_VALUE;

        for (Unit a : Groups.unit) {
            if (a == null || a == unit || !a.isValid() || a.team != unit.team) continue;
            if (a.type == RUnitTypes.blob || a.type.weapons.size == 0) continue;
            float d = unit.dst(a);
            if (d <= 360f && a.health < a.maxHealth * 0.90f) {
                float sc = d - a.maxHealth * 0.035f;
                if (sc < bestInjScore) {
                    bestInjScore = sc;
                    bestInjured = a;
                }
            }
            if (bestInjured == null && d <= 480f && a.maxHealth >= 400f && d < bestEscortDist) {
                bestEscortDist = d;
                bestEscort = a;
            }
        }

        Unit anchor = bestInjured != null ? bestInjured : bestEscort;
        if (anchor == null) return false;

        // Smoothly escort on the safer sanctuary side ~44px behind the ally with damped arrival (zero hover jitter).
        float safeAng;
        NeoplasmColonyManager.ColonyState state = NeoplasmColonyManager.get(unit.team);
        if (state != null && state.sanctX >= 0f && !anchor.within(state.sanctX, state.sanctY, 24f)) {
            safeAng = anchor.angleTo(state.sanctX, state.sanctY);
        } else {
            safeAng = anchor.rotation + 180f;
        }
        float destX = anchor.x + Angles.trnsx(safeAng, 44f);
        float destY = anchor.y + Angles.trnsy(safeAng, 44f);

        routeAirTo(destX, destY, 44f, 0.92f);
        orientAirInCombat(target);
        return true;
    }

    @Override
    public void circleAttack(float circleLength) {
        if (target == null) return;
        vec.set(this.target).sub(this.unit);
        float dist = vec.len();
        float toTgt = this.unit.angleTo(this.target);
        float curAng = this.unit.vel().len2() > 0.04f ? this.unit.vel().angle() : this.unit.rotation();
        float diff = Angles.angleDist(toTgt, curAng);
        float turnRate = 4.2f * Time.delta;

        if (diff > 70f && dist < circleLength) {
            float exitAng = curAng;
            float worldW = world.unitWidth();
            float worldH = world.unitHeight();
            if (unit.x < 56f || unit.y < 56f || unit.x > worldW - 56f || unit.y > worldH - 56f) {
                exitAng = Angles.moveToward(exitAng, unit.angleTo(worldW * 0.5f, worldH * 0.5f), turnRate * 1.3f);
            } else if (NeoplasmSettings.globalDeathAvoidance) {
                float leftT = sampleAirThreatAt(unit.x + Angles.trnsx(exitAng + 35f, 52f), unit.y + Angles.trnsy(exitAng + 35f, 52f));
                float rightT = sampleAirThreatAt(unit.x + Angles.trnsx(exitAng - 35f, 52f), unit.y + Angles.trnsy(exitAng - 35f, 52f));
                if (Math.abs(leftT - rightT) > 0.6f) {
                    exitAng += (leftT < rightT ? 2.6f : -2.6f) * Time.delta;
                }
            }
            smoothAirAngle = exitAng;
            hasSmoothAirAngle = true;
            unit.movePref(vec.trns(exitAng, this.unit.speed()));
        } else if (dist > circleLength * 1.45f) {
            routeAir();
        } else {
            float nextAng = Angles.moveToward(curAng, toTgt, turnRate);
            smoothAirAngle = nextAng;
            hasSmoothAirAngle = true;
            unit.movePref(vec.trns(nextAng, this.unit.speed()));
        }
    }

    @Override
    public Teamc findTarget(float x, float y, float range, boolean air, boolean ground) {
        var result = findMainTarget(x, y, range, air, ground);
        if (checkTarget(result, x, y, range)) {
            Teamc near = target(x, y, range, air, ground);
            if (near != null) return near;
        }
        return result != null ? result : Units.closestTarget(unit.team, x, y, fullMapRange(),
                u -> u.isValid() && u.checkTarget(air, ground),
                t -> ground && t.isValid());
    }

    @Override
    public Teamc findMainTarget(float x, float y, float range, boolean air, boolean ground) {
        // Spore Infectors & Ferro-Hackers actively seek nearby enemy units to hijack.
        if (getUnitRole() == ROLE_INFECTOR) {
            Teamc preyUnit = Units.closestTarget(unit.team, x, y, 360f,
                    u -> u.isValid() && u.checkTarget(air, ground),
                    t -> false);
            if (preyUnit != null) return preyUnit;
        }

        // Engage immediate threats within weapon range before flying across the map.
        Teamc immediate = target(x, y, Math.max(range, 160f), air, ground);
        if (immediate != null) return immediate;

        var core = targetFlag(x, y, BlockFlag.core, true);

        if (core != null && Mathf.within(x, y, core.getX(), core.getY(), range)) {
            return core;
        }

        if (unit.type != null && unit.type.targetFlags != null) {
            for (var flag : unit.type.targetFlags) {
                if (flag == null) {
                    Teamc result = target(x, y, range, air, ground);
                    if (result != null) return result;
                } else if (ground) {
                    Teamc result = targetFlag(x, y, flag, true);
                    if (result != null) return result;
                }
            }
        }

        // Engage nearby combat threats (e.g. wave enemies or defending armies) within 360px.
        Teamc midThreat = Units.closestTarget(unit.team, x, y, Math.max(range * 1.6f, 360f),
                u -> u.isValid() && u.checkTarget(air, ground),
                t -> ground && t.isValid());
        if (midThreat != null) return midThreat;

        if (core != null) return core;

        // Full-map fallback for Survival wave maps, Sandbox, or coreless enemy forces!
        if (ground) {
            for (BlockFlag f : new BlockFlag[]{BlockFlag.turret, BlockFlag.factory, BlockFlag.reactor, BlockFlag.generator}) {
                Teamc fb = targetFlag(x, y, f, true);
                if (fb != null) return fb;
            }
        }
        return Units.closestTarget(unit.team, x, y, fullMapRange(),
                u -> u.isValid() && u.checkTarget(air, ground),
                t -> ground && t.isValid());
    }
}
