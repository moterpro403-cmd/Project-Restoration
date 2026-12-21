/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.math.geom.Position
 *  arc.util.Nullable
 *  arc.util.Time
 *  mindustry.Vars
 *  mindustry.world.Tile
 *  mindustry.world.meta.Attribute
 */
package classicMod.library.ai;

import arc.math.geom.Position;
import arc.util.Nullable;
import arc.util.Time;
import classicMod.content.NeoplasmSettings;
import classicMod.content.RBlocks;
import classicMod.content.RVars;
import classicMod.library.ai.NeoplasmAIController;
import classicMod.library.ai.PathfinderCustom;
import classicMod.library.blocks.neoplasiaBlocks.CausticHeart;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmBlock;
import mindustry.Vars;
import mindustry.world.Tile;
import mindustry.world.meta.Attribute;

public class SteamHugAI
extends NeoplasmAIController {
    boolean stucked = false;
    private float ageTicks = 0.0f;
    private float stuckTimer = 0.0f;
    private float lastCheckX = -1.0f;
    private float lastCheckY = -1.0f;
    @Nullable
    Tile targetDestination;

    public boolean isStucked() {
        return this.stucked;
    }

    public void updateMovement() {
        this.ageTicks += Time.delta;
        Tile closestVent = this.getClosestVent();
        if (closestVent != null) {
            this.targetDestination = closestVent;
            if (this.unit.within((Position)closestVent, 56.0f) && this.moveTowardGroundSafe(closestVent.worldx(), closestVent.worldy(), 1.0f, true)) {
                this.stucked = false;
            } else {
                this.pathfind(1);
            }
            if (this.lastCheckX < 0.0f) {
                this.lastCheckX = this.unit.x;
                this.lastCheckY = this.unit.y;
            } else {
                this.stuckTimer += Time.delta;
                if (this.stuckTimer >= 90.0f) {
                    this.stucked = this.ageTicks >= 45.0f && this.unit.within(this.lastCheckX, this.lastCheckY, 12.0f);
                    this.lastCheckX = this.unit.x;
                    this.lastCheckY = this.unit.y;
                    this.stuckTimer = 0.0f;
                }
            }
        } else {
            this.ignore = true;
            if (!Vars.net.client()) {
                this.unit.kill();
            }
            return;
        }
        this.faceMovement();
        Tile tile = this.unit.tileOn();
        if (!Vars.net.client() && tile != null && tile.floor() != null && tile.floor().attributes.get(Attribute.steam) >= 1.0f && !(tile.build instanceof CausticHeart.HeartBuilding) && tile.build == null && !tile.solid()) {
            this.ignore = true;
            NeoplasmBlock.setTileSynced(tile, RBlocks.cord, this.unit.team);
            this.unit.kill();
        }
    }

    @Override
    public void pathfind(int pathTarget) {
        Tile targetTile;
        int costType = this.unit.type.flowfieldPathType;
        Tile tile = this.unit.tileOn();
        if (tile == null || RVars.pathfinderCustom == null) {
            if (this.ageTicks >= 45.0f) {
                this.stucked = true;
            }
            return;
        }
        PathfinderCustom.Flowfield field = RVars.pathfinderCustom.getField(this.unit.team, costType, pathTarget);
        Tile tile2 = targetTile = field != null ? this.selectThreatAwareStep(tile, field, NeoplasmSettings.globalDeathAvoidance) : null;
        if (targetTile == null || tile == targetTile) {
            if (this.ageTicks >= 45.0f) {
                this.stucked = true;
            }
            return;
        }
        if (costType != 2 || targetTile.floor().isLiquid) {
            this.unit.movePref(vec.trns(this.unit.angleTo(targetTile.worldx(), targetTile.worldy()), this.unit.speed()));
        }
    }
}

