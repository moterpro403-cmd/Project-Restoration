package classicMod.library.ai;

import arc.math.Angles;
import arc.math.Mathf;
import arc.math.geom.Geometry;
import arc.math.geom.Point2;
import arc.util.*;
import classicMod.content.RVars;
import classicMod.library.blocks.neoplasiaBlocks.CausticHeart;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import mindustry.Vars;
import mindustry.content.Blocks;
import mindustry.entities.Units;
import mindustry.entities.units.AIController;
import mindustry.gen.*;
import mindustry.world.*;

/**
 * Shared threat-aware biological AI controller powered by NeoplasmColonyManager's O(1) threat grid.
 */
public class NeoplasmAIController extends AIController {

    public boolean ignore;

    @Nullable
    public Tile getClosestVent(boolean dontPlaceNearDangerous) {
        Tile best = null;
        float bestScore = Float.MAX_VALUE;
        for (Tile vent : PathfinderExtended.SteamVents) {
            if (vent == null || vent.build instanceof CausticHeart.HeartBuilding) continue;
            if (vent.build != null && vent.build.team == unit.team) continue;
            if (dontPlaceNearDangerous && vent.block() != Blocks.air) continue;

            if (dontPlaceNearDangerous) {
                Building nearbyEnemy = Units.findEnemyTile(this.unit.team, vent.worldx(), vent.worldy(), 80f, b -> !b.dead);
                if (nearbyEnemy != null) continue;
            }

            float dst = this.unit.dst(vent.worldx(), vent.worldy());
            float threat = NeoplasmColonyManager.getThreat(unit.team, vent);
            float score = dst + threat * 64f;
            if (score < bestScore) {
                bestScore = score;
                best = vent;
            }
        }
        return best;
    }

    @Nullable
    public Tile getClosestVent() {
        return getClosestVent(false);
    }

    /**
     * Smooth threat-aware aerial steering: probes ahead and flanks left/right around lethal AA killzones
     * without ever stalling or hovering in place.
     */
    public void routeAir() {
        if (target == null) return;
        routeAirTo(target.getX(), target.getY());
    }

    public void routeAirTo(float destX, float destY) {
        float directAngle = unit.angleTo(destX, destY);
        float dist = unit.dst(destX, destY);

        // Close to target or surging: commit straight in!
        if (ignore || dist < 72f || NeoplasmColonyManager.isAdrenalActive(unit.team)) {
            unit.movePref(vec.trns(directAngle, unit.speed()));
            return;
        }

        float probeDist = Math.min(48f, dist * 0.7f);
        float aheadThreat = sampleThreatAt(unit.x + Angles.trnsx(directAngle, probeDist),
                unit.y + Angles.trnsy(directAngle, probeDist));

        float chosenAngle = directAngle;
        if (aheadThreat >= 1.2f) {
            float leftAngle = directAngle + 55f;
            float rightAngle = directAngle - 55f;
            float leftThreat = sampleThreatAt(unit.x + Angles.trnsx(leftAngle, probeDist),
                    unit.y + Angles.trnsy(leftAngle, probeDist));
            float rightThreat = sampleThreatAt(unit.x + Angles.trnsx(rightAngle, probeDist),
                    unit.y + Angles.trnsy(rightAngle, probeDist));

            if (leftThreat < aheadThreat - 0.25f || rightThreat < aheadThreat - 0.25f) {
                chosenAngle = leftThreat <= rightThreat ? leftAngle : rightAngle;
            }
        }

        unit.movePref(vec.trns(chosenAngle, unit.speed()));
    }

    protected float sampleThreatAt(float wx, float wy) {
        int tx = Mathf.clamp((int) (wx / Vars.tilesize), 0, Vars.world.width() - 1);
        int ty = Mathf.clamp((int) (wy / Vars.tilesize), 0, Vars.world.height() - 1);
        return NeoplasmColonyManager.getThreat(unit.team, tx, ty);
    }

    /**
     * Threat-aware ground flowfield pathing using PathfinderCustom + shared threat penalties.
     */
    @Override
    public void pathfind(int pathTarget) {
        Tile tile = this.unit.tileOn();
        if (tile == null || RVars.pathfinderCustom == null) return;

        int costType = this.unit.type.flowfieldPathType;
        PathfinderCustom.Flowfield field = RVars.pathfinderCustom.getField(this.unit.team, costType, pathTarget);
        if (field == null) return;

        Tile bestTile = selectThreatAwareStep(tile, field, !NeoplasmColonyManager.isAdrenalActive(unit.team));
        if (bestTile != null && bestTile != tile) {
            if (costType != PathfinderCustom.costNaval || bestTile.floor().isLiquid) {
                this.unit.movePref(vec.trns(
                        this.unit.angleTo(bestTile.worldx(), bestTile.worldy()),
                        this.unit.speed()
                ));
            }
        }
    }

    @Nullable
    protected Tile selectThreatAwareStep(Tile tile, PathfinderCustom.Flowfield field, boolean avoidThreat) {
        Tile direct = RVars.pathfinderCustom.getTargetTile(tile, field, true);
        if (!avoidThreat || direct == null || direct == tile) return direct;

        float directThreat = NeoplasmColonyManager.getThreat(unit.team, direct);
        if (directThreat < 1.2f) return direct;

        int selfWeight = field.weightAt(tile);
        Tile best = direct;
        float bestScore = Float.MAX_VALUE;

        for (Point2 p : Geometry.d8) {
            Tile other = Vars.world.tile(tile.x + p.x, tile.y + p.y);
            if (other == null) continue;
            if (!unit.canPass(other.x, other.y)) continue;
            if (p.x != 0 && p.y != 0
                    && (!unit.canPass(tile.x + p.x, tile.y) || !unit.canPass(tile.x, tile.y + p.y))) {
                continue;
            }

            int w = field.weightAt(other);
            if (w < 0) continue;
            if (selfWeight >= 0 && w > selfWeight + 3) continue;

            float t = NeoplasmColonyManager.getThreat(unit.team, other);
            float score = w + t * 14f;
            if (score < bestScore) {
                bestScore = score;
                best = other;
            }
        }
        return best;
    }
}
