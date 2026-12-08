package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.graphics.Color;
import arc.graphics.g2d.Draw;
import arc.graphics.g2d.Lines;
import arc.graphics.g2d.TextureRegion;
import arc.math.Mathf;
import arc.util.Time;
import arc.util.io.*;
import classicMod.content.RFx;
import mindustry.entities.Units;
import mindustry.ui.Bar;

/**
 * Synapse Node: Living vascular ganglion & colony support organ.
 * Relays heartbeat waves with refreshed vascular pressure (resets downstream hopDist)
 * and emits periodic bioluminescent repair pulses that mend nearby Neoplasm structures and units.
 */
public class CausticSynapse extends NeoplasmBlock {
    public TextureRegion coreRegion, tendrilRegion;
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
    public void load() {
        super.load();
        coreRegion = Core.atlas.find(name + "-core");
        tendrilRegion = Core.atlas.find(name + "-tendrils");
    }

    @Override
    protected TextureRegion[] icons() {
        if (Core.atlas.find(name + "-core").found() && Core.atlas.find(name + "-tendrils").found()) {
            return new TextureRegion[]{Core.atlas.find(name), Core.atlas.find(name + "-core"), Core.atlas.find(name + "-tendrils")};
        }
        return super.icons();
    }

    @Override
    public void setBars() {
        super.setBars();
        addBar("synapse", (CausticSynapseBuild e) -> new Bar(
                () -> Core.bundle.get("bar.neoplasm-synapse", "Vascular Relay"),
                () -> Color.valueOf("8ead44"),
                () -> Mathf.clamp((float) e.healBeat / Math.max(1, healPerBeat))
        ));
    }

    public class CausticSynapseBuild extends NeoplasmBuilding {
        public int healBeat = 0;
        public float mendPulseAnim = 0f;

        @Override
        public void update() {
            super.update();
            if (mendPulseAnim > 0f) {
                mendPulseAnim = Math.max(0f, mendPulseAnim - delta() / 36f);
            }
        }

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
                    mendPulseAnim = 1f;
                    RFx.synapseMend.at(x, y);
                }
            }

            growCord(pipe);
            super.updateBeat();
        }

        @Override
        public void draw() {
            float pulse = Mathf.clamp(beat - 1f);
            float charge = Mathf.clamp((float) healBeat / Math.max(1, healPerBeat));
            float phase = Time.time + id * 19f;

            // Soft mossy-green vascular aura ring + expanding mend pulse wave
            Lines.stroke(0.9f + pulse * 0.7f);
            Draw.color(Color.valueOf("8ead44"), 0.16f + pulse * 0.24f + charge * 0.14f);
            Lines.circle(x, y, size * 4.5f + 3f + pulse * 4f);
            if (mendPulseAnim > 0.01f) {
                float progress = 1f - mendPulseAnim;
                Lines.stroke(2.0f * mendPulseAnim);
                Draw.color(Color.valueOf("92dd7e"), 0.55f * mendPulseAnim);
                Lines.circle(x, y, 8f + progress * (healRange * 0.72f));
            }
            Draw.reset();

            // Layer 1: Breathing fleshy vascular ganglion base
            drawBeat(1f, 1f, 0.22f);
            Draw.rect(region, x, y);

            // Layer 2: Swelling mossy bio-nerve core driven by mend charge + sine breath
            if (coreRegion != null && coreRegion.found()) {
                float coreScl = 0.88f + charge * 0.18f + Mathf.absin(phase, 13f, 0.07f) + mendPulseAnim * 0.16f;
                drawBeat(coreScl, coreScl, 0.30f);
                Draw.rect(coreRegion, x, y);
            }

            // Layer 3: Gently flexing lavender nerve tendrils on top
            if (tendrilRegion != null && tendrilRegion.found()) {
                float wobbleRot = Mathf.sin(phase, 22f, 4.5f);
                drawBeat(1f, 1f, 0.26f);
                Draw.rect(tendrilRegion, x, y, wobbleRot);
            }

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
