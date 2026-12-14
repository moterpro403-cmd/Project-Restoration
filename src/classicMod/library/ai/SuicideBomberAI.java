package classicMod.library.ai;

import arc.struct.Seq;
import classicMod.content.NeoplasmSettings;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import mindustry.entities.Units;
import mindustry.gen.*;
import mindustry.world.blocks.distribution.Conveyor;
import mindustry.world.blocks.liquid.Conduit;
import mindustry.world.meta.BlockFlag;

import static mindustry.Vars.indexer;

/**
 * Anti-turret suicide bomber AI for Hydroclast: hunts exposed turrets, pylons, generators,
 * and cores, flanking AA killzones until final dive range then detonating cleanly on impact
 * or emergency low HP.
 */
public class SuicideBomberAI extends NeoplasmAIController {
    private static final BlockFlag[] BOMBER_FLAGS = {
            BlockFlag.turret,
            BlockFlag.repair,
            BlockFlag.reactor,
            BlockFlag.generator,
            BlockFlag.core
    };

    private static float priorityBonus(BlockFlag flag) {
        if (flag == BlockFlag.turret) return 110f;
        if (flag == BlockFlag.repair) return 90f;
        if (flag == BlockFlag.reactor) return 75f;
        if (flag == BlockFlag.generator) return 55f;
        return 0f;
    }

    @Override
    public Teamc findMainTarget(float x, float y, float range, boolean air, boolean ground) {
        boolean avoid = NeoplasmSettings.globalDeathAvoidance;
        Building best = null;
        float bestScore = Float.MAX_VALUE;

        for (BlockFlag flag : BOMBER_FLAGS) {
            Seq<Building> list = indexer.getEnemy(unit.team(), flag);
            if (list == null || list.isEmpty()) continue;
            float bonus = priorityBonus(flag);
            for (int i = 0; i < list.size; i++) {
                Building b = list.get(i);
                if (b == null || !b.isValid()) continue;
                float dst = unit.dst(b);
                float thr = avoid ? NeoplasmColonyManager.sampleAirThreatSmooth(unit.team(), b.x, b.y) : 0f;
                float score = dst + thr * 34f - bonus;
                if (score < bestScore) {
                    bestScore = score;
                    best = b;
                }
            }
            if (best != null && flag != BlockFlag.repair) {
                return best;
            }
        }
        return best != null ? best : unit.closestEnemyCore();
    }

    @Override
    public void updateMovement() {
        if (invalid(target)) {
            target = findMainTarget(unit.x, unit.y, 9999f, unit.type.targetAir, unit.type.targetGround);
            if (target == null) target = unit.closestEnemyCore();
        }
        if (target != null) {
            ignore = unit.within(target, 108f);
            routeAir();
        } else {
            ignore = false;
        }
        faceMovement();
    }

    @Override
    public void updateWeapons() {
        if (retarget() || invalid(target)) {
            target = findMainTarget(unit.x, unit.y, 9999f, unit.type.targetAir, unit.type.targetGround);
        }
        if (target == null) target = unit.closestEnemyCore();

        boolean overEnemy = unit.tileOn() != null && unit.tileOn().build != null
                && unit.tileOn().build.team != unit.team
                && !(unit.tileOn().block() instanceof Conveyor || unit.tileOn().block() instanceof Conduit);

        boolean nearTarget = target != null && unit.within(target, 24f);
        boolean dyingTrigger = false;
        if (unit.maxHealth > 0f && unit.health < unit.maxHealth * 0.24f) {
            dyingTrigger = Units.closestTarget(unit.team, unit.x, unit.y, 44f,
                    u -> u.isValid() && u.checkTarget(false, true),
                    t -> t != null && t.isValid() && !(t.block instanceof Conveyor || t.block instanceof Conduit)) != null;
        }

        boolean shoot = !unit.dead && (overEnemy || nearTarget || dyingTrigger);
        boolean rotate = target != null || shoot;
        if (shoot) {
            for (var mount : unit.mounts) {
                if (target != null) mount.target = target;
            }
        }
        unit.controlWeapons(rotate, shoot);
    }

    @Override
    public Teamc target(float x, float y, float range, boolean air, boolean ground) {
        return Units.closestTarget(unit.team, x, y, range, u -> u.checkTarget(air, ground), t -> ground
                && !(t.block instanceof Conveyor || t.block instanceof Conduit));
    }
}
