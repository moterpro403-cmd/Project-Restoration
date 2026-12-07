package classicMod.library.blocks.neoplasiaBlocks;

import arc.graphics.g2d.Draw;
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

    public class CausticCrafterBuild extends NeoplasmBuilding {
        int beatCount = 0;

        @Override
        public int getLocalDemandMask() {
            return (from != null && items.get(from) < itemCapacity) ? itemBit(from) : 0;
        }

        public boolean ConvertTo(Item toItem, Item fromItem) {
            if (toItem == null || fromItem == null || !items.has(fromItem) || items.get(toItem) >= itemCapacity) {
                return false;
            }
            items.remove(fromItem, 1);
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
            return item == from && items.get(item) < itemCapacity;
        }

        @Override
        public void updateBeat() {
            growCord(pipe);
            beatCount++;
            int effectivePerBeat = NeoplasmColonyManager.isAdrenalActive(team)
                    ? Math.max(1, perBeat - 1)
                    : Math.max(1, perBeat);
            if (beatCount >= effectivePerBeat) {
                beatCount = 0;
                if (ConvertTo(to, from) && craftEffect != null && to != null) {
                    craftEffect.at(x, y, to.color);
                }
            }
            if (to != null && items.has(to)) {
                this.dump(to);
            }
            super.updateBeat();
        }
    }
}
