/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.Core
 *  arc.graphics.Color
 *  arc.graphics.g2d.Draw
 *  arc.graphics.g2d.TextureRegion
 *  arc.math.Angles
 *  arc.math.Mathf
 *  arc.struct.Seq
 *  arc.util.Time
 *  arc.util.Tmp
 *  mindustry.content.Fx
 *  mindustry.gen.Unit
 *  mindustry.graphics.MultiPacker
 *  mindustry.type.UnitType
 *  mindustry.type.unit.NeoplasmUnitType
 */
package classicMod.library.unitType;

import arc.Core;
import arc.graphics.Color;
import arc.graphics.g2d.Draw;
import arc.graphics.g2d.TextureRegion;
import arc.math.Angles;
import arc.math.Mathf;
import arc.struct.Seq;
import arc.util.Time;
import arc.util.Tmp;
import classicMod.library.drawCustom.Outliner;
import classicMod.library.unitType.WingBlade;
import mindustry.content.Fx;
import mindustry.gen.Unit;
import mindustry.graphics.MultiPacker;
import mindustry.type.UnitType;
import mindustry.type.unit.NeoplasmUnitType;

public class OrnitopterUnitType
extends NeoplasmUnitType {
    public final Seq<WingBlade> blades = new Seq();
    public float bladeDeathMoveSlowdown = 0.01f;
    public float fallDriftScl = 60.0f;
    public float fallSmokeX = 0.0f;
    public float fallSmokeY = 0.0f;
    public float fallSmokeChance = 0.1f;
    public TextureRegion healthCellRegion;
    public TextureRegion tuskRegion;
    public TextureRegion tuskOutlineRegion;
    public TextureRegion healthOutlineRegion;
    public float bladeMoveSpeedScl = 1.0f;
    private float driftAngle;
    private boolean hasDriftAngle = false;

    public OrnitopterUnitType(String name) {
        super(name);
    }

    public float driftAngle() {
        return this.driftAngle;
    }

    public Seq<WingBlade> blades() {
        return this.blades;
    }

    public void update(Unit unit) {
        super.update(unit);
        OrnitopterUnitType type = (OrnitopterUnitType)unit.type;
        float rX = unit.x + Angles.trnsx((float)(unit.rotation - 90.0f), (float)type.fallSmokeX, (float)type.fallSmokeY);
        float rY = unit.y + Angles.trnsy((float)(unit.rotation - 90.0f), (float)type.fallSmokeX, (float)type.fallSmokeY);
        this.blades.each(wingBlade -> wingBlade.update(unit));
        if (unit.dead || unit.health <= 0.0f) {
            if (Mathf.chanceDelta((double)type.fallSmokeChance)) {
                Fx.fallSmoke.at(rX, rY);
                Fx.burning.at(rX, rY);
            }
            if (!this.hasDriftAngle) {
                float speed = Math.max(Math.abs(unit.vel().x), Math.abs(unit.vel().y));
                float maxAngle = Math.min(180.0f, speed * type.fallDriftScl);
                this.driftAngle = (Angles.angle((float)unit.x, (float)unit.y, (float)(unit.x + unit.vel().x), (float)(unit.y + unit.vel().y)) + Mathf.range((float)maxAngle)) % 360.0f;
                this.hasDriftAngle = true;
            }
            float driftSpeed = Math.max(0.0f, unit.vel().len() - unit.type().drag) * type.accel;
            float driftX = driftSpeed * Mathf.cosDeg((float)this.driftAngle);
            float driftY = driftSpeed * Mathf.sinDeg((float)this.driftAngle);
            unit.move(driftX, driftY);
            unit.rotation = Mathf.lerpDelta((float)unit.rotation, (float)this.driftAngle, (float)0.01f);
            this.bladeMoveSpeedScl = Mathf.lerpDelta((float)this.bladeMoveSpeedScl, (float)0.0f, (float)type.bladeDeathMoveSlowdown);
        } else {
            this.hasDriftAngle = false;
            this.bladeMoveSpeedScl = Mathf.lerpDelta((float)this.bladeMoveSpeedScl, (float)1.0f, (float)type.bladeDeathMoveSlowdown);
        }
        type.fallSpeed = 0.01f;
    }

    public void createIcons(MultiPacker packer) {
        super.createIcons(packer);
        if (this.tuskRegion != null) {
            Outliner.outlineTemplateRegion(packer, (TextureRegion)Core.atlas.find(this.name + "-tusk-template"), this.outlineColor, this.name + "-tusk-outline");
        }
        if (this.healthCellRegion != null) {
            Outliner.outlineRegion(packer, this.healthCellRegion, this.outlineColor, this.name + "-health-outline", this.outlineRadius);
        }
        for (WingBlade blade : this.blades) {
            Outliner.outlineRegion(packer, blade.bladeRegion, this.outlineColor, blade.spriteName + "-outline", this.outlineRadius);
            Outliner.outlineRegion(packer, blade.shadeRegion, this.outlineColor, blade.spriteName + "-top-outline", this.outlineRadius);
        }
    }

    public void load() {
        super.load();
        this.tuskRegion = Core.atlas.find(this.name + "-tusk");
        this.tuskOutlineRegion = Core.atlas.find(this.name + "-tusk-outline");
        this.healthCellRegion = Core.atlas.find(this.name + "-health");
        this.healthOutlineRegion = Core.atlas.find(this.name + "-health-outline");
        for (WingBlade blade : this.blades()) {
            blade.load();
        }
    }

    public void draw(Unit unit) {
        Draw.z((float)114.0f);
        this.drawShadow(unit);
        Draw.z((float)115.0f);
        this.drawOutline(unit);
        this.drawWeaponOutlines(unit);
        this.drawWeapons(unit);
        this.drawHealthCell(unit);
        this.drawBody(unit);
        this.drawBlades(unit);
        this.drawTusk(unit);
    }

    public void drawTusk(Unit unit) {
        this.applyColor(unit);
        if (this.tuskOutlineRegion != null && this.tuskOutlineRegion.found()) {
            Draw.rect((TextureRegion)this.tuskOutlineRegion, (float)unit.x, (float)unit.y, (float)(unit.rotation - 90.0f));
        }
        Draw.rect((TextureRegion)this.tuskRegion, (float)unit.x, (float)unit.y, (float)(unit.rotation - 90.0f));
        Draw.reset();
    }

    public Color cellColor(Unit unit, Color color) {
        float f = Mathf.clamp((float)unit.healthf());
        return Tmp.c1.set(Color.black).lerp(color, f + Mathf.absin((float)Time.time, (float)Math.max(f * 5.0f, 1.0f), (float)(1.0f - f)));
    }

    public void drawHealthCell(Unit unit) {
        this.applyColor(unit);
        Draw.color((Color)this.cellColor(unit, Color.white));
        if (this.healthOutlineRegion != null && this.healthOutlineRegion.found()) {
            Draw.rect((TextureRegion)this.healthOutlineRegion, (float)unit.x, (float)unit.y, (float)(unit.rotation - 90.0f));
        }
        Draw.rect((TextureRegion)this.healthCellRegion, (float)unit.x, (float)unit.y, (float)(unit.rotation - 90.0f));
        Draw.reset();
    }

    public void drawBlades(Unit unit) {
        float z = Draw.z();
        this.applyColor(unit);
        UnitType unitType = unit.type;
        if (unitType instanceof OrnitopterUnitType) {
            OrnitopterUnitType copter = (OrnitopterUnitType)unitType;
            for (int sign : Mathf.signs) {
                long seedOffset = 0L;
                for (WingBlade blade : copter.blades()) {
                    float rx = unit.x + Angles.trnsx((float)(unit.rotation - 90.0f), (float)(blade.x * (float)sign), (float)blade.y);
                    float ry = unit.y + Angles.trnsy((float)(unit.rotation - 90.0f), (float)(blade.x * (float)sign), (float)blade.y);
                    float bladeScl = Draw.scl * blade.bladeSizeScl;
                    float shadeScl = Draw.scl * blade.shadeSizeScl;
                    if (blade.bladeRegion.found()) {
                        Draw.z((float)(z + blade.layerOffset));
                        Draw.alpha((float)(blade.blurRegion.found() ? 1.0f - copter.bladeMoveSpeedScl / 0.8f : 1.0f));
                        Draw.rect((TextureRegion)blade.bladeOutlineRegion, (float)rx, (float)ry, (float)((float)blade.bladeOutlineRegion.width * bladeScl * (float)sign), (float)((float)blade.bladeOutlineRegion.height * bladeScl), (float)(unit.rotation - 90.0f + (float)sign * Mathf.randomSeed((long)(blade.drawSeed + seedOffset++), (float)blade.bladeMaxMoveAngle, (float)(-blade.bladeMinMoveAngle))));
                        Draw.mixcol((Color)Color.white, (float)unit.hitTime);
                        Draw.rect((TextureRegion)blade.bladeRegion, (float)rx, (float)ry, (float)((float)blade.bladeRegion.width * bladeScl * (float)sign), (float)((float)blade.bladeRegion.height * bladeScl), (float)(unit.rotation - 90.0f + (float)sign * Mathf.randomSeed((long)(blade.drawSeed + seedOffset++), (float)blade.bladeMaxMoveAngle, (float)(-blade.bladeMinMoveAngle))));
                        Draw.reset();
                    }
                    if (blade.blurRegion.found()) {
                        Draw.z((float)(z + blade.layerOffset));
                        Draw.alpha((float)(copter.bladeMoveSpeedScl * blade.blurAlpha * (unit.dead() ? copter.bladeMoveSpeedScl * 0.5f : 1.0f)));
                        Draw.rect((TextureRegion)blade.blurRegion, (float)rx, (float)ry, (float)((float)blade.blurRegion.width * bladeScl * (float)sign), (float)((float)blade.blurRegion.height * bladeScl), (float)(unit.rotation - 90.0f + (float)sign * Mathf.randomSeed((long)(blade.drawSeed + seedOffset++), (float)blade.bladeMaxMoveAngle, (float)(-blade.bladeMinMoveAngle))));
                        Draw.reset();
                    }
                    if (!blade.shadeRegion.found()) continue;
                    Draw.z((float)(z + blade.layerOffset + 0.001f));
                    Draw.alpha((float)(copter.bladeMoveSpeedScl * blade.blurAlpha * (unit.dead ? copter.bladeMoveSpeedScl * 0.5f : 1.0f)));
                    Draw.rect((TextureRegion)blade.shadeRegion, (float)rx, (float)ry, (float)((float)blade.shadeRegion.width * shadeScl * (float)sign), (float)((float)blade.shadeRegion.height * shadeScl), (float)(unit.rotation - 90.0f + (float)sign * Mathf.randomSeed((long)(blade.drawSeed + seedOffset++), (float)blade.bladeMaxMoveAngle, (float)(-blade.bladeMinMoveAngle))));
                    Draw.mixcol((Color)Color.white, (float)unit.hitTime);
                    Draw.reset();
                }
            }
        }
    }
}

