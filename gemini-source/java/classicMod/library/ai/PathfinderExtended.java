/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.Events
 *  arc.math.geom.Geometry
 *  arc.math.geom.Point2
 *  arc.struct.IntSeq
 *  arc.struct.Seq
 *  mindustry.Vars
 *  mindustry.ai.Pathfinder
 *  mindustry.ai.Pathfinder$Flowfield
 *  mindustry.content.Blocks
 *  mindustry.game.EventType$WorldLoadEvent
 *  mindustry.world.Tile
 *  mindustry.world.meta.Attribute
 */
package classicMod.library.ai;

import arc.Events;
import arc.math.geom.Geometry;
import arc.math.geom.Point2;
import arc.struct.IntSeq;
import arc.struct.Seq;
import classicMod.content.RVars;
import java.util.HashSet;
import mindustry.Vars;
import mindustry.ai.Pathfinder;
import mindustry.content.Blocks;
import mindustry.game.EventType;
import mindustry.world.Tile;
import mindustry.world.meta.Attribute;

public class PathfinderExtended
extends Pathfinder {
    public static final int fieldVent = 1;
    public static final int fieldOres = 2;
    public static Seq<Tile> SteamVents = new Seq();
    public static Seq<Tile> Ores = new Seq();
    private static boolean preloaded = false;
    private static boolean fieldsAdded = false;

    public static void refreshWorldTiles() {
        SteamVents.clear();
        Ores.clear();
        if (Vars.world == null || Vars.world.tiles == null) {
            return;
        }
        for (Tile tile : Vars.world.tiles) {
            if (tile == null || tile.floor() == null) continue;
            if (tile.drop() != null && RVars.canDrill(tile.drop()) || tile.wallDrop() != null && RVars.canDrill(tile.wallDrop())) {
                Ores.add((Object)tile);
            }
            if (tile.block() != Blocks.air || !(tile.floor().attributes.get(Attribute.steam) >= 1.0f)) continue;
            float steam = 0.0f;
            for (int dy = -1; dy < 2; ++dy) {
                for (int dx = -1; dx < 2; ++dx) {
                    Tile vents = Vars.world.tile(tile.x + dx, tile.y + dy);
                    if (vents == null || vents.floor() == null || vents.floor().attributes.get(Attribute.steam) <= 0.0f) continue;
                    steam += vents.floor().attributes.get(Attribute.steam);
                }
            }
            if (!(steam >= 9.0f)) continue;
            SteamVents.add((Object)tile);
        }
    }

    public static void preloadAddons() {
        if (preloaded) {
            return;
        }
        preloaded = true;
        Events.on(EventType.WorldLoadEvent.class, event -> PathfinderExtended.refreshWorldTiles());
    }

    public static void addonFieldTypes() {
        if (fieldsAdded) {
            return;
        }
        fieldsAdded = true;
        fieldTypes.add(SteamVentField::new);
        fieldTypes.add(OresField::new);
    }

    public static class OresField
    extends Pathfinder.Flowfield {
        public OresField() {
            this.refreshRate = 900;
        }

        protected void getPositions(IntSeq out) {
            HashSet<Integer> added = new HashSet<Integer>();
            for (Tile ore : Ores) {
                if (ore == null || ore.floor() == null) continue;
                if (!(ore.build != null || ore.solid() && ore.block() != Blocks.air || ore.drop() == null || !RVars.canDrill(ore.drop()) || ore.floor().isDeep() || ore.floor().isLiquid || ore.floor().liquidDrop != null || !added.add(ore.array()))) {
                    out.add(ore.array());
                }
                if (ore.build != null || ore.wallDrop() == null || !RVars.canDrill(ore.wallDrop())) continue;
                for (Point2 dir : Geometry.d4) {
                    Tile approach = Vars.world.tile(ore.x + dir.x, ore.y + dir.y);
                    if (approach == null || approach.build != null || approach.solid() || approach.floor() == null || approach.floor().isDeep() || approach.floor().isLiquid || approach.floor().liquidDrop != null || !added.add(approach.array())) continue;
                    out.add(approach.array());
                }
            }
        }
    }

    public static class SteamVentField
    extends Pathfinder.Flowfield {
        public SteamVentField() {
            this.refreshRate = 900;
        }

        protected void getPositions(IntSeq out) {
            for (Tile tile : SteamVents) {
                if (tile == null || tile.floor() == null || tile.floor().attributes.get(Attribute.steam) <= 0.0f || tile.build != null && tile.build.team == this.team) continue;
                float steam = 0.0f;
                for (int dy = -1; dy < 2; ++dy) {
                    for (int dx = -1; dx < 2; ++dx) {
                        Tile vents = Vars.world.tile(tile.x + dx, tile.y + dy);
                        if (vents == null || vents.floor() == null || vents.build != null && vents.build.team == this.team || vents.floor().attributes.get(Attribute.steam) <= 0.0f) continue;
                        steam += vents.floor().attributes.get(Attribute.steam);
                    }
                }
                if (!(steam >= 9.0f)) continue;
                out.add(tile.array());
            }
        }
    }
}

