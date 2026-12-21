/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.Core
 *  arc.graphics.g2d.Draw
 *  arc.graphics.g2d.TextureRegion
 *  arc.math.Mathf
 *  arc.util.Time
 *  arc.util.io.Reads
 *  arc.util.io.Writes
 *  mindustry.content.Items
 *  mindustry.entities.Effect
 *  mindustry.gen.Building
 *  mindustry.type.Item
 */
package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.graphics.g2d.Draw;
import arc.graphics.g2d.TextureRegion;
import arc.math.Mathf;
import arc.util.Time;
import arc.util.io.Reads;
import arc.util.io.Writes;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmBlock;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import mindustry.content.Items;
import mindustry.entities.Effect;
import mindustry.gen.Building;
import mindustry.type.Item;

public class CausticCrafter
extends NeoplasmBlock {
    public TextureRegion vatRegion;
    public int perBeat = 1;
    public Item from;
    public Item to;
    public Effect craftEffect;

    public CausticCrafter(String name) {
        super(name);
        this.itemCapacity = 10;
        this.hasItems = true;
    }

    public void load() {
        super.load();
        this.vatRegion = Core.atlas.find(this.name + "-vat");
    }

    protected TextureRegion[] icons() {
        if (Core.atlas.find(this.name + "-vat").found()) {
            return new TextureRegion[]{Core.atlas.find(this.name), Core.atlas.find(this.name + "-vat")};
        }
        return super.icons();
    }

    private boolean matchesInput(Item item) {
        if (item == null || this.from == null) {
            return false;
        }
        if (item == this.from) {
            return true;
        }
        int fromTier = CausticCrafter.itemTier(this.from);
        return fromTier >= 0 && CausticCrafter.itemTier(item) == fromTier;
    }

    public class CausticCrafterBuild
    extends NeoplasmBlock.NeoplasmBuilding {
        int beatCount;
        float craftPulse;

        public CausticCrafterBuild() {
            super(CausticCrafter.this);
            this.beatCount = 0;
            this.craftPulse = 0.0f;
        }

        private int inputTotal() {
            if (CausticCrafter.this.from == null) {
                return 0;
            }
            int fromTier = NeoplasmBlock.itemTier(CausticCrafter.this.from);
            if (fromTier == 0) {
                return this.items.get(Items.beryllium) + this.items.get(Items.copper) + this.items.get(Items.lead);
            }
            return this.items.get(CausticCrafter.this.from);
        }

        private Item findStoredInput() {
            if (CausticCrafter.this.from == null) {
                return null;
            }
            if (this.items.has(CausticCrafter.this.from)) {
                return CausticCrafter.this.from;
            }
            if (NeoplasmBlock.itemTier(CausticCrafter.this.from) == 0) {
                if (this.items.has(Items.copper)) {
                    return Items.copper;
                }
                if (this.items.has(Items.lead)) {
                    return Items.lead;
                }
                if (this.items.has(Items.beryllium)) {
                    return Items.beryllium;
                }
            }
            return null;
        }

        @Override
        public int getLocalDemandMask() {
            return CausticCrafter.this.from != null && this.inputTotal() < CausticCrafter.this.itemCapacity ? NeoplasmBlock.itemBit(CausticCrafter.this.from) : 0;
        }

        public boolean ConvertTo(Item toItem) {
            Item input = this.findStoredInput();
            if (toItem == null || input == null || this.items.get(toItem) >= CausticCrafter.this.itemCapacity) {
                return false;
            }
            this.items.remove(input, 1);
            this.items.add(toItem, 1);
            return true;
        }

        @Override
        public void draw() {
            this.drawBeat(1.0f, 1.0f, 0.25f);
            Draw.rect((TextureRegion)CausticCrafter.this.region, (float)this.x, (float)this.y);
            if (CausticCrafter.this.vatRegion != null && CausticCrafter.this.vatRegion.found()) {
                boolean active = this.inputTotal() > 0 || CausticCrafter.this.to != null && this.items.has(CausticCrafter.this.to);
                float phase = Time.time + (float)this.id * 15.0f;
                float charge = active ? Mathf.clamp((float)((float)this.beatCount / (float)Math.max(1, CausticCrafter.this.perBeat))) : 0.0f;
                float bubble = active ? Mathf.sin((float)phase, (float)10.0f, (float)0.055f) : Mathf.sin((float)phase, (float)24.0f, (float)0.02f);
                float vatScl = 0.86f + charge * 0.18f + bubble + this.craftPulse * 0.16f;
                float vatRot = Mathf.sin((float)phase, (float)28.0f, (float)(active ? 6.0f : 2.0f));
                this.drawBeat(vatScl, vatScl, 0.3f);
                Draw.rect((TextureRegion)CausticCrafter.this.vatRegion, (float)this.x, (float)this.y, (float)vatRot);
            }
            Draw.reset();
        }

        public boolean acceptItem(Building source, Item item) {
            return CausticCrafter.this.matchesInput(item) && this.inputTotal() < CausticCrafter.this.itemCapacity;
        }

        @Override
        public void update() {
            super.update();
            if (this.craftPulse > 0.0f) {
                this.craftPulse = Math.max(0.0f, this.craftPulse - this.delta() / 24.0f);
            }
            if (this.grown && CausticCrafter.this.to != null && this.items.has(CausticCrafter.this.to) && this.timer(CausticCrafter.this.timerDump, 8.0f)) {
                this.dump(CausticCrafter.this.to);
            }
        }

        @Override
        public void updateBeat() {
            int effectivePerBeat;
            this.growCord(this.pipe);
            ++this.beatCount;
            int n = effectivePerBeat = NeoplasmColonyManager.isAdrenalActive(this.team) ? Math.max(1, CausticCrafter.this.perBeat - 1) : Math.max(1, CausticCrafter.this.perBeat);
            if (this.isElementallySlowed()) {
                ++effectivePerBeat;
            }
            if (this.beatCount >= effectivePerBeat) {
                this.beatCount = 0;
                if (this.ConvertTo(CausticCrafter.this.to)) {
                    this.craftPulse = 1.0f;
                    if (CausticCrafter.this.craftEffect != null && CausticCrafter.this.to != null) {
                        CausticCrafter.this.craftEffect.at(this.x, this.y, CausticCrafter.this.to.color);
                    }
                }
            }
            if (CausticCrafter.this.to != null && this.items.has(CausticCrafter.this.to)) {
                this.dump(CausticCrafter.this.to);
            }
            super.updateBeat();
        }

        public byte version() {
            return 1;
        }

        @Override
        public void write(Writes write) {
            super.write(write);
            write.i(this.beatCount);
        }

        @Override
        public void read(Reads read, byte revision) {
            super.read(read, revision);
            if (revision >= 1) {
                this.beatCount = Math.max(0, read.i());
            }
        }
    }
}

