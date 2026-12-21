/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.Core
 *  arc.Events
 *  arc.graphics.Color
 *  arc.graphics.g2d.Draw
 *  arc.math.Mathf
 *  arc.math.geom.Geometry
 *  arc.math.geom.Point2
 *  arc.math.geom.Position
 *  arc.struct.Seq
 *  arc.util.Time
 *  arc.util.Tmp
 *  arc.util.io.Reads
 *  arc.util.io.Writes
 *  mindustry.Vars
 *  mindustry.content.Blocks
 *  mindustry.content.Fx
 *  mindustry.content.Items
 *  mindustry.content.Liquids
 *  mindustry.content.StatusEffects
 *  mindustry.entities.Fires
 *  mindustry.entities.Puddles
 *  mindustry.entities.Units
 *  mindustry.entities.bullet.BulletType
 *  mindustry.entities.bullet.LiquidBulletType
 *  mindustry.game.EventType$BlockDestroyEvent
 *  mindustry.game.Team
 *  mindustry.gen.Building
 *  mindustry.gen.Bullet
 *  mindustry.gen.Puddle
 *  mindustry.type.Item
 *  mindustry.type.Liquid
 *  mindustry.world.Block
 *  mindustry.world.Edges
 *  mindustry.world.Tile
 *  mindustry.world.blocks.environment.AirBlock
 *  mindustry.world.blocks.environment.Floor
 *  mindustry.world.blocks.environment.Prop
 *  mindustry.world.blocks.environment.StaticWall
 *  mindustry.world.blocks.environment.SteamVent
 *  mindustry.world.meta.Attribute
 */
package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.Events;
import arc.graphics.Color;
import arc.graphics.g2d.Draw;
import arc.math.Mathf;
import arc.math.geom.Geometry;
import arc.math.geom.Point2;
import arc.math.geom.Position;
import arc.struct.Seq;
import arc.util.Time;
import arc.util.Tmp;
import arc.util.io.Reads;
import arc.util.io.Writes;
import classicMod.content.NeoplasmSettings;
import classicMod.content.RBlocks;
import classicMod.content.RFx;
import classicMod.content.RSounds;
import classicMod.content.RVars;
import classicMod.library.blocks.neoplasiaBlocks.CausticCord;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import java.util.Arrays;
import mindustry.Vars;
import mindustry.content.Blocks;
import mindustry.content.Fx;
import mindustry.content.Items;
import mindustry.content.Liquids;
import mindustry.content.StatusEffects;
import mindustry.entities.Fires;
import mindustry.entities.Puddles;
import mindustry.entities.Units;
import mindustry.entities.bullet.BulletType;
import mindustry.entities.bullet.LiquidBulletType;
import mindustry.game.EventType;
import mindustry.game.Team;
import mindustry.gen.Building;
import mindustry.gen.Bullet;
import mindustry.gen.Puddle;
import mindustry.type.Item;
import mindustry.type.Liquid;
import mindustry.world.Block;
import mindustry.world.Edges;
import mindustry.world.Tile;
import mindustry.world.blocks.environment.AirBlock;
import mindustry.world.blocks.environment.Floor;
import mindustry.world.blocks.environment.Prop;
import mindustry.world.blocks.environment.StaticWall;
import mindustry.world.blocks.environment.SteamVent;
import mindustry.world.meta.Attribute;

public class NeoplasmBlock
extends Block {
    public static final int TIER_BASE = 0;
    public static final int TIER_HEAVY = 1;
    public static final int TIER_OXIDE = 2;
    public static final int TIER_APEX = 3;
    public static final int TIER_COUNT = 4;
    public static final int BIT_BERYLLIUM = 1;
    public static final int BIT_GRAPHITE = 2;
    public static final int BIT_OXIDE = 4;
    public static final int BIT_TUNGSTEN = 8;
    public static final byte NO_DEMAND = 120;
    private static int nextWaveId = 1;
    public boolean source = false;
    public Color beatColor = Color.valueOf((String)"cd6240");
    public Color adrenalBeatColor = Color.valueOf((String)"ff5938");
    public boolean isCord = false;

    public static int allocateWaveId() {
        if (nextWaveId >= 0x7FFFFBFF) {
            nextWaveId = 1;
        }
        return nextWaveId++;
    }

    public NeoplasmBlock(String name) {
        super(name);
        this.update = true;
        this.solid = true;
        this.destructible = true;
        this.drawTeamOverlay = false;
        this.destroySound = this.breakSound = RSounds.splat;
        this.hasLiquids = true;
        this.liquidCapacity = 100.0f;
        this.liquidPressure = 10.0f;
    }

    public static int itemTier(Item item) {
        if (item == null) {
            return -1;
        }
        if (item == Items.beryllium || item == Items.copper || item == Items.lead) {
            return 0;
        }
        if (item == Items.graphite || item == Items.coal || item == Items.titanium) {
            return 1;
        }
        if (item == Items.oxide) {
            return 2;
        }
        if (item == Items.tungsten || item == Items.thorium) {
            return 3;
        }
        return -1;
    }

    public static int itemBit(Item item) {
        int tier = NeoplasmBlock.itemTier(item);
        return tier >= 0 ? 1 << tier : 0;
    }

    public static boolean wouldForm2x2Cord(Tile candidate) {
        if (candidate == null) {
            return false;
        }
        short x = candidate.x;
        short y = candidate.y;
        return NeoplasmBlock.isCordTile(x + 1, y) && NeoplasmBlock.isCordTile(x, y + 1) && NeoplasmBlock.isCordTile(x + 1, y + 1) || NeoplasmBlock.isCordTile(x - 1, y) && NeoplasmBlock.isCordTile(x, y + 1) && NeoplasmBlock.isCordTile(x - 1, y + 1) || NeoplasmBlock.isCordTile(x + 1, y) && NeoplasmBlock.isCordTile(x, y - 1) && NeoplasmBlock.isCordTile(x + 1, y - 1) || NeoplasmBlock.isCordTile(x - 1, y) && NeoplasmBlock.isCordTile(x, y - 1) && NeoplasmBlock.isCordTile(x - 1, y - 1);
    }

    public static boolean isCordTile(int x, int y) {
        Tile t = Vars.world.tile(x, y);
        return t != null && t.build instanceof CausticCord.CordBuild;
    }

    public static void setTileSynced(Tile tile, Block block, Team team, int rotation) {
        if (tile == null || block == null || team == null || Vars.net.client()) {
            return;
        }
        tile.setNet(block, team, rotation);
    }

    public static void setTileSynced(Tile tile, Block block, Team team) {
        NeoplasmBlock.setTileSynced(tile, block, team, 0);
    }

    public static int outwardDirection(Tile from, Tile to) {
        if (from == null || to == null) {
            return 0;
        }
        int dx = to.x - from.x;
        int dy = to.y - from.y;
        if (Math.abs(dx) >= Math.abs(dy)) {
            return dx >= 0 ? 0 : 2;
        }
        return dy >= 0 ? 1 : 3;
    }

    public static boolean hasDrillableOreAtOrAdjacent(Tile tile) {
        if (tile == null) {
            return false;
        }
        if (tile.drop() != null && RVars.canDrill(tile.drop())) {
            return true;
        }
        for (int d = 0; d < 4; ++d) {
            Tile wall = tile.nearby(d);
            if (wall == null || !wall.solid() || wall.wallDrop() == null || !RVars.canDrill(wall.wallDrop())) continue;
            return true;
        }
        return false;
    }

    public class NeoplasmBuilding
    extends Building {
        Block pipe = RBlocks.cord;
        Block core = RBlocks.heart;
        Block drill = RBlocks.neoplasiaDrill;
        float drain = 0.25f;
        public float previousBeat = 0.0f;
        public int hopDist = 999;
        public int downstreamDemand = 0;
        public final byte[] demandDist = new byte[]{120, 120, 120, 120};
        Liquid blood = Liquids.neoplasm;
        public Seq<Tile> proximityTiles = new Seq();
        boolean grown = false;
        boolean initalized = false;
        float beat = 1.0f;
        float beatTimer = 0.0f;
        float priority = 0.0f;
        float deathTimer = 0.0f;
        float timer = 0.0f;
        float delayTimer = 0.0f;
        boolean ready = false;
        boolean alreadyBeat = false;
        boolean grow = false;
        boolean reset = false;
        int lastWaveId = 0;
        int pendingWaveId = 0;
        float sinceLastBeat = 999.0f;
        boolean pendingAfterBeat = false;
        public float elementalSlowTimer = 0.0f;
        public float lastThermalHitTime = -999.0f;

        public boolean isElementallySlowed() {
            return this.elementalSlowTimer > 0.0f;
        }

        public int getLocalDemandMask() {
            return 0;
        }

        public void refreshDemandSignal() {
            int localMask;
            int combinedMask = localMask = this.getLocalDemandMask();
            for (int tier = 0; tier < 4; ++tier) {
                if ((localMask & 1 << tier) != 0) {
                    this.demandDist[tier] = 0;
                    continue;
                }
                int best = 120;
                for (int i = 0; i < this.proximity.size; ++i) {
                    int d;
                    Building other = (Building)this.proximity.get(i);
                    if (!(other instanceof NeoplasmBuilding)) continue;
                    NeoplasmBuilding nb = (NeoplasmBuilding)other;
                    if (nb.team != this.team || (d = nb.demandDist[tier] + 1) >= best) continue;
                    best = d;
                }
                this.demandDist[tier] = (byte)Math.min(best, 120);
                if (best >= 120) continue;
                combinedMask |= 1 << tier;
            }
            this.downstreamDemand = combinedMask;
        }

        public void draw() {
            this.drawBeat(1.0f, 1.0f);
            super.draw();
            Draw.reset();
        }

        public boolean isSource() {
            return NeoplasmBlock.this.source;
        }

        public boolean acceptLiquid(Building source, Liquid liquid) {
            return liquid == this.blood;
        }

        public void drawBeat(float xscl, float yscl) {
            this.drawBeat(xscl, yscl, 1.0f);
        }

        public Color activeBeatColor() {
            return NeoplasmColonyManager.isAdrenalActive(this.team) ? NeoplasmBlock.this.adrenalBeatColor : NeoplasmBlock.this.beatColor;
        }

        public void drawBeat(float xscl, float yscl, float offsetSclBeat) {
            float xs = xscl > 0.0f ? xscl + (this.beat - 1.0f) * offsetSclBeat : xscl - (this.beat - 1.0f) * offsetSclBeat;
            float ys = yscl > 0.0f ? yscl + (this.beat - 1.0f) * offsetSclBeat : yscl - (this.beat - 1.0f) * offsetSclBeat;
            Draw.scl((float)xs, (float)ys);
            Color pulse = this.activeBeatColor();
            float starveTint = !NeoplasmBlock.this.source && this.previousBeat > 220.0f ? Mathf.clamp((float)((this.previousBeat - 220.0f) / 360.0f)) : 0.0f;
            Tmp.c1.set(Color.white).lerp(pulse, Mathf.clamp((float)(this.beat - 1.0f)));
            if (this.elementalSlowTimer > 0.0f) {
                Tmp.c1.lerp(Liquids.water.color, 0.35f);
            }
            if (starveTint > 0.0f) {
                Tmp.c1.lerp(Color.darkGray, starveTint * 0.62f);
            }
            Draw.color((Color)Tmp.c1);
        }

        public NeoplasmBuilding getNeoplasm(Building building) {
            if (building instanceof NeoplasmBuilding) {
                NeoplasmBuilding cordBuild = (NeoplasmBuilding)building;
                return cordBuild;
            }
            return null;
        }

        public Tile nearbyXY(int dx, int dy) {
            return Vars.world.tile(this.tile.x + dx, this.tile.y + dy);
        }

        public Tile nearbyTile(int rotation, int offsetTrns) {
            int trns = this.block.size / 2 + 1 + offsetTrns;
            int dx = Geometry.d4((int)rotation).x * trns;
            int dy = Geometry.d4((int)rotation).y * trns;
            return Vars.world.tile(this.tile.x + dx, this.tile.y + dy);
        }

        public Tile nearbyTile(int rotation) {
            return this.nearbyTile(rotation, 0);
        }

        public boolean isPassableFloor(Tile tile) {
            if (tile == null || tile.floor() == null) {
                return false;
            }
            Floor floor = tile.floor();
            return !floor.isDeep() && !floor.isLiquid && floor.liquidDrop == null;
        }

        public boolean passable(Tile tile, boolean checkWall) {
            return this.passable(tile, checkWall, false);
        }

        public boolean passable(Tile tile, boolean checkWall, boolean checkOre) {
            if (tile == null || !this.isPassableFloor(tile)) {
                return false;
            }
            Block block = tile.block();
            if (block == null) {
                return false;
            }
            if (block instanceof StaticWall) {
                return false;
            }
            if (block.solid && !(block instanceof NeoplasmBlock)) {
                return false;
            }
            return block == Blocks.air || block instanceof SteamVent || block instanceof Prop || block instanceof NeoplasmBlock;
        }

        public boolean CantReplace(Block block) {
            return block == null || block instanceof NeoplasmBlock || block instanceof StaticWall || block != Blocks.air && block.solid;
        }

        public boolean corrodeAdjacentEnemies(float damage) {
            if (this.tile == null) {
                return false;
            }
            boolean corrodedAny = false;
            Building lastDamaged = null;
            for (int i = 0; i < this.proximityTiles.size; ++i) {
                Building other;
                Tile adj = (Tile)this.proximityTiles.get(i);
                if (adj == null || (other = adj.build) == null || !other.isValid() || other.team == this.team || other == lastDamaged) continue;
                lastDamaged = other;
                other.damage(damage);
                if (Mathf.chance((double)0.45f)) {
                    RFx.causticCorrode.at((this.x + other.x) * 0.5f, (this.y + other.y) * 0.5f);
                }
                corrodedAny = true;
            }
            return corrodedAny;
        }

        public void coverVent(Block replacmentBlock, Block cordPlacement) {
            Tile replacement;
            if (this.tile == null || this.tile.floor() == null) {
                return;
            }
            float steam = 0.0f;
            if (this.tile.floor().attributes.get(Attribute.steam) >= 1.0f) {
                for (int dy = -1; dy < 2; ++dy) {
                    for (int dx = -1; dx < 2; ++dx) {
                        Tile other = Vars.world.tile(this.tile.x + dx, this.tile.y + dy);
                        if (other == null || !this.isPassableFloor(other) || other.build != null && !(other.build instanceof CausticCord.CordBuild) || other.block() instanceof StaticWall || other.solid()) continue;
                        steam += other.floor().attributes.get(Attribute.steam);
                        if (!(other.floor().attributes.get(Attribute.steam) >= 1.0f) || other.build != null) continue;
                        NeoplasmBlock.setTileSynced(other, cordPlacement, this.team, this.rotation);
                    }
                }
            }
            if (steam >= 9.0f && (replacement = Vars.world.tile((int)this.tile.x, (int)this.tile.y)) != null) {
                NeoplasmBlock.setTileSynced(replacement, replacmentBlock, this.team, this.rotation);
                RFx.adrenalPulse.at(replacement.worldx(), replacement.worldy());
            }
        }

        public boolean canFitBlockAt(Tile anchor, Block toBlock) {
            int offset;
            if (anchor == null || toBlock == null) {
                return false;
            }
            int size = toBlock.size;
            for (int dx = offset = -(size - 1) / 2; dx < offset + size; ++dx) {
                for (int dy = offset; dy < offset + size; ++dy) {
                    boolean clear;
                    Tile target = Vars.world.tile(anchor.x + dx, anchor.y + dy);
                    if (target == null || !this.isPassableFloor(target) || target.block() instanceof StaticWall) {
                        return false;
                    }
                    boolean bl = clear = target.block() instanceof AirBlock || target.block() instanceof CausticCord || !target.solid() && target.build == null || target.build == this;
                    if (clear) continue;
                    return false;
                }
            }
            return true;
        }

        public boolean ReplaceTo(Block toBlock) {
            if (toBlock == null || this.tile == null) {
                return false;
            }
            if (this.canFitBlockAt(this.tile, toBlock)) {
                NeoplasmBlock.setTileSynced(this.tile, toBlock, this.team, this.rotation);
                return this.tile.block() == toBlock;
            }
            return false;
        }

        public boolean ReplaceToNear(Block toBlock) {
            if (this.ReplaceTo(toBlock)) {
                return true;
            }
            if (toBlock == null || this.tile == null) {
                return false;
            }
            for (int r = 1; r <= 1; ++r) {
                for (Point2 p : Geometry.d8) {
                    Tile candidate = Vars.world.tile(this.tile.x + p.x * r, this.tile.y + p.y * r);
                    if (candidate == null || !this.canFitBlockAt(candidate, toBlock)) continue;
                    NeoplasmBlock.setTileSynced(candidate, toBlock, this.team, this.rotation);
                    if (candidate.block() != toBlock) continue;
                    return true;
                }
            }
            return false;
        }

        public boolean tryPlaceDrillHere() {
            int drillCap;
            if (this.tile == null) {
                return false;
            }
            boolean hasFloorOre = this.tile.drop() != null && RVars.canDrill(this.tile.drop());
            boolean hasWallOre = false;
            if (!hasFloorOre) {
                for (int d = 0; d < 4; ++d) {
                    Tile wall = this.tile.nearby(d);
                    if (wall == null || !wall.solid() || wall.wallDrop() == null || !RVars.canDrill(wall.wallDrop())) continue;
                    hasWallOre = true;
                    break;
                }
            }
            if (!hasFloorOre && !hasWallOre) {
                return false;
            }
            NeoplasmColonyManager.ColonyState colony = NeoplasmColonyManager.get(this.team);
            if (colony != null && colony.drills >= (drillCap = 4 + Math.max(1, colony.hearts) * 3 + NeoplasmSettings.difficulty * 2)) {
                return false;
            }
            if (Units.closestBuilding((Team)this.team, (float)this.x, (float)this.y, (float)32.0f, b -> b.block == RBlocks.neoplasiaDrill) != null) {
                return false;
            }
            Tile bestAnchor = null;
            int bestScore = 0;
            for (int dy = 0; dy >= -1; --dy) {
                for (int dx = 0; dx >= -1; --dx) {
                    Tile anchor = Vars.world.tile(this.tile.x + dx, this.tile.y + dy);
                    if (anchor == null || !this.canFitBlockAt(anchor, this.drill)) continue;
                    int floorOreCount = 0;
                    int wallOreCount = 0;
                    for (int oy = 0; oy < 2; ++oy) {
                        for (int ox = 0; ox < 2; ++ox) {
                            Tile sub = Vars.world.tile(anchor.x + ox, anchor.y + oy);
                            if (sub == null || sub.drop() == null || !RVars.canDrill(sub.drop())) continue;
                            ++floorOreCount;
                        }
                    }
                    for (int r = 0; r < 4; ++r) {
                        for (int i = 0; i < 2; ++i) {
                            this.drill.nearbySide((int)anchor.x, (int)anchor.y, r, i, Tmp.p1);
                            Tile edge = Vars.world.tile(Tmp.p1.x, Tmp.p1.y);
                            if (edge == null || !edge.solid() || edge.wallDrop() == null || !RVars.canDrill(edge.wallDrop())) continue;
                            ++wallOreCount;
                        }
                    }
                    int score = floorOreCount * 2 + wallOreCount * 2;
                    if (score <= bestScore) continue;
                    bestScore = score;
                    bestAnchor = anchor;
                }
            }
            if (bestAnchor != null && bestScore > 0) {
                NeoplasmBlock.setTileSynced(bestAnchor, this.drill, this.team, 0);
                return bestAnchor.block() == this.drill;
            }
            return false;
        }

        public void coverOre(Block replacmentBlock) {
            this.tryPlaceDrillHere();
        }

        public void growCord(Block block) {
            if (!NeoplasmBlock.this.isCord && !this.proximityTiles.isEmpty()) {
                int start = Mathf.random((int)0, (int)(this.proximityTiles.size - 1));
                for (int i = 0; i < this.proximityTiles.size; ++i) {
                    int dir;
                    Tile adj;
                    Tile target = (Tile)this.proximityTiles.get((start + i) % this.proximityTiles.size);
                    if (target == null || target.build != null || this.CantReplace(target.block()) || !this.passable(target, true, true) || NeoplasmBlock.wouldForm2x2Cord(target)) continue;
                    int adjCords = 0;
                    for (int d = 0; d < 4; ++d) {
                        adj = target.nearby(d);
                        if (adj == null || !(adj.build instanceof CausticCord.CordBuild) || adj.build.team != this.team) continue;
                        ++adjCords;
                    }
                    if (adjCords > 0) continue;
                    NeoplasmBlock.setTileSynced(target, block, this.team);
                    adj = target.build;
                    if (!(adj instanceof CausticCord.CordBuild)) break;
                    CausticCord.CordBuild cordBuild = (CausticCord.CordBuild)adj;
                    cordBuild.facingRot = dir = NeoplasmBlock.outwardDirection(this.tile, target);
                    cordBuild.hopDist = this.hopDist + 1;
                    float r = Mathf.random();
                    cordBuild.task = r < 0.5f ? 2 : (r < 0.8f ? 1 : 0);
                    break;
                }
            }
            this.grow = false;
        }

        public void updateProximity() {
            Point2[] nearby;
            this.proximityTiles.clear();
            for (Point2 point : nearby = Edges.getEdges((int)NeoplasmBlock.this.size)) {
                Tile other = Vars.world.tile(this.tile.x + point.x, this.tile.y + point.y);
                if (other == null) continue;
                this.proximityTiles.add((Object)other);
            }
            super.updateProximity();
        }

        public void receivePulse(int waveId, int newHop) {
            if (NeoplasmBlock.this.source) {
                return;
            }
            if (waveId <= this.lastWaveId || waveId <= this.pendingWaveId) {
                return;
            }
            this.previousBeat = 0.0f;
            this.hopDist = Math.min(998, newHop);
            if (!this.grown) {
                this.lastWaveId = waveId;
                return;
            }
            float baseRefractory = NeoplasmColonyManager.isAdrenalActive(this.team) ? 28.0f : 44.0f;
            float refractory = Mathf.clamp((float)(baseRefractory / NeoplasmSettings.effectiveSpeed()), (float)12.0f, (float)95.0f);
            if (this.sinceLastBeat < refractory) {
                this.lastWaveId = waveId;
                return;
            }
            this.pendingWaveId = waveId;
            this.ready = true;
            this.grow = true;
            this.beatTimer = 0.0f;
        }

        public void propagatePulse(int waveId) {
            if (waveId <= 0) {
                return;
            }
            for (int i = 0; i < this.proximity.size; ++i) {
                Building other = (Building)this.proximity.get(i);
                if (!(other instanceof NeoplasmBuilding)) continue;
                NeoplasmBuilding nb = (NeoplasmBuilding)other;
                if (nb.team != this.team || nb.isSource()) continue;
                nb.receivePulse(waveId, this.hopDist + 1);
            }
        }

        public void updateBeat() {
            this.previousBeat = 0.0f;
            this.refreshDemandSignal();
            if (this.health < this.maxHealth) {
                float healFrac = NeoplasmColonyManager.isAdrenalActive(this.team) ? 0.025f : 0.008f;
                this.heal(this.maxHealth * healFrac);
            }
        }

        public void updateAfterBeat() {
        }

        public boolean deathImminent() {
            return !NeoplasmBlock.this.source && this.previousBeat >= 600.0f;
        }

        public boolean collision(Bullet bullet) {
            if (bullet != null && bullet.type != null && NeoplasmSettings.elementalCounterplay) {
                boolean isThermal;
                Liquid liquid;
                BulletType bt = bullet.type;
                if (bt instanceof LiquidBulletType) {
                    LiquidBulletType lbt = (LiquidBulletType)bt;
                    liquid = lbt.liquid;
                } else {
                    liquid = bt.puddleLiquid;
                }
                Liquid liq = liquid;
                boolean waterFuels = Core.settings == null || Core.settings.getBool("neoplasm-apex-water-fuel", true);
                boolean isCryoOrWater = liq == Liquids.cryofluid || liq == Liquids.nitrogen || bt.status == StatusEffects.freezing || !waterFuels && (liq == Liquids.water || bt.status == StatusEffects.wet);
                boolean bl = isThermal = bt.makeFire || liq == Liquids.slag || liq == Liquids.cyanogen || bt.status == StatusEffects.burning || bt.status == StatusEffects.melting;
                if (isThermal) {
                    this.lastThermalHitTime = Time.time;
                    NeoplasmColonyManager.recordThermalHit(this.team, 1.4f);
                    if (bullet.damage > 0.0f) {
                        this.damage(bullet.damage * 0.25f);
                    }
                }
                if (isCryoOrWater) {
                    this.elementalSlowTimer = Math.max(this.elementalSlowTimer, 180.0f);
                    NeoplasmColonyManager.recordWaterHit(this.team, 1.4f);
                    float extra = Math.max(4.0f, bullet.damage * 0.35f);
                    this.damage(extra);
                    if (Mathf.chance((double)0.4f)) {
                        RFx.waterCausticReact.at(this.x + Mathf.range((float)4.0f), this.y + Mathf.range((float)4.0f));
                    }
                }
            }
            return super.collision(bullet);
        }

        private void processEnvironmentalCounterplay() {
            if (!NeoplasmSettings.elementalCounterplay || this.tile == null || Vars.net.client()) {
                return;
            }
            boolean waterFuels = Core.settings == null || Core.settings.getBool("neoplasm-apex-water-fuel", true);
            Puddle puddle = Puddles.get((Tile)this.tile);
            if (puddle != null && puddle.liquid != null && puddle.amount > 1.5f) {
                boolean isCryoOrWaterPuddle;
                boolean bl = isCryoOrWaterPuddle = puddle.liquid == Liquids.cryofluid || !waterFuels && puddle.liquid == Liquids.water;
                if (isCryoOrWaterPuddle) {
                    this.elementalSlowTimer = Math.max(this.elementalSlowTimer, 120.0f);
                    NeoplasmColonyManager.recordWaterHit(this.team, 0.7f);
                    float reactDmg = puddle.liquid == Liquids.cryofluid ? 8.0f : 6.0f;
                    puddle.amount = Math.max(0.0f, puddle.amount - 2.5f);
                    if (Mathf.chance((double)0.35f)) {
                        RFx.waterCausticReact.at(this.x, this.y);
                    }
                    this.damage(reactDmg);
                    if (!this.isValid() || this.tile == null || this.tile.build != this) {
                        return;
                    }
                } else if (puddle.liquid == Liquids.slag) {
                    this.lastThermalHitTime = Time.time;
                    NeoplasmColonyManager.recordThermalHit(this.team, 0.8f);
                    this.damage(12.0f);
                    if (!this.isValid() || this.tile == null || this.tile.build != this) {
                        return;
                    }
                }
            }
            if (Fires.has((int)this.tile.x, (int)this.tile.y)) {
                this.lastThermalHitTime = Time.time;
                NeoplasmColonyManager.recordThermalHit(this.team, 0.8f);
                this.damage(10.0f);
            }
        }

        public void death() {
            if (this.dead) {
                return;
            }
            this.dead = true;
            Tile deadTile = this.tile;
            boolean thermalKill = NeoplasmSettings.elementalCounterplay && deadTile != null && !Vars.net.client() && (Time.time - this.lastThermalHitTime < 180.0f || Fires.has((int)deadTile.x, (int)deadTile.y) || Puddles.hasLiquid((Tile)deadTile, (Liquid)Liquids.slag));
            Fx.neoplasiaSmoke.at(this.x + (float)Mathf.random((int)1), this.y + (float)Mathf.random((int)1));
            if (deadTile != null) {
                Events.fire((Object)new EventType.BlockDestroyEvent(deadTile));
            }
            if (thermalKill) {
                int cautRadius = this.block.size >= 3 ? 1 : 0;
                NeoplasmColonyManager.cauterizeRadius(deadTile.x, deadTile.y, cautRadius, 900.0f);
                RFx.thermalCauterize.at(this.x, this.y);
            }
            if (this.block.hasLiquids && Vars.state.rules.damageExplosions) {
                this.liquids.each((liquid, amountx) -> {
                    float splash = Mathf.clamp((float)(NeoplasmBlock.this.liquidCapacity / 4.0f), (float)0.0f, (float)10.0f);
                    int i = 0;
                    while ((float)i < Mathf.clamp((float)(amountx / 5.0f), (float)0.0f, (float)24.0f)) {
                        Time.run((float)((float)i / 2.0f), () -> {
                            Tile other = Vars.world.tileWorld(this.x + (float)Mathf.range((int)(this.block.size * 8 / 2)), this.y + (float)Mathf.range((int)(this.block.size * 8 / 2)));
                            if (other != null) {
                                Puddles.deposit((Tile)other, (Liquid)liquid, (float)splash);
                            }
                        });
                        ++i;
                    }
                });
            }
            NeoplasmBlock.this.destroySound.at((Position)this);
            if (deadTile != null && deadTile != Vars.emptyTile) {
                if (!Vars.net.client()) {
                    deadTile.removeNet();
                } else {
                    deadTile.remove();
                }
            }
            this.remove();
            this.afterDestroyed();
        }

        public void killed() {
            this.death();
        }

        public float moveFromLiquid(Building from, Liquid liquid) {
            NeoplasmBuilding next = this;
            if (from == null) {
                return 0.0f;
            }
            next = next.getLiquidDestination(from, liquid);
            if (next.team == from.team && next.block.hasLiquids && from.liquids.get(liquid) > 0.1f) {
                float ofract = next.liquids.get(liquid) / next.block.liquidCapacity;
                float fract = from.liquids.get(liquid) / from.block.liquidCapacity * from.block.liquidPressure;
                float flow = Math.min(Mathf.clamp((float)(fract - ofract)) * from.block.liquidCapacity, from.liquids.get(liquid));
                if ((flow = Math.min(flow, next.block.liquidCapacity - next.liquids.get(liquid))) > 0.0f && ofract <= fract && next.acceptLiquid(from, liquid)) {
                    next.handleLiquid(from, liquid, flow);
                    from.liquids.remove(liquid, flow);
                    return flow;
                }
            }
            return 0.0f;
        }

        public void takeBlood() {
            if (NeoplasmBlock.this.source || this.liquids.get(this.blood) >= NeoplasmBlock.this.liquidCapacity - 0.5f) {
                return;
            }
            for (int i = 0; i < this.proximity.size; ++i) {
                Building other = (Building)this.proximity.get(i);
                if (!(other instanceof NeoplasmBuilding)) continue;
                NeoplasmBuilding neoplasmBuilding = (NeoplasmBuilding)other;
                if (other.team != this.team || neoplasmBuilding.deathImminent()) continue;
                float needed = NeoplasmBlock.this.liquidCapacity - this.liquids.get(this.blood);
                if (needed <= 0.5f) {
                    return;
                }
                float amount = Math.min(needed, neoplasmBuilding.liquids.get(this.blood));
                if (!(amount > 0.0f)) continue;
                neoplasmBuilding.liquids.remove(this.blood, amount);
                this.liquids.add(this.blood, amount);
            }
        }

        public boolean isGrown() {
            return this.grown;
        }

        public void update() {
            super.update();
            float dt = this.delta();
            this.timer += dt;
            this.previousBeat += dt;
            this.sinceLastBeat += dt;
            if (this.elementalSlowTimer > 0.0f) {
                this.elementalSlowTimer = Math.max(0.0f, this.elementalSlowTimer - dt);
            }
            if (this.timer >= 8.0f) {
                this.timer = 0.0f;
                this.takeBlood();
                this.processEnvironmentalCounterplay();
                if (!this.isValid() || this.tile == null || this.tile.build != this) {
                    return;
                }
                if (!NeoplasmBlock.this.source && this.grown && this.previousBeat > 220.0f && Mathf.chance((double)0.28f)) {
                    RFx.veinNecrosis.at(this.x, this.y);
                }
            }
            if (this.grown) {
                this.deathTimer = this.deathImminent() ? (this.deathTimer += dt) : 0.0f;
                if (!NeoplasmBlock.this.source && this.deathTimer >= 5.0f) {
                    this.death();
                    return;
                }
                boolean pulsedThisFrame = false;
                if (this.ready && !NeoplasmBlock.this.source) {
                    this.beatTimer += dt;
                    float hopDelay = Mathf.clamp((float)(3.0f / NeoplasmSettings.effectiveSpeed()), (float)1.2f, (float)6.0f);
                    if (this.elementalSlowTimer > 0.0f) {
                        hopDelay *= 1.8f;
                    }
                    if (this.beatTimer >= hopDelay) {
                        if (this.priority > 0.0f) {
                            this.priority -= 1.0f;
                        }
                        this.beatTimer = 0.0f;
                        this.ready = false;
                        this.lastWaveId = this.pendingWaveId;
                        this.sinceLastBeat = 0.0f;
                        this.beat = 1.5f;
                        this.pendingAfterBeat = true;
                        pulsedThisFrame = true;
                        this.propagatePulse(this.lastWaveId);
                        this.updateBeat();
                        if (!this.isValid() || this.tile == null || this.tile.build != this) {
                            return;
                        }
                    }
                }
                if (!pulsedThisFrame) {
                    if (this.beat > 1.06f) {
                        this.beat = Math.max(1.0f, this.beat - dt * 0.13f);
                    }
                    if (this.beat <= 1.06f) {
                        this.beat = 1.0f;
                        if (this.pendingAfterBeat) {
                            this.pendingAfterBeat = false;
                            this.updateAfterBeat();
                        }
                    }
                }
            } else {
                if (this.tile != null && this.tile.floor() != null && this instanceof CausticCord.CordBuild) {
                    if (NeoplasmBlock.this.isCord && this.tryPlaceDrillHere()) {
                        return;
                    }
                    if (NeoplasmBlock.this.isCord && this.tile.floor().attributes.get(Attribute.steam) >= 1.0f) {
                        this.coverVent(this.core, this.pipe);
                        if (!this.isValid() || this.tile.build != this) {
                            return;
                        }
                    }
                }
                if (!this.initalized) {
                    this.beat = (float)(-this.block.size) / ((float)this.block.size + 1.25f);
                    this.initalized = true;
                } else {
                    this.beat = Mathf.lerpDelta((float)this.beat, (float)1.0f, (float)0.1f);
                    if (this.beat >= 0.95f) {
                        this.beat = 1.0f;
                        this.grow = false;
                        this.alreadyBeat = false;
                        this.ready = false;
                        this.beatTimer = 0.0f;
                        this.previousBeat = 0.0f;
                        this.grown = true;
                    }
                }
            }
        }

        public void write(Writes write) {
            super.write(write);
            write.bool(this.grown);
            write.bool(this.initalized);
        }

        public void read(Reads read, byte revision) {
            super.read(read, revision);
            this.grown = read.bool();
            this.initalized = read.bool();
            this.lastWaveId = 0;
            this.pendingWaveId = 0;
            this.previousBeat = 0.0f;
            this.sinceLastBeat = 999.0f;
            this.pendingAfterBeat = false;
            Arrays.fill(this.demandDist, (byte)120);
        }
    }
}

