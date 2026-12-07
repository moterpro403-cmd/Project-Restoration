package classicMod.library.ai;

import arc.Events;
import arc.math.geom.Geometry;
import arc.math.geom.QuadTree;
import arc.struct.*;
import classicMod.content.RVars;
import classicMod.library.blocks.legacyBlocks.LegacyCommandCenter;
import mindustry.Vars;
import mindustry.ai.Pathfinder;
import mindustry.content.Blocks;
import mindustry.game.EventType;
import mindustry.gen.Building;
import mindustry.world.*;
import mindustry.world.meta.Attribute;

import java.util.HashSet;

public class PathfinderExtended extends Pathfinder {
    public static final int fieldVent = 1, fieldCommandCenter = 2, fieldOres = 3;

    public static Seq<Tile> SteamVents = new Seq<>();
    public static Seq<Tile> Ores = new Seq<>();

    private static boolean preloaded = false;
    private static boolean fieldsAdded = false;

    public PathfinderExtended() {}

    public static class SteamVentField extends Flowfield {

        public SteamVentField() {
            refreshRate = 900; // for optimization
        }

        @Override
        protected void getPositions(IntSeq out) {
            for (Tile tile : SteamVents) {
                if (tile == null || tile.floor() == null
                        || tile.floor().attributes.get(Attribute.steam) <= 0f) continue;
                // Skip vents already claimed by our own team, but KEEP vents occupied by enemy
                // structures (e.g. player Turbine Condensers) so Neoplasm creep pushes onto them.
                if (tile.build != null && tile.build.team == team) continue;

                float steam = 0f;
                for (int dy = -1; dy < 2; dy++) {
                    for (int dx = -1; dx < 2; dx++) {
                        Tile vents = Vars.world.tile(tile.x + dx, tile.y + dy);
                        if (vents == null || vents.floor() == null
                                || (vents.build != null && vents.build.team == team)
                                || vents.floor().attributes.get(Attribute.steam) <= 0f) {
                            continue;
                        }
                        steam += vents.floor().attributes.get(Attribute.steam);
                    }
                }
                if (steam >= 9f) {
                    out.add(tile.array());
                }
            }
        }
    }

    public static class CommandCenterField extends Flowfield {

        public CommandCenterField() {}

        @Override
        protected void getPositions(IntSeq out) {
            if (team == null || team.data() == null || team.data().buildingTree == null) return;
            Seq<Building> builds = new Seq<>();
            QuadTree<Building> buildings = team.data().buildingTree;
            buildings.getObjects(builds);

            for (var build : builds) {
                if (build != null && build.team == team && build.tile != null
                        && build instanceof LegacyCommandCenter.LegacyCommandCenterBuild) {
                    out.add(build.tile.array());
                }
            }
        }
    }

    public static class OresField extends Flowfield {

        public OresField() {
            refreshRate = 900;
        }

        @Override
        protected void getPositions(IntSeq out) {
            HashSet<Integer> added = new HashSet<>();

            for (Tile ore : Ores) {
                if (ore == null || ore.floor() == null) continue;

                // Floor ore tiles can be covered directly by a Caustic drill.
                if (ore.build == null && ore.block() == Blocks.air
                        && RVars.CordCanDrill.contains(ore.drop())
                        && !ore.floor().isDeep() && !ore.floor().isLiquid && ore.floor().liquidDrop == null) {
                    if (added.add(ore.array())) out.add(ore.array());
                }

                // Wall deposits are mined by a drill placed on the adjacent empty tile.
                if (ore.build == null && ore.block().itemDrop != null
                        && RVars.CordCanDrill.contains(ore.wallDrop())) {
                    for (var direction : Geometry.d4) {
                        Tile approach = Vars.world.tile(ore.x + direction.x, ore.y + direction.y);
                        if (approach == null || approach.build != null
                                || approach.block() != Blocks.air || approach.floor() == null
                                || approach.floor().isDeep() || approach.floor().isLiquid
                                || approach.floor().liquidDrop != null) continue;
                        if (added.add(approach.array())) out.add(approach.array());
                    }
                }
            }
        }
    }

    public static void preloadAddons() {
        if (preloaded) return;
        preloaded = true;
        Events.on(EventType.WorldLoadEndEvent.class, event -> {
            SteamVents.clear();
            Ores.clear();
            if (Vars.world == null || Vars.world.tiles == null) return;
            for (Tile tile : Vars.world.tiles) {
                if (tile == null || tile.floor() == null) continue;
                if (tile.floor().attributes.get(Attribute.steam) >= 1f) {
                    float steam = 0f;
                    for (int dy = -1; dy < 2; dy++) {
                        for (int dx = -1; dx < 2; dx++) {
                            Tile vents = Vars.world.tile(tile.x + dx, tile.y + dy);
                            if (vents == null || vents.floor() == null
                                    || vents.floor().attributes.get(Attribute.steam) <= 0f) {
                                continue;
                            }
                            steam += vents.floor().attributes.get(Attribute.steam);
                        }
                    }
                    if (steam >= 9f) SteamVents.add(tile);
                }
                if (tile.floor().itemDrop != null || (tile.block() != null && tile.block().itemDrop != null)) {
                    Ores.add(tile);
                }
            }
        });
    }

    public static void addonFieldTypes() {
        if (fieldsAdded) return;
        fieldsAdded = true;
        fieldTypes.add(SteamVentField::new);
        fieldTypes.add(CommandCenterField::new);
        fieldTypes.add(OresField::new);
    }
}
