package classicMod.library.blocks.neoplasiaBlocks;

import arc.graphics.g2d.Draw;
import arc.math.Mathf;
import arc.struct.EnumSet;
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
        unitCap = 50;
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

        public boolean canCreate(Team team, UnitType type) {
            return team.data().countType(type) < unitCap && !type.isBanned();
        }

        @Override
        public void updateBeat() {
            if (Mathf.chance(0.25) && getClosestVent() != null) {
                if (!Vars.net.client() && canCreate(team, unitType)) {
                    unit = unitType.create(team);
                    unit.set(this);
                    unit.rotation(90f);
                    unit.add();
                    for (int i = 0; i < 5; i++) {
                        Fx.neoplasiaSmoke.at(this.x + Mathf.random(1), this.y + Mathf.random(1));
                    }
                }
            }

            super.updateBeat();
        }

        @Override
        public void update() {
            if (liquids.get(blood) < liquidCapacity) {
                liquids.add(blood, liquidCapacity - liquids.get(blood));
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
