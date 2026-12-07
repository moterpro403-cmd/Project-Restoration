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
 * Matte bio-carrier AI: picks up stranded Vesicles, flanks threat zones via routeAirTo(),
 * and air-drops them beside safe unclaimed steam vents to expand the colony across barriers.
 */
public class HelperBlobAI extends NeoplasmAIController {

    int stage = 2;
    float timer = 0f;
    @Nullable
    Tile landingTile;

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
            } else if (stage == 0 || stage == 2) {
                stage = 1;
            }
        }
        super.updateUnit();
    }

    @Nullable
    public Tile getEmptyLand(int range) {
        int maxRadius = Math.min(Math.max(range, 1), 16);
        int cx = unit.tileX();
        int cy = unit.tileY();

        for (int r = 0; r <= maxRadius; r++) {
            Tile best = null;
            float bestDst2 = Float.MAX_VALUE;
            for (int dy = -r; dy <= r; dy++) {
                for (int dx = -r; dx <= r; dx++) {
                    if (Math.abs(dx) != r && Math.abs(dy) != r) continue;
                    Tile tile = Vars.world.tile(cx + dx, cy + dy);
                    if (tile != null
                            && tile.block() == Blocks.air
                            && tile.floor() != null
                            && !tile.floor().isLiquid
                            && !tile.floor().isDeep()) {
                        float dst2 = unit.dst2(tile.worldx(), tile.worldy());
                        if (dst2 < bestDst2) {
                            bestDst2 = dst2;
                            best = tile;
                        }
                    }
                }
            }
            if (best != null) return best;
        }
        return null;
    }

    @Override
    public void updateMovement() {
        if (timer > 0f) {
            timer -= delta;
            super.updateMovement();
            return;
        }

        if (unit instanceof PayloadUnit payloadUnit) {
            if (stage == 2) {
                // Prioritize stranded vesicles first, otherwise ferry any vesicle toward distant vents.
                Unit blob = Units.closest(unit.team, unit.x, unit.y, u -> u.controller() instanceof SteamHugAI hug && hug.isStucked());
                if (blob == null) {
                    blob = Units.closest(unit.team, unit.x, unit.y, u -> u.type == RUnitTypes.blob);
                }
                if (blob != null) {
                    routeAirTo(blob.x(), blob.y());
                    if (unit.within(blob, unit.hitSize + 6f)) {
                        payloadUnit.pickup(blob);
                    }
                }
            } else if (stage == 1) {
                Tile vent = getClosestVent(true);
                if (vent == null) vent = getClosestVent(false);
                if (vent != null) {
                    if (!unit.within(vent, 40f)) {
                        routeAirTo(vent.worldx(), vent.worldy());
                    } else {
                        stage = 3;
                    }
                }
            } else if (stage == 3 && payloadUnit.payloads.size > 0 && payloadUnit.payloads.first() instanceof UnitPayload) {
                Tile on = unit.tileOn();
                if (on != null
                        && on.block() == Blocks.air
                        && on.floor() != null
                        && !on.floor().isLiquid
                        && !on.floor().isDeep()) {
                    payloadUnit.dropLastPayload();
                    timer = 15f;
                    stage = 2;
                    landingTile = null;
                } else {
                    landingTile = getEmptyLand(14);
                    if (landingTile != null) stage = 4;
                }
            } else if (stage == 4) {
                if (landingTile == null || landingTile.block() != Blocks.air) {
                    stage = 3;
                } else if (!unit.within(landingTile, unit.hitSize)) {
                    routeAirTo(landingTile.worldx(), landingTile.worldy());
                } else {
                    stage = 3;
                }
            }
        }
        faceMovement();
        super.updateMovement();
    }
}
