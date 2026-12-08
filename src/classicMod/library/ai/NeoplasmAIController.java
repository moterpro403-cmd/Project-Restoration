package classicMod.library.ai;

import arc.math.Angles;
import arc.math.Mathf;
import arc.math.geom.Geometry;
import arc.math.geom.Point2;
import arc.math.geom.Vec2;
import arc.util.*;
import classicMod.content.NeoplasmSettings;
import classicMod.content.RUnitTypes;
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
 * Shared threat-aware biological AI controller powered by NeoplasmColonyManager's
 * split Ground/Air death-avoidance grids and coordinated assault wave rallying.
 */
public class NeoplasmAIController extends AIController {
    private static final float[] AIR_FAN_ANGLES = {0f, 35f, -35f, 70f, -70f, 105f, -105f};
    protected static final Vec2 rallyTmp = new Vec2();

    public boolean ignore;
    protected float rallyWait = 0f;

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
            float threat = NeoplasmSettings.globalDeathAvoidance
                    ? NeoplasmColonyManager.getGroundThreat(unit.team, vent)
                    : 0f;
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
     * Returns true if this combat unit should stage briefly at the forward colony rally point
     * to form a coordinated pack before surging (auto-releases after 14s, on Assault/Adrenal,
     * or immediately if any hostile comes within 220px).
     */
    protected boolean shouldRallyAtFront() {
        if (!NeoplasmSettings.coordinatedAssaults) return false;
        if (unit.type == RUnitTypes.pallium || unit.type == RUnitTypes.hydroBomber
                || unit.type == RUnitTypes.blob || unit.type == RUnitTypes.matte) {
            return false;
        }
        if (NeoplasmColonyManager.isAssaulting(unit.team)) {
            rallyWait = 0f;
            return false;
        }
        if (target != null && unit.within(target, 220f)) {
            return false;
        }
        rallyWait += Time.delta;
        return rallyWait < 60f * 14f && NeoplasmColonyManager.getRallyPoint(unit.team, rallyTmp);
    }

    /**
     * Multi-probe threat-aware aerial steering: scans 7 fan directions at near (48px) and far (112px)
     * depths using the dedicated Air Threat grid so flyers arc smoothly around wide AA umbrellas.
     */
    public void routeAir() {
        if (target == null) return;
        routeAirTo(target.getX(), target.getY());
    }

    public void routeAirTo(float destX, float destY) {
        float directAngle = unit.angleTo(destX, destY);
        float dist = unit.dst(destX, destY);

        // Close to target, surging, or death avoidance disabled: commit straight in!
        if (ignore || !NeoplasmSettings.globalDeathAvoidance || dist < 72f || NeoplasmColonyManager.isAdrenalActive(unit.team)) {
            unit.movePref(vec.trns(directAngle, unit.speed()));
            return;
        }

        float nearProbe = Math.min(48f, dist * 0.55f);
        float farProbe = Math.min(112f, dist * 0.85f);

        float aheadRisk = sampleAirThreatAt(unit.x + Angles.trnsx(directAngle, nearProbe),
                unit.y + Angles.trnsy(directAngle, nearProbe))
                + 0.7f * sampleAirThreatAt(unit.x + Angles.trnsx(directAngle, farProbe),
                unit.y + Angles.trnsy(directAngle, farProbe));

        float chosenAngle = directAngle;
        if (aheadRisk >= 0.9f) {
            float bestScore = Float.MAX_VALUE;
            for (float offset : AIR_FAN_ANGLES) {
                float candAngle = directAngle + offset;
                float nearT = sampleAirThreatAt(unit.x + Angles.trnsx(candAngle, nearProbe),
                        unit.y + Angles.trnsy(candAngle, nearProbe));
                float farT = sampleAirThreatAt(unit.x + Angles.trnsx(candAngle, farProbe),
                        unit.y + Angles.trnsy(candAngle, farProbe));
                // Balance threat avoidance against angular detour so flyers never loop backwards endlessly.
                float score = (nearT * 1.4f + farT) * 10f + Math.abs(offset) * 0.14f;
                if (score < bestScore) {
                    bestScore = score;
                    chosenAngle = candAngle;
                }
            }
        }

        unit.movePref(vec.trns(chosenAngle, unit.speed()));
    }

    protected float sampleAirThreatAt(float wx, float wy) {
        int tx = Mathf.clamp((int) (wx / Vars.tilesize), 0, Vars.world.width() - 1);
        int ty = Mathf.clamp((int) (wy / Vars.tilesize), 0, Vars.world.height() - 1);
        return NeoplasmColonyManager.getAirThreat(unit.team, tx, ty);
    }

    /**
     * Global + local threat-aware ground pathing using PathfinderCustom (which already bakes
     * global groundThreat costs into the flowfield) plus local ground-threat sidestepping.
     */
    @Override
    public void pathfind(int pathTarget) {
        Tile tile = this.unit.tileOn();
        if (tile == null || RVars.pathfinderCustom == null) return;

        int costType = this.unit.type.flowfieldPathType;
        PathfinderCustom.Flowfield field = RVars.pathfinderCustom.getField(this.unit.team, costType, pathTarget);
        if (field == null) return;

        boolean avoid = NeoplasmSettings.globalDeathAvoidance && !NeoplasmColonyManager.isAdrenalActive(unit.team);
        Tile bestTile = selectThreatAwareStep(tile, field, avoid);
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

        float directThreat = NeoplasmColonyManager.getGroundThreat(unit.team, direct);
        if (directThreat < 1.0f) return direct;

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
            if (selfWeight >= 0 && w > selfWeight + 5) continue;

            float t = NeoplasmColonyManager.getGroundThreat(unit.team, other);
            float score = w + t * 14f;
            if (score < bestScore) {
                bestScore = score;
                best = other;
            }
        }
        return best;
    }
}
