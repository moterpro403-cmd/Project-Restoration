package classicMod.library.ai;

import arc.math.geom.Geometry;
import mindustry.entities.Units;
import mindustry.gen.*;
import mindustry.world.blocks.distribution.Conveyor;
import mindustry.world.blocks.liquid.Conduit;
import mindustry.world.meta.BlockFlag;

import static mindustry.Vars.indexer;

/**
 * Anti-turret suicide bomber AI for Hydroclast: hunts turrets, generators, and cores,
 * flanking AA until dive range then detonating on impact.
 */
public class SuicideBomberAI extends NeoplasmAIController {

    @Override
    public void updateUnit() {
        if (Units.invalidateTarget(target, unit.team, unit.x, unit.y, Float.MAX_VALUE)) {
            target = null;
        }

        if (retarget()) {
            targetClosestEnemyFlag(BlockFlag.turret);
            if (target == null) targetClosestEnemyFlag(BlockFlag.reactor);
            if (target == null) targetClosestEnemyFlag(BlockFlag.generator);
        }

        Building core = unit.closestEnemyCore();
        if (target == null) target = core;

        boolean rotate = false, shoot = false;
        if (target != null) {
            rotate = true;
            // Commit straight into dive once within 96 units of the target turret!
            boolean diving = unit.within(target, 96f);
            ignore = diving;

            boolean overEnemy = unit.tileOn() != null && unit.tileOn().build != null
                    && unit.tileOn().build.team != unit.team && !unit.dead;
            shoot = overEnemy || unit.within(target, 20f);

            routeAir();
        }

        unit.controlWeapons(rotate, shoot);
        faceMovement();
        super.updateUnit();
    }

    protected void targetClosestEnemyFlag(BlockFlag flag) {
        Teamc found = Geometry.findClosest(unit.x(), unit.y(), indexer.getEnemy(unit.team(), flag));
        if (found != null) this.target = found;
    }

    @Override
    public Teamc target(float x, float y, float range, boolean air, boolean ground) {
        return Units.closestTarget(unit.team, x, y, range, u -> u.checkTarget(air, ground), t -> ground
                && !(t.block instanceof Conveyor || t.block instanceof Conduit));
    }
}
