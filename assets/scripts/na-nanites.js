// Neoplasm: Living Infection + Apex - Quarantine Nanites & Nanite Swarm System (v2.5.3)
// 1. Nanite Swarm Hive (nanite-dispenser): periodically deploys bursts of 2 autonomous Quarantine Nanites
//    (1.5x faster when boosted with Silicon), hard-capped cleanly at 28 active nanites per team.
// 2. Self-Replicating Nanites: enemy Neoplasm units & organs destroyed while afflicted with Nanite Dissolution
//    or within 115px of friendly Nanites/Swarms self-assemble 1 fresh Quarantine Nanite on the spot!
// 3. Autonomous Micro-Nanite Hunt & Cohesion: idle Quarantine Nanites seek nearby Neoplasm cords, organs,
//    Vascular Creep, and bio-units — or orbit & repair friendly Nanite Swarms / Bulwark Wardens when clear.
// 4. Active Nanite Swarm Cloud (96px radius around each Nanite Swarm): scrubs creep, dissolves Neoplasm cords,
//    organs & bio-units, strips Adrenal Frenzy, cleanses allies, repairs buildings, and renders swirling
//    silver-cyan pixel swarm particles (camera-culled, zero per-frame allocations).
// Strictly ES5 / Rhino / Mindustry 160.7+ / Android 14+ safe.

var config = require("na-config");
var colonyMod = require("na-colony");
var evoMod = require("na-evolution");
var creepMod = require("na-creep");
var unitInfectMod = require("na-unit-infect");

var MAX_NANITES_PER_TEAM = 28;
var HIVE_DEPLOY_INTERVAL_SEC = 12.0;
var PKT_NANITE_SYNC = "rm-nanite-sync";
var BIO_STATIC_CD_SEC = 14.0;
var BIO_STATIC_RAD_PX = 128;
var BIO_STATIC_SUPPRESS_SEC = 4.5;

var eventsHooked = false;
var naniteNetInit = false;
var hiveAccum = 0;
var swarmCloudAccum = 0;
var steerAccum = 0;
var bioStaticAccum = 0;
var naniteSyncAccum = 0;
var hadNaniteSync = false;
var hiveTimerById = {};         // bid -> seconds accumulated
var naniteTaskById = {};        // uid -> { wx, wy, assignedAt }
var bioStaticCdByKey = {};      // emitterKey -> Time.time ready tick
var disruptedZones = [];        // [{ x, y, r2, expireAt, team }]
var sparkRings = [];            // [{ x, y, radius, maxRadius, alpha, isBioStatic }]
var naniteBeams = [];           // [{ x1, y1, x2, y2, alpha }]

var cachedSwarmCleanseCons = null;
var ctxSwarm = null;
var ctxSwarmR2 = 0;
var cachedSnareStatus = null;
var cachedShockStatus = null;
var statusChecked = false;
var bioStaticColor = null;
var tmpVec = null;
var colNanoBright = null;
var colNanoMid = null;

function ensureVec() {
    if (!tmpVec) tmpVec = new Vec2();
    return tmpVec;
}

function ensureAuxStatuses() {
    if (statusChecked) return;
    statusChecked = true;
    try { cachedSnareStatus = Vars.content.statusEffect("restored-mind-snared-web"); } catch (e1) {}
}

function isUnitValid(u) {
    if (!u || u.dead || !u.type || !u.team) return false;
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

function isManualOrCommanded(u) {
    try {
        if (typeof u.isPlayer === "function" && u.isPlayer()) return true;
        if (typeof u.isCommandable === "function" && u.isCommandable()) {
            var cmd = u.command();
            if (cmd && (cmd.targetPos != null || cmd.attackTarget != null)) return true;
        }
    } catch (eC) {}
    return false;
}

function countTeamNanites(team) {
    var refs = colonyMod.refs;
    if (!team || !refs.naniteUnit) return 0;
    try {
        return team.data().countType(refs.naniteUnit) | 0;
    } catch (eC) {}
    var snap = colonyMod.getSnapshot();
    var list = (snap && snap.quarantineNanites) ? snap.quarantineNanites : [];
    var cnt = 0;
    for (var i = 0; i < list.length; i++) {
        if (isUnitValid(list[i]) && list[i].team === team) cnt++;
    }
    return cnt;
}

function spawnNaniteAt(team, wx, wy) {
    var refs = colonyMod.refs;
    if (!team || !refs.naniteUnit) return null;
    if (countTeamNanites(team) >= MAX_NANITES_PER_TEAM) return null;
    try {
        if (refs.naniteUnit.isBanned && refs.naniteUnit.isBanned()) return null;
        var ang = Math.random() * 6.283;
        var sx = Math.max(16, Math.min(Vars.world.unitWidth() - 16, wx + Math.cos(ang) * 12));
        var sy = Math.max(16, Math.min(Vars.world.unitHeight() - 16, wy + Math.sin(ang) * 12));
        var u = refs.naniteUnit.spawn(team, sx, sy);
        if (u && !u.dead) {
            if (sparkRings.length < 22) {
                sparkRings.push({ x: sx, y: sy, radius: 4, maxRadius: 28, alpha: 0.95 });
            }
            return u;
        }
    } catch (eSp) {}
    return null;
}

function getSwarmCleanseCons() {
    if (cachedSwarmCleanseCons) return cachedSwarmCleanseCons;
    cachedSwarmCleanseCons = cons(function(ally) {
        var sw = ctxSwarm;
        if (!sw || !isUnitValid(ally) || ally.team !== sw.team) return;
        var dx = ally.x - sw.x;
        var dy = ally.y - sw.y;
        if (dx * dx + dy * dy > ctxSwarmR2) return;
        var refs = colonyMod.refs;
        if (refs.rotStatus && ally.unapply) ally.unapply(refs.rotStatus);
        if (cachedSnareStatus && ally.unapply) ally.unapply(cachedSnareStatus);
        if (refs.hematoDrainStatus && ally.unapply) ally.unapply(refs.hematoDrainStatus);
        if (refs.dormantSporesStatus && ally.unapply) ally.unapply(refs.dormantSporesStatus);
        unitInfectMod.cleanseUnit(ally, 0.35);
    });
    return cachedSwarmCleanseCons;
}

// ==============================================================================
// 1. NANITE SWARM HIVE DISPENSERS
// ==============================================================================
function updateNaniteHives(snap, dtSec) {
    var hives = snap.naniteDispensers || [];
    if (hives.length === 0) return;

    var seen = {};
    var siliconItem = null;
    try { siliconItem = Vars.content.item("silicon"); } catch (eSi) {}
    var hasEnemyNeo = !!((snap.allNeoplasmBuilds && snap.allNeoplasmBuilds.length > 0) ||
                         (snap.bioUnits && snap.bioUnits.length > 0));

    for (var i = 0; i < hives.length; i++) {
        var hv = hives[i];
        if (!isBuildValid(hv)) continue;
        if (hv.efficiency !== undefined && hv.efficiency < 0.25) continue;

        var bid = hv.id;
        seen[bid] = true;

        var hasSil = !!(siliconItem && hv.items && hv.items.get(siliconItem) >= 1);
        var rate = hasSil ? 1.50 : 1.0;
        hiveTimerById[bid] = (hiveTimerById[bid] || 0) + dtSec * rate;
        if (hiveTimerById[bid] < HIVE_DEPLOY_INTERVAL_SEC) continue;

        var curCnt = countTeamNanites(hv.team);
        var targetCap = hasEnemyNeo ? MAX_NANITES_PER_TEAM : 6;
        if (curCnt >= targetCap) {
            hiveTimerById[bid] = HIVE_DEPLOY_INTERVAL_SEC * 0.7;
            continue;
        }

        hiveTimerById[bid] = 0;
        if (hasSil && hv.items) {
            try { hv.items.remove(siliconItem, 1); } catch (eRm) {}
        }

        var spawned = 0;
        for (var k = 0; k < 2 && (curCnt + spawned) < targetCap; k++) {
            if (spawnNaniteAt(hv.team, hv.x, hv.y)) spawned++;
        }
        if (spawned > 0 && sparkRings.length < 22) {
            sparkRings.push({ x: hv.x, y: hv.y, radius: 10, maxRadius: 56, alpha: 0.95 });
        }
    }

    for (var k2 in hiveTimerById) {
        if (!Object.prototype.hasOwnProperty.call(hiveTimerById, k2)) continue;
        if (!seen[k2]) delete hiveTimerById[k2];
    }
}

// ==============================================================================
// 2. ACTIVE NANITE SWARM CLOUDS (96px SWARM ENVELOPE AROUND EACH NANITE SWARM)
// ==============================================================================
function updateNaniteSwarmClouds(snap) {
    var swarms = snap.naniteSwarms || [];
    if (swarms.length === 0) return;

    ensureAuxStatuses();
    var refs = colonyMod.refs;
    var neoBuilds = snap.allNeoplasmBuilds || [];
    var bioUnits = snap.bioUnits || [];
    var ts = Vars.tilesize;
    var r = 96;
    var r2 = r * r;

    for (var i = 0; i < swarms.length; i++) {
        var sw = swarms[i];
        if (!isUnitValid(sw)) continue;

        // Scrub enemy Vascular Creep & cauterize soil under the swarm cloud
        creepMod.scrubCreepRadius(sw.x, sw.y, r, sw.team, true);
        colonyMod.cauterizeTile(Math.floor(sw.x / ts), Math.floor(sw.y / ts), 180);

        // Dismantle enemy Neoplasm cords & organs inside the swarm cloud
        for (var b = 0; b < neoBuilds.length; b++) {
            var nb = neoBuilds[b];
            if (!isBuildValid(nb) || nb.team === sw.team) continue;
            var bdx = nb.x - sw.x;
            var bdy = nb.y - sw.y;
            if (bdx * bdx + bdy * bdy <= r2) {
                var isCord = (nb.block === refs.cordBlock);
                var cResB = evoMod.getContainmentResist(nb.team);
                var cVulnB = evoMod.getContainmentVulnerability(nb.team);
                var bMit = Math.max(0.55, (1.0 - cResB * 0.70) * cVulnB);
                nb.damage((isCord ? 26 : 14) * bMit);
                if (naniteBeams.length < 18 && Math.random() < 0.45) {
                    naniteBeams.push({ x1: sw.x, y1: sw.y, x2: nb.x, y2: nb.y, alpha: 0.90 });
                }
                evoMod.recordPressure(nb.team, "containment", isCord ? 0.16 : 0.40);
            }
        }

        // Dissolve enemy Neoplasm bio-units inside the swarm cloud
        for (var u = 0; u < bioUnits.length; u++) {
            var bu = bioUnits[u];
            if (!isUnitValid(bu) || bu.team === sw.team) continue;
            var udx = bu.x - sw.x;
            var udy = bu.y - sw.y;
            if (udx * udx + udy * udy <= r2) {
                var cResU = evoMod.getContainmentResist(bu.team);
                var cVulnU = evoMod.getContainmentVulnerability(bu.team);
                var uMit = Math.max(0.52, (1.0 - cResU * 0.65) * cVulnU);
                bu.damage(Math.max(6, 20 * uMit));
                if (refs.frenzyStatus && bu.unapply) {
                    try { bu.unapply(refs.frenzyStatus); } catch (eFr) {}
                }
                if (refs.naniteDissolutionStatus && bu.apply) {
                    try { bu.apply(refs.naniteDissolutionStatus, 260); } catch (eNd) {}
                }
                if (naniteBeams.length < 18 && Math.random() < 0.50) {
                    naniteBeams.push({ x1: sw.x, y1: sw.y, x2: bu.x, y2: bu.y, alpha: 0.95 });
                }
                evoMod.recordPressure(bu.team, "containment", 0.50);
            }
        }

        // Cleanse friendly units & scrub progressive infection inside the swarm cloud
        if (Groups && Groups.unit) {
            ctxSwarm = sw;
            ctxSwarmR2 = r2;
            try {
                Groups.unit.intersect(sw.x - r, sw.y - r, r * 2, r * 2, getSwarmCleanseCons());
            } catch (eCl) {}
        }

        // Repair damaged friendly bulkheads nearby
        var bks = snap.bulkheads || [];
        for (var bk = 0; bk < bks.length; bk++) {
            var wb = bks[bk];
            if (!isBuildValid(wb) || wb.team !== sw.team || wb.health >= wb.maxHealth) continue;
            var wdx = wb.x - sw.x;
            var wdy = wb.y - sw.y;
            if (wdx * wdx + wdy * wdy <= r2) {
                wb.heal(35);
                break;
            }
        }
    }
    ctxSwarm = null;
}

// ==============================================================================
// 3. AUTONOMOUS MICRO-NANITE HUNT & COHESION CONTROLLER
// ==============================================================================
function pickNaniteTarget(u, snap) {
    var team = u.team;
    var best = null;
    var bestD2 = 420 * 420;

    // Priority 1: Enemy Neoplasm bio-units within 420px
    var bio = snap.bioUnits || [];
    for (var i = 0; i < bio.length; i++) {
        var bu = bio[i];
        if (!isUnitValid(bu) || bu.team === team) continue;
        var dx = bu.x - u.x;
        var dy = bu.y - u.y;
        var d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
            bestD2 = d2;
            best = { wx: bu.x, wy: bu.y };
        }
    }
    if (best) return best;

    // Priority 2: Enemy Neoplasm organs / cords within 480px
    var neoBuilds = snap.allNeoplasmBuilds || [];
    var step = Math.max(1, Math.floor(neoBuilds.length / 40));
    bestD2 = 480 * 480;
    for (var j = 0; j < neoBuilds.length; j += step) {
        var nb = neoBuilds[j];
        if (!isBuildValid(nb) || nb.team === team) continue;
        var bdx = nb.x - u.x;
        var bdy = nb.y - u.y;
        var bd2 = bdx * bdx + bdy * bdy;
        if (bd2 < bestD2) {
            bestD2 = bd2;
            best = { wx: nb.x, wy: nb.y };
        }
    }
    if (best) return best;

    // Priority 3: Sampled enemy Vascular Creep
    if (typeof creepMod.sampleCreepPoints === "function") {
        var cPts = creepMod.sampleCreepPoints(16, team);
        for (var ci = 0; ci < cPts.length; ci++) {
            var cp = cPts[ci];
            var cdx = cp.wx - u.x;
            var cdy = cp.wy - u.y;
            var cd2 = cdx * cdx + cdy * cdy;
            if (cd2 < bestD2) {
                bestD2 = cd2;
                best = { wx: cp.wx, wy: cp.wy };
            }
        }
    }
    if (best) return best;

    // Priority 4: Rally & escort friendly Nanite Swarm or Bulwark Warden!
    var escorts = (snap.naniteSwarms && snap.naniteSwarms.length > 0) ? snap.naniteSwarms : (snap.bulwarkWardens || []);
    for (var ei = 0; ei < escorts.length; ei++) {
        var es = escorts[ei];
        if (!isUnitValid(es) || es.team !== team) continue;
        var ang = (u.id * 1.13) + Time.time * 0.04;
        return { wx: es.x + Math.cos(ang) * 34, wy: es.y + Math.sin(ang) * 34 };
    }
    return null;
}

function updateNaniteSwarmSteering(snap) {
    var nanites = snap.quarantineNanites || [];
    if (nanites.length === 0) return;

    var v = ensureVec();
    var now = Time.time;
    var seen = {};

    for (var i = 0; i < nanites.length; i++) {
        var u = nanites[i];
        if (!isUnitValid(u)) continue;
        var uid = u.id;
        seen[uid] = true;

        // Micro-scrub creep immediately beneath each nanite
        creepMod.scrubCreepRadius(u.x, u.y, 18, u.team, true);

        if (isManualOrCommanded(u)) {
            delete naniteTaskById[uid];
            continue;
        }

        var task = naniteTaskById[uid];
        if (!task || (now - task.assignedAt) > 150) {
            var tgt = pickNaniteTarget(u, snap);
            if (!tgt) {
                delete naniteTaskById[uid];
                continue;
            }
            task = { wx: tgt.wx, wy: tgt.wy, assignedAt: now };
            naniteTaskById[uid] = task;
        }

        // Orbit-swarm tightly around target at ~36px instead of clumping on a single pixel
        var orbitAng = now * 0.09 + (uid & 31) * 0.65;
        var gx = task.wx + Math.cos(orbitAng) * 34;
        var gy = task.wy + Math.sin(orbitAng) * 34;
        var dx = gx - u.x;
        var dy = gy - u.y;
        if (dx * dx + dy * dy > 14 * 14) {
            try {
                var spd = (u.type && u.type.speed) ? u.type.speed : 3.35;
                v.set(dx, dy).setLength(spd * 0.96);
                if (typeof u.movePref === "function") u.movePref(v);
                else if (typeof u.moveAt === "function") u.moveAt(v);
            } catch (eMv) {}
        }
    }

    for (var k in naniteTaskById) {
        if (!Object.prototype.hasOwnProperty.call(naniteTaskById, k)) continue;
        if (!seen[k]) delete naniteTaskById[k];
    }
}

// ==============================================================================
// 4. SELF-REPLICATING NANITE ASSEMBLY ON NEOPLASM KILLS
// ==============================================================================
function findNearbyFriendlyNaniteTeam(wx, wy, excludeTeam, snap, radPx) {
    var r2 = radPx * radPx;
    var swarms = (snap && snap.naniteSwarms) ? snap.naniteSwarms : [];
    for (var i = 0; i < swarms.length; i++) {
        var sw = swarms[i];
        if (!isUnitValid(sw) || sw.team === excludeTeam) continue;
        var dx = sw.x - wx;
        var dy = sw.y - wy;
        if (dx * dx + dy * dy <= r2) return sw.team;
    }
    var nanites = (snap && snap.quarantineNanites) ? snap.quarantineNanites : [];
    for (var j = 0; j < nanites.length; j++) {
        var n = nanites[j];
        if (!isUnitValid(n) || n.team === excludeTeam) continue;
        var ndx = n.x - wx;
        var ndy = n.y - wy;
        if (ndx * ndx + ndy * ndy <= r2) return n.team;
    }
    return null;
}

function isReplicationSuppressedAt(wx, wy, repTeam) {
    var now = Time.time;
    for (var i = disruptedZones.length - 1; i >= 0; i--) {
        var z = disruptedZones[i];
        if (!z || now >= z.expireAt) {
            disruptedZones.splice(i, 1);
            continue;
        }
        if (repTeam && z.team === repTeam) continue;
        var dx = wx - z.x;
        var dy = wy - z.y;
        if (dx * dx + dy * dy <= z.r2) return true;
    }
    return false;
}

function isBioStaticEligibleUnit(u, refs) {
    if (!u || !u.type) return false;
    var ut = u.type;
    return ut === refs.riftSovereignUnit || ut === refs.leviathanUnit ||
           ut === refs.colossusUnit || ut === refs.matriarchUnit ||
           ut === refs.weaverUnit || ut === refs.behemothUnit || ut === refs.palliumUnit;
}

function triggerBioStaticPulse(wx, wy, neoTeam, snap) {
    if (!neoTeam || !snap) return false;
    var r2 = BIO_STATIC_RAD_PX * BIO_STATIC_RAD_PX;
    var nans = snap.quarantineNanites || [];
    var swarms = snap.naniteSwarms || [];
    var hitAny = false;

    if (!cachedShockStatus) {
        try { cachedShockStatus = Vars.content.statusEffect("restored-mind-bio-shocked"); } catch (eSh) {}
    }

    for (var i = 0; i < nans.length; i++) {
        var nu = nans[i];
        if (!isUnitValid(nu) || nu.team === neoTeam) continue;
        var dx = nu.x - wx;
        var dy = nu.y - wy;
        if (dx * dx + dy * dy <= r2) {
            hitAny = true;
            if (cachedShockStatus && nu.apply) {
                try { nu.apply(cachedShockStatus, 120); } catch (eAp1) {}
            }
        }
    }
    for (var j = 0; j < swarms.length; j++) {
        var sw = swarms[j];
        if (!isUnitValid(sw) || sw.team === neoTeam) continue;
        var sdx = sw.x - wx;
        var sdy = sw.y - wy;
        if (sdx * sdx + sdy * sdy <= r2) {
            hitAny = true;
            if (typeof sw.shield === "number" && sw.shield > 0) {
                sw.shield = Math.max(0, sw.shield - 140);
            }
            if (cachedShockStatus && sw.apply) {
                try { sw.apply(cachedShockStatus, 90); } catch (eAp2) {}
            }
        }
    }
    if (!hitAny) return false;

    if (disruptedZones.length >= 16) disruptedZones.shift();
    disruptedZones.push({
        x: wx,
        y: wy,
        r2: r2,
        expireAt: Time.time + BIO_STATIC_SUPPRESS_SEC * 60.0,
        team: neoTeam
    });
    if (sparkRings.length < 24) {
        sparkRings.push({ x: wx, y: wy, radius: 14, maxRadius: BIO_STATIC_RAD_PX, alpha: 1.0, isBioStatic: true });
    }
    return true;
}

function updateBioStaticPulses(snap) {
    if (!snap || !snap.teamList || snap.teamList.length === 0) return;
    var nans = snap.quarantineNanites || [];
    var swarms = snap.naniteSwarms || [];
    if (nans.length === 0 && swarms.length === 0) return;

    var refs = colonyMod.refs;
    var now = Time.time;
    var cdTicks = BIO_STATIC_CD_SEC * 60.0;

    var evolvedByTid = {};
    for (var ti = 0; ti < snap.teamList.length; ti++) {
        var col = snap.teamList[ti];
        if (!col || !col.team) continue;
        var contT = evoMod.getTraitTier(col.team, "containment");
        var swT = evoMod.getTraitTier(col.team, "swarm");
        if (contT >= 2 || swT >= 3) {
            evolvedByTid[String(col.team.id)] = true;
            var main = col.components && col.components[0];
            var beacons = (main && main.sporeBeacons) ? main.sporeBeacons : [];
            for (var bi = 0; bi < beacons.length; bi++) {
                var bb = beacons[bi];
                if (!isBuildValid(bb)) continue;
                var bKey = "b" + bb.id;
                if ((bioStaticCdByKey[bKey] || 0) > now) continue;
                if (triggerBioStaticPulse(bb.x, bb.y, col.team, snap)) {
                    bioStaticCdByKey[bKey] = now + cdTicks;
                }
            }
        }
    }

    var bio = snap.bioUnits || [];
    for (var ui = 0; ui < bio.length; ui++) {
        var bu = bio[ui];
        if (!isUnitValid(bu) || !bu.team) continue;
        var isRiftSov = !!(refs.riftSovereignUnit && bu.type === refs.riftSovereignUnit);
        if (!isRiftSov && !evolvedByTid[String(bu.team.id)]) continue;
        if (!isRiftSov && !isBioStaticEligibleUnit(bu, refs)) continue;
        var uKey = "u" + bu.id;
        if ((bioStaticCdByKey[uKey] || 0) > now) continue;
        if (triggerBioStaticPulse(bu.x, bu.y, bu.team, snap)) {
            bioStaticCdByKey[uKey] = now + (isRiftSov ? (cdTicks * 0.78) : cdTicks);
        }
    }
}

function hookNaniteReplicationEvents() {
    if (eventsHooked) return;
    eventsHooked = true;

    try {
        if (typeof UnitDestroyEvent !== "undefined") {
            Events.on(UnitDestroyEvent, function(e) {
                if (Vars.net && Vars.net.client()) return;
                if (!config.containmentEnabled() || !config.nanitesEnabled()) return;
                if (!e || !e.unit || !e.unit.type || !e.unit.team) return;
                var u = e.unit;
                delete naniteTaskById[u.id];

                var nm = String(u.type.name || "");
                if (!colonyMod.isNeoplasmBioUnitName(nm)) return;

                var refs = colonyMod.refs;
                var hasDissolve = !!(refs.naniteDissolutionStatus && u.hasEffect && u.hasEffect(refs.naniteDissolutionStatus));
                var snap = colonyMod.getSnapshot();
                var repTeam = findNearbyFriendlyNaniteTeam(u.x, u.y, u.team, snap, 130);
                if (!repTeam && hasDissolve) {
                    repTeam = findNearbyFriendlyNaniteTeam(u.x, u.y, u.team, snap, 420);
                }
                if (!repTeam) return;
                try { evoMod.recordPressure(u.team, "containment", hasDissolve ? 1.4 : 0.7); } catch (eEvU) {}
                if (isReplicationSuppressedAt(u.x, u.y, repTeam)) return;
                if (Math.random() <= (hasDissolve ? 0.48 : 0.25)) {
                    spawnNaniteAt(repTeam, u.x, u.y);
                }
            });
        }
    } catch (eU) {
        Log.err("[NeoplasmNanites] UnitDestroyEvent hook error: " + eU);
    }

    try {
        if (typeof BlockDestroyEvent !== "undefined") {
            Events.on(BlockDestroyEvent, function(e) {
                if (Vars.net && Vars.net.client()) return;
                if (!config.containmentEnabled() || !config.nanitesEnabled()) return;
                if (!e || !e.tile || !e.tile.build || !e.tile.build.block) return;
                var b = e.tile.build;
                if (!colonyMod.isNeoplasmOrgan(b.block)) return;
                var snap = colonyMod.getSnapshot();
                var repTeam = findNearbyFriendlyNaniteTeam(b.x, b.y, b.team, snap, 115);
                if (!repTeam) return;
                try { evoMod.recordPressure(b.team, "containment", 0.9); } catch (eEvB) {}
                if (isReplicationSuppressedAt(b.x, b.y, repTeam)) return;
                if (Math.random() <= 0.22) {
                    spawnNaniteAt(repTeam, b.x, b.y);
                }
            });
        }
    } catch (eB) {
        Log.err("[NeoplasmNanites] BlockDestroyEvent hook error: " + eB);
    }
}

// ==============================================================================
// MULTIPLAYER CLIENT VISUAL SYNC (rm-nanite-sync)
// ==============================================================================
function sendNaniteSync(emptyClear) {
    if (!Vars.net || !Vars.net.server()) return;
    try {
        var rParts = [];
        var bParts = [];
        if (!emptyClear) {
            var rLim = Math.min(sparkRings.length, 10);
            for (var i = 0; i < rLim; i++) {
                var rg = sparkRings[i];
                if (!rg || rg.alpha <= 0.15) continue;
                rParts.push(Math.round(rg.x) + "," + Math.round(rg.y) + "," + Math.round(rg.maxRadius) + "," + (rg.isBioStatic ? "1" : "0"));
            }
            var bLim = Math.min(naniteBeams.length, 12);
            for (var j = 0; j < bLim; j++) {
                var bm = naniteBeams[j];
                if (!bm || bm.alpha <= 0.15) continue;
                bParts.push(Math.round(bm.x1) + "," + Math.round(bm.y1) + "," + Math.round(bm.x2) + "," + Math.round(bm.y2));
            }
        }
        Call.clientPacketUnreliable(PKT_NANITE_SYNC, rParts.join(";") + "|" + bParts.join(";"));
    } catch (eNs) {}
}

function applyNaniteSyncPacket(payload) {
    if (!Vars.net || !Vars.net.client()) return;
    if (!payload) return;
    var str = String(payload);
    if (str.length === 0) return;
    var segs = str.split("|");
    if (segs[0] && segs[0].length > 0) {
        var rItems = segs[0].split(";");
        for (var i = 0; i < rItems.length; i++) {
            var f = rItems[i].split(",");
            if (f.length < 4) continue;
            if (sparkRings.length < 24) {
                sparkRings.push({ x: Number(f[0]), y: Number(f[1]), radius: 12, maxRadius: Math.max(24, Number(f[2])), alpha: 0.95, isBioStatic: (f[3] === "1") });
            }
        }
    }
    if (segs.length > 1 && segs[1] && segs[1].length > 0) {
        var bItems = segs[1].split(";");
        for (var j = 0; j < bItems.length; j++) {
            var bf = bItems[j].split(",");
            if (bf.length < 4) continue;
            if (naniteBeams.length < 20) {
                naniteBeams.push({ x1: Number(bf[0]), y1: Number(bf[1]), x2: Number(bf[2]), y2: Number(bf[3]), alpha: 0.90 });
            }
        }
    }
}

// ==============================================================================
// LIFECYCLE & CAMERA-CULLED SWARM PARTICLE RENDERER
// ==============================================================================
function initNanites() {
    hookNaniteReplicationEvents();
    if (naniteNetInit) return;
    naniteNetInit = true;
    try {
        if (typeof Vars !== "undefined" && Vars.netClient && typeof Vars.netClient.addPacketHandler === "function") {
            Vars.netClient.addPacketHandler(PKT_NANITE_SYNC, cons(function(payload) {
                applyNaniteSyncPacket(payload);
            }));
        }
    } catch (eNet) {}
}

function updateNanites() {
    if (!Vars.state || !Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;
    var dtSec = Time.delta / 60.0;
    if (dtSec <= 0) return;

    for (var ri = sparkRings.length - 1; ri >= 0; ri--) {
        var r = sparkRings[ri];
        r.radius += dtSec * (r.isBioStatic ? 175 : 120);
        r.alpha = Math.max(0, 1.0 - (r.radius / r.maxRadius));
        if (r.radius >= r.maxRadius) sparkRings.splice(ri, 1);
    }
    for (var bi = naniteBeams.length - 1; bi >= 0; bi--) {
        naniteBeams[bi].alpha -= dtSec * 2.2;
        if (naniteBeams[bi].alpha <= 0) naniteBeams.splice(bi, 1);
    }

    if (Vars.net && Vars.net.client()) return;
    if (!config.containmentEnabled() || !config.nanitesEnabled()) return;

    var snap = colonyMod.getSnapshot();
    if (!snap) return;

    hiveAccum += dtSec;
    if (hiveAccum >= 1.2) {
        var hDt = hiveAccum;
        hiveAccum = 0;
        updateNaniteHives(snap, hDt);
    }

    swarmCloudAccum += dtSec;
    if (swarmCloudAccum >= 0.65) {
        swarmCloudAccum = 0;
        updateNaniteSwarmClouds(snap);
    }

    bioStaticAccum += dtSec;
    if (bioStaticAccum >= 1.4) {
        bioStaticAccum = 0;
        updateBioStaticPulses(snap);
    }

    steerAccum += dtSec;
    if (steerAccum >= 0.22) {
        steerAccum = 0;
        updateNaniteSwarmSteering(snap);
    }

    if (Vars.net && Vars.net.server()) {
        naniteSyncAccum += dtSec;
        if (naniteSyncAccum >= 0.85) {
            naniteSyncAccum = 0;
            if (sparkRings.length > 0 || naniteBeams.length > 0) {
                sendNaniteSync(false);
                hadNaniteSync = true;
            } else if (hadNaniteSync) {
                sendNaniteSync(true);
                hadNaniteSync = false;
            }
        }
    }
}

function drawNaniteEffects() {
    if (!Vars.state || !Vars.state.isPlaying()) return;
    var snap = colonyMod.getSnapshot();
    var swarms = (snap && snap.naniteSwarms) ? snap.naniteSwarms : [];
    if (swarms.length === 0 && sparkRings.length === 0 && naniteBeams.length === 0) return;

    try {
        var cam = Core.camera;
        if (!cam) return;
        var camX = cam.position.x;
        var camY = cam.position.y;
        var halfW = cam.width * 0.5 + 120;
        var halfH = cam.height * 0.5 + 120;
        var nowT = Time.time;

        if (!colNanoBright) {
            try { colNanoBright = Color.valueOf("e4feff"); } catch (eC1) { colNanoBright = Pal.lancerLaser; }
        }
        if (!colNanoMid) {
            try { colNanoMid = Color.valueOf("5cc8e6"); } catch (eC2) { colNanoMid = Pal.lancerLaser; }
        }

        // 1. Live swirling micro-particle Nanite Swarm cloud around each Nanite Swarm unit!
        if (swarms.length > 0) {
            Draw.z(Layer.flyingUnit + 0.35);
            for (var i = 0; i < swarms.length; i++) {
                var sw = swarms[i];
                if (!isUnitValid(sw)) continue;
                if (Math.abs(sw.x - camX) > halfW || Math.abs(sw.y - camY) > halfH) continue;

                // Subtle silver-cyan perimeter halo
                Draw.color(colNanoMid);
                Draw.alpha(0.22);
                Lines.stroke(1.1);
                Lines.circle(sw.x, sw.y, 46 + Math.sin(nowT * 0.08 + sw.id) * 3.0);

                // 14 crisp orbiting pixel-nanite sparks in 2 counter-rotating rings!
                for (var p = 0; p < 14; p++) {
                    var dir = (p % 2 === 0) ? 1.0 : -1.25;
                    var spd = (p % 2 === 0) ? 0.075 : 0.055;
                    var ang = nowT * spd * dir + (p * 0.4488) + (sw.id & 7);
                    var rad = (p % 2 === 0) ? (22 + (p % 3) * 8) : (36 + (p % 3) * 11);
                    var px = sw.x + Math.cos(ang) * rad;
                    var py = sw.y + Math.sin(ang) * rad;
                    Draw.color((p % 3 === 0) ? colNanoBright : colNanoMid);
                    Draw.alpha(0.82);
                    Fill.square(px, py, (p % 3 === 0) ? 1.9 : 1.4, ang * 57.3);
                }
            }
        }

        // 2. Micro-disassembler beams
        if (naniteBeams.length > 0) {
            Draw.z(Layer.effect + 0.45);
            Draw.color(colNanoBright);
            for (var bi = 0; bi < naniteBeams.length; bi++) {
                var bm = naniteBeams[bi];
                if (Math.abs(bm.x1 - camX) > halfW && Math.abs(bm.x2 - camX) > halfW) continue;
                Draw.alpha(bm.alpha * 0.72);
                Lines.stroke(1.4 * bm.alpha + 0.4);
                Lines.line(bm.x1, bm.y1, bm.x2, bm.y2);
            }
        }

        // 3. Replication / Deployment & Bio-Static Pulse Rings
        if (sparkRings.length > 0) {
            if (!bioStaticColor) {
                try { bioStaticColor = Color.valueOf("c370c9"); } catch (eBc) { bioStaticColor = Pal.neoplasm1; }
            }
            Draw.z(Layer.effect + 0.55);
            for (var ri = 0; ri < sparkRings.length; ri++) {
                var rg = sparkRings[ri];
                if (Math.abs(rg.x - camX) > halfW + rg.radius || Math.abs(rg.y - camY) > halfH + rg.radius) continue;
                Draw.color(rg.isBioStatic ? bioStaticColor : colNanoBright);
                Draw.alpha(rg.alpha * 0.85);
                Lines.stroke((rg.isBioStatic ? 2.6 : 1.8) * rg.alpha + 0.5);
                Lines.poly(rg.x, rg.y, rg.isBioStatic ? 8 : 6, rg.radius, nowT * 1.6);
            }
        }

        Lines.stroke(1);
        Draw.reset();
    } catch (eDraw) {}
}

function exportPersistState() {
    var snap = colonyMod.getSnapshot();
    var hives = (snap && snap.naniteHives) ? snap.naniteHives : [];
    var out = [];
    for (var i = 0; i < hives.length; i++) {
        var hb = hives[i];
        if (!isBuildValid(hb) || !hb.tile) continue;
        var tm = hiveTimerById[String(hb.id)] || 0;
        if (tm >= 1.0) out.push([hb.tile.x, hb.tile.y, Math.round(tm * 10) / 10]);
    }
    return out.length > 0 ? out : null;
}

function importPersistState(arr) {
    if (!arr || !arr.length || !Vars.world) return;
    for (var i = 0; i < arr.length; i++) {
        var e = arr[i];
        if (!e || e.length < 3) continue;
        var t = Vars.world.tile(Number(e[0]) | 0, Number(e[1]) | 0);
        if (t && t.build && !t.build.dead) {
            hiveTimerById[String(t.build.id)] = Math.max(0, Math.min(HIVE_DEPLOY_INTERVAL_SEC, Number(e[2]) || 0));
        }
    }
}

function resetWorld() {
    hiveTimerById = {};
    naniteTaskById = {};
    bioStaticCdByKey = {};
    disruptedZones = [];
    sparkRings = [];
    naniteBeams = [];
    hiveAccum = 0;
    swarmCloudAccum = 0;
    steerAccum = 0;
    bioStaticAccum = 0;
    naniteSyncAccum = 0;
    hadNaniteSync = false;
}

module.exports = {
    initNanites: initNanites,
    updateNanites: updateNanites,
    drawNaniteEffects: drawNaniteEffects,
    spawnNaniteAt: spawnNaniteAt,
    triggerBioStaticPulse: triggerBioStaticPulse,
    isReplicationSuppressedAt: isReplicationSuppressedAt,
    exportPersistState: exportPersistState,
    importPersistState: importPersistState,
    resetWorld: resetWorld
};
