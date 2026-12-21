// Neoplasm: Living Infection + Apex - Orbital Strike Control & Live T5 Boss / Metastasis HUD (v2.0.1)
// Bulletproof Rhino/Arc UI: left-side Orbital Sterilization controls (visible only when a Beacon is built)
// and top-center T5 Boss HP Bar / Metastasis countdown.
// Strictly ES5 / Rhino / Android 14+ safe.

var colonyMod = require("na-colony");
var metaMod = require("na-metastasis");
var orbitalMod = require("na-orbital");
var riftMod = require("na-rift-counter");
var trojanMod = require("na-trojan");
var ferroMod = require("na-ferro");

var hudBuilt = false;
var refreshAccum = 0;
var intelSyncAccum = 0;
var cachedBossText = "";
var cachedFerroText = "";
var cachedOrbitalBtn = "[#ffad42]ORBITAL 0%[]";
var orbitalReady = false;
var bossBarVisible = false;
var ferroBarVisible = false;

function makeBar(pct, width) {
    var w = width || 8;
    var filled = Math.max(0, Math.min(w, Math.round((pct / 100.0) * w)));
    var s = "";
    for (var i = 0; i < w; i++) {
        s += (i < filled) ? "|" : ".";
    }
    return s;
}

function isOrbitalBarVisible() {
    try {
        if (!Vars.state || !Vars.state.isPlaying() || Vars.state.isEditor()) return false;
        return orbitalMod.hasPlayerBeacon();
    } catch (e) {
        return false;
    }
}

function isBossBarVisible() {
    try {
        if (!Vars.state || !Vars.state.isPlaying() || Vars.state.isEditor()) return false;
        return bossBarVisible && cachedBossText.length > 0;
    } catch (e) {
        return false;
    }
}

function isFerroBarVisible() {
    try {
        if (!Vars.state || !Vars.state.isPlaying() || Vars.state.isEditor()) return false;
        return ferroBarVisible && cachedFerroText.length > 0;
    } catch (e) {
        return false;
    }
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

function refreshHudText() {
    var snap = colonyMod.getSnapshot();

    // 1. Orbital Sterilization Beacon Charge & Arm Status
    var orb = orbitalMod.getBestChargeInfo();
    orbitalReady = (orb.readyCount > 0);
    if (orb.armed) {
        cachedOrbitalBtn = "[#7be3ff]TAP MAP TO STRIKE[]";
    } else if (orb.readyCount > 0) {
        cachedOrbitalBtn = "[#ffad42]ORBITAL STRIKE (" + orb.readyCount + ")[]";
    } else {
        cachedOrbitalBtn = "[lightgray]ORBITAL " + orb.bestPct + "% (" + orb.remSec + "s)[]";
    }

    // 1b. Live Cyan Ferro-Swarm Telemetry Bar (shown whenever a Ferro-Swarm is active!)
    var ferroLine = (typeof ferroMod.getPrimaryFerroHudSummary === "function") ? ferroMod.getPrimaryFerroHudSummary() : null;
    if (ferroLine && ferroLine.length > 0) {
        cachedFerroText = ferroLine;
        ferroBarVisible = true;
    } else {
        cachedFerroText = "";
        ferroBarVisible = false;
    }

    // 2. Live Top-Center T5 Boss Health Bar (Neoplasm Apex Boss OR Ferro-Colossus!) / Metastasis / Rift Alert
    var bosses = snap ? (snap.liveT5Bosses || []) : [];
    var playerTeam = null;
    try { if (Vars.player && Vars.player.team) playerTeam = Vars.player.team(); } catch (eP) {}

    var bestBoss = null;
    var bestHp = -1;
    var enemyBossCount = 0;
    for (var b = 0; b < bosses.length; b++) {
        var u = bosses[b];
        if (!u || u.dead || !u.type) continue;
        if (playerTeam && u.team === playerTeam) continue;
        enemyBossCount++;
        if (u.health > bestHp) {
            bestHp = u.health;
            bestBoss = u;
        }
    }
    var ferroBoss = (typeof ferroMod.getLiveFerroBoss === "function") ? ferroMod.getLiveFerroBoss(playerTeam) : null;
    var isFerroBoss = false;
    if (ferroBoss && (!bestBoss || ferroBoss.health > bestHp)) {
        bestBoss = ferroBoss;
        isFerroBoss = true;
        enemyBossCount++;
    }

    if (bestBoss && bestBoss.maxHealth > 0) {
        var hpPct = Math.max(0, Math.min(100, Math.round((bestBoss.health / bestBoss.maxHealth) * 100)));
        var sh = (typeof bestBoss.shield === "number" && bestBoss.shield > 10) ? Math.round(bestBoss.shield) : 0;
        var bName = bestBoss.type.localizedName || bestBoss.type.name || "Apex Boss";
        var phaseTag = (hpPct <= 50) ? (isFerroBoss ? " [#ffaa3b][OVERDRIVE][]" : " [#ff6b88][ENRAGED][]") : "";
        var extraTag = (enemyBossCount > 1) ? (" [lightgray](+" + (enemyBossCount - 1) + ")[]") : "";
        var titleCol = isFerroBoss ? "#5ce1ff" : "#fbc0ff";
        var barColor = isFerroBoss ? (hpPct <= 50 ? "#ffaa3b" : "#5ce1ff") : (hpPct <= 50 ? "#ff6b88" : "#fbc0ff");
        var shStr = (sh > 0) ? (" [#82e0ff]+" + sh + " SH[]") : "";
        cachedBossText = "[" + titleCol + "]BOSS: " + bName + "[]" + phaseTag + extraTag + "\n" +
            "[" + barColor + "][" + makeBar(hpPct, 18) + "][] [white]" + Math.round(bestBoss.health) + "/" + Math.round(bestBoss.maxHealth) + " (" + hpPct + "%)" + shStr;
        bossBarVisible = true;
    } else {
        var ms = metaMod.getPrimaryMetastasisSummary();
        if (ms) {
            var mParts = [];
            if (ms.vesicles > 0) mParts.push("[#fbc0ff]Escape Vesicles: " + ms.vesicles + "[]");
            if (ms.hasNode) {
                mParts.push("[#ff6b88]Regrowth: [" + makeBar(ms.nodePct, 12) + "] " + ms.nodePct + "% (" + ms.nodeRemSec + "s) at (" + ms.nodeTx + "," + ms.nodeTy + ")[]");
            }
            cachedBossText = "[#ff6b88]METASTASIS ACTIVE — PURGE REMNANTS![]\n" + mParts.join("  |  ");
            bossBarVisible = true;
        } else {
            var riftSum = (typeof riftMod.getHudAlertSummary === "function") ? riftMod.getHudAlertSummary() : null;
            var trojSum = (typeof trojanMod.getRevealedSummary === "function") ? trojanMod.getRevealedSummary() : null;
            if (riftSum && riftSum.urgent && riftSum.bannerText) {
                cachedBossText = riftSum.bannerText;
                bossBarVisible = true;
            } else if (trojSum && trojSum.urgent && trojSum.bannerText) {
                cachedBossText = trojSum.bannerText;
                bossBarVisible = true;
            } else {
                bossBarVisible = false;
                cachedBossText = "";
            }
        }
    }
}

function buildEvoHud() {
    if (hudBuilt || Vars.headless) return;
    if (!Vars.ui || !Vars.ui.hudGroup) return;
    hudBuilt = true;

    try {
        // 1. Left-side Orbital Sterilization Strike Control (shown only when player owns a Beacon)
        Vars.ui.hudGroup.fill(cons(function(root) {
            root.name = "neoplasm-orbital-control";
            root.top().left();
            root.visibility = boolp(isOrbitalBarVisible);

            var colCell = root.table(cons(function(owrap) {
                owrap.left();
                var fireCell = owrap.button("ORBITAL", run(function() {
                    orbitalMod.toggleArmTargeting();
                    refreshHudText();
                }));
                fireCell.left().height(34).minWidth(152);
                var fBtn = fireCell.get();
                if (fBtn && typeof fBtn.getLabel === "function") {
                    var flbl = fBtn.getLabel();
                    if (flbl && typeof flbl.update === "function") {
                        flbl.update(run(function() {
                            if (flbl.setText) flbl.setText(cachedOrbitalBtn);
                        }));
                    }
                }
                var autoCell = owrap.button("[#7be3ff]AUTO[]", run(function() {
                    orbitalMod.fireAutoStrike();
                    refreshHudText();
                }));
                autoCell.left().height(34).minWidth(58).padLeft(3);
                var aBtn = autoCell.get();
                if (aBtn) {
                    aBtn.visibility = boolp(function() {
                        return orbitalReady && isOrbitalBarVisible();
                    });
                }
            }));
            colCell.padTop(296).padLeft(6);
        }));

        // 2. Top-Center Live T5 Boss Health Bar / Metastasis / Rift & Trojan Alert Banner
        Vars.ui.hudGroup.fill(cons(function(broot) {
            broot.name = "neoplasm-boss-hp-bar";
            broot.top();
            broot.visibility = boolp(isBossBarVisible);

            var bCell = broot.table(Styles.black6, cons(function(bpanel) {
                bpanel.label(prov(function() {
                    return cachedBossText;
                })).pad(6);
            }));
            bCell.padTop(64);
        }));

        // 3. Bottom-Center Live Cyan Ferro-Swarm Telemetry Bar (visible only when Ferro-Swarm is active!)
        Vars.ui.hudGroup.fill(cons(function(froot) {
            froot.name = "ferro-swarm-telemetry-bar";
            froot.bottom();
            froot.visibility = boolp(isFerroBarVisible);

            var fCell = froot.table(Styles.black6, cons(function(fpanel) {
                fpanel.label(prov(function() {
                    return cachedFerroText;
                })).pad(5);
            }));
            fCell.padBottom(8);
        }));
    } catch (e) {
        Log.err("[NeoplasmEvoHud] HUD build error: " + e);
    }
}

function initEvoHud() {
    try {
        if (typeof Core !== "undefined" && Core.app && typeof Core.app.post === "function") {
            Core.app.post(run(function() {
                buildEvoHud();
            }));
            return;
        }
    } catch (e) {}
    buildEvoHud();
}

function updateEvoHud() {
    if (!Vars.state || !Vars.state.isPlaying() || Vars.state.isEditor()) return;

    var dt = Time.delta / 60.0;

    // Sync Rift/Trojan/Antigen intel badges into Java ColonyState on host (works headless + multiplayer!)
    if (!(Vars.net && Vars.net.client())) {
        intelSyncAccum += dt;
        if (intelSyncAccum >= 0.85) {
            intelSyncAccum = 0;
            try { syncJavaIntelAlerts(colonyMod.getSnapshot()); } catch (eSync) {}
        }
    }

    if (!hudBuilt || Vars.headless) return;
    refreshAccum += dt;
    if (refreshAccum < 0.65) return;
    refreshAccum = 0;

    try {
        refreshHudText();
    } catch (e) {}
}

function resetWorld() {
    refreshAccum = 0;
    intelSyncAccum = 0;
    cachedBossText = "";
    cachedFerroText = "";
    cachedOrbitalBtn = "[#ffad42]ORBITAL 0%[]";
    orbitalReady = false;
    bossBarVisible = false;
    ferroBarVisible = false;
}

module.exports = {
    initEvoHud: initEvoHud,
    updateEvoHud: updateEvoHud,
    resetWorld: resetWorld
};
