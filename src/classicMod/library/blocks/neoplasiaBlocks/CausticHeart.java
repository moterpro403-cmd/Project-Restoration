package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.graphics.g2d.Draw;
import arc.math.Mathf;
import arc.struct.EnumSet;
import arc.util.Nullable;
import classicMod.content.*;
import classicMod.library.ai.PathfinderExtended;
import mindustry.Vars;
import mindustry.content.*;
import mindustry.game.Team;
import mindustry.gen.*;
import mindustry.graphics.Pal;
import mindustry.type.*;
import mindustry.ui.Bar;
import mindustry.world.*;
import mindustry.world.meta.*;

public class CausticHeart extends NeoplasmBlock {

    public float minEfficiency;
    public Attribute attribute;
    public int unitCap;

    public CausticHeart(String name) {
        super(name);
        attribute = Attribute.heat;
        hasItems = true;

        liquidCapacity = 1000f;
        priority = 2.0F;
        flags = EnumSet.of(BlockFlag.core);
        unitCapModifier = 12;
        itemCapacity = 10;
        unitCap = 50;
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
        public void updateBeat() {
            hopDist = 0;

            // Corrode any enemy blocks built directly against the Heart.
            corrodeAdjacentEnemies(8f * NeoplasmSettings.difficultyCorrosionMult());

            // Match the original mod: Hearts ONLY spawn non-combat Vesicles to claim open Steam Vents,
            // paced by a cooldown so colonies don't instantly flood every vent on the map in seconds.
            if (vesicleCooldown > 0) {
                vesicleCooldown--;
            } else if (!Vars.net.client()) {
                Tile openVent = getClosestVent();
                var state = NeoplasmColonyManager.get(team);
                if (openVent != null) {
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
            inDanger = (health < maxHealth);

            if (grown && source) {
                priority = 0;
                beatTimer += delta();
                float baseInterval = (adrenal || inDanger) ? 34f : 52f;
                float interval = Mathf.clamp(baseInterval / NeoplasmSettings.effectiveSpeed(), 14f, 110f);
                if (beatTimer >= interval) {
                    int waveId = allocateWaveId();
                    lastWaveId = waveId;
                    beat = 1.5f;
                    beatTimer = 0f;
                    propagatePulse(waveId);
                    updateBeat();
                    growCord(pipe);
                }
            }
        }

        @Override
        public boolean acceptItem(Building source, Item item) {
            return false;
        }

        @Override
        public void draw() {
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
