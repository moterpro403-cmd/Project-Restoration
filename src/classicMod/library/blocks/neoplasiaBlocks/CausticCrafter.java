package classicMod.library.blocks.neoplasiaBlocks;

import arc.graphics.g2d.Draw;
import arc.util.io.*;
import mindustry.content.Items;
import mindustry.entities.Effect;
import mindustry.gen.Building;
import mindustry.type.Item;

public class CausticCrafter extends NeoplasmBlock {

    public int perBeat = 1;
    public Item from, to;
    public Effect craftEffect;

    public CausticCrafter(String name) {
        super(name);
        itemCapacity = 10;
        hasItems = true;
    }

    private boolean matchesInput(Item item) {
        if (item == null || from == null) return false;
        if (item == from) return true;
        int fromTier = itemTier(from);
        return fromTier >= 0 && itemTier(item) == fromTier;
    }

    public class CausticCrafterBuild extends NeoplasmBuilding {
        int beatCount = 0;

        private int inputTotal() {
            if (from == null) return 0;
            int fromTier = itemTier(from);
            if (fromTier == TIER_BASE) {
                return items.get(Items.beryllium) + items.get(Items.copper) + items.get(Items.lead);
            }
            return items.get(from);
        }

        private Item findStoredInput() {
            if (from == null) return null;
            if (items.has(from)) return from;
            if (itemTier(from) == TIER_BASE) {
                if (items.has(Items.copper)) return Items.copper;
                if (items.has(Items.lead)) return Items.lead;
                if (items.has(Items.beryllium)) return Items.beryllium;
            }
            return null;
        }

        @Override
        public int getLocalDemandMask() {
            return (from != null && inputTotal() < itemCapacity) ? itemBit(from) : 0;
        }

        public boolean ConvertTo(Item toItem) {
            Item input = findStoredInput();
            if (toItem == null || input == null || items.get(toItem) >= itemCapacity) {
                return false;
            }
            items.remove(input, 1);
            items.add(toItem, 1);
            return true;
        }

        @Override
        public void draw() {
            drawBeat(1f, 1f, 0.25f);
            Draw.rect(region, x, y);
            Draw.reset();
        }

        @Override
        public boolean acceptItem(Building source, Item item) {
            return matchesInput(item) && inputTotal() < itemCapacity;
        }

        @Override
        public void update() {
            super.update();
            if (grown && to != null && items.has(to) && timer(timerDump, 8f)) {
                this.dump(to);
            }
        }

        @Override
        public void updateBeat() {
            growCord(pipe);
            beatCount++;
            int effectivePerBeat = NeoplasmColonyManager.isAdrenalActive(team)
                    ? Math.max(1, perBeat - 1)
                    : Math.max(1, perBeat);
            if (isElementallySlowed()) effectivePerBeat++;
            if (beatCount >= effectivePerBeat) {
                beatCount = 0;
                if (ConvertTo(to) && craftEffect != null && to != null) {
                    craftEffect.at(x, y, to.color);
                }
            }
            if (to != null && items.has(to)) {
                this.dump(to);
            }
            super.updateBeat();
        }

        @Override
        public byte version() {
            return 1;
        }

        @Override
        public void write(Writes write) {
            super.write(write);
            write.i(beatCount);
        }

        @Override
        public void read(Reads read, byte revision) {
            super.read(read, revision);
            if (revision >= 1) {
                beatCount = Math.max(0, read.i());
            }
        }
    }
}
