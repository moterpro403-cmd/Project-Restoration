package classicMod.library.ai;

import arc.math.Mathf;
import arc.math.geom.Geometry;
import arc.math.geom.Point2;
import arc.struct.ObjectSet;
import arc.struct.Seq;
import arc.util.*;
import classicMod.content.RVars;
import classicMod.library.GeometryPlus;
import classicMod.library.blocks.neoplasiaBlocks.CausticHeart;
import mindustry.Vars;
import mindustry.content.Blocks;
import mindustry.entities.Units;
import mindustry.entities.units.AIController;
import mindustry.gen.*;
import mindustry.world.*;

public class NeoplasmAIController extends AIController {

    private static final int maxDodgeTiles = 128;

    public Seq<Tile> DodgeTile = new Seq<>();
    public Seq<Unit> groups = new Seq<>();

    public boolean ignore;

    private Tile currentSafeTarget = null;
    private float rerouteCooldown = 0f;

    public ObjectSet<Unit> knownNeoplasms = new ObjectSet<>();
    public Seq<Unit> neoplasmGroup = new Seq<>();
    private final Seq<Unit> toRemove = new Seq<>();

    @Override
    public void updateUnit() {
        Unit neo = Units.closest(unit.team, unit.x, unit.y, u ->
                u.controller() instanceof NeoplasmAIController &&
                        !knownNeoplasms.contains(u) &&
                        u != this.unit
        );

        if (neo != null) {
            knownNeoplasms.add(neo);
            neoplasmGroup.add(neo);
        }

        toRemove.clear();

        for (var neoplasm : neoplasmGroup) {
            if (neoplasm == null || !neoplasm.dead) continue;

            Tile deadTile = neoplasm.tileOn();
            if (deadTile != null && neoplasm.controller() instanceof NeoplasmAIController ai && !ai.ignore) {
                for (var point : GeometryPlus.d8plus) {
                    Tile t = Vars.world.tile(deadTile.x + point.x, deadTile.y + point.y);
                    if (t != null && !DodgeTile.contains(t)) {
                        if (DodgeTile.size >= maxDodgeTiles) {
                            DodgeTile.remove(0);
                        }
                        DodgeTile.add(t);
                    }
                }
            }

            toRemove.add(neoplasm);
            knownNeoplasms.remove(neoplasm);
        }

        if (toRemove.size > 0) neoplasmGroup.removeAll(toRemove);

        if (rerouteCooldown > 0) rerouteCooldown -= Time.delta;
        super.updateUnit();
    }

    @Nullable
    public Tile getClosestVent(boolean dontPlaceNearDangerous) {
        Tile best = null;
        float bestDst2 = Float.MAX_VALUE;
        for (Tile vent : PathfinderExtended.SteamVents) {
            if (vent == null || vent.build instanceof CausticHeart.HeartBuilding || vent.block() != Blocks.air) continue;
            if (dontPlaceNearDangerous) {
                Building nearbyEnemy = Units.findEnemyTile(this.unit.team, vent.worldx(), vent.worldy(), 80f, building -> !building.dead);
                if (nearbyEnemy != null) continue;
            }
            float dst2 = this.unit.dst2(vent.worldx(), vent.worldy());
            if (dst2 < bestDst2) {
                bestDst2 = dst2;
                best = vent;
            }
        }
        return best;
    }

    @Nullable
    public Tile getClosestVent() {
        return getClosestVent(false);
    }

    @Nullable
    public Tile closestDanger() {
        if (DodgeTile.isEmpty()) return null;
        Tile best = null;
        float bestDst2 = Float.MAX_VALUE;
        for (Tile t : DodgeTile) {
            if (t == null) continue;
            float dst2 = this.unit.dst2(t.worldx(), t.worldy());
            if (dst2 < bestDst2) {
                bestDst2 = dst2;
                best = t;
            }
        }
        return best;
    }

    @Nullable
    public Tile getClosestTarget(int range, Tile closestDanger, Tile targetTile, Unit unit) {
        if (closestDanger == null || targetTile == null || unit == null) return null;
        int mid = Mathf.floor(range / 2f);
        Tile best = null;
        float bestDst2 = Float.MAX_VALUE;

        for (int y = -mid; y <= mid; y++) {
            for (int x = -mid; x <= mid; x++) {
                Tile tile = Vars.world.tile(unit.tileX() + x, unit.tileY() + y);
                if (tile != null
                        && tile.block() == Blocks.air
                        && tile.floor() != null
                        && !tile.floor().isLiquid
                        && !tile.floor().isDeep()) {
                    if (closestDanger.dst(tile) < 80f) continue;
                    float uDst = this.unit.dst(tile);
                    if (uDst < 10f || uDst > 100f) continue;
                    float tDst2 = tile.dst2(targetTile);
                    if (tDst2 < bestDst2) {
                        bestDst2 = tDst2;
                        best = tile;
                    }
                }
            }
        }

        return best;
    }

    @Nullable
    public Tile getEdgeEscapeTile() {
        Tile best = null;
        float bestDst2 = Float.MAX_VALUE;

        for (Tile danger : DodgeTile) {
            if (danger == null) continue;
            for (Point2 offset : Geometry.d8) {
                Tile neighbor = Vars.world.tile(danger.x + offset.x, danger.y + offset.y);
                if (neighbor != null
                        && !DodgeTile.contains(neighbor)
                        && neighbor.block() == Blocks.air
                        && neighbor.floor() != null
                        && !neighbor.floor().isLiquid
                        && !neighbor.floor().isDeep()) {
                    float dst2 = unit.dst2(neighbor.worldx(), neighbor.worldy());
                    if (dst2 < bestDst2) {
                        bestDst2 = dst2;
                        best = neighbor;
                    }
                }
            }
        }

        return best;
    }

    public void routeAir() {
        Tile tile = this.unit.tileOn();
        Tile targetTile = target != null ? target.tileOn() : null;
        Tile nearDanger = closestDanger();

        if (tile != null && nearDanger != null && targetTile != null) {
            float distance = nearDanger.dst(tile);
            if (distance < 80f) {
                Tile safeTarget = getClosestTarget(15, nearDanger, targetTile, unit);
                if (safeTarget != null) {
                    targetTile = safeTarget;
                } else {
                    targetTile = getEdgeEscapeTile();
                }
            }
        }

        if (targetTile != null && tile != targetTile) {
            unit.movePref(vec.set(targetTile).sub(unit).limit(unit.speed()));
        }
    }

    @Override
    public void pathfind(int pathTarget) {
        int costType = this.unit.type.flowfieldPathType;
        Tile tile = this.unit.tileOn();
        if (tile == null || RVars.pathfinderCustom == null) return;

        Tile targetTile = RVars.pathfinderCustom.getTargetTileDodge(
                tile,
                RVars.pathfinderCustom.getField(this.unit.team, costType, pathTarget),
                DodgeTile
        );

        Tile nearDanger = closestDanger();

        if (nearDanger != null) {
            float distance = nearDanger.dst(tile);
            if (distance < 80f) {
                Tile safeTarget = getClosestTarget(15, nearDanger, targetTile, unit);
                if (safeTarget != null) {
                    targetTile = safeTarget;
                } else {
                    targetTile = getEdgeEscapeTile();
                }

                if (targetTile == null) {
                    DodgeTile.remove(nearDanger);
                }
            }
        }

        if (targetTile != null && tile != targetTile) {
            if (costType != 2 || targetTile.floor().isLiquid) {
                this.unit.movePref(vec.trns(
                        this.unit.angleTo(targetTile.worldx(), targetTile.worldy()),
                        this.unit.speed()
                ));
            }
        }
    }
}
