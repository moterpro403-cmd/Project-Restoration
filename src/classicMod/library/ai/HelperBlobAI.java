package classicMod.library.ai;

import arc.math.Mathf;
import arc.util.*;
import classicMod.content.RUnitTypes;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import mindustry.Vars;
import mindustry.content.Blocks;
import mindustry.entities.Units;
import mindustry.gen.*;
import mindustry.world.*;
import mindustry.world.blocks.payloads.UnitPayload;
import mindustry.world.meta.Attribute;

import static arc.util.Time.delta;

/**
 * Matte bio-carrier AI: picks up stranded Vesicles, flanks threat zones via routeAirTo(),
 * retreats to sanctuary if heavily damaged, and air-drops Vesicles beside safe unclaimed steam vents.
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
        int maxRadius = Math.min(Math.max(range, 1), 24);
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

    private boolean isBlobAlreadyAtOpenVent(Unit u) {
        Tile closestVent = null;
        float bestD2 = 64f * 64f;
        for (Tile v : PathfinderExtended.SteamVents) {
            if (v == null || v.block() != Blocks.air || v.floor() == null) continue;
            if (v.floor().attributes.get(Attribute.steam) < 1f) continue;
            float d2 = u.dst2(v.worldx(), v.worldy());
            if (d2 < bestD2) {
                bestD2 = d2;
                closestVent = v;
            }
        }
        return closestVent != null;
    }

    @Override
    public void updateMovement() {
        if (timer > 0f) {
            timer -= delta;
            super.updateMovement();
            return;
        }

        if (unit instanceof PayloadUnit payloadUnit) {
            if (!carryingBlob(payloadUnit) && tryRetreatToSanctuary()) {
                faceMovement();
                return;
            }

            if (stage == 2) {
                // Prioritize stranded vesicles first, then ferry vesicles not already beside an open vent.
                Unit blob = Units.closest(unit.team, unit.x, unit.y,
                        u -> u.controller() instanceof SteamHugAI hug && hug.isStucked());
                if (blob == null) {
                    blob = Units.closest(unit.team, unit.x, unit.y,
                            u -> u.type == RUnitTypes.blob && !isBlobAlreadyAtOpenVent(u));
                }
                if (blob != null) {
                    routeAirTo(blob.x(), blob.y());
                    if (unit.within(blob, unit.hitSize + 6f)) {
                        payloadUnit.pickup(blob);
                    }
                } else {
                    // Orbit smoothly around colony sanctuary while waiting for fresh Vesicles.
                    NeoplasmColonyManager.ColonyState state = NeoplasmColonyManager.get(unit.team);
                    if (state != null && state.sanctX >= 0f) {
                        float ang = Time.time * 0.018f + (unit.id % 6);
                        float ox = state.sanctX + Mathf.cos(ang) * 76f;
                        float oy = state.sanctY + Mathf.sin(ang) * 76f;
                        routeAirTo(ox, oy);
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
                    if (landingTile == null) landingTile = getEmptyLand(24);
                    if (landingTile != null) {
                        stage = 4;
                    } else {
                        stage = 1;
                    }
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
