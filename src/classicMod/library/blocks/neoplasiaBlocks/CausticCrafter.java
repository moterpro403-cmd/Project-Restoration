package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.graphics.g2d.Draw;
import arc.graphics.g2d.TextureRegion;
import arc.math.Mathf;
import arc.util.Time;
import arc.util.io.*;
import mindustry.content.Items;
import mindustry.entities.Effect;
import mindustry.gen.Building;
import mindustry.type.Item;

public class CausticCrafter extends NeoplasmBlock {

    public TextureRegion vatRegion;
    public int perBeat = 1;
    public Item from, to;
    public Effect craftEffect;

    public CausticCrafter(String name) {
        super(name);
        itemCapacity = 10;
        hasItems = true;
    }

    @Override
    public void load() {
        super.load();
        vatRegion = Core.atlas.find(name + "-vat");
    }

    @Override
    protected TextureRegion[] icons() {
        if (Core.atlas.find(name + "-vat").found()) {
            return new TextureRegion[]{Core.atlas.find(name), Core.atlas.find(name + "-vat")};
        }
        return super.icons();
    }

    private boolean matchesInput(Item item) {
        if (item == null || from == null) return false;
        if (item == from) return true;
        int fromTier = itemTier(from);
        return fromTier >= 0 && itemTier(item) == fromTier;
    }

    public class CausticCrafterBuild extends NeoplasmBuilding {
        int beatCount = 0;
        float craftPulse = 0f;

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

            // Animated churning oxide cauldron swelling with refining progress & bubbling continuously!
            if (vatRegion != null && vatRegion.found()) {
                boolean active = inputTotal() > 0 || (to != null && items.has(to));
                float phase = Time.time + id * 15f;
                float charge = active ? Mathf.clamp((float) beatCount / Math.max(1, perBeat)) : 0f;
                float bubble = active ? Mathf.sin(phase, 10f, 0.055f) : Mathf.sin(phase, 24f, 0.02f);
                float vatScl = 0.86f + charge * 0.18f + bubble + craftPulse * 0.16f;
                float vatRot = Mathf.sin(phase, 28f, active ? 6f : 2f);
                drawBeat(vatScl, vatScl, 0.30f);
                Draw.rect(vatRegion, x, y, vatRot);
            }
            Draw.reset();
        }

        @Override
        public boolean acceptItem(Building source, Item item) {
            return matchesInput(item) && inputTotal() < itemCapacity;
        }

        @Override
        public void update() {
            super.update();
            if (craftPulse > 0f) {
                craftPulse = Math.max(0f, craftPulse - delta() / 24f);
            }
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
                if (ConvertTo(to)) {
                    craftPulse = 1f;
                    if (craftEffect != null && to != null) {
                        craftEffect.at(x, y, to.color);
                    }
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
