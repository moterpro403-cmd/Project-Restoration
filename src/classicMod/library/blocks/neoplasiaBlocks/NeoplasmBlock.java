package classicMod.library.blocks.neoplasiaBlocks;

import arc.Events;
import arc.graphics.Color;
import arc.graphics.g2d.*;
import arc.math.*;
import arc.math.geom.*;
import arc.struct.Seq;
import arc.util.*;
import arc.util.io.*;
import classicMod.content.*;
import mindustry.Vars;
import mindustry.content.*;
import mindustry.entities.Puddles;
import mindustry.game.EventType;
import mindustry.game.Team;
import mindustry.gen.Building;
import mindustry.type.Item;
import mindustry.type.Liquid;
import mindustry.world.*;
import mindustry.world.blocks.environment.*;
import mindustry.world.meta.Attribute;

import static classicMod.content.RVars.CordCanDrill;

public class NeoplasmBlock extends Block {

    // Reuse the tint to avoid allocating a Color for every visible neoplasm block each frame.
    private static final Color beatDrawColor = new Color(1f, 1f, 1f, 1f);

    public boolean source = false;
    public Color beatColor = Color.valueOf("cd6240");

    public boolean isCord = false;

    public NeoplasmBlock(String name) {
        super(name);

        update = true;
        drawTeamOverlay = false;
        destroySound = breakSound = RSounds.splat;
        hasLiquids = true;
        liquidCapacity = 100f;
        liquidPressure = 10f;
    }

    /**
     * Authoritative block placement helper: no-op on multiplayer clients,
     * broadcasts via Tile.setNet on servers, and sets directly offline.
     */
    public static void setNeoplasmBlock(Tile tile, Block block, Team team, int rotation) {
        if (tile == null || block == null || team == null) return;
        if (Vars.net != null && Vars.net.client()) return;
        if (Vars.net != null && Vars.net.server()) {
            tile.setNet(block, team, rotation);
        } else {
            tile.setBlock(block, team, rotation);
        }
    }

    public class NeoplasmBuilding extends Building {
        Block pipe = RBlocks.cord;
        Block core = RBlocks.heart;
        Block drill = RBlocks.neoplasiaDrill;

        float drain = 0.25f;

        /** Per-building liquid pressure; never mutate the shared Block.liquidPressure field. */
        public float localLiquidPressure = NeoplasmBlock.this.liquidPressure;

        public float previousBeat = 0f;

        Liquid blood = Liquids.neoplasm;
        public Seq<Tile> proximityTiles = new Seq<>();

        boolean grown = false, initalized = false;
        float beat = 1, beatTimer = 0, priority = 0, deathTimer = 0, timer = 0, delayTimer = 0;
        boolean ready = false, alreadyBeat = false, grow = false, reset = false;

        @Override
        public void draw() {
            drawBeat(1, 1);
            super.draw();
            Draw.reset();
        }

        public boolean isSource() {
            return source;
        }

        @Override
        public boolean acceptLiquid(Building source, Liquid liquid) {
            return liquid == blood;
        }

        public void drawBeat(float xscl, float yscl) {
            drawBeat(xscl, yscl, 1);
        }

        public void drawBeat(float xscl, float yscl, float offsetSclBeat) {
            float xs = (xscl > 0) ? xscl + ((beat - 1f) * offsetSclBeat) : xscl - ((beat - 1f) * offsetSclBeat);
            float ys = (yscl > 0) ? yscl + ((beat - 1f) * offsetSclBeat) : yscl - ((beat - 1f) * offsetSclBeat);
            Draw.scl(xs, ys);
            Draw.color(beatDrawColor.set(1f, 1f, 1f, 1f).lerp(beatColor, Mathf.clamp(beat - 1f)));
        }

        public NeoplasmBuilding getNeoplasm(Building building) {
            if (building instanceof NeoplasmBuilding cordBuild && cordBuild.team == team) {
                return cordBuild;
            }
            return null;
        }

        public Tile nearbyXY(int dx, int dy) {
            return Vars.world == null || this.tile == null ? null : Vars.world.tile(this.tile.x + dx, this.tile.y + dy);
        }

        public Tile nearbyTile(int rotation, int offsetTrns) {
            if (Vars.world == null || tile == null) return null;
            int trns = block.size / 2 + 1 + offsetTrns;
            int dx = Geometry.d4(rotation).x * trns, dy = Geometry.d4(rotation).y * trns;
            return Vars.world.tile(tile.x + dx, tile.y + dy);
        }

        public Tile nearbyTile(int rotation) {
            return nearbyTile(rotation, 0);
        }

        public boolean passable(Tile tile, boolean checkWall) {
            if (tile == null) return false;

            Block block = tile.block();
            if (block == null) return false;
            Floor floor = tile.floor();
            if (floor == null || floor.isDeep() || floor.isLiquid || floor.liquidDrop != null || !floor.placeableOn) {
                return false;
            }

            // StaticWall extends Prop in Mindustry; never treat solid walls (including ore walls) as empty passable ground.
            if (block instanceof StaticWall || block.solid) return false;
            if (block == pipe) return false;

            return block == Blocks.air
                    || block instanceof SteamVent
                    || block instanceof Prop
                    || block instanceof NeoplasmBlock;
        }

        public boolean passable(Tile tile, boolean checkWall, boolean checkOre) {
            if (tile == null) return false;

            Block block = tile.block();
            if (block == null) return false;
            Floor floor = tile.floor();
            if (floor == null || floor.isDeep() || floor.isLiquid || floor.liquidDrop != null || !floor.placeableOn) {
                return false;
            }

            if (block instanceof StaticWall) {
                if (checkWall && block.itemDrop == null) return false;
                if (checkOre && block.itemDrop != null) return false;
                return false;
            }
            if (block.solid) return false;

            return block == Blocks.air
                    || block instanceof SteamVent
                    || block instanceof Prop
                    || block instanceof NeoplasmBlock;
        }

        public boolean CantReplace(Block block) {
            return block instanceof NeoplasmBlock || block instanceof StaticWall || (block != null && block.solid);
        }

        public boolean isClearForReplacement(Tile target) {
            if (target == null || target.floor() == null) return false;
            Floor floor = target.floor();
            if (floor.isDeep() || floor.isLiquid || floor.liquidDrop != null || !floor.placeableOn) return false;

            Block b = target.block();
            if (b == null || b instanceof StaticWall || b.solid) return false;
            if (b instanceof AirBlock || b instanceof Prop || b instanceof SteamVent) {
                return target.build == null;
            }
            return target.build instanceof CausticCord.CordBuild cord && cord.team == team;
        }

        public void coverVent(Block replacmentBlock, Block cordPlacement) {
            if (Vars.net != null && Vars.net.client()) return;
            Tile origin = this.tile;
            if (origin == null || origin == Vars.emptyTile || origin.floor() == null || Vars.world == null) return;
            if (origin.floor().attributes.get(Attribute.steam) < 1f) return;

            float steam = 0f;
            int clearTiles = 0;
            for (int dy = -1; dy <= 1; dy++) {
                for (int dx = -1; dx <= 1; dx++) {
                    Tile t = Vars.world.tile(origin.x + dx, origin.y + dy);
                    if (t != null && t.floor() != null
                            && (t.build == null || (t.build instanceof CausticCord.CordBuild cb && cb.team == team))) {
                        float s = t.floor().attributes.get(Attribute.steam);
                        if (s >= 1f) {
                            steam += s;
                            clearTiles++;
                            if (t.build == null) setNeoplasmBlock(t, cordPlacement, team, rotation);
                        }
                    }
                }
            }
            if (steam >= 9f && clearTiles >= 9) {
                Tile replacement = Vars.world.tile(origin.x, origin.y);
                if (replacement != null) setNeoplasmBlock(replacement, replacmentBlock, team, rotation);
            }
        }

        public int calculateSpaces(int size, short tileX, short tileY) {
            if (Vars.world == null) return 0;
            int spaceAvailable = 0;
            int offset = -(size - 1) / 2;
            for (int dy = 0; dy < size; dy++) {
                for (int dx = 0; dx < size; dx++) {
                    Tile t = Vars.world.tile(tileX + offset + dx, tileY + offset + dy);
                    if (isClearForReplacement(t)) {
                        spaceAvailable++;
                    }
                }
            }
            return spaceAvailable;
        }

        /**
         * Replaces this cord (and surrounding empty/friendly-cord tiles within toBlock's
         * footprint) with toBlock. Returns true only when replacement actually occurs.
         */
        public boolean ReplaceTo(Block toBlock) {
            if (Vars.net != null && Vars.net.client()) return false;
            if (toBlock == null || tile == null || Vars.world == null) return false;

            int size = toBlock.size;
            int offset = -(size - 1) / 2;
            int spaceAvailable = 0;
            Seq<CausticCord.CordBuild> absorbedCords = new Seq<>();

            for (int dx = 0; dx < size; dx++) {
                for (int dy = 0; dy < size; dy++) {
                    Tile target = Vars.world.tile(tile.x + offset + dx, tile.y + offset + dy);
                    if (!isClearForReplacement(target)) continue;
                    spaceAvailable++;
                    if (target.build instanceof CausticCord.CordBuild cord
                            && cord.team == team && !absorbedCords.contains(cord, true)) {
                        absorbedCords.add(cord);
                    }
                }
            }

            if (spaceAvailable < size * size) return false;

            Seq<Item> savedItems = new Seq<>();
            Seq<Integer> savedAmounts = new Seq<>();
            if (toBlock instanceof CausticSpawner || toBlock instanceof CausticCrafter) {
                for (CausticCord.CordBuild cord : absorbedCords) {
                    if (cord.items == null) continue;
                    for (Item item : Vars.content.items()) {
                        int amount = cord.items.get(item);
                        if (amount <= 0) continue;
                        int index = savedItems.indexOf(item, true);
                        if (index < 0) {
                            savedItems.add(item);
                            savedAmounts.add(amount);
                        } else {
                            savedAmounts.set(index, savedAmounts.get(index) + amount);
                        }
                    }
                }
            }

            Tile replacement = Vars.world.tile(this.tile.x, this.tile.y);
            if (replacement == null) return false;
            setNeoplasmBlock(replacement, toBlock, team, rotation);

            if ((toBlock instanceof CausticSpawner || toBlock instanceof CausticCrafter)
                    && replacement.build != null && replacement.build.items != null) {
                // Only inherit items that the new structure can actually accept and hold.
                for (int i = 0; i < savedItems.size; i++) {
                    Item item = savedItems.get(i);
                    int amount = savedAmounts.get(i);
                    for (int n = 0; n < amount; n++) {
                        if (!replacement.build.acceptItem(replacement.build, item)) break;
                        replacement.build.items.add(item, 1);
                    }
                }
            }
            return true;
        }

        public boolean coverOre(Block replacmentBlock) {
            if (Vars.net != null && Vars.net.client()) return false;
            if (tile == null || Vars.world == null) return false;
            Item drop = tile.drop();
            if (drop == null || !CordCanDrill.contains(drop)) return false;

            int size = replacmentBlock.size;
            int offset = -(size - 1) / 2;
            Tile bestCenter = null;
            int bestScore = -1;

            // Try every valid origin covering this tile and prefer one that stays
            // adjacent to an existing friendly cord/structure outside the new footprint.
            for (int oy = -size + 1; oy <= 0; oy++) {
                for (int ox = -size + 1; ox <= 0; ox++) {
                    Tile center = Vars.world.tile(this.tile.x + ox - offset, this.tile.y + oy - offset);
                    if (center == null) continue;

                    int ore = 0;
                    int clear = 0;
                    boolean coversThis = false;
                    for (int dy = 0; dy < size; dy++) {
                        for (int dx = 0; dx < size; dx++) {
                            Tile t = Vars.world.tile(center.x + offset + dx, center.y + offset + dy);
                            if (t == this.tile) coversThis = true;
                            if (isClearForReplacement(t)) {
                                clear++;
                                Item tDrop = t.drop();
                                if (tDrop != null && CordCanDrill.contains(tDrop)) ore++;
                            }
                        }
                    }
                    if (!coversThis || clear < size * size || ore < Math.min(2, size * size)) continue;

                    // Count surviving friendly Neoplasm buildings touching the drill perimeter.
                    int externalLinks = 0;
                    for (Point2 edge : Edges.getEdges(size)) {
                        Tile outside = Vars.world.tile(center.x + edge.x, center.y + edge.y);
                        if (outside != null && outside.build instanceof NeoplasmBuilding nb && nb.team == team) {
                            externalLinks++;
                        }
                    }
                    int score = (externalLinks > 0 ? 100 : 0) + ore * 10 + externalLinks;
                    if (score > bestScore) {
                        bestScore = score;
                        bestCenter = center;
                    }
                }
            }

            if (bestCenter != null) {
                setNeoplasmBlock(bestCenter, replacmentBlock, team, rotation);
                return true;
            }
            return false;
        }

        /**
         * Sprout cleanly spaced root tendrils from non-cord structures (Cardius Hearts,
         * Spawners, Crafters, Turrets) without wrapping their perimeters in solid rings
         * of touching cords.
         */
        public void growCord(Block block) {
            if (Vars.net != null && Vars.net.client()) {
                grow = false;
                return;
            }
            if (!isCord && !NeoplasmGrowthLimiter.allowExpansion(team)) {
                grow = false;
                return;
            }
            if (!isCord) {
                if (proximityTiles.isEmpty() || tile == null || Vars.world == null) {
                    grow = false;
                    return;
                }

                // Count existing friendly cords already attached to this structure's perimeter.
                int attachedCords = 0;
                for (int i = 0; i < proximityTiles.size; i++) {
                    Tile edge = proximityTiles.get(i);
                    if (edge != null && edge.build instanceof CausticCord.CordBuild cb && cb.team == team) {
                        attachedCords++;
                    }
                }

                // Hearts seed up to 4 evenly spaced arteries (roughly one per side);
                // secondary structures (spawners/crafters/turrets) only sprout a new
                // branch if they have fewer than 2 attached cords so they never clump.
                int maxAttached = source ? 4 : 2;
                if (attachedCords >= maxAttached) {
                    grow = false;
                    return;
                }

                // Pick a random open perimeter tile that is NOT directly adjacent to any
                // other Neoplasm building (apart from this parent structure itself), keeping
                // outgoing veins cleanly separated from their very first segment.
                int start = Mathf.random(proximityTiles.size - 1);
                Tile chosen = null;
                for (int i = 0; i < proximityTiles.size; i++) {
                    Tile candidate = proximityTiles.get((start + i) % proximityTiles.size);
                    if (candidate == null || candidate.build != null || !passable(candidate, true)) continue;
                    if (hasOtherNeoplasmNearby(candidate, 1)) continue;
                    chosen = candidate;
                    break;
                }

                if (chosen != null) {
                    setNeoplasmBlock(chosen, block, team, 0);
                    if (chosen.build instanceof CausticCord.CordBuild cordBuild) {
                        int outRot = outwardDirection(chosen);
                        cordBuild.facingRot = outRot;
                        // Fan initial arteries from a Heart across distinct objectives so veins
                        // immediately head toward ores, vents, and the enemy base in different directions.
                        if (source) {
                            int[] tasks = {
                                    classicMod.library.ai.PathfinderExtended.fieldOres,
                                    classicMod.library.ai.PathfinderExtended.fieldVent,
                                    mindustry.ai.Pathfinder.fieldCore
                            };
                            cordBuild.task = tasks[Mathf.mod(attachedCords, tasks.length)];
                        }
                    }
                }
            }
            grow = false;
        }

        /** True if any NeoplasmBuilding other than this building lies within {@code radius} tiles of {@code center}. */
        private boolean hasOtherNeoplasmNearby(Tile center, int radius) {
            for (int dy = -radius; dy <= radius; dy++) {
                for (int dx = -radius; dx <= radius; dx++) {
                    if (dx == 0 && dy == 0) continue;
                    Tile other = Vars.world.tile(center.x + dx, center.y + dy);
                    if (other != null && other.build instanceof NeoplasmBuilding nb && nb != this) {
                        return true;
                    }
                }
            }
            return false;
        }

        /** Cardinal direction pointing outward from this building's footprint to an adjacent edge tile. */
        private int outwardDirection(Tile edgeTile) {
            for (int dir = 0; dir < 4; dir++) {
                Point2 d = Geometry.d4[dir];
                Tile inside = Vars.world.tile(edgeTile.x - d.x, edgeTile.y - d.y);
                if (inside != null && inside.build == this) {
                    return dir;
                }
            }
            int rel = this.tile.relativeTo(edgeTile);
            return rel >= 0 ? rel : 0;
        }

        @Override
        public void updateProximity() {
            proximityTiles.clear();
            if (Vars.world != null && this.tile != null) {
                Point2[] nearby = Edges.getEdges(size);
                for (Point2 point : nearby) {
                    Tile other = Vars.world.tile(this.tile.x + point.x, this.tile.y + point.y);
                    if (other != null) {
                        proximityTiles.add(other);
                    }
                }
            }

            super.updateProximity();
        }

        public void updateBeat() {
            previousBeat = 0f;
        }

        public void updateAfterBeat() {
        }

        public boolean deathImminent() {
            // Keep Heart-connected structures alive even if a visual pulse is delayed;
            // Cords are actively maintained and reconnected by NeoplasmCordNetwork.
            if (source) return false;
            if (tile != null && NeoplasmCordNetwork.isConnected(team, tile)) return false;
            float timeout = block instanceof CausticCord ? 3600f : 1800f;
            return previousBeat >= timeout;
        }

        public void death() {
            Fx.neoplasiaSmoke.at(this.x + Mathf.random(1), this.y + Mathf.random(1));
            Events.fire(new EventType.BlockDestroyEvent(this.tile));

            if (this.block.hasLiquids && Vars.state.rules.damageExplosions) {
                this.liquids.each((liquid, amountx) -> {
                    float splash = Mathf.clamp(liquidCapacity / 4.0F, 0.0F, 10.0F);

                    for (int i = 0; (float) i < Mathf.clamp(amountx / 5.0F, 0.0F, 30.0F); ++i) {
                        Time.run((float) i / 2.0F, () -> {
                            if (Vars.world == null) return;
                            Tile other = Vars.world.tileWorld(this.x + (float) Mathf.range(this.block.size * 8 / 2), this.y + (float) Mathf.range(this.block.size * 8 / 2));
                            if (other != null) {
                                Puddles.deposit(other, liquid, splash);
                            }
                        });
                    }
                });
            }

            destroySound.at(this);

            if (this.tile != null && this.tile != Vars.emptyTile) {
                this.tile.remove();
            }

            this.remove();
            this.afterDestroyed();
        }

        @Override
        public void killed() {
            death();
            super.killed();
        }

        public float moveFromLiquid(Building from, Liquid liquid) {
            Building next = this;
            if (from == null || from.liquids == null || next.liquids == null) {
                return 0.0F;
            }
            next = next.getLiquidDestination(from, liquid);
            if (next != null && next.team == from.team && next.block.hasLiquids && from.liquids.get(liquid) > 0.1F) {
                float ofract = next.liquids.get(liquid) / next.block.liquidCapacity;
                float fromPressure = (from instanceof NeoplasmBuilding nb) ? nb.localLiquidPressure : from.block.liquidPressure;
                float fract = from.liquids.get(liquid) / from.block.liquidCapacity * Math.max(0.1f, fromPressure);
                float flow = Math.min(Mathf.clamp(fract - ofract) * from.block.liquidCapacity, from.liquids.get(liquid));
                flow = Math.min(flow, next.block.liquidCapacity - next.liquids.get(liquid));
                if (flow > 0.0F && ofract <= fract && next.acceptLiquid(from, liquid)) {
                    next.handleLiquid(from, liquid, flow);
                    from.liquids.remove(liquid, flow);
                    return flow;
                }

                if (!next.block.consumesLiquid(liquid) && next.liquids.currentAmount() / next.block.liquidCapacity > 0.1F && fract > 0.1F) {
                    float fx = (from.x + next.x) / 2.0F;
                    float fy = (from.y + next.y) / 2.0F;
                    Liquid other = next.liquids.current();
                    if (other != null && other.blockReactive && liquid.blockReactive) {
                        if ((!(other.flammability > 0.3F) || !(liquid.temperature > 0.7F)) && (!(liquid.flammability > 0.3F) || !(other.temperature > 0.7F))) {
                            if (liquid.temperature > 0.7F && other.temperature < 0.55F || other.temperature > 0.7F && liquid.temperature < 0.55F) {
                                this.liquids.remove(liquid, Math.min(from.liquids.get(liquid), 0.7F * Time.delta));
                                if (Mathf.chanceDelta(0.20000000298023224)) {
                                    Fx.steam.at(fx, fy);
                                }
                            }
                        } else {
                            from.damageContinuous(1.0F);
                            next.damageContinuous(1.0F);
                            if (Mathf.chanceDelta(0.1)) {
                                Fx.fire.at(fx, fy);
                            }
                        }
                    }
                }
            }
            return 0.0F;
        }

        public void takeBlood() {
            if (source || liquids == null || liquids.get(blood) >= liquidCapacity) return;

            for (int i = 0; i < proximity.size; ++i) {
                Building other = proximity.get(i);
                if (!(other instanceof NeoplasmBuilding neoplasmBuilding)
                        || neoplasmBuilding.team != team || neoplasmBuilding.deathImminent()) continue;

                float freeCapacity = Math.max(0f, liquidCapacity - liquids.get(blood));
                float amount = Math.min(freeCapacity, neoplasmBuilding.liquids.get(blood));
                if (amount <= 0f) continue;

                neoplasmBuilding.liquids.remove(blood, amount);
                liquids.add(blood, amount);
                if (liquids.get(blood) >= liquidCapacity) break;
            }
        }

        public boolean isGrown() {
            return grown;
        }

        @Override
        public void update() {
            super.update();

            // Cords are maintained by the network manager, not by fragile visual
            // pulse timing. Keep all mature cord segments alive; disconnected ones
            // are actively repaired by CordBuild instead of exploding.
            if (this instanceof CausticCord.CordBuild && grown) {
                previousBeat = 0f;
                deathTimer = 0f;
            }

            takeBlood();
            timer += delta();
            previousBeat += delta();
            if (timer >= 10f) {
                timer = 0;
            }

            if (!source) {
                localLiquidPressure = Math.max(0.5f, localLiquidPressure - delta() / 100f);
                for (int i = 0; i < proximity.size; ++i) {
                    Building other = proximity.get(i);
                    if (other instanceof NeoplasmBuilding nb && nb.team == team) {
                        localLiquidPressure = Math.max(localLiquidPressure, nb.localLiquidPressure * 0.99f);
                    }
                }
            } else {
                localLiquidPressure = liquidPressure;
            }

            if (grown) {
                if (deathImminent()) deathTimer += delta();
                else deathTimer = 0;
                if (deathTimer >= 5) {
                    death();
                    return;
                }

                for (int i = 0; i < proximity.size; ++i) {
                    Building other = proximity.get(i);
                    if (other instanceof NeoplasmBuilding neoplasmBuilding && neoplasmBuilding.team == team) {
                        if (neoplasmBuilding.beat >= 1.2f && !source && !neoplasmBuilding.deathImminent()) {
                            previousBeat = 0f;
                            deathTimer = 0f;
                            if (!alreadyBeat) {
                                ready = true;
                                grow = true;
                            }
                        }
                    }
                }

                if (ready && !alreadyBeat) {
                    if (beatTimer >= 2) {
                        if (priority > 0) priority -= 1;
                        updateBeat();
                        // updateBeat() may replace this block; stop touching stale state if removed.
                        if (!isValid() || tile == null || tile.build != this) return;
                        beatTimer = 0;
                        ready = false;
                        alreadyBeat = true;
                        beat = 1.5f;
                    }
                }

                if (alreadyBeat) {
                    if (beatTimer >= 14) {
                        alreadyBeat = false;
                        beatTimer = 0;
                    }
                }
                if (ready || (alreadyBeat && !source)) beatTimer += delta();

                if (beat > 1.06f) {
                    beat = Mathf.lerpDelta(beat, 1f, 0.15f);
                } else {
                    if (beat > 1f) {
                        updateAfterBeat();
                        beat = 1f;
                    }
                }

            } else {
                if (this.tile != null && this.tile != Vars.emptyTile && this.tile.floor() != null
                        && this instanceof CausticCord.CordBuild) {
                    if (isCord && tile.drop() != null && CordCanDrill.contains(tile.drop())) {
                        if (coverOre(drill)) return;
                    }
                    if (isCord && this.tile.floor().attributes.get(Attribute.steam) >= 1f) {
                        coverVent(core, pipe);
                        if (tile == null || tile.build != this) return;
                    }
                }
                if (!initalized) {
                    beat = (float) -block.size / (block.size + 1.25f);
                    initalized = true;
                } else {
                    beat = Mathf.lerpDelta(beat, 1f, 0.1f);
                    if (beat >= 0.95f) {
                        beat = 1f;

                        ready = alreadyBeat = grow = false;
                        beatTimer = 0f;

                        grown = true;
                    }
                }
            }
        }

        @Override
        public void write(Writes write) {
            super.write(write);

            write.bool(grown);
            write.bool(initalized);
        }

        @Override
        public void read(Reads read, byte revision) {
            super.read(read, revision);

            grown = read.bool();
            initalized = read.bool();
        }
    }
}
