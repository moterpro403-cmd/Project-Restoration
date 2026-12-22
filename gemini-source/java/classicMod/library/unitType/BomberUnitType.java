/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.graphics.Color
 *  arc.math.Angles
 *  arc.math.Mathf
 *  mindustry.entities.Effect
 *  mindustry.gen.Unit
 *  mindustry.type.unit.NeoplasmUnitType
 */
package classicMod.library.unitType;

import arc.graphics.Color;
import arc.math.Angles;
import arc.math.Mathf;
import mindustry.entities.Effect;
import mindustry.gen.Unit;
import mindustry.type.unit.NeoplasmUnitType;

public class BomberUnitType
extends NeoplasmUnitType {
    public Effect smokeTrail;
    public Color smokeColor;
    public float smokeX;
    public float smokeY;
    public float smokeXRand;
    public float smokeYRand;
    public float trailChance;

    public BomberUnitType(String name) {
        super(name);
    }

    public void update(Unit unit) {
        super.update(unit);
        if (unit.vel.len() > 0.0f) {
            float rX = unit.x + Angles.trnsx((float)(unit.rotation - 90.0f), (float)(this.smokeX + Mathf.random((float)this.smokeXRand)), (float)(this.smokeY + Mathf.random((float)this.smokeYRand)));
            float rY = unit.y + Angles.trnsy((float)(unit.rotation - 90.0f), (float)(this.smokeX + Mathf.random((float)this.smokeXRand)), (float)(this.smokeY + Mathf.random((float)this.smokeYRand)));
            if (this.smokeTrail != null && this.trailChance > 0.0f && Mathf.chanceDelta((double)this.trailChance)) {
                this.smokeTrail.at(rX, rY, unit.rotation - 180.0f, this.smokeColor != null ? this.smokeColor : Color.white);
            }
        }
    }
}

