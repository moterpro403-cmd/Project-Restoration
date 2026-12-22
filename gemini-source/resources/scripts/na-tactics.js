// Neoplasm: Living Infection + Apex - Tactical Death Avoidance & Threat Intelligence (v1.9.9)
// 1. Live Damage Early-Warning (stamps threat when units take heavy damage BEFORE dying)
// 2. Sighted Enemy Turret Scouting (splits Ground-only vs Air-only turret threat cleanly)
// 3. Breach Carve-Out & Surge Impulse (clears heatmap & rushes newly opened turret gaps)
// 4. Role-Based Threat Sensitivity (T5 Spearheads tank, Colonizers/Medics retreat & dodge 2x)
// 5. Coarse Air-Flank Waypoint Planner (eliminates flyer oscillation against wide AA lines)
// 6. Custom Apex Unit & Heavy Fortification Death Weighting
// 7. Optional Camera-Clipped Tactical Threat Heatmap Overlay

var config = require("na-config");
var colonyMod = require("na-colony");
var droppodsMod = require("na-droppods");
var metaMod = require("na-metastasis");
var evoMod = require("na-evolution");

var eventsHooked = false;
var senseAccum = 0;
var turretScoutAccum = 0;
var rallyFixAccum = 0;
var flankAccum = 0;
var steerAccum = 0;
var watchdogAccum = 0;
var heartGuardAccum = 0;
var unitTuningDone = false;

var lastHpByUnitId = {};
var lastHeartHpById = {};
var breachByTeam = {};        // tid -> { x, y, expire }
var airFlankByTeam = {};      // tid -> { x, y, active, directThreat, flankThreat, enemyX, enemyY }
var heartDistressByTeam = {}; // tid -> { heart, hx, hy, target, tx, ty, severity, expire }
var heartDefenderById = {};   // uid -> { unit, team, mode, hx, hy, target, tx, ty, expire, orbitAng, stuckTicks, lastX, lastY, jukeSign }
var stuckTrackById = {};      // uid -> { x, y, stuckSec, jukeSign }
var rescueDriveById = {};     // uid -> { unit, tx, ty, isStep, jukeSign, useJuke, expire }
var tmpVec = null;
var queryEnemyTeamCtx = null;
var cachedAliveUnitBoolf = null;
var cachedEnemyTeamUnitBoolf = null;
var cachedAliveBuildBoolf = null;

function getAliveUnitBoolf() {
    if (!cachedAliveUnitBoolf) {
        cachedAliveUnitBoolf = boolf(function(o) { return o && !o.dead; });
    }
    return cachedAliveUnitBoolf;
}

function getEnemyTeamUnitBoolf() {
    if (!cachedEnemyTeamUnitBoolf) {
        cachedEnemyTeamUnitBoolf = boolf(function(o) { return o && !o.dead && o.team !== queryEnemyTeamCtx; });
    }
    return cachedEnemyTeamUnitBoolf;
}

function getAliveBuildBoolf() {
    if (!cachedAliveBuildBoolf) {
        cachedAliveBuildBoolf = boolf(function(b) { return b && !b.dead; });
    }
    return cachedAliveBuildBoolf;
}

var APEX_UNIT_DEATH_WEIGHTS = {
    "restored-mind-abyssal-leviathan": { ground: 5.2, air: 0 },
    "restored-mind-spore-matriarch":   { ground: 0,   air: 4.0 },
    "restored-mind-viper-siphon":      { ground: 2.8, air: 0 },
    "restored-mind-blight-mite":       { ground: 1.1, air: 0 },
    "restored-mind-spore-infector":    { ground: 0,   air: 2.2 },
    "restored-mind-spore-scavenger":   { ground: 0,   air: 1.2 },
    "restored-mind-carrion-ram":       { ground: 3.4, air: 0 },
    "restored-mind-blight-wasp":       { ground: 0,   air: 2.6 },
    "restored-mind-plague-colossus":   { ground: 4.4, air: 0 }
};

var HIGH_VALUE_ORGAN_DEATH_WEIGHTS = {
    "restored-mind-neoplasm-chitin-bastion":  4.2,
    "restored-mind-neoplasm-aegis-gland":     4.8,
    "restored-mind-neoplasm-spine-lance":     3.6,
    "restored-mind-neoplasm-magma-spitter":   3.6,
    "restored-mind-neoplasm-bio-pump":        3.2,
    "restored-mind-neoplasm-arkyic-digestor": 3.4,
    "restored-mind-neoplasm-leviathan-pod":   5.0,
    "restored-mind-neoplasm-matriarch-pod":   3.8,
    "restored-mind-neoplasm-flak-polyp":      3.5,
    "restored-mind-neoplasm-spore-howitzer":  4.0,
    "restored-mind-neoplasm-drop-launcher":   4.4,
    "restored-mind-neoplasm-infector-pod":    3.6,
    "restored-mind-neoplasm-drop-husk":       3.0,
    "restored-mind-neoplasm-payload-driver":  3.8,
    "restored-mind-neoplasm-payload-catapult": 4.4,
    "restored-mind-neoplasm-ram-pod":          3.6,
    "restored-mind-neoplasm-wasp-pod":         3.4,
    "restored-mind-neoplasm-colossus-pod":     4.4,
    "restored-mind-neoplasm-rift-pod":         5.0,
    "restored-mind-neoplasm-burrow-maw":       4.4,
    "restored-mind-neoplasm-siphon-maw":       3.8,
    "restored-mind-neoplasm-weaver-pod":       3.6,
    "restored-mind-neoplasm-lurker-pod":       3.8,
    "restored-mind-neoplasm-acid-sprayer":     3.0,
    "restored-mind-neoplasm-carapace-gate":    3.4,
    "restored-mind-neoplasm-spore-beacon":     3.2
};

var ROLE_T5_SPEARHEAD = {
    "restored-mind-pallium": true,
    "restored-mind-neoplasm-behemoth": true,
    "restored-mind-abyssal-leviathan": true,
    "restored-mind-rift-sovereign": true
};

var ROLE_ARTILLERY_KITER = {
    "restored-mind-viper-siphon": true,
    "restored-mind-neoplasm-lancer": true,
    "restored-mind-plague-colossus": true
};

var ROLE_FRAGILE_SUPPORT = {
    "restored-mind-vesicle": true,
    "restored-mind-matte": true,
    "restored-mind-neoplasm-leech": true,
    "restored-mind-brood-weaver": true
};

var ROLE_AIR_FLANKER = {
    "restored-mind-flying-neoplasm-squid": true,
    "restored-mind-kalyx": true,
    "restored-mind-spore-matriarch": true,
    "restored-mind-matte": true,
    "restored-mind-spore-infector": true,
    "restored-mind-blight-wasp": true
};

function ensureTmpVec() {
    if (!tmpVec) tmpVec = new Vec2();
    return tmpVec;
}

function isTurretBlock(block) {
    if (!block) return false;
    try {
        if (typeof BaseTurret !== "undefined" && block instanceof BaseTurret) return true;
        if (typeof Turret !== "undefined" && block instanceof Turret) return true;
    } catch (e) {}
    return false;
}

function hookDeathAndBreachEvents() {
    if (eventsHooked) return;
    eventsHooked = true;

    // 1. Clean up live HP tracking on unit death (Java NeoplasmColonyManager.UnitDestroyEvent stamps
    //    unified HP/tier-scaled threat for all base Java, Apex HJSON, and Infested Erekir units!)
    try {
        if (typeof UnitDestroyEvent !== "undefined") {
            Events.on(UnitDestroyEvent, function(e) {
                if (!e || !e.unit || !e.unit.id) return;
                delete lastHpByUnitId[String(e.unit.id)];
            });
        }
    } catch (eU) {
        Log.err("[NeoplasmTactics] UnitDestroyEvent hook error: " + eU);
    }

    // 2. High-Value Organ Death Weighting + Enemy Turret Breach Carve-Out!
    try {
        if (typeof BlockDestroyEvent !== "undefined") {
            Events.on(BlockDestroyEvent, function(e) {
                if (Vars.net && Vars.net.client()) return;
                if (!e || !e.tile || !e.tile.build || !e.tile.build.block) return;

                var b = e.tile.build;
                var blk = b.block;
                var bn = String(blk.name || "");
                var wx = b.x;
                var wy = b.y;

                // [A] Custom high-value Neoplasm organ destroyed -> stamp strong ground threat
                var orgWeight = HIGH_VALUE_ORGAN_DEATH_WEIGHTS[bn];
                if (orgWeight && orgWeight > 0) {
                    colonyMod.addGroundThreat(b.team, wx, wy, orgWeight, 5);
                    return;
                }

                // [B] Enemy turret destroyed -> carve out heatmap around rubble & wake breach surge!
                if (isTurretBlock(blk) && !colonyMod.isNeoplasmOrgan(blk)) {
                    var snap = colonyMod.getSnapshot();
                    if (!snap || !snap.teamList) return;
                    var maxDistPx = 58 * Vars.tilesize;
                    var maxDist2 = maxDistPx * maxDistPx;

                    for (var i = 0; i < snap.teamList.length; i++) {
                        var col = snap.teamList[i];
                        if (!col || col.team === b.team || col.hearts <= 0) continue;
                        var main = col.components[0];
                        if (!main) continue;
                        var dx = main.centerX * Vars.tilesize - wx;
                        var dy = main.centerY * Vars.tilesize - wy;
                        // Carve for any colony within 58 tiles (or with any threat currently at that spot)
                        var localG = colonyMod.getGroundThreat(col.team, e.tile.x, e.tile.y);
                        var localA = colonyMod.getAirThreat(col.team, e.tile.x, e.tile.y);
                        if (dx * dx + dy * dy <= maxDist2 || localG >= 0.4 || localA >= 0.4) {
                            colonyMod.carveThreatRadius(col.team, wx, wy, 5, 0.10);
                            colonyMod.markPathfinderThreatDirtyNow(col.team);
                            breachByTeam[String(col.team.id)] = {
                                x: wx,
                                y: wy,
                                expire: Time.time + 600
                            };
                            // Break rally & bridge breach point directly into 60 FPS Java NeoplasmAIController!
                            try {
                                var stBr = colonyMod.getColonyStateObj(col.team);
                                if (stBr) {
                                    if (typeof stBr.assaultTime === "number" && stBr.assaultTime < 720) {
                                        stBr.assaultTime = 720;
                                    }
                                    stBr.breachX = wx;
                                    stBr.breachY = wy;
                                    stBr.breachExpire = Time.time + 600;
                                    colonyMod.setColonyBreach(col.team, wx, wy, Time.time + 600);
                                }
                            } catch (eBr) {}
                        }
                    }
                }
            });
        }
    } catch (eB) {
        Log.err("[NeoplasmTactics] BlockDestroyEvent hook error: " + eB);
    }
}

function senseLiveDamageAndTurrets(snap) {
    if (!colonyMod.isDeathAvoidanceEnabled()) return;

    // 1. Early-warning damage sensing on living Neoplasm units (before they die!)
    var units = snap.bioUnits;
    var seen = {};
    if (units && units.length > 0) {
        for (var i = 0; i < units.length; i++) {
            var u = units[i];
            if (!u || u.dead || !u.team) continue;
            var uid = String(u.id);
            seen[uid] = true;

            var maxHp = Math.max(1, u.maxHealth || 100);
            var hp = u.health;
            var prev = lastHpByUnitId[uid];
            lastHpByUnitId[uid] = hp;

            if (prev !== undefined && prev > hp) {
                var lostFrac = (prev - hp) / maxHp;
                var hpFrac = hp / maxHp;
                if (lostFrac >= 0.18 || (hpFrac < 0.45 && lostFrac >= 0.08)) {
                    var isGiant = (Vars.world.width() * Vars.world.height() >= 140000);
                    var maxAmt = isGiant ? 1.40 : 2.40;
                    var stampAmt = Math.min(maxAmt, 0.80 + lostFrac * 2.8);
                    var flying = !!(u.type && u.type.flying);
                    if (flying) {
                        colonyMod.addAirThreat(u.team, u.x, u.y, stampAmt, 4);
                    } else {
                        colonyMod.addGroundThreat(u.team, u.x, u.y, stampAmt, 4);
                    }
                }
            }
        }
    }

    for (var k in lastHpByUnitId) {
        if (!Object.prototype.hasOwnProperty.call(lastHpByUnitId, k)) continue;
        if (!seen[k]) delete lastHpByUnitId[k];
    }

}

function scoutSightedTurrets(snap) {
    if (!colonyMod.isDeathAvoidanceEnabled()) return;
    // 2. Sighted Enemy Turret, Pylon & Cryo-Dome Scouting (throttled to 4.5s)
    var units = snap.bioUnits;
    var turretsList = snap.enemyTurrets || [];
    var pylonsList = snap.pylons || [];
    var domesList = snap.cryoDomes || [];
    if ((turretsList.length === 0 && pylonsList.length === 0 && domesList.length === 0) || snap.teamList.length === 0) return;
    var isGiant = (Vars.world.width() * Vars.world.height() >= 140000);

    for (var ti = 0; ti < snap.teamList.length; ti++) {
        var col = snap.teamList[ti];
        if (!col || col.hearts <= 0) continue;
        var cTeam = col.team;

        // Gather up to 12 scout positions (combat units + frontline hearts)
        var scouts = [];
        for (var ui = 0; ui < units.length && scouts.length < 9; ui++) {
            var su = units[ui];
            if (su && !su.dead && su.team === cTeam) {
                scouts.push({ x: su.x, y: su.y });
            }
        }
        for (var ci = 0; ci < col.components.length && scouts.length < 16; ci++) {
            var comp = col.components[ci];
            if (!comp || !comp.hearts) continue;
            for (var hi = 0; hi < comp.hearts.length && scouts.length < 16; hi++) {
                var hb = comp.hearts[hi];
                if (hb && !hb.dead) scouts.push({ x: hb.x, y: hb.y });
            }
        }
        if (scouts.length === 0) continue;

        var stamped = 0;
        for (var ei = 0; ei < turretsList.length && stamped < 14; ei++) {
            var et = turretsList[ei];
            if (!et.build || et.build.dead || et.team === cTeam) continue;

            // Check if any scout is within firing/sight range of this enemy turret
            var sightR = (et.range || 160) + 48;
            var sightR2 = sightR * sightR;
            var spotted = false;
            for (var si = 0; si < scouts.length; si++) {
                var dx = scouts[si].x - et.x;
                var dy = scouts[si].y - et.y;
                if (dx * dx + dy * dy <= sightR2) {
                    spotted = true;
                    break;
                }
            }
            if (!spotted) continue;

            var tx = Math.floor(et.x / Vars.tilesize);
            var ty = Math.floor(et.y / Vars.tilesize);
            var radCells = Math.max(3, Math.min(7, Math.round((et.range || 160) / 44)));
            if (et.targetGround && colonyMod.getGroundThreat(cTeam, tx, ty) < 2.8) {
                colonyMod.addGroundThreat(cTeam, et.x, et.y, isGiant ? 0.55 : 0.75, radCells);
            }
            if (et.targetAir && colonyMod.getAirThreat(cTeam, tx, ty) < 4.5) {
                colonyMod.addAirThreat(cTeam, et.x, et.y, 0.90, radCells);
            }
            stamped++;
        }

        // Also stamp active enemy Quarantine Pylons and Cryo-Domes near friendly units/hearts
        var containR2 = 176 * 176;
        for (var pi = 0; pi < pylonsList.length && stamped < 18; pi++) {
            var py = pylonsList[pi];
            if (!py || !py.build || py.build.dead || py.team === cTeam) continue;
            var pySpotted = false;
            for (var s1 = 0; s1 < scouts.length; s1++) {
                var pdx = scouts[s1].x - py.x;
                var pdy = scouts[s1].y - py.y;
                if (pdx * pdx + pdy * pdy <= containR2) { pySpotted = true; break; }
            }
            if (!pySpotted) continue;
            var ptx = Math.floor(py.x / Vars.tilesize);
            var pty = Math.floor(py.y / Vars.tilesize);
            if (colonyMod.getGroundThreat(cTeam, ptx, pty) < 3.6) {
                colonyMod.addGroundThreat(cTeam, py.x, py.y, 1.6, 5);
            }
            if (colonyMod.getAirThreat(cTeam, ptx, pty) < 3.6) {
                colonyMod.addAirThreat(cTeam, py.x, py.y, 1.3, 5);
            }
            stamped++;
        }

        for (var di = 0; di < domesList.length && stamped < 20; di++) {
            var dm = domesList[di];
            if (!dm || dm.dead || dm.team === cTeam) continue;
            var dmSpotted = false;
            for (var s2 = 0; s2 < scouts.length; s2++) {
                var ddx = scouts[s2].x - dm.x;
                var ddy = scouts[s2].y - dm.y;
                if (ddx * ddx + ddy * ddy <= containR2) { dmSpotted = true; break; }
            }
            if (!dmSpotted) continue;
            var dtx = Math.floor(dm.x / Vars.tilesize);
            var dty = Math.floor(dm.y / Vars.tilesize);
            if (colonyMod.getGroundThreat(cTeam, dtx, dty) < 3.0) {
                colonyMod.addGroundThreat(cTeam, dm.x, dm.y, 1.2, 5);
            }
            if (colonyMod.getAirThreat(cTeam, dtx, dty) < 3.0) {
                colonyMod.addAirThreat(cTeam, dm.x, dm.y, 1.0, 5);
            }
            stamped++;
        }
    }
}

function sampleLaneAirThreat(team, x0, y0, x1, y1, mx, my) {
    var sum = 0;
    var steps = 8;
    for (var s = 1; s < steps; s++) {
        var t = s / steps;
        var omt = 1.0 - t;
        // Quadratic Bezier point through midpoint (mx, my)
        var px = omt * omt * x0 + 2 * omt * t * mx + t * t * x1;
        var py = omt * omt * y0 + 2 * omt * t * my + t * t * y1;
        var tx = Math.max(1, Math.min(Vars.world.width() - 2, Math.floor(px / Vars.tilesize)));
        var ty = Math.max(1, Math.min(Vars.world.height() - 2, Math.floor(py / Vars.tilesize)));
        sum += colonyMod.getAirThreat(team, tx, ty);
    }
    return sum;
}

function syncColonySanctuaryToJava(col, jst) {
    if (!col || !jst || !col.components || col.components.length === 0) return;
    var main = col.components[0];
    var pick = null;
    if (main.aegisGlands && main.aegisGlands.length > 0) pick = main.aegisGlands[0];
    if (!pick && main.synapses && main.synapses.length > 0) pick = main.synapses[0];
    if (!pick && main.hearts && main.hearts.length > 0) pick = main.hearts[0];
    if (pick && !pick.dead) {
        try {
            jst.sanctX = pick.x;
            jst.sanctY = pick.y;
            colonyMod.setColonySanctuary(col.team, pick.x, pick.y);
        } catch (eS) {}
    }
}

function updateAirFlankWaypoints(snap) {
    if (!colonyMod.isDeathAvoidanceEnabled()) {
        airFlankByTeam = {};
        if (snap && snap.teamList) {
            for (var ci = 0; ci < snap.teamList.length; ci++) {
                var cOff = snap.teamList[ci];
                if (!cOff) continue;
                var stOff = colonyMod.getColonyStateObj(cOff.team);
                if (stOff) {
                    try {
                        stOff.airFlankActive = false;
                        syncColonySanctuaryToJava(cOff, stOff);
                    } catch (eOff) {}
                }
            }
        }
        return;
    }

    var worldW = Vars.world.unitWidth();
    var worldH = Vars.world.unitHeight();

    for (var i = 0; i < snap.teamList.length; i++) {
        var col = snap.teamList[i];
        var tid = String(col.team.id);
        var jst = colonyMod.getColonyStateObj(col.team);
        var main = col.components[0];
        if (!main || col.hearts <= 0) {
            delete airFlankByTeam[tid];
            if (jst) { try { jst.airFlankActive = false; } catch (eA0) {} }
            continue;
        }

        if (jst) syncColonySanctuaryToJava(col, jst);

        var sx = main.centerX * Vars.tilesize;
        var sy = main.centerY * Vars.tilesize;
        var ec = null;
        try {
            if (Vars.teams && Vars.teams.closestEnemyCore) {
                ec = Vars.teams.closestEnemyCore(sx, sy, col.team);
            }
        } catch (eEc) {}
        if (!ec) {
            delete airFlankByTeam[tid];
            if (jst) { try { jst.airFlankActive = false; } catch (eA1) {} }
            continue;
        }

        var ex = ec.x;
        var ey = ec.y;
        var dx = ex - sx;
        var dy = ey - sy;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 200) {
            delete airFlankByTeam[tid];
            if (jst) { try { jst.airFlankActive = false; } catch (eA2) {} }
            continue;
        }

        var midX = (sx + ex) * 0.5;
        var midY = (sy + ey) * 0.5;
        var px = -dy / dist;
        var py = dx / dist;
        var aaTier = evoMod.getTraitTier(col.team, "antiAir");
        var specFl = evoMod.getSpecialization(col.team);
        var wideFlank = (aaTier >= 2 || specFl === "skyraider");

        var nearOff = Math.min(24 * Vars.tilesize, dist * 0.30);
        var wideOff = Math.min((wideFlank ? 48 : 40) * Vars.tilesize, dist * (wideFlank ? 0.52 : 0.44));
        var candOffs = [nearOff, -nearOff, wideOff, -wideOff];

        var directThr = sampleLaneAirThreat(col.team, sx, sy, ex, ey, midX, midY);
        var bestSideX = midX;
        var bestSideY = midY;
        var bestSideThr = 999999;

        for (var c = 0; c < candOffs.length; c++) {
            var off = candOffs[c];
            var cx = Math.max(48, Math.min(worldW - 48, midX + px * off));
            var cy = Math.max(48, Math.min(worldH - 48, midY + py * off));
            var cThr = sampleLaneAirThreat(col.team, sx, sy, ex, ey, cx, cy);
            // Tiny preference for inner near-flank when threats match closely
            var score = cThr + (Math.abs(off) > nearOff * 1.1 ? 0.15 : 0.0);
            if (score < bestSideThr) {
                bestSideThr = cThr;
                bestSideX = cx;
                bestSideY = cy;
            }
        }

        var triggerThr = wideFlank ? 2.2 : 4.2;
        var marginMult = wideFlank ? 0.78 : 0.62;
        if (directThr >= triggerThr && bestSideThr < directThr * marginMult) {
            airFlankByTeam[tid] = {
                x: bestSideX,
                y: bestSideY,
                active: true,
                directThreat: directThr,
                flankThreat: bestSideThr,
                enemyX: ex,
                enemyY: ey
            };
            if (jst) {
                try {
                    jst.airFlankX = bestSideX;
                    jst.airFlankY = bestSideY;
                    jst.airFlankEnemyX = ex;
                    jst.airFlankEnemyY = ey;
                    jst.airFlankActive = true;
                } catch (eJ1) {}
            }
        } else {
            delete airFlankByTeam[tid];
            if (jst) { try { jst.airFlankActive = false; } catch (eJ2) {} }
        }
    }
}

function findNearestSanctuary(unit, col) {
    if (!col || !col.components || col.components.length === 0) return null;
    var main = col.components[0];
    var best = null;
    var bestD2 = 999999999;

    function scanList(list) {
        if (!list) return;
        for (var i = 0; i < list.length; i++) {
            var b = list[i];
            if (!b || b.dead) continue;
            var dx = b.x - unit.x;
            var dy = b.y - unit.y;
            var d2 = dx * dx + dy * dy;
            if (d2 < bestD2) {
                bestD2 = d2;
                best = b;
            }
        }
    }

    scanList(main.aegisGlands);
    if (!best) scanList(main.synapses);
    if (!best) scanList(main.hearts);
    return best;
}

function isGroundStepPassable(u, wx, wy) {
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

function applySafeSteer(u, targetX, targetY, strength) {
    try {
        var v = ensureTmpVec();
        v.set(targetX - u.x, targetY - u.y);
        if (v.len2() < 4) return;
        // For ground units, verify a 12px step ahead is passable (otherwise slide +-38 deg around rock/wall)
        if (u.type && !u.type.flying) {
            var baseAng = Math.atan2(v.y, v.x);
            if (!isGroundStepPassable(u, u.x + Math.cos(baseAng) * 12, u.y + Math.sin(baseAng) * 12)) {
                var aPos = baseAng + 0.66;
                var aNeg = baseAng - 0.66;
                if (isGroundStepPassable(u, u.x + Math.cos(aPos) * 12, u.y + Math.sin(aPos) * 12)) {
                    v.set(Math.cos(aPos), Math.sin(aPos));
                } else if (isGroundStepPassable(u, u.x + Math.cos(aNeg) * 12, u.y + Math.sin(aNeg) * 12)) {
                    v.set(Math.cos(aNeg), Math.sin(aNeg));
                } else {
                    return;
                }
            }
        }
        var spd = (u.type && u.type.speed) ? u.type.speed : 1.0;
        v.setLength(spd * strength);
        if (typeof u.movePref === "function") {
            u.movePref(v);
        } else if (typeof u.moveAt === "function") {
            u.moveAt(v);
        }
    } catch (e) {}
}

function updateRoleBasedSteering(snap) {
    if (!colonyMod.isDeathAvoidanceEnabled()) return;

    var now = Time.time;

    // Expire old breach markers
    for (var bk in breachByTeam) {
        if (!Object.prototype.hasOwnProperty.call(breachByTeam, bk)) continue;
        if (breachByTeam[bk].expire <= now) delete breachByTeam[bk];
    }

    // Sanctuary retreat, spearhead breach push, wide air flanking, and artillery standoff kiting now run
    // natively at 60 FPS inside NeoplasmAIController / NeoplasmHugAI / NeoplasmFlyingAI.
    // JS only retains Containment-evolved Quarantine Pylon avoidance so units don't fight Java steering.
    if (!snap.pylons || snap.pylons.length === 0) return;
    var units = snap.bioUnits;
    if (!units || units.length === 0) return;

    var contTierByTid = {};

    for (var i = 0; i < units.length; i++) {
        var u = units[i];
        if (!u || u.dead || !u.type || !u.team) continue;
        if (!colonyMod.useColonyAI(u)) continue;

        var nm = String(u.type.name || "");
        if (!ROLE_FRAGILE_SUPPORT[nm]) continue;
        if (nm === "restored-mind-vesicle" && metaMod.isMetastasisActive(u.team)) continue;
        var dEntry = heartDefenderById[String(u.id)];
        if (dEntry && dEntry.expire > now) continue;

        var tid = String(u.team.id);
        var uContT = contTierByTid[tid];
        if (typeof uContT !== "number") {
            uContT = evoMod.getTraitTier(u.team, "containment");
            contTierByTid[tid] = uContT;
        }
        if (uContT < 1) continue;

        // Defer to native sanctuary retreat if the Java controller is actively retreating
        var isRetreating = false;
        try {
            var ctrl = u.controller ? u.controller() : null;
            if (ctrl && ctrl.retreating) isRetreating = true;
        } catch (eRt) {}
        if (isRetreating) continue;

        for (var pi = 0; pi < snap.pylons.length; pi++) {
            var py = snap.pylons[pi];
            if (!py || !py.build || py.build.dead || py.team === u.team) continue;
            var pdx = u.x - py.x;
            var pdy = u.y - py.y;
            if (pdx * pdx + pdy * pdy < 142 * 142) {
                applySafeSteer(u, u.x + pdx, u.y + pdy, 1.02);
                break;
            }
        }
    }
}

function setNativeTargetFlags(ut, flagList) {
    if (!ut || !flagList || flagList.length === 0) return;
    try {
        var existing = ut.targetFlags;
        if (!existing || !existing.getClass) return;
        var compCls = existing.getClass().getComponentType();
        var arr = java.lang.reflect.Array.newInstance(compCls, flagList.length);
        for (var i = 0; i < flagList.length; i++) {
            arr[i] = flagList[i];
        }
        ut.targetFlags = arr;
    } catch (e) {}
}

function tuneExistingUnitAIProperties() {
    if (unitTuningDone) return;
    unitTuningDone = true;

    try {
        var hasBF = (typeof BlockFlag !== "undefined");
        var fTurret  = hasBF ? BlockFlag.turret    : null;
        var fFactory = hasBF ? BlockFlag.factory   : null;
        var fGen     = hasBF ? BlockFlag.generator : null;
        var fReactor = hasBF ? BlockFlag.reactor   : null;
        var fCore    = hasBF ? BlockFlag.core      : null;
        var fRepair  = hasBF ? BlockFlag.repair    : null;

        function getU(name) {
            try { return Vars.content.unit(name); } catch (e) { return null; }
        }

        // Native Java BlockFlag[] priorities -> improves existing NeoplasmFlyingAI & NeoplasmHugAI targeting!
        if (hasBF) {
            setNativeTargetFlags(getU("restored-mind-spore-infector"),        [fFactory, fGen, fReactor, fTurret, null]);
            setNativeTargetFlags(getU("restored-mind-pallium"),               [fTurret, fReactor, fCore, null]);
            setNativeTargetFlags(getU("restored-mind-spore-matriarch"),       [fGen, fFactory, fTurret, null]);
            setNativeTargetFlags(getU("restored-mind-kalyx"),                 [fGen, fFactory, fTurret, null]);
            setNativeTargetFlags(getU("restored-mind-flying-neoplasm-squid"), [fTurret, fFactory, null]);
            setNativeTargetFlags(getU("restored-mind-neoplasm-leech"),        [fRepair, fTurret, null]);
            setNativeTargetFlags(getU("restored-mind-viper-siphon"),          [fTurret, fFactory, fReactor, fCore, null]);
            setNativeTargetFlags(getU("restored-mind-neoplasm-lancer"),       [fTurret, fFactory, fCore, null]);
            setNativeTargetFlags(getU("restored-mind-neoplasm-behemoth"),     [fTurret, fReactor, fCore, null]);
            setNativeTargetFlags(getU("restored-mind-abyssal-leviathan"),     [fTurret, fReactor, fCore, null]);
            setNativeTargetFlags(getU("restored-mind-carrion-ram"),           [fTurret, fFactory, fCore, null]);
            setNativeTargetFlags(getU("restored-mind-blight-wasp"),           [fGen, fFactory, fTurret, null]);
            setNativeTargetFlags(getU("restored-mind-plague-colossus"),       [fTurret, fReactor, fFactory, fCore, null]);

            // Infested Erekir units (5 tanks, 5 mechs, 5 ships)
            setNativeTargetFlags(getU("restored-mind-infested-stell"),        [fTurret, fFactory, fCore, null]);
            setNativeTargetFlags(getU("restored-mind-infested-locus"),        [fTurret, fFactory, fCore, null]);
            setNativeTargetFlags(getU("restored-mind-infested-precept"),      [fTurret, fFactory, fGen, fCore, null]);
            setNativeTargetFlags(getU("restored-mind-infested-vanquish"),     [fTurret, fReactor, fFactory, fCore, null]);
            setNativeTargetFlags(getU("restored-mind-infested-conquer"),      [fTurret, fReactor, fCore, null]);
            setNativeTargetFlags(getU("restored-mind-infested-merui"),        [fTurret, fGen, fFactory, null]);
            setNativeTargetFlags(getU("restored-mind-infested-cleroi"),       [fTurret, fFactory, fCore, null]);
            setNativeTargetFlags(getU("restored-mind-infested-anthicus"),     [fTurret, fFactory, fReactor, fCore, null]);
            setNativeTargetFlags(getU("restored-mind-infested-tecta"),        [fTurret, fFactory, fCore, null]);
            setNativeTargetFlags(getU("restored-mind-infested-collaris"),     [fTurret, fReactor, fCore, null]);
            setNativeTargetFlags(getU("restored-mind-infested-elude"),        [fGen, fFactory, fTurret, null]);
            setNativeTargetFlags(getU("restored-mind-infested-avert"),        [fGen, fFactory, fTurret, null]);
            setNativeTargetFlags(getU("restored-mind-infested-obviate"),      [fGen, fFactory, fTurret, null]);
            setNativeTargetFlags(getU("restored-mind-infested-quell"),        [fTurret, fReactor, fFactory, fCore, null]);
            setNativeTargetFlags(getU("restored-mind-infested-disrupt"),      [fTurret, fReactor, fCore, null]);
        }

        // Matte Carrier: disable rotateMoveFirst so compiled HelperBlobAI glides cleanly without pivot stalls!
        var matte = getU("restored-mind-matte");
        if (matte) {
            try { matte.rotateMoveFirst = false; } catch (eMt) {}
        }

        // Normalize costLegs on leg units so NeoplasmHugAI.pathfind() routes over shallow water & rubble cleanly!
        if (typeof Pathfinder !== "undefined" && typeof Pathfinder.costLegs === "number") {
            var legNames = [
                "restored-mind-blight-mite",
                "restored-mind-viper-siphon",
                "restored-mind-abyssal-leviathan",
                "restored-mind-walky",
                "restored-mind-neoplasm-lancer",
                "restored-mind-neoplasm-behemoth",
                "restored-mind-carrion-ram",
                "restored-mind-plague-colossus",
                "restored-mind-infested-merui",
                "restored-mind-infested-cleroi",
                "restored-mind-infested-anthicus",
                "restored-mind-infested-tecta",
                "restored-mind-infested-collaris"
            ];
            for (var i = 0; i < legNames.length; i++) {
                var lu = getU(legNames[i]);
                if (lu) {
                    try {
                        lu.flowfieldPathType = Pathfinder.costLegs;
                        lu.allowLegStep = true;
                        lu.drownTimeMultiplier = 999;
                    } catch (eLg) {}
                }
            }
        }
    } catch (eTune) {
        Log.err("[NeoplasmTactics] Unit AI property tuning error: " + eTune);
    }
}

function isTileOpenForRally(tx, ty, team) {
    if (tx < 4 || ty < 4 || tx >= Vars.world.width() - 4 || ty >= Vars.world.height() - 4) return false;
    var t = Vars.world.tile(tx, ty);
    if (!t) return false;
    try {
        if (t.solid() || t.build != null) return false;
        var fl = t.floor();
        if (!fl) return false;
        if (fl.isDeep && fl.isDeep()) return false;
        if (typeof fl.damageTaken === "number" && fl.damageTaken > 0) return false;
        if (colonyMod.getGroundThreat(team, tx, ty) >= 3.8) return false;
        return true;
    } catch (e) {
        return false;
    }
}

function sanitizeJavaRallyPoints(snap) {
    if (!snap || !snap.teamList || snap.teamList.length === 0) return;

    for (var i = 0; i < snap.teamList.length; i++) {
        var col = snap.teamList[i];
        if (!col || col.hearts <= 0) continue;
        var st = colonyMod.getColonyStateObj(col.team);
        if (!st) continue;

        try {
            // Respect player custom rally pings!
            if (st.customRally) continue;
            // While a Cardius Heart is under active attack, hold the rally point at the threatened Heart!
            var hd = heartDistressByTeam[String(col.team.id)];
            if (hd && hd.expire > Time.time && hd.severity >= 2) continue;
            if (typeof st.rallyX !== "number" || typeof st.rallyY !== "number") continue;
            if (st.rallyX < 0 || st.rallyY < 0) continue;

            var rtx = Math.floor(st.rallyX / Vars.tilesize);
            var rty = Math.floor(st.rallyY / Vars.tilesize);

            // If Java's auto-rally is ALREADY on open, passable, safe ground, leave it untouched!
            if (isTileOpenForRally(rtx, rty, col.team)) continue;

            // Otherwise spiral outward (radius 2..14) to snap rallyX/Y onto a real open staging tile
            // (fixes NeoplasmHugAI ground units faceplanting into cliffs/lava during 14s rally!)
            var found = false;
            for (var r = 2; r <= 14 && !found; r += 2) {
                for (var dx = -r; dx <= r && !found; dx += 2) {
                    for (var dy = -r; dy <= r; dy += 2) {
                        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
                        var cx = rtx + dx;
                        var cy = rty + dy;
                        if (isTileOpenForRally(cx, cy, col.team)) {
                            st.rallyX = cx * Vars.tilesize;
                            st.rallyY = cy * Vars.tilesize;
                            found = true;
                            break;
                        }
                    }
                }
            }
        } catch (eRal) {}
    }
}

function isUnitActivelyFighting(u) {
    if (!u || u.dead) return false;
    try {
        if (u.isShooting) return true;
        if (u.mounts && u.mounts.length > 0) {
            for (var m = 0; m < u.mounts.length; m++) {
                var mt = u.mounts[m];
                if (mt && mt.shoot) return true;
            }
        }
    } catch (e1) {}
    return false;
}

function isUnitAtActiveRally(u) {
    try {
        var st = colonyMod.getColonyStateObj(u.team);
        if (!st || st.rallyX < 0 || st.rallyY < 0) return false;
        if (st.assaultTime > 0 || st.adrenalTime > 0) return false;
        var dx = u.x - st.rallyX;
        var dy = u.y - st.rallyY;
        return (dx * dx + dy * dy <= 68 * 68);
    } catch (e) {
        return false;
    }
}

function getVanillaFlowStep(u) {
    if (!u || !u.team || !u.type || u.type.flying) return null;
    try {
        if (typeof Vars === "undefined" || !Vars.pathfinder || typeof Pathfinder === "undefined") return null;
        var tile = u.tileOn();
        if (!tile) return null;
        var costType = (typeof u.type.flowfieldPathType === "number" && u.type.flowfieldPathType >= 0)
            ? u.type.flowfieldPathType : Pathfinder.costGround;
        var field = Vars.pathfinder.getField(u.team, costType, Pathfinder.fieldCore);
        if (field) {
            var next = Vars.pathfinder.getTargetTile(tile, field);
            if (next && next !== tile) return next;
        }
        if (costType !== Pathfinder.costLegs && typeof Pathfinder.costLegs === "number") {
            var lf = Vars.pathfinder.getField(u.team, Pathfinder.costLegs, Pathfinder.fieldCore);
            if (lf) {
                var ln = Vars.pathfinder.getTargetTile(tile, lf);
                if (ln && ln !== tile) return ln;
            }
        }
    } catch (e) {}
    return null;
}

function findGentleRescueGoal(u, snap) {
    var nm = String(u.type.name || "");
    var isFly = !!(u.type.flying);

    // 1. Stranded Vesicle (when no friendly Matte Carrier is alive to airlift it) -> open 3x3 vent!
    if (nm === "restored-mind-vesicle" && droppodsMod && typeof droppodsMod.getCachedVents === "function") {
        var hasMatte = false;
        for (var mi = 0; mi < snap.bioUnits.length; mi++) {
            var mu = snap.bioUnits[mi];
            if (mu && !mu.dead && mu.team === u.team && mu.type && String(mu.type.name || "") === "restored-mind-matte") {
                hasMatte = true;
                break;
            }
        }
        if (!hasMatte) {
            try {
                var vents = droppodsMod.getCachedVents();
                var bestV = null;
                var bestVD2 = 999999999;
                for (var v = 0; v < vents.length; v++) {
                    var vt = vents[v];
                    if (droppodsMod.classifyVentState(vt.x, vt.y, u.team) !== "open") continue;
                    var vwx = vt.x * Vars.tilesize;
                    var vwy = vt.y * Vars.tilesize;
                    var vd2 = ((vwx - u.x) * (vwx - u.x)) + ((vwy - u.y) * (vwy - u.y));
                    if (vd2 > 22 * 22 && vd2 < bestVD2) {
                        bestVD2 = vd2;
                        bestV = { x: vwx, y: vwy, isStep: false };
                    }
                }
                if (bestV) return bestV;
            } catch (eV) {}
        }
        return null;
    }

    // 2. Idle Matte Carrier -> gentle sanctuary patrol orbit instead of hovering dead-still
    if (nm === "restored-mind-matte") {
        var col = snap.teams[String(u.team.id)];
        var home = findNearestSanctuary(u, col);
        if (home) {
            var ang = Time.time * 0.018 + (u.id % 6);
            return { x: home.x + Math.cos(ang) * 76, y: home.y + Math.sin(ang) * 76, isStep: false };
        }
        return null;
    }

    // 3. Frozen Ground/Leg unit -> native Vars.pathfinder step out of PathfinderCustom dead-zone!
    if (!isFly) {
        var stepT = getVanillaFlowStep(u);
        if (stepT) return { x: stepT.worldx(), y: stepT.worldy(), isStep: true };
    }

    // 4. Nearest enemy building or core
    try {
        if (typeof Units !== "undefined" && Units.findEnemyTile) {
            var eb = Units.findEnemyTile(u.team, u.x, u.y, 500, getAliveBuildBoolf());
            if (eb) return { x: eb.x, y: eb.y, isStep: false };
        }
    } catch (eB) {}

    try {
        if (Vars.teams && Vars.teams.closestEnemyCore) {
            var ec = Vars.teams.closestEnemyCore(u.x, u.y, u.team);
            if (ec) return { x: ec.x, y: ec.y, isStep: false };
        }
    } catch (eC) {}

    return null;
}

function scanGenuinelyStuckUnits(snap, dtSec) {
    var units = snap.bioUnits;
    if (!units || units.length === 0) {
        stuckTrackById = {};
        rescueDriveById = {};
        return;
    }

    var seen = {};
    var now = Time.time;

    for (var i = 0; i < units.length; i++) {
        var u = units[i];
        if (!u || u.dead || !u.type || !u.team) continue;
        if (!colonyMod.useColonyAI(u)) continue;
        var uNmWd = String(u.type.name || "");
        if (uNmWd === "restored-mind-spore-scavenger" || uNmWd === "restored-mind-neoplasm-larva") continue;
        if (uNmWd === "restored-mind-vesicle" && metaMod.isMetastasisActive(u.team)) continue;
        if (heartDefenderById[String(u.id)]) continue;

        var uid = String(u.id);
        seen[uid] = true;

        var tr = stuckTrackById[uid];
        if (!tr) {
            stuckTrackById[uid] = { x: u.x, y: u.y, stuckSec: 0, jukeSign: (i % 2 === 0 ? 1 : -1) };
            continue;
        }

        // Flying units cannot get snagged on terrain walls; skip them so JS never fights 60 FPS NeoplasmFlyingAI!
        if (u.type.flying) {
            delete rescueDriveById[uid];
            continue;
        }

        // Never disturb a unit that is actively shooting or legitimately waiting at an open rally point!
        if (isUnitActivelyFighting(u) || isUnitAtActiveRally(u)) {
            tr.x = u.x;
            tr.y = u.y;
            tr.stuckSec = 0;
            delete rescueDriveById[uid];
            continue;
        }

        var dx = u.x - tr.x;
        var dy = u.y - tr.y;
        if (dx * dx + dy * dy >= 10 * 10) {
            tr.x = u.x;
            tr.y = u.y;
            tr.stuckSec = 0;
        } else {
            tr.stuckSec += dtSec;
            if (tr.stuckSec >= 2.4) {
                var goal = findGentleRescueGoal(u, snap);
                if (goal) {
                    if (tr.stuckSec >= 4.6) {
                        tr.jukeSign = -tr.jukeSign;
                        tr.stuckSec = 2.4;
                    }
                    rescueDriveById[uid] = {
                        unit: u,
                        tx: goal.x,
                        ty: goal.y,
                        isStep: !!goal.isStep,
                        jukeSign: tr.jukeSign,
                        useJuke: (!goal.isStep && !u.type.flying && tr.stuckSec >= 3.2),
                        expire: now + 108
                    };
                }
            }
        }
    }

    for (var k in stuckTrackById) {
        if (!Object.prototype.hasOwnProperty.call(stuckTrackById, k)) continue;
        if (!seen[k]) {
            delete stuckTrackById[k];
            delete rescueDriveById[k];
        }
    }
}

function tickGentleRescues() {
    var now = Time.time;
    var v = ensureTmpVec();

    for (var uid in rescueDriveById) {
        if (!Object.prototype.hasOwnProperty.call(rescueDriveById, uid)) continue;
        var dr = rescueDriveById[uid];
        var u = dr ? dr.unit : null;
        if (!dr || !u || u.dead || dr.expire <= now || !colonyMod.useColonyAI(u) || isUnitActivelyFighting(u)) {
            delete rescueDriveById[uid];
            continue;
        }

        if (dr.isStep && !u.type.flying) {
            var nextT = getVanillaFlowStep(u);
            if (nextT) {
                dr.tx = nextT.worldx();
                dr.ty = nextT.worldy();
            }
        }

        var dx = dr.tx - u.x;
        var dy = dr.ty - u.y;
        if (dx * dx + dy * dy < 12 * 12) {
            delete rescueDriveById[uid];
            continue;
        }

        try {
            v.set(dx, dy);
            if (dr.useJuke) v.rotate(dr.jukeSign * 38);
            var spd = (u.type && u.type.speed) ? u.type.speed : 1.0;
            v.setLength(spd);
            if (typeof u.movePref === "function") u.movePref(v);
            else if (typeof u.moveAt === "function") u.moveAt(v);
            if (!u.type.omniMovement && typeof u.lookAt === "function") {
                u.lookAt(u.x + v.x * 16, u.y + v.y * 16);
            }
        } catch (eM) {}
    }
}


// ==============================================================================
// CARDIUS HEART DISTRESS RECALL & HOME GARRISON DEFENSE (v1.17.3)
// ==============================================================================
var NON_DEFENDER_UNITS = {
    "restored-mind-vesicle": true,
    "restored-mind-matte": true,
    "restored-mind-spore-scavenger": true,
    "restored-mind-neoplasm-larva": true
};

var FAST_INTERCEPTOR_UNITS = {
    "restored-mind-blight-mite": true,
    "restored-mind-worm": true,
    "restored-mind-walky": true,
    "restored-mind-kalyx": true,
    "restored-mind-flying-neoplasm-squid": true,
    "restored-mind-blight-wasp": true,
    "restored-mind-carrion-ram": true,
    "restored-mind-mule": true,
    "restored-mind-hydro-bomber": true
};

function findClosestAttackerNear(team, wx, wy, radiusPx, snap) {
    var best = null;
    var bestD2 = radiusPx * radiusPx;

    // 1. Prioritize live enemy units threatening the Heart
    try {
        if (typeof Units !== "undefined" && typeof Units.closestEnemy === "function") {
            queryEnemyTeamCtx = team;
            var eu = Units.closestEnemy(team, wx, wy, radiusPx, getEnemyTeamUnitBoolf());
            if (eu) return eu;
        }
    } catch (eU) {}

    // 2. Fallback: enemy turrets encroaching right next to the Heart
    if (snap && snap.enemyTurrets) {
        var turs = snap.enemyTurrets;
        for (var i = 0; i < turs.length; i++) {
            var et = turs[i];
            if (!et || !et.build || et.build.dead || et.team === team) continue;
            var dx = et.x - wx;
            var dy = et.y - wy;
            var d2 = dx * dx + dy * dy;
            if (d2 < bestD2) {
                bestD2 = d2;
                best = et.build;
            }
        }
    }
    return best;
}

function redirectRallyToHeart(team, hx, hy, ex, ey) {
    try {
        var st = colonyMod.getColonyStateObj(team);
        if (!st || st.customRally) return;
        // Aim rally 6 tiles from the Heart toward the attacker, snapping to an open tile
        var dx = ex - hx;
        var dy = ey - hy;
        var len = Math.sqrt(dx * dx + dy * dy);
        var aimX = hx + (len > 4 ? (dx / len) * 48 : 0);
        var aimY = hy + (len > 4 ? (dy / len) * 48 : 0);
        var btx = Math.floor(aimX / Vars.tilesize);
        var bty = Math.floor(aimY / Vars.tilesize);
        if (isTileOpenForRally(btx, bty, team)) {
            st.rallyX = btx * Vars.tilesize;
            st.rallyY = bty * Vars.tilesize;
            return;
        }
        for (var r = 2; r <= 10; r += 2) {
            for (var ox = -r; ox <= r; ox += 2) {
                for (var oy = -r; oy <= r; oy += 2) {
                    if (Math.abs(ox) !== r && Math.abs(oy) !== r) continue;
                    var cx = btx + ox;
                    var cy = bty + oy;
                    if (isTileOpenForRally(cx, cy, team)) {
                        st.rallyX = cx * Vars.tilesize;
                        st.rallyY = cy * Vars.tilesize;
                        return;
                    }
                }
            }
        }
    } catch (eR) {}
}

function senseHeartThreatsAndAssignDefenders(snap) {
    if (!snap || !snap.teamList || snap.teamList.length === 0) return;

    var now = Time.time;
    var seenHearts = {};
    var bio = snap.bioUnits || [];

    // Group eligible AI-controlled defenders by team once
    var teamUnits = {};
    for (var ui = 0; ui < bio.length; ui++) {
        var u = bio[ui];
        if (!u || u.dead || !u.type || !u.team) continue;
        if (!colonyMod.useColonyAI(u)) continue;
        var unm = String(u.type.name || "");
        if (NON_DEFENDER_UNITS[unm]) continue;
        var utid = String(u.team.id);
        if (!teamUnits[utid]) teamUnits[utid] = [];
        teamUnits[utid].push(u);
    }

    for (var ti = 0; ti < snap.teamList.length; ti++) {
        var col = snap.teamList[ti];
        if (!col) continue;
        var metaSt = metaMod.getMetastasisState(col.team);
        if (col.hearts <= 0 && !metaSt) continue;
        var tid = String(col.team.id);

        // 1. Check every Cardius Heart (and T5 Incubator) for damage, inDanger flag, or nearby attackers
        var bestDistress = null;
        var bestScore = -1;
        var primaryHeart = null;

        for (var ci = 0; ci < col.components.length; ci++) {
            var comp = col.components[ci];
            var hearts = comp.hearts || [];
            for (var hi = 0; hi < hearts.length; hi++) {
                var hb = hearts[hi];
                if (!hb || hb.dead) continue;
                if (!primaryHeart) primaryHeart = hb;
                var hid = String(hb.id);
                seenHearts[hid] = true;

                var prevHp = lastHeartHpById[hid];
                var tookHit = (prevHp !== undefined && hb.health < prevHp - 6);
                lastHeartHpById[hid] = hb.health;

                var inDangerFlag = false;
                try { inDangerFlag = !!hb.inDanger; } catch (eD) {}

                var hpFrac = (hb.maxHealth > 0) ? (hb.health / hb.maxHealth) : 1.0;
                var traumaLosses = metaMod.getHeartLossCount(col.team);
                var alertRad = (traumaLosses > 0) ? 325 : 275;
                var attacker = findClosestAttackerNear(col.team, hb.x, hb.y, alertRad, snap);

                var sev = 0;
                if (tookHit || inDangerFlag || (hpFrac < 0.92 && attacker)) {
                    sev = 2;
                } else if (attacker) {
                    var adx = attacker.x - hb.x;
                    var ady = attacker.y - hb.y;
                    sev = (adx * adx + ady * ady <= 185 * 185) ? 2 : 1;
                }

                if (sev > 0) {
                    var sc = sev * 100 + (1.0 - hpFrac) * 80 + (attacker ? 25 : 0);
                    if (sc > bestScore) {
                        bestScore = sc;
                        bestDistress = {
                            heart: hb,
                            hx: hb.x,
                            hy: hb.y,
                            target: attacker,
                            tx: attacker ? attacker.x : hb.x,
                            ty: attacker ? attacker.y : hb.y,
                            hpFrac: hpFrac,
                            severity: sev,
                            expire: now + (sev >= 2 ? 840 : 480) // 14s high distress, 8s perimeter alert
                        };
                    }
                }
            }

            // Also defend incubating T5 pods if enemies breach the backline
            var levPods = comp.leviathanPods || [];
            for (var li = 0; li < levPods.length; li++) {
                var lp = levPods[li];
                if (!lp || lp.dead) continue;
                var lAtt = findClosestAttackerNear(col.team, lp.x, lp.y, 175, snap);
                if (lAtt && 85 > bestScore) {
                    bestScore = 85;
                    bestDistress = {
                        heart: lp,
                        hx: lp.x,
                        hy: lp.y,
                        target: lAtt,
                        tx: lAtt.x,
                        ty: lAtt.y,
                        hpFrac: (lp.maxHealth > 0) ? (lp.health / lp.maxHealth) : 1.0,
                        severity: 1,
                        expire: now + 480
                    };
                }
            }
        }

        // If metastasizing, rally all surviving broods to defend the mutating node!
        if (metaSt && metaSt.node && !metaSt.node.dead && 240 > bestScore) {
            var mAtt = findClosestAttackerNear(col.team, metaSt.nodeX, metaSt.nodeY, 340, snap);
            bestScore = 240;
            bestDistress = {
                heart: metaSt.node,
                hx: metaSt.nodeX,
                hy: metaSt.nodeY,
                target: mAtt,
                tx: mAtt ? mAtt.x : metaSt.nodeX,
                ty: mAtt ? mAtt.y : metaSt.nodeY,
                hpFrac: 0.4,
                severity: 2,
                expire: now + 360
            };
        }

        var prevD = heartDistressByTeam[tid];
        if (bestDistress) {
            heartDistressByTeam[tid] = bestDistress;
        } else if (prevD && prevD.expire > now && prevD.heart && !prevD.heart.dead) {
            // Refresh target on lingering distress
            var lingeringAtt = findClosestAttackerNear(col.team, prevD.hx, prevD.hy, 300, snap);
            if (lingeringAtt) {
                prevD.target = lingeringAtt;
                prevD.tx = lingeringAtt.x;
                prevD.ty = lingeringAtt.y;
                bestDistress = prevD;
            } else if (prevD.expire - now > 180) {
                // Attackers cleared — wind down recall quickly so units resume campaigning!
                prevD.expire = now + 150;
                bestDistress = prevD;
            }
        } else {
            delete heartDistressByTeam[tid];
        }

        var pool = teamUnits[tid] || [];
        if (pool.length === 0) continue;

        // 2. Active Heart Distress Recall!
        if (bestDistress) {
            if (bestDistress.severity >= 2) {
                redirectRallyToHeart(col.team, bestDistress.hx, bestDistress.hy, bestDistress.tx, bestDistress.ty);
            }

            var maxRecall = (bestDistress.severity >= 2)
                ? Math.min(16, Math.max(4, Math.ceil(pool.length * 0.65)))
                : Math.min(8, Math.max(2, Math.ceil(pool.length * 0.35)));

            var cands = [];
            for (var pi = 0; pi < pool.length; pi++) {
                var cu = pool[pi];
                var cnm = String(cu.type.name || "");
                var cdx = cu.x - bestDistress.hx;
                var cdy = cu.y - bestDistress.hy;
                var cdist = Math.sqrt(cdx * cdx + cdy * cdy);
                var maxR = cu.type.flying ? 960 : 580;
                if (cdist > maxR) continue;

                // Keep T5 bosses pushing unless they are nearby OR the Heart is seriously damaged (<75% HP)
                if (ROLE_T5_SPEARHEAD[cnm] && cdist > 300 && bestDistress.hpFrac > 0.75) continue;

                var priScore = cdist;
                if (FAST_INTERCEPTOR_UNITS[cnm]) priScore -= 90;
                if (cnm === "restored-mind-neoplasm-leech") priScore -= 40;
                cands.push({ unit: cu, score: priScore });
            }

            cands.sort(function(a, b) { return a.score - b.score; });

            var chosenIds = {};
            for (var k = 0; k < Math.min(maxRecall, cands.length); k++) {
                var du = cands[k].unit;
                var duid = String(du.id);
                chosenIds[duid] = true;
                var existing = heartDefenderById[duid];
                heartDefenderById[duid] = {
                    unit: du,
                    team: col.team,
                    mode: "intercept",
                    hx: bestDistress.hx,
                    hy: bestDistress.hy,
                    target: bestDistress.target,
                    tx: bestDistress.tx,
                    ty: bestDistress.ty,
                    expire: now + 180,
                    orbitAng: existing ? existing.orbitAng : (k * 1.15),
                    stuckTicks: existing ? existing.stuckTicks : 0,
                    lastX: existing ? existing.lastX : du.x,
                    lastY: existing ? existing.lastY : du.y,
                    jukeSign: existing ? existing.jukeSign : ((k & 1) ? 1 : -1)
                };
            }
            continue;
        }

        // 3. Standing Home Garrison (when colony has >= 5 combat units, keep 1-2 nearby guards by the primary Heart!)
        if (primaryHeart && pool.length >= 5) {
            var traumaExtra = (metaMod.getHeartLossCount(col.team) > 0) ? 1 : 0;
            var wantGuards = Math.min(3, ((col.stage >= 3 && pool.length >= 9) ? 2 : 1) + traumaExtra);
            var gCands = [];
            for (var gi = 0; gi < pool.length; gi++) {
                var gu = pool[gi];
                var gnm = String(gu.type.name || "");
                if (ROLE_T5_SPEARHEAD[gnm] || gnm === "restored-mind-spore-infector" || gnm === "restored-mind-hydro-bomber") continue;
                var gdx = gu.x - primaryHeart.x;
                var gdy = gu.y - primaryHeart.y;
                var gd = Math.sqrt(gdx * gdx + gdy * gdy);
                if (gd <= 240) {
                    gCands.push({ unit: gu, dist: gd });
                }
            }
            gCands.sort(function(a, b) { return a.dist - b.dist; });
            for (var gk = 0; gk < Math.min(wantGuards, gCands.length); gk++) {
                var gUnit = gCands[gk].unit;
                var guid = String(gUnit.id);
                var exG = heartDefenderById[guid];
                heartDefenderById[guid] = {
                    unit: gUnit,
                    team: col.team,
                    mode: "garrison",
                    hx: primaryHeart.x,
                    hy: primaryHeart.y,
                    target: null,
                    tx: primaryHeart.x,
                    ty: primaryHeart.y,
                    expire: now + 90,
                    orbitAng: exG ? exG.orbitAng : (gk * 3.14 + 0.7),
                    stuckTicks: 0,
                    lastX: gUnit.x,
                    lastY: gUnit.y,
                    jukeSign: (gk & 1) ? 1 : -1
                };
            }
        }
    }

    for (var hk in lastHeartHpById) {
        if (!Object.prototype.hasOwnProperty.call(lastHeartHpById, hk)) continue;
        if (!seenHearts[hk]) delete lastHeartHpById[hk];
    }
}

function tickHeartDefenders() {
    var now = Time.time;

    for (var uid in heartDefenderById) {
        if (!Object.prototype.hasOwnProperty.call(heartDefenderById, uid)) continue;
        var dr = heartDefenderById[uid];
        var u = dr ? dr.unit : null;
        if (!dr || !u || u.dead || !u.type || dr.expire <= now || !colonyMod.useColonyAI(u)) {
            delete heartDefenderById[uid];
            continue;
        }

        // Refresh live attacker target (throttled to every 10 ticks when searching, zero proxy allocation!)
        var tgt = dr.target;
        if (tgt && tgt.dead) tgt = null;
        if (!tgt && dr.mode === "intercept") {
            if (!dr.nextRetarget || now >= dr.nextRetarget) {
                dr.nextRetarget = now + 10;
                try {
                    if (typeof Units !== "undefined" && typeof Units.closestEnemy === "function") {
                        queryEnemyTeamCtx = u.team;
                        tgt = Units.closestEnemy(u.team, dr.hx, dr.hy, 300, getEnemyTeamUnitBoolf());
                    }
                } catch (eRe) {}
                dr.target = tgt;
            }
        }
        if (tgt) {
            dr.tx = tgt.x;
            dr.ty = tgt.y;
        }

        // Push target directly into unit's AI controller so native 60 FPS AI smoothly flies & locks onto the Heart attacker!
        var ctrlSet = false;
        try {
            var ctrl = (typeof u.controller === "function") ? u.controller() : null;
            if (ctrl && tgt && typeof ctrl.target !== "undefined") {
                ctrl.target = tgt;
                ctrlSet = true;
            }
        } catch (eCtrl) {}

        // For flying units with a live target assigned to NeoplasmFlyingAI, let Java 60 FPS flight handle steering cleanly!
        if (u.type.flying && tgt && ctrlSet) {
            continue;
        }

        var uRange = (u.type && u.type.range) ? u.type.range : 140;
        var unm = dr.unm || (dr.unm = String(u.type.name || ""));

        if (dr.mode === "garrison" && !tgt) {
            // Flying garrison defenders already receive smooth staggered sanctuary orbit from NeoplasmFlyingAI when idle
            if (u.type.flying) {
                var distH = Math.sqrt((dr.hx - u.x) * (dr.hx - u.x) + (dr.hy - u.y) * (dr.hy - u.y));
                if (distH > 130) {
                    applySafeSteer(u, dr.hx, dr.hy, 0.72);
                }
                continue;
            }
            dr.orbitAng += 0.012;
            var gx = dr.hx + Math.cos(dr.orbitAng) * 68;
            var gy = dr.hy + Math.sin(dr.orbitAng) * 68;
            var gdx = gx - u.x;
            var gdy = gy - u.y;
            if (gdx * gdx + gdy * gdy > 18 * 18) {
                applySafeSteer(u, gx, gy, 0.72);
            }
            continue;
        }

        // Compute intercept goal position (artillery/snipers hold at 70% range; melee/brawlers close in!)
        var goalX = tgt ? tgt.x : dr.hx;
        var goalY = tgt ? tgt.y : dr.hy;
        var dx = goalX - u.x;
        var dy = goalY - u.y;
        var dist2 = dx * dx + dy * dy;

        var engageR = uRange * 0.96;
        if (tgt && dist2 <= engageR * engageR) {
            try {
                if (typeof u.aimLook === "function") u.aimLook(tgt.x, tgt.y);
                else if (typeof u.aim === "function") u.aim(tgt.x, tgt.y);
                if (typeof u.controlWeapons === "function") u.controlWeapons(true, true);
            } catch (eFire) {}
        }

        // Artillery kiters stop closing once comfortably in weapon range
        var desiredDist = ROLE_ARTILLERY_KITER[unm] ? Math.max(70, uRange * 0.70) : (u.type.flying ? 56 : 24);
        if (dist2 > desiredDist * desiredDist) {
            // Lightweight obstacle juke if a ground defender snags on a corner while rushing home
            var mv2 = ((u.x - dr.lastX) * (u.x - dr.lastX)) + ((u.y - dr.lastY) * (u.y - dr.lastY));
            if (!u.type.flying && mv2 < 0.04) {
                dr.stuckTicks++;
                if (dr.stuckTicks > 32) {
                    dr.jukeSign = -dr.jukeSign;
                    dr.stuckTicks = 0;
                }
            } else {
                dr.stuckTicks = 0;
            }
            dr.lastX = u.x;
            dr.lastY = u.y;

            if (!u.type.flying && dr.stuckTicks > 14) {
                var ang = Math.atan2(dy, dx) + dr.jukeSign * 1.1;
                applySafeSteer(u, u.x + Math.cos(ang) * 48, u.y + Math.sin(ang) * 48, 1.05);
            } else {
                applySafeSteer(u, goalX, goalY, u.type.flying ? 0.85 : 1.10);
            }
        }
    }
}

function initTactics() {
    hookDeathAndBreachEvents();
    tuneExistingUnitAIProperties();
}

function updateTactics() {
    if (!Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;
    if (Vars.net && Vars.net.client()) return;

    var snap = colonyMod.getSnapshot();
    if (!snap || snap.teamList.length === 0) return;

    if (!unitTuningDone) tuneExistingUnitAIProperties();

    var dtSec = Time.delta / 60.0;
    senseAccum += dtSec;
    turretScoutAccum += dtSec;
    rallyFixAccum += dtSec;
    flankAccum += dtSec;
    steerAccum += dtSec;
    watchdogAccum += dtSec;
    heartGuardAccum += dtSec;

    // Per-frame Cardius Heart defense intercept & home garrison drive
    tickHeartDefenders();

    // Only gently drives units confirmed frozen >= 2.4s until they break free
    tickGentleRescues();

    if (heartGuardAccum >= 0.55) {
        heartGuardAccum = 0;
        senseHeartThreatsAndAssignDefenders(snap);
    }

    if (senseAccum >= 1.2) {
        senseAccum = 0;
        senseLiveDamageAndTurrets(snap);
    }

    if (turretScoutAccum >= 4.5) {
        turretScoutAccum = 0;
        scoutSightedTurrets(snap);
    }

    if (rallyFixAccum >= 1.8) {
        rallyFixAccum = 0;
        sanitizeJavaRallyPoints(snap);
    }

    var hasBioUnits = !!(snap.bioUnits && snap.bioUnits.length > 0);
    if (!hasBioUnits) return;

    if (flankAccum >= 3.0) {
        flankAccum = 0;
        updateAirFlankWaypoints(snap);
    }

    if (steerAccum >= 0.22) {
        steerAccum = 0;
        updateRoleBasedSteering(snap);
    }

    if (watchdogAccum >= 0.80) {
        var wdDt = watchdogAccum;
        watchdogAccum = 0;
        scanGenuinelyStuckUnits(snap, wdDt);
    }
}

function drawTacticsOverlay() {
    if (!Vars.state.isPlaying() || !config.heatmapEnabled()) return;
    var snap = colonyMod.getSnapshot();
    if (!snap || !snap.primaryColony) return;

    var col = snap.primaryColony;
    var info = colonyMod.getThreatGridInfo(col.team);
    if (!info || (!info.groundArr && !info.airArr)) return;

    try {
        var cam = Core.camera;
        if (!cam) return;
        var halfW = cam.width * 0.5 + 64;
        var halfH = cam.height * 0.5 + 64;
        var minWX = cam.position.x - halfW;
        var maxWX = cam.position.x + halfW;
        var minWY = cam.position.y - halfH;
        var maxWY = cam.position.y + halfH;

        var cellPx = (1 << info.cellShift) * Vars.tilesize;
        var minCX = Math.max(0, Math.floor(minWX / cellPx));
        var maxCX = Math.min(info.gridW - 1, Math.floor(maxWX / cellPx));
        var minCY = Math.max(0, Math.floor(minWY / cellPx));
        var maxCY = Math.min(info.gridH - 1, Math.floor(maxWY / cellPx));

        // Guard against extreme zoom-out overdrawing thousands of cells
        if ((maxCX - minCX + 1) * (maxCY - minCY + 1) > 900) return;

        Draw.z(Layer.effect - 1);
        var gArr = info.groundArr;
        var aArr = info.airArr;
        var gw = info.gridW;

        for (var cy = minCY; cy <= maxCY; cy++) {
            var row = cy * gw;
            var wy = (cy + 0.5) * cellPx;
            for (var cx = minCX; cx <= maxCX; cx++) {
                var idx = row + cx;
                var gt = (gArr && idx < gArr.length) ? gArr[idx] : 0;
                var at = (aArr && idx < aArr.length) ? aArr[idx] : 0;
                if (gt < 0.35 && at < 0.35) continue;

                var wx = (cx + 0.5) * cellPx;
                if (gt >= 0.35) {
                    var ga = Math.min(0.42, (gt / 12.0) * 0.42);
                    Draw.color(Color.scarlet);
                    Draw.alpha(ga);
                    Fill.rect(wx, wy, cellPx * 0.92, cellPx * 0.92);
                }
                if (at >= 0.35) {
                    var aa = Math.min(0.48, (at / 12.0) * 0.48);
                    Draw.color(Pal.neoplasm1);
                    Draw.alpha(aa);
                    Lines.stroke(1.4);
                    Lines.rect(wx - cellPx * 0.44, wy - cellPx * 0.44, cellPx * 0.88, cellPx * 0.88);
                }
            }
        }

        // Draw active Breach-Rush & Air-Flank Waypoint tactical markers
        var tid = String(col.team.id);
        var br = breachByTeam[tid];
        if (br && br.expire > Time.time) {
            var bp = 18 + Math.sin(Time.time / 8.0) * 4;
            Draw.color(Pal.heal);
            Draw.alpha(0.75);
            Lines.stroke(2.0);
            Lines.circle(br.x, br.y, bp);
        }
        var fl = airFlankByTeam[tid];
        if (fl && fl.active) {
            Draw.color(Pal.neoplasm1);
            Draw.alpha(0.75);
            Lines.stroke(1.8);
            Lines.poly(fl.x, fl.y, 4, 22, Time.time * 0.8);
        }

        var hdOv = heartDistressByTeam[tid];
        if (hdOv && hdOv.expire > Time.time) {
            var dp = 26 + ((Time.time * 0.9) % 24);
            Draw.color(Pal.remove || Pal.neoplasm1);
            Draw.alpha(0.85);
            Lines.stroke(2.4);
            Lines.poly(hdOv.hx, hdOv.hy, 4, dp, 45);
        }

        Lines.stroke(1);
        Draw.reset();
    } catch (e) {
        // Never crash render loop
    }
}

function resetWorld() {
    senseAccum = 0;
    turretScoutAccum = 0;
    rallyFixAccum = 0;
    flankAccum = 0;
    steerAccum = 0;
    watchdogAccum = 0;
    heartGuardAccum = 0;
    lastHpByUnitId = {};
    lastHeartHpById = {};
    heartDistressByTeam = {};
    heartDefenderById = {};
    stuckTrackById = {};
    rescueDriveById = {};
    breachByTeam = {};
    airFlankByTeam = {};
}

module.exports = {
    initTactics: initTactics,
    updateTactics: updateTactics,
    drawTacticsOverlay: drawTacticsOverlay,
    resetWorld: resetWorld
};
