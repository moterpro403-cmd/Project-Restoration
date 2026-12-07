package classicMod.library.ai;

import arc.util.*;
import classicMod.content.RUnitTypes;
import mindustry.Vars;
import mindustry.content.Blocks;
import mindustry.entities.Units;
import mindustry.gen.*;
import mindustry.world.*;
import mindustry.world.blocks.payloads.UnitPayload;

import static arc.util.Time.delta;

/**
 * Payload carrier AI (Matte Carrier & Spore Carrier) that rescues stalled
 * Vesicles/Blobs and ferries them to clear ground near unclaimed steam vents.
 */
public class HelperBlobAI extends NeoplasmAIController {

    private static final float dropRangeWorld = 48f; // 6 tiles from target vent
    private static final int landingSearchTiles = 8;

    int stage = 2;
    float timer = 0f;
    @Nullable
    private Tile landingTile;

    private boolean carryingBlob(PayloadUnit payloadUnit) {
        for (var payload : payloadUnit.payloads()) {
            if (payload instanceof UnitPayload unitPayload && unitPayload.content() == RUnitTypes.blob) {
                return true;
            }
        }
        return false;
    }

    @Override
    public void updateUnit() {
        if (unit instanceof PayloadUnit payloadUnit) {
            boolean hasBlob = carryingBlob(payloadUnit);
            if (!hasBlob) {
                stage = 2;
                landingTile = null;
            } else if (stage == 2 || stage == 0) {
                // Only transition to ferrying once when a blob is picked up;
                // preserve stage 3/4 landing state across frames.
                stage = 1;
                landingTile = null;
            }
        }
        super.updateUnit();
    }

    /**
     * Finds the closest dry, unobstructed landing tile within {@code radiusTiles}
     * tiles of the carrier (symmetric, zero Seq allocation).
     */
    @Nullable
    public Tile getEmptyLand(int radiusTiles) {
        if (Vars.world == null || unit == null) return null;
        int r = Math.max(1, Math.min(radiusTiles, 16));
        int ux = unit.tileX();
        int uy = unit.tileY();

        Tile best = null;
        float bestDst2 = Float.MAX_VALUE;
        for (int dy = -r; dy <= r; dy++) {
            for (int dx = -r; dx <= r; dx++) {
                Tile tile = Vars.world.tile(ux + dx, uy + dy);
                if (tile != null
                        && tile.block() == Blocks.air
                        && tile.build == null
                        && tile.floor() != null
                        && !tile.floor().isDeep()
                        && !tile.floor().isLiquid) {
                    float d2 = unit.dst2(tile.worldx(), tile.worldy());
                    if (d2 < bestDst2) {
                        bestDst2 = d2;
                        best = tile;
                    }
                }
            }
        }
        return best;
    }

    private boolean canDropHere() {
        Tile on = unit.tileOn();
        return on != null
                && on.block() == Blocks.air
                && on.build == null
                && on.floor() != null
                && !on.floor().isDeep()
                && !on.floor().isLiquid;
    }

    @Override
    public void updateMovement() {
        Unit blob = Units.closest(unit.team, unit.x, unit.y,
                u -> u.controller() instanceof SteamHugAI hug && hug.stucked);
        Tile targetTile = getClosestVent(true);
        Tile desired = (stage == 2 && blob != null) ? blob.tileOn()
                : (stage == 4 && landingTile != null ? landingTile : targetTile);

        if (desired != null && (applyStrategicTarget(desired, 32f, PathfinderCustom.costNone)
                || avoidNearbyDanger(desired))) {
            super.updateMovement();
            return;
        }

        if (unit instanceof PayloadUnit payloadUnit && timer <= 0f) {
            if (stage == 2 && blob != null) {
                unit.movePref(vec.trns(this.unit.angleTo(blob.x(), blob.y()), this.unit.speed()));
                if (unit.within(blob, unit.hitSize)) {
                    payloadUnit.pickup(blob);
                }
            } else if (stage == 1 && targetTile != null) {
                if (!unit.within(targetTile, dropRangeWorld)) {
                    unit.movePref(vec.trns(this.unit.angleTo(targetTile.worldx(), targetTile.worldy()), this.unit.speed()));
                } else {
                    stage = 3;
                }
            }

            if (stage == 3 && payloadUnit.payloads.size > 0
                    && payloadUnit.payloads.first() instanceof UnitPayload) {
                if (canDropHere()) {
                    payloadUnit.dropLastPayload();
                    landingTile = null;
                    stage = 2;
                    timer = 15f;
                } else {
                    landingTile = getEmptyLand(landingSearchTiles);
                    if (landingTile != null) stage = 4;
                }
            }

            if (stage == 4) {
                if (landingTile == null || landingTile.build != null || landingTile.block() != Blocks.air) {
                    landingTile = getEmptyLand(landingSearchTiles);
                    if (landingTile == null) stage = 1;
                } else if (!unit.within(landingTile, unit.hitSize * 0.75f)) {
                    unit.movePref(vec.trns(this.unit.angleTo(landingTile.worldx(), landingTile.worldy()), this.unit.speed()));
                } else {
                    stage = 3;
                }
            }
        } else {
            timer = Math.max(0f, timer - delta);
        }
        super.updateMovement();
    }
}
