// Neoplasm: Living Infection + Apex - Metastasis & Decentralized Survival Engine (v1.18.0)
// Industrial cancer fights back against excision:
// 1. Multi-Heart Trauma Memory: losing any Cardius Heart hardens Fortress/Containment evolution,
//    triggers trauma frenzy, tightens Home Garrison, and pre-seeds a backup vent runner.
// 2. Last-Breath Metastasis: when the final Cardius Heart falls, the hive ejects shielded
//    Escape Vesicles racing for remote open steam vents AND begins a visible Cardius Metamorphosis
//    on a surviving Synapse / Nerve Beacon / Bio-Aegis / Drop Husk / Infested Neoplasia Reactor.
// 3. Fair Campaign Scaling: Sector 1 has no regrowth; Sectors 2-3 allow 1 metastatic last stand;
//    Sectors 4-6 allow up to 2; Custom / Sandbox / Multiplayer / Hive are unrestricted!
// Strictly ES5 / Rhino / Android 14+ safe.

var config = require("na-config");
var colonyMod = require("na-colony");
var campaignMod = require("na-campaign");
var droppodsMod = require("na-droppods");
var evoMod = require("na-evolution");
var audioMod = require("na-audio");

var PKT_META_SYNC = "rm-meta-sync";
var hooked = false;
var metaNetHooked = false;
var updateAccum = 0;
var metaSyncAccum = 0;
var hadMetaSync = false;
var prevHeartsByTeam = {};
var heartLossesByTeam = {};
var metastasisCyclesByTeam = {};
var activeMetaByTeam = {}; // tid -> { team, active, startedAt, expireAt, vesicles: [], node, nodeX, nodeY, progress, durationSec, stage }
var backupVesicles = [];   // [{ team, ev, expireAt }] tracked multi-heart trauma backup vent runners
var lastHeartPosByTeam = {}; // tid -> { x, y, stage }
var alertRings = [];
var clientMetaSummary = null;
var clientMetaMarkers = [];
var tmpVec = null;

function ensureTmpVec() {
    if (!tmpVec) tmpVec = new Vec2();
    return tmpVec;
}

function getMaxCyclesForCurrentMode() {
    if (!campaignMod.isCampaignPacingActive()) return 999; // Unrestricted in Custom / Sandbox / Hive!
    var prof = campaignMod.getSectorProfile();
    if (!prof) return 1;
    if (prof.id === "canyon") return 0; // Sector 1 stays beginner-friendly
    if (prof.id === "atolls" || prof.id === "subzero" || prof.id === "caldera") return 1;
    return 2; // Vascular Rift, Biomass Trench, Fall of Ashgate
}

function showMetaAlert(msg) {
    if (!config.alertsEnabled()) return;
    try {
        if (Vars.ui && Vars.ui.announce) {
            Vars.ui.announce(msg);
            return;
        }
    } catch (e1) {}
    try {
        if (Vars.ui && Vars.ui.showInfoFade) Vars.ui.showInfoFade(msg);
    } catch (e2) {}
}

function isHeartFootprintClear(cx, cy, team) {
    var w = Vars.world.width();
    var h = Vars.world.height();
    if (cx < 3 || cy < 3 || cx >= w - 3 || cy >= h - 3) return false;
    var refs = colonyMod.refs;
    for (var dy = -1; dy <= 1; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
            var tx = cx + dx;
            var ty = cy + dy;
            if (colonyMod.isTileCauterized(tx, ty)) return false;
            var t = Vars.world.tile(tx, ty);
            if (!t) return false;
            var fl = t.floor();
            if (!fl) return false;
            if (fl.isDeep && fl.isDeep()) return false;
            if (typeof fl.damageTaken === "number" && fl.damageTaken > 0) return false;
            if (t.build != null && !t.build.dead) {
                if (t.build.team !== team) return false;
                if (t.build.block === refs.heartBlock) return false;
                try {
                    var bnm = String(t.build.block.name || "");
                    if (bnm.indexOf("core-") === 0) return false;
                } catch (eN) {}
            } else if (t.solid()) {
                return false;
            }
        }
    }
    return true;
}

function seedCardiusHeartAt(cx, cy, team, hpFrac) {
    var refs = colonyMod.refs;
    if (!refs.heartBlock) return false;
    if (!isHeartFootprintClear(cx, cy, team)) return false;

    var center = Vars.world.tile(cx, cy);
    if (!center) return false;

    try {
        // Clear any friendly cords/small organs inside the 3x3 footprint cleanly
        for (var dy = -1; dy <= 1; dy++) {
            for (var dx = -1; dx <= 1; dx++) {
                var nt = Vars.world.tile(cx + dx, cy + dy);
                if (nt && nt.build && !nt.build.dead && nt.build.team === team) {
                    if (nt.build.tile) colonyMod.removeTileNet(nt.build.tile);
                }
            }
        }
        colonyMod.setTileNet(center, refs.heartBlock, team, 0);
        if (center.build && !center.build.dead) {
            center.build.health = Math.max(250, center.build.maxHealth * (hpFrac || 0.60));
        }
        // Grow an immediate protective ring of Caustic Cords around open perimeter tiles
        if (refs.cordBlock) {
            var ring = [[-2, 0], [2, 0], [0, -2], [0, 2], [-2, -1], [2, 1], [-1, 2], [1, -2]];
            for (var r = 0; r < ring.length; r++) {
                var rt = Vars.world.tile(cx + ring[r][0], cy + ring[r][1]);
                if (!rt || rt.solid() || rt.build != null) continue;
                var rfl = rt.floor();
                if (!rfl || (rfl.isDeep && rfl.isDeep()) || (typeof rfl.damageTaken === "number" && rfl.damageTaken > 0)) continue;
                if (colonyMod.isTileCauterized(rt.x, rt.y)) continue;
                try { colonyMod.setTileNet(rt, refs.cordBlock, team, 0); } catch (eC) {}
            }
        }
        var wx = cx * Vars.tilesize;
        var wy = cy * Vars.tilesize;
        var aFx = colonyMod.getAdrenalEffect();
        if (aFx) aFx.at(wx, wy, Pal.neoplasm1);
        audioMod.playBossRoar(wx, wy);
        colonyMod.forceRefresh();
        return true;
    } catch (eSeed) {
        Log.err("[NeoplasmMetastasis] Heart regrowth error: " + eSeed);
        return false;
    }
}

function findBestEscapeVent(fromX, fromY, team, usedVentMap) {
    var vents = droppodsMod.getCachedVents();
    if (!vents || vents.length === 0) return null;

    var enemyCore = null;
    try {
        if (Vars.teams && Vars.teams.closestEnemyCore) {
            enemyCore = Vars.teams.closestEnemyCore(fromX, fromY, team);
        }
    } catch (eEc) {}

    var best = null;
    var bestScore = -999999;

    for (var i = 0; i < vents.length; i++) {
        var v = vents[i];
        var vKey = v.x + "," + v.y;
        if (usedVentMap && usedVentMap[vKey]) continue;
        var st = droppodsMod.classifyVentState(v.x, v.y, team);
        if (st !== "open") continue;
        if (!isHeartFootprintClear(v.x, v.y, team)) continue;

        var vwx = v.x * Vars.tilesize;
        var vwy = v.y * Vars.tilesize;
        var dFrom = Math.sqrt(((vwx - fromX) * (vwx - fromX)) + ((vwy - fromY) * (vwy - fromY)));
        // Prefer vents far enough to escape the player's assault, yet reachable
        var score = Math.min(900, dFrom * 0.75);
        if (enemyCore) {
            var dEn = Math.sqrt(((vwx - enemyCore.x) * (vwx - enemyCore.x)) + ((vwy - enemyCore.y) * (vwy - enemyCore.y)));
            if (dEn < 220) score -= 500;
            else score += Math.min(450, dEn * 0.45);
        }
        score += Math.random() * 60;
        if (score > bestScore) {
            bestScore = score;
            best = { vx: v.x, vy: v.y, wx: vwx, wy: vwy };
        }
    }
    return best;
}

function spawnEscapeVesicle(team, sx, sy, targetVent, idx) {
    var refs = colonyMod.refs;
    if (!refs.vesicleUnit) return null;
    try {
        var ang = (idx * 2.1) + Math.random() * 0.6;
        var wx = sx + Math.cos(ang) * 18;
        var wy = sy + Math.sin(ang) * 18;
        var u = refs.vesicleUnit.spawn(team, wx, wy);
        if (!u) return null;
        if (typeof u.shield === "number") u.shield = Math.max(u.shield, 360);
        if (refs.frenzyStatus && u.apply) {
            try { u.apply(refs.frenzyStatus, 1800); } catch (eF) {}
        }
        var hFx = colonyMod.getHatchEffect();
        if (hFx) hFx.at(u.x, u.y);
        return {
            unit: u,
            vx: targetVent.vx,
            vy: targetVent.vy,
            wx: targetVent.wx,
            wy: targetVent.wy,
            stuckTicks: 0,
            lastX: u.x,
            lastY: u.y,
            jukeSign: (idx & 1) ? 1 : -1
        };
    } catch (eSp) {
        return null;
    }
}

function findBestMetamorphosisNode(col, team) {
    if (!col || !col.components || col.components.length === 0) return null;

    var best = null;
    var bestPrio = -1;
    var neoReactBlk = null;
    try { neoReactBlk = Vars.content.block("restored-mind-infested-neoplasia-reactor"); } catch (eR) {}

    function consider(b, prio) {
        if (!b || b.dead || !b.tile || b.team !== team) return;
        if (!isHeartFootprintClear(b.tile.x, b.tile.y, team)) return;
        var sc = prio * 100 + (b.health || 100) * 0.05;
        if (sc > bestPrio) {
            bestPrio = sc;
            best = b;
        }
    }

    for (var ci = 0; ci < col.components.length; ci++) {
        var comp = col.components[ci];
        if (!comp) continue;
        var i;
        if (comp.aegisGlands) {
            for (i = 0; i < comp.aegisGlands.length; i++) consider(comp.aegisGlands[i], 5);
        }
        if (comp.synapses) {
            for (i = 0; i < comp.synapses.length; i++) consider(comp.synapses[i], 4);
        }
        if (comp.sporeBeacons) {
            for (i = 0; i < comp.sporeBeacons.length; i++) consider(comp.sporeBeacons[i], 3);
        }
        if (comp.dropHusks) {
            for (i = 0; i < comp.dropHusks.length; i++) consider(comp.dropHusks[i], 3);
        }
        if (comp.spawnerBuilds && comp.spawnerBuilds.length > 0) {
            for (i = 0; i < comp.spawnerBuilds.length; i++) {
                var sb = comp.spawnerBuilds[i].build;
                if (sb && sb.block && sb.block.size >= 3) consider(sb, 2);
            }
        }
    }

    // Highest priority: an Infested Neoplasia Reactor anywhere on the map!
    var snap = colonyMod.getSnapshot();
    if (neoReactBlk && snap && snap.infestedIndustry) {
        for (var j = 0; j < snap.infestedIndustry.length; j++) {
            var ib = snap.infestedIndustry[j];
            if (ib && !ib.dead && ib.team === team && ib.block === neoReactBlk) {
                consider(ib, 6);
            }
        }
    }
    return best;
}

function triggerEmergencyOverdrive(team) {
    var snap = colonyMod.getSnapshot();
    var refs = colonyMod.refs;
    if (!snap || !snap.bioUnits) return;
    for (var i = 0; i < snap.bioUnits.length; i++) {
        var u = snap.bioUnits[i];
        if (!u || u.dead || u.team !== team) continue;
        if (refs.frenzyStatus && u.apply) {
            try { u.apply(refs.frenzyStatus, 900); } catch (eF) {}
        }
    }
}

function triggerLastBreathMetastasis(team, heartX, heartY, col) {
    if (!config.metastasisEnabled()) return;
    var tid = String(team.id);
    if (activeMetaByTeam[tid] && activeMetaByTeam[tid].active) return;

    var maxCycles = getMaxCyclesForCurrentMode();
    var usedCycles = metastasisCyclesByTeam[tid] || 0;

    // Emergency last-stand frenzy on surviving broods even on Sector 1
    triggerEmergencyOverdrive(team);
    evoMod.recordPressure(team, "fortress", 18);
    evoMod.recordPressure(team, "containment", 15);

    if (usedCycles >= maxCycles) {
        // Max campaign metastatic regrowths already defeated — allow the hive to die permanently!
        return;
    }

    var stage = col ? (col.stage | 0) : 2;
    if (stage <= 1) {
        // Stage 1 fledgling colonies do not metastasize — rewards decisive early-game pushes!
        return;
    }
    var isCamp = campaignMod.isCampaignPacingActive();
    var vesicleCount = (stage === 2) ? 1 : (isCamp ? (stage >= 3 ? 2 : 1) : (stage >= 4 ? 3 : 2));

    // 1. Eject shielded Escape Vesicles racing toward the farthest open steam vent(s)!
    var vesicles = [];
    var usedVents = {};
    for (var v = 0; v < vesicleCount; v++) {
        var vent = findBestEscapeVent(heartX, heartY, team, usedVents);
        if (!vent) vent = findBestEscapeVent(heartX, heartY, team, null);
        if (!vent) break;
        usedVents[vent.vx + "," + vent.vy] = true;
        var ev = spawnEscapeVesicle(team, heartX, heartY, vent, v);
        if (ev) vesicles.push(ev);
    }

    // 2. Stage 3+: Select a surviving Synapse / Bio-Aegis / Nerve Beacon / Drop Husk / Infested Reactor to metamorphose!
    var metaNode = (stage >= 3) ? findBestMetamorphosisNode(col, team) : null;

    if (vesicles.length === 0 && !metaNode) {
        // Nothing left to metastasize from — do not consume a cycle; hive is genuinely eradicated!
        return;
    }

    metastasisCyclesByTeam[tid] = usedCycles + 1;

    var durSec = isCamp ? 29.0 : 25.0;
    var now = Time.time;
    activeMetaByTeam[tid] = {
        team: team,
        active: true,
        startedAt: now,
        expireAt: now + 45.0 * 60.0, // Hard 45s safety ceiling prevents any soft-lock
        vesicles: vesicles,
        node: metaNode,
        nodeX: metaNode ? metaNode.x : heartX,
        nodeY: metaNode ? metaNode.y : heartY,
        progress: 0.0,
        durationSec: durSec,
        stage: stage
    };

    audioMod.playDropSiren(heartX, heartY);
    if (alertRings.length < 16) {
        alertRings.push({ x: heartX, y: heartY, radius: 14, maxRadius: 150, alpha: 1.0 });
    }

    var parts = [];
    if (vesicles.length > 0) parts.push(vesicles.length + " Escape Vesicle(s)");
    if (metaNode && metaNode.tile) {
        var nLabel = metaNode.block ? (metaNode.block.localizedName || "Synapse") : "Synapse";
        parts.push(nLabel + " mutating at (" + metaNode.tile.x + ", " + metaNode.tile.y + ")");
    }
    showMetaAlert("[#ff6b88]METASTASIS DETECTED![] Final Heart ruptured — eliminate " + parts.join(" & ") + " before a new Cardius Heart grows!");
}

function handleSingleHeartLossAdaptation(team, hx, hy, remainingHearts, col) {
    var tid = String(team.id);
    heartLossesByTeam[tid] = (heartLossesByTeam[tid] || 0) + 1;

    // Feed real battlefield trauma into Evolution & Adrenal Surge!
    evoMod.recordPressure(team, "fortress", 14);
    evoMod.recordPressure(team, "containment", 12);
    colonyMod.chargeAdrenal(team, 0.55);
    triggerEmergencyOverdrive(team);

    if (remainingHearts > 0 && config.metastasisEnabled()) {
        // Multi-Heart Trauma Adaptation: respect campaign Heart cap before sending a backup runner!
        var allowBackup = true;
        if (campaignMod.isCampaignPacingActive()) {
            var prof = campaignMod.getSectorProfile();
            if (prof && typeof prof.maxHeartsCap === "number" && remainingHearts >= prof.maxHeartsCap) {
                allowBackup = false;
            }
            if (prof && prof.id === "canyon") allowBackup = false;
        }
        if (allowBackup) {
            var backupVent = findBestEscapeVent(hx, hy, team);
            if (backupVent) {
                var bv = spawnEscapeVesicle(team, hx, hy, backupVent, 0);
                if (bv && backupVesicles.length < 6) {
                    backupVesicles.push({ team: team, ev: bv, expireAt: Time.time + 45.0 * 60.0 });
                }
            }
        }
        showMetaAlert("[#fbc0ff]Colony Trauma Adaptation![] Surviving Hearts tightened their garrison (" + remainingHearts + " Heart(s) remain).");
    }
}

function onHeartDestroyed(e) {
    if (Vars.net && Vars.net.client()) return;
    if (Vars.state && Vars.state.isEditor && Vars.state.isEditor()) return;
    if (!e || !e.tile || !e.tile.build) return;

    var refs = colonyMod.refs;
    var b = e.tile.build;
    if (!refs.heartBlock || b.block !== refs.heartBlock || !b.team) return;

    var team = b.team;
    var tid = String(team.id);
    var dyingId = b.id;

    // Count remaining live Cardius Hearts for this team accurately on the exact destruction frame!
    var snap = colonyMod.getSnapshot();
    var col = (snap && snap.teams) ? snap.teams[tid] : null;
    var remaining = 0;
    if (col && col.components) {
        for (var ci = 0; ci < col.components.length; ci++) {
            var hs = col.components[ci].hearts || [];
            for (var hi = 0; hi < hs.length; hi++) {
                var hb = hs[hi];
                if (hb && !hb.dead && hb.id !== dyingId) remaining++;
            }
        }
    }

    // Sync fallback tracker immediately so the 0.75s poll never double-fires on the same Heart death!
    prevHeartsByTeam[tid] = remaining;

    if (remaining > 0) {
        handleSingleHeartLossAdaptation(team, b.x, b.y, remaining, col);
    } else {
        heartLossesByTeam[tid] = (heartLossesByTeam[tid] || 0) + 1;
        triggerLastBreathMetastasis(team, b.x, b.y, col);
    }
}

function sendMetaSync(emptyClear) {
    if (!(Vars.net && Vars.net.server())) return;
    var parts = [];
    if (!emptyClear) {
        var primarySum = getPrimaryMetastasisSummary();
        if (primarySum && primarySum.team) {
            var stP = activeMetaByTeam[String(primarySum.team.id)];
            parts.push(
                "M|" + (primarySum.team.id | 0) + "|" + (primarySum.vesicles | 0) + "|" +
                (primarySum.hasNode ? 1 : 0) + "|" +
                Math.round(stP ? stP.nodeX : 0) + "|" +
                Math.round(stP ? stP.nodeY : 0) + "|" +
                (primarySum.nodeTx | 0) + "|" +
                (primarySum.nodeTy | 0) + "|" +
                (primarySum.nodePct | 0) + "|" +
                (primarySum.nodeRemSec | 0)
            );
        }
        var mCnt = 0;
        for (var tid in activeMetaByTeam) {
            if (!Object.prototype.hasOwnProperty.call(activeMetaByTeam, tid)) continue;
            var stM = activeMetaByTeam[tid];
            if (!stM || !stM.active || !stM.vesicles) continue;
            for (var vi = 0; vi < stM.vesicles.length && mCnt < 16; vi++) {
                var ev = stM.vesicles[vi];
                if (!ev || !ev.unit || ev.unit.dead) continue;
                parts.push("V|0|" + Math.round(ev.unit.x) + "|" + Math.round(ev.unit.y) + "|" + Math.round(ev.wx) + "|" + Math.round(ev.wy));
                mCnt++;
            }
        }
        for (var bi = 0; bi < backupVesicles.length && mCnt < 20; bi++) {
            var bEntry = backupVesicles[bi];
            var bev = bEntry ? bEntry.ev : null;
            if (!bev || !bev.unit || bev.unit.dead) continue;
            parts.push("V|1|" + Math.round(bev.unit.x) + "|" + Math.round(bev.unit.y) + "|" + Math.round(bev.wx) + "|" + Math.round(bev.wy));
            mCnt++;
        }
    }
    try {
        if (typeof Call !== "undefined" && typeof Call.clientPacketReliable === "function") {
            Call.clientPacketReliable(PKT_META_SYNC, parts.join(";"));
        }
    } catch (eNet) {}
}

function applyMetaNetPacket(payload) {
    if (!(Vars.net && Vars.net.client())) return;
    clientMetaSummary = null;
    clientMetaMarkers = [];
    if (!payload || payload.length === 0) return;
    var recs = String(payload).split(";");
    for (var i = 0; i < recs.length; i++) {
        var f = recs[i].split("|");
        if (f[0] === "M" && f.length >= 10) {
            var tid = parseInt(f[1], 10);
            var tmObj = null;
            try { if (typeof Team !== "undefined" && Team.get && !isNaN(tid)) tmObj = Team.get(tid); } catch (eT) {}
            var hasN = (f[3] === "1");
            clientMetaSummary = {
                team: tmObj,
                vesicles: parseInt(f[2], 10) || 0,
                hasNode: hasN,
                nodeX: parseFloat(f[4]) || 0,
                nodeY: parseFloat(f[5]) || 0,
                nodeTx: parseInt(f[6], 10) || 0,
                nodeTy: parseInt(f[7], 10) || 0,
                nodePct: parseInt(f[8], 10) || 0,
                nodeRemSec: parseInt(f[9], 10) || 0
            };
        } else if (f[0] === "V" && f.length >= 6) {
            var ux = parseFloat(f[2]);
            var uy = parseFloat(f[3]);
            var wx = parseFloat(f[4]);
            var wy = parseFloat(f[5]);
            if (!isNaN(ux) && !isNaN(uy) && !isNaN(wx) && !isNaN(wy)) {
                clientMetaMarkers.push({
                    isBackup: (f[1] === "1"),
                    ux: ux,
                    uy: uy,
                    wx: wx,
                    wy: wy
                });
            }
        }
    }
}

function initMetastasis() {
    if (!metaNetHooked) {
        metaNetHooked = true;
        try {
            if (typeof Vars !== "undefined" && Vars.netClient && typeof Vars.netClient.addPacketHandler === "function") {
                Vars.netClient.addPacketHandler(PKT_META_SYNC, cons(function(payload) {
                    applyMetaNetPacket(payload);
                }));
            }
        } catch (eNet) {}
    }
    if (hooked) return;
    hooked = true;
    try {
        if (typeof BlockDestroyEvent !== "undefined") {
            Events.on(BlockDestroyEvent, onHeartDestroyed);
        }
    } catch (eH) {
        Log.err("[NeoplasmMetastasis] BlockDestroyEvent hook error: " + eH);
    }
}

function isStepPassable(u, wx, wy) {
    if (!u || !u.type || u.type.flying) return true;
    var tx = Math.floor(wx / Vars.tilesize);
    var ty = Math.floor(wy / Vars.tilesize);
    if (tx < 1 || ty < 1 || tx >= Vars.world.width() - 1 || ty >= Vars.world.height() - 1) return false;
    try {
        if (typeof u.canPass === "function") return !!u.canPass(tx, ty);
    } catch (e) {}
    var t = Vars.world.tile(tx, ty);
    return !!(t && !t.solid());
}

function steerVesicleToVent(ev) {
    var u = ev.unit;
    if (!u || u.dead) return;
    var dx = ev.wx - u.x;
    var dy = ev.wy - u.y;
    var v = ensureTmpVec();
    v.set(dx, dy);
    if (v.len2() < 4) return;

    var mv2 = ((u.x - ev.lastX) * (u.x - ev.lastX)) + ((u.y - ev.lastY) * (u.y - ev.lastY));
    if (!u.type.flying && mv2 < 0.04) {
        ev.stuckTicks++;
        if (ev.stuckTicks > 35) {
            ev.jukeSign = -ev.jukeSign;
            ev.stuckTicks = 0;
        }
    } else {
        ev.stuckTicks = 0;
    }
    ev.lastX = u.x;
    ev.lastY = u.y;

    var baseAng = Math.atan2(dy, dx);
    if (!u.type.flying) {
        if (ev.stuckTicks > 14) {
            baseAng += ev.jukeSign * 1.15;
        } else if (!isStepPassable(u, u.x + Math.cos(baseAng) * 12, u.y + Math.sin(baseAng) * 12)) {
            if (isStepPassable(u, u.x + Math.cos(baseAng + 0.72) * 12, u.y + Math.sin(baseAng + 0.72) * 12)) baseAng += 0.72;
            else if (isStepPassable(u, u.x + Math.cos(baseAng - 0.72) * 12, u.y + Math.sin(baseAng - 0.72) * 12)) baseAng -= 0.72;
        }
    }

    var spd = (u.type && u.type.speed) ? u.type.speed : 1.25;
    v.set(Math.cos(baseAng) * spd * 1.15, Math.sin(baseAng) * spd * 1.15);
    try {
        if (typeof u.movePref === "function") u.movePref(v);
        else if (typeof u.moveAt === "function") u.moveAt(v);
    } catch (eM) {}
}

function updateMetastasis() {
    if (!Vars.state || !Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;

    var dt = Time.delta / 60.0;

    // Update visual rings on both client & host
    for (var ri = alertRings.length - 1; ri >= 0; ri--) {
        var r = alertRings[ri];
        r.radius += dt * 115;
        r.alpha = Math.max(0, 1.0 - (r.radius / r.maxRadius));
        if (r.radius >= r.maxRadius) alertRings.splice(ri, 1);
    }

    if (Vars.net && Vars.net.client()) return;

    var snap = colonyMod.getSnapshot();
    var now = Time.time;

    // 0. Per-frame steering & vent-seeding for multi-heart trauma backup Escape Vesicles
    if (backupVesicles.length > 0) {
        var aliveBackup = [];
        for (var bi = 0; bi < backupVesicles.length; bi++) {
            var bEntry = backupVesicles[bi];
            if (!bEntry || !bEntry.ev || !bEntry.team) continue;
            var bev = bEntry.ev;
            if (!bev.unit || bev.unit.dead || (typeof bev.unit.isValid === "function" && !bev.unit.isValid())) continue;
            if (now >= bEntry.expireAt) continue;

            var bTid = String(bEntry.team.id);
            var colB = (snap && snap.teams) ? snap.teams[bTid] : null;
            var capBlocked = false;
            if (campaignMod.isCampaignPacingActive()) {
                var profB = campaignMod.getSectorProfile();
                var curHeartsB = colB ? (colB.hearts | 0) : 0;
                if (profB && typeof profB.maxHeartsCap === "number" && curHeartsB >= profB.maxHeartsCap) {
                    capBlocked = true;
                }
            }

            var bd2 = ((bev.wx - bev.unit.x) * (bev.wx - bev.unit.x)) + ((bev.wy - bev.unit.y) * (bev.wy - bev.unit.y));
            if (bd2 <= 26 * 26) {
                var bVentOpen = (droppodsMod.classifyVentState(bev.vx, bev.vy, bEntry.team) === "open");
                if (!capBlocked && bVentOpen && seedCardiusHeartAt(bev.vx, bev.vy, bEntry.team, 0.55)) {
                    try { bev.unit.kill(); } catch (eBK) {}
                    showMetaAlert("[#ff6b88]BACKUP HEART SEEDED![] A trauma-spawned Escape Vesicle established a new Cardius Heart at (" + bev.vx + ", " + bev.vy + ")!");
                    continue;
                } else if (!capBlocked) {
                    var nbv = findBestEscapeVent(bev.unit.x, bev.unit.y, bEntry.team);
                    if (nbv) {
                        bev.vx = nbv.vx; bev.vy = nbv.vy; bev.wx = nbv.wx; bev.wy = nbv.wy;
                    }
                } else {
                    continue;
                }
            }
            steerVesicleToVent(bev);
            aliveBackup.push(bEntry);
        }
        backupVesicles = aliveBackup;
    }

    // 1. Per-frame Escape Vesicle steering + Metamorphosis progression
    for (var tid in activeMetaByTeam) {
        if (!Object.prototype.hasOwnProperty.call(activeMetaByTeam, tid)) continue;
        var st = activeMetaByTeam[tid];
        if (!st || !st.active) continue;

        var colNow = (snap && snap.teams) ? snap.teams[tid] : null;
        if (colNow && colNow.hearts > 0) {
            // A Heart was successfully re-seeded! Clear metastasis state cleanly.
            delete activeMetaByTeam[tid];
            continue;
        }

        if (now >= st.expireAt) {
            showMetaAlert("[#92dd7e]Metastasis failed![] Stranded Neoplasm tissue has withered.");
            delete activeMetaByTeam[tid];
            continue;
        }

        // 1a. Steer Escape Vesicles & seed Cardius Heart on arrival
        var aliveVes = [];
        var regrew = false;
        for (var vi = 0; vi < st.vesicles.length; vi++) {
            var ev = st.vesicles[vi];
            if (!ev || !ev.unit || ev.unit.dead || (typeof ev.unit.isValid === "function" && !ev.unit.isValid())) continue;
            var d2 = ((ev.wx - ev.unit.x) * (ev.wx - ev.unit.x)) + ((ev.wy - ev.unit.y) * (ev.wy - ev.unit.y));
            if (d2 <= 26 * 26) {
                var ventStillOpen = (droppodsMod.classifyVentState(ev.vx, ev.vy, st.team) === "open");
                if (ventStillOpen && seedCardiusHeartAt(ev.vx, ev.vy, st.team, 0.55)) {
                    try { ev.unit.kill(); } catch (eK) {}
                    showMetaAlert("[#ff6b88]METASTASIS COMPLETE![] An Escape Vesicle seeded a new Cardius Heart at (" + ev.vx + ", " + ev.vy + ")!");
                    delete activeMetaByTeam[tid];
                    regrew = true;
                    break;
                } else {
                    // Vent was taken or cauterized -> retarget another open vent!
                    var nv = findBestEscapeVent(ev.unit.x, ev.unit.y, st.team);
                    if (nv) {
                        ev.vx = nv.vx; ev.vy = nv.vy; ev.wx = nv.wx; ev.wy = nv.wy;
                    }
                }
            }
            steerVesicleToVent(ev);
            aliveVes.push(ev);
        }
        if (regrew) continue;
        st.vesicles = aliveVes;

        // 1b. Advance Decentralized Node Metamorphosis
        if (st.node) {
            var nodeInvalid = st.node.dead || !st.node.tile || st.node.team !== st.team || (typeof st.node.isValid === "function" && !st.node.isValid());
            if (nodeInvalid) {
                st.node = null;
                st.progress = 0;
                if (st.vesicles.length > 0) {
                    showMetaAlert("[#92dd7e]Mutating node purged![] Hunt down the " + st.vesicles.length + " remaining Escape Vesicle(s)!");
                }
            } else {
                st.nodeX = st.node.x;
                st.nodeY = st.node.y;
                st.progress += dt / st.durationSec;
                if (st.progress >= 1.0) {
                    var ntx = st.node.tile.x;
                    var nty = st.node.tile.y;
                    if (isHeartFootprintClear(ntx, nty, st.team)) {
                        try { if (st.node.tile) colonyMod.removeTileNet(st.node.tile); } catch (eRmN) {}
                        if (seedCardiusHeartAt(ntx, nty, st.team, 0.62)) {
                            showMetaAlert("[#ff6b88]CARDIUS METAMORPHOSIS COMPLETE![] A decentralized organ evolved into a new Cardius Heart at (" + ntx + ", " + nty + ")!");
                            delete activeMetaByTeam[tid];
                            continue;
                        }
                    }
                    st.node = null;
                    st.progress = 0;
                }
            }
        }

        // 1c. If both Escape Vesicles and mutating node are eliminated -> Hive Eradicated!
        if (st.vesicles.length === 0 && !st.node) {
            showMetaAlert("[#92dd7e]METASTASIS CONTAINED![] All fleeing spores and mutating organs purged!");
            delete activeMetaByTeam[tid];
        }
    }

    if (Vars.net && Vars.net.server()) {
        metaSyncAccum += dt;
        if (metaSyncAccum >= 1.0) {
            metaSyncAccum = 0;
            var hasMetaNow = (backupVesicles.length > 0);
            if (!hasMetaNow) {
                for (var mk in activeMetaByTeam) {
                    if (Object.prototype.hasOwnProperty.call(activeMetaByTeam, mk) && activeMetaByTeam[mk] && activeMetaByTeam[mk].active) {
                        hasMetaNow = true;
                        break;
                    }
                }
            }
            if (hasMetaNow) {
                sendMetaSync(false);
                hadMetaSync = true;
            } else if (hadMetaSync) {
                sendMetaSync(true);
                hadMetaSync = false;
            }
        }
    }

    // 2. Fallback snapshot check (in case a Heart disappeared without firing BlockDestroyEvent)
    updateAccum += dt;
    if (updateAccum < 0.75) return;
    updateAccum = 0;
    if (!snap || !snap.teamList) return;

    var seenTeams = {};
    for (var i = 0; i < snap.teamList.length; i++) {
        var col = snap.teamList[i];
        if (!col || !col.team) continue;
        var tid2 = String(col.team.id);
        seenTeams[tid2] = true;
        var curH = col.hearts | 0;
        if (curH > 0 && col.components && col.components.length > 0 && col.components[0].hearts && col.components[0].hearts.length > 0) {
            var h0 = col.components[0].hearts[0];
            if (h0 && !h0.dead) {
                lastHeartPosByTeam[tid2] = { x: h0.x, y: h0.y, stage: col.stage | 0 };
            }
        }
        var prevH = prevHeartsByTeam[tid2] | 0;
        if (prevH > 0 && curH === 0 && !activeMetaByTeam[tid2]) {
            var pos = lastHeartPosByTeam[tid2] || { x: col.components[0] ? col.components[0].centerX * 8 : 0, y: col.components[0] ? col.components[0].centerY * 8 : 0 };
            triggerLastBreathMetastasis(col.team, pos.x, pos.y, col);
        }
        prevHeartsByTeam[tid2] = curH;
    }

    // Check teams that vanished completely from snap.teamList
    for (var tk in prevHeartsByTeam) {
        if (!Object.prototype.hasOwnProperty.call(prevHeartsByTeam, tk)) continue;
        if (!seenTeams[tk]) {
            if (prevHeartsByTeam[tk] > 0 && !activeMetaByTeam[tk]) {
                var pos2 = lastHeartPosByTeam[tk];
                try {
                    var tmObj = Team.get(parseInt(tk, 10));
                    if (tmObj && pos2) triggerLastBreathMetastasis(tmObj, pos2.x, pos2.y, null);
                } catch (eT) {}
            }
            prevHeartsByTeam[tk] = 0;
        }
    }
}

function drawMetastasisEffects() {
    if (!Vars.state || !Vars.state.isPlaying()) return;
    var isClient = !!(Vars.net && Vars.net.client());
    var hasActive = (alertRings.length > 0 || backupVesicles.length > 0 || (isClient && (clientMetaSummary != null || clientMetaMarkers.length > 0)));
    if (!hasActive && !isClient) {
        for (var k in activeMetaByTeam) {
            if (Object.prototype.hasOwnProperty.call(activeMetaByTeam, k) && activeMetaByTeam[k].active) {
                hasActive = true;
                break;
            }
        }
    }
    if (!hasActive) return;

    try {
        var cam = Core.camera;
        if (!cam) return;
        var camX = cam.position.x;
        var camY = cam.position.y;
        var halfW = cam.width * 0.5 + 160;
        var halfH = cam.height * 0.5 + 160;
        Draw.z(Layer.overlayUI);

        for (var ri = 0; ri < alertRings.length; ri++) {
            var r = alertRings[ri];
            if (Math.abs(r.x - camX) > halfW || Math.abs(r.y - camY) > halfH) continue;
            Draw.color(Pal.neoplasm1);
            Draw.alpha(r.alpha * 0.85);
            Lines.stroke(3.0 * r.alpha + 0.6);
            Lines.circle(r.x, r.y, r.radius);
        }

        if (isClient) {
            if (clientMetaSummary && clientMetaSummary.hasNode &&
                Math.abs(clientMetaSummary.nodeX - camX) <= halfW && Math.abs(clientMetaSummary.nodeY - camY) <= halfH) {
                var cPulse = 20 + Math.sin(Time.time * 0.14) * 5;
                Draw.color(Pal.neoplasm1);
                Draw.alpha(0.92);
                Lines.stroke(2.8);
                Lines.circle(clientMetaSummary.nodeX, clientMetaSummary.nodeY, cPulse);
                Lines.poly(clientMetaSummary.nodeX, clientMetaSummary.nodeY, 6, cPulse + 8, Time.time * 1.1);

                Draw.color(Pal.accent || Pal.neoplasm1);
                Draw.alpha(0.95);
                Lines.stroke(2.4);
                Lines.circle(clientMetaSummary.nodeX, clientMetaSummary.nodeY, Math.max(4, cPulse * Math.min(1.0, clientMetaSummary.nodePct / 100.0)));
            }
            for (var cmi = 0; cmi < clientMetaMarkers.length; cmi++) {
                var mk = clientMetaMarkers[cmi];
                if (Math.abs(mk.ux - camX) > halfW && Math.abs(mk.wx - camX) > halfW) continue;
                if (Math.abs(mk.uy - camY) > halfH && Math.abs(mk.wy - camY) > halfH) continue;
                var cvp = 11 + ((Time.time * 0.7) % 11);
                Draw.color(mk.isBackup ? Pal.neoplasm1 : (Pal.remove || Pal.neoplasm1));
                Draw.alpha(0.90);
                Lines.stroke(mk.isBackup ? 1.8 : 2.0);
                Lines.poly(mk.ux, mk.uy, 4, cvp, 45);
                Draw.alpha(0.30);
                Lines.stroke(1.1);
                Lines.line(mk.ux, mk.uy, mk.wx, mk.wy);
            }
            Lines.stroke(1);
            Draw.reset();
            return;
        }

        for (var bi = 0; bi < backupVesicles.length; bi++) {
            var bEntry = backupVesicles[bi];
            var bev = bEntry ? bEntry.ev : null;
            if (!bev || !bev.unit || bev.unit.dead) continue;
            if (Math.abs(bev.unit.x - camX) > halfW && Math.abs(bev.wx - camX) > halfW) continue;
            if (Math.abs(bev.unit.y - camY) > halfH && Math.abs(bev.wy - camY) > halfH) continue;
            var bvp = 10 + ((Time.time * 0.65) % 10);
            Draw.color(Pal.neoplasm1);
            Draw.alpha(0.85);
            Lines.stroke(1.8);
            Lines.poly(bev.unit.x, bev.unit.y, 4, bvp, 45);
            Draw.alpha(0.28);
            Lines.stroke(1.0);
            Lines.line(bev.unit.x, bev.unit.y, bev.wx, bev.wy);
        }

        for (var tid in activeMetaByTeam) {
            if (!Object.prototype.hasOwnProperty.call(activeMetaByTeam, tid)) continue;
            var st = activeMetaByTeam[tid];
            if (!st || !st.active) continue;

            // Pulsing cocoon progress ring around mutating node!
            if (st.node && !st.node.dead && Math.abs(st.nodeX - camX) <= halfW && Math.abs(st.nodeY - camY) <= halfH) {
                var pulse = 20 + Math.sin(Time.time * 0.14) * 5;
                Draw.color(Pal.neoplasm1);
                Draw.alpha(0.92);
                Lines.stroke(2.8);
                Lines.circle(st.nodeX, st.nodeY, pulse);
                Lines.poly(st.nodeX, st.nodeY, 6, pulse + 8, Time.time * 1.1);

                // Progress arc (drawn as growing inner ring toward outer cocoon)
                Draw.color(Pal.accent || Pal.neoplasm1);
                Draw.alpha(0.95);
                Lines.stroke(2.4);
                Lines.circle(st.nodeX, st.nodeY, Math.max(4, pulse * Math.min(1.0, st.progress)));
            }

            // Target diamonds & destination lines on fleeing Escape Vesicles!
            for (var vi = 0; vi < st.vesicles.length; vi++) {
                var ev = st.vesicles[vi];
                if (!ev || !ev.unit || ev.unit.dead) continue;
                var vp = 12 + ((Time.time * 0.7) % 12);
                Draw.color(Pal.remove || Pal.neoplasm1);
                Draw.alpha(0.90);
                Lines.stroke(2.0);
                Lines.poly(ev.unit.x, ev.unit.y, 4, vp, 45);
                Draw.alpha(0.32);
                Lines.stroke(1.2);
                Lines.line(ev.unit.x, ev.unit.y, ev.wx, ev.wy);
            }
        }

        Lines.stroke(1);
        Draw.reset();
    } catch (eDraw) {}
}

function isMetastasisActive(team) {
    if (!team) return false;
    var st = activeMetaByTeam[String(team.id)];
    return !!(st && st.active);
}

function getMetastasisState(team) {
    if (!team) return null;
    var st = activeMetaByTeam[String(team.id)];
    return (st && st.active) ? st : null;
}

function getPrimaryMetastasisSummary() {
    if (Vars.net && Vars.net.client()) return clientMetaSummary;
    for (var tid in activeMetaByTeam) {
        if (!Object.prototype.hasOwnProperty.call(activeMetaByTeam, tid)) continue;
        var st = activeMetaByTeam[tid];
        if (!st || !st.active) continue;
        var vCnt = st.vesicles ? st.vesicles.length : 0;
        var hasNode = !!(st.node && !st.node.dead && st.node.tile);
        var pct = hasNode ? Math.min(100, Math.round(st.progress * 100)) : 0;
        var remSec = hasNode ? Math.max(0, Math.ceil((1.0 - st.progress) * st.durationSec)) : 0;
        return {
            team: st.team,
            vesicles: vCnt,
            hasNode: hasNode,
            nodePct: pct,
            nodeRemSec: remSec,
            nodeTx: hasNode ? st.node.tile.x : 0,
            nodeTy: hasNode ? st.node.tile.y : 0
        };
    }
    return null;
}

function getHeartLossCount(team) {
    if (!team) return 0;
    return heartLossesByTeam[String(team.id)] || 0;
}

function getBackupVesicleCount() {
    return backupVesicles.length;
}

function resetWorld() {
    updateAccum = 0;
    metaSyncAccum = 0;
    hadMetaSync = false;
    prevHeartsByTeam = {};
    heartLossesByTeam = {};
    metastasisCyclesByTeam = {};
    activeMetaByTeam = {};
    lastHeartPosByTeam = {};
    alertRings = [];
    backupVesicles = [];
    clientMetaSummary = null;
    clientMetaMarkers = [];
}

module.exports = {
    initMetastasis: initMetastasis,
    updateMetastasis: updateMetastasis,
    drawMetastasisEffects: drawMetastasisEffects,
    isMetastasisActive: isMetastasisActive,
    getMetastasisState: getMetastasisState,
    getPrimaryMetastasisSummary: getPrimaryMetastasisSummary,
    getHeartLossCount: getHeartLossCount,
    getBackupVesicleCount: getBackupVesicleCount,
    resetWorld: resetWorld
};
