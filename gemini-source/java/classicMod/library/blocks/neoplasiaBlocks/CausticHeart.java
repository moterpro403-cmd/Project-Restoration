/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.Core
 *  arc.graphics.Color
 *  arc.graphics.g2d.Draw
 *  arc.graphics.g2d.Lines
 *  arc.graphics.g2d.TextureRegion
 *  arc.math.Mathf
 *  arc.math.geom.Position
 *  arc.scene.ui.layout.Table
 *  arc.struct.EnumSet
 *  arc.util.Nullable
 *  mindustry.Vars
 *  mindustry.content.Blocks
 *  mindustry.content.Liquids
 *  mindustry.content.StatusEffects
 *  mindustry.entities.Puddles
 *  mindustry.game.Team
 *  mindustry.gen.Building
 *  mindustry.gen.Groups
 *  mindustry.gen.Unit
 *  mindustry.graphics.Pal
 *  mindustry.type.Item
 *  mindustry.type.Liquid
 *  mindustry.type.UnitType
 *  mindustry.ui.Bar
 *  mindustry.ui.Styles
 *  mindustry.world.Block
 *  mindustry.world.Tile
 *  mindustry.world.meta.Attribute
 *  mindustry.world.meta.BlockFlag
 */
package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.graphics.Color;
import arc.graphics.g2d.Draw;
import arc.graphics.g2d.Lines;
import arc.graphics.g2d.TextureRegion;
import arc.math.Mathf;
import arc.math.geom.Position;
import arc.scene.ui.layout.Table;
import arc.struct.EnumSet;
import arc.util.Nullable;
import classicMod.content.NeoplasmSettings;
import classicMod.content.RFx;
import classicMod.content.RUnitTypes;
import classicMod.library.ai.PathfinderExtended;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmBlock;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import mindustry.Vars;
import mindustry.content.Blocks;
import mindustry.content.Liquids;
import mindustry.content.StatusEffects;
import mindustry.entities.Puddles;
import mindustry.game.Team;
import mindustry.gen.Building;
import mindustry.gen.Groups;
import mindustry.gen.Unit;
import mindustry.graphics.Pal;
import mindustry.type.Item;
import mindustry.type.Liquid;
import mindustry.type.UnitType;
import mindustry.ui.Bar;
import mindustry.ui.Styles;
import mindustry.world.Block;
import mindustry.world.Tile;
import mindustry.world.meta.Attribute;
import mindustry.world.meta.BlockFlag;

public class CausticHeart
extends NeoplasmBlock {
    public static final int CMD_TOGGLE_EXPAND = 1;
    public static final int CMD_CYCLE_WAVE = 2;
    public static final int CMD_CYCLE_FOCUS = 3;
    public static final int CMD_TOGGLE_RALLY = 4;
    public float minEfficiency;
    public Attribute attribute = Attribute.heat;
    public int unitCap;

    public CausticHeart(String name) {
        super(name);
        this.hasItems = true;
        this.configurable = true;
        this.liquidCapacity = 1000.0f;
        this.priority = 2.0f;
        this.flags = EnumSet.of((Enum[])new BlockFlag[]{BlockFlag.core});
        this.unitCapModifier = 12;
        this.itemCapacity = 10;
        this.unitCap = 50;
        this.config(Integer.class, (build, cmd) -> {
            if (build == null || cmd == null) {
                return;
            }
            NeoplasmColonyManager.ColonyState state = NeoplasmColonyManager.get(build.team);
            if (state == null) {
                return;
            }
            if (cmd == 1) {
                state.autoExpand = !state.autoExpand;
            } else if (cmd == 2) {
                state.waveDirective = (state.waveDirective + 1) % 3;
                if (state.waveDirective == 2) {
                    NeoplasmColonyManager.launchAssaultWave(build.team, build);
                }
            } else if (cmd == 3) {
                state.broodFocus = (state.broodFocus + 1) % 4;
            } else if (cmd == 4) {
                boolean alreadyHere;
                boolean bl = alreadyHere = state.customRally && Mathf.within((float)state.rallyX, (float)state.rallyY, (float)build.x, (float)build.y, (float)16.0f);
                if (alreadyHere) {
                    state.customRally = false;
                } else {
                    state.customRally = true;
                    state.rallyX = build.x;
                    state.rallyY = build.y;
                }
            }
        });
    }

    public void setBars() {
        super.setBars();
        this.addBar("stage", e -> new Bar(() -> {
            NeoplasmColonyManager.ColonyState state = NeoplasmColonyManager.get(e.team);
            return Core.bundle.format("bar.neoplasm-stage", new Object[]{state != null ? state.stage : 1});
        }, () -> Pal.neoplasm1, () -> {
            NeoplasmColonyManager.ColonyState state = NeoplasmColonyManager.get(e.team);
            return state != null ? (float)state.stage / 4.0f : 0.25f;
        }));
        this.addBar("adrenal", e -> new Bar(() -> Core.bundle.get("bar.neoplasm-adrenal"), () -> NeoplasmColonyManager.isAdrenalActive(e.team) ? Pal.redLight : Pal.neoplasm2, () -> {
            NeoplasmColonyManager.ColonyState state = NeoplasmColonyManager.get(e.team);
            if (state == null) {
                return 0.0f;
            }
            return state.isAdrenalActive() ? Mathf.clamp((float)(state.adrenalTime / 900.0f)) : state.adrenalCharge;
        }));
        this.addBar("brood", e -> new Bar(() -> {
            int cap;
            NeoplasmColonyManager.ColonyState state = NeoplasmColonyManager.get(e.team);
            int n = cap = state != null ? state.unitBudget() : 16;
            if (NeoplasmSettings.coordinatedAssaults && state != null) {
                String mode = state.isAssaultActive() ? Core.bundle.get("bar.neoplasm-assault", "Assault") : Core.bundle.get("bar.neoplasm-rally", "Rally");
                return Core.bundle.format("bar.neoplasm-pop-mode", new Object[]{e.team.data().unitCount, cap, mode});
            }
            return Core.bundle.format("bar.neoplasm-pop", new Object[]{e.team.data().unitCount, cap});
        }, () -> NeoplasmColonyManager.isAssaulting(e.team) ? Pal.neoplasm1 : Pal.neoplasmMid, () -> {
            NeoplasmColonyManager.ColonyState state = NeoplasmColonyManager.get(e.team);
            int cap = state != null ? Math.max(1, state.unitBudget()) : 16;
            return Mathf.clamp((float)((float)e.team.data().unitCount / (float)cap));
        }));
    }

    public boolean canPlaceOn(Tile tile, Team team, int rotation) {
        return tile.getLinkedTilesAs((Block)this, tempTiles).sumf(other -> other.floor().attributes.get(this.attribute)) > this.minEfficiency;
    }

    public class HeartBuilding
    extends NeoplasmBlock.NeoplasmBuilding {
        public boolean inDanger;
        public UnitType unitType;
        @Nullable
        public Unit unit;
        private int vesicleCooldown;

        public HeartBuilding() {
            super(CausticHeart.this);
            this.unitType = RUnitTypes.blob;
            this.vesicleCooldown = 20;
        }

        public void buildConfiguration(Table table) {
            NeoplasmColonyManager.ColonyState state = NeoplasmColonyManager.get(this.team);
            if (state == null) {
                return;
            }
            table.background(Styles.black6);
            table.margin(6.0f);
            table.button("", Styles.flatTogglet, () -> this.configure(1)).update(b -> b.setText(Core.bundle.get("cmd.neoplasm-expand", "Spread") + ": " + (state.autoExpand ? "ON" : "HOLD"))).checked(b -> state.autoExpand).width(156.0f).height(34.0f).row();
            table.button("", Styles.flatt, () -> this.configure(2)).update(b -> {
                String w = state.waveDirective == 2 ? "ASSAULT" : (state.waveDirective == 1 ? "HOLD" : "AUTO");
                b.setText(Core.bundle.get("cmd.neoplasm-wave", "Wave") + ": " + w);
            }).width(156.0f).height(34.0f).row();
            table.button("", Styles.flatt, () -> this.configure(3)).update(b -> {
                String f = state.broodFocus == 1 ? "Siege" : (state.broodFocus == 2 ? "Air" : (state.broodFocus == 3 ? "Anti-Turret" : "Adaptive"));
                b.setText(Core.bundle.get("cmd.neoplasm-focus", "Focus") + ": " + f);
            }).width(156.0f).height(34.0f).row();
            table.button("", Styles.flatTogglet, () -> this.configure(4)).update(b -> {
                boolean here = state.customRally && Mathf.within((float)state.rallyX, (float)state.rallyY, (float)this.x, (float)this.y, (float)16.0f);
                b.setText(here ? Core.bundle.get("cmd.neoplasm-rally-clear", "Clear Custom Rally") : Core.bundle.get("cmd.neoplasm-rally-here", "Set Rally Here"));
            }).checked(b -> state.customRally && Mathf.within((float)state.rallyX, (float)state.rallyY, (float)this.x, (float)this.y, (float)16.0f)).width(156.0f).height(34.0f);
        }

        @Nullable
        public Tile getClosestVent() {
            Tile best = null;
            float bestDst2 = Float.MAX_VALUE;
            for (Tile vent : PathfinderExtended.SteamVents) {
                float dst2;
                if (vent == null || vent.build != null || vent.block() != Blocks.air || !((dst2 = Mathf.dst2((float)this.x, (float)this.y, (float)vent.worldx(), (float)vent.worldy())) < bestDst2)) continue;
                bestDst2 = dst2;
                best = vent;
            }
            return best;
        }

        public void damage(float damage) {
            super.damage(damage);
            if (damage > 0.0f) {
                NeoplasmColonyManager.chargeAdrenal(this.team, 0.06f * NeoplasmSettings.difficultyAdrenalMult());
                NeoplasmColonyManager.ColonyState state = NeoplasmColonyManager.get(this.team);
                if (state != null && !state.isAdrenalActive() && this.health < this.maxHealth * 0.65f) {
                    NeoplasmColonyManager.triggerAdrenalSurge(this.team, this);
                }
            }
        }

        @Override
        public void death() {
            if (this.dead) {
                return;
            }
            if (!this.deathImminent() && !Vars.net.client() && NeoplasmColonyManager.getStage(this.team) >= 3) {
                float rad = 64.0f;
                float r2 = rad * rad;
                Groups.unit.each(u -> {
                    if (u != null && u.isValid() && u.team != this.team && u.dst2(this.x, this.y) <= r2) {
                        u.damage(45.0f);
                        u.apply(StatusEffects.corroded, 240.0f);
                    }
                });
                for (int i = 0; i < 8; ++i) {
                    Tile pt = Vars.world.tileWorld(this.x + Mathf.range((float)28.0f), this.y + Mathf.range((float)28.0f));
                    if (pt == null) continue;
                    Puddles.deposit((Tile)pt, (Liquid)Liquids.neoplasm, (float)18.0f);
                }
                NeoplasmColonyManager.onHeartDeathThroe(this.team, this.x, this.y);
            }
            super.death();
        }

        @Override
        public void updateBeat() {
            this.hopDist = 0;
            this.corrodeAdjacentEnemies(8.0f * NeoplasmSettings.difficultyCorrosionMult());
            if (this.vesicleCooldown > 0) {
                --this.vesicleCooldown;
            } else if (!Vars.net.client()) {
                Tile openVent = this.getClosestVent();
                NeoplasmColonyManager.ColonyState state = NeoplasmColonyManager.get(this.team);
                if (openVent != null && (state == null || state.autoExpand)) {
                    float blobChance;
                    float f = blobChance = state != null && state.hearts <= 1 ? 0.24f : 0.16f;
                    if (Mathf.chance((double)blobChance) && NeoplasmColonyManager.canSpawnUnit(this.team, this.unitType)) {
                        this.unit = this.unitType.create(this.team);
                        this.unit.set((Position)this);
                        this.unit.rotation(90.0f);
                        this.unit.add();
                        RFx.sporeHatch.at(this.x, this.y, Pal.neoplasm1);
                        this.vesicleCooldown = NeoplasmColonyManager.isAdrenalActive(this.team) ? 16 : 26;
                    }
                }
            }
            super.updateBeat();
        }

        @Override
        public void update() {
            this.hopDist = 0;
            NeoplasmColonyManager.tickColony(this.team, this);
            if (this.liquids.get(this.blood) < CausticHeart.this.liquidCapacity) {
                this.liquids.add(this.blood, CausticHeart.this.liquidCapacity - this.liquids.get(this.blood));
            }
            super.update();
            boolean adrenal = NeoplasmColonyManager.isAdrenalActive(this.team);
            boolean bl = this.inDanger = this.health < this.maxHealth;
            if (this.grown && CausticHeart.this.source) {
                this.priority = 0.0f;
                this.beatTimer += this.delta();
                float baseInterval = adrenal || this.inDanger ? 34.0f : 52.0f;
                float interval = Mathf.clamp((float)(baseInterval / NeoplasmSettings.effectiveSpeed()), (float)14.0f, (float)110.0f);
                if (this.beatTimer >= interval) {
                    int waveId;
                    this.lastWaveId = waveId = NeoplasmBlock.allocateWaveId();
                    this.beat = 1.5f;
                    this.beatTimer = 0.0f;
                    this.propagatePulse(waveId);
                    this.updateBeat();
                    NeoplasmColonyManager.ColonyState state = NeoplasmColonyManager.get(this.team);
                    if (state == null || state.autoExpand) {
                        this.growCord(this.pipe);
                    }
                }
            }
        }

        public boolean acceptItem(Building source, Item item) {
            return false;
        }

        @Override
        public void draw() {
            int stage = NeoplasmColonyManager.getStage(this.team);
            boolean adrenal = NeoplasmColonyManager.isAdrenalActive(this.team);
            if (stage >= 2 || adrenal) {
                float pulse = Mathf.clamp((float)(this.beat - 1.0f));
                float rad = (float)CausticHeart.this.size * 4.5f + (float)stage * 2.5f + pulse * 6.0f;
                Lines.stroke((float)(adrenal ? 1.8f : 1.1f));
                Draw.color((Color)(adrenal ? Pal.redLight : Pal.neoplasm1), (float)((adrenal ? 0.45f : 0.22f) + pulse * 0.25f));
                Lines.circle((float)this.x, (float)this.y, (float)rad);
                if (stage >= 3 || adrenal) {
                    Lines.stroke((float)0.9f);
                    Draw.color((Color)(adrenal ? Pal.neoplasm1 : Pal.neoplasm2), (float)(0.18f + pulse * 0.18f));
                    Lines.circle((float)this.x, (float)this.y, (float)(rad + 5.0f + pulse * 4.0f));
                }
                Draw.reset();
            }
            this.drawBeat(1.0f, 1.0f, 0.25f);
            Draw.rect((TextureRegion)CausticHeart.this.region, (float)this.x, (float)this.y);
            Draw.reset();
        }
    }
}

