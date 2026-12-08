package classicMod.library.ai;

import arc.math.Mathf;
import arc.math.geom.*;
import mindustry.core.World;
import mindustry.entities.Sized;
import mindustry.gen.Building;
import mindustry.world.Tile;

import static mindustry.Vars.*;

/**
 * Ground assault & flanking AI for Renale, Worm, Mule, and Immitis Stalker.
 */
public class NeoplasmHugAI extends NeoplasmAIController {
    @Override
    public void updateMovement() {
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
        if (state.rules.waves && unit.team == state.rules.defaultTeam) {
            Tile spawner = getClosestSpawner();
            if (spawner != null && unit.within(spawner, state.rules.dropZoneRadius + 120f)) move = false;
        }

        if (target != null && unit.within(target, Math.max(unit.type.range, 64f)) && !World.raycast(unit.tileX(), unit.tileY(), target.tileX(), target.tileY(), (x, y) -> {
            for (Point2 p : Geometry.d4c) {
                if (!unit.canPass(x + p.x, y + p.y)) {
                    return true;
                }
            }
            return false;
        })) {
            float desiredRange = unit.hasWeapons() && unit.type.range > 48f
                    ? unit.type.range * 0.75f
                    : (unit.hitSize + (target instanceof Sized s ? s.hitSize() : 1f)) * 0.5f;

            if (unit.within(target, desiredRange)) {
                // Orbit / strafe target cleanly
                unit.movePref(vec.set(target).sub(unit).rotate(90f).setLength(unit.speed()));
            } else {
                unit.movePref(vec.set(target).sub(unit).limit(unit.speed()));
            }
        } else if (move) {
            if (shouldRallyAtFront()) {
                if (!unit.within(rallyTmp.x, rallyTmp.y, 44f)) {
                    unit.movePref(vec.set(rallyTmp.x, rallyTmp.y).sub(unit).limit(unit.speed()));
                } else {
                    // Gently mill around rally point so pack doesn't clump on one tile
                    unit.movePref(vec.set(rallyTmp.x, rallyTmp.y).sub(unit).rotate(90f).setLength(unit.speed() * 0.35f));
                }
            } else {
                pathfind(PathfinderCustom.fieldCore);
            }
        }

        if (unit.type.canBoost && unit.elevation > 0.001f && !unit.onSolid()) {
            unit.elevation = Mathf.approachDelta(unit.elevation, 0f, unit.type.riseSpeed);
        }

        faceTarget();
    }
}
