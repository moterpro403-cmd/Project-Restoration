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

    bindUnitWeaponSound("restored-mind-sterilizer-drone", 0, sArcZap);
    bindUnitWeaponSound("restored-mind-cleanser-tank", 0, sHeliosFire);
    bindUnitWeaponSound("restored-mind-ashgate-purifier", 0, sHeliosFire);
    bindUnitWeaponSound("restored-mind-ashgate-purifier", 1, sCryoLaunch);
    bindUnitWeaponSound("restored-mind-aegis-sovereign", 0, sHeliosFire);
    bindUnitWeaponSound("restored-mind-aegis-sovereign", 1, sCryoLaunch);
    bindUnitWeaponSound("restored-mind-aegis-sovereign", 2, sArcZap);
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

function playDropSiren(x, y) {
    if (!sDropSiren) return;
    if (Time.time - lastSirenTime < 180) return;
    lastSirenTime = Time.time;
    playSoundGlobal(sDropSiren, 0.80, 1.0);
}

function playBossRoar(x, y) {
    if (!sBossRoar) return;
    if (Time.time - lastRoarTime < 240) return;
    lastRoarTime = Time.time;
    playSoundGlobal(sBossRoar, 0.90, 0.96);
}

function playPylonPulse(x, y) {
    if (!sPylonPulse) return;
    if (Time.time - lastPylonTime < 90) return;
    lastPylonTime = Time.time;
    playSoundAt(sPylonPulse, x, y, 0.55, 1.02);
}

function playOrbitalCharge(x, y) {
    if (!sOrbitalCharge) return;
    playSoundGlobal(sOrbitalCharge, 0.88, 1.0);
}

function playOrbitalStrike(x, y) {
    if (!sOrbitalStrike) return;
    playSoundGlobal(sOrbitalStrike, 0.95, 1.0);
}

function resetWorld() {
    lastSirenTime = -9999;
    lastRoarTime = -9999;
    lastPylonTime = -9999;
}

module.exports = {
    initAudio: initAudio,
    playDropSiren: playDropSiren,
    playBossRoar: playBossRoar,
    playPylonPulse: playPylonPulse,
    playOrbitalCharge: playOrbitalCharge,
    playOrbitalStrike: playOrbitalStrike,
    resetWorld: resetWorld
};
