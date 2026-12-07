package classicMod.library.blocks.neoplasiaBlocks;

import arc.Events;
import arc.graphics.Color;
import arc.graphics.g2d.Draw;
import arc.math.Mathf;
import arc.math.geom.*;
import arc.struct.Seq;
import arc.util.*;
import arc.util.io.*;
import classicMod.content.*;
import classicMod.library.ai.PathfinderCustom;
import mindustry.Vars;
import mindustry.content.*;
import mindustry.entities.Puddles;
import mindustry.game.EventType;
import mindustry.gen.Building;
import mindustry.type.Item;
import mindustry.type.Liquid;
import mindustry.world.*;
import mindustry.world.blocks.environment.*;
import mindustry.world.meta.Attribute;

import static classicMod.content.RVars.CordCanDrill;

public class NeoplasmBlock extends Block {

    public static final int BIT_BERYLLIUM = 1;
    public static final int BIT_GRAPHITE = 1 << 1;
    public static final int BIT_OXIDE = 1 << 2;
    public static final int BIT_TUNGSTEN = 1 << 3;

    public boolean source = false;
    public Color beatColor = Color.valueOf("cd6240");
    public Color adrenalBeatColor = Color.valueOf("ff5938");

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

    public static int itemBit(Item item) {
        if (item == Items.beryllium) return BIT_BERYLLIUM;
        if (item == Items.graphite) return BIT_GRAPHITE;
        if (item == Items.oxide) return BIT_OXIDE;
        if (item == Items.tungsten) return BIT_TUNGSTEN;
        return 0;
    }

    /** Returns true if placing a cord at {@code candidate} would complete a 2x2 solid clump of cords. */
    public static boolean wouldForm2x2Cord(Tile candidate) {
        if (candidate == null) return false;
        int x = candidate.x, y = candidate.y;
        return (isCordTile(x + 1, y) && isCordTile(x, y + 1) && isCordTile(x + 1, y + 1))
                || (isCordTile(x - 1, y) && isCordTile(x, y + 1) && isCordTile(x - 1, y + 1))
                || (isCordTile(x + 1, y) && isCordTile(x, y - 1) && isCordTile(x + 1, y - 1))
                || (isCordTile(x - 1, y) && isCordTile(x, y - 1) && isCordTile(x - 1, y - 1));
    }

    public static boolean isCordTile(int x, int y) {
        Tile t = Vars.world.tile(x, y);
        return t != null && t.build instanceof CausticCord.CordBuild;
    }

    /** Computes cardinal direction (0..3) pointing outward from {@code from} toward {@code to}. */
    public static int outwardDirection(Tile from, Tile to) {
        if (from == null || to == null) return 0;
        int dx = to.x - from.x;
        int dy = to.y - from.y;
        if (Math.abs(dx) >= Math.abs(dy)) {
            return dx >= 0 ? 0 : 2;
        }
        return dy >= 0 ? 1 : 3;
    }

    public class NeoplasmBuilding extends Building {
        Block pipe = RBlocks.cord;
        Block core = RBlocks.heart;
        Block drill = RBlocks.neoplasiaDrill;

        float drain = 0.25f;

        public float previousBeat = 0f;
        /** Heartbeat hop distance from nearest living Cardius Heart. */
        public int hopDist = 999;
        /** Bitmask of item types requested by downstream spawners/crafters. */
        public int downstreamDemand = 0;

        Liquid blood = Liquids.neoplasm;
        public Seq<Tile> proximityTiles = new Seq<>();

        boolean grown = false, initalized = false;
        float beat = 1, beatTimer = 0, priority = 0, deathTimer = 0, timer = 0, delayTimer = 0;
        boolean ready = false, alreadyBeat = false, grow = false, reset = false;

        /** Override in consumers (CausticSpawner / CausticCrafter) to advertise wanted items. */
        public int getLocalDemandMask() {
            return 0;
        }

        public void refreshDemandSignal() {
            int mask = getLocalDemandMask();
            for (int i = 0; i < proximity.size; i++) {
                Building other = proximity.get(i);
                if (other instanceof NeoplasmBuilding nb && nb.team == team) {
                    int local = nb.getLocalDemandMask();
                    if (local != 0) mask |= local;
                    else if (nb.hopDist >= this.hopDist) mask |= nb.downstreamDemand;
                }
            }
            downstreamDemand = mask;
        }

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

        public Color activeBeatColor() {
            return NeoplasmColonyManager.isAdrenalActive(team) ? adrenalBeatColor : beatColor;
        }

        public void drawBeat(float xscl, float yscl, float offsetSclBeat) {
            float xs = (xscl > 0) ? xscl + ((beat - 1f) * offsetSclBeat) : xscl - ((beat - 1f) * offsetSclBeat);
            float ys = (yscl > 0) ? yscl + ((beat - 1f) * offsetSclBeat) : yscl - ((beat - 1f) * offsetSclBeat);
            Draw.scl(xs, ys);
            Color pulse = activeBeatColor();
            float starveTint = !source && previousBeat > 240f ? Mathf.clamp((previousBeat - 240f) / 360f) : 0f;
            Tmp.c1.set(Color.white).lerp(pulse, Mathf.clamp(beat - 1f));
            if (starveTint > 0f) Tmp.c1.lerp(Color.darkGray, starveTint * 0.55f);
            Draw.color(Tmp.c1);
        }

        public NeoplasmBuilding getNeoplasm(Building building) {
            if (building instanceof NeoplasmBuilding cordBuild) {
                return cordBuild;
            }
            return null;
        }

        public Tile nearbyXY(int dx, int dy) {
            return Vars.world.tile(this.tile.x + dx, this.tile.y + dy);
        }

        public Tile nearbyTile(int rotation, int offsetTrns) {
            int trns = block.size / 2 + 1 + offsetTrns;
            int dx = Geometry.d4(rotation).x * trns, dy = Geometry.d4(rotation).y * trns;
            return Vars.world.tile(tile.x + dx, tile.y + dy);
        }

        public Tile nearbyTile(int rotation) {
            return nearbyTile(rotation, 0);
        }

        public boolean isPassableFloor(Tile tile) {
            if (tile == null || tile.floor() == null) return false;
            Floor floor = tile.floor();
            return !floor.isDeep() && !floor.isLiquid && floor.liquidDrop == null;
        }

        public boolean passable(Tile tile, boolean checkWall) {
            return passable(tile, checkWall, false);
        }

        public boolean passable(Tile tile, boolean checkWall, boolean checkOre) {
            if (tile == null || !isPassableFloor(tile)) return false;

            Block block = tile.block();
            if (block == null) return false;
            if (block instanceof StaticWall) return false;
            if (block.solid && !(block instanceof NeoplasmBlock)) return false;

            return block == Blocks.air
                    || block instanceof SteamVent
                    || block instanceof Prop
                    || block instanceof NeoplasmBlock;
        }

        public boolean CantReplace(Block block) {
            return block == null
                    || block instanceof NeoplasmBlock
                    || block instanceof StaticWall
                    || (block != Blocks.air && block.solid);
        }

        /** Corrode adjacent enemy structures touching this living Neoplasm organ. */
        public boolean corrodeAdjacentEnemies(float damage) {
            if (tile == null) return false;
            boolean corrodedAny = false;
            Building lastDamaged = null;
            for (int i = 0; i < proximityTiles.size; i++) {
                Tile adj = proximityTiles.get(i);
                if (adj == null) continue;
                Building other = adj.build;
                if (other != null && other.isValid() && other.team != team && other != lastDamaged) {
                    lastDamaged = other;
                    other.damage(damage);
                    if (Mathf.chance(0.45f)) {
                        RFx.causticCorrode.at(
                                (this.x + other.x) * 0.5f,
                                (this.y + other.y) * 0.5f
                        );
                    }
                    corrodedAny = true;
                }
            }
            return corrodedAny;
        }

        public void coverVent(Block replacmentBlock, Block cordPlacement) {
            if (this.tile == null || this.tile.floor() == null) return;
            float steam = 0;
            if (this.tile.floor().attributes.get(Attribute.steam) >= 1) {
                for (int dy = -1; dy < 2; dy++) {
                    for (int dx = -1; dx < 2; dx++) {
                        Tile other = Vars.world.tile(this.tile.x + dx, this.tile.y + dy);
                        if (other != null && isPassableFloor(other)
                                && (other.build == null || other.build instanceof CausticCord.CordBuild)
                                && !(other.block() instanceof StaticWall) && !other.solid()) {
                            steam += other.floor().attributes.get(Attribute.steam);
                            if (other.floor().attributes.get(Attribute.steam) >= 1) {
                                if (other.build == null) other.setBlock(cordPlacement, team, rotation);
                            }
                        }
                    }
                }
            }
            if (steam >= 9f) {
                Tile replacement = Vars.world.tile(this.tile.x, this.tile.y);
                if (replacement != null) {
                    replacement.setBlock(replacmentBlock, team, rotation);
                    RFx.adrenalPulse.at(replacement.worldx(), replacement.worldy());
                }
            }
        }

        public int calculateSpaces(int size, short tileX, short tileY) {
            int spaceAvaliable = 0;
            int offset = -(size - 1) / 2;
            for (int dy = offset; dy < offset + size; dy++) {
                for (int dx = offset; dx < offset + size; dx++) {
                    Tile other = Vars.world.tile(tileX + dx, tileY + dy);
                    if (other != null && isPassableFloor(other)
                            && !(other.block() instanceof StaticWall) && !other.solid()
                            && (other.build == null || other.build instanceof CausticCord.CordBuild)) {
                        spaceAvaliable += 1;
                    }
                }
            }
            return spaceAvaliable;
        }

        public boolean ReplaceTo(Block toBlock) {
            if (toBlock == null || this.tile == null) return false;
            int size = toBlock.size;
            int offset = -(size - 1) / 2;
            int spaceAvaliable = 0;
            for (int dx = offset; dx < offset + size; dx++) {
                for (int dy = offset; dy < offset + size; dy++) {
                    Tile target = Vars.world.tile(tile.x + dx, tile.y + dy);
                    if (target != null && isPassableFloor(target)
                            && !(target.block() instanceof StaticWall)
                            && (target.block() instanceof AirBlock || target.block() instanceof CausticCord
                            || (!target.solid() && target.build == null)
                            || target.build == this)) {
                        spaceAvaliable++;
                    }
                }
            }

            if (spaceAvaliable >= size * size) {
                Tile replacement = Vars.world.tile(this.tile.x, this.tile.y);
                if (replacement != null) {
                    replacement.setBlock(toBlock, team, rotation);
                    return replacement.block() == toBlock;
                }
            }
            return false;
        }

        public void coverOre(Block replacmentBlock) {
            if (tile == null || tile.drop() == null || !CordCanDrill.contains(tile.drop())) return;
            int size = replacmentBlock.size;
            int offset = -(size - 1) / 2;
            int ore = 0;
            int clear = 0;
            for (int dy = offset; dy < offset + size; dy++) {
                for (int dx = offset; dx < offset + size; dx++) {
                    Tile other = Vars.world.tile(this.tile.x + dx, this.tile.y + dy);
                    if (other != null && isPassableFloor(other)
                            && !(other.block() instanceof StaticWall) && !other.solid()
                            && (other.build == null || other.build instanceof CausticCord.CordBuild)) {
                        clear++;
                        if (other.drop() != null && CordCanDrill.contains(other.drop())) ore++;
                    }
                }
            }
            if (clear >= size * size && ore >= size * size) {
                Tile replacement = Vars.world.tile(this.tile.x, this.tile.y);
                if (replacement != null) replacement.setBlock(replacmentBlock, team, rotation);
            }
        }

        public void growCord(Block block) {
            if (!isCord && !proximityTiles.isEmpty()) {
                int start = Mathf.random(0, proximityTiles.size - 1);
                for (int i = 0; i < proximityTiles.size; i++) {
                    Tile target = proximityTiles.get((start + i) % proximityTiles.size);
                    if (target != null && target.build == null && !CantReplace(target.block())
                            && passable(target, true, true) && !wouldForm2x2Cord(target)) {
                        int adjCords = 0;
                        for (int d = 0; d < 4; d++) {
                            Tile adj = target.nearby(d);
                            if (adj != null && adj.build instanceof CausticCord.CordBuild && adj.build.team == team) {
                                adjCords++;
                            }
                        }
                        if (adjCords > 0) continue;

                        target.setBlock(block, team);
                        if (target.build instanceof CausticCord.CordBuild cordBuild) {
                            int dir = outwardDirection(this.tile, target);
                            cordBuild.facingRot = dir;
                            cordBuild.hopDist = this.hopDist + 1;
                            int pick = Mathf.random(0, 2);
                            cordBuild.task = pick == 0 ? PathfinderCustom.fieldVent
                                    : (pick == 1 ? PathfinderCustom.fieldOres
                                    : PathfinderCustom.fieldCore);
                        }
                        break;
                    }
                }
            }
            grow = false;
        }

        @Override
        public void updateProximity() {
            proximityTiles.clear();
            Point2[] nearby = Edges.getEdges(size);
            for (Point2 point : nearby) {
                Tile other = Vars.world.tile(tile.x + point.x, tile.y + point.y);
                if (other != null) {
                    proximityTiles.add(other);
                }
            }

            super.updateProximity();
        }

        public void updateBeat() {
            previousBeat = 0f;
            refreshDemandSignal();

            // Living tissue heals gently on every connected heartbeat (faster during Adrenal Surge).
            if (health < maxHealth) {
                float healFrac = NeoplasmColonyManager.isAdrenalActive(team) ? 0.025f : 0.008f;
                heal(maxHealth * healFrac);
            }
        }

        public void updateAfterBeat() {

        }

        public boolean deathImminent() {
            return !source && previousBeat >= 480f;
        }

        public void death() {
            Fx.neoplasiaSmoke.at(this.x + Mathf.random(1), this.y + Mathf.random(1));
            if (this.tile != null) Events.fire(new EventType.BlockDestroyEvent(this.tile));

            if (this.block.hasLiquids && Vars.state.rules.damageExplosions) {
                this.liquids.each((liquid, amountx) -> {
                    float splash = Mathf.clamp(liquidCapacity / 4.0F, 0.0F, 10.0F);
                    for (int i = 0; (float) i < Mathf.clamp(amountx / 5.0F, 0.0F, 24.0F); ++i) {
                        Time.run((float) i / 2.0F, () -> {
                            Tile other = Vars.world.tileWorld(
                                    this.x + (float) Mathf.range(this.block.size * 8 / 2),
                                    this.y + (float) Mathf.range(this.block.size * 8 / 2)
                            );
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
            if (from == null) return 0.0F;
            next = next.getLiquidDestination(from, liquid);
            if (next.team == from.team && next.block.hasLiquids && from.liquids.get(liquid) > 0.1F) {
                float ofract = next.liquids.get(liquid) / next.block.liquidCapacity;
                float fract = from.liquids.get(liquid) / from.block.liquidCapacity * from.block.liquidPressure;
                float flow = Math.min(Mathf.clamp(fract - ofract) * from.block.liquidCapacity, from.liquids.get(liquid));
                flow = Math.min(flow, next.block.liquidCapacity - next.liquids.get(liquid));
                if (flow > 0.0F && ofract <= fract && next.acceptLiquid(from, liquid)) {
                    next.handleLiquid(from, liquid, flow);
                    from.liquids.remove(liquid, flow);
                    return flow;
                }
            }
            return 0.0F;
        }

        public void takeBlood() {
            for (int i = 0; i < proximity.size; ++i) {
                Building other = proximity.get(i);
                if (other instanceof NeoplasmBuilding neoplasmBuilding && other.team == team) {
                    if (!source && !neoplasmBuilding.deathImminent() && liquids.get(blood) < liquidCapacity) {
                        float needed = liquidCapacity - liquids.get(blood);
                        float amount = Math.min(needed, neoplasmBuilding.liquids.get(blood));
                        if (amount > 0f) {
                            neoplasmBuilding.liquids.remove(blood, amount);
                            liquids.add(blood, amount);
                        }
                    }
                }
            }
        }

        public boolean isGrown() {
            return grown;
        }

        @Override
        public void update() {
            super.update();

            takeBlood();
            timer += delta();
            previousBeat += delta();
            if (timer >= 10f) timer = 0;

            if (grown) {
                if (deathImminent()) deathTimer += delta();
                else deathTimer = 0;
                if (!source && deathTimer >= 5f) {
                    death();
                    return;
                }

                // Propagate heartbeat wave & hop distance strictly outward from living Hearts.
                for (int i = 0; i < proximity.size; ++i) {
                    Building other = proximity.get(i);
                    if (other instanceof NeoplasmBuilding neoplasmBuilding && other.team == team) {
                        if (neoplasmBuilding.beat >= 1.18f && !source && !alreadyBeat && !ready
                                && !neoplasmBuilding.deathImminent() && isGrown() && neoplasmBuilding.isGrown()) {
                            ready = true;
                            grow = true;
                            hopDist = Math.min(998, neoplasmBuilding.hopDist + 1);
                        }
                    }
                }

                if (ready && !alreadyBeat) {
                    if (beatTimer >= 2f) {
                        if (priority > 0) priority -= 1;
                        beatTimer = 0f;
                        ready = false;
                        alreadyBeat = true;
                        beat = 1.5f;
                        updateBeat();
                        if (!isValid() || tile == null || tile.build != this) return;
                    }
                }

                if (alreadyBeat) {
                    if (beatTimer >= 12f) {
                        alreadyBeat = false;
                        beatTimer = 0f;
                    }
                }
                if ((ready || alreadyBeat) && !source) beatTimer += delta();

                if (beat > 1.06f) {
                    beat -= delta() * 0.13f;
                    if (beat <= 1.06f) {
                        beat = 1f;
                        updateAfterBeat();
                    }
                } else if (beat != 1f) {
                    if (beat > 1f) {
                        beat = 1f;
                        updateAfterBeat();
                    } else {
                        beat = 1f;
                    }
                }
            } else {
                if (this.tile != null && this.tile.floor() != null && this instanceof CausticCord.CordBuild) {
                    if (isCord && tile.drop() != null) {
                        coverOre(drill);
                        if (!isValid() || tile.build != this) return;
                    }
                    if (isCord && this.tile.floor().attributes.get(Attribute.steam) >= 1) {
                        coverVent(core, pipe);
                        if (!isValid() || tile.build != this) return;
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
