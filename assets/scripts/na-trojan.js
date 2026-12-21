// Neoplasm: Living Infection + Apex - Infestation from Within (v2.5.8)
// Dual internal-infiltration mechanics with full Quarantine counterplay:
// 1. Retreating Trojan Unit Carriers:
//    - Erekir combat units (T1-T5) that build >= 26% infection in a skirmish and retreat out of
//      active Neoplasm pressure without Quarantine cleansing enter stealth Dormant Incubation.
//    - Hidden from standard bars unless revealed by a friendly Quarantine Scanner / Pylon / Antigen Lab.
//    - Incubates 1.45x faster deep inside friendly base infrastructure (Cores, Reactors, Factories).
//    - Standing inside Quarantine Pylons, Cryo-Domes, Antigen Labs, Cordon/Sterilizer Drones, or
//      Nanite Swarms scrubs the dormant spores and cures the unit cleanly.
//    - At 100% incubation (or death >= 55% un-cleansed), erupts inside the base: mutates the unit
//      into its real Infested counterpart, spawns Blight Mites, splashes Bio-Rot & Neoplasm puddles,
//      and injects +42% internal infestation into adjacent backline structures!
// 2. Contaminated Liquid Conduit Sabotage (Stage 2+):
//    - Enemy conduits/routers/junctions/bridges/pumps touched by Spore Infectors, adjacent Neoplasm
//      organs, or Neoplasm puddles inject traveling Conduit Spore Pulses downstream along connected pipes.
//    - Intercepted & sterilized by Quarantine Pylons, Cryo-Domes, Antigen Labs, or Cryofluid/Nitrogen.
//    - On reaching a fed turret, generator, reactor, fabricator, or tank, erupts from within:
//      injects +45% internal infestation, spills Neoplasm, deals 12% corrosion, and spawns a Blight Mite!
// Strictly ES5 / Rhino / Mindustry 160.7+ / Android 14+ safe (zero per-tick proxy allocations).

var config = require("na-config");
var colonyMod = require("na-colony");
var unitInfectMod = require("na-unit-infect");
var assimilateMod = require("na-assimilate");
var evoMod = require("na-evolution");
var campaignMod = require("na-campaign");
var audioMod = require("na-audio");

var PKT_TROJAN_SYNC = "rm-trojan-sync";
var MAX_TROJAN_UNITS_PER_TEAM = 6;
var MAX_CONDUIT_PULSES_PER_TEAM = 5;
var CONDUIT_LAUNCH_COOLDOWN_SEC = 18.0;
var CONDUIT_MAX_HOPS = 28;

var TIER_INCUBATION_SEC = [0, 22.0, 26.0, 30.0, 35.0, 40.0];

var CONDUIT_BLOCK_SET = {
    "reinforced-conduit": true,
    "reinforced-liquid-router": true,
    "reinforced-liquid-junction": true,
    "reinforced-bridge-conduit": true,
    "reinforced-pump": true,
    "conduit": true,
    "pulse-conduit": true,
    "plated-conduit": true,
    "liquid-router": true,
    "liquid-junction": true,
    "bridge-conduit": true,
    "mechanical-pump": true,
    "rotary-pump": true,
    "impulse-pump": true
};

var TANK_BLOCK_SET = {
    "reinforced-liquid-container": true,
    "reinforced-liquid-tank": true,
    "liquid-container": true,
    "liquid-tank": true
};

var peakProgById = {};       // uid -> { peak, neoTeam, uName, tier }
var trojanUnits = {};        // uid -> { unit, uName, tier, neoTeam, neoTid, prog, dur, revealed, warnedScan }
var conduitPulses = [];      // [{ build, x, y, prevX, prevY, hopLerp, ownerTeam, neoTeam, neoTid, hops, visited, revealed }]
var conduitCdByTeam = {};    // neoTid -> seconds remaining
var trojanRings = [];        // [{ x, y, radius, maxRadius, alpha, isCleanse }]

var clientTrojanUnits = [];  // [{ uid, prog }] (only revealed carriers!)
var clientConduitOrbs = [];  // [{ x, y, rev }]

var eventsHooked = false;
var netHooked = false;
var unitTickAccum = 0;
var conduitMoveAccum = 0;
var conduitScanAccum = 0;
var syncAccum = 0;
var hadSyncData = false;

var liqChecked = false;
var neoLiq = null;
var cryoLiq = null;
var nitroLiq = null;
var colAmber = null;
var colMagenta = null;
var colCyan = null;

var cachedRotSplashCons = null;
var ctxSplashTeam = null;
var ctxSplashX = 0;
var ctxSplashY = 0;
var ctxSplashR2 = 0;

function ensureLiquids() {
    if (liqChecked) return;
    liqChecked = true;
    try { neoLiq = Vars.content.liquid("neoplasm"); } catch (e1) {}
    try { cryoLiq = Vars.content.liquid("cryofluid"); } catch (e2) {}
    try { nitroLiq = Vars.content.liquid("nitrogen"); } catch (e3) {}
}

function isUnitValid(u) {
    if (!u || u.dead || !u.type || !u.team) return false;
    try {
        if (typeof u.isValid === "function" && !u.isValid()) return false;
    } catch (eV) {}
    return true;
}

function isBuildValid(b) {
    if (!b || b.dead || !b.tile || !b.block || !b.team) return false;
    try {
        if (typeof b.isValid === "function" && !b.isValid()) return false;
    } catch (eV) {}
    return true;
}

function normalizeUnitKey(u) {
    if (!u || !u.type || !u.type.name) return null;
    var raw = String(u.type.name);
    if (unitInfectMod.isErekirInfectableName(raw)) return raw;
    var dash = raw.lastIndexOf("-");
    if (dash >= 0) {
        var tail = raw.substring(dash + 1);
        if (unitInfectMod.isErekirInfectableName(tail)) return tail;
    }
    return null;
}

function showTrojanAlert(msg) {
    if (!config.alertsEnabled()) return;
    try {
        if (Vars.ui && Vars.ui.announce) {
            Vars.ui.announce(msg);
            return;
        }
    } catch (e1) {}
    try {
        if (Vars.ui && Vars.ui.showInfoFade) {
            Vars.ui.showInfoFade(msg);
        }
    } catch (e2) {}
}

function pushRing(wx, wy, maxR, isCleanse) {
    if (trojanRings.length >= 24) return;
    trojanRings.push({
        x: wx,
        y: wy,
        radius: 6,
        maxRadius: maxR || 64,
        alpha: 0.95,
        isCleanse: !!isCleanse
    });
}

function getRotSplashCons() {
    if (cachedRotSplashCons) return cachedRotSplashCons;
    cachedRotSplashCons = cons(function(u) {
        if (!ctxSplashTeam || !isUnitValid(u) || u.team === ctxSplashTeam) return;
        var dx = u.x - ctxSplashX;
        var dy = u.y - ctxSplashY;
        if (dx * dx + dy * dy > ctxSplashR2) return;
        var rotSt = colonyMod.refs.rotStatus;
        if (rotSt && u.apply) {
            try { u.apply(rotSt, 240); } catch (eAp) {}
        }
    });
    return cachedRotSplashCons;
}

function isCoveredByFriendlyScanner(wx, wy, team, snap) {
    if (!snap || !team) return false;
    var scanners = snap.scanners || [];
    for (var i = 0; i < scanners.length; i++) {
        var sc = scanners[i];
        if (!sc || !sc.build || sc.build.dead || sc.team !== team) continue;
        var dx = sc.x - wx;
        var dy = sc.y - wy;
        if (dx * dx + dy * dy <= 340 * 340) return true;
    }
    var pylons = snap.pylons || [];
    for (var p = 0; p < pylons.length; p++) {
        var py = pylons[p];
        if (!py || !py.build || py.build.dead || py.team !== team) continue;
        var pdx = py.x - wx;
        var pdy = py.y - wy;
        if (pdx * pdx + pdy * pdy <= 160 * 160) return true;
    }
    var labs = snap.antigenLabs || [];
    for (var l = 0; l < labs.length; l++) {
        var lb = labs[l];
        if (!isBuildValid(lb) || lb.team !== team) continue;
        var ldx = lb.x - wx;
        var ldy = lb.y - wy;
        if (ldx * ldx + ldy * ldy <= 220 * 220) return true;
    }
    return false;
}

function isInsideFriendlyCleanseAura(wx, wy, team, snap, includeMobile) {
    if (!snap || !team) return false;
    var pylons = snap.pylons || [];
    for (var i = 0; i < pylons.length; i++) {
        var py = pylons[i];
        if (!py || !py.build || py.build.dead || py.team !== team) continue;
        var dx = py.x - wx;
        var dy = py.y - wy;
        if (dx * dx + dy * dy <= 144 * 144) return true;
    }
    var domes = snap.cryoDomes || [];
    for (var d = 0; d < domes.length; d++) {
        var dm = domes[d];
        if (!isBuildValid(dm) || dm.team !== team) continue;
        var ddx = dm.x - wx;
        var ddy = dm.y - wy;
        if (ddx * ddx + ddy * ddy <= 128 * 128) return true;
    }
    var labs = snap.antigenLabs || [];
    for (var l = 0; l < labs.length; l++) {
        var lb = labs[l];
        if (!isBuildValid(lb) || lb.team !== team) continue;
        var ldx = lb.x - wx;
        var ldy = lb.y - wy;
        if (ldx * ldx + ldy * ldy <= 160 * 160) return true;
    }
    if (!includeMobile) return false;

    var cordons = snap.cordonDrones || [];
    for (var c = 0; c < cordons.length; c++) {
        var cd = cordons[c];
        if (!isUnitValid(cd) || cd.team !== team) continue;
        var cdx = cd.x - wx;
        var cdy = cd.y - wy;
        if (cdx * cdx + cdy * cdy <= 96 * 96) return true;
    }
    var sters = snap.sterilizerDrones || [];
    for (var s = 0; s < sters.length; s++) {
        var sd = sters[s];
        if (!isUnitValid(sd) || sd.team !== team) continue;
        var sdx = sd.x - wx;
        var sdy = sd.y - wy;
        if (sdx * sdx + sdy * sdy <= 96 * 96) return true;
    }
    var swarms = snap.naniteSwarms || [];
    for (var sw = 0; sw < swarms.length; sw++) {
        var ns = swarms[sw];
        if (!isUnitValid(ns) || ns.team !== team) continue;
        var ndx = ns.x - wx;
        var ndy = ns.y - wy;
        if (ndx * ndx + ndy * ndy <= 104 * 104) return true;
    }
    return false;
}

function isDeepInsideFriendlyBase(wx, wy, team, snap) {
    if (!team) return false;
    try {
        var td = team.data();
        if (td && td.cores && td.cores.size > 0) {
            for (var ci = 0; ci < td.cores.size; ci++) {
                var c = td.cores.get(ci);
                if (!c || c.dead) continue;
                var cdx = c.x - wx;
                var cdy = c.y - wy;
                if (cdx * cdx + cdy * cdy <= 220 * 220) return true;
            }
        }
    } catch (eC) {}
    if (snap && snap.enemyIndustry) {
        var inds = snap.enemyIndustry;
        for (var i = 0; i < inds.length; i++) {
            var b = inds[i];
            if (!isBuildValid(b) || b.team !== team) continue;
            var dx = b.x - wx;
            var dy = b.y - wy;
            if (dx * dx + dy * dy <= 165 * 165) return true;
        }
    }
    return false;
}

function hasNearbyNeoplasmPresence(wx, wy, excludeTeam, snap, radPx) {
    if (!snap) return false;
    var r2 = radPx * radPx;
    var bio = snap.bioUnits || [];
    for (var i = 0; i < bio.length; i++) {
        var u = bio[i];
        if (!isUnitValid(u) || u.team === excludeTeam) continue;
        var dx = u.x - wx;
        var dy = u.y - wy;
        if (dx * dx + dy * dy <= r2) return true;
    }
    var builds = snap.allNeoplasmBuilds || [];
    var step = Math.max(1, Math.floor(builds.length / 60));
    for (var b = 0; b < builds.length; b += step) {
        var nb = builds[b];
        if (!isBuildValid(nb) || nb.team === excludeTeam) continue;
        var bdx = nb.x - wx;
        var bdy = nb.y - wy;
        if (bdx * bdx + bdy * bdy <= r2) return true;
    }
    return false;
}

function countTrojansForTeam(neoTid) {
    var cnt = 0;
    for (var k in trojanUnits) {
        if (!Object.prototype.hasOwnProperty.call(trojanUnits, k)) continue;
        if (trojanUnits[k] && trojanUnits[k].neoTid === neoTid) cnt++;
    }
    return cnt;
}

function countConduitPulsesForTeam(neoTid) {
    var cnt = 0;
    for (var i = 0; i < conduitPulses.length; i++) {
        if (conduitPulses[i] && conduitPulses[i].neoTid === neoTid) cnt++;
    }
    return cnt;
}

// ==============================================================================
// VECTOR A: RETREATING TROJAN UNIT CARRIERS
// ==============================================================================
function eruptTrojanUnit(u, tr, snap, wasKilled) {
    if (!tr || !tr.neoTeam) return;
    var wx = u ? u.x : 0;
    var wy = u ? u.y : 0;
    var neoTeam = tr.neoTeam;
    var tier = tr.tier || 1;
    var victimTeam = u ? u.team : null;

    ensureLiquids();
    if (neoLiq && typeof Puddles !== "undefined" && Puddles.deposit) {
        try {
            var t = Vars.world.tileWorld(wx, wy);
            if (t) Puddles.deposit(t, neoLiq, tier >= 4 ? 70 : 45);
        } catch (ePud) {}
    }

    // Bio-Rot splash on nearby defenders (84px)
    if (Groups && Groups.unit) {
        ctxSplashTeam = neoTeam;
        ctxSplashX = wx;
        ctxSplashY = wy;
        ctxSplashR2 = 84 * 84;
        try {
            Groups.unit.intersect(wx - 84, wy - 84, 168, 168, getRotSplashCons());
        } catch (eSp) {}
        ctxSplashTeam = null;
    }

    // Shock nearby backline turrets, reactors, & fabricators (+42% infestation!)
    assimilateMod.applyDropInfestationShock(wx, wy, neoTeam, 0.42);

    // Spawn 1-3 Blight Mites directly inside the perimeter
    var miteType = colonyMod.refs.miteUnit;
    if (miteType) {
        var mCnt = (tier >= 4) ? 3 : (tier >= 2 ? 2 : 1);
        for (var m = 0; m < mCnt; m++) {
            try {
                var ang = (m / mCnt) * 6.283 + Math.random() * 0.5;
                var nuM = miteType.spawn(neoTeam, wx + Math.cos(ang) * 14, wy + Math.sin(ang) * 14);
                if (nuM) colonyMod.registerSpawnedBioUnit(nuM);
            } catch (eM) {}
        }
    }

    // Seed 1 Caustic Cord on an adjacent open, uncauterized tile if available
    var cordBlk = colonyMod.refs.cordBlock;
    if (cordBlk) {
        var tx0 = Math.floor(wx / Vars.tilesize);
        var ty0 = Math.floor(wy / Vars.tilesize);
        var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (var d = 0; d < dirs.length; d++) {
            var cx = tx0 + dirs[d][0];
            var cy = ty0 + dirs[d][1];
            if (colonyMod.isTileCauterized(cx, cy)) continue;
            var ct = Vars.world.tile(cx, cy);
            if (!ct || ct.solid() || ct.build != null) continue;
            var fl = ct.floor();
            if (!fl || fl.isDeep() || fl.isLiquid) continue;
            try {
                colonyMod.setTileNet(ct, cordBlk, neoTeam, 0);
                break;
            } catch (eC) {}
        }
    }

    // Mutate the live carrier into its real Infested counterpart!
    if (!wasKilled && isUnitValid(u)) {
        unitInfectMod.forceTrojanTransform(u, neoTeam, snap);
    }

    pushRing(wx, wy, tier >= 4 ? 130 : 88, false);
    try {
        var hFx = colonyMod.getAdrenalEffect() || colonyMod.getHatchEffect();
        if (hFx) hFx.at(wx, wy, Pal.neoplasm1);
    } catch (eFx) {}
    audioMod.playDropSiren(wx, wy);

    var playerTeam = null;
    try { if (Vars.player && typeof Vars.player.team === "function") playerTeam = Vars.player.team(); } catch (ePt) {}
    if (!playerTeam || victimTeam === playerTeam) {
        var txA = Math.floor(wx / Vars.tilesize);
        var tyA = Math.floor(wy / Vars.tilesize);
        showTrojanAlert("[#ff5588]INFESTATION FROM WITHIN![] A dormant Trojan carrier erupted inside your perimeter at (" + txA + ", " + tyA + ")!");
    }
}

function updateTrojanUnits(snap, dtSec) {
    if (!snap || !snap.erekirUnits) return;
    var eUnits = snap.erekirUnits;
    var seenU = {};
    var dormantSt = colonyMod.refs.dormantSporesStatus;
    var playerTeam = null;
    try { if (Vars.player && typeof Vars.player.team === "function") playerTeam = Vars.player.team(); } catch (ePt) {}

    for (var i = 0; i < eUnits.length; i++) {
        var u = eUnits[i];
        if (!isUnitValid(u)) continue;
        var uid = u.id;
        seenU[uid] = true;

        var uName = normalizeUnitKey(u);
        if (!uName) continue;
        var spec = unitInfectMod.getUnitSpecByName(uName);
        if (!spec) continue;
        if (snap.teams && snap.teams[String(u.team.id)]) continue;
        if (typeof Team !== "undefined" && u.team === Team.derelict) continue;

        var curInf = unitInfectMod.getInfestedUnitProgress(u);
        var tr = trojanUnits[uid];

        if (!tr) {
            // Track peak skirmish infection before retreat
            if (curInf >= 0.26 && curInf < 0.92) {
                var neoTm = unitInfectMod.getInfestTeamForUnit(u);
                if (neoTm && neoTm !== u.team) {
                    var pk = peakProgById[uid];
                    if (!pk || curInf > pk.peak) {
                        peakProgById[uid] = {
                            peak: curInf,
                            neoTeam: neoTm,
                            neoTid: String(neoTm.id),
                            uName: uName,
                            tier: spec.tier
                        };
                    }
                }
            } else {
                var oldPk = peakProgById[uid];
                if (oldPk) {
                    if (isInsideFriendlyCleanseAura(u.x, u.y, u.team, snap, true)) {
                        // Cleansed before spores could go dormant!
                        delete peakProgById[uid];
                    } else if (curInf < 0.18 && !hasNearbyNeoplasmPresence(u.x, u.y, u.team, snap, 160)) {
                        // Carrier escaped active combat while infected -> Spores go DORMANT!
                        delete peakProgById[uid];
                        if (countTrojansForTeam(oldPk.neoTid) < MAX_TROJAN_UNITS_PER_TEAM) {
                            var dur = TIER_INCUBATION_SEC[Math.max(1, Math.min(5, oldPk.tier))] || 28.0;
                            trojanUnits[uid] = {
                                unit: u,
                                uName: oldPk.uName,
                                tier: oldPk.tier,
                                neoTeam: oldPk.neoTeam,
                                neoTid: oldPk.neoTid,
                                prog: 0.08,
                                dur: dur,
                                revealed: false,
                                warnedScan: false
                            };
                            if (dormantSt && u.apply) {
                                try { u.apply(dormantSt, 300); } catch (eAp0) {}
                            }
                        }
                    }
                }
            }
        } else {
            tr.unit = u;
            var inCleanse = isInsideFriendlyCleanseAura(u.x, u.y, u.team, snap, true);
            if (inCleanse) {
                tr.prog -= 0.28 * dtSec;
                if (tr.prog <= 0.01) {
                    delete trojanUnits[uid];
                    if (dormantSt && u.unapply) {
                        try { u.unapply(dormantSt); } catch (eUn) {}
                    }
                    pushRing(u.x, u.y, 44, true);
                    continue;
                }
            } else {
                var inBase = isDeepInsideFriendlyBase(u.x, u.y, u.team, snap);
                var incRate = (1.0 / Math.max(14.0, tr.dur)) * (inBase ? 1.45 : 1.0);
                tr.prog += incRate * dtSec;
                if (dormantSt && u.apply) {
                    try { u.apply(dormantSt, 120); } catch (eAp1) {}
                }
            }

            // Scanner detection reveals sleeper carrier cleanly!
            var scannedNow = isCoveredByFriendlyScanner(u.x, u.y, u.team, snap);
            tr.revealed = scannedNow || (tr.prog >= 0.85);
            if (scannedNow && !tr.warnedScan) {
                tr.warnedScan = true;
                if (!playerTeam || u.team === playerTeam) {
                    var txS = Math.floor(u.x / Vars.tilesize);
                    var tyS = Math.floor(u.y / Vars.tilesize);
                    showTrojanAlert("[#f5b85b]BIO-SCANNER ALERT![] Dormant Trojan detected on " + tr.uName + " at (" + txS + ", " + tyS + ") — cleanse with Pylon / Cryo-Dome / Cordon Drone!");
                }
            }

            if (tr.prog >= 1.0) {
                delete trojanUnits[uid];
                eruptTrojanUnit(u, tr, snap, false);
            }
        }
    }

    for (var k1 in peakProgById) {
        if (!Object.prototype.hasOwnProperty.call(peakProgById, k1)) continue;
        if (!seenU[k1]) delete peakProgById[k1];
    }
    for (var k2 in trojanUnits) {
        if (!Object.prototype.hasOwnProperty.call(trojanUnits, k2)) continue;
        if (!seenU[k2]) delete trojanUnits[k2];
    }
}

// ==============================================================================
// VECTOR B: CONTAMINATED LIQUID CONDUIT SABOTAGE
// ==============================================================================
function isConduitBlock(blk) {
    return !!(blk && CONDUIT_BLOCK_SET[String(blk.name || "")]);
}

function isTankBlock(blk) {
    return !!(blk && TANK_BLOCK_SET[String(blk.name || "")]);
}

function hasSterilizingLiquid(b) {
    if (!b || !b.liquids) return false;
    ensureLiquids();
    try {
        if (cryoLiq && b.liquids.get(cryoLiq) >= 1.0) return true;
        if (nitroLiq && b.liquids.get(nitroLiq) >= 1.0) return true;
    } catch (eL) {}
    return false;
}

function tryInjectConduitAt(b, neoTeam, snap) {
    if (!isBuildValid(b) || !neoTeam || b.team === neoTeam) return false;
    if (!isConduitBlock(b.block)) return false;
    if (hasSterilizingLiquid(b)) return false;
    if (isInsideFriendlyCleanseAura(b.x, b.y, b.team, snap, false)) return false;

    var neoTid = String(neoTeam.id);
    if (countConduitPulsesForTeam(neoTid) >= MAX_CONDUIT_PULSES_PER_TEAM) return false;

    // Avoid stacking duplicate pulses on the same conduit tile
    for (var i = 0; i < conduitPulses.length; i++) {
        if (conduitPulses[i] && conduitPulses[i].build && conduitPulses[i].build.id === b.id) return false;
    }

    var visited = {};
    visited[String(b.id)] = true;
    conduitPulses.push({
        build: b,
        x: b.x,
        y: b.y,
        prevX: b.x,
        prevY: b.y,
        hopLerp: 1.0,
        ownerTeam: b.team,
        neoTeam: neoTeam,
        neoTid: neoTid,
        hops: 0,
        visited: visited,
        revealed: isCoveredByFriendlyScanner(b.x, b.y, b.team, snap)
    });
    conduitCdByTeam[neoTid] = CONDUIT_LAUNCH_COOLDOWN_SEC;
    pushRing(b.x, b.y, 34, false);
    return true;
}

function scanForConduitInfections(snap, dtSec) {
    if (!snap || !snap.teamList || snap.teamList.length === 0) return;

    for (var cK in conduitCdByTeam) {
        if (!Object.prototype.hasOwnProperty.call(conduitCdByTeam, cK)) continue;
        conduitCdByTeam[cK] = Math.max(0, conduitCdByTeam[cK] - dtSec);
    }

    ensureLiquids();
    var infType = colonyMod.refs.infectorUnit;
    var ts = Vars.tilesize;

    for (var ti = 0; ti < snap.teamList.length; ti++) {
        var col = snap.teamList[ti];
        if (!col || col.hearts <= 0 || col.stage < 3 || !col.team) continue;
        var neoTeam = col.team;
        var neoTid = String(neoTeam.id);
        if ((conduitCdByTeam[neoTid] || 0) > 0) continue;
        if (countConduitPulsesForTeam(neoTid) >= MAX_CONDUIT_PULSES_PER_TEAM) continue;

        var injected = false;

        // Source 1: Spore Infectors directly touching enemy liquid conduits (72px / 9 tiles)
        var bio = snap.bioUnits || [];
        for (var bi = 0; bi < bio.length && !injected; bi++) {
            var u = bio[bi];
            if (!isUnitValid(u) || u.team !== neoTeam) continue;
            if (!infType || u.type !== infType) continue;
            var ux = Math.floor(u.x / ts);
            var uy = Math.floor(u.y / ts);
            for (var dy = -4; dy <= 4 && !injected; dy += 2) {
                for (var dx = -4; dx <= 4 && !injected; dx += 2) {
                    var t = Vars.world.tile(ux + dx, uy + dy);
                    if (!t || !t.build || t.build.team === neoTeam) continue;
                    if (isConduitBlock(t.build.block)) {
                        injected = tryInjectConduitAt(t.build, neoTeam, snap);
                    }
                }
            }
        }
        if (injected) continue;

        // Source 2: Sampled frontline Neoplasm organs adjacent to enemy conduits (1-2 tiles)
        var neoBuilds = snap.allNeoplasmBuilds || [];
        var step = Math.max(1, Math.floor(neoBuilds.length / 45));
        for (var oi = 0; oi < neoBuilds.length && !injected; oi += step) {
            var nb = neoBuilds[oi];
            if (!isBuildValid(nb) || nb.team !== neoTeam) continue;
            var nx = nb.tile.x;
            var ny = nb.tile.y;
            var offsets = [[2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [-1, -1]];
            for (var k = 0; k < offsets.length && !injected; k++) {
                var nt = Vars.world.tile(nx + offsets[k][0], ny + offsets[k][1]);
                if (!nt || !nt.build || nt.build.team === neoTeam) continue;
                if (isConduitBlock(nt.build.block)) {
                    var hasNeoPud = false;
                    try {
                        if (neoLiq && typeof Puddles !== "undefined" && Puddles.get) {
                            var pd = Puddles.get(nt);
                            if (pd && pd.liquid === neoLiq && pd.amount >= 8) hasNeoPud = true;
                        }
                    } catch (ePd) {}
                    if (hasNeoPud || Math.random() < 0.35) {
                        injected = tryInjectConduitAt(nt.build, neoTeam, snap);
                    }
                }
            }
        }
    }
}

function eruptConduitAtTarget(target, pulse) {
    if (!isBuildValid(target) || !pulse || !pulse.neoTeam) return;
    var neoTeam = pulse.neoTeam;
    var wx = target.x;
    var wy = target.y;
    var bName = (target.block && target.block.localizedName) ? String(target.block.localizedName) : String(target.block.name || "Structure");

    // 1. Inject +45% internal infestation directly into assimilable target (turret/factory/reactor)!
    assimilateMod.injectInternalInfestation(target, neoTeam, 0.45);

    // 2. Internal corrosion damage (12% max HP)
    try {
        if (!target.dead && target.maxHealth > 0) {
            target.damage(Math.max(40, target.maxHealth * 0.12));
        }
    } catch (eDmg) {}

    // 3. Spill Neoplasm puddle & hatch 1 Blight Mite inside the facility
    ensureLiquids();
    if (neoLiq && typeof Puddles !== "undefined" && Puddles.deposit) {
        try {
            Puddles.deposit(target.tile, neoLiq, 36);
        } catch (ePud) {}
    }
    var miteType = colonyMod.refs.miteUnit;
    if (miteType) {
        try {
            var m = miteType.spawn(neoTeam, wx + (Math.random() - 0.5) * 14, wy + (Math.random() - 0.5) * 14);
            if (m) colonyMod.registerSpawnedBioUnit(m);
        } catch (eM) {}
    }

    pushRing(wx, wy, 72, false);
    try {
        var hFx = colonyMod.getHatchEffect();
        if (hFx) hFx.at(wx, wy);
    } catch (eFx) {}

    var playerTeam = null;
    try { if (Vars.player && typeof Vars.player.team === "function") playerTeam = Vars.player.team(); } catch (ePt) {}
    if (!playerTeam || target.team === playerTeam) {
        var tx = Math.floor(wx / Vars.tilesize);
        var ty = Math.floor(wy / Vars.tilesize);
        showTrojanAlert("[#ff77aa]CONDUIT CONTAMINATION![] Neoplasm spores traveled through your pipes and erupted inside " + bName + " at (" + tx + ", " + ty + ")!");
    }
}

function advanceConduitPulses(snap) {
    if (conduitPulses.length === 0) return;

    for (var i = conduitPulses.length - 1; i >= 0; i--) {
        var p = conduitPulses[i];
        if (!p || !isBuildValid(p.build) || p.build.team !== p.ownerTeam) {
            conduitPulses.splice(i, 1);
            continue;
        }

        // Check Quarantine interception or Cryofluid/Nitrogen sterilization!
        if (hasSterilizingLiquid(p.build) || isInsideFriendlyCleanseAura(p.build.x, p.build.y, p.ownerTeam, snap, false)) {
            pushRing(p.build.x, p.build.y, 40, true);
            conduitPulses.splice(i, 1);
            continue;
        }

        p.hops++;
        if (p.hops > CONDUIT_MAX_HOPS) {
            conduitPulses.splice(i, 1);
            continue;
        }

        // Inspect adjacent connected buildings via proximity()
        var prox = null;
        try {
            if (typeof p.build.proximity === "function") prox = p.build.proximity();
            else if (p.build.proximity) prox = p.build.proximity;
        } catch (ePr) {}

        var bestTarget = null;
        var nextPipes = [];
        var fallbackTarget = null;

        if (prox && typeof prox.size === "number") {
            for (var k = 0; k < prox.size; k++) {
                var nb = prox.get(k);
                if (!isBuildValid(nb) || nb.team !== p.ownerTeam) continue;
                var nbId = String(nb.id);
                if (p.visited[nbId]) continue;

                var nbName = String(nb.block.name || "");
                // Priority 1: High-value assimilable building (turret, reactor, fabricator, smelter)!
                if (assimilateMod.isAssimilableBlockName(nbName)) {
                    bestTarget = nb;
                    break;
                }
                // Priority 2: Connected liquid conduit / router / junction / bridge
                if (isConduitBlock(nb.block)) {
                    nextPipes.push(nb);
                } else if (isTankBlock(nb.block)) {
                    fallbackTarget = nb;
                }
            }
        }

        // Also check front() tile of directed conduits in case of liquid bridge / router gaps
        if (!bestTarget && nextPipes.length === 0) {
            try {
                if (typeof p.build.front === "function") {
                    var fb = p.build.front();
                    if (isBuildValid(fb) && fb.team === p.ownerTeam && !p.visited[String(fb.id)]) {
                        var fbName = String(fb.block.name || "");
                        if (assimilateMod.isAssimilableBlockName(fbName)) bestTarget = fb;
                        else if (isConduitBlock(fb.block)) nextPipes.push(fb);
                        else if (isTankBlock(fb.block)) fallbackTarget = fb;
                    }
                }
            } catch (eFr) {}
        }

        if (bestTarget) {
            eruptConduitAtTarget(bestTarget, p);
            conduitPulses.splice(i, 1);
            continue;
        }

        if (nextPipes.length > 0) {
            var chosen = nextPipes[Math.floor(Math.random() * nextPipes.length)];
            p.prevX = p.x;
            p.prevY = p.y;
            p.build = chosen;
            p.x = chosen.x;
            p.y = chosen.y;
            p.hopLerp = 0.0;
            p.visited[String(chosen.id)] = true;
            p.revealed = isCoveredByFriendlyScanner(chosen.x, chosen.y, p.ownerTeam, snap);
        } else if (fallbackTarget) {
            eruptConduitAtTarget(fallbackTarget, p);
            conduitPulses.splice(i, 1);
        } else {
            // Dead-end pipe: pop harmlessly with a tiny Neoplasm spill if deep enough
            if (p.hops >= 4) {
                ensureLiquids();
                if (neoLiq && typeof Puddles !== "undefined" && Puddles.deposit) {
                    try { Puddles.deposit(p.build.tile, neoLiq, 18); } catch (eDp) {}
                }
            }
            conduitPulses.splice(i, 1);
        }
    }
}

// ==============================================================================
// CO-OP VISUAL SYNC & LIFECYCLE
// ==============================================================================
function sendTrojanSync(emptyClear) {
    if (!(Vars.net && Vars.net.server())) return;
    var uParts = [];
    var cParts = [];
    if (!emptyClear) {
        for (var k in trojanUnits) {
            if (!Object.prototype.hasOwnProperty.call(trojanUnits, k)) continue;
            var tr = trojanUnits[k];
            if (!tr || !tr.revealed || !isUnitValid(tr.unit)) continue;
            uParts.push((tr.unit.id | 0) + "," + Math.round(tr.prog * 100));
            if (uParts.length >= 12) break;
        }
        for (var i = 0; i < conduitPulses.length && cParts.length < 16; i++) {
            var cp = conduitPulses[i];
            if (!cp) continue;
            cParts.push(Math.round(cp.x) + "," + Math.round(cp.y) + "," + (cp.revealed ? 1 : 0));
        }
    }
    try {
        if (typeof Call !== "undefined" && typeof Call.clientPacketReliable === "function") {
            Call.clientPacketReliable(PKT_TROJAN_SYNC, uParts.join(";") + "|" + cParts.join(";"));
        }
    } catch (eNet) {}
}

function applyTrojanSyncPacket(payload) {
    if (!(Vars.net && Vars.net.client())) return;
    clientTrojanUnits = [];
    clientConduitOrbs = [];
    if (!payload || payload.length === 0) return;
    var halves = String(payload).split("|");
    if (halves[0]) {
        var uList = halves[0].split(";");
        for (var i = 0; i < uList.length && i < 12; i++) {
            var uf = uList[i].split(",");
            if (uf.length < 2) continue;
            var uid = parseInt(uf[0], 10);
            var pct = parseInt(uf[1], 10);
            if (!isNaN(uid) && !isNaN(pct)) {
                clientTrojanUnits.push({ uid: uid, prog: Math.max(0.05, Math.min(1.0, pct / 100.0)) });
            }
        }
    }
    if (halves.length >= 2 && halves[1]) {
        var cList = halves[1].split(";");
        for (var j = 0; j < cList.length && j < 16; j++) {
            var cf = cList[j].split(",");
            if (cf.length < 3) continue;
            var cx = parseFloat(cf[0]);
            var cy = parseFloat(cf[1]);
            if (!isNaN(cx) && !isNaN(cy)) {
                clientConduitOrbs.push({ x: cx, y: cy, rev: (cf[2] === "1") });
            }
        }
    }
}

function initTrojans() {
    if (!netHooked) {
        netHooked = true;
        try {
            if (typeof Vars !== "undefined" && Vars.netClient && typeof Vars.netClient.addPacketHandler === "function") {
                Vars.netClient.addPacketHandler(PKT_TROJAN_SYNC, cons(function(payload) {
                    applyTrojanSyncPacket(payload);
                }));
            }
        } catch (eNet) {}
    }

    if (eventsHooked) return;
    eventsHooked = true;
    try {
        if (typeof UnitDestroyEvent !== "undefined") {
            Events.on(UnitDestroyEvent, function(e) {
                if (Vars.net && Vars.net.client()) return;
                if (!e || !e.unit) return;
                var uid = e.unit.id;
                delete peakProgById[uid];
                var tr = trojanUnits[uid];
                if (!tr) return;
                delete trojanUnits[uid];
                // If an un-cleansed Trojan carrier dies late in incubation (>= 55%), its spores burst out!
                if (tr.prog >= 0.55 && config.trojanEnabled() && config.assimilateEnabled()) {
                    var snap = colonyMod.getSnapshot();
                    if (!isInsideFriendlyCleanseAura(e.unit.x, e.unit.y, e.unit.team, snap, true)) {
                        eruptTrojanUnit(e.unit, tr, snap, true);
                    }
                }
            });
        }
    } catch (eEv) {
        Log.err("[NeoplasmTrojan] UnitDestroyEvent hook error: " + eEv);
    }
}

function updateTrojans() {
    if (!Vars.state || !Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;
    var dtSec = Time.delta / 60.0;
    if (dtSec <= 0) return;

    for (var ri = trojanRings.length - 1; ri >= 0; ri--) {
        var r = trojanRings[ri];
        r.radius += dtSec * (r.isCleanse ? 120 : 155);
        r.alpha = Math.max(0, 1.0 - (r.radius / r.maxRadius));
        if (r.radius >= r.maxRadius) trojanRings.splice(ri, 1);
    }
    for (var pi = 0; pi < conduitPulses.length; pi++) {
        if (conduitPulses[pi].hopLerp < 1.0) {
            conduitPulses[pi].hopLerp = Math.min(1.0, conduitPulses[pi].hopLerp + dtSec * 3.0);
        }
    }

    if (Vars.net && Vars.net.client()) return;
    if (!config.isEnabled() || !config.assimilateEnabled() || !config.trojanEnabled()) return;
    var secProfT = campaignMod.isCampaignPacingActive() ? campaignMod.getSectorProfile() : null;
    if (secProfT && secProfT.allowAssimilate === false) return;
    var allowTrojUnits = (!secProfT || secProfT.allowTrojanUnits !== false);
    var allowConduits = (!secProfT || secProfT.allowConduitSabotage !== false);

    var snap = colonyMod.getSnapshot();
    if (!snap) return;

    unitTickAccum += dtSec;
    if (unitTickAccum >= 0.55) {
        var uDt = unitTickAccum;
        unitTickAccum = 0;
        if (allowTrojUnits) updateTrojanUnits(snap, uDt);
    }

    conduitMoveAccum += dtSec;
    if (conduitMoveAccum >= 0.35) {
        conduitMoveAccum = 0;
        if (conduitPulses.length > 0) advanceConduitPulses(snap);
    }

    conduitScanAccum += dtSec;
    if (conduitScanAccum >= 2.2) {
        var sDt = conduitScanAccum;
        conduitScanAccum = 0;
        if (allowConduits) scanForConduitInfections(snap, sDt);
    }

    if (Vars.net && Vars.net.server()) {
        syncAccum += dtSec;
        if (syncAccum >= 0.65) {
            syncAccum = 0;
            var hasAny = (conduitPulses.length > 0);
            if (!hasAny) {
                for (var tk in trojanUnits) {
                    if (Object.prototype.hasOwnProperty.call(trojanUnits, tk) && trojanUnits[tk].revealed) {
                        hasAny = true;
                        break;
                    }
                }
            }
            if (hasAny) {
                sendTrojanSync(false);
                hadSyncData = true;
            } else if (hadSyncData) {
                sendTrojanSync(true);
                hadSyncData = false;
            }
        }
    }
}

function drawTrojanEffects() {
    if (!Vars.state || !Vars.state.isPlaying()) return;
    var isClient = !!(Vars.net && Vars.net.client());
    var hasU = isClient ? (clientTrojanUnits.length > 0) : false;
    if (!isClient) {
        for (var k0 in trojanUnits) {
            if (Object.prototype.hasOwnProperty.call(trojanUnits, k0) && trojanUnits[k0].revealed) {
                hasU = true;
                break;
            }
        }
    }
    var hasC = isClient ? (clientConduitOrbs.length > 0) : (conduitPulses.length > 0);
    if (!hasU && !hasC && trojanRings.length === 0) return;

    try {
        var cam = Core.camera;
        if (!cam) return;
        var camX = cam.position.x;
        var camY = cam.position.y;
        var halfW = cam.width * 0.5 + 100;
        var halfH = cam.height * 0.5 + 100;
        var nowT = Time.time;

        if (!colAmber) { try { colAmber = Color.valueOf("f5b85b"); } catch (e1) { colAmber = Pal.accent; } }
        if (!colMagenta) { try { colMagenta = Color.valueOf("e85490"); } catch (e2) { colMagenta = Pal.neoplasm1; } }
        if (!colCyan) { try { colCyan = Color.valueOf("8bf0ff"); } catch (e3) { colCyan = Pal.lancerLaser; } }

        // 1. Traveling Conduit Spore Pulses inside pipes
        if (hasC) {
            Draw.z(Layer.blockOver + 0.65);
            if (isClient) {
                for (var ci = 0; ci < clientConduitOrbs.length; ci++) {
                    var co = clientConduitOrbs[ci];
                    if (Math.abs(co.x - camX) > halfW || Math.abs(co.y - camY) > halfH) continue;
                    var plsC = 3.0 + Math.sin(nowT * 0.35 + ci) * 0.9;
                    Draw.color(co.rev ? colAmber : colMagenta);
                    Draw.alpha(co.rev ? 0.92 : 0.68);
                    Fill.circle(co.x, co.y, plsC);
                    if (co.rev) {
                        Lines.stroke(1.4);
                        Lines.circle(co.x, co.y, plsC + 4.0);
                    }
                }
            } else {
                for (var pi = 0; pi < conduitPulses.length; pi++) {
                    var cp = conduitPulses[pi];
                    var lx = cp.prevX + (cp.x - cp.prevX) * cp.hopLerp;
                    var ly = cp.prevY + (cp.y - cp.prevY) * cp.hopLerp;
                    if (Math.abs(lx - camX) > halfW || Math.abs(ly - camY) > halfH) continue;
                    var pls = 3.2 + Math.sin(nowT * 0.35 + pi) * 0.9;
                    Draw.color(colMagenta);
                    Draw.alpha(cp.revealed ? 0.95 : 0.65);
                    Fill.circle(lx, ly, pls);
                    Draw.color(colAmber);
                    Draw.alpha(cp.revealed ? 0.90 : 0.40);
                    Fill.circle(lx, ly, pls * 0.45);
                    if (cp.revealed) {
                        Lines.stroke(1.5);
                        Lines.poly(lx, ly, 4, pls + 4.5, nowT * 2.4);
                    }
                }
            }
        }

        // 2. Revealed Dormant Trojan Unit Carriers (only visible when scanned or >= 85% critical!)
        if (hasU) {
            Draw.z(Layer.flyingUnit + 1.5);
            if (isClient && Groups && Groups.unit) {
                for (var ui = 0; ui < clientTrojanUnits.length; ui++) {
                    var cu = Groups.unit.getByID(clientTrojanUnits[ui].uid);
                    if (!isUnitValid(cu)) continue;
                    if (Math.abs(cu.x - camX) > halfW || Math.abs(cu.y - camY) > halfH) continue;
                    var crd = Math.max(11, (cu.hitSize || 14) * 0.85);
                    Draw.color(clientTrojanUnits[ui].prog >= 0.80 ? colMagenta : colAmber);
                    Draw.alpha(0.85);
                    Lines.stroke(1.8);
                    Lines.poly(cu.x, cu.y, 3, crd + Math.sin(nowT * 0.25) * 2.2, nowT * 2.0);
                }
            } else {
                for (var tk in trojanUnits) {
                    if (!Object.prototype.hasOwnProperty.call(trojanUnits, tk)) continue;
                    var tr = trojanUnits[tk];
                    if (!tr || !tr.revealed || !isUnitValid(tr.unit)) continue;
                    var tu = tr.unit;
                    if (Math.abs(tu.x - camX) > halfW || Math.abs(tu.y - camY) > halfH) continue;
                    var rad = Math.max(11, (tu.hitSize || 14) * 0.85);
                    var critical = (tr.prog >= 0.80);
                    Draw.color(critical ? colMagenta : colAmber);
                    Draw.alpha(0.88);
                    Lines.stroke(critical ? 2.2 : 1.7);
                    Lines.poly(tu.x, tu.y, 3, rad + Math.sin(nowT * 0.28) * 2.2, nowT * 2.2);
                    // Small amber-magenta incubation bar under scanner lock
                    var bw = Math.max(18, rad * 1.4);
                    var by = tu.y + rad + 6;
                    Draw.color(Color.black);
                    Draw.alpha(0.70);
                    Fill.rect(tu.x, by, bw + 2, 4.0);
                    Draw.color(critical ? colMagenta : colAmber);
                    Draw.alpha(0.95);
                    Fill.rect(tu.x - bw * 0.5 + (bw * Math.min(1, tr.prog)) * 0.5, by, bw * Math.min(1, tr.prog), 2.4);
                }
            }
        }

        // 3. Eruption & Quarantine Cure Shockwave Rings
        if (trojanRings.length > 0) {
            Draw.z(Layer.effect + 0.8);
            for (var ri = 0; ri < trojanRings.length; ri++) {
                var rg = trojanRings[ri];
                if (Math.abs(rg.x - camX) > halfW + rg.radius || Math.abs(rg.y - camY) > halfH + rg.radius) continue;
                Draw.color(rg.isCleanse ? colCyan : colMagenta);
                Draw.alpha(rg.alpha * 0.88);
                Lines.stroke((rg.isCleanse ? 2.2 : 3.2) * rg.alpha + 0.5);
                Lines.circle(rg.x, rg.y, rg.radius);
            }
        }

        Lines.stroke(1);
        Draw.reset();
    } catch (eDraw) {}
}

function getRevealedSummary() {
    var revealedCount = 0;
    var worstPct = 0;
    var worstX = 0, worstY = 0;
    if (Vars.net && Vars.net.client()) {
        for (var ci = 0; ci < clientTrojanUnits.length; ci++) {
            var ct = clientTrojanUnits[ci];
            if (!ct) continue;
            revealedCount++;
            var cp = Math.round((ct.prog || 0) * 100);
            if (cp >= worstPct) { worstPct = cp; worstX = ct.x; worstY = ct.y; }
        }
    } else {
        for (var id in trojanUnits) {
            if (!Object.prototype.hasOwnProperty.call(trojanUnits, id)) continue;
            var tr = trojanUnits[id];
            if (!tr || !tr.revealed || !isUnitValid(tr.unit)) continue;
            revealedCount++;
            var p = Math.round((tr.prog || 0) * 100);
            if (p >= worstPct) { worstPct = p; worstX = tr.unit.x; worstY = tr.unit.y; }
        }
    }
    var pulseCount = (Vars.net && Vars.net.client()) ? clientConduitOrbs.length : conduitPulses.length;
    if (revealedCount > 0) {
        var tx = Math.round(worstX / Vars.tilesize);
        var ty = Math.round(worstY / Vars.tilesize);
        return {
            urgent: true,
            shortText: "[#ff77aa]TROJAN CARRIER x" + revealedCount + " (" + worstPct + "%)[]",
            bannerText: "[#ff77aa]SLEEPER TROJAN DETECTED (" + revealedCount + " CARRIER" + (revealedCount > 1 ? "S" : "") + ", MAX " + worstPct + "%)![]\n[lightgray]Nearest at (" + tx + ", " + ty + ") — Cleanse via Quarantine Pylon, Cryo-Dome, Cordon Drone or Nanites![]"
        };
    }
    if (pulseCount > 0) {
        return {
            urgent: false,
            shortText: "[#c370c9]CONDUIT SPORES x" + pulseCount + "[]",
            bannerText: ""
        };
    }
    return null;
}

function exportPersistState() {
    var carriers = [];
    for (var id in trojanUnits) {
        if (!Object.prototype.hasOwnProperty.call(trojanUnits, id)) continue;
        var tr = trojanUnits[id];
        if (!tr || !isUnitValid(tr.unit) || !tr.neoTeam) continue;
        carriers.push([
            String(tr.unit.type.name || ""),
            tr.unit.team.id,
            tr.neoTeam.id,
            Math.round(tr.unit.x),
            Math.round(tr.unit.y),
            Math.round((tr.prog || 0) * 1000),
            tr.revealed ? 1 : 0
        ]);
    }
    var cds = {};
    var hasCd = false;
    for (var tid in conduitCdByTeam) {
        if (!Object.prototype.hasOwnProperty.call(conduitCdByTeam, tid)) continue;
        var v = Math.round(conduitCdByTeam[tid] * 10) / 10;
        if (v > 0.5) { cds[tid] = v; hasCd = true; }
    }
    if (carriers.length === 0 && !hasCd) return null;
    return { c: carriers, cd: cds };
}

function importPersistState(obj) {
    if (!obj || typeof obj !== "object") return;
    if (obj.cd && typeof obj.cd === "object") {
        for (var tid in obj.cd) {
            if (!Object.prototype.hasOwnProperty.call(obj.cd, tid)) continue;
            conduitCdByTeam[String(tid)] = Math.max(0, Number(obj.cd[tid]) || 0);
        }
    }
    if (obj.c && obj.c.length > 0 && Groups && Groups.unit) {
        var snap = colonyMod.getSnapshot();
        var eUnits = (snap && snap.erekirUnits) ? snap.erekirUnits : [];
        for (var i = 0; i < obj.c.length; i++) {
            var e = obj.c[i];
            if (!e || e.length < 7) continue;
            var tName = String(e[0]);
            var uTid = Number(e[1]) | 0;
            var nTid = Number(e[2]) | 0;
            var ux = Number(e[3]), uy = Number(e[4]);
            var prog = Math.max(0.05, Math.min(0.99, Number(e[5]) / 1000.0));
            var rev = (Number(e[6]) === 1);
            var neoTm = null;
            try { neoTm = Team.get(nTid); } catch (eTm) {}
            if (!neoTm) continue;

            var bestU = null;
            var bestD2 = 48 * 48;
            for (var ui = 0; ui < eUnits.length; ui++) {
                var cand = eUnits[ui];
                if (!isUnitValid(cand) || cand.team.id !== uTid || String(cand.type.name || "") !== tName) continue;
                var dx = cand.x - ux;
                var dy = cand.y - uy;
                var d2 = dx * dx + dy * dy;
                if (d2 < bestD2) {
                    bestD2 = d2;
                    bestU = cand;
                }
            }
            if (bestU) {
                var uKey = normalizeUnitKey(bestU);
                var sp = uKey ? unitInfectMod.getUnitSpecByName(uKey) : null;
                trojanUnits[bestU.id] = {
                    unit: bestU,
                    uName: uKey || tName,
                    tier: sp ? sp.tier : 1,
                    neoTeam: neoTm,
                    prog: prog,
                    revealed: rev,
                    warned: rev,
                    deepBase: false
                };
            }
        }
    }
}

function resetWorld() {
    peakProgById = {};
    trojanUnits = {};
    conduitPulses = [];
    conduitCdByTeam = {};
    trojanRings = [];
    clientTrojanUnits = [];
    clientConduitOrbs = [];
    unitTickAccum = 0;
    conduitMoveAccum = 0;
    conduitScanAccum = 0;
    syncAccum = 0;
    hadSyncData = false;
}

module.exports = {
    initTrojans: initTrojans,
    updateTrojans: updateTrojans,
    drawTrojanEffects: drawTrojanEffects,
    getRevealedSummary: getRevealedSummary,
    exportPersistState: exportPersistState,
    importPersistState: importPersistState,
    resetWorld: resetWorld
};
