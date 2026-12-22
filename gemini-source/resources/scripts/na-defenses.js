// Neoplasm: Living Infection + Apex - Active Living Defenses (v2.0.3)
// Powers Bio-Aegis Gland reactive plasma/projectile shield domes:
// - Reuses a single module-level cons() bullet interceptor (zero 16Hz Rhino proxy churn)
// - Pre-caches thermal-break status references (zero per-bullet String allocations)
// - Camera-culled rendering for hex shields & absorption flashes
// Strictly ES5 / Rhino / Android 14+ safe.

var colonyMod = require("na-colony");
var evoMod = require("na-evolution");

var SHIELD_RADIUS = 112;   // 14 tiles
var SHIELD_MAX = 1050;
var SHIELD_REGEN = 18;     // HP/s (scales with Stage 3/4, Fortress trait & Adrenal Surge)
var SHIELD_COOLDOWN = 14;  // seconds when shattered

var shieldStates = {};     // buildId -> { hp, maxHp, brokenTimer, hitAlpha, x, y, team, stage }
var shieldFlashes = [];    // { x, y, radius, alpha, thermal }
var activeGlandStates = []; // reused scratch array (zero per-frame wrapper object churn)
var tickAccum = 0;

var thermalBreakCached = false;
var stThermalSterile = null;
var stBurning = null;
var stMelting = null;
var stFreezing = null;

var curShieldSt = null;
var curShieldGx = 0;
var curShieldGy = 0;
var curShieldTeam = null;
var curShieldR2 = SHIELD_RADIUS * SHIELD_RADIUS;
var cachedShieldBulletCons = null;

function ensureThermalBreakRefs() {
    if (thermalBreakCached) return;
    thermalBreakCached = true;
    try { stThermalSterile = Vars.content.statusEffect("restored-mind-thermal-sterilized"); } catch (e1) {}
    try { stBurning = Vars.content.statusEffect("burning"); } catch (e2) {}
    try { stMelting = Vars.content.statusEffect("melting"); } catch (e3) {}
    try { stFreezing = Vars.content.statusEffect("freezing"); } catch (e4) {}
}

function triggerShatterBioPulse(gx, gy, team) {
    try {
        var popFx = colonyMod.getAdrenalEffect();
        if (popFx) popFx.at(gx, gy, Pal.neoplasm1);
        if (shieldFlashes.length < 24) {
            shieldFlashes.push({ x: gx, y: gy, radius: 22, alpha: 1.0, thermal: false });
        }
        var rotSt = colonyMod.refs && colonyMod.refs.rotStatus;
        if (rotSt && typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function") {
            Units.nearbyEnemies(team, gx - SHIELD_RADIUS, gy - SHIELD_RADIUS, SHIELD_RADIUS * 2, SHIELD_RADIUS * 2, cons(function(eu) {
                if (!eu || eu.dead) return;
                var dx = eu.x - gx;
                var dy = eu.y - gy;
                if (dx * dx + dy * dy <= SHIELD_RADIUS * SHIELD_RADIUS && eu.apply) {
                    eu.apply(rotSt, 150);
                }
            }));
        }
    } catch (ePulse) {}
}

function getShieldBulletCons() {
    if (cachedShieldBulletCons) return cachedShieldBulletCons;
    cachedShieldBulletCons = cons(function(bul) {
        var st2 = curShieldSt;
        if (!bul || !bul.type || !st2 || st2.brokenTimer > 0 || st2.hp <= 0) return;
        if (bul.team === curShieldTeam) return;
        if (bul.type.absorbable === false) return;

        var dx = bul.x - curShieldGx;
        var dy = bul.y - curShieldGy;
        if (dx * dx + dy * dy > curShieldR2) return;

        var dmg = (typeof bul.damage === "number" && bul.damage > 0) ? bul.damage : 15;
        if (bul.type.splashDamage && bul.type.splashDamage > 0) {
            dmg += bul.type.splashDamage * 0.35;
        }
        var isThermalBreak = false;
        var bSt = bul.type.status;
        if (bSt && (bSt === stThermalSterile || bSt === stBurning || bSt === stMelting || bSt === stFreezing)) {
            dmg *= 1.8;
            isThermalBreak = true;
        }

        try {
            if (typeof bul.absorb === "function") bul.absorb();
            else bul.remove();
        } catch (eAbs) {
            return;
        }

        st2.hp -= dmg;
        st2.hitAlpha = 1.0;

        if (shieldFlashes.length < 20) {
            shieldFlashes.push({
                x: bul.x,
                y: bul.y,
                radius: isThermalBreak ? 7 : 4,
                alpha: 0.90,
                thermal: isThermalBreak
            });
        }

        if (st2.hp <= 0) {
            st2.hp = 0;
            st2.brokenTimer = SHIELD_COOLDOWN;
            triggerShatterBioPulse(curShieldGx, curShieldGy, curShieldTeam);
        }
    });
    return cachedShieldBulletCons;
}

function computeGlandMaxHp(col) {
    var stg = col ? (col.stage || 1) : 1;
    var base = (stg >= 4) ? 1500 : (stg >= 3 ? 1150 : SHIELD_MAX);
    var fortT = (col && col.team) ? evoMod.getTraitTier(col.team, "fortress") : 0;
    return Math.round(base * (1.0 + fortT * 0.15));
}

function computeGlandRegen(col, gb) {
    var stg = col ? (col.stage || 1) : 1;
    var regen = (stg >= 4) ? 28 : (stg >= 3 ? 21 : SHIELD_REGEN);
    if (col && col.adrenal) regen *= 1.4;
    try {
        if (gb && typeof gb.elementalSlowTimer === "number" && gb.elementalSlowTimer > 0) {
            regen *= 0.5;
        }
    } catch (eSlow) {}
    return regen;
}

function updateDefenses() {
    if (!Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;

    var dtSec = Time.delta / 60.0;
    if (dtSec <= 0) return;

    for (var fi = shieldFlashes.length - 1; fi >= 0; fi--) {
        var fl = shieldFlashes[fi];
        fl.radius += dtSec * 88;
        fl.alpha -= dtSec * 3.4;
        if (fl.alpha <= 0) shieldFlashes.splice(fi, 1);
    }

    var snap = colonyMod.getSnapshot();
    if (!snap || snap.teamList.length === 0) {
        shieldStates = {};
        return;
    }

    var seenIds = {};
    activeGlandStates.length = 0;

    for (var ti = 0; ti < snap.teamList.length; ti++) {
        var col = snap.teamList[ti];
        var teamMaxHp = computeGlandMaxHp(col);
        for (var ci = 0; ci < col.components.length; ci++) {
            var glands = col.components[ci].aegisGlands;
            if (!glands || glands.length === 0) continue;
            for (var gi = 0; gi < glands.length; gi++) {
                var gb = glands[gi];
                if (!gb || gb.dead) continue;
                var bid = gb.id;
                seenIds[bid] = true;

                var st = shieldStates[bid];
                if (!st) {
                    st = {
                        hp: teamMaxHp * 0.7,
                        maxHp: teamMaxHp,
                        brokenTimer: 0,
                        hitAlpha: 0,
                        x: gb.x,
                        y: gb.y,
                        team: gb.team,
                        stage: col.stage || 1
                    };
                    shieldStates[bid] = st;
                } else {
                    st.maxHp = teamMaxHp;
                    st.stage = col.stage || 1;
                    st.x = gb.x;
                    st.y = gb.y;
                    st.team = gb.team;
                }

                if (st.hitAlpha > 0) st.hitAlpha = Math.max(0, st.hitAlpha - dtSec * 2.8);

                if (st.brokenTimer > 0) {
                    st.brokenTimer -= dtSec;
                    if (st.brokenTimer <= 0) {
                        st.brokenTimer = 0;
                        st.hp = st.maxHp * 0.45;
                    }
                } else {
                    var regenRate = computeGlandRegen(col, gb);
                    if (st.hp < st.maxHp) {
                        st.hp = Math.min(st.maxHp, st.hp + regenRate * dtSec);
                    } else if (st.hp > st.maxHp) {
                        st.hp = st.maxHp;
                    }
                    activeGlandStates.push(st);
                }
            }
        }
    }

    for (var k in shieldStates) {
        if (!Object.prototype.hasOwnProperty.call(shieldStates, k)) continue;
        if (!seenIds[k]) delete shieldStates[k];
    }

    if ((Vars.net && Vars.net.client()) || activeGlandStates.length === 0) return;

    tickAccum += dtSec;
    if (tickAccum < 0.06) return;
    tickAccum = 0;

    if (!Groups || !Groups.bullet || typeof Groups.bullet.intersect !== "function") return;
    ensureThermalBreakRefs();

    var r = SHIELD_RADIUS;
    curShieldR2 = r * r;
    var bCons = getShieldBulletCons();

    for (var i = 0; i < activeGlandStates.length; i++) {
        var st2 = activeGlandStates[i];
        if (st2.brokenTimer > 0 || st2.hp <= 0) continue;

        curShieldSt = st2;
        curShieldGx = st2.x;
        curShieldGy = st2.y;
        curShieldTeam = st2.team;

        try {
            Groups.bullet.intersect(curShieldGx - r, curShieldGy - r, r * 2, r * 2, bCons);
        } catch (eInt) {
            // Safe guard
        }
    }
    curShieldSt = null;
    curShieldTeam = null;
}

function drawDefenseEffects() {
    if (!Vars.state.isPlaying()) return;
    try {
        var hasAny = false;
        for (var k in shieldStates) {
            if (Object.prototype.hasOwnProperty.call(shieldStates, k)) {
                hasAny = true;
                break;
            }
        }
        if (!hasAny && shieldFlashes.length === 0) return;

        var cam = Core.camera;
        if (!cam) return;
        var camX = cam.position.x;
        var camY = cam.position.y;
        var halfW = cam.width * 0.5 + SHIELD_RADIUS + 16;
        var halfH = cam.height * 0.5 + SHIELD_RADIUS + 16;
        var flashW = cam.width * 0.5 + 32;
        var flashH = cam.height * 0.5 + 32;

        Draw.z(Layer.effect);
        var pulse = 1.0 + Math.sin(Time.time / 18.0) * 0.02;
        var rad = SHIELD_RADIUS * pulse;

        for (var id in shieldStates) {
            if (!Object.prototype.hasOwnProperty.call(shieldStates, id)) continue;
            var st = shieldStates[id];
            if (!st || st.brokenTimer > 0 || st.hp <= 0) continue;
            if (Math.abs(st.x - camX) > halfW || Math.abs(st.y - camY) > halfH) continue;

            var frac = Math.max(0.15, st.hp / (st.maxHp || SHIELD_MAX));

            Draw.color(st.stage >= 4 ? Pal.neoplasm2 : Pal.neoplasm1);
            Draw.alpha(0.08 + st.hitAlpha * 0.14);
            Fill.poly(st.x, st.y, 6, rad, 30);

            Draw.color(st.hitAlpha > 0.25 ? Pal.neoplasm2 : Pal.neoplasm1);
            Draw.alpha(0.32 + frac * 0.32 + st.hitAlpha * 0.28);
            Lines.stroke((st.stage >= 4 ? 2.1 : 1.6) + st.hitAlpha * 1.4);
            Lines.poly(st.x, st.y, 6, rad, 30);
        }

        for (var fi = 0; fi < shieldFlashes.length; fi++) {
            var fl = shieldFlashes[fi];
            if (Math.abs(fl.x - camX) > flashW || Math.abs(fl.y - camY) > flashH) continue;
            Draw.color(fl.thermal ? Pal.accent : Pal.neoplasm1);
            Draw.alpha(fl.alpha * 0.82);
            Lines.stroke(1.8 * fl.alpha + 0.4);
            Lines.circle(fl.x, fl.y, fl.radius);
        }

        Lines.stroke(1);
        Draw.reset();
    } catch (e) {
        // Never crash render loop
    }
}

function resetWorld() {
    shieldStates = {};
    shieldFlashes = [];
    activeGlandStates.length = 0;
    tickAccum = 0;
    curShieldSt = null;
    curShieldTeam = null;
}

module.exports = {
    updateDefenses: updateDefenses,
    drawDefenseEffects: drawDefenseEffects,
    resetWorld: resetWorld
};
