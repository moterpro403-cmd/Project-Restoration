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
 *  arc.scene.ui.layout.Table
 *  arc.struct.Seq
 *  arc.util.Time
 *  arc.util.io.Reads
 *  arc.util.io.Writes
 *  mindustry.entities.Units
 *  mindustry.game.Team
 *  mindustry.gen.Building
 *  mindustry.ui.Bar
 *  mindustry.ui.Styles
 */
package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.graphics.Color;
import arc.graphics.g2d.Draw;
import arc.graphics.g2d.Lines;
import arc.graphics.g2d.TextureRegion;
import arc.math.Mathf;
import arc.scene.ui.layout.Table;
import arc.struct.Seq;
import arc.util.Time;
import arc.util.io.Reads;
import arc.util.io.Writes;
import classicMod.content.RFx;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmBlock;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import mindustry.entities.Units;
import mindustry.game.Team;
import mindustry.gen.Building;
import mindustry.ui.Bar;
import mindustry.ui.Styles;

public class CausticSynapse
extends NeoplasmBlock {
    public static final int CMD_SET_RALLY = 1;
    public TextureRegion coreRegion;
    public TextureRegion tendrilRegion;
    public float healRange = 96.0f;
    public float buildingHealFraction = 0.06f;
    public float unitHealFraction = 0.1f;
    public float maxUnitHeal = 65.0f;
    public int healPerBeat = 3;
    public int relayHopDist = 6;

    public CausticSynapse(String name) {
        super(name);
        this.configurable = true;
        this.config(Integer.class, (build, cmd) -> {
            boolean alreadyHere;
            if (build == null || cmd == null || cmd != 1) {
                return;
            }
            NeoplasmColonyManager.ColonyState state = NeoplasmColonyManager.get(build.team);
            if (state == null) {
                return;
            }
            boolean bl = alreadyHere = state.customRally && Mathf.within((float)state.rallyX, (float)state.rallyY, (float)build.x, (float)build.y, (float)16.0f);
            if (alreadyHere) {
                state.customRally = false;
            } else {
                state.customRally = true;
                state.rallyX = build.x;
                state.rallyY = build.y;
            }
        });
    }

    public void load() {
        super.load();
        this.coreRegion = Core.atlas.find(this.name + "-core");
        this.tendrilRegion = Core.atlas.find(this.name + "-tendrils");
    }

    protected TextureRegion[] icons() {
        if (Core.atlas.find(this.name + "-core").found() && Core.atlas.find(this.name + "-tendrils").found()) {
            return new TextureRegion[]{Core.atlas.find(this.name), Core.atlas.find(this.name + "-core"), Core.atlas.find(this.name + "-tendrils")};
        }
        return super.icons();
    }

    public void setBars() {
        super.setBars();
        this.addBar("synapse", e -> new Bar(() -> Core.bundle.get("bar.neoplasm-synapse", "Vascular Relay"), () -> Color.valueOf((String)"8ead44"), () -> Mathf.clamp((float)((float)e.healBeat / (float)Math.max(1, this.healPerBeat)))));
    }

    public class CausticSynapseBuild
    extends NeoplasmBlock.NeoplasmBuilding {
        public int healBeat;
        public float mendPulseAnim;

        public CausticSynapseBuild() {
            super(CausticSynapse.this);
            this.healBeat = 0;
            this.mendPulseAnim = 0.0f;
        }

        public void buildConfiguration(Table table) {
            NeoplasmColonyManager.ColonyState state = NeoplasmColonyManager.get(this.team);
            if (state == null) {
                return;
            }
            table.background(Styles.black6);
            table.margin(6.0f);
            table.button("", Styles.flatTogglet, () -> this.configure(1)).update(b -> {
                boolean here = state.customRally && Mathf.within((float)state.rallyX, (float)state.rallyY, (float)this.x, (float)this.y, (float)16.0f);
                b.setText(here ? Core.bundle.get("cmd.neoplasm-rally-clear", "Clear Custom Rally") : Core.bundle.get("cmd.neoplasm-rally-forward", "Set Forward Rally"));
            }).checked(b -> state.customRally && Mathf.within((float)state.rallyX, (float)state.rallyY, (float)this.x, (float)this.y, (float)16.0f)).width(164.0f).height(34.0f);
        }

        @Override
        public void update() {
            super.update();
            if (this.mendPulseAnim > 0.0f) {
                this.mendPulseAnim = Math.max(0.0f, this.mendPulseAnim - this.delta() / 36.0f);
            }
        }

        @Override
        public void receivePulse(int waveId, int newHop) {
            super.receivePulse(waveId, Math.min(newHop, CausticSynapse.this.relayHopDist));
        }

        @Override
        public void updateBeat() {
            int effectiveEvery;
            this.hopDist = Math.min(this.hopDist, CausticSynapse.this.relayHopDist);
            ++this.healBeat;
            int n = effectiveEvery = NeoplasmColonyManager.isAdrenalActive(this.team) ? Math.max(1, CausticSynapse.this.healPerBeat - 1) : Math.max(1, CausticSynapse.this.healPerBeat);
            if (this.isElementallySlowed()) {
                ++effectiveEvery;
            }
            if (this.healBeat >= effectiveEvery) {
                this.healBeat = 0;
                boolean healedAny = false;
                float r2 = CausticSynapse.this.healRange * CausticSynapse.this.healRange;
                Seq blds = this.team.data().buildings;
                for (int i = 0; i < blds.size; ++i) {
                    Building b = (Building)blds.get(i);
                    if (b == null || !b.isValid() || b == this || !(b instanceof NeoplasmBlock.NeoplasmBuilding) || !(b.health < b.maxHealth) || !(b.dst2(this.x, this.y) <= r2)) continue;
                    b.heal(b.maxHealth * CausticSynapse.this.buildingHealFraction);
                    healedAny = true;
                }
                boolean[] unitHealed = new boolean[]{false};
                Units.nearby((Team)this.team, (float)(this.x - CausticSynapse.this.healRange), (float)(this.y - CausticSynapse.this.healRange), (float)(CausticSynapse.this.healRange * 2.0f), (float)(CausticSynapse.this.healRange * 2.0f), u -> {
                    if (u != null && u.isValid() && u.health < u.maxHealth && u.dst2(this.x, this.y) <= r2) {
                        u.heal(Math.min(CausticSynapse.this.maxUnitHeal, u.maxHealth * CausticSynapse.this.unitHealFraction));
                        unitHealed[0] = true;
                    }
                });
                if (healedAny || unitHealed[0]) {
                    this.mendPulseAnim = 1.0f;
                    RFx.synapseMend.at(this.x, this.y);
                }
            }
            this.growCord(this.pipe);
            super.updateBeat();
        }

        @Override
        public void draw() {
            float pulse = Mathf.clamp((float)(this.beat - 1.0f));
            float charge = Mathf.clamp((float)((float)this.healBeat / (float)Math.max(1, CausticSynapse.this.healPerBeat)));
            float phase = Time.time + (float)this.id * 19.0f;
            Lines.stroke((float)(0.9f + pulse * 0.7f));
            Draw.color((Color)Color.valueOf((String)"8ead44"), (float)(0.16f + pulse * 0.24f + charge * 0.14f));
            Lines.circle((float)this.x, (float)this.y, (float)((float)CausticSynapse.this.size * 4.5f + 3.0f + pulse * 4.0f));
            if (this.mendPulseAnim > 0.01f) {
                float progress = 1.0f - this.mendPulseAnim;
                Lines.stroke((float)(2.0f * this.mendPulseAnim));
                Draw.color((Color)Color.valueOf((String)"92dd7e"), (float)(0.55f * this.mendPulseAnim));
                Lines.circle((float)this.x, (float)this.y, (float)(8.0f + progress * (CausticSynapse.this.healRange * 0.72f)));
            }
            Draw.reset();
            this.drawBeat(1.0f, 1.0f, 0.22f);
            Draw.rect((TextureRegion)CausticSynapse.this.region, (float)this.x, (float)this.y);
            if (CausticSynapse.this.coreRegion != null && CausticSynapse.this.coreRegion.found()) {
                float coreScl = 0.88f + charge * 0.18f + Mathf.absin((float)phase, (float)13.0f, (float)0.07f) + this.mendPulseAnim * 0.16f;
                this.drawBeat(coreScl, coreScl, 0.3f);
                Draw.rect((TextureRegion)CausticSynapse.this.coreRegion, (float)this.x, (float)this.y);
            }
            if (CausticSynapse.this.tendrilRegion != null && CausticSynapse.this.tendrilRegion.found()) {
                float wobbleRot = Mathf.sin((float)phase, (float)22.0f, (float)4.5f);
                this.drawBeat(1.0f, 1.0f, 0.26f);
                Draw.rect((TextureRegion)CausticSynapse.this.tendrilRegion, (float)this.x, (float)this.y, (float)wobbleRot);
            }
            Draw.reset();
        }

        public byte version() {
            return 1;
        }

        @Override
        public void write(Writes write) {
            super.write(write);
            write.i(this.healBeat);
        }

        @Override
        public void read(Reads read, byte revision) {
            super.read(read, revision);
            if (revision >= 1) {
                this.healBeat = Math.max(0, read.i());
            }
        }
    }
}

