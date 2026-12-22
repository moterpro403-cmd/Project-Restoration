// Neoplasm: Living Infection + Apex - Tier 5 Flagship Overhaul (v1.7.10)
// Buffs ONLY the Tier 5 Neoplasm flagships (Pallium, Goliath Behemoth; Abyssal Leviathan in HJSON).
// All T1-T4 Neoplasm units keep their original balanced stats.

var config = require("na-config");
var colonyMod = require("na-colony");
var audioMod = require("na-audio");

var applied = false;
var alertHooked = false;

function safeUnit(name) {
    try {
        return Vars.content.unit(name);
    } catch (e) {
        return null;
    }
}

function safeStatus(name) {
    try {
        return Vars.content.statusEffect(name);
    } catch (e) {
        return null;
    }
}

function addImmunities(ut, names) {
    if (!ut || !ut.immunities) return;
    for (var i = 0; i < names.length; i++) {
        var st = safeStatus(names[i]);
        if (st) {
            try { ut.immunities.add(st); } catch (e) {}
        }
    }
}

function ensureEnvSafe(ut) {
    if (!ut) return;
    try {
        ut.envEnabled = -1;
        ut.envDisabled = 0;
        ut.envRequired = 0;
        ut.drownTimeMultiplier = 999;
    } catch (e) {}
}

function setOrAddRegen(ut, pctPerTick) {
    if (!ut || !ut.abilities) return;
    try {
        for (var i = 0; i < ut.abilities.size; i++) {
            var ab = ut.abilities.get(i);
            if (ab && typeof RegenAbility !== "undefined" && ab instanceof RegenAbility) {
                ab.percentAmount = pctPerTick;
                return;
            }
        }
        var r = new RegenAbility();
        r.percentAmount = pctPerTick;
        ut.abilities.add(r);
    } catch (e) {
        Log.err("[NeoplasmUnits] RegenAbility error on " + ut.name + ": " + e);
    }
}

function addForceField(ut, radius, regen, maxShield, cooldown) {
    if (!ut || !ut.abilities) return;
    try {
        for (var i = 0; i < ut.abilities.size; i++) {
            var ab = ut.abilities.get(i);
            if (ab && typeof ForceFieldAbility !== "undefined" && ab instanceof ForceFieldAbility) {
                ab.radius = radius;
                ab.regen = regen;
                ab.max = maxShield;
                ab.cooldown = cooldown;
                return;
            }
        }
        var ff = null;
        try {
            ff = new ForceFieldAbility(radius, regen, maxShield, cooldown);
        } catch (eFf4) {
            ff = new ForceFieldAbility(radius, regen, maxShield, cooldown, 6, 0);
        }
        if (ff) {
            try { if (typeof ff.init === "function") ff.init(ut); } catch (eFi) {}
            ut.abilities.add(ff);
        }
    } catch (e) {
        Log.err("[NeoplasmUnits] ForceFieldAbility error on " + ut.name + ": " + e);
    }
}

function addRepairField(ut, amount, reload, range) {
    if (!ut || !ut.abilities) return;
    try {
        for (var i = 0; i < ut.abilities.size; i++) {
            var ab = ut.abilities.get(i);
            if (ab && typeof RepairFieldAbility !== "undefined" && ab instanceof RepairFieldAbility) {
                ab.amount = amount;
                ab.reload = reload;
                ab.range = range;
                return;
            }
        }
        var rf = new RepairFieldAbility(amount, reload, range);
        try { if (typeof rf.init === "function") rf.init(ut); } catch (eRi) {}
        ut.abilities.add(rf);
    } catch (e) {
        Log.err("[NeoplasmUnits] RepairFieldAbility error on " + ut.name + ": " + e);
    }
}

function addUnitSpawner(ut, spawnType, spawnTime, sx, sy) {
    if (!ut || !ut.abilities || !spawnType) return;
    try {
        for (var i = 0; i < ut.abilities.size; i++) {
            var ab = ut.abilities.get(i);
            if (ab && typeof UnitSpawnAbility !== "undefined" && ab instanceof UnitSpawnAbility) {
                ab.unit = spawnType;
                ab.spawnTime = spawnTime;
                ab.spawnX = sx;
                ab.spawnY = sy;
                return;
            }
        }
        var us = new UnitSpawnAbility(spawnType, spawnTime, sx, sy);
        try { if (typeof us.init === "function") us.init(ut); } catch (eUi) {}
        ut.abilities.add(us);
    } catch (e) {
        Log.err("[NeoplasmUnits] UnitSpawnAbility error on " + ut.name + ": " + e);
    }
}

function tuneLiquidExplode(ut, amount) {
    if (!ut || !ut.abilities) return;
    try {
        for (var i = 0; i < ut.abilities.size; i++) {
            var ab = ut.abilities.get(i);
            if (ab && typeof LiquidExplodeAbility !== "undefined" && ab instanceof LiquidExplodeAbility) {
                ab.amount = amount;
            }
        }
    } catch (e) {}
}

function createCrystalLanceWeapon(wx, wy, rotStatus, hitFx) {
    var wp = new Weapon();
    wp.name = "";
    wp.x = wx;
    wp.y = wy;
    wp.mirror = false;
    wp.top = true;
    wp.rotate = true;
    wp.rotateSpeed = 4.5;
    wp.reload = 50;
    wp.inaccuracy = 2.5;
    wp.recoil = 2.5;
    try {
        if (typeof Sounds !== "undefined") {
            if (Sounds.shootLaser) wp.shootSound = Sounds.shootLaser;
            else if (Sounds.shoot) wp.shootSound = Sounds.shoot;
        }
    } catch (eS) {}

    var b = new BasicBulletType();
    b.speed = 8.5;
    b.damage = 110;
    b.width = 9;
    b.height = 22;
    b.lifetime = 38;
    b.pierce = true;
    b.pierceCap = 3;
    b.pierceArmor = true;
    b.buildingDamageMultiplier = 1.25;
    b.frontColor = Color.valueOf("fbc0ff");
    b.backColor = Color.valueOf("8a54a6");
    b.trailColor = Color.valueOf("c370c9");
    b.trailWidth = 2.4;
    b.trailLength = 9;
    if (rotStatus) {
        b.status = rotStatus;
        b.statusDuration = 300;
    }
    if (hitFx) {
        b.hitEffect = hitFx;
        b.despawnEffect = hitFx;
    }

    // CRITICAL: Load bullet & weapon TextureRegions because ClientLoadEvent runs AFTER ContentLoader.load()
    try {
        if (typeof b.load === "function") b.load();
    } catch (eBLoad) {
        Log.err("[NeoplasmUnits] Bullet.load() error: " + eBLoad);
    }
    try {
        if (typeof Core !== "undefined" && Core.atlas) {
            if (!b.frontRegion) b.frontRegion = Core.atlas.find(b.sprite || "bullet");
            if (!b.backRegion) b.backRegion = Core.atlas.find((b.sprite || "bullet") + "-back", b.frontRegion);
        }
    } catch (eBReg) {}

    wp.bullet = b;
    wp.showStatSprite = false;

    try {
        if (typeof wp.load === "function") wp.load();
    } catch (eLoad) {
        Log.err("[NeoplasmUnits] Weapon.load() error: " + eLoad);
    }
    try {
        if (typeof Core !== "undefined" && Core.atlas) {
            var emptyReg = Core.atlas.find("");
            if (!wp.region) wp.region = emptyReg;
            if (!wp.outlineRegion) wp.outlineRegion = emptyReg;
            if (!wp.heatRegion) wp.heatRegion = emptyReg;
            if (!wp.cellRegion) wp.cellRegion = emptyReg;
            if (!wp.flipSprite) wp.flipSprite = false;
        }
    } catch (eReg) {}

    return wp;
}

function buffPalliumT5(refs) {
    var ut = safeUnit("restored-mind-pallium");
    if (!ut) return;

    ensureEnvSafe(ut);
    ut.health = 15500;
    ut.armor = 14;
    ut.speed = 0.82;
    ut.range = 340;
    ut.maxRange = 340;
    ut.targetAir = true;
    ut.targetGround = true;

    addImmunities(ut, ["corroded", "restored-mind-bio-rot"]);

    setOrAddRegen(ut, 0.008);
    addForceField(ut, 74, 2.0, 2000, 420);
    addRepairField(ut, 180, 180, 130);
    if (refs.miteUnit) {
        addUnitSpawner(ut, refs.miteUnit, 720, 0, -24);
    }
    tuneLiquidExplode(ut, 140);

    var rot = refs.rotStatus;
    var splatFx = colonyMod.getSplatEffect();
    var lightFx = (typeof Fx !== "undefined" && Fx.hitBulletColor) ? Fx.hitBulletColor : splatFx;

    try {
        if (ut.weapons) {
            for (var i = 0; i < ut.weapons.size; i++) {
                var wp = ut.weapons.get(i);
                if (!wp || !wp.bullet) continue;
                var b = wp.bullet;

                if (typeof LaserBulletType !== "undefined" && b instanceof LaserBulletType) {
                    wp.reload = 28;
                    b.damage = 195;
                    b.width = 26;
                    b.length = 340;
                    b.lifetime = 28;
                    b.pierceArmor = true;
                    b.buildingDamageMultiplier = 1.35;
                    if (rot) {
                        b.status = rot;
                        b.statusDuration = 360;
                    }
                } else {
                    wp.reload = 42;
                    wp.inaccuracy = 6;
                    try {
                        var sp = new ShootSpread();
                        sp.shots = 3;
                        sp.spread = 9;
                        wp.shoot = sp;
                    } catch (eSp) {}
                    b.damage = 64;
                    b.splashDamage = 58;
                    b.splashDamageRadius = 38;
                    b.speed = 5.0;
                    b.lifetime = 72;
                    b.homingPower = 0.14;
                    b.homingRange = 180;
                    b.buildingDamageMultiplier = 1.3;
                    b.width = 12;
                    b.height = 16;
                    if (rot) {
                        b.status = rot;
                        b.statusDuration = 300;
                    }
                    if (splatFx) {
                        b.hitEffect = splatFx;
                        b.despawnEffect = splatFx;
                    }
                }
            }

            if (ut.weapons.size < 5) {
                var wR = createCrystalLanceWeapon(24, -12, rot, lightFx);
                var wL = createCrystalLanceWeapon(-24, -12, rot, lightFx);
                if (wR && wR.outlineRegion != null) ut.weapons.add(wR);
                if (wL && wL.outlineRegion != null) ut.weapons.add(wL);
            }
        }
    } catch (eW) {
        Log.err("[NeoplasmUnits] Pallium weapon buff error: " + eW);
    }
}

function buffBehemothT5(refs) {
    var ut = safeUnit("restored-mind-neoplasm-behemoth");
    if (!ut) return;

    ensureEnvSafe(ut);
    ut.health = 14000;
    ut.armor = 15;
    ut.speed = 0.56;
    ut.range = 295;
    ut.maxRange = 295;
    ut.legSplashDamage = 85;
    ut.legSplashRange = 30;
    ut.targetAir = true;

    addImmunities(ut, ["corroded", "melting", "restored-mind-bio-rot"]);

    setOrAddRegen(ut, 0.008);
    addForceField(ut, 58, 1.5, 1400, 420);
    tuneLiquidExplode(ut, 130);

    var rot = refs.rotStatus;
    var splatFx = colonyMod.getSplatEffect();

    try {
        if (ut.weapons) {
            for (var i = 0; i < ut.weapons.size; i++) {
                var wp = ut.weapons.get(i);
                if (!wp || !wp.bullet) continue;
                var b = wp.bullet;

                if (typeof ArtilleryBulletType !== "undefined" && b instanceof ArtilleryBulletType) {
                    wp.reload = 62;
                    b.damage = 85;
                    b.splashDamage = 120;
                    b.splashDamageRadius = 52;
                    b.speed = 3.6;
                    b.lifetime = 84;
                    b.width = 16;
                    b.height = 19;
                    b.buildingDamageMultiplier = 1.4;
                    if (rot) {
                        b.status = rot;
                        b.statusDuration = 360;
                    }
                } else {
                    wp.reload = 26;
                    b.damage = 62;
                    b.splashDamage = 52;
                    b.splashDamageRadius = 34;
                    b.speed = 5.0;
                    b.lifetime = 36;
                    b.buildingDamageMultiplier = 1.45;
                    if (rot) {
                        b.status = rot;
                        b.statusDuration = 300;
                    }
                    if (splatFx) {
                        b.hitEffect = splatFx;
                        b.despawnEffect = splatFx;
                    }
                }
            }
        }
    } catch (eW) {
        Log.err("[NeoplasmUnits] Behemoth weapon buff error: " + eW);
    }
}

function hookT5BossAlerts() {
    if (alertHooked) return;
    alertHooked = true;
    try {
        if (typeof UnitCreateEvent === "undefined") return;
        Events.on(UnitCreateEvent, function(e) {
            if (!e || !e.unit || !e.unit.type) return;
            var nm = String(e.unit.type.name || "");
            if (nm === "restored-mind-aegis-sovereign") {
                if (config.alertsEnabled()) {
                    var stx = Math.round(e.unit.x / Vars.tilesize);
                    var sty = Math.round(e.unit.y / Vars.tilesize);
                    var smsg = "[#7be3ff]T5 Aegis Sovereign Flagship launched at (" + stx + ", " + sty + ")![]";
                    try {
                        if (Vars.ui && Vars.ui.announce) Vars.ui.announce(smsg);
                        else if (Vars.ui && Vars.ui.showInfoFade) Vars.ui.showInfoFade(smsg);
                    } catch (eSu) {}
                }
                return;
            }
            if (nm !== "restored-mind-pallium" && nm !== "restored-mind-neoplasm-behemoth") return;
            audioMod.playBossRoar(e.unit.x, e.unit.y);
            if (!config.alertsEnabled()) return;
            var tx = Math.round(e.unit.x / Vars.tilesize);
            var ty = Math.round(e.unit.y / Vars.tilesize);
            var msg = (nm === "restored-mind-pallium")
                ? ("[#fbc0ff]T5 Pallium Overlord hatched at (" + tx + ", " + ty + ")![]")
                : ("[#cd6240]T5 Goliath Behemoth hatched at (" + tx + ", " + ty + ")![]");
            try {
                if (Vars.ui && Vars.ui.announce) Vars.ui.announce(msg);
                else if (Vars.ui && Vars.ui.showInfoFade) Vars.ui.showInfoFade(msg);
            } catch (eUi) {}
        });
    } catch (eEv) {}
}

function applyUnitTierOverhaul() {
    if (applied) return;
    applied = true;

    colonyMod.ensureRefs();
    var refs = colonyMod.refs;

    buffPalliumT5(refs);
    buffBehemothT5(refs);
    // Defensive sprite bind for Cleanser Tank rotating dual-barrel turret across all Mindustry builds
    try {
        var ct = safeUnit("restored-mind-cleanser-tank");
        if (ct && ct.weapons && ct.weapons.size > 0 && typeof Core !== "undefined" && Core.atlas) {
            var w0 = ct.weapons.get(0);
            var reg = Core.atlas.find("restored-mind-cleanser-tank-cannon");
            var oreg = Core.atlas.find("restored-mind-cleanser-tank-cannon-outline", reg);
            if (w0 && reg && reg.found && reg.found()) {
                w0.region = reg;
                if (oreg && oreg.found && oreg.found()) w0.outlineRegion = oreg;
            }
        }
    } catch (eCt) {}
    hookT5BossAlerts();
}


var enragedBossIds = {};
var bossPhaseAccum = 0;

function updateBossPhases() {
    if (!Vars.state || !Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;
    if (Vars.net && Vars.net.client()) return;

    bossPhaseAccum += Time.delta / 60.0;
    if (bossPhaseAccum < 0.75) return;
    bossPhaseAccum = 0;

    var snap = colonyMod.getSnapshot();
    var bosses = snap ? (snap.liveT5Bosses || []) : [];
    var seen = {};
    var refs = colonyMod.refs;

    for (var i = 0; i < bosses.length; i++) {
        var b = bosses[i];
        if (!b || b.dead || !b.type || (typeof b.isValid === "function" && !b.isValid())) continue;
        var bid = String(b.id);
        seen[bid] = true;
        if (enragedBossIds[bid]) continue;
        if (b.maxHealth > 0 && (b.health / b.maxHealth) <= 0.50) {
            enragedBossIds[bid] = true;
            audioMod.playBossRoar(b.x, b.y);
            if (refs.frenzyStatus && b.apply) {
                try { b.apply(refs.frenzyStatus, 720); } catch (eF) {}
            }
            if (typeof b.shield === "number") {
                b.shield = Math.max(b.shield, 900);
            }
            try {
                var aFx = colonyMod.getAdrenalEffect();
                if (aFx) aFx.at(b.x, b.y, Pal.neoplasm1);
            } catch (eFx) {}
            if (config.alertsEnabled()) {
                var bLabel = b.type.localizedName || b.type.name || "Apex Boss";
                var msg = "[#ff6b88]PHASE II — " + bLabel + " enraged at 50% HP! Bio-barrier surging![]";
                try {
                    if (Vars.ui && Vars.ui.announce) Vars.ui.announce(msg);
                    else if (Vars.ui && Vars.ui.showInfoFade) Vars.ui.showInfoFade(msg);
                } catch (eUi) {}
            }
        }
    }

    for (var k in enragedBossIds) {
        if (!Object.prototype.hasOwnProperty.call(enragedBossIds, k)) continue;
        if (!seen[k]) delete enragedBossIds[k];
    }
}

function resetWorld() {
    enragedBossIds = {};
    bossPhaseAccum = 0;
}

module.exports = {
    applyUnitTierOverhaul: applyUnitTierOverhaul,
    updateBossPhases: updateBossPhases,
    resetWorld: resetWorld
};
