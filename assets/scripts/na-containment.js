// Neoplasm: Living Infection + Apex - Active Bio-Containment & Quarantine Scanner (v2.0.2)
// Consumes na-colony.js shared snapshot (zero redundant Groups.build scans):
// - Quarantine Pylon sterilization waves (burns enemy cords/organs, sterilizes enemy bio-units, cleanses Bio-Rot)
// - Cryo-Field Projector frost chill aura (strips Adrenal Frenzy & chills enemy units inside active domes)
// - Quarantine Vanguard unit purification (Sterilizer Drone, Cleanser Tank, Ashgate Purifier, Aegis Sovereign)
// - Bio-Containment Bulkhead perimeter cord-burn aura (2x2 & 3x3 round-robin)
// - Quarantine Scanner map-wide radar sweeps (completely decoupled from purification timing)
// Strictly ES5 / Rhino / Android 14+ safe.

var config = require("na-config");
var colonyMod = require("na-colony");
var evoMod = require("na-evolution");
var creepMod = require("na-creep");
var audioMod = require("na-audio");
var unitInfectMod = require("na-unit-infect");

var pulseRings = [];
var scannerPings = [];
var alertedPodIds = {};
var wallTickAccum = 0;
var bulkheadCursor = 0;
var pylonTickAccum = 0;
var scannerTickAccum = 0;
var unitPurifyAccum = 0;

var cachedFreezeStatus = null;
var cachedSnareStatus = null;
var statusCacheLoaded = false;

// Reusable module-level cons() proxies (zero Rhino Proxy allocations per pulse/purification tick!)
var ctxPylons = null;
var ctxPylonR2 = 128 * 128;
var cachedPylonCleanseCons = null;

var ctxCryoDome = null;
var ctxCryoR2 = 112 * 112;
var ctxCryoHits = null;
var cachedCryoDomeCons = null;

var ctxPurifier = null;
var ctxPurifyR2 = 0;
var ctxCleansedAllies = null;
var ctxStrippedEnemies = null;
var cachedDroneCleanseCons = null;
var cachedFlagshipAuraCons = null;

function getPylonCleanseCons() {
    if (cachedPylonCleanseCons) return cachedPylonCleanseCons;
    cachedPylonCleanseCons = cons(function(u) {
        var refs = colonyMod.refs;
        if (!isUnitValid(u)) return;
        var hasRot = !!(refs.rotStatus && u.hasEffect && u.hasEffect(refs.rotStatus));
        var hasInf = (unitInfectMod.getInfestedUnitProgress(u) > 0.01);
        if (!hasRot && !hasInf) return;
        var list = ctxPylons;
        if (!list) return;
        for (var k = 0; k < list.length; k++) {
            var py3 = list[k];
            if (!py3 || !isBuildValid(py3.build)) continue;
            if (u.team !== py3.team) continue;
            var ddx = u.x - py3.x;
            var ddy = u.y - py3.y;
            if (ddx * ddx + ddy * ddy <= ctxPylonR2) {
                if (hasRot && u.unapply) u.unapply(refs.rotStatus);
                if (hasInf) unitInfectMod.cleanseUnit(u, 0.45);
                break;
            }
        }
    });
    return cachedPylonCleanseCons;
}

function getCryoDomeCons() {
    if (cachedCryoDomeCons) return cachedCryoDomeCons;
    cachedCryoDomeCons = cons(function(u) {
        var dm = ctxCryoDome;
        if (!dm || !isUnitValid(u) || u.team === dm.team) return;
        var uid = u.id;
        if (ctxCryoHits[uid]) return;
        var dx = u.x - dm.x;
        var dy = u.y - dm.y;
        if (dx * dx + dy * dy > ctxCryoR2) return;
        ctxCryoHits[uid] = true;
        var refs = colonyMod.refs;
        if (refs.frenzyStatus && u.unapply) u.unapply(refs.frenzyStatus);
        if (cachedFreezeStatus && u.apply) u.apply(cachedFreezeStatus, 140);
        evoMod.recordPressure(u.team, "cryo", 0.45);
    });
    return cachedCryoDomeCons;
}

function getDroneCleanseCons() {
    if (cachedDroneCleanseCons) return cachedDroneCleanseCons;
    cachedDroneCleanseCons = cons(function(ally) {
        var d = ctxPurifier;
        if (!d || !isUnitValid(ally) || ally.team !== d.team) return;
        var aid = ally.id;
        if (ctxCleansedAllies[aid]) return;
        var dx = ally.x - d.x;
        var dy = ally.y - d.y;
        if (dx * dx + dy * dy > ctxPurifyR2) return;
        ctxCleansedAllies[aid] = true;
        var refs = colonyMod.refs;
        if (refs.rotStatus && ally.unapply) ally.unapply(refs.rotStatus);
        if (cachedSnareStatus && ally.unapply) ally.unapply(cachedSnareStatus);
        unitInfectMod.cleanseUnit(ally, 0.30);
    });
    return cachedDroneCleanseCons;
}

function getFlagshipAuraCons() {
    if (cachedFlagshipAuraCons) return cachedFlagshipAuraCons;
    cachedFlagshipAuraCons = cons(function(other) {
        var fs = ctxPurifier;
        if (!fs || !isUnitValid(other)) return;
        var oid = other.id;
        var dx = other.x - fs.x;
        var dy = other.y - fs.y;
        if (dx * dx + dy * dy > ctxPurifyR2) return;
        var refs = colonyMod.refs;
        if (other.team === fs.team) {
            if (ctxCleansedAllies[oid]) return;
            ctxCleansedAllies[oid] = true;
            if (refs.rotStatus && other.unapply) other.unapply(refs.rotStatus);
            if (cachedSnareStatus && other.unapply) other.unapply(cachedSnareStatus);
            unitInfectMod.cleanseUnit(other, 0.50);
        } else {
            if (ctxStrippedEnemies[oid]) return;
            ctxStrippedEnemies[oid] = true;
            if (refs.frenzyStatus && other.unapply) other.unapply(refs.frenzyStatus);
        }
    });
    return cachedFlagshipAuraCons;
}

function ensureContainmentStatuses() {
    if (statusCacheLoaded) return;
    statusCacheLoaded = true;
    try { cachedFreezeStatus = Vars.content.statusEffect("freezing"); } catch (eFr) { cachedFreezeStatus = null; }
    try { cachedSnareStatus = Vars.content.statusEffect("restored-mind-snared-web"); } catch (eSn) { cachedSnareStatus = null; }
}

function isUnitValid(u) {
    if (!u || u.dead || !u.team) return false;
    try {
        if (typeof u.isValid === "function" && !u.isValid()) return false;
    } catch (eV) {}
    return true;
}

function isBuildValid(b) {
    if (!b || b.dead || !b.team) return false;
    try {
        if (typeof b.isValid === "function" && !b.isValid()) return false;
    } catch (eV) {}
    return true;
}

function showScannerAlert(msg) {
    if (!config.alertsEnabled()) return;
    try {
        if (Vars.ui && Vars.ui.announce) {
            Vars.ui.announce(msg);
            return;
        }
    } catch (e) {
        // Fallback
    }
    try {
        if (Vars.ui && Vars.ui.showInfoFade) {
            Vars.ui.showInfoFade(msg);
        }
    } catch (e2) {
        // Ignore
    }
}

function pulseQuarantinePylons(snap) {
    var activePylons = snap.pylons;
    if (!activePylons || activePylons.length === 0) return;

    var refs = colonyMod.refs;
    var rangePx = 128;
    var range2 = rangePx * rangePx;
    var playedAudio = false;

    for (var p = 0; p < activePylons.length; p++) {
        var pyVis = activePylons[p];
        if (!pyVis || !isBuildValid(pyVis.build)) continue;
        if (!playedAudio) {
            playedAudio = true;
            audioMod.playPylonPulse(pyVis.x, pyVis.y);
        }
        if (pulseRings.length < 18) {
            pulseRings.push({
                x: pyVis.x,
                y: pyVis.y,
                radius: 10,
                maxRadius: rangePx,
                alpha: 0.9
            });
        }
    }

    if ((Vars.net && Vars.net.client())) return;

    // 0. Scrub enemy Living Vascular Creep inside every active Quarantine Pylon radius!
    for (var cp = 0; cp < activePylons.length; cp++) {
        var pyC = activePylons[cp];
        if (pyC && isBuildValid(pyC.build)) {
            creepMod.scrubCreepRadius(pyC.x, pyC.y, rangePx, pyC.team, true);
        }
    }

    // 1. Cauterize enemy Neoplasm organs inside any active Pylon's radius
    var neoBuilds = snap.allNeoplasmBuilds;
    for (var t = 0; t < neoBuilds.length; t++) {
        var target = neoBuilds[t];
        if (!isBuildValid(target)) continue;
        for (var i = 0; i < activePylons.length; i++) {
            var py = activePylons[i];
            if (!py || !isBuildValid(py.build)) continue;
            if (target.team === py.team) continue;
            var dx = target.x - py.x;
            var dy = target.y - py.y;
            if (dx * dx + dy * dy <= range2) {
                var isCord = (target.block === refs.cordBlock);
                var cResB = Math.max(evoMod.getContainmentResist(target.team), evoMod.getThermalResist(target.team) * 0.45);
                var cVulnB = evoMod.getContainmentVulnerability(target.team);
                var pMit = Math.max(0.58, (1.0 - cResB) * cVulnB);
                target.damage((isCord ? 95 : 42) * pMit);
                evoMod.recordPressure(target.team, "containment", isCord ? 0.35 : 1.15);
                if (isCord && target.tile && (target.dead || target.health <= 15)) {
                    colonyMod.cauterizeTile(target.tile.x, target.tile.y, 300);
                }
                break;
            }
        }
    }

    // 2. Sterilize enemy Neoplasm units & cleanse Bio-Rot from allied units
    var units = snap.bioUnits;
    for (var ui = 0; ui < units.length; ui++) {
        var u = units[ui];
        if (!isUnitValid(u)) continue;
        for (var j = 0; j < activePylons.length; j++) {
            var py2 = activePylons[j];
            if (!py2 || !isBuildValid(py2.build)) continue;
            var udx = u.x - py2.x;
            var udy = u.y - py2.y;
            if (udx * udx + udy * udy > range2) continue;

            if (u.team === py2.team) {
                if (refs.rotStatus && u.unapply) u.unapply(refs.rotStatus);
            } else {
                var cResU = Math.max(evoMod.getContainmentResist(u.team), evoMod.getThermalResist(u.team) * 0.45);
                var cVulnU = evoMod.getContainmentVulnerability(u.team);
                var uMit = Math.max(0.55, (1.0 - cResU) * cVulnU);
                if (refs.sterileStatus) u.apply(refs.sterileStatus, Math.round(240 * Math.min(1.25, uMit)));
                u.damage(Math.max(12, 36 * uMit));
                evoMod.recordPressure(u.team, "containment", 1.35);
                evoMod.recordPressure(u.team, "thermal", 0.70);
                evoMod.recordThreatHotspot(u.team, py2.x, py2.y, "containment", 1.8);
            }
            break;
        }
    }

    // Also cleanse Bio-Rot from non-Neoplasm allied player units inside Pylon range (zero proxy alloc)
    if (refs.rotStatus && Groups && Groups.unit) {
        ctxPylons = activePylons;
        ctxPylonR2 = range2;
        try {
            Groups.unit.each(getPylonCleanseCons());
        } catch (eClean) {
            // Ignore
        }
        ctxPylons = null;
    }
}

function pulseCryoDomes(snap) {
    if ((Vars.net && Vars.net.client())) return;
    var domes = snap.cryoDomes;
    if (!domes || domes.length === 0 || !Groups || !Groups.unit) return;
    ensureContainmentStatuses();
    var dR = 112;
    ctxCryoR2 = dR * dR;
    ctxCryoHits = {};
    var cCons = getCryoDomeCons();

    for (var i = 0; i < domes.length; i++) {
        var dm = domes[i];
        if (!isBuildValid(dm)) continue;
        ctxCryoDome = dm;
        try {
            Groups.unit.intersect(dm.x - dR, dm.y - dR, dR * 2, dR * 2, cCons);
        } catch (eDm) {}
    }
    ctxCryoDome = null;
    ctxCryoHits = null;
}

function tickQuarantineUnits(snap) {
    if ((Vars.net && Vars.net.client())) return;
    if (!snap) return;
    ensureContainmentStatuses();

    var drones = snap.sterilizerDrones || [];
    var tanks = snap.cleanserTanks || [];
    var flagships = snap.sovereignFlagships || [];

    if (drones.length === 0 && tanks.length === 0 && flagships.length === 0) return;

    var processedPurifierIds = {};
    var cleansedAllyIds = {};
    var strippedEnemyIds = {};

    // 1. Sterilizer Drones: scrub Neoplasm creep underneath (5 tiles) + cleanse Bio-Rot & Bio-Snared on allies
    var droneScrubPx = 5 * Vars.tilesize;
    var cleanseR = 72;
    var cleanseR2 = cleanseR * cleanseR;

    for (var i = 0; i < drones.length; i++) {
        var d = drones[i];
        if (!isUnitValid(d)) continue;
        var did = String(d.id);
        if (processedPurifierIds[did]) continue;
        processedPurifierIds[did] = true;

        creepMod.scrubCreepRadius(d.x, d.y, droneScrubPx, d.team, true);
        if (pulseRings.length < 18) {
            pulseRings.push({ x: d.x, y: d.y, radius: 6, maxRadius: 48, alpha: 0.65 });
        }
        if (Groups && Groups.unit) {
            ctxPurifier = d;
            ctxPurifyR2 = cleanseR2;
            ctxCleansedAllies = cleansedAllyIds;
            try {
                Groups.unit.intersect(d.x - cleanseR, d.y - cleanseR, cleanseR * 2, cleanseR * 2, getDroneCleanseCons());
            } catch (eCl) {}
        }
    }

    // 2. Cleanser Tanks & Ashgate Purifiers: thermal exhaust cauterizes Neoplasm creep (3 tiles) beneath treads
    var tankScrubPx = 3 * Vars.tilesize;
    for (var j = 0; j < tanks.length; j++) {
        var tk = tanks[j];
        if (!isUnitValid(tk)) continue;
        var tkid = String(tk.id);
        if (processedPurifierIds[tkid]) continue;
        processedPurifierIds[tkid] = true;

        creepMod.scrubCreepRadius(tk.x, tk.y, tankScrubPx, tk.team, false);
    }

    // 3. Aegis Sovereign (T5 Flagship): wide 9-tile creep wipe + 112px ally cleanse + enemy Adrenaline strip
    var flagScrubPx = 9 * Vars.tilesize;
    var flagR = 112;
    var flagR2 = flagR * flagR;
    for (var f = 0; f < flagships.length; f++) {
        var fs = flagships[f];
        if (!isUnitValid(fs)) continue;
        var fsid = String(fs.id);
        if (processedPurifierIds[fsid]) continue;
        processedPurifierIds[fsid] = true;

        creepMod.scrubCreepRadius(fs.x, fs.y, flagScrubPx, fs.team, true);
        if (pulseRings.length < 18) {
            pulseRings.push({ x: fs.x, y: fs.y, radius: 14, maxRadius: 88, alpha: 0.72 });
        }
        if (Groups && Groups.unit) {
            ctxPurifier = fs;
            ctxPurifyR2 = flagR2;
            ctxCleansedAllies = cleansedAllyIds;
            ctxStrippedEnemies = strippedEnemyIds;
            try {
                Groups.unit.intersect(fs.x - flagR, fs.y - flagR, flagR * 2, flagR * 2, getFlagshipAuraCons());
            } catch (eFs) {}
        }
    }
    ctxPurifier = null;
    ctxCleansedAllies = null;
    ctxStrippedEnemies = null;
}

function tickBulkheadCounterburn(snap) {
    if ((Vars.net && Vars.net.client())) return;
    if (!snap.allNeoplasmBuilds || snap.allNeoplasmBuilds.length === 0) return;
    var walls = snap.bulkheads;
    if (!walls || walls.length === 0) return;

    var count = walls.length;
    var batchSize = Math.min(count, 160);
    for (var step = 0; step < batchSize; step++) {
        var idx = (bulkheadCursor + step) % count;
        var w = walls[idx];
        if (!isBuildValid(w) || !w.tile) continue;
        var tx = w.tile.x;
        var ty = w.tile.y;

        var sz = (w.block && w.block.size) ? w.block.size : 2;
        var off = -Math.floor((sz - 1) / 2);
        var minC = off - 1;
        var maxC = off + sz;
        var burnDmg = (sz >= 3) ? 85 : 55;
        var hitIds = {};
        for (var dx = minC; dx <= maxC; dx++) {
            for (var dy = minC; dy <= maxC; dy++) {
                if (dx >= off && dx < off + sz && dy >= off && dy < off + sz) continue;
                var nt = Vars.world.tile(tx + dx, ty + dy);
                if (!nt || !isBuildValid(nt.build)) continue;
                var nb = nt.build;
                if (nb.team === w.team) continue;
                var bid = String(nb.id);
                if (hitIds[bid]) continue;
                if (colonyMod.isNeoplasmOrgan(nb.block)) {
                    hitIds[bid] = true;
                    var nbTeam = nb.team;
                    nb.damage(burnDmg);
                    evoMod.recordPressure(nbTeam, "containment", 0.55);
                }
            }
        }
    }
    bulkheadCursor = (bulkheadCursor + batchSize) % count;
}

function sweepQuarantineScanners(snap) {
    var scanners = snap.scanners;
    if (!scanners || scanners.length === 0) return;

    var playerTeam = null;
    try {
        if (Vars.player) playerTeam = Vars.player.team();
    } catch (eP) {
        playerTeam = null;
    }

    var hasPlayerScanner = false;
    for (var s = 0; s < scanners.length; s++) {
        if (!scanners[s] || !isBuildValid(scanners[s].build)) continue;
        if (!playerTeam || scanners[s].team === playerTeam) {
            hasPlayerScanner = true;
            if (pulseRings.length < 18) {
                pulseRings.push({
                    x: scanners[s].x,
                    y: scanners[s].y,
                    radius: 8,
                    maxRadius: 96,
                    alpha: 0.75
                });
            }
        }
    }
    if (!hasPlayerScanner) return;

    // Ping EVERY enemy Tier 5 Incubator (Leviathan, Pallium, Goliath Behemoth) across the map!
    var pods = snap.allT5Pods || [];
    for (var i = 0; i < pods.length; i++) {
        var pEntry = pods[i];
        var pod = (pEntry && pEntry.build) ? pEntry.build : pEntry;
        var pLabel = (pEntry && pEntry.label) ? pEntry.label : "Apex Incubator";
        if (!isBuildValid(pod)) continue;
        if (playerTeam && pod.team === playerTeam) continue;

        if (scannerPings.length < 18) {
            scannerPings.push({
                x: pod.x,
                y: pod.y,
                radius: 12,
                maxRadius: 110,
                alpha: 1.0,
                isBoss: false
            });
        }

        var pid = String(pod.id);
        if (!alertedPodIds[pid]) {
            alertedPodIds[pid] = true;
            var pct = 0;
            try {
                if (pod.fraction) pct = Math.round(pod.fraction() * 100);
            } catch (eF) {
                pct = 0;
            }
            var tx = Math.round(pod.x / Vars.tilesize);
            var ty = Math.round(pod.y / Vars.tilesize);
            showScannerAlert("[#82e0ff]Quarantine Scanner:[] " + pLabel + " detected at (" + tx + ", " + ty + ") [" + pct + "%]!");
        }
    }

    // Ping enemy Spore Drop Sacs (Orbital Drop Pod Launchers) through fog!
    var dLaunchers = snap.allDropLaunchers || [];
    for (var dl = 0; dl < dLaunchers.length; dl++) {
        var dlB = dLaunchers[dl];
        if (!isBuildValid(dlB)) continue;
        if (playerTeam && dlB.team === playerTeam) continue;
        if (scannerPings.length < 22) {
            scannerPings.push({
                x: dlB.x, y: dlB.y, radius: 10, maxRadius: 92, alpha: 0.95, isBoss: false
            });
        }
        var dlId = String(dlB.id);
        if (!alertedPodIds[dlId]) {
            alertedPodIds[dlId] = true;
            var dtx = Math.round(dlB.x / Vars.tilesize);
            var dty = Math.round(dlB.y / Vars.tilesize);
            showScannerAlert("[#82e0ff]Quarantine Scanner:[] Neoplasm Spore Drop Sac detected at (" + dtx + ", " + dty + ")!");
        }
    }

    // Ping enemy Drop-Brood Husks (active landed drop-pod beachheads) through fog!
    var dHusks = snap.allDropHusks || [];
    for (var dh = 0; dh < dHusks.length; dh++) {
        var dhB = dHusks[dh];
        if (!isBuildValid(dhB)) continue;
        if (playerTeam && dhB.team === playerTeam) continue;
        if (scannerPings.length < 24) {
            scannerPings.push({
                x: dhB.x, y: dhB.y, radius: 8, maxRadius: 72, alpha: 0.90, isBoss: false
            });
        }
    }

    // Ping hijacked T4/T5 Erekir units through fog
    var hijHigh = unitInfectMod.getHijackedHighTierUnits();
    for (var hj = 0; hj < hijHigh.length; hj++) {
        var hu = hijHigh[hj];
        if (!isUnitValid(hu) || (playerTeam && hu.team === playerTeam)) continue;
        if (scannerPings.length < 20) {
            scannerPings.push({ x: hu.x, y: hu.y, radius: 12, maxRadius: 112, alpha: 1.0, isBoss: true });
        }
    }

    // Ping EVERY live enemy Tier 5 Boss (Abyssal Leviathan, Pallium Overlord, Goliath Behemoth)
    var bosses = snap.liveT5Bosses || snap.liveLeviathans;
    for (var b = 0; b < bosses.length; b++) {
        var boss = bosses[b];
        if (!isUnitValid(boss)) continue;
        if (playerTeam && boss.team === playerTeam) continue;

        if (scannerPings.length < 16) {
            scannerPings.push({
                x: boss.x,
                y: boss.y,
                radius: 14,
                maxRadius: 125,
                alpha: 1.0,
                isBoss: true
            });
        }
    }
}

var tmpDroneVec = null;

function tickAutonomousSterilizerDrones(snap) {
    if ((Vars.net && Vars.net.client())) return;
    if (!snap || !snap.sterilizerDrones || snap.sterilizerDrones.length === 0) return;

    var drones = snap.sterilizerDrones;
    var refs = colonyMod.refs;
    var rMax = 320;
    var rMax2 = rMax * rMax;

    for (var i = 0; i < drones.length; i++) {
        var d = drones[i];
        if (!isUnitValid(d)) continue;
        try {
            if (typeof d.isPlayer === "function" && d.isPlayer()) continue;
            // Respect human RTS CommandAI orders completely!
            if (typeof d.isCommandable === "function" && d.isCommandable()) {
                var cmd = d.command();
                if (cmd && (cmd.targetPos != null || cmd.attackTarget != null)) continue;
            }
        } catch (eCmd) {}

        // 1. Seek nearest infected, Bio-Rotted, or wounded friendly unit within 320px
        var bestAlly = null;
        var bestScore = rMax2;
        if (Groups && Groups.unit) {
            try {
                // Lightweight priority scan across team units without capturing per-frame closures
                var allyList = (d.team && d.team.data && d.team.data().units) ? d.team.data().units : null;
                if (allyList && allyList.size > 0) {
                    var lim = Math.min(allyList.size, 80);
                    for (var ai = 0; ai < lim; ai++) {
                        var a = allyList.get(ai);
                        if (!a || a === d || !isUnitValid(a)) continue;
                        var dx = a.x - d.x;
                        var dy = a.y - d.y;
                        var d2 = dx * dx + dy * dy;
                        if (d2 > rMax2) continue;

                        var hasRot = !!(refs.rotStatus && a.hasEffect && a.hasEffect(refs.rotStatus));
                        var infProg = unitInfectMod.getInfestedUnitProgress(a);
                        var hurt = (a.maxHealth > 0 && a.health < a.maxHealth * 0.88);
                        if (!hasRot && infProg <= 0.05 && !hurt) continue;

                        var sc = d2 * (infProg > 0.20 ? 0.35 : (hasRot ? 0.55 : 0.90));
                        if (sc < bestScore) {
                            bestScore = sc;
                            bestAlly = a;
                        }
                    }
                }
            } catch (eSc) {}
        }

        var goalX = -1, goalY = -1, holdR = 36;
        if (bestAlly) {
            goalX = bestAlly.x;
            goalY = bestAlly.y;
            holdR = 40;
        } else {
            // 2. Otherwise escort the nearest Aegis Sovereign flagship or Ashgate Purifier on the same team
            var flagships = snap.sovereignFlagships || [];
            var bestFd2 = 420 * 420;
            for (var fi = 0; fi < flagships.length; fi++) {
                var fs = flagships[fi];
                if (!isUnitValid(fs) || fs.team !== d.team || fs === d) continue;
                var fdx = fs.x - d.x;
                var fdy = fs.y - d.y;
                var fd2 = fdx * fdx + fdy * fdy;
                if (fd2 < bestFd2) {
                    bestFd2 = fd2;
                    goalX = fs.x;
                    goalY = fs.y;
                    holdR = 64;
                }
            }
        }

        if (goalX < 0) continue;
        var gdx = goalX - d.x;
        var gdy = goalY - d.y;
        var gd2 = gdx * gdx + gdy * gdy;
        if (gd2 > holdR * holdR) {
            try {
                if (!tmpDroneVec) tmpDroneVec = new Vec2();
                var spd = (d.type && d.type.speed) ? d.type.speed : 2.35;
                tmpDroneVec.set(gdx, gdy).setLength(spd * 0.90);
                if (typeof d.movePref === "function") d.movePref(tmpDroneVec);
                else if (typeof d.moveAt === "function") d.moveAt(tmpDroneVec);
                if (typeof d.lookAt === "function") d.lookAt(goalX, goalY);
            } catch (eMv) {}
        }
    }
}

function updateContainment() {
    if (!Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;

    var dtSec = Time.delta / 60.0;
    if (dtSec <= 0) return;

    for (var i = pulseRings.length - 1; i >= 0; i--) {
        var r = pulseRings[i];
        r.radius += dtSec * 190;
        r.alpha = Math.max(0, 1.0 - (r.radius / r.maxRadius));
        if (r.radius >= r.maxRadius) pulseRings.splice(i, 1);
    }

    for (var j = scannerPings.length - 1; j >= 0; j--) {
        var sp = scannerPings[j];
        sp.radius += dtSec * 95;
        sp.alpha = Math.max(0, 1.0 - (sp.radius / sp.maxRadius));
        if (sp.radius >= sp.maxRadius) scannerPings.splice(j, 1);
    }

    if (!config.containmentEnabled()) return;

    var snap = colonyMod.getSnapshot();
    if (!snap) return;

    // 0. Per-frame idle support patrol for uncommanded Sterilizer Drones (respects RTS orders!)
    tickAutonomousSterilizerDrones(snap);

    // 1. Pylon & Cryo-Dome pulse timer (4.0s independent cadence)
    pylonTickAccum += dtSec;
    if (pylonTickAccum >= 4.0) {
        pylonTickAccum -= 4.0;
        if (pylonTickAccum >= 4.0) pylonTickAccum = 0;
        pulseQuarantinePylons(snap);
        pulseCryoDomes(snap);
    }

    // 2. Bio-Containment Bulkhead counterburn timer (0.40s independent cadence)
    wallTickAccum += dtSec;
    if (wallTickAccum >= 0.40) {
        wallTickAccum -= 0.40;
        if (wallTickAccum >= 0.40) wallTickAccum = 0;
        tickBulkheadCounterburn(snap);
    }

    // 3. Quarantine Vanguard unit purification timer (1.4s independent cadence — never reset by scanners!)
    unitPurifyAccum += dtSec;
    if (unitPurifyAccum >= 1.4) {
        unitPurifyAccum -= 1.4;
        if (unitPurifyAccum >= 1.4) unitPurifyAccum = 0;
        tickQuarantineUnits(snap);
    }

    // 4. Quarantine Scanner sweep timer (5.5s independent cadence)
    scannerTickAccum += dtSec;
    if (scannerTickAccum >= 5.5) {
        scannerTickAccum -= 5.5;
        if (scannerTickAccum >= 5.5) scannerTickAccum = 0;
        sweepQuarantineScanners(snap);
    }
}

function drawContainmentEffects() {
    if (!Vars.state.isPlaying()) return;
    if (pulseRings.length === 0 && scannerPings.length === 0) return;

    try {
        var cam = Core.camera;
        if (!cam) return;
        var camX = cam.position.x;
        var camY = cam.position.y;
        var halfW = cam.width * 0.5 + 140;
        var halfH = cam.height * 0.5 + 140;

        if (pulseRings.length > 0) {
            Draw.z(Layer.effect);
            Draw.color(Pal.lancerLaser);
            for (var i = 0; i < pulseRings.length; i++) {
                var r = pulseRings[i];
                if (Math.abs(r.x - camX) > halfW || Math.abs(r.y - camY) > halfH) continue;
                Draw.alpha(r.alpha * 0.75);
                Lines.stroke(2.5 * r.alpha + 0.5);
                Lines.circle(r.x, r.y, r.radius);
            }
        }

        // Draw Quarantine Scanner radar pings above fog/overlay layer so players see incubator targets clearly!
        if (scannerPings.length > 0) {
            Draw.z(Layer.overlayUI);
            for (var j = 0; j < scannerPings.length; j++) {
                var sp = scannerPings[j];
                if (Math.abs(sp.x - camX) > halfW || Math.abs(sp.y - camY) > halfH) continue;
                Draw.color(sp.isBoss ? Pal.neoplasm1 : Pal.lancerLaser);
                Draw.alpha(sp.alpha * 0.9);
                Lines.stroke(3.0 * sp.alpha + 0.8);
                Lines.circle(sp.x, sp.y, sp.radius);
                Lines.poly(sp.x, sp.y, 4, sp.radius * 0.45, 45);
            }
        }

        Lines.stroke(1);
        Draw.reset();
    } catch (e) {
        // Never crash render loop
    }
}

function resetWorld() {
    pulseRings = [];
    scannerPings = [];
    alertedPodIds = {};
    wallTickAccum = 0;
    bulkheadCursor = 0;
    pylonTickAccum = 0;
    scannerTickAccum = 0;
    unitPurifyAccum = 0;
}

module.exports = {
    updateContainment: updateContainment,
    drawContainmentEffects: drawContainmentEffects,
    resetWorld: resetWorld
};
