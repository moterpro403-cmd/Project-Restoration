package classicMod.library.blocks.neoplasiaBlocks;

import arc.graphics.g2d.Draw;
import arc.math.Mathf;
import arc.math.geom.Geometry;
import arc.struct.*;
import arc.util.Nullable;
import classicMod.content.RUnitTypes;
import classicMod.library.ai.PathfinderExtended;
import mindustry.Vars;
import mindustry.content.*;
import mindustry.game.Team;
import mindustry.gen.*;
import mindustry.type.*;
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
        unitCapModifier = 10;
        itemCapacity = 10;
        // Keep the Heart's local eligibility cap aligned with the shared Blob cap.
        unitCap = NeoplasmPopulation.maxBlobs;
    }

    @Override
    public boolean canPlaceOn(Tile tile, Team team, int rotation) {
        return tile.getLinkedTilesAs(this, tempTiles).sumf(other ->
                other.floor().attributes.get(attribute)
        ) > minEfficiency;
    }

    public class HeartBuilding extends NeoplasmBuilding {

        public boolean inDanger;

        /** Biomass pressure supplied to the connected cord network. */
        public float outputPressure() {
            if (!grown || !isValid() || !source) return 0f;
            float healthScale = maxHealth <= 0f ? 1f : Mathf.clamp(health / maxHealth, 0.35f, 1f);
            return Math.max(0.15f, Mathf.clamp(efficiency, 0.25f, 1f) * healthScale);
        }

        public UnitType unitType = RUnitTypes.blob;
        public @Nullable Unit unit;

        @Nullable
        public Tile getClosestVent() {
            Seq<Tile> availableVents = PathfinderExtended.SteamVents.copy().removeAll(
                    t -> t == null || (t.build != null && t.build.team == team)
            );
            Tile vent = Geometry.findClosest(this.x, this.y, availableVents);
            return (vent != null && !(vent.build != null && vent.build.team == team)) ? vent : null;
        }

        public boolean canCreate(Team team, UnitType type) {
            if (team == null || type == null || type.isBanned()) return false;
            if (!NeoplasmPopulation.canSpawn(team, type)) return false;
            if (team.data().countType(type) >= unitCap) return false;

            // Blob production is funded by one Graphite stored in the Heart.
            return type != RUnitTypes.blob || items.get(Items.graphite) > 0;
        }

        private boolean spawnUnit(UnitType type) {
            if ((Vars.net != null && Vars.net.client()) || !canCreate(team, type)) return false;
            Unit spawned = type.create(team);
            if (spawned == null) return false;

            spawned.set(this);
            spawned.rotation(90f);
            spawned.add();

            if (type == RUnitTypes.blob) items.remove(Items.graphite, 1);
            unit = spawned;
            for (int i = 0; i < 5; i++) {
                Fx.neoplasiaSmoke.at(x + Mathf.random(1), y + Mathf.random(1));
            }
            return true;
        }

        @Override
        public void updateBeat() {
            if (!(Vars.net != null && Vars.net.client()) && Mathf.chance(0.35f)) {
                spawnUnit(unitType);
            }

            // Keep one Matte carrier available per team to rescue and relocate stuck vesicles.
            if (!(Vars.net != null && Vars.net.client()) && team.data().countType(RUnitTypes.matte) < 1
                    && NeoplasmPopulation.canSpawn(team, RUnitTypes.matte)) {
                Unit matteUnit = RUnitTypes.matte.create(team);
                if (matteUnit != null) {
                    matteUnit.set(this);
                    matteUnit.rotation(90f);
                    matteUnit.add();
                    Fx.neoplasiaSmoke.at(this.x, this.y);
                }
            }

            super.updateBeat();
        }

        @Override
        public void update() {
            if (liquids != null && liquids.get(blood) < liquidCapacity) {
                liquids.add(blood, Math.min(liquidCapacity - liquids.get(blood), liquidCapacity));
            }
            super.update();
            inDanger = (health < maxHealth);
            if (grown) {
                if (source) {
                    priority = 0;
                    beatTimer += delta();
                    if (beatTimer >= 25 || (beatTimer >= 15 && inDanger)) {
                        beat = 1.5f;
                        beatTimer = 0;
                        updateBeat();
                        growCord(pipe);
                    }
                }
            }
        }

        @Override
        public boolean acceptItem(Building source, Item item) {
            // Only accept Graphite for Vesicle/Blob production so adjacent drills
            // or conveyors cannot clog the Heart with unrelated ores.
            return item == Items.graphite && items.get(item) < itemCapacity;
        }

        @Override
        public void draw() {
            drawBeat(1f, 1f, 0.25f);
            Draw.rect(region, x, y);
            Draw.reset();
        }
    }
}
