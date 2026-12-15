// Neoplasm: Living Infection + Apex - Revamped Tactical Rally & Wave Staging System (v2.6.0)
// Replaces static single-point clumping with a 4-phase Hive Rally State Machine:
// 1. MUSTER  : Picks the safest open forward staging pocket (18-34 tiles ahead of the colony
//              toward the weakest enemy approach, avoiding high-threat cells, cliffs, & hazards)
//              and fans arriving units into a role-layered crescent formation (Vanguard front,
//              Ranged/Infectors mid-arc, Flyers outer orbit) so AoE turrets cannot wipe the ball.
// 2. PUSH    : Launches a synchronized wave assault when critical mass is reached (scales by
//              colony Stage: 5 / 8 / 12 / 16 units, or any T5 Boss spearheading), after max
//              wait timeout (36s with >= 3 units), or immediately on a nearby breach.
// 3. DEFEND  : Overrides muster immediately when any Cardius Heart is under attack, snapping
//              rally to an intercept pocket in front of the threatened Heart.
// 4. REGROUP : Brief 8s cooldown after a push before rotating to a fresher, lower-threat lane.
// Respects player customRally pings when playing as Neoplasm.
// Strictly ES5 / Rhino / Mindustry 160.7+ / Android 14+ safe (zero per-tick proxy allocations).

var config = require("na-config");
var colonyMod = require("na-colony");
var evoMod = require("na-evolution");

var PKT_RALLY_SYNC = "rm-rally-sync";
var rallyStateByTeam = {};   // tid -> { phase, x, y, aimAngle, targetX, targetY, phaseTimer, waveSize, mustered, laneBias, lastPushAt }
var rallyRings = [];         // [{ x, y, radius, maxRadius, alpha, isDefend }]

var stateAccum = 0;
var formAccum = 0;
var rallySyncAccum = 0;
var hadRallySync = false;
var rallyNetInit = false;
var tmpVec = null;
var colRallyPulse = null;
var colRallyPush = null;
var colRallyDef = null;

function ensureVec() {
    if (!tmpVec) tmpVec = new Vec2();
    return tmpVec;
}

function isUnitValid(u) {
    if (!u || u.dead || !u.type || !u.team) return false;
    try {
        if (typeof u.isValid === "function" && !u.isValid()) return false;
    } catch (eV) {}
    return true;
}

function isPlayerControlled(u) {
    try {
        if (typeof u.isPlayer === "function" && u.isPlayer()) return true;
        if (typeof u.isCommandable === "function" && u.isCommandable()) {
            var cmd = u.command();
            if (cmd && (cmd.targetPos != null || cmd.attackTarget != null)) return true;
        }
    } catch (eC) {}
    return false;
}

function isUnitBusyFighting(u) {
    if (!u || u.dead) return false;
    try {
        if (u.isShooting) return true;
    } catch (eS) {}
    return false;
}

function isTileSafeForStaging(tx, ty, team) {
    if (!Vars.world) return false;
    if (tx < 6 || ty < 6 || tx >= Vars.world.width() - 6 || ty >= Vars.world.height() - 6) return false;
    // Require a clear 3x3 open walkable pocket so units never faceplant into walls
    for (var dy = -1; dy <= 1; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
            var t = Vars.world.tile(tx + dx, ty + dy);
            if (!t) return false;
            try {
                if (t.solid() || t.build != null) return false;
                var fl = t.floor();
                if (!fl) return false;
                if (fl.isDeep && fl.isDeep()) return false;
                if (typeof fl.damageTaken === "number" && fl.damageTaken > 0) return false;
            } catch (eT) {
                return false;
            }
        }
    }
    if (colonyMod.getGroundThreat(team, tx, ty) >= 3.2) return false;
    return true;
}

function classifyUnitRole(u) {
    if (!u || !u.type) return "vanguard";
    if (u.type.flying) return "air";
    var nm = String(u.type.name || "");
    if (nm.indexOf("infector") >= 0 || nm.indexOf("matriarch") >= 0 || nm.indexOf("viper") >= 0 || nm.indexOf("weaver") >= 0) {
        return "support";
    }
    if (nm.indexOf("leviathan") >= 0 || nm.indexOf("rift-sovereign") >= 0 || nm.indexOf("behemoth") >= 0 || nm.indexOf("colossus") >= 0 || nm.indexOf("ram") >= 0) {
        return "heavy";
    }
    return "vanguard";
}

function isNonCombatBioUnit(u) {
    if (!u || !u.type || !u.type.name) return true;
    var nm = String(u.type.name);
    return (nm === "restored-mind-vesicle" || nm === "restored-mind-matte" ||
            nm === "restored-mind-spore-scavenger" || nm === "restored-mind-neoplasm-larva");
}

function getTargetWaveSize(col) {
    var stg = col ? (col.stage || 1) : 1;
    if (stg <= 1) return 5;
    if (stg === 2) return 8;
    if (stg === 3) return 12;
    return 16;
}

function findPrimaryEnemyObjective(col, snap) {
    var main = (col && col.components && col.components.length > 0) ? col.components[0] : null;
    if (!main) return null;
    var hx = main.centerX * Vars.tilesize;
    var hy = main.centerY * Vars.tilesize;
    var best = null;
    var bestD2 = 1e18;

    try {
        var teams = Vars.state && Vars.state.teams ? Vars.state.teams.active : null;
        if (teams && teams.size > 0) {
            for (var ti = 0; ti < teams.size; ti++) {
                var td = teams.get(ti);
                if (!td || !td.team || td.team === col.team) continue;
                if (typeof Team !== "undefined" && td.team === Team.derelict) continue;
                if (!td.cores || td.cores.size === 0) continue;
                for (var ci = 0; ci < td.cores.size; ci++) {
                    var c = td.cores.get(ci);
                    if (!c || c.dead) continue;
                    var dx = c.x - hx;
                    var dy = c.y - hy;
                    var d2 = dx * dx + dy * dy;
                    if (d2 < bestD2) {
                        bestD2 = d2;
                        best = { x: c.x, y: c.y };
                    }
                }
            }
        }
    } catch (eC) {}

    if (!best && snap && snap.enemyTurrets && snap.enemyTurrets.length > 0) {
        for (var i = 0; i < snap.enemyTurrets.length; i++) {
            var et = snap.enemyTurrets[i];
            if (!et || !et.build || et.build.dead || et.team === col.team) continue;
            var edx = et.x - hx;
            var edy = et.y - hy;
            var ed2 = edx * edx + edy * edy;
            if (ed2 < bestD2) {
                bestD2 = ed2;
                best = { x: et.x, y: et.y };
            }
        }
    }
    return best;
}

function pickOptimalStagingPoint(col, target, laneBias, snap) {
    var main = (col && col.components && col.components.length > 0) ? col.components[0] : null;
    if (!main || !target) return null;

    var ts = Vars.tilesize;
    var hx = main.centerX * ts;
    var hy = main.centerY * ts;

    // Anchor from the forward-most Heart toward the enemy objective
    if (main.hearts && main.hearts.length > 0) {
        var bestH = null;
        var bestHD2 = 1e18;
        for (var hi = 0; hi < main.hearts.length; hi++) {
            var hb = main.hearts[hi];
            if (!hb || hb.dead) continue;
            var hdx = target.x - hb.x;
            var hdy = target.y - hb.y;
            var hd2 = hdx * hdx + hdy * hdy;
            if (hd2 < bestHD2) {
                bestHD2 = hd2;
                bestH = hb;
            }
        }
        if (bestH) {
            hx = bestH.x;
            hy = bestH.y;
        }
    }

    var dx = target.x - hx;
    var dy = target.y - hy;
    var dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 40) return null;
    var baseAng = Math.atan2(dy, dx);

    // Sample 7 candidate angles (-54 deg to +54 deg) at 22-34 tiles ahead, scoring by low threat & open terrain
    var bestPt = null;
    var bestScore = -1e9;
    var angOffsets = [0, 0.32, -0.32, 0.62, -0.62, 0.92, -0.92];
    var distTiles = [22, 28, 34];

    for (var ai = 0; ai < angOffsets.length; ai++) {
        var a = baseAng + angOffsets[ai];
        var ca = Math.cos(a);
        var sa = Math.sin(a);
        for (var di = 0; di < distTiles.length; di++) {
            var rTiles = distTiles[di];
            if (rTiles * ts > dist * 0.55) rTiles = Math.max(12, Math.floor((dist * 0.45) / ts));
            var tx = Math.floor((hx + ca * rTiles * ts) / ts);
            var ty = Math.floor((hy + sa * rTiles * ts) / ts);
            if (!isTileSafeForStaging(tx, ty, col.team)) continue;

            var gt = colonyMod.getGroundThreat(col.team, tx, ty);
            var at = colonyMod.getAirThreat(col.team, tx, ty);
            var score = 100.0 - gt * 18.0 - at * 10.0;
            // Slight preference for alternating flank lane after previous wave
            if (laneBias !== 0) {
                if ((laneBias > 0 && angOffsets[ai] > 0) || (laneBias < 0 && angOffsets[ai] < 0)) {
                    score += 14.0;
                }
            }
            // Penalize staging directly inside enemy Quarantine Pylons
            if (snap && snap.pylons) {
                var wx = tx * ts;
                var wy = ty * ts;
                for (var pi = 0; pi < snap.pylons.length; pi++) {
                    var py = snap.pylons[pi];
                    if (!py || !py.build || py.build.dead || py.team === col.team) continue;
                    var pdx = py.x - wx;
                    var pdy = py.y - wy;
                    if (pdx * pdx + pdy * pdy <= 165 * 165) score -= 55.0;
                }
            }
            if (score > bestScore) {
                bestScore = score;
                bestPt = { x: tx * ts, y: ty * ts, aimAngle: baseAng };
            }
        }
    }
    return bestPt;
}

function findThreatenedHeart(col) {
    if (!col || !col.components) return null;
    for (var ci = 0; ci < col.components.length; ci++) {
        var comp = col.components[ci];
        if (!comp || !comp.hearts) continue;
        for (var hi = 0; hi < comp.hearts.length; hi++) {
            var hb = comp.hearts[hi];
            if (!hb || hb.dead) continue;
            if (hb.maxHealth > 0 && hb.health < hb.maxHealth * 0.88) {
                return hb;
            }
        }
    }
    return null;
}

function pushRallyRing(wx, wy, maxR, isDefend) {
    if (rallyRings.length >= 16) return;
    rallyRings.push({
        x: wx,
        y: wy,
        radius: 10,
        maxRadius: maxR || 76,
        alpha: 0.95,
        isDefend: !!isDefend
    });
}

function updateRallyStateMachine(snap, dtSec) {
    if (!snap || !snap.teamList || snap.teamList.length === 0) return;
    var bio = snap.bioUnits || [];
    var seenTeams = {};

    for (var i = 0; i < snap.teamList.length; i++) {
        var col = snap.teamList[i];
        if (!col || col.hearts <= 0 || !col.team) continue;
        var tid = String(col.team.id);
        seenTeams[tid] = true;

        var st = colonyMod.getColonyStateObj(col.team);
        if (!st) continue;

        var rs = rallyStateByTeam[tid];
        if (!rs) {
            rs = {
                phase: "MUSTER",
                x: (typeof st.rallyX === "number" && st.rallyX > 0) ? st.rallyX : -1,
                y: (typeof st.rallyY === "number" && st.rallyY > 0) ? st.rallyY : -1,
                aimAngle: 0,
                targetX: -1,
                targetY: -1,
                phaseTimer: 0,
                waveSize: getTargetWaveSize(col),
                mustered: 0,
                laneBias: 0,
                hasBoss: false
            };
            rallyStateByTeam[tid] = rs;
        }

        rs.phaseTimer += dtSec;
        rs.waveSize = getTargetWaveSize(col);

        // Respect player custom rally pings completely!
        if (st.customRally) {
            rs.x = st.rallyX;
            rs.y = st.rallyY;
            rs.phase = "MUSTER";
            continue;
        }

        // 1. Check emergency Heart Defense override
        var hurtHeart = findThreatenedHeart(col);
        if (hurtHeart) {
            if (rs.phase !== "DEFEND") {
                rs.phase = "DEFEND";
                rs.phaseTimer = 0;
                pushRallyRing(hurtHeart.x, hurtHeart.y, 92, true);
            }
            rs.x = hurtHeart.x;
            rs.y = hurtHeart.y;
            try {
                st.rallyX = hurtHeart.x;
                st.rallyY = hurtHeart.y;
                if (typeof st.assaultTime === "number" && st.assaultTime < 240) {
                    st.assaultTime = 360;
                }
            } catch (eDef) {}
            continue;
        } else if (rs.phase === "DEFEND" && rs.phaseTimer >= 6.0) {
            rs.phase = "MUSTER";
            rs.phaseTimer = 0;
        }

        // 2. Refresh enemy objective & ensure valid staging point
        var obj = findPrimaryEnemyObjective(col, snap);
        if (obj) {
            rs.targetX = obj.x;
            rs.targetY = obj.y;
        }

        var needNewSpot = (rs.x < 0 || rs.y < 0 ||
            !isTileSafeForStaging(Math.floor(rs.x / Vars.tilesize), Math.floor(rs.y / Vars.tilesize), col.team));

        if (needNewSpot && obj) {
            var pt = pickOptimalStagingPoint(col, obj, rs.laneBias, snap);
            if (pt) {
                rs.x = pt.x;
                rs.y = pt.y;
                rs.aimAngle = pt.aimAngle;
            }
        }

        // Sync staging coordinates into Java ColonyState
        if (rs.x > 0 && rs.y > 0) {
            try {
                st.rallyX = rs.x;
                st.rallyY = rs.y;
            } catch (eSync) {}
        }

        // 3. Count combat units currently mustered near staging point (within 115px)
        var mustered = 0;
        var hasBoss = false;
        if (rs.x > 0 && rs.y > 0) {
            for (var ui = 0; ui < bio.length; ui++) {
                var u = bio[ui];
                if (!isUnitValid(u) || u.team !== col.team || isNonCombatBioUnit(u)) continue;
                var udx = u.x - rs.x;
                var udy = u.y - rs.y;
                if (udx * udx + udy * udy <= 118 * 118) {
                    mustered++;
                    var unm = String(u.type.name || "");
                    if (unm.indexOf("leviathan") >= 0 || unm.indexOf("behemoth") >= 0 || unm.indexOf("pallium") >= 0) {
                        hasBoss = true;
                    }
                }
            }
        }
        rs.mustered = mustered;
        rs.hasBoss = hasBoss;

        // 4. Phase transitions: MUSTER -> PUSH -> REGROUP -> MUSTER
        if (rs.phase === "MUSTER") {
            var readyByMass = (mustered >= rs.waveSize) || (hasBoss && mustered >= 3);
            var readyByTimeout = (rs.phaseTimer >= 36.0 && mustered >= 3);
            if (readyByMass || readyByTimeout) {
                rs.phase = "PUSH";
                rs.phaseTimer = 0;
                var pushTicks = (col.stage >= 3 || hasBoss) ? 1920 : 1440; // 24s-32s coordinated assault
                try {
                    if (typeof st.assaultTime === "number" && st.assaultTime < pushTicks) {
                        st.assaultTime = pushTicks;
                    }
                } catch (ePush) {}
                if (rs.x > 0 && rs.y > 0) {
                    pushRallyRing(rs.x, rs.y, 96, false);
                }
            }
        } else if (rs.phase === "PUSH") {
            var javaAssault = (typeof st.assaultTime === "number") ? st.assaultTime : 0;
            if (rs.phaseTimer >= 26.0 && javaAssault <= 60) {
                rs.phase = "REGROUP";
                rs.phaseTimer = 0;
                // Rotate flank bias for the next wave so the Hive probes fresh angles!
                rs.laneBias = (rs.laneBias === 0) ? 1 : (rs.laneBias > 0 ? -1 : 0);
            }
        } else if (rs.phase === "REGROUP") {
            if (rs.phaseTimer >= 8.0) {
                rs.phase = "MUSTER";
                rs.phaseTimer = 0;
                if (obj) {
                    var nextPt = pickOptimalStagingPoint(col, obj, rs.laneBias, snap);
                    if (nextPt) {
                        rs.x = nextPt.x;
                        rs.y = nextPt.y;
                        rs.aimAngle = nextPt.aimAngle;
                        try {
                            st.rallyX = nextPt.x;
                            st.rallyY = nextPt.y;
                        } catch (eN) {}
                    }
                }
            }
        }
        // Sync live rally phase into Java ColonyState so native 60 FPS AI & NeoplasmOverlay stay unified
        colonyMod.setRallyPhase(col.team, (rs.phase === "PUSH") ? "ASSAULT" : rs.phase, rs.mustered || 0, rs.waveSize || 0);
    }

    for (var k in rallyStateByTeam) {
        if (!Object.prototype.hasOwnProperty.call(rallyStateByTeam, k)) continue;
        if (!seenTeams[k]) delete rallyStateByTeam[k];
    }
}

// ==============================================================================
// ANTI-CLUMP CRESCENT FORMATION STEERING DURING MUSTER
// ==============================================================================
function applyCrescentFormation(snap) {
    if (!snap || !snap.bioUnits || snap.bioUnits.length === 0) return;
    var bio = snap.bioUnits;
    var v = ensureVec();
    var nowT = Time.time;

    for (var i = 0; i < bio.length; i++) {
        var u = bio[i];
        if (!isUnitValid(u) || isNonCombatBioUnit(u) || isPlayerControlled(u) || isUnitBusyFighting(u)) continue;

        var rs = rallyStateByTeam[String(u.team.id)];
        if (!rs || rs.phase !== "MUSTER" || rs.x < 0 || rs.y < 0) continue;

        var dx = u.x - rs.x;
        var dy = u.y - rs.y;
        var d2 = dx * dx + dy * dy;
        // Only shape units already inside the staging zone (within 135px of rally)
        if (d2 > 135 * 135) continue;

        var role = classifyUnitRole(u);
        var slotArc = ((u.id % 9) - 4) * 0.34; // spread across ~155 deg arc facing enemy
        var ang = rs.aimAngle + slotArc;
        var slotRad = 32;

        if (role === "heavy") {
            slotRad = 26;
        } else if (role === "vanguard") {
            slotRad = 38;
        } else if (role === "support") {
            ang = rs.aimAngle + Math.PI + slotArc * 0.65; // behind the frontline arc!
            slotRad = 30;
        } else if (role === "air") {
            ang = nowT * 0.035 + (u.id % 11) * 0.57;
            slotRad = 54;
        }

        var gx = rs.x + Math.cos(ang) * slotRad;
        var gy = rs.y + Math.sin(ang) * slotRad;
        var sdx = gx - u.x;
        var sdy = gy - u.y;
        if (sdx * sdx + sdy * sdy > 14 * 14) {
            try {
                var spd = (u.type && u.type.speed) ? u.type.speed : 1.4;
                v.set(sdx, sdy).setLength(spd * 0.68);
                if (typeof u.movePref === "function") u.movePref(v);
                else if (typeof u.moveAt === "function") u.moveAt(v);
            } catch (eMv) {}
        }
    }
}

function sendRallySync(emptyClear) {
    if (!Vars.net || !Vars.net.server()) return;
    try {
        var parts = [];
        if (!emptyClear) {
            for (var tid in rallyStateByTeam) {
                if (!Object.prototype.hasOwnProperty.call(rallyStateByTeam, tid)) continue;
                var rs = rallyStateByTeam[tid];
                if (!rs || rs.x < 0 || rs.y < 0) continue;
                parts.push(tid + "," + rs.phase + "," + Math.round(rs.x) + "," + Math.round(rs.y) + "," + Math.round((rs.aimAngle || 0) * 100) + "," + (rs.mustered || 0) + "," + (rs.waveSize || 0));
            }
        }
        Call.clientPacketUnreliable(PKT_RALLY_SYNC, parts.join(";"));
    } catch (eRs) {}
}

function applyRallySyncPacket(payload) {
    if (!Vars.net || !Vars.net.client()) return;
    rallyStateByTeam = {};
    if (!payload) return;
    var str = String(payload);
    if (str.length === 0) return;
    var items = str.split(";");
    for (var i = 0; i < items.length; i++) {
        var f = items[i].split(",");
        if (f.length < 7) continue;
        var tid = String(f[0]);
        rallyStateByTeam[tid] = {
            phase: String(f[1]),
            x: Number(f[2]),
            y: Number(f[3]),
            aimAngle: Number(f[4]) / 100.0,
            targetX: -1,
            targetY: -1,
            phaseTimer: 0,
            mustered: Number(f[5]) | 0,
            waveSize: Number(f[6]) | 0,
            laneBias: 0,
            hasBoss: false
        };
    }
}

// ==============================================================================
// LIFECYCLE & TACTICAL RALLY BEACON RENDERER
// ==============================================================================
function initRally() {
    if (rallyNetInit) return;
    rallyNetInit = true;
    try {
        if (typeof Vars !== "undefined" && Vars.netClient && typeof Vars.netClient.addPacketHandler === "function") {
            Vars.netClient.addPacketHandler(PKT_RALLY_SYNC, cons(function(payload) {
                applyRallySyncPacket(payload);
            }));
        }
    } catch (eNet) {}
}

function updateRally() {
    if (!Vars.state || !Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;
    var dtSec = Time.delta / 60.0;
    if (dtSec <= 0) return;

    for (var ri = rallyRings.length - 1; ri >= 0; ri--) {
        var r = rallyRings[ri];
        r.radius += dtSec * 150;
        r.alpha = Math.max(0, 1.0 - (r.radius / r.maxRadius));
        if (r.radius >= r.maxRadius) rallyRings.splice(ri, 1);
    }

    if (Vars.net && Vars.net.client()) return;
    if (!config.isEnabled() || !config.rallyEnabled()) return;

    var snap = colonyMod.getSnapshot();
    if (!snap || snap.teamList.length === 0) return;

    stateAccum += dtSec;
    if (stateAccum >= 1.0) {
        var sDt = stateAccum;
        stateAccum = 0;
        updateRallyStateMachine(snap, sDt);
    }

    formAccum += dtSec;
    if (formAccum >= 0.28) {
        formAccum = 0;
        applyCrescentFormation(snap);
    }

    if (Vars.net && Vars.net.server()) {
        rallySyncAccum += dtSec;
        if (rallySyncAccum >= 1.2) {
            rallySyncAccum = 0;
            var hasAny = false;
            for (var k in rallyStateByTeam) {
                if (Object.prototype.hasOwnProperty.call(rallyStateByTeam, k)) { hasAny = true; break; }
            }
            if (hasAny) {
                sendRallySync(false);
                hadRallySync = true;
            } else if (hadRallySync) {
                sendRallySync(true);
                hadRallySync = false;
            }
        }
    }
}

function drawRallyEffects() {
    if (!Vars.state || !Vars.state.isPlaying()) return;
    var showBeacons = config.heatmapEnabled();
    var playerTeamId = -1;
    try {
        if (Vars.player && typeof Vars.player.team === "function" && Vars.player.team()) {
            playerTeamId = Vars.player.team().id;
        }
    } catch (ePt) {}

    if (!showBeacons && rallyRings.length === 0 && !rallyStateByTeam[String(playerTeamId)]) return;

    try {
        var cam = Core.camera;
        if (!cam) return;
        var camX = cam.position.x;
        var camY = cam.position.y;
        var halfW = cam.width * 0.5 + 110;
        var halfH = cam.height * 0.5 + 110;
        var nowT = Time.time;

        if (!colRallyPulse) { try { colRallyPulse = Color.valueOf("e878b8"); } catch (e1) { colRallyPulse = Pal.neoplasm1; } }
        if (!colRallyPush) { try { colRallyPush = Color.valueOf("92dd7e"); } catch (e2) { colRallyPush = Pal.heal; } }
        if (!colRallyDef) { try { colRallyDef = Color.valueOf("ff5566"); } catch (e3) { colRallyDef = Pal.remove; } }

        Draw.z(Layer.effect + 0.4);
        for (var tid in rallyStateByTeam) {
            if (!Object.prototype.hasOwnProperty.call(rallyStateByTeam, tid)) continue;
            if (!showBeacons && tid !== String(playerTeamId)) continue;
            var rs = rallyStateByTeam[tid];
            if (!rs || rs.x < 0 || rs.y < 0) continue;
            if (Math.abs(rs.x - camX) > halfW || Math.abs(rs.y - camY) > halfH) continue;

            var colC = (rs.phase === "DEFEND") ? colRallyDef : (rs.phase === "PUSH" ? colRallyPush : colRallyPulse);
            var prog = Math.min(1.0, rs.mustered / Math.max(1, rs.waveSize));
            var baseR = 26 + Math.sin(nowT * 0.12) * 2.5;

            Draw.color(colC);
            Draw.alpha(0.35 + prog * 0.45);
            Lines.stroke(1.8);
            Lines.circle(rs.x, rs.y, baseR);

            // Directional chevron pointing toward the target assault lane
            var ax = rs.x + Math.cos(rs.aimAngle) * (baseR + 10);
            var ay = rs.y + Math.sin(rs.aimAngle) * (baseR + 10);
            Lines.stroke(2.0);
            Lines.line(rs.x + Math.cos(rs.aimAngle) * (baseR - 4), rs.y + Math.sin(rs.aimAngle) * (baseR - 4), ax, ay);
            Fill.poly(ax, ay, 3, 4.5, rs.aimAngle * 57.2958);
        }

        if (rallyRings.length > 0) {
            for (var ri = 0; ri < rallyRings.length; ri++) {
                var rg = rallyRings[ri];
                if (Math.abs(rg.x - camX) > halfW + rg.radius || Math.abs(rg.y - camY) > halfH + rg.radius) continue;
                Draw.color(rg.isDefend ? colRallyDef : colRallyPush);
                Draw.alpha(rg.alpha * 0.85);
                Lines.stroke(2.8 * rg.alpha + 0.6);
                Lines.circle(rg.x, rg.y, rg.radius);
            }
        }

        Lines.stroke(1);
        Draw.reset();
    } catch (eDraw) {}
}

function getTeamRallyState(team) {
    if (!team) return null;
    return rallyStateByTeam[String(team.id)] || null;
}

function exportPersistState() {
    var out = {};
    var count = 0;
    for (var tid in rallyStateByTeam) {
        if (!Object.prototype.hasOwnProperty.call(rallyStateByTeam, tid)) continue;
        var rs = rallyStateByTeam[tid];
        if (!rs || rs.x < 0 || rs.y < 0) continue;
        out[tid] = [
            String(rs.phase || "MUSTER"),
            Math.round(rs.x),
            Math.round(rs.y),
            Math.round((rs.aimAngle || 0) * 100),
            Math.round((rs.phaseTimer || 0) * 10),
            rs.laneBias || 0,
            rs.mustered || 0,
            rs.waveSize || 5
        ];
        count++;
    }
    return count > 0 ? out : null;
}

function importPersistState(obj) {
    if (!obj || typeof obj !== "object") return;
    rallyStateByTeam = {};
    for (var tid in obj) {
        if (!Object.prototype.hasOwnProperty.call(obj, tid)) continue;
        var e = obj[tid];
        if (!e || e.length < 8) continue;
        var ph = String(e[0] || "MUSTER");
        var rx = Number(e[1]), ry = Number(e[2]);
        var rs = {
            phase: ph,
            x: rx,
            y: ry,
            aimAngle: Number(e[3]) / 100.0,
            targetX: -1,
            targetY: -1,
            phaseTimer: Math.max(0, Number(e[4]) / 10.0),
            laneBias: Number(e[5]) | 0,
            mustered: Number(e[6]) | 0,
            waveSize: Math.max(4, Number(e[7]) | 0),
            hasBoss: false
        };
        rallyStateByTeam[String(tid)] = rs;
        try {
            var tmObj = Team.get(Number(tid) | 0);
            if (tmObj) {
                var st = colonyMod.getColonyStateObj(tmObj);
                if (st && rx > 0 && ry > 0) {
                    st.rallyX = rx;
                    st.rallyY = ry;
                }
                colonyMod.setRallyPhase(tmObj, (ph === "PUSH") ? "ASSAULT" : ph, rs.mustered, rs.waveSize);
            }
        } catch (eSync) {}
    }
}

function resetWorld() {
    rallyStateByTeam = {};
    rallyRings = [];
    stateAccum = 0;
    formAccum = 0;
    rallySyncAccum = 0;
    hadRallySync = false;
}

module.exports = {
    initRally: initRally,
    updateRally: updateRally,
    drawRallyEffects: drawRallyEffects,
    getTeamRallyState: getTeamRallyState,
    exportPersistState: exportPersistState,
    importPersistState: importPersistState,
    resetWorld: resetWorld
};
