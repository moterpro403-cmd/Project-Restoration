package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.graphics.g2d.Draw;
import arc.math.Mathf;
import arc.scene.ui.layout.Table;
import arc.struct.EnumSet;
import arc.util.Nullable;
import classicMod.content.*;
import classicMod.library.ai.PathfinderExtended;
import mindustry.Vars;
import mindustry.content.*;
import mindustry.entities.Puddles;
import mindustry.entities.Units;
import mindustry.game.Team;
import mindustry.gen.*;
import mindustry.graphics.Pal;
import mindustry.type.*;
import mindustry.ui.Bar;
import mindustry.ui.Styles;
import mindustry.world.*;
import mindustry.world.meta.*;

public class CausticHeart extends NeoplasmBlock {

    public static final int CMD_TOGGLE_EXPAND = 1;
    public static final int CMD_CYCLE_WAVE = 2;
    public static final int CMD_CYCLE_FOCUS = 3;
    public static final int CMD_TOGGLE_RALLY = 4;
    public static final int CMD_PICK_MUT1 = 10;
    public static final int CMD_PICK_MUT2 = 11;
    public static final int CMD_PICK_MUT3 = 12;

    public float minEfficiency;
    public Attribute attribute;
    public int unitCap;

    public CausticHeart(String name) {
        super(name);
        attribute = Attribute.heat;
        hasItems = true;
        configurable = true;

        liquidCapacity = 1000f;
        priority = 2.0F;
        flags = EnumSet.of(BlockFlag.core);
        unitCapModifier = 12;
        itemCapacity = 10;
        unitCap = 50;

        config(Integer.class, (HeartBuilding build, Integer cmd) -> {
            if (build == null || cmd == null) return;
            var state = NeoplasmColonyManager.get(build.team);
            if (state == null) return;
            if (cmd == CMD_TOGGLE_EXPAND) {
                state.autoExpand = !state.autoExpand;
            } else if (cmd == CMD_CYCLE_WAVE) {
                state.waveDirective = (state.waveDirective + 1) % 3;
                if (state.waveDirective == 2) {
                    NeoplasmColonyManager.launchAssaultWave(build.team, build);
                }
            } else if (cmd == CMD_CYCLE_FOCUS) {
                state.broodFocus = (state.broodFocus + 1) % 4;
            } else if (cmd == CMD_TOGGLE_RALLY) {
                boolean alreadyHere = state.customRally && Mathf.within(state.rallyX, state.rallyY, build.x, build.y, 16f);
                if (alreadyHere) {
                    state.customRally = false;
                } else {
                    state.customRally = true;
                    state.rallyX = build.x;
                    state.rallyY = build.y;
                }
            } else if (cmd == CMD_PICK_MUT1 && state.stage >= 2) {
                int next = state.mut1 == NeoplasmColonyManager.MUT_HYDROPHOBIC
                        ? NeoplasmColonyManager.MUT_VASCULAR
                        : NeoplasmColonyManager.MUT_HYDROPHOBIC;
                NeoplasmColonyManager.setMutation(build.team, 1, next);
            } else if (cmd == CMD_PICK_MUT2 && state.stage >= 3) {
                int next = state.mut2 == NeoplasmColonyManager.MUT_SPORE_BURST
                        ? NeoplasmColonyManager.MUT_SYMBIOSIS
                        : NeoplasmColonyManager.MUT_SPORE_BURST;
                NeoplasmColonyManager.setMutation(build.team, 2, next);
            } else if (cmd == CMD_PICK_MUT3 && state.stage >= 4) {
                int next = state.mut3 == NeoplasmColonyManager.MUT_DEEP_ROOTS
                        ? NeoplasmColonyManager.MUT_BROODLINK
                        : NeoplasmColonyManager.MUT_DEEP_ROOTS;
                NeoplasmColonyManager.setMutation(build.team, 3, next);
            }
        });
    }

    @Override
    public void setBars() {
        super.setBars();
        addBar("stage", (HeartBuilding e) -> new Bar(
                () -> {
                    var state = NeoplasmColonyManager.get(e.team);
                    return Core.bundle.format("bar.neoplasm-stage", state != null ? state.stage : 1);
                },
                () -> Pal.neoplasm1,
                () -> {
                    var state = NeoplasmColonyManager.get(e.team);
                    return state != null ? state.stage / 4f : 0.25f;
                }
        ));
        addBar("adrenal", (HeartBuilding e) -> new Bar(
                () -> Core.bundle.get("bar.neoplasm-adrenal"),
                () -> NeoplasmColonyManager.isAdrenalActive(e.team) ? Pal.redLight : Pal.neoplasm2,
                () -> {
                    var state = NeoplasmColonyManager.get(e.team);
                    if (state == null) return 0f;
                    return state.isAdrenalActive() ? Mathf.clamp(state.adrenalTime / (60f * 15f)) : state.adrenalCharge;
                }
        ));
        addBar("brood", (HeartBuilding e) -> new Bar(
                () -> {
                    var state = NeoplasmColonyManager.get(e.team);
                    int cap = state != null ? state.unitBudget() : 16;
                    if (NeoplasmSettings.coordinatedAssaults && state != null) {
                        String mode = state.isAssaultActive()
                                ? Core.bundle.get("bar.neoplasm-assault", "Assault")
                                : Core.bundle.get("bar.neoplasm-rally", "Rally");
                        return Core.bundle.format("bar.neoplasm-pop-mode", e.team.data().unitCount, cap, mode);
                    }
                    return Core.bundle.format("bar.neoplasm-pop", e.team.data().unitCount, cap);
                },
                () -> NeoplasmColonyManager.isAssaulting(e.team) ? Pal.neoplasm1 : Pal.neoplasmMid,
                () -> {
                    var state = NeoplasmColonyManager.get(e.team);
                    int cap = state != null ? Math.max(1, state.unitBudget()) : 16;
                    return Mathf.clamp((float) e.team.data().unitCount / cap);
                }
        ));
    }

    @Override
    public boolean canPlaceOn(Tile tile, Team team, int rotation) {
        return tile.getLinkedTilesAs(this, tempTiles).sumf(other ->
                other.floor().attributes.get(attribute)) > minEfficiency;
    }

    public class HeartBuilding extends NeoplasmBuilding {

        public boolean inDanger;
        public UnitType unitType = RUnitTypes.blob;
        public @Nullable Unit unit;
        private int vesicleCooldown = 20;

        @Override
        public void buildConfiguration(Table table) {
            var state = NeoplasmColonyManager.get(team);
            if (state == null) return;

            table.background(Styles.black6);
            table.margin(6f);

            table.button("", Styles.flatTogglet, () -> configure(CMD_TOGGLE_EXPAND))
                    .update(b -> b.setText(Core.bundle.get("cmd.neoplasm-expand", "Spread") + ": " + (state.autoExpand ? "ON" : "HOLD")))
                    .checked(b -> state.autoExpand).width(156f).height(34f).row();

            table.button("", Styles.flatt, () -> configure(CMD_CYCLE_WAVE))
                    .update(b -> {
                        String w = state.waveDirective == 2 ? "ASSAULT" : (state.waveDirective == 1 ? "HOLD" : "AUTO");
                        b.setText(Core.bundle.get("cmd.neoplasm-wave", "Wave") + ": " + w);
                    })
                    .width(156f).height(34f).row();

            table.button("", Styles.flatt, () -> configure(CMD_CYCLE_FOCUS))
                    .update(b -> {
                        String f = state.broodFocus == 1 ? "Siege"
                                : (state.broodFocus == 2 ? "Air"
                                : (state.broodFocus == 3 ? "Anti-Turret" : "Adaptive"));
                        b.setText(Core.bundle.get("cmd.neoplasm-focus", "Focus") + ": " + f);
                    })
                    .width(156f).height(34f).row();

            table.button("", Styles.flatTogglet, () -> configure(CMD_TOGGLE_RALLY))
                    .update(b -> {
                        boolean here = state.customRally && Mathf.within(state.rallyX, state.rallyY, x, y, 16f);
                        b.setText(here
                                ? Core.bundle.get("cmd.neoplasm-rally-clear", "Clear Custom Rally")
                                : Core.bundle.get("cmd.neoplasm-rally-here", "Set Rally Here"));
                    })
                    .checked(b -> state.customRally && Mathf.within(state.rallyX, state.rallyY, x, y, 16f)).width(168f).height(34f).row();

            if (state.stage >= 2) {
                table.button("", Styles.flatt, () -> configure(CMD_PICK_MUT1))
                        .update(b -> b.setText("S2: " + NeoplasmColonyManager.getMutationLabel(1, state.mut1)))
                        .width(168f).height(32f).row();
            }
            if (state.stage >= 3) {
                table.button("", Styles.flatt, () -> configure(CMD_PICK_MUT2))
                        .update(b -> b.setText("S3: " + NeoplasmColonyManager.getMutationLabel(2, state.mut2)))
                        .width(168f).height(32f).row();
            }
            if (state.stage >= 4) {
                table.button("", Styles.flatt, () -> configure(CMD_PICK_MUT3))
                        .update(b -> b.setText("S4: " + NeoplasmColonyManager.getMutationLabel(3, state.mut3)))
                        .width(168f).height(32f);
            }
        }

        @Nullable
        public Tile getClosestVent() {
            Tile best = null;
            float bestDst2 = Float.MAX_VALUE;
            for (Tile vent : PathfinderExtended.SteamVents) {
                if (vent == null || vent.build != null || vent.block() != Blocks.air) continue;
                float dst2 = Mathf.dst2(this.x, this.y, vent.worldx(), vent.worldy());
                if (dst2 < bestDst2) {
                    bestDst2 = dst2;
                    best = vent;
                }
            }
            return best;
        }

        @Override
        public void damage(float damage) {
            super.damage(damage);
            if (damage > 0f) {
                NeoplasmColonyManager.chargeAdrenal(team, 0.06f * NeoplasmSettings.difficultyAdrenalMult());
                var state = NeoplasmColonyManager.get(team);
                if (state != null && !state.isAdrenalActive() && health < maxHealth * 0.65f) {
                    NeoplasmColonyManager.triggerAdrenalSurge(team, this);
                }
            }
        }

        @Override
        public void death() {
            // Stage 3+ Cardius Heart Death-Throe: dramatic corrosive burst & surviving colony frenzy (zero free combat troops!)
            if (!deathImminent() && !Vars.net.client() && NeoplasmColonyManager.getStage(team) >= 3) {
                float rad = 64f;
                float r2 = rad * rad;
                Groups.unit.each(u -> {
                    if (u != null && u.isValid() && u.team != team && u.dst2(x, y) <= r2) {
                        u.damage(45f);
                        u.apply(StatusEffects.corroded, 240f);
                    }
                });
                for (int i = 0; i < 8; i++) {
                    Tile pt = Vars.world.tileWorld(x + Mathf.range(28f), y + Mathf.range(28f));
                    if (pt != null) Puddles.deposit(pt, Liquids.neoplasm, 18f);
                }
                NeoplasmColonyManager.onHeartDeathThroe(team, x, y);
            }
            super.death();
        }

        @Override
        public void updateBeat() {
            hopDist = 0;

            // Corrode any enemy blocks built directly against the Heart.
            corrodeAdjacentEnemies(8f * NeoplasmSettings.difficultyCorrosionMult());

            // Match the original mod: Hearts ONLY spawn non-combat Vesicles to claim open Steam Vents,
            // paced by a cooldown so colonies don't instantly flood every vent on the map in seconds.
            if (vesicleCooldown > 0) {
                vesicleCooldown--;
            } else if (!Vars.net.client() && !NeoplasmColonyManager.isVascularShocked(team)) {
                Tile openVent = getClosestVent();
                var state = NeoplasmColonyManager.get(team);
                if (openVent != null && (state == null || state.autoExpand)) {
                    float blobChance = (state != null && state.hearts <= 1) ? 0.24f : 0.16f;
                    if (Mathf.chance(blobChance) && NeoplasmColonyManager.canSpawnUnit(team, unitType)) {
                        unit = unitType.create(team);
                        unit.set(this);
                        unit.rotation(90f);
                        unit.add();
                        RFx.sporeHatch.at(this.x, this.y, Pal.neoplasm1);
                        vesicleCooldown = NeoplasmColonyManager.isAdrenalActive(team) ? 16 : 26;
                    }
                }
            }

            super.updateBeat();
        }

        @Override
        public void update() {
            hopDist = 0;
            NeoplasmColonyManager.tickColony(team, this);

            if (liquids.get(blood) < liquidCapacity) {
                liquids.add(blood, liquidCapacity - liquids.get(blood));
            }
            super.update();

            boolean adrenal = NeoplasmColonyManager.isAdrenalActive(team);
            boolean shocked = NeoplasmColonyManager.isVascularShocked(team);
            inDanger = (health < maxHealth);

            if (grown && source) {
                priority = 0;
                beatTimer += delta();
                float baseInterval = (adrenal || inDanger) ? 34f : 52f;
                if (!adrenal && !inDanger && NeoplasmColonyManager.hasMutation(team, 3, NeoplasmColonyManager.MUT_BROODLINK)) {
                    baseInterval *= 1.08f; // Apex Broodlink trade-off: +8% idle Heart interval
                }
                if (shocked) {
                    baseInterval *= 1.55f; // Sovereign Collapse: colony-wide Vascular Shock
                }
                float interval = Mathf.clamp(baseInterval / NeoplasmSettings.effectiveSpeed(), 14f, 130f);
                if (beatTimer >= interval) {
                    int waveId = allocateWaveId();
                    lastWaveId = waveId;
                    beat = 1.5f;
                    beatTimer = 0f;
                    propagatePulse(waveId);
                    updateBeat();
                    var state = NeoplasmColonyManager.get(team);
                    if (!shocked && (state == null || state.autoExpand)) {
                        growCord(pipe);
                    }
                }
            }
        }

        @Override
        public boolean acceptItem(Building source, Item item) {
            return false;
        }

        @Override
        public void draw() {
            drawLivingCreep(size * 6.5f);
            int stage = NeoplasmColonyManager.getStage(team);
            boolean adrenal = NeoplasmColonyManager.isAdrenalActive(team);
            if (stage >= 2 || adrenal) {
                float pulse = Mathf.clamp(beat - 1f);
                float rad = size * 4.5f + stage * 2.5f + pulse * 6f;
                arc.graphics.g2d.Lines.stroke(adrenal ? 1.8f : 1.1f);
                Draw.color(adrenal ? Pal.redLight : Pal.neoplasm1, (adrenal ? 0.45f : 0.22f) + pulse * 0.25f);
                arc.graphics.g2d.Lines.circle(x, y, rad);
                if (stage >= 3 || adrenal) {
                    arc.graphics.g2d.Lines.stroke(0.9f);
                    Draw.color(adrenal ? Pal.neoplasm1 : Pal.neoplasm2, 0.18f + pulse * 0.18f);
                    arc.graphics.g2d.Lines.circle(x, y, rad + 5f + pulse * 4f);
                }
                Draw.reset();
            }

            drawBeat(1f, 1f, 0.25f);
            Draw.rect(region, x, y);
            Draw.reset();
        }
    }
}
