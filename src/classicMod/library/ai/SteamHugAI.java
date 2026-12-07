package classicMod.library.ai;

import arc.math.Mathf;
import arc.util.Time;
import classicMod.content.RBlocks;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmBlock;
import mindustry.Vars;
import mindustry.ai.Pathfinder;
import mindustry.content.Liquids;
import mindustry.entities.Puddles;
import mindustry.world.Tile;
import mindustry.world.meta.Attribute;

/**
 * Vesicle/Blob AI: crawls toward unoccupied steam vents to colonize them with
 * living Caustic Cords while leaving a subtle Neoplasm puddle trail. When no
 * unclaimed vents remain, rams enemy structures along the core flowfield
 * (matching Anuke's Vesicle design).
 */
public class SteamHugAI extends NeoplasmAIController {
    boolean stucked = false;
    private float trailTimer = 0f;

    @Override
    public void updateMovement() {
        Tile closestVent = getClosestVent();
        if (closestVent != null) {
            pathfind(PathfinderExtended.fieldVent);
        } else {
            // No unclaimed vents remain; advance toward enemy structures to ram them.
            pathfind(Pathfinder.fieldCore);
        }

        faceMovement();
        Tile tile = unit.tileOn();
        if (tile != null && tile.floor() != null) {
            // Leave a light periodic Neoplasm puddle trail while moving on dry ground.
            if (!tile.floor().isLiquid && unit.vel.len2() > 0.04f) {
                trailTimer += Time.delta;
                if (trailTimer >= 24f) {
                    trailTimer = 0f;
                    if (Mathf.chance(0.5f)) {
                        Puddles.deposit(tile, Liquids.neoplasm, 4f);
                    }
                }
            }

            // Colonize an exposed empty steam vent tile cleanly on the authoritative host.
            if (!(Vars.net != null && Vars.net.client())
                    && tile.floor().attributes.get(Attribute.steam) >= 1f
                    && tile.build == null) {
                ignore = true;
                NeoplasmBlock.setNeoplasmBlock(tile, RBlocks.cord, unit.team, 0);
                unit.kill();
            }
        }
    }

    @Override
    public void pathfind(int pathTarget) {
        stucked = false;
        int costType = unit.type.flowfieldPathType;
        Tile tile = unit.tileOn();
        if (tile == null) {
            stucked = true;
            return;
        }

        if (applyStrategicPathfind(pathTarget, false)) return;

        Tile targetTile = Vars.pathfinder.getTargetTile(
                tile, Vars.pathfinder.getField(unit.team, costType, pathTarget)
        );
        if (targetTile != null && tile != targetTile
                && (costType != 2 || (targetTile.floor() != null && targetTile.floor().isLiquid))) {
            unit.movePref(vec.trns(
                    unit.angleTo(targetTile.worldx(), targetTile.worldy()), unit.speed()
            ));
        } else {
            stucked = true;
        }
    }
}