/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.math.Mathf
 *  arc.math.geom.Position
 *  arc.util.Nullable
 *  arc.util.Time
 *  mindustry.Vars
 *  mindustry.content.Blocks
 *  mindustry.entities.Units
 *  mindustry.entities.units.UnitController
 *  mindustry.game.Team
 *  mindustry.gen.PayloadUnit
 *  mindustry.gen.Unit
 *  mindustry.world.Tile
 *  mindustry.world.blocks.payloads.Payload
 *  mindustry.world.blocks.payloads.UnitPayload
 *  mindustry.world.meta.Attribute
 */
package classicMod.library.ai;

import arc.math.Mathf;
import arc.math.geom.Position;
import arc.util.Nullable;
import arc.util.Time;
import classicMod.content.RUnitTypes;
import classicMod.library.ai.NeoplasmAIController;
import classicMod.library.ai.PathfinderExtended;
import classicMod.library.ai.SteamHugAI;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import mindustry.Vars;
import mindustry.content.Blocks;
import mindustry.entities.Units;
import mindustry.entities.units.UnitController;
import mindustry.game.Team;
import mindustry.gen.PayloadUnit;
import mindustry.gen.Unit;
import mindustry.world.Tile;
import mindustry.world.blocks.payloads.Payload;
import mindustry.world.blocks.payloads.UnitPayload;
import mindustry.world.meta.Attribute;

public class HelperBlobAI
extends NeoplasmAIController {
    int stage = 2;
    float timer = 0.0f;
    @Nullable
    Tile landingTile;

    private boolean carryingBlob(PayloadUnit payloadUnit) {
        for (Payload payload : payloadUnit.payloads()) {
            UnitPayload unitPayload;
            if (!(payload instanceof UnitPayload) || (unitPayload = (UnitPayload)payload).content() != RUnitTypes.blob) continue;
            return true;
        }
        return false;
    }

    public void updateUnit() {
        Unit unit = this.unit;
        if (unit instanceof PayloadUnit) {
            PayloadUnit payloadUnit = (PayloadUnit)unit;
            boolean hasBlob = this.carryingBlob(payloadUnit);
            if (!hasBlob) {
                this.stage = 2;
                this.landingTile = null;
            } else if (this.stage == 0 || this.stage == 2) {
                this.stage = 1;
            }
        }
        super.updateUnit();
    }

    @Nullable
    public Tile getEmptyLand(int range) {
        int maxRadius = Math.min(Math.max(range, 1), 24);
        int cx = this.unit.tileX();
        int cy = this.unit.tileY();
        for (int r = 0; r <= maxRadius; ++r) {
            Tile best = null;
            float bestDst2 = Float.MAX_VALUE;
            for (int dy = -r; dy <= r; ++dy) {
                for (int dx = -r; dx <= r; ++dx) {
                    float dst2;
                    Tile tile;
                    if (Math.abs(dx) != r && Math.abs(dy) != r || (tile = Vars.world.tile(cx + dx, cy + dy)) == null || tile.block() != Blocks.air || tile.floor() == null || tile.floor().isLiquid || tile.floor().isDeep() || !((dst2 = this.unit.dst2(tile.worldx(), tile.worldy())) < bestDst2)) continue;
                    bestDst2 = dst2;
                    best = tile;
                }
            }
            if (best == null) continue;
            return best;
        }
        return null;
    }

    private boolean isBlobAlreadyAtOpenVent(Unit u) {
        Tile closestVent = null;
        float bestD2 = 4096.0f;
        for (Tile v : PathfinderExtended.SteamVents) {
            float d2;
            if (v == null || v.block() != Blocks.air || v.floor() == null || v.floor().attributes.get(Attribute.steam) < 1.0f || !((d2 = u.dst2(v.worldx(), v.worldy())) < bestD2)) continue;
            bestD2 = d2;
            closestVent = v;
        }
        return closestVent != null;
    }

    public void updateMovement() {
        if (this.timer > 0.0f) {
            this.timer -= Time.delta;
            super.updateMovement();
            return;
        }
        Unit unit = this.unit;
        if (unit instanceof PayloadUnit) {
            PayloadUnit payloadUnit = (PayloadUnit)unit;
            if (!this.carryingBlob(payloadUnit) && this.tryRetreatToSanctuary()) {
                this.faceMovement();
                return;
            }
            if (this.stage == 2) {
                Unit blob = Units.closest((Team)this.unit.team, (float)this.unit.x, (float)this.unit.y, u -> {
                    SteamHugAI hug;
                    UnitController patt3814$temp = u.controller();
                    return patt3814$temp instanceof SteamHugAI && (hug = (SteamHugAI)patt3814$temp).isStucked();
                });
                if (blob == null) {
                    blob = Units.closest((Team)this.unit.team, (float)this.unit.x, (float)this.unit.y, u -> u.type == RUnitTypes.blob && !this.isBlobAlreadyAtOpenVent((Unit)u));
                }
                if (blob != null) {
                    this.routeAirTo(blob.x(), blob.y());
                    if (this.unit.within((Position)blob, this.unit.hitSize + 6.0f)) {
                        payloadUnit.pickup(blob);
                    }
                } else {
                    NeoplasmColonyManager.ColonyState state = NeoplasmColonyManager.get(this.unit.team);
                    if (state != null && state.sanctX >= 0.0f) {
                        float ang = Time.time * 0.018f + (float)(this.unit.id % 6);
                        float ox = state.sanctX + Mathf.cos((float)ang) * 76.0f;
                        float oy = state.sanctY + Mathf.sin((float)ang) * 76.0f;
                        this.routeAirTo(ox, oy);
                    }
                }
            } else if (this.stage == 1) {
                Tile vent = this.getClosestVent(true);
                if (vent == null) {
                    vent = this.getClosestVent(false);
                }
                if (vent != null) {
                    if (!this.unit.within((Position)vent, 40.0f)) {
                        this.routeAirTo(vent.worldx(), vent.worldy());
                    } else {
                        this.stage = 3;
                    }
                }
            } else if (this.stage == 3 && payloadUnit.payloads.size > 0 && payloadUnit.payloads.first() instanceof UnitPayload) {
                Tile on = this.unit.tileOn();
                if (on != null && on.block() == Blocks.air && on.floor() != null && !on.floor().isLiquid && !on.floor().isDeep()) {
                    payloadUnit.dropLastPayload();
                    this.timer = 15.0f;
                    this.stage = 2;
                    this.landingTile = null;
                } else {
                    this.landingTile = this.getEmptyLand(14);
                    if (this.landingTile == null) {
                        this.landingTile = this.getEmptyLand(24);
                    }
                    this.stage = this.landingTile != null ? 4 : 1;
                }
            } else if (this.stage == 4) {
                if (this.landingTile == null || this.landingTile.block() != Blocks.air) {
                    this.stage = 3;
                } else if (!this.unit.within((Position)this.landingTile, this.unit.hitSize)) {
                    this.routeAirTo(this.landingTile.worldx(), this.landingTile.worldy());
                } else {
                    this.stage = 3;
                }
            }
        }
        this.faceMovement();
        super.updateMovement();
    }
}

