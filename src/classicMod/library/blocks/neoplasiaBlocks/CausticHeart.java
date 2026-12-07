package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.graphics.Color;
import arc.graphics.g2d.Draw;
import arc.math.Mathf;
import arc.struct.EnumSet;
import arc.util.Nullable;
import classicMod.content.*;
import classicMod.library.ai.PathfinderExtended;
import classicMod.library.ai.SteamHugAI;
import mindustry.Vars;
import mindustry.content.*;
import mindustry.entities.Units;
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
                    return Core.bundle.format("bar.neoplasm-pop", e.team.data().unitCount, cap);
                },
                () -> Pal.neoplasmMid,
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

        private boolean hasStuckVesicle() {
            return Units.closest(team, x, y, u -> u.controller() instanceof SteamHugAI hug && hug.isStucked()) != null;
        }

        @Override
        public void damage(float damage) {
            super.damage(damage);
            if (damage > 0f) {
                NeoplasmColonyManager.chargeAdrenal(team, 0.08f);
                var state = NeoplasmColonyManager.get(team);
                if (state != null && !state.isAdrenalActive() && health < maxHealth * 0.7f) {
                    NeoplasmColonyManager.triggerAdrenalSurge(team, this);
                }
            }
        }

        @Override
        public void updateBeat() {
            hopDist = 0;

            // Corrode any enemy blocks built directly against the Heart.
            corrodeAdjacentEnemies(12f);

            Tile openVent = getClosestVent();
            var state = NeoplasmColonyManager.get(team);
            if (!Vars.net.client() && openVent != null) {
                float blobChance = (state != null && state.hearts <= 1) ? 0.35f : 0.22f;
                if (Mathf.chance(blobChance) && NeoplasmColonyManager.canSpawnUnit(team, unitType)) {
                    unit = unitType.create(team);
                    unit.set(this);
                    unit.rotation(90f);
                    unit.add();
                    RFx.sporeHatch.at(this.x, this.y, Pal.neoplasm1);
                }

                boolean needsAirlift = hasStuckVesicle() || Mathf.dst(x, y, openVent.worldx(), openVent.worldy()) > 260f;
                if (needsAirlift && Mathf.chance(0.12f) && NeoplasmColonyManager.canSpawnUnit(team, RUnitTypes.matte)) {
                    Unit carrier = RUnitTypes.matte.create(team);
                    carrier.set(this);
                    carrier.rotation(90f);
                    carrier.add();
                    RFx.sporeHatch.at(this.x, this.y, Pal.neoplasm2);
                }
            }

            // Emergency biomass defense: if threatened or surging before brood pods exist, hatch defensive worms!
            if (!Vars.net.client() && inDanger && (state == null || state.spawners == 0)
                    && Mathf.chance(0.18f) && NeoplasmColonyManager.canSpawnUnit(team, RUnitTypes.worm)) {
                Unit defender = RUnitTypes.worm.create(team);
                defender.set(this.x + Mathf.range(8f), this.y + Mathf.range(8f));
                defender.rotation(90f);
                defender.add();
                RFx.sporeHatch.at(this.x, this.y, Pal.neoplasm1);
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
            inDanger = (health < maxHealth) || adrenal;

            if (grown && source) {
                priority = 0;
                beatTimer += delta();
                float interval = (adrenal || health < maxHealth) ? 15f : 25f;
                if (beatTimer >= interval) {
                    beat = 1.5f;
                    beatTimer = 0;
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
            drawBeat(1f, 1f, 0.25f);
            Draw.rect(region, x, y);
            Draw.reset();
        }
    }
}
