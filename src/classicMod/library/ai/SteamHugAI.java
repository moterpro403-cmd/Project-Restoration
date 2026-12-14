package classicMod.library.ai;

import arc.util.*;
import classicMod.content.*;
import classicMod.library.blocks.neoplasiaBlocks.CausticHeart;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmBlock;
import mindustry.Vars;
import mindustry.world.Tile;
import mindustry.world.meta.Attribute;

public class SteamHugAI extends NeoplasmAIController {

    boolean stucked = false;
    private float ageTicks = 0f;
    private float stuckTimer = 0f;
    private float lastCheckX = -1f, lastCheckY = -1f;

    @Nullable
    Tile targetDestination;

    public boolean isStucked() {
        return stucked;
    }

    @Override
    public void updateMovement() {
        ageTicks += Time.delta;
        Tile closestVent = getClosestVent();
        if (closestVent != null) {
            targetDestination = closestVent;
            if (unit.within(closestVent, 56f) && moveTowardGroundSafe(closestVent.worldx(), closestVent.worldy(), 1.0f, true)) {
                stucked = false;
            } else {
                pathfind(PathfinderCustom.fieldVent);
            }

            // Track real movement progress so vesicles blocked by cliffs/water call a Matte airlift!
            if (lastCheckX < 0f) {
                lastCheckX = unit.x;
                lastCheckY = unit.y;
            } else {
                stuckTimer += Time.delta;
                if (stuckTimer >= 90f) {
                    if (ageTicks >= 45f && unit.within(lastCheckX, lastCheckY, 12f)) {
                        stucked = true;
                    } else {
                        stucked = false;
                    }
                    lastCheckX = unit.x;
                    lastCheckY = unit.y;
                    stuckTimer = 0f;
                }
            }
        } else {
            ignore = true;
            if (!Vars.net.client()) {
                unit.kill();
            }
            return;
        }

        faceMovement();
        Tile tile = unit.tileOn();
        if (!Vars.net.client()
                && tile != null && tile.floor() != null
                && tile.floor().attributes.get(Attribute.steam) >= 1f
                && !(tile.build instanceof CausticHeart.HeartBuilding)
                && tile.build == null && !tile.solid()) {
            ignore = true;
            NeoplasmBlock.setTileSynced(tile, RBlocks.cord, unit.team);
            unit.kill();
        }
    }

    @Override
    public void pathfind(int pathTarget) {
        int costType = this.unit.type.flowfieldPathType;
        Tile tile = this.unit.tileOn();
        if (tile == null || RVars.pathfinderCustom == null) {
            if (ageTicks >= 45f) stucked = true;
            return;
        }

        PathfinderCustom.Flowfield field = RVars.pathfinderCustom.getField(this.unit.team, costType, pathTarget);
        Tile targetTile = field != null ? selectThreatAwareStep(tile, field, NeoplasmSettings.globalDeathAvoidance) : null;

        if (targetTile == null || tile == targetTile) {
            if (ageTicks >= 45f) stucked = true;
            return;
        }

        if (costType != PathfinderCustom.costNaval || targetTile.floor().isLiquid) {
            this.unit.movePref(vec.trns(
                    this.unit.angleTo(targetTile.worldx(), targetTile.worldy()),
                    this.unit.speed()
            ));
        }
    }
}
