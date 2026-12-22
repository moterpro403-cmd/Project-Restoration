/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.math.geom.Position
 *  mindustry.entities.Effect
 *  mindustry.gen.TimedKillUnit
 *  mindustry.gen.Unit
 *  mindustry.type.UnitType
 */
package classicMod.library.unitType;

import arc.math.geom.Position;
import classicMod.content.RSounds;
import mindustry.entities.Effect;
import mindustry.gen.TimedKillUnit;
import mindustry.gen.Unit;
import mindustry.type.UnitType;

public class MissileSmokeUnitType
extends UnitType {
    public Effect smokeTrail;

    public MissileSmokeUnitType(String name) {
        super(name);
        this.playerControllable = false;
        this.createWreck = false;
        this.createScorch = false;
        this.logicControllable = false;
        this.isEnemy = false;
        this.useUnitCap = false;
        this.allowedInPayloads = false;
        this.flying = true;
        this.constructor = TimedKillUnit::create;
        this.envEnabled = -1;
        this.envDisabled = 0;
        this.physics = false;
        this.bounded = false;
        this.hidden = true;
        this.hoverable = false;
        this.speed = 4.0f;
        this.lifetime = 102.0f;
        this.rotateSpeed = 2.5f;
        this.range = 6.0f;
        this.targetPriority = -1.0f;
        this.fogRadius = 2.0f;
        this.loopSound = RSounds.missileTrail;
        this.loopSoundVolume = 0.05f;
        this.drawMinimap = false;
    }

    public void update(Unit unit) {
        super.update(unit);
        if (this.smokeTrail != null) {
            this.smokeTrail.at((Position)unit);
        }
    }
}

