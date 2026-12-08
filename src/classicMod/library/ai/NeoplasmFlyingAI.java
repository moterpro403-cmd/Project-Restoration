package classicMod.library.ai;

import arc.math.*;
import mindustry.gen.*;
import mindustry.world.meta.*;

import static mindustry.Vars.*;

/**
 * Threat-aware aerial combat AI for Rift Squid, Kalyx Swarmer, and apex Pallium.
 */
public class NeoplasmFlyingAI extends NeoplasmAIController {

    @Override
    public void updateMovement() {
        unloadPayloads();

        if (unit.type == classicMod.content.RUnitTypes.leech && !shouldRallyAtFront()) {
            Unit injuredAlly = mindustry.entities.Units.closest(unit.team, unit.x, unit.y, 190f,
                    a -> a != unit && a.isValid() && a.health < a.maxHealth * 0.92f
                            && a.type != classicMod.content.RUnitTypes.blob
                            && a.type.weapons.size > 0);
            if (injuredAlly != null) {
                if (!unit.within(injuredAlly, 48f)) {
                    routeAirTo(injuredAlly.x, injuredAlly.y);
                } else {
                    vec.set(injuredAlly).sub(unit).rotate(90f).setLength(unit.speed() * 0.65f);
                    unit.movePref(vec);
                }
                if (target != null && unit.within(target, unit.type.range)) {
                    unit.lookAt(target);
                } else {
                    faceMovement();
                }
                return;
            }
        }

        if (target != null && unit.hasWeapons()) {
            if (shouldRallyAtFront()) {
                if (!unit.within(rallyTmp.x, rallyTmp.y, 56f)) {
                    routeAirTo(rallyTmp.x, rallyTmp.y);
                } else {
                    vec.set(rallyTmp.x, rallyTmp.y).sub(unit).rotate(90f).setLength(unit.speed() * 0.55f);
                    unit.movePref(vec);
                }
                faceMovement();
            } else if (unit.type.circleTarget) {
                circleAttack(115f);
            } else {
                float holdDist = unit.type.range * 0.72f;
                if (unit.within(target, holdDist)) {
                    // Strafe while keeping weapons trained on target
                    vec.set(target).sub(unit).rotate(90f).setLength(unit.speed() * 0.75f);
                    unit.movePref(vec);
                } else {
                    routeAir();
                }
                unit.lookAt(target);
            }
        }

        if (target == null && state.rules.waves && unit.team == state.rules.defaultTeam) {
            moveTo(getClosestSpawner(), state.rules.dropZoneRadius + 130f);
        }
    }

    @Override
    public void circleAttack(float circleLength) {
        vec.set(this.target).sub(this.unit);
        float ang = this.unit.angleTo(this.target);
        float diff = Angles.angleDist(ang, this.unit.rotation());
        if (diff > 70f && vec.len() < circleLength) {
            vec.setAngle(this.unit.vel().angle());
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
        return checkTarget(result, x, y, range) ? target(x, y, range, air, ground) : result;
    }

    @Override
    public Teamc findMainTarget(float x, float y, float range, boolean air, boolean ground) {
        var core = targetFlag(x, y, BlockFlag.core, true);

        if (core != null && Mathf.within(x, y, core.getX(), core.getY(), range)) {
            return core;
        }

        for (var flag : unit.type.targetFlags) {
            if (flag == null) {
                Teamc result = target(x, y, range, air, ground);
                if (result != null) return result;
            } else if (ground) {
                Teamc result = targetFlag(x, y, flag, true);
                if (result != null) return result;
            }
        }

        return core;
    }
}
