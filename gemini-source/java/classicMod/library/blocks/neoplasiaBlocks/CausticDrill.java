/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.Core
 *  arc.graphics.g2d.Draw
 *  arc.graphics.g2d.TextureRegion
 *  arc.math.Mathf
 *  arc.struct.ObjectIntMap
 *  arc.struct.Seq
 *  arc.util.Nullable
 *  arc.util.Tmp
 *  arc.util.io.Reads
 *  arc.util.io.Writes
 *  mindustry.Vars
 *  mindustry.content.Fx
 *  mindustry.entities.Effect
 *  mindustry.game.Team
 *  mindustry.gen.Building
 *  mindustry.graphics.Pal
 *  mindustry.type.Item
 *  mindustry.ui.Bar
 *  mindustry.world.Block
 *  mindustry.world.Tile
 *  mindustry.world.blocks.environment.StaticWall
 */
package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.graphics.g2d.Draw;
import arc.graphics.g2d.TextureRegion;
import arc.math.Mathf;
import arc.struct.ObjectIntMap;
import arc.struct.Seq;
import arc.util.Nullable;
import arc.util.Tmp;
import arc.util.io.Reads;
import arc.util.io.Writes;
import classicMod.content.RVars;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmBlock;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import mindustry.Vars;
import mindustry.content.Fx;
import mindustry.entities.Effect;
import mindustry.game.Team;
import mindustry.gen.Building;
import mindustry.graphics.Pal;
import mindustry.type.Item;
import mindustry.ui.Bar;
import mindustry.world.Block;
import mindustry.world.Tile;
import mindustry.world.blocks.environment.StaticWall;

public class CausticDrill
extends NeoplasmBlock {
    protected final ObjectIntMap<Item> oreCount = new ObjectIntMap();
    protected final Seq<Item> itemArray = new Seq();
    public Effect drillEffect = Fx.mineHuge;
    @Nullable
    protected Item returnItem;
    protected int returnCount;

    public CausticDrill(String name) {
        super(name);
        this.hasItems = true;
        this.itemCapacity = 10;
    }

    public void setBars() {
        super.setBars();
        this.addBar("extract", e -> new Bar(() -> e.dominantItem != null ? Core.bundle.format("bar.neoplasm-extract", new Object[]{e.dominantItem.localizedName}) : Core.bundle.get("bar.neoplasm-no-ore", "No ore"), () -> e.dominantItem != null ? e.dominantItem.color : Pal.neoplasmMid, () -> e.dominantItem != null ? Mathf.clamp((float)((float)e.items.total() / (float)Math.max(1, this.itemCapacity))) : 0.0f));
    }

    public boolean canPlaceOn(Tile tile, Team team, int rotation) {
        for (int r = 0; r < 4; ++r) {
            for (int i = 0; i < this.size; ++i) {
                Item drop;
                this.nearbySide(tile.x, tile.y, Mathf.mod((int)(rotation + r), (int)4), i, Tmp.p1);
                Tile other = Vars.world.tile(Tmp.p1.x, Tmp.p1.y);
                if (other == null || !other.solid() || (drop = other.wallDrop()) == null || !RVars.canDrill(drop)) continue;
                return true;
            }
        }
        if (this.isMultiblock()) {
            for (Tile other : tile.getLinkedTilesAs((Block)this, tempTiles)) {
                if (!this.canMine(other)) continue;
                return true;
            }
            return false;
        }
        return this.canMine(tile);
    }

    public boolean canMine(Tile tile) {
        if (tile != null && !(tile.block() instanceof StaticWall)) {
            Item drops = tile.drop();
            return drops != null && RVars.canDrill(drops);
        }
        return false;
    }

    public Item getDrop(Tile tile) {
        return tile.drop();
    }

    protected void drillWall(Tile tile, int rotation) {
        for (int r = 0; r < 4; ++r) {
            for (int i = 0; i < this.size; ++i) {
                Item drop;
                this.nearbySide(tile.x, tile.y, Mathf.mod((int)(rotation + r), (int)4), i, Tmp.p1);
                Tile other = Vars.world.tile(Tmp.p1.x, Tmp.p1.y);
                if (other == null || !other.solid() || (drop = other.wallDrop()) == null || !RVars.canDrill(drop)) continue;
                this.returnItem = drop;
                return;
            }
        }
    }

    protected void countOre(Tile tile) {
        this.returnItem = null;
        this.returnCount = 0;
        this.oreCount.clear();
        this.itemArray.clear();
        for (Tile other : tile.getLinkedTilesAs((Block)this, tempTiles)) {
            if (!this.canMine(other)) continue;
            this.oreCount.increment((Object)this.getDrop(other), 0, 1);
        }
        for (Item item : this.oreCount.keys()) {
            this.itemArray.add((Object)item);
        }
        this.itemArray.sort((item1, item2) -> {
            int type = Boolean.compare(!item1.lowPriority, !item2.lowPriority);
            if (type != 0) {
                return type;
            }
            int amounts = Integer.compare(this.oreCount.get(item1, 0), this.oreCount.get(item2, 0));
            return amounts != 0 ? amounts : Integer.compare(item1.id, item2.id);
        });
        if (this.itemArray.size != 0) {
            this.returnItem = (Item)this.itemArray.peek();
            this.returnCount = this.oreCount.get((Object)((Item)this.itemArray.peek()), 0);
        }
    }

    public class CausticDrillBuild
    extends NeoplasmBlock.NeoplasmBuilding {
        public Item dominantItem;
        private int extractBeat;

        public CausticDrillBuild() {
            super(CausticDrill.this);
            this.extractBeat = 0;
        }

        private void refreshDominantItem() {
            if (this.tile == null) {
                return;
            }
            CausticDrill.this.countOre(this.tile);
            if (CausticDrill.this.returnItem == null) {
                CausticDrill.this.drillWall(this.tile, this.rotation);
            }
            this.dominantItem = CausticDrill.this.returnItem;
        }

        public void created() {
            super.created();
            this.refreshDominantItem();
        }

        public void onProximityUpdate() {
            super.onProximityUpdate();
            this.refreshDominantItem();
        }

        public boolean acceptItem(Building source, Item item) {
            return false;
        }

        public boolean shouldAmbientSound() {
            return this.efficiency > 0.01f && this.items.total() < CausticDrill.this.itemCapacity;
        }

        @Override
        public void draw() {
            this.drawBeat(1.0f, 1.0f, 0.25f);
            Draw.rect((TextureRegion)CausticDrill.this.region, (float)this.x, (float)this.y);
            Draw.reset();
        }

        @Override
        public void update() {
            super.update();
            if (this.grown && this.dominantItem != null && this.items.has(this.dominantItem) && this.timer(CausticDrill.this.timerDump, 10.0f)) {
                this.dump(this.dominantItem);
            }
        }

        @Override
        public void updateBeat() {
            int cadence;
            if (this.dominantItem == null) {
                this.refreshDominantItem();
            }
            if (this.dominantItem != null && this.items.has(this.dominantItem)) {
                this.dump(this.dominantItem);
            }
            ++this.extractBeat;
            int n = cadence = NeoplasmColonyManager.isAdrenalActive(this.team) ? 1 : 2;
            if (this.isElementallySlowed()) {
                ++cadence;
            }
            if (this.extractBeat >= cadence && this.items.total() < CausticDrill.this.itemCapacity && this.dominantItem != null) {
                this.extractBeat = 0;
                CausticDrill.this.drillEffect.at(this.x, this.y, this.dominantItem.color);
                this.offload(this.dominantItem);
                NeoplasmColonyManager.chargeAdrenal(this.team, 0.003f);
            }
            if (Mathf.chance((double)0.2f)) {
                this.growCord(this.pipe);
            }
            super.updateBeat();
        }

        @Override
        public void write(Writes write) {
            super.write(write);
            write.i(this.dominantItem != null ? (int)this.dominantItem.id : -1);
        }

        @Override
        public void read(Reads read, byte revision) {
            super.read(read, revision);
            int id = read.i();
            this.dominantItem = id <= -1 ? null : Vars.content.item(id);
        }
    }
}

