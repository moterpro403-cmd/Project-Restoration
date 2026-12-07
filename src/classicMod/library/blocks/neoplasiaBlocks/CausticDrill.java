package classicMod.library.blocks.neoplasiaBlocks;

import arc.graphics.g2d.Draw;
import arc.math.Mathf;
import arc.struct.*;
import arc.util.*;
import arc.util.io.*;
import mindustry.Vars;
import mindustry.content.Fx;
import mindustry.entities.Effect;
import mindustry.game.Team;
import mindustry.gen.Building;
import mindustry.type.Item;
import mindustry.world.Tile;

import static classicMod.content.RVars.CordCanDrill;

public class CausticDrill extends NeoplasmBlock {

    protected final ObjectIntMap<Item> oreCount = new ObjectIntMap<>();
    protected final Seq<Item> itemArray = new Seq<>();

    public Effect drillEffect = Fx.mineHuge;

    @Nullable
    protected Item returnItem;
    protected int returnCount;

    public CausticDrill(String name) {
        super(name);

        hasItems = true;
    }

    @Override
    public boolean canPlaceOn(Tile tile, Team team, int rotation) {
        for (int r = 0; r < 4; r++) {
            for (int i = 0; i < this.size; ++i) {
                this.nearbySide(tile.x, tile.y, Mathf.mod(rotation + r, 4), i, Tmp.p1);
                Tile other = Vars.world.tile(Tmp.p1.x, Tmp.p1.y);
                if (other != null && other.solid()) {
                    Item drop = other.wallDrop();
                    if (drop != null && CordCanDrill.contains(drop)) {
                        return true;
                    }
                }
            }
        }

        if (this.isMultiblock()) {
            for (Tile other : tile.getLinkedTilesAs(this, tempTiles)) {
                if (this.canMine(other)) return true;
            }
            return false;
        } else {
            return this.canMine(tile);
        }
    }

    public boolean canMine(Tile tile) {
        if (tile != null && !tile.block().isStatic()) {
            Item drops = tile.drop();
            return drops != null && CordCanDrill.contains(drops);
        } else {
            return false;
        }
    }

    public Item getDrop(Tile tile) {
        return tile.drop();
    }

    protected void drillWall(Tile tile, int rotation) {
        for (int r = 0; r < 4; r++) {
            for (int i = 0; i < this.size; ++i) {
                this.nearbySide(tile.x, tile.y, Mathf.mod(rotation + r, 4), i, Tmp.p1);
                Tile other = Vars.world.tile(Tmp.p1.x, Tmp.p1.y);
                if (other != null && other.solid()) {
                    Item drop = other.wallDrop();
                    if (drop != null && CordCanDrill.contains(drop)) {
                        returnItem = drop;
                        return;
                    }
                }
            }
        }
    }

    protected void countOre(Tile tile) {
        returnItem = null;
        returnCount = 0;
        oreCount.clear();
        itemArray.clear();
        for (Tile other : tile.getLinkedTilesAs(this, tempTiles)) {
            if (canMine(other)) {
                oreCount.increment(getDrop(other), 0, 1);
            }
        }

        for (Item item : oreCount.keys()) {
            itemArray.add(item);
        }

        itemArray.sort((item1, item2) -> {
            int type = Boolean.compare(!item1.lowPriority, !item2.lowPriority);
            if (type != 0) {
                return type;
            } else {
                int amounts = Integer.compare(oreCount.get(item1, 0), oreCount.get(item2, 0));
                return amounts != 0 ? amounts : Integer.compare(item1.id, item2.id);
            }
        });
        if (itemArray.size != 0) {
            returnItem = itemArray.peek();
            returnCount = oreCount.get(itemArray.peek(), 0);
        }
    }

    public class CausticDrillBuild extends NeoplasmBuilding {

        public Item dominantItem;

        private void refreshDominantItem() {
            if (this.tile == null) return;
            CausticDrill.this.countOre(this.tile);
            if (CausticDrill.this.returnItem == null) CausticDrill.this.drillWall(tile, rotation);
            dominantItem = CausticDrill.this.returnItem;
        }

        @Override
        public void created() {
            super.created();
            refreshDominantItem();
        }

        @Override
        public void onProximityUpdate() {
            super.onProximityUpdate();
            refreshDominantItem();
        }

        @Override
        public boolean acceptItem(Building source, Item item) {
            return false;
        }

        @Override
        public boolean shouldAmbientSound() {
            return efficiency > 0.01F && items.total() < itemCapacity;
        }

        @Override
        public void draw() {
            drawBeat(1f, 1f, 0.25f);
            Draw.rect(region, x, y);
            Draw.reset();
        }

        @Override
        public void updateBeat() {
            if (dominantItem == null) refreshDominantItem();
            if (dominantItem != null && items.has(dominantItem)) {
                dump(dominantItem);
            }
            if (items.total() < itemCapacity) {
                if (Mathf.randomBoolean(0.75f) && dominantItem != null) {
                    drillEffect.at(x, y, dominantItem.color);
                    offload(dominantItem);
                }
            }
            super.updateBeat();
        }

        @Override
        public void write(Writes write) {
            super.write(write);

            write.i((dominantItem != null) ? dominantItem.id : -1);
        }

        @Override
        public void read(Reads read, byte revision) {
            super.read(read, revision);

            int id = read.i();
            dominantItem = (id <= -1) ? null : Vars.content.item(id);
        }
    }
}
