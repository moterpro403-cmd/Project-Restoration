package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.graphics.Color;
import arc.graphics.g2d.Draw;
import arc.graphics.g2d.Lines;
import arc.math.Mathf;
import arc.util.io.*;
import classicMod.content.RFx;
import mindustry.entities.Units;
import mindustry.graphics.Pal;
import mindustry.ui.Bar;

/**
 * Synapse Node: Living vascular ganglion & colony support organ.
 * Relays heartbeat waves with refreshed vascular pressure (resets downstream hopDist)
 * and emits periodic bioluminescent repair pulses that mend nearby Neoplasm structures and units.
 */
public class CausticSynapse extends NeoplasmBlock {
    public float healRange = 96f;
    public float buildingHealFraction = 0.06f;
    public float unitHealFraction = 0.10f;
    public float maxUnitHeal = 65f;
    public int healPerBeat = 3;
    public int relayHopDist = 6;

    public CausticSynapse(String name) {
        super(name);
    }

    @Override
    public void setBars() {
        super.setBars();
        addBar("synapse", (CausticSynapseBuild e) -> new Bar(
                () -> Core.bundle.get("bar.neoplasm-synapse", "Vascular Relay"),
                () -> Color.valueOf("82e04b"),
                () -> Mathf.clamp((float) e.healBeat / Math.max(1, healPerBeat))
        ));
    }

    public class CausticSynapseBuild extends NeoplasmBuilding {
        public int healBeat = 0;

        @Override
        public void receivePulse(int waveId, int newHop) {
            // Refresh vascular pressure for downstream tendrils!
            super.receivePulse(waveId, Math.min(newHop, relayHopDist));
        }

        @Override
        public void updateBeat() {
            hopDist = Math.min(hopDist, relayHopDist);
            healBeat++;
            int effectiveEvery = NeoplasmColonyManager.isAdrenalActive(team)
                    ? Math.max(1, healPerBeat - 1)
                    : Math.max(1, healPerBeat);
            if (isElementallySlowed()) effectiveEvery++;

            if (healBeat >= effectiveEvery) {
                healBeat = 0;
                boolean healedAny = false;

                // Mend damaged allied Neoplasm structures within healRange
                float r2 = healRange * healRange;
                var blds = team.data().buildings;
                for (int i = 0; i < blds.size; i++) {
                    var b = blds.get(i);
                    if (b != null && b.isValid() && b != this
                            && b instanceof NeoplasmBuilding
                            && b.health < b.maxHealth
                            && b.dst2(x, y) <= r2) {
                        b.heal(b.maxHealth * buildingHealFraction);
                        healedAny = true;
                    }
                }

                // Mend nearby allied Neoplasm units
                boolean[] unitHealed = {false};
                Units.nearby(team, x - healRange, y - healRange, healRange * 2f, healRange * 2f, u -> {
                    if (u != null && u.isValid() && u.health < u.maxHealth && u.dst2(x, y) <= r2) {
                        u.heal(Math.min(maxUnitHeal, u.maxHealth * unitHealFraction));
                        unitHealed[0] = true;
                    }
                });

                if (healedAny || unitHealed[0]) {
                    RFx.synapseMend.at(x, y);
                }
            }

            growCord(pipe);
            super.updateBeat();
        }

        @Override
        public void draw() {
            float pulse = Mathf.clamp(beat - 1f);
            Lines.stroke(1.0f + pulse * 0.8f);
            Draw.color(Color.valueOf("82e04b"), 0.20f + pulse * 0.30f);
            Lines.circle(x, y, size * 4.5f + 4f + pulse * 5f);
            Draw.reset();

            drawBeat(1f, 1f, 0.22f);
            Draw.rect(region, x, y);
            Draw.reset();
        }

        @Override
        public byte version() {
            return 1;
        }

        @Override
        public void write(Writes write) {
            super.write(write);
            write.i(healBeat);
        }

        @Override
        public void read(Reads read, byte revision) {
            super.read(read, revision);
            if (revision >= 1) {
                healBeat = Math.max(0, read.i());
            }
        }
    }
}
