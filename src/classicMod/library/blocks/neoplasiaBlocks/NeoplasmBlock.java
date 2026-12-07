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
import mindustry.Vars;
import mindustry.content.*;
import mindustry.entities.Puddles;
import mindustry.game.EventType;
import mindustry.gen.Building;
import mindustry.type.Liquid;
import mindustry.world.*;
import mindustry.world.blocks.environment.*;
import mindustry.world.meta.Attribute;

import static classicMod.content.RVars.CordCanDrill;

public class NeoplasmBlock extends Block {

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
            Draw.color(Tmp.c1.set(Color.white).lerp(beatColor, Mathf.clamp(beat - 1f)));
        }

        public NeoplasmBuilding getNeoplasm(Building building) {
            if (building instanceof NeoplasmBuilding cordBuild) {
                return cordBuild;
            } else {
                return null;
            }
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
            // StaticWall extends Prop in Mindustry, so explicitly exclude walls and solid obstacles.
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

        public void coverVent(Block replacmentBlock, Block cordPlacement) {
            if (this.tile == null || this.tile.floor() == null) return;
            float steam = 0;
            if (this.tile.floor().attributes.get(Attribute.steam) >= 1) {
                for (int dy = -1; dy < 2; dy++) {
                    for (int dx = -1; dx < 2; dx++) {
                        Tile other = Vars.world.tile(this.tile.x + dx, this.tile.y + dy);
                        if (other != null && isPassableFloor(other) && (other.build == null || other.build instanceof CausticCord.CordBuild)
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
                if (replacement != null) replacement.setBlock(replacmentBlock, team, rotation);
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
                            && (target.block() instanceof AirBlock || target.block() instanceof CausticCord || (!target.solid() && target.build == null))) {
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
                        // Avoid sprouting directly side-by-side with an existing cord on the same edge.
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
                            // Spread initial tendrils cleanly across vents, ores, and enemy core.
                            int pick = Mathf.random(0, 2);
                            cordBuild.task = pick == 0 ? classicMod.library.ai.PathfinderCustom.fieldVent
                                    : (pick == 1 ? classicMod.library.ai.PathfinderCustom.fieldOres
                                    : classicMod.library.ai.PathfinderCustom.fieldCore);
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
        }

        public void updateAfterBeat() {

        }

        public boolean deathImminent() {
            return previousBeat >= 600f;
        }

        public void death() {
            Fx.neoplasiaSmoke.at(this.x + Mathf.random(1), this.y + Mathf.random(1));
            if (this.tile != null) Events.fire(new EventType.BlockDestroyEvent(this.tile));

            if (this.block.hasLiquids && Vars.state.rules.damageExplosions) {
                this.liquids.each((liquid, amountx) -> {
                    float splash = Mathf.clamp(liquidCapacity / 4.0F, 0.0F, 10.0F);

                    for (int i = 0; (float) i < Mathf.clamp(amountx / 5.0F, 0.0F, 30.0F); ++i) {
                        Time.run((float) i / 2.0F, () -> {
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
            if (from == null) {
                return 0.0F;
            } else {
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

                    if (!next.block.consumesLiquid(liquid) && next.liquids.currentAmount() / next.block.liquidCapacity > 0.1F && fract > 0.1F) {
                        float fx = (from.x + next.x) / 2.0F;
                        float fy = (from.y + next.y) / 2.0F;
                        Liquid other = next.liquids.current();
                        if (other.blockReactive && liquid.blockReactive) {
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
            if (timer >= 10f) {
                timer = 0;
            }

            if (grown) {
                if (!source && deathImminent()) deathTimer += delta();
                else deathTimer = 0;
                if (!source && deathTimer >= 5) {
                    death();
                    return;
                }

                for (int i = 0; i < proximity.size; ++i) {
                    Building other = proximity.get(i);
                    if (other instanceof NeoplasmBuilding neoplasmBuilding && other.team == team) {
                        if (neoplasmBuilding.beat >= 1.18f && !source && !alreadyBeat && !ready
                                && !neoplasmBuilding.deathImminent() && isGrown() && neoplasmBuilding.isGrown()) {
                            ready = true;
                            grow = true;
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
                    // Refractory period (12 ticks) outlasts neighbor pulse (~3.5 ticks) to stop echo loops,
                    // while finishing before the fastest 15-tick Heart danger beat arrives.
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
