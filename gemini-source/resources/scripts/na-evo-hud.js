// Neoplasm: Living Infection + Apex - Diegetic World Boss Ring & Silent Telemetry Sync
// Zero on-screen HUD text boxes, bars, or button strips!
// Keeps Java ColonyState alert sync for headless diagnostics and renders clean diegetic
// world-space HP arcs directly beneath live T5 Bosses (zero screen text).
// Strictly ES5 / Rhino / Android 14+ safe.

var colonyMod = require("na-colony");
var riftMod = require("na-rift-counter");
var trojanMod = require("na-trojan");
var ferroMod = require("na-ferro");

var drawHooked = false;
var intelSyncAccum = 0;

var COL = { ready: false };
function ensureColors() {
    if (COL.ready || typeof Color === "undefined") return;
    try {
        COL.bio = Color.valueOf("fbc0ff");
        COL.bioLow = Color.valueOf("ff6b88");
        COL.ferro = Color.valueOf("5ce1ff");
        COL.ferroLow = Color.valueOf("ffd86c");
        COL.sh = Color.valueOf("ccf8ff");
        COL.bg = Color.valueOf("1c1e26");
        COL.ready = true;
    } catch (e) {}
}

function syncJavaIntelAlerts(snap) {
    if (!snap || !snap.teamList || snap.teamList.length === 0) return;
    var riftInfo = (typeof riftMod.getHudAlertSummary === "function") ? riftMod.getHudAlertSummary() : null;
    var trojInfo = (typeof trojanMod.getRevealedSummary === "function") ? trojanMod.getRevealedSummary() : null;
    var parts = [];
    if (riftInfo && riftInfo.shortText) parts.push(riftInfo.shortText);
    if (trojInfo && trojInfo.shortText) parts.push(trojInfo.shortText);
    var combined = parts.join("  [gray]|[]  ");
    for (var i = 0; i < snap.teamList.length; i++) {
        var col = snap.teamList[i];
        if (!col || !col.team) continue;
        colonyMod.setIntelAlert(col.team, combined);
    }
}

function drawBossArc(u, isFerro, camX, camY, hw, hh) {
    if (!u || u.dead || u.maxHealth <= 0) return;
    if (Math.abs(u.x - camX) > hw || Math.abs(u.y - camY) > hh) return;
    var frac = Math.max(0, Math.min(1, u.health / u.maxHealth));
    var rad = (u.hitSize || 28) * 0.95 + 10;
    var col = isFerro ? (frac <= 0.5 ? COL.ferroLow : COL.ferro) : (frac <= 0.5 ? COL.bioLow : COL.bio);

    Draw.color(COL.bg);
    Draw.alpha(0.55);
    Lines.stroke(3.6);
    Lines.circle(u.x, u.y, rad);

    Draw.color(col);
    Draw.alpha(0.90);
    Lines.stroke(2.4);
    Lines.arc(u.x, u.y, rad, frac);

    if (typeof u.shield === "number" && u.shield > 20) {
        var shFrac = Math.min(1.0, u.shield / Math.max(500, u.maxHealth * 0.25));
        Draw.color(COL.sh);
        Draw.alpha(0.80);
        Lines.stroke(1.5);
        Lines.arc(u.x, u.y, rad + 3.5, shFrac);
    }
}

function drawDiegeticBossRings() {
    if (Vars.headless || !Vars.state || !Vars.state.isPlaying()) return;
    ensureColors();
    if (!COL.ready) return;
    try {
        var cam = Core.camera;
        if (!cam) return;
        var camX = cam.position.x;
        var camY = cam.position.y;
        var hw = cam.width * 0.5 + 90;
        var hh = cam.height * 0.5 + 90;

        var snap = colonyMod.getSnapshot();
        var bosses = snap ? (snap.liveT5Bosses || []) : [];
        var fBoss = (typeof ferroMod.getLiveFerroBoss === "function") ? ferroMod.getLiveFerroBoss(null) : null;
        if (bosses.length === 0 && !fBoss) return;

        Draw.z(Layer.effect);
        for (var i = 0; i < bosses.length; i++) {
            drawBossArc(bosses[i], false, camX, camY, hw, hh);
        }
        if (fBoss) {
            drawBossArc(fBoss, true, camX, camY, hw, hh);
        }
        Lines.stroke(1);
        Draw.reset();
    } catch (eDraw) {}
}

function initEvoHud() {
    if (drawHooked || Vars.headless) return;
    drawHooked = true;
    try {
        if (typeof Trigger !== "undefined" && Trigger.drawOver) {
            Events.run(Trigger.drawOver, run(function() {
                drawDiegeticBossRings();
            }));
        }
    } catch (eHook) {}
}

function updateEvoHud() {
    if (!Vars.state || !Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;

    var dt = Time.delta / 60.0;
    if (dt <= 0) return;

    intelSyncAccum += dt;
    if (intelSyncAccum >= 1.5) {
        intelSyncAccum = 0;
        syncJavaIntelAlerts(colonyMod.getSnapshot());
    }
}

function resetWorld() {
    intelSyncAccum = 0;
}

module.exports = {
    initEvoHud: initEvoHud,
    updateEvoHud: updateEvoHud,
    resetWorld: resetWorld
};
