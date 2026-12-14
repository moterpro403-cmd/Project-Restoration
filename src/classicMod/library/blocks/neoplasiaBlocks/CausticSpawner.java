package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.graphics.Color;
import arc.graphics.g2d.*;
import arc.math.Mathf;
import arc.util.io.*;
import mindustry.Vars;
import mindustry.content.Items;
import mindustry.entities.*;
import mindustry.gen.Building;
import mindustry.type.*;
import mindustry.world.Tile;
import mindustry.world.consumers.ConsumeItems;

public class CausticSpawner extends NeoplasmBlock {

    public TextureRegion topRegion, ballRegion;
    public boolean selfDestruct = false;
    public float spawnTime = 60f, sclOffset = 0f;
    public int spawnCount = 1;

    public Effect spawnEffect;
    public Color spawnColor;

    public UnitType spawn;

    public CausticSpawner(String name) {
        super(name);
        hasItems = true;
        itemCapacity = 10;
    }

    @Override
    public void load() {
        super.load();
        topRegion = Core.atlas.find(name + "-top");
        ballRegion = Core.atlas.find(name + "-ball");
    }

    @Override
    public void setBars() {
        super.setBars();
        addBar("incubate", (CausticSpawnerBuild e) -> new mindustry.ui.Bar(
                () -> e.efficiency > 0f
                        ? Core.bundle.format("bar.neoplasm-incubate", Math.round(e.fraction() * 100f))
                        : Core.bundle.get("bar.neoplasm-need-ore", "Waiting for ore"),
                () -> spawnColor != null ? spawnColor : mindustry.graphics.Pal.neoplasm1,
                e::fraction
        ));
    }

    @Override
    protected TextureRegion[] icons() {
        boolean hasBall = Core.atlas.find(name + "-ball").found();
        boolean hasTop = Core.atlas.find(name + "-top").found();
        if (hasBall && hasTop) {
            return new TextureRegion[]{Core.atlas.find(name), Core.atlas.find(name + "-ball"), Core.atlas.find(name + "-top")};
        }
        if (hasTop) {
            return new TextureRegion[]{Core.atlas.find(name), Core.atlas.find(name + "-top")};
        }
        return new TextureRegion[]{Core.atlas.find(name)};
    }

    public class CausticSpawnerBuild extends NeoplasmBuilding {
        public float progress, speedScl;

        private int countTier(int tier) {
            switch (tier) {
                case TIER_BASE:
                    return items.get(Items.beryllium) + items.get(Items.copper) + items.get(Items.lead);
                case TIER_HEAVY:
                    return items.get(Items.graphite) + items.get(Items.coal) + items.get(Items.titanium);
                case TIER_OXIDE:
                    return items.get(Items.oxide);
                case TIER_APEX:
                    return items.get(Items.tungsten) + items.get(Items.thorium);
                default:
                    return 0;
            }
        }

        private void removeFromTier(Item preferred, int tier, int amount) {
            int rem = amount;
            if (preferred != null && items.has(preferred)) {
                int take = Math.min(rem, items.get(preferred));
                items.remove(preferred, take);
                rem -= take;
            }
            if (rem <= 0) return;

            Item[] fallbacks;
            switch (tier) {
                case TIER_BASE: fallbacks = new Item[]{Items.beryllium, Items.copper, Items.lead}; break;
                case TIER_HEAVY: fallbacks = new Item[]{Items.graphite, Items.coal, Items.titanium}; break;
                case TIER_OXIDE: fallbacks = new Item[]{Items.oxide}; break;
                case TIER_APEX: fallbacks = new Item[]{Items.tungsten, Items.thorium}; break;
                default: return;
            }
            for (Item alt : fallbacks) {
                if (rem <= 0) break;
                int avail = items.get(alt);
                if (avail > 0) {
                    int take = Math.min(rem, avail);
                    items.remove(alt, take);
                    rem -= take;
                }
            }
        }

        private void consumeTierInputs() {
            for (var consume : consumeBuilder) {
                if (consume instanceof ConsumeItems consumeItems) {
                    for (var stack : consumeItems.items) {
                        int tier = itemTier(stack.item);
                        if (tier >= 0) {
                            removeFromTier(stack.item, tier, stack.amount);
                        } else {
                            items.remove(stack.item, stack.amount);
                        }
                    }
                }
            }
        }

        @Override
        public boolean acceptItem(Building source, Item item) {
            if (item == null) return false;
            int incomingTier = itemTier(item);
            for (var consume : consumeBuilder) {
                if (consume instanceof ConsumeItems consumeItems) {
                    for (var stack : consumeItems.items) {
                        int reqTier = itemTier(stack.item);
                        if (item == stack.item || (incomingTier >= 0 && incomingTier == reqTier)) {
                            int currentAmt = reqTier >= 0 ? countTier(reqTier) : items.get(stack.item);
                            int limit = Math.min(itemCapacity, Math.max(stack.amount * 4, 4));
                            return currentAmt < limit;
                        }
                    }
                }
            }
            return false;
        }

        @Override
        public int getLocalDemandMask() {
            int mask = 0;
            for (var consume : consumeBuilder) {
                if (consume instanceof ConsumeItems consumeItems) {
                    for (var stack : consumeItems.items) {
                        int tier = itemTier(stack.item);
                        if (tier >= 0) {
                            int limit = Math.min(itemCapacity, Math.max(stack.amount * 4, 4));
                            if (countTier(tier) < limit) {
                                mask |= (1 << tier);
                            }
                        }
                    }
                }
            }
            return mask;
        }

        public float fraction() {
            return spawnTime > 0f ? Mathf.clamp(progress / spawnTime) : 0f;
        }

        @Override
        public void draw() {
            float frac = fraction();
            float phase = arc.util.Time.time + id * 17f;
            drawBeat(1 + sclOffset, 1 + sclOffset, 0.25f);
            Draw.rect(region, x, y);

            if (ballRegion != null && ballRegion.found() && frac > 0.01f) {
                float breathX = 1f + Mathf.sin(phase, 14f, 0.055f * frac);
                float breathY = 1f - Mathf.sin(phase, 14f, 0.045f * frac);
                float baseScl = Math.min(0.20f + frac * 0.88f, 1f + sclOffset);
                drawBeat(baseScl * breathX, baseScl * breathY, 0.30f);
                Draw.rect(ballRegion, x, y, Mathf.sin(phase, 24f, 4f * frac));
            }

            if (topRegion != null && topRegion.found()) {
                float topScl = 1f + sclOffset + frac * 0.06f;
                drawBeat(topScl, topScl, 0.30f);
                Draw.rect(topRegion, x, y);
            }

            Draw.reset();
        }

        private boolean hasRequiredInputs() {
            boolean hasAnyConsume = false;
            for (var consume : consumeBuilder) {
                if (consume instanceof ConsumeItems consumeItems) {
                    hasAnyConsume = true;
                    for (var itemStack : consumeItems.items) {
                        int tier = itemTier(itemStack.item);
                        int have = tier >= 0 ? countTier(tier) : items.get(itemStack.item);
                        if (have < itemStack.amount) {
                            return false;
                        }
                    }
                }
            }
            return hasAnyConsume;
        }

        public void updateEfficiency() {
            efficiency = hasRequiredInputs() ? 1f : 0f;
        }

        @Override
        public void update() {
            super.update();
            updateEfficiency();
            if (efficiency > 0f) {
                float surgeMult = NeoplasmColonyManager.isAdrenalActive(team) ? 1.45f : 1f;
                float slowMult = isElementallySlowed() ? 0.5f : 1f;
                float mutMult = NeoplasmColonyManager.hasMutation(team, 2, NeoplasmColonyManager.MUT_SPORE_BURST) ? 0.91f : 1f;
                float shockMult = NeoplasmColonyManager.isVascularShocked(team) ? 0.55f : 1f;
                progress += delta() * efficiency * Math.max(0.35f, speedScl) * surgeMult * slowMult * mutMult * shockMult;
                speedScl = Mathf.lerpDelta(speedScl, 1f, 0.08f);
            } else {
                speedScl = Mathf.lerpDelta(speedScl, 0f, 0.05f);
            }
        }

        @Override
        public void updateBeat() {
            super.updateBeat();
            growCord(pipe);
            if (progress >= spawnTime && spawn != null) {
                if (!hasRequiredInputs()) {
                    progress = Math.min(progress, spawnTime * 0.99f);
                    return;
                }
                if (!NeoplasmColonyManager.canSpawnUnit(team, spawn)) {
                    progress = spawnTime;
                    return;
                }

                consumeTierInputs();
                progress = 0f;
                speedScl = 0f;

                if (!Vars.net.client()) {
                    if (spawnEffect != null) {
                        spawnEffect.at(this.x, this.y, (spawnColor != null) ? spawnColor : Color.white);
                    }
                    int count = Math.max(1, spawnCount);
                    for (int i = 0; i < count; i++) {
                        if (i > 0 && !NeoplasmColonyManager.canSpawnUnit(team, spawn)) break;
                        var unit = spawn.create(team);
                        float ox = count > 1 ? Mathf.range(6f) : 0f;
                        float oy = count > 1 ? Mathf.range(6f) : 0f;
                        unit.set(this.x + ox, this.y + oy);
                        unit.rotation(90f);
                        unit.add();
                    }
                    NeoplasmColonyManager.chargeAdrenal(team, 0.035f);
                }

                if (selfDestruct && tile != null) {
                    Tile center = this.tile;
                    arc.struct.Seq<Tile> anchors = new arc.struct.Seq<>(4);
                    for (Tile neighbor : proximityTiles) {
                        if (neighbor != null && neighbor.build instanceof NeoplasmBuilding && neighbor.build.team == team) {
                            anchors.add(neighbor);
                        }
                    }

                    center.setBlock(pipe, team);
                    int minX = center.x - (size - 1) / 2;
                    int minY = center.y - (size - 1) / 2;
                    int maxX = minX + size - 1;
                    int maxY = minY + size - 1;

                    for (int a = 0; a < anchors.size; a++) {
                        Tile anchor = anchors.get(a);
                        // Skip if this anchor already touches a cord we placed inside the vacated footprint!
                        boolean alreadyLinked = false;
                        for (int d = 0; d < 4; d++) {
                            Tile adj = anchor.nearby(d);
                            if (adj != null && adj.x >= minX && adj.x <= maxX && adj.y >= minY && adj.y <= maxY
                                    && adj.build instanceof CausticCord.CordBuild && adj.build.team == team) {
                                alreadyLinked = true;
                                break;
                            }
                        }
                        if (alreadyLinked) continue;

                        // Pick whichever L-path (x-first or y-first) avoids forming a 2x2 clump.
                        int xFirstClumps = countBridgeClumps(center, anchor, true);
                        int yFirstClumps = countBridgeClumps(center, anchor, false);
                        boolean xFirst = xFirstClumps <= yFirstClumps;

                        int cx = center.x, cy = center.y;
                        if (xFirst) {
                            while (cx != anchor.x) {
                                cx += Integer.compare(anchor.x, cx);
                                if (cx == anchor.x && cy == anchor.y) break;
                                placeBridgeStep(Vars.world.tile(cx, cy));
                            }
                            while (cy != anchor.y) {
                                cy += Integer.compare(anchor.y, cy);
                                if (cx == anchor.x && cy == anchor.y) break;
                                placeBridgeStep(Vars.world.tile(cx, cy));
                            }
                        } else {
                            while (cy != anchor.y) {
                                cy += Integer.compare(anchor.y, cy);
                                if (cx == anchor.x && cy == anchor.y) break;
                                placeBridgeStep(Vars.world.tile(cx, cy));
                            }
                            while (cx != anchor.x) {
                                cx += Integer.compare(anchor.x, cx);
                                if (cx == anchor.x && cy == anchor.y) break;
                                placeBridgeStep(Vars.world.tile(cx, cy));
                            }
                        }
                    }
                }
            }
        }

        private int countBridgeClumps(Tile center, Tile anchor, boolean xFirst) {
            int clumps = 0;
            int cx = center.x, cy = center.y;
            if (xFirst) {
                while (cx != anchor.x) {
                    cx += Integer.compare(anchor.x, cx);
                    if (cx == anchor.x && cy == anchor.y) break;
                    Tile s = Vars.world.tile(cx, cy);
                    if (s != null && s.build == null && wouldForm2x2Cord(s)) clumps++;
                }
                while (cy != anchor.y) {
                    cy += Integer.compare(anchor.y, cy);
                    if (cx == anchor.x && cy == anchor.y) break;
                    Tile s = Vars.world.tile(cx, cy);
                    if (s != null && s.build == null && wouldForm2x2Cord(s)) clumps++;
                }
            } else {
                while (cy != anchor.y) {
                    cy += Integer.compare(anchor.y, cy);
                    if (cx == anchor.x && cy == anchor.y) break;
                    Tile s = Vars.world.tile(cx, cy);
                    if (s != null && s.build == null && wouldForm2x2Cord(s)) clumps++;
                }
                while (cx != anchor.x) {
                    cx += Integer.compare(anchor.x, cx);
                    if (cx == anchor.x && cy == anchor.y) break;
                    Tile s = Vars.world.tile(cx, cy);
                    if (s != null && s.build == null && wouldForm2x2Cord(s)) clumps++;
                }
            }
            return clumps;
        }

        private void placeBridgeStep(Tile step) {
            if (step != null && step.build == null && !CantReplace(step.block())
                    && passable(step, true) && !NeoplasmColonyManager.isCauterized(step) && !wouldForm2x2Cord(step)) {
                step.setBlock(pipe, team);
            }
        }

        @Override
        public byte version() {
            return 1;
        }

        @Override
        public void write(Writes write) {
            super.write(write);
            write.f(progress);
            write.f(speedScl);
        }

        @Override
        public void read(Reads read, byte revision) {
            super.read(read, revision);
            if (revision >= 1) {
                progress = Math.max(0f, read.f());
                speedScl = Mathf.clamp(read.f());
            }
        }
    }
}
