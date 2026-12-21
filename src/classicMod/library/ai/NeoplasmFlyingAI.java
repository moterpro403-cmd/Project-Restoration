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
                if (!unit.within(rallyTmp.x, rallyTmp.y, 56f)) {
                    routeAirTo(rallyTmp.x, rallyTmp.y);
                } else {
                    vec.set(rallyTmp.x, rallyTmp.y).sub(unit).rotate(90f * ensureStrafeSign()).setLength(unit.speed() * 0.55f);
                    unit.movePref(vec);
                }
                faceMovement();
            } else if (unit.type.circleTarget) {
                circleAttack(115f);
            } else if (role == ROLE_INFECTOR) {
                // Hold the parasitic/EMP tether band while strafing on the lower-AA-threat side.
                boolean isHacker = unit.type != null && "restored-mind-ferro-hacker".equals(unit.type.name);
                float minD = isHacker ? 64f : 90f;
                float maxD = isHacker ? 116f : 138f;
                float dist = unit.dst(target);
                if (dist < minD) {
                    float awayX = unit.x + (unit.x - target.getX());
                    float awayY = unit.y + (unit.y - target.getY());
                    routeAirTo(awayX, awayY);
                } else if (dist <= maxD) {
                    performThreatAwareAirStrafe(0.85f);
                } else {
                    routeAir();
                }
                unit.lookAt(target);
            } else {
                float holdDist = Math.max(unit.type.range * 0.72f, 56f);
                if ((role == ROLE_ARTILLERY || role == ROLE_SPEARHEAD) && unit.within(target, holdDist * 0.52f)) {
                    float backX = unit.x + (unit.x - target.getX());
                    float backY = unit.y + (unit.y - target.getY());
                    routeAirTo(backX, backY);
                } else if (unit.within(target, holdDist)) {
                    performThreatAwareAirStrafe(0.80f);
                } else {
                    routeAir();
                }
                unit.lookAt(target);
            }
        }

        if (target == null) {
            if (state.rules.waves && unit.team == state.rules.defaultTeam) {
                var spawner = getClosestSpawner();
                if (spawner != null) {
                    moveTo(spawner, state.rules.dropZoneRadius + 130f);
                }
            } else {
                NeoplasmColonyManager.ColonyState colSt = NeoplasmColonyManager.get(unit.team);
                if (colSt != null && colSt.sanctX >= 0f) {
                    float ang = Time.time * 0.015f + (unit.id % 8);
                    routeAirTo(colSt.sanctX + Mathf.cos(ang) * 90f, colSt.sanctY + Mathf.sin(ang) * 90f);
                    faceMovement();
                }
            }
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

        // Hover on the safer sanctuary side ~44px behind the ally instead of nose-first into turrets.
        float safeAng;
        NeoplasmColonyManager.ColonyState state = NeoplasmColonyManager.get(unit.team);
        if (state != null && state.sanctX >= 0f && !anchor.within(state.sanctX, state.sanctY, 24f)) {
            safeAng = anchor.angleTo(state.sanctX, state.sanctY);
        } else {
            safeAng = anchor.rotation + 180f;
        }
        float destX = anchor.x + Angles.trnsx(safeAng, 44f);
        float destY = anchor.y + Angles.trnsy(safeAng, 44f);

        if (!unit.within(destX, destY, 28f)) {
            routeAirTo(destX, destY);
        } else {
            vec.set(anchor).sub(unit).rotate(90f * ensureStrafeSign()).setLength(unit.speed() * 0.55f);
            unit.movePref(vec);
        }

        if (target != null && unit.within(target, unit.type.range)) {
            unit.lookAt(target);
        } else {
            faceMovement();
        }
        return true;
    }

    private void performThreatAwareAirStrafe(float speedMult) {
        if (target == null) return;
        float baseAng = unit.angleTo(target);
        int sign = ensureStrafeSign();
        float ang1 = baseAng + 90f * sign;
        float ang2 = baseAng - 90f * sign;

        if (NeoplasmSettings.globalDeathAvoidance) {
            float t1 = sampleAirThreatAt(unit.x + Angles.trnsx(ang1, 36f), unit.y + Angles.trnsy(ang1, 36f));
            float t2 = sampleAirThreatAt(unit.x + Angles.trnsx(ang2, 36f), unit.y + Angles.trnsy(ang2, 36f));
            if (t2 + 0.6f < t1) {
                strafeSign = -sign;
                ang1 = ang2;
            }
        }
        unit.movePref(vec.trns(ang1, unit.speed() * speedMult));
    }

    @Override
    public void circleAttack(float circleLength) {
        vec.set(this.target).sub(this.unit);
        float ang = this.unit.angleTo(this.target);
        float diff = Angles.angleDist(ang, this.unit.rotation());
        if (diff > 70f && vec.len() < circleLength) {
            float exitAng = this.unit.vel().angle();
            float worldW = world.unitWidth();
            float worldH = world.unitHeight();
            if (unit.x < 48f || unit.y < 48f || unit.x > worldW - 48f || unit.y > worldH - 48f) {
                exitAng = Angles.moveToward(exitAng, unit.angleTo(worldW * 0.5f, worldH * 0.5f), 8f);
            } else if (NeoplasmSettings.globalDeathAvoidance) {
                float leftT = sampleAirThreatAt(unit.x + Angles.trnsx(exitAng + 35f, 52f), unit.y + Angles.trnsy(exitAng + 35f, 52f));
                float rightT = sampleAirThreatAt(unit.x + Angles.trnsx(exitAng - 35f, 52f), unit.y + Angles.trnsy(exitAng - 35f, 52f));
                if (Math.abs(leftT - rightT) > 0.4f) {
                    exitAng += (leftT < rightT ? 6f : -6f);
                }
            }
            vec.setAngle(exitAng);
            vec.setLength(this.unit.speed());
            unit.movePref(vec);
        } else if (vec.len() > circleLength * 1.4f) {
            routeAir();
        } else {
            vec.setAngle(Angles.moveToward(this.unit.vel().angle(), vec.angle(), 6f));
            vec.setLength(this.unit.speed());
            unit.movePref(vec);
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
