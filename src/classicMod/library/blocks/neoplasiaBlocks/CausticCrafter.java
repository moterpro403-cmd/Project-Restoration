package classicMod.library.blocks.neoplasiaBlocks;

import arc.graphics.g2d.Draw;
import mindustry.entities.Effect;
import mindustry.gen.Building;
import mindustry.type.Item;

public class CausticCrafter extends NeoplasmBlock {

    public int perBeat = 0;
    public Item from, to;
    public Effect craftEffect;

    public CausticCrafter(String name) {
        super(name);
        itemCapacity = 10;
        hasItems = true;
    }

    public class CausticCrafterBuild extends NeoplasmBuilding {
        int beat = 0;

        public boolean ConvertTo(Item toItem, Item fromItem) {
            if (toItem == null || fromItem == null || !items.has(fromItem)) return false;
            if (items.get(toItem) >= itemCapacity) return false;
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
            return from != null && item == from && items.get(item) < itemCapacity;
        }

        @Override
        public void update() {
            super.update();
            if (to != null && items.has(to) && timer(timerDump, dumpTime)) {
                this.dump(to);
            }
        }

        @Override
        public void updateBeat() {
            growCord(pipe);

            int interval = Math.max(1, perBeat);
            beat = Math.min(beat + 1, interval);
            if (beat >= interval && from != null && to != null && items.has(from) && items.get(to) < itemCapacity) {
                if (ConvertTo(to, from)) {
                    if (craftEffect != null) craftEffect.at(x, y, to.color);
                    beat = 0;
                }
            }
            if (to != null && items.has(to)) {
                this.dump(to);
            }
            super.updateBeat();
        }
    }
}
