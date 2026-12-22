/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.Core
 *  arc.graphics.Color
 *  arc.graphics.g2d.Draw
 *  arc.graphics.g2d.TextureRegion
 *  arc.math.Mathf
 *  arc.struct.Seq
 *  arc.util.Time
 *  arc.util.io.Reads
 *  arc.util.io.Writes
 *  mindustry.Vars
 *  mindustry.content.Items
 *  mindustry.entities.Effect
 *  mindustry.gen.Building
 *  mindustry.graphics.Pal
 *  mindustry.type.Item
 *  mindustry.type.ItemStack
 *  mindustry.type.UnitType
 *  mindustry.ui.Bar
 *  mindustry.world.Tile
 *  mindustry.world.consumers.Consume
 *  mindustry.world.consumers.ConsumeItems
 */
package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.graphics.Color;
import arc.graphics.g2d.Draw;
import arc.graphics.g2d.TextureRegion;
import arc.math.Mathf;
import arc.struct.Seq;
import arc.util.Time;
import arc.util.io.Reads;
import arc.util.io.Writes;
import classicMod.library.blocks.neoplasiaBlocks.CausticCord;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmBlock;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import java.util.Iterator;
import mindustry.Vars;
import mindustry.content.Items;
import mindustry.entities.Effect;
import mindustry.gen.Building;
import mindustry.graphics.Pal;
import mindustry.type.Item;
import mindustry.type.ItemStack;
import mindustry.type.UnitType;
import mindustry.ui.Bar;
import mindustry.world.Tile;
import mindustry.world.consumers.Consume;
import mindustry.world.consumers.ConsumeItems;

public class CausticSpawner
extends NeoplasmBlock {
    public TextureRegion topRegion;
    public TextureRegion ballRegion;
    public boolean selfDestruct = false;
    public float spawnTime = 60.0f;
    public float sclOffset = 0.0f;
    public int spawnCount = 1;
    public Effect spawnEffect;
    public Color spawnColor;
    public UnitType spawn;

    public CausticSpawner(String name) {
        super(name);
        this.hasItems = true;
        this.itemCapacity = 10;
    }

    public void load() {
        super.load();
        this.topRegion = Core.atlas.find(this.name + "-top");
        this.ballRegion = Core.atlas.find(this.name + "-ball");
    }

    public void setBars() {
        super.setBars();
        this.addBar("incubate", e -> new Bar(() -> e.efficiency > 0.0f ? Core.bundle.format("bar.neoplasm-incubate", new Object[]{Math.round(e.fraction() * 100.0f)}) : Core.bundle.get("bar.neoplasm-need-ore", "Waiting for ore"), () -> this.spawnColor != null ? this.spawnColor : Pal.neoplasm1, e::fraction));
    }

    protected TextureRegion[] icons() {
        boolean hasBall = Core.atlas.find(this.name + "-ball").found();
        boolean hasTop = Core.atlas.find(this.name + "-top").found();
        if (hasBall && hasTop) {
            return new TextureRegion[]{Core.atlas.find(this.name), Core.atlas.find(this.name + "-ball"), Core.atlas.find(this.name + "-top")};
        }
        if (hasTop) {
            return new TextureRegion[]{Core.atlas.find(this.name), Core.atlas.find(this.name + "-top")};
        }
        return new TextureRegion[]{Core.atlas.find(this.name)};
    }

    public class CausticSpawnerBuild
    extends NeoplasmBlock.NeoplasmBuilding {
        public float progress;
        public float speedScl;

        public CausticSpawnerBuild() {
            super(CausticSpawner.this);
        }

        private int countTier(int tier) {
            switch (tier) {
                case 0: {
                    return this.items.get(Items.beryllium) + this.items.get(Items.copper) + this.items.get(Items.lead);
                }
                case 1: {
                    return this.items.get(Items.graphite) + this.items.get(Items.coal) + this.items.get(Items.titanium);
                }
                case 2: {
                    return this.items.get(Items.oxide);
                }
                case 3: {
                    return this.items.get(Items.tungsten) + this.items.get(Items.thorium);
                }
            }
            return 0;
        }

        private void removeFromTier(Item preferred, int tier, int amount) {
            Item[] fallbacks;
            int rem = amount;
            if (preferred != null && this.items.has(preferred)) {
                int take = Math.min(rem, this.items.get(preferred));
                this.items.remove(preferred, take);
                rem -= take;
            }
            if (rem <= 0) {
                return;
            }
            switch (tier) {
                case 0: {
                    fallbacks = new Item[]{Items.beryllium, Items.copper, Items.lead};
                    break;
                }
                case 1: {
                    fallbacks = new Item[]{Items.graphite, Items.coal, Items.titanium};
                    break;
                }
                case 2: {
                    fallbacks = new Item[]{Items.oxide};
                    break;
                }
                case 3: {
                    fallbacks = new Item[]{Items.tungsten, Items.thorium};
                    break;
                }
                default: {
                    return;
                }
            }
            for (Item alt : fallbacks) {
                if (rem <= 0) break;
                int avail = this.items.get(alt);
                if (avail <= 0) continue;
                int take = Math.min(rem, avail);
                this.items.remove(alt, take);
                rem -= take;
            }
        }

        private void consumeTierInputs() {
            for (Consume consume : CausticSpawner.this.consumeBuilder) {
                if (!(consume instanceof ConsumeItems)) continue;
                ConsumeItems consumeItems = (ConsumeItems)consume;
                for (ItemStack stack : consumeItems.items) {
                    int tier = NeoplasmBlock.itemTier(stack.item);
                    if (tier >= 0) {
                        this.removeFromTier(stack.item, tier, stack.amount);
                        continue;
                    }
                    this.items.remove(stack.item, stack.amount);
                }
            }
        }

        public boolean acceptItem(Building source, Item item) {
            if (item == null) {
                return false;
            }
            int incomingTier = NeoplasmBlock.itemTier(item);
            for (Consume consume : CausticSpawner.this.consumeBuilder) {
                if (!(consume instanceof ConsumeItems)) continue;
                ConsumeItems consumeItems = (ConsumeItems)consume;
                for (ItemStack stack : consumeItems.items) {
                    int reqTier = NeoplasmBlock.itemTier(stack.item);
                    if (item != stack.item && (incomingTier < 0 || incomingTier != reqTier)) continue;
                    int currentAmt = reqTier >= 0 ? this.countTier(reqTier) : this.items.get(stack.item);
                    int limit = Math.min(CausticSpawner.this.itemCapacity, Math.max(stack.amount * 4, 4));
                    return currentAmt < limit;
                }
            }
            return false;
        }

        @Override
        public int getLocalDemandMask() {
            int mask = 0;
            for (Consume consume : CausticSpawner.this.consumeBuilder) {
                if (!(consume instanceof ConsumeItems)) continue;
                ConsumeItems consumeItems = (ConsumeItems)consume;
                for (ItemStack stack : consumeItems.items) {
                    int tier = NeoplasmBlock.itemTier(stack.item);
                    if (tier < 0) continue;
                    int limit = Math.min(CausticSpawner.this.itemCapacity, Math.max(stack.amount * 4, 4));
                    if (this.countTier(tier) >= limit) continue;
                    mask |= 1 << tier;
                }
            }
            return mask;
        }

        public float fraction() {
            return CausticSpawner.this.spawnTime > 0.0f ? Mathf.clamp((float)(this.progress / CausticSpawner.this.spawnTime)) : 0.0f;
        }

        @Override
        public void draw() {
            float frac = this.fraction();
            float phase = Time.time + (float)this.id * 17.0f;
            this.drawBeat(1.0f + CausticSpawner.this.sclOffset, 1.0f + CausticSpawner.this.sclOffset, 0.25f);
            Draw.rect((TextureRegion)CausticSpawner.this.region, (float)this.x, (float)this.y);
            if (CausticSpawner.this.ballRegion != null && CausticSpawner.this.ballRegion.found() && frac > 0.01f) {
                float breathX = 1.0f + Mathf.sin((float)phase, (float)14.0f, (float)(0.055f * frac));
                float breathY = 1.0f - Mathf.sin((float)phase, (float)14.0f, (float)(0.045f * frac));
                float baseScl = Math.min(0.2f + frac * 0.88f, 1.0f + CausticSpawner.this.sclOffset);
                this.drawBeat(baseScl * breathX, baseScl * breathY, 0.3f);
                Draw.rect((TextureRegion)CausticSpawner.this.ballRegion, (float)this.x, (float)this.y, (float)Mathf.sin((float)phase, (float)24.0f, (float)(4.0f * frac)));
            }
            if (CausticSpawner.this.topRegion != null && CausticSpawner.this.topRegion.found()) {
                float topScl = 1.0f + CausticSpawner.this.sclOffset + frac * 0.06f;
                this.drawBeat(topScl, topScl, 0.3f);
                Draw.rect((TextureRegion)CausticSpawner.this.topRegion, (float)this.x, (float)this.y);
            }
            Draw.reset();
        }

        private boolean hasRequiredInputs() {
            boolean hasAnyConsume = false;
            for (Consume consume : CausticSpawner.this.consumeBuilder) {
                if (!(consume instanceof ConsumeItems)) continue;
                ConsumeItems consumeItems = (ConsumeItems)consume;
                hasAnyConsume = true;
                for (ItemStack itemStack : consumeItems.items) {
                    int have;
                    int tier = NeoplasmBlock.itemTier(itemStack.item);
                    int n = have = tier >= 0 ? this.countTier(tier) : this.items.get(itemStack.item);
                    if (have >= itemStack.amount) continue;
                    return false;
                }
            }
            return hasAnyConsume;
        }

        public void updateEfficiency() {
            this.efficiency = this.hasRequiredInputs() ? 1.0f : 0.0f;
        }

        @Override
        public void update() {
            super.update();
            this.updateEfficiency();
            if (this.efficiency > 0.0f) {
                float surgeMult = NeoplasmColonyManager.isAdrenalActive(this.team) ? 1.45f : 1.0f;
                float slowMult = this.isElementallySlowed() ? 0.5f : 1.0f;
                this.progress += this.delta() * this.efficiency * Math.max(0.35f, this.speedScl) * surgeMult * slowMult;
                this.speedScl = Mathf.lerpDelta((float)this.speedScl, (float)1.0f, (float)0.08f);
            } else {
                this.speedScl = Mathf.lerpDelta((float)this.speedScl, (float)0.0f, (float)0.05f);
            }
        }

        @Override
        public void updateBeat() {
            super.updateBeat();
            this.growCord(this.pipe);
            if (this.progress >= CausticSpawner.this.spawnTime && CausticSpawner.this.spawn != null) {
                if (!this.hasRequiredInputs()) {
                    this.progress = Math.min(this.progress, CausticSpawner.this.spawnTime * 0.99f);
                    return;
                }
                if (!NeoplasmColonyManager.canSpawnUnit(this.team, CausticSpawner.this.spawn)) {
                    this.progress = CausticSpawner.this.spawnTime;
                    return;
                }
                this.consumeTierInputs();
                this.progress = 0.0f;
                this.speedScl = 0.0f;
                if (!Vars.net.client()) {
                    if (CausticSpawner.this.spawnEffect != null) {
                        CausticSpawner.this.spawnEffect.at(this.x, this.y, CausticSpawner.this.spawnColor != null ? CausticSpawner.this.spawnColor : Color.white);
                    }
                    int count = Math.max(1, CausticSpawner.this.spawnCount);
                    for (int i = 0; i < count && (i <= 0 || NeoplasmColonyManager.canSpawnUnit(this.team, CausticSpawner.this.spawn)); ++i) {
                        Iterator unit = CausticSpawner.this.spawn.create(this.team);
                        float ox = count > 1 ? Mathf.range((float)6.0f) : 0.0f;
                        float oy = count > 1 ? Mathf.range((float)6.0f) : 0.0f;
                        unit.set(this.x + ox, this.y + oy);
                        unit.rotation(90.0f);
                        unit.add();
                    }
                    NeoplasmColonyManager.chargeAdrenal(this.team, 0.035f);
                }
                if (CausticSpawner.this.selfDestruct && this.tile != null) {
                    Tile center = this.tile;
                    Seq anchors = new Seq(4);
                    for (Tile neighbor : this.proximityTiles) {
                        if (neighbor == null || !(neighbor.build instanceof NeoplasmBlock.NeoplasmBuilding) || neighbor.build.team != this.team) continue;
                        anchors.add((Object)neighbor);
                    }
                    NeoplasmBlock.setTileSynced(center, this.pipe, this.team);
                    int minX = center.x - (CausticSpawner.this.size - 1) / 2;
                    int minY = center.y - (CausticSpawner.this.size - 1) / 2;
                    int maxX = minX + CausticSpawner.this.size - 1;
                    int maxY = minY + CausticSpawner.this.size - 1;
                    block2: for (int a = 0; a < anchors.size; ++a) {
                        int cy;
                        int yFirstClumps;
                        Tile anchor = (Tile)anchors.get(a);
                        boolean alreadyLinked = false;
                        for (int d = 0; d < 4; ++d) {
                            Tile adj = anchor.nearby(d);
                            if (adj == null || adj.x < minX || adj.x > maxX || adj.y < minY || adj.y > maxY || !(adj.build instanceof CausticCord.CordBuild) || adj.build.team != this.team) continue;
                            alreadyLinked = true;
                            break;
                        }
                        if (alreadyLinked) continue;
                        int xFirstClumps = this.countBridgeClumps(center, anchor, true);
                        boolean xFirst = xFirstClumps <= (yFirstClumps = this.countBridgeClumps(center, anchor, false));
                        int cx = center.x;
                        if (xFirst) {
                            while (cx != anchor.x && ((cx += Integer.compare(anchor.x, cx)) != anchor.x || cy != anchor.y)) {
                                this.placeBridgeStep(Vars.world.tile(cx, cy));
                            }
                            while (cy != anchor.y) {
                                cy += Integer.compare(anchor.y, cy);
                                if (cx == anchor.x && cy == anchor.y) continue block2;
                                this.placeBridgeStep(Vars.world.tile(cx, cy));
                            }
                            continue;
                        }
                        for (cy = center.y; cy != anchor.y; cy += Integer.compare(anchor.y, cy)) {
                            if (cx == anchor.x && cy == anchor.y) break;
                            this.placeBridgeStep(Vars.world.tile(cx, cy));
                        }
                        while (cx != anchor.x && ((cx += Integer.compare(anchor.x, cx)) != anchor.x || cy != anchor.y)) {
                            this.placeBridgeStep(Vars.world.tile(cx, cy));
                        }
                    }
                }
            }
        }

        private int countBridgeClumps(Tile center, Tile anchor, boolean xFirst) {
            int clumps = 0;
            int cx = center.x;
            int cy = center.y;
            if (xFirst) {
                Tile s;
                while (cx != anchor.x && ((cx += Integer.compare(anchor.x, cx)) != anchor.x || cy != anchor.y)) {
                    s = Vars.world.tile(cx, cy);
                    if (s == null || s.build != null || !NeoplasmBlock.wouldForm2x2Cord(s)) continue;
                    ++clumps;
                }
                while (cy != anchor.y) {
                    cy += Integer.compare(anchor.y, cy);
                    if (cx != anchor.x || cy != anchor.y) {
                        s = Vars.world.tile(cx, cy);
                        if (s == null || s.build != null || !NeoplasmBlock.wouldForm2x2Cord(s)) continue;
                        ++clumps;
                        continue;
                    }
                    break;
                }
            } else {
                Tile s;
                while (cy != anchor.y) {
                    cy += Integer.compare(anchor.y, cy);
                    if (cx == anchor.x && cy == anchor.y) break;
                    s = Vars.world.tile(cx, cy);
                    if (s == null || s.build != null || !NeoplasmBlock.wouldForm2x2Cord(s)) continue;
                    ++clumps;
                }
                while (cx != anchor.x && ((cx += Integer.compare(anchor.x, cx)) != anchor.x || cy != anchor.y)) {
                    s = Vars.world.tile(cx, cy);
                    if (s == null || s.build != null || !NeoplasmBlock.wouldForm2x2Cord(s)) continue;
                    ++clumps;
                }
            }
            return clumps;
        }

        private void placeBridgeStep(Tile step) {
            if (step != null && step.build == null && !this.CantReplace(step.block()) && this.passable(step, true) && !NeoplasmColonyManager.isCauterized(step) && !NeoplasmBlock.wouldForm2x2Cord(step)) {
                NeoplasmBlock.setTileSynced(step, this.pipe, this.team);
            }
        }

        public byte version() {
            return 1;
        }

        @Override
        public void write(Writes write) {
            super.write(write);
            write.f(this.progress);
            write.f(this.speedScl);
        }

        @Override
        public void read(Reads read, byte revision) {
            super.read(read, revision);
            if (revision >= 1) {
                this.progress = Math.max(0.0f, read.f());
                this.speedScl = Mathf.clamp((float)read.f());
            }
        }
    }
}

