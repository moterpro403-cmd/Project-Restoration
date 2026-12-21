package classicMod.library.ai;

import arc.math.Angles;
import arc.math.Mathf;
import arc.math.geom.*;
import classicMod.content.NeoplasmSettings;
import mindustry.core.World;
import mindustry.entities.Sized;
import mindustry.entities.Units;
import mindustry.gen.*;
import mindustry.world.Tile;
import mindustry.world.blocks.defense.turrets.Turret;
import mindustry.world.meta.BlockFlag;

import static mindustry.Vars.*;

/**
 * Role-specialized ground assault, tank standoff, crawler crush, and artillery kiting AI
 * for base Java ground units, Apex ground units, and Infested Erekir ground tanks/mechs.
 */
public class NeoplasmHugAI extends NeoplasmAIController {

    @Override
    public Teamc findTarget(float x, float y, float range, boolean air, boolean ground) {
        // Immediate self-defense against nearby hostile units or turrets shooting at this unit.
        float defenseR = Math.max(unit.type.range * 1.1f, 128f);
        Teamc closeThreat = Units.closestTarget(unit.team, x, y, defenseR,
                u -> u.isValid() && u.checkTarget(air, ground),
                t -> ground && t.isValid() && (t instanceof Turret.TurretBuild || t.within(x, y, Math.max(unit.hitSize * 2.5f, 48f))));
        if (closeThreat != null) return closeThreat;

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
        Teamc fallback = target(x, y, Math.max(range * 1.6f, 360f), air, ground);
        if (fallback != null) return fallback;
        if (core != null) return core;

        // Full-map fallback for Survival wave enemies, Sandbox enemy units/turrets, or coreless bases!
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

    @Override
    public void updateMovement() {
        if (tryRetreatToSanctuary()) {
            faceMovement();
            return;
        }

        if (getUnitRole() == ROLE_SUPPORT && unit.type != null && "restored-mind-brood-weaver".equals(unit.type.name)) {
            if (updateGroundMedicEscort()) {
                return;
            }
        }

        Building core = unit.closestEnemyCore();
        if (core != null && unit.within(core, unit.range() / 1.1f + core.block.size * tilesize / 2f)) {
            target = core;
            for (var mount : unit.mounts) {
                if (mount.weapon.controllable && mount.weapon.bullet.collidesGround) {
                    mount.target = core;
                }
            }
        }

        boolean move = true;
        if (target == null && state.rules.waves && unit.team == state.rules.defaultTeam) {
            Tile spawner = getClosestSpawner();
            if (spawner != null && unit.within(spawner, state.rules.dropZoneRadius + 120f)) move = false;
        }

        float effRange = Math.max(unit.type.range, 64f);
        Building targetBuild = target instanceof Building ? (Building) target : null;
        if (target != null && unit.within(target, effRange) && !World.raycast(unit.tileX(), unit.tileY(), target.tileX(), target.tileY(), (x, y) -> {
            for (Point2 p : Geometry.d4c) {
                int nx = x + p.x, ny = y + p.y;
                Tile nt = world.tile(nx, ny);
                if (targetBuild != null && nt != null && nt.build == targetBuild) continue;
                if (!unit.canPass(nx, ny)) {
                    return true;
                }
            }
            return false;
        })) {
            stuckSec = 0f;
            unstickTimer = 0f;
            stuckCheckX = unit.x;
            stuckCheckY = unit.y;

            int role = getUnitRole();
            boolean isVoltRunner = unit.type != null && "restored-mind-ferro-volt".equals(unit.type.name);
            boolean isCrawler = (!unit.type.omniMovement && unit.type.crushDamage > 0f) || isVoltRunner;
            boolean isTank = !unit.type.omniMovement && !unit.type.faceTarget;

            if (isCrawler) {
                // Crawlers (Worm, Mule) & Ferro-Volt EMP runners drive directly into contact range!
                float tgtHit = target instanceof Sized s ? s.hitSize() : 1f;
                float contactDist = isVoltRunner ? Math.max(18f, (unit.hitSize + tgtHit) * 0.65f) : (unit.hitSize + tgtHit) * 0.45f;
                if (!unit.within(target, contactDist)) {
                    unit.movePref(vec.set(target).sub(unit).limit(unit.speed()));
                }
            } else if (isTank) {
                // Rotating-turret tanks hold steady standoff without awkward sideways strafe.
                if (unit.within(target, effRange * 0.40f)) {
                    float backX = unit.x + (unit.x - target.getX());
                    float backY = unit.y + (unit.y - target.getY());
                    moveTowardGroundSafe(backX, backY, 0.85f, true);
                } else if (!unit.within(target, effRange * 0.76f)) {
                    moveTowardGroundSafe(target.getX(), target.getY(), 1.0f, true);
                }
            } else if (role == ROLE_ARTILLERY) {
                // Artillery & Snipers hold [0.54..0.84 * range], backing away if rushed and strafing smoothly!
                if (unit.within(target, effRange * 0.54f)) {
                    float kiteX = unit.x + (unit.x - target.getX());
                    float kiteY = unit.y + (unit.y - target.getY());
                    moveTowardGroundSafe(kiteX, kiteY, 0.92f, true);
                } else if (!unit.within(target, effRange * 0.84f)) {
                    moveTowardGroundSafe(target.getX(), target.getY(), 1.0f, true);
                } else {
                    performSafeGroundStrafe(true);
                }
            } else {
                // Omni brawlers & T5 Spearheads close comfortably and sidestep obstacles safely.
                float holdMult = (role == ROLE_SPEARHEAD) ? 0.70f : 0.58f;
                if (unit.within(target, effRange * holdMult)) {
                    performSafeGroundStrafe(role != ROLE_SPEARHEAD);
                } else {
                    moveTowardGroundSafe(target.getX(), target.getY(), 1.0f, role != ROLE_SPEARHEAD);
                }
            }
        } else if (move) {
            if (tryPushBreach()) {
                // Actively storming an opened turret breach.
            } else if (shouldRallyAtFront()) {
                if (!unit.within(rallyTmp.x, rallyTmp.y, 44f)) {
                    if (!moveTowardGroundSafe(rallyTmp.x, rallyTmp.y, 1.0f, true)) {
                        tryPathfind(PathfinderCustom.fieldCore);
                    }
                } else {
                    Tile cur = unit.tileOn();
                    float ang = unit.angleTo(rallyTmp.x, rallyTmp.y) + 90f * ensureStrafeSign();
                    float sx = unit.x + Angles.trnsx(ang, 16f);
                    float sy = unit.y + Angles.trnsy(ang, 16f);
                    if (isGroundPointPassable(sx, sy, cur)) {
                        unit.movePref(vec.trns(ang, unit.speed() * 0.35f));
                    }
                }
            } else {
                int role = getUnitRole();
                boolean avoidThreat = role != ROLE_SPEARHEAD;
                boolean directChase = target != null && (core == null
                        || (target != core && (unit.within(target, 520f) || unit.dst(target) < unit.dst(core) * 0.78f)));
                if (directChase) {
                    if (!moveTowardGroundSafe(target.getX(), target.getY(), 1.0f, avoidThreat) && core != null) {
                        tryPathfind(PathfinderCustom.fieldCore);
                    }
                } else {
                    if (!tryPathfind(PathfinderCustom.fieldCore) && target != null) {
                        moveTowardGroundSafe(target.getX(), target.getY(), 1.0f, avoidThreat);
                    }
                }
                tickGroundStuckRecovery();
            }
        }

        if (unit.type.canBoost && unit.elevation > 0.001f && !unit.onSolid()) {
            unit.elevation = Mathf.approachDelta(unit.elevation, 0f, unit.type.riseSpeed);
        }

        if (unit.type.faceTarget) {
            faceTarget();
        } else {
            faceMovement();
        }
    }

    private void performSafeGroundStrafe(boolean avoidThreat) {
        if (target == null) return;
        Tile cur = unit.tileOn();
        int sign = ensureStrafeSign();
        if (strafeFlipCd > 0f) strafeFlipCd = Math.max(0f, strafeFlipCd - arc.util.Time.delta);

        float toTgt = unit.angleTo(target);
        float a1 = toTgt + 90f * sign;
        float x1 = unit.x + Angles.trnsx(a1, 18f);
        float y1 = unit.y + Angles.trnsy(a1, 18f);
        boolean pass1 = isGroundPointPassable(x1, y1, cur);
        float curThr = avoidThreat && NeoplasmSettings.globalDeathAvoidance ? sampleGroundThreatAt(unit.x, unit.y) : 0f;
        boolean safe1 = !avoidThreat || !NeoplasmSettings.globalDeathAvoidance || sampleGroundThreatAt(x1, y1) <= curThr + 0.65f;

        if (pass1 && (safe1 || strafeFlipCd > 0f)) {
            unit.movePref(vec.trns(a1, unit.speed() * 0.84f));
            return;
        }

        // Flip strafe direction with cooldown hysteresis so walkers never jitter left-right at wall/threat edges!
        if (!pass1 || strafeFlipCd <= 0f) {
            int altSign = -sign;
            float a2 = toTgt + 90f * altSign;
            float x2 = unit.x + Angles.trnsx(a2, 18f);
            float y2 = unit.y + Angles.trnsy(a2, 18f);
            if (isGroundPointPassable(x2, y2, cur)) {
                strafeSign = altSign;
                strafeFlipCd = 105f; // ~1.75s commitment before allowing another reversal
                unit.movePref(vec.trns(a2, unit.speed() * 0.84f));
            }
        }
    }

    /** Brood Weaver medic escort: shadows wounded frontline combat allies from the safer sanctuary side. */
    private boolean updateGroundMedicEscort() {
        Unit bestInjured = null;
        float bestInjScore = Float.MAX_VALUE;
        Unit bestFront = null;
        float bestFrontDist = Float.MAX_VALUE;

        for (Unit a : Groups.unit) {
            if (a == null || a == unit || !a.isValid() || a.team != unit.team) continue;
            if (a.type == null || a.type.weapons.size == 0) continue;
            if ("restored-mind-brood-weaver".equals(a.type.name) || "restored-mind-neoplasm-larva".equals(a.type.name)) continue;
            float d = unit.dst(a);
            if (d <= 340f && a.health < a.maxHealth * 0.92f) {
                float sc = d - a.maxHealth * 0.03f;
                if (sc < bestInjScore) {
                    bestInjScore = sc;
                    bestInjured = a;
                }
            }
            if (bestInjured == null && d <= 420f && a.maxHealth >= 450f && d < bestFrontDist) {
                bestFrontDist = d;
                bestFront = a;
            }
        }

        Unit anchor = bestInjured != null ? bestInjured : bestFront;
        if (anchor == null) return false;

        float safeAng;
        classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager.ColonyState st =
                classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager.get(unit.team);
        if (st != null && st.sanctX >= 0f && !anchor.within(st.sanctX, st.sanctY, 24f)) {
            safeAng = anchor.angleTo(st.sanctX, st.sanctY);
        } else {
            safeAng = anchor.rotation + 180f;
        }
        float destX = anchor.x + Angles.trnsx(safeAng, 52f);
        float destY = anchor.y + Angles.trnsy(safeAng, 52f);

        if (!unit.within(destX, destY, 28f)) {
            if (!moveTowardGroundSafe(destX, destY, 1.0f, true)) {
                pathfind(PathfinderCustom.fieldCore);
            }
        } else if (target != null && unit.within(target, 76f)) {
            // Backpedal slightly if enemies dive onto the weaver directly
            float awayX = unit.x + (unit.x - target.getX());
            float awayY = unit.y + (unit.y - target.getY());
            moveTowardGroundSafe(awayX, awayY, 0.90f, true);
        }

        if (target != null && unit.within(target, unit.type.range)) {
            faceTarget();
        } else {
            faceMovement();
        }
        return true;
    }
}
