/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.Core
 *  arc.func.Func
 *  arc.graphics.g2d.TextureRegion
 *  arc.util.Time
 *  mindustry.gen.Unit
 *  mindustry.io.JsonIO
 */
package classicMod.library.unitType;

import arc.Core;
import arc.func.Func;
import arc.graphics.g2d.TextureRegion;
import arc.util.Time;
import classicMod.library.unitType.OrnitopterUnitType;
import mindustry.gen.Unit;
import mindustry.io.JsonIO;

public class WingBlade
implements Cloneable {
    public long drawSeed = 0L;
    public Func<WingBlade, WingBladeMount> mountType;
    public final String spriteName;
    public TextureRegion bladeRegion;
    public TextureRegion blurRegion;
    public TextureRegion bladeOutlineRegion;
    public TextureRegion shadeRegion;
    public float x = 0.0f;
    public float y = 0.0f;
    public float bladeRotation;
    public float bladeSizeScl = 1.0f;
    public float shadeSizeScl = 1.0f;
    public float bladeMaxMoveAngle = 12.0f;
    public float bladeMinMoveAngle = 0.0f;
    public float layerOffset = 0.001f;
    public float blurAlpha = 0.9f;

    public WingBlade(String name) {
        this.spriteName = name;
        this.mountType = WingBladeMount::new;
    }

    public WingBlade clone() {
        try {
            WingBlade clone = (WingBlade)super.clone();
            clone.bladeRotation = 0.0f;
            clone.mountType = this.mountType;
            return clone;
        }
        catch (CloneNotSupportedException e) {
            throw new AssertionError();
        }
    }

    public void update(Unit unit) {
        OrnitopterUnitType type = (OrnitopterUnitType)unit.type;
        this.bladeRotation += (this.bladeMaxMoveAngle * type.bladeMoveSpeedScl + this.bladeMinMoveAngle) * Time.delta;
        ++this.drawSeed;
    }

    public void load() {
        this.bladeRegion = Core.atlas.find(this.spriteName);
        this.blurRegion = Core.atlas.find(this.spriteName + "-blur");
        this.bladeOutlineRegion = Core.atlas.find(this.spriteName + "-outline");
        this.shadeRegion = Core.atlas.find(this.spriteName + "-blur-shade");
    }

    public WingBlade copy() {
        return (WingBlade)JsonIO.copy((Object)this, (Object)new WingBlade(this.spriteName));
    }

    public static class WingBladeMount {
        public WingBlade blade;

        public WingBladeMount(WingBlade blade) {
            this.blade = blade;
        }
    }
}

