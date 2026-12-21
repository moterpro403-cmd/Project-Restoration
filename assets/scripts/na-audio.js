// Neoplasm: Living Infection + Apex - Custom Ogg Vorbis Audio Engine (v1.19.0)
// Loads bespoke Ogg Vorbis sounds via Vars.tree.loadSound() and binds them to
// Containment turrets, Quarantine Vanguard units, Orbital Drop Sirens, Boss Hatches & Pylons.
// Strictly ES5/Rhino/Android 14+ safe.

var loaded = false;
var sDropSiren = null;
var sBossRoar = null;
var sHeliosFire = null;
var sArcZap = null;
var sCryoLaunch = null;
var sPylonPulse = null;
var sOrbitalCharge = null;
var sOrbitalStrike = null;

var lastSirenTime = -9999;
var lastRoarTime = -9999;
var lastPylonTime = -9999;
var lastOrbChargeTime = -9999;
var lastOrbStrikeTime = -9999;
var lastStageCueTime = -9999;
var lastArcZapTime = -9999;

function loadSoundSafe(name) {
    try {
        if (Vars.tree && typeof Vars.tree.loadSound === "function") {
            var s = Vars.tree.loadSound(name);
            if (s) return s;
        }
    } catch (e) {}
    return null;
}

function bindBlockSound(blockName, snd) {
    if (!snd) return;
    try {
        var b = Vars.content.block(blockName);
        if (b && typeof b.shootSound !== "undefined") {
            b.shootSound = snd;
        }
    } catch (e) {}
}

function bindUnitWeaponSound(unitName, weaponIdx, snd) {
    if (!snd) return;
    try {
        var u = Vars.content.unit(unitName);
        if (u && u.weapons && weaponIdx < u.weapons.size) {
            var wp = u.weapons.get(weaponIdx);
            if (wp) wp.shootSound = snd;
        }
    } catch (e) {}
}

function initAudio() {
    if (loaded) return;
    loaded = true;

    sDropSiren  = loadSoundSafe("drop-siren");
    sBossRoar   = loadSoundSafe("boss-roar");
    sHeliosFire = loadSoundSafe("helios-fire");
    sArcZap     = loadSoundSafe("arc-zap");
    sCryoLaunch = loadSoundSafe("cryo-launch");
    sPylonPulse = loadSoundSafe("pylon-pulse");
    sOrbitalCharge = loadSoundSafe("orbital-charge");
    sOrbitalStrike = loadSoundSafe("orbital-strike");

    bindBlockSound("restored-mind-plasma-incinerator", sHeliosFire);
    bindBlockSound("restored-mind-thermal-lance", sHeliosFire);
    bindBlockSound("restored-mind-arc-sterilizer", sArcZap);
    bindBlockSound("restored-mind-cryo-mortar", sCryoLaunch);
    bindBlockSound("restored-mind-ferro-tesla-pylon", sArcZap);
    bindBlockSound("restored-mind-ferro-ion-cannon", sOrbitalStrike);

    bindUnitWeaponSound("restored-mind-sterilizer-drone", 0, sArcZap);
    bindUnitWeaponSound("restored-mind-cleanser-tank", 0, sHeliosFire);
    bindUnitWeaponSound("restored-mind-ashgate-purifier", 0, sHeliosFire);
    bindUnitWeaponSound("restored-mind-ashgate-purifier", 1, sCryoLaunch);
    bindUnitWeaponSound("restored-mind-aegis-sovereign", 0, sHeliosFire);
    bindUnitWeaponSound("restored-mind-aegis-sovereign", 1, sCryoLaunch);
    bindUnitWeaponSound("restored-mind-aegis-sovereign", 2, sArcZap);
    bindUnitWeaponSound("restored-mind-ferro-volt", 0, sArcZap);
    bindUnitWeaponSound("restored-mind-ferro-hacker", 0, sArcZap);
}

function playSoundGlobal(snd, vol, pitch) {
    if (!snd || Vars.headless) return;
    try {
        if (typeof snd.play === "function") {
            snd.play(vol || 0.85, pitch || 1.0, 0);
        }
    } catch (e) {
        try { snd.play(vol || 0.85); } catch (e2) {}
    }
}

function playSoundAt(snd, x, y, vol, pitch) {
    if (!snd || Vars.headless) return;
    try {
        if (typeof snd.at === "function") {
            snd.at(x, y, pitch || 1.0, vol || 0.85);
            return;
        }
    } catch (e) {}
    playSoundGlobal(snd, vol, pitch);
}

function jitterPitch(base, spread) {
    return base + (Math.random() * 2 - 1) * spread;
}

function playDropSiren(x, y) {
    if (!sDropSiren) return;
    if (Time.time - lastSirenTime < 180) return;
    lastSirenTime = Time.time;
    playSoundGlobal(sDropSiren, 0.80, jitterPitch(1.0, 0.04));
}

function playBossRoar(x, y) {
    if (!sBossRoar) return;
    if (Time.time - lastRoarTime < 240) return;
    lastRoarTime = Time.time;
    playSoundGlobal(sBossRoar, 0.90, jitterPitch(0.96, 0.04));
}

function playPylonPulse(x, y) {
    if (!sPylonPulse) return;
    if (Time.time - lastPylonTime < 90) return;
    lastPylonTime = Time.time;
    playSoundAt(sPylonPulse, x, y, 0.55, jitterPitch(1.02, 0.05));
}

function playArcZap(x, y) {
    if (!sArcZap) return;
    if (Time.time - lastArcZapTime < 45) return;
    lastArcZapTime = Time.time;
    playSoundAt(sArcZap, x, y, 0.60, jitterPitch(1.04, 0.06));
}

function playOrbitalCharge(x, y) {
    if (!sOrbitalCharge) return;
    if (Time.time - lastOrbChargeTime < 120) return;
    lastOrbChargeTime = Time.time;
    playSoundGlobal(sOrbitalCharge, 0.88, jitterPitch(1.0, 0.03));
}

function playOrbitalStrike(x, y) {
    if (!sOrbitalStrike) return;
    if (Time.time - lastOrbStrikeTime < 120) return;
    lastOrbStrikeTime = Time.time;
    playSoundGlobal(sOrbitalStrike, 0.95, jitterPitch(1.0, 0.03));
}

function playStageUp(stage) {
    if (Time.time - lastStageCueTime < 240) return;
    lastStageCueTime = Time.time;
    var snd = (stage >= 4) ? (sBossRoar || sDropSiren) : (sDropSiren || sPylonPulse);
    if (!snd) return;
    var pitch = (stage >= 4) ? 0.90 : (stage === 3 ? 0.96 : 1.06);
    playSoundGlobal(snd, stage >= 4 ? 0.85 : 0.65, pitch);
}

function resetWorld() {
    lastSirenTime = -9999;
    lastRoarTime = -9999;
    lastPylonTime = -9999;
    lastOrbChargeTime = -9999;
    lastOrbStrikeTime = -9999;
    lastStageCueTime = -9999;
    lastArcZapTime = -9999;
}

module.exports = {
    initAudio: initAudio,
    playDropSiren: playDropSiren,
    playBossRoar: playBossRoar,
    playPylonPulse: playPylonPulse,
    playArcZap: playArcZap,
    playOrbitalCharge: playOrbitalCharge,
    playOrbitalStrike: playOrbitalStrike,
    playStageUp: playStageUp,
    resetWorld: resetWorld
};
