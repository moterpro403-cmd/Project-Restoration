package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.graphics.Color;
import arc.graphics.g2d.Draw;
import arc.graphics.g2d.Lines;
import arc.graphics.g2d.TextureRegion;
import arc.math.Mathf;
import arc.scene.ui.layout.Table;
import arc.util.Time;
import arc.util.io.*;
import classicMod.content.RFx;
import mindustry.entities.Units;
import mindustry.ui.Bar;
import mindustry.ui.Styles;

/**
 * Synapse Node: Living vascular ganglion & colony support organ.
 * Relays heartbeat waves with refreshed vascular pressure (resets downstream hopDist)
 * and emits periodic bioluminescent repair pulses that mend nearby Neoplasm structures and units.
 */
public class CausticSynapse extends NeoplasmBlock {
    public static final int CMD_SET_RALLY = 1;

    public TextureRegion coreRegion, tendrilRegion;
    public float healRange = 96f;
    public float buildingHealFraction = 0.06f;
    public float unitHealFraction = 0.10f;
    public float maxUnitHeal = 65f;
    public int healPerBeat = 3;
    public int relayHopDist = 6;

    public CausticSynapse(String name) {
        super(name);
        configurable = true;

        config(Integer.class, (CausticSynapseBuild build, Integer cmd) -> {
            if (build == null || cmd == null || cmd != CMD_SET_RALLY) return;
            var state = NeoplasmColonyManager.get(build.team);
            if (state == null) return;
            boolean alreadyHere = state.customRally && Mathf.within(state.rallyX, state.rallyY, build.x, build.y, 16f);
            if (alreadyHere) {
                state.customRally = false;
            } else {
                state.customRally = true;
                state.rallyX = build.x;
                state.rallyY = build.y;
            }
        });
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
        public void buildConfiguration(Table table) {
            var state = NeoplasmColonyManager.get(team);
            if (state == null) return;
            table.background(Styles.black6);
            table.margin(6f);
            table.button("", Styles.flatTogglet, () -> configure(CMD_SET_RALLY))
                    .update(b -> {
                        boolean here = state.customRally && Mathf.within(state.rallyX, state.rallyY, x, y, 16f);
                        b.setText(here
                                ? Core.bundle.get("cmd.neoplasm-rally-clear", "Clear Custom Rally")
                                : Core.bundle.get("cmd.neoplasm-rally-forward", "Set Forward Rally"));
                    })
                    .checked(b -> state.customRally && Mathf.within(state.rallyX, state.rallyY, x, y, 16f)).width(164f).height(34f);
        }

        @Override
        public void update() {
            super.update();
            if (mendPulseAnim > 0f) {
                mendPulseAnim = Math.max(0f, mendPulseAnim - delta() / 36f);
            }
        }

        @Override
        public void receivePulse(int waveId, int newHop) {
            // Refresh vascular pressure for downstream tendrils (+2 extra relay reach with Chitin Symbiosis!)
            int effectiveRelay = NeoplasmColonyManager.hasMutation(team, 2, NeoplasmColonyManager.MUT_SYMBIOSIS)
                    ? Math.max(2, relayHopDist - 2)
                    : relayHopDist;
            super.receivePulse(waveId, Math.min(newHop, effectiveRelay));
        }

        @Override
        public void updateBeat() {
            boolean symbiosis = NeoplasmColonyManager.hasMutation(team, 2, NeoplasmColonyManager.MUT_SYMBIOSIS);
            int effectiveRelay = symbiosis ? Math.max(2, relayHopDist - 2) : relayHopDist;
            hopDist = Math.min(hopDist, effectiveRelay);
            healBeat++;
            int effectiveEvery = NeoplasmColonyManager.isAdrenalActive(team)
                    ? Math.max(1, healPerBeat - 1)
                    : Math.max(1, healPerBeat);
            if (isElementallySlowed() || NeoplasmColonyManager.isVascularShocked(team)) effectiveEvery++;

            if (healBeat >= effectiveEvery) {
                healBeat = 0;
                boolean healedAny = false;
                float mendMult = symbiosis ? 1.35f : 1f;

                // Mend damaged allied Neoplasm structures within healRange
                float r2 = healRange * healRange;
                var blds = team.data().buildings;
                for (int i = 0; i < blds.size; i++) {
                    var b = blds.get(i);
                    if (b != null && b.isValid() && b != this
                            && b instanceof NeoplasmBuilding
                            && b.health < b.maxHealth
                            && b.dst2(x, y) <= r2) {
                        b.heal(b.maxHealth * buildingHealFraction * mendMult);
                        healedAny = true;
                    }
                }

                // Mend nearby allied Neoplasm units
                boolean[] unitHealed = {false};
                Units.nearby(team, x - healRange, y - healRange, healRange * 2f, healRange * 2f, u -> {
                    if (u != null && u.isValid() && u.health < u.maxHealth && u.dst2(x, y) <= r2) {
                        u.heal(Math.min(maxUnitHeal * mendMult, u.maxHealth * unitHealFraction * mendMult));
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
            drawLivingCreep(size * 6.5f);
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
