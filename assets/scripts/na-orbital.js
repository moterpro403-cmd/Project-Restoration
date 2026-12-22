// Neoplasm: Living Infection + Apex - Orbital Sterilization Beacon Engine (v2.0.2)
// Rechargeable endgame superweapon operated from 4x4 Orbital Sterilization Beacons:
// - Server-authoritative multiplayer architecture via Mindustry 160.7 packet handlers:
//     * Client -> Server: rm-orb-req    ("M|tx|ty|seq" or "A|0|0|seq")
//     * Server -> Client: rm-orb-strike ("strikeId|teamId|tx|ty|beaconId")
//     * Server -> Client: rm-orb-det    ("strikeId|tx|ty")
//     * Server -> Client: rm-orb-sync   ("bid:permille,...")
//     * Server -> Player: rm-orb-msg    ("status message")
// - Clients NEVER mutate world state or consume authoritative cooldowns locally.
// - Single-player executes the exact same authoritative path locally with zero net overhead.
// - Wipes Vascular Creep (18-tile radius), cauterizes ground (12-tile radius, 45s = 2700 ticks),
//   shatters Bio-Aegis shields, inflicts Thermal Sterilized + Bio-Disrupted, and deals heavy damage
//   (capped at 45% max HP per strike on Cardius Hearts to preserve fair siege gameplay).
// Strictly ES5 / Rhino / Android 14+ safe (zero dynamic JavaAdapter calls).

var colonyMod = require("na-colony");
var creepMod = require("na-creep");
var evoMod = require("na-evolution");
var metaMod = require("na-metastasis");
var audioMod = require("na-audio");
var ferroMod = require("na-ferro");

var CHARGE_DURATION_SEC = 85.0;
var LOCK_DURATION_SEC = 3.0;
var BEAM_DURATION_SEC = 1.65;
var BLAST_RADIUS_TILES = 14;
var CREEP_SCRUB_TILES = 18;
var CAUTERIZE_TILES = 12;
var CAUTERIZE_DURATION_TICKS = 45.0 * 60.0;
var NET_SYNC_INTERVAL_SEC = 2.0;
var TEAM_DEBOUNCE_TICKS = 21.0; // ~0.35s prevents accidental same-frame double-consume by teammates

var PKT_REQ = "rm-orb-req";
var PKT_STRIKE = "rm-orb-strike";
var PKT_DET = "rm-orb-det";
var PKT_SYNC = "rm-orb-sync";
var PKT_MSG = "rm-orb-msg";

var initialized = false;
var armed = false;
var chargeByBeaconId = {};      // bid -> 0.0 .. 1.0
var activeStrikes = [];         // { id, x, y, tx, ty, team, teamId, phase: "lock"|"beam", timer, duration, detonated, authoritative }
var impactRings = [];           // { x, y, radius, maxRadius, alpha, isGold }

// Authoritative server/host tracking & deduplication state
var nextStrikeId = 0;
var localReqSeq = 0;
var detonatedStrikeIds = {};    // strikeId -> true (guarantees single detonation per strike)
var lastReqSeqByPlayer = {};    // playerKey -> last accepted reqSeq
var lastStrikeTickByTeam = {};  // teamId -> Time.time
var syncAccumSec = 0;
var pendingClientReqExpire = 0; // brief client-side UX guard while waiting for server ack

function isNetClient() {
    return !!(Vars.net && Vars.net.client());
}

function isNetServer() {
    return !!(Vars.net && Vars.net.server());
}

function isBuildValid(b) {
    if (!b || b.dead || !b.team) return false;
    try {
        if (typeof b.isValid === "function" && !b.isValid()) return false;
    } catch (eV) {}
    return true;
}

function isUnitValid(u) {
    if (!u || u.dead || !u.team) return false;
    try {
        if (typeof u.isValid === "function" && !u.isValid()) return false;
    } catch (eV) {}
    return true;
}

function isTileInBounds(tx, ty) {
    if (!Vars.world) return false;
    var w = Vars.world.width();
    var h = Vars.world.height();
    return (tx >= 0 && ty >= 0 && tx < w && ty < h);
}

function getPlayerTeamSafe() {
    try {
        if (Vars.player && typeof Vars.player.team === "function") return Vars.player.team();
    } catch (e1) {}
    try {
        if (Vars.state && Vars.state.rules) return Vars.state.rules.defaultTeam;
    } catch (e2) {}
    return null;
}

function getTeamByIdSafe(teamId) {
    try {
        if (typeof Team !== "undefined" && typeof Team.get === "function") {
            return Team.get(teamId | 0);
        }
    } catch (e) {}
    return null;
}

function wrapCons2Safe(fn) {
    try {
        if (typeof cons2 === "function") return cons2(fn);
    } catch (e1) {}
    try {
        if (typeof Cons2 !== "undefined") return new Cons2({ get: fn });
    } catch (e2) {}
    try {
        return new Packages.arc.func.Cons2({ get: fn });
    } catch (e3) {}
    return null;
}

function showOrbitalBanner(msg) {
    if (Vars.headless || !msg || !config.alertsEnabled()) return;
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

function sendMsgToPlayer(player, msg) {
    if (!msg) return;
    if (!player) {
        showOrbitalBanner(msg);
        return;
    }
    try {
        if (Vars.player && player === Vars.player) {
            showOrbitalBanner(msg);
            return;
        }
    } catch (eLocal) {}
    try {
        if (isNetServer() && player.con && typeof Call !== "undefined" && typeof Call.clientPacketReliable === "function") {
            Call.clientPacketReliable(player.con, PKT_MSG, String(msg));
        }
    } catch (eNet) {}
}

function broadcastPacket(type, payload) {
    if (!isNetServer()) return;
    try {
        if (typeof Call !== "undefined" && typeof Call.clientPacketReliable === "function") {
            Call.clientPacketReliable(type, String(payload));
        }
    } catch (eB) {
        Log.err("[NeoplasmOrbital] Broadcast packet error (" + type + "): " + eB);
    }
}

function buildChargeSyncPayload() {
    var snap = colonyMod.getSnapshot();
    var beacons = (snap && snap.orbitalBeacons) ? snap.orbitalBeacons : [];
    var parts = [];
    var limit = Math.min(32, beacons.length);
    for (var i = 0; i < limit; i++) {
        var b = beacons[i];
        if (!isBuildValid(b)) continue;
        var bid = String(b.id);
        var pm = Math.max(0, Math.min(1000, Math.round((chargeByBeaconId[bid] || 0.0) * 1000)));
        parts.push(bid + ":" + pm);
    }
    return parts.join(",");
}

function syncChargesToAllClients() {
    if (!isNetServer()) return;
    broadcastPacket(PKT_SYNC, buildChargeSyncPayload());
}

function syncChargesToConnection(con) {
    if (!isNetServer() || !con) return;
    try {
        if (typeof Call !== "undefined" && typeof Call.clientPacketReliable === "function") {
            Call.clientPacketReliable(con, PKT_SYNC, buildChargeSyncPayload());
        }
    } catch (eSc) {}
}

function applyChargeSyncPayload(payload) {
    if (!isNetClient()) return;
    var nextMap = {};
    if (payload && payload.length > 0) {
        var entries = String(payload).split(",");
        for (var i = 0; i < entries.length; i++) {
            var kv = entries[i].split(":");
            if (kv.length !== 2) continue;
            var bid = kv[0];
            var pm = parseInt(kv[1], 10);
            if (!bid || isNaN(pm)) continue;
            nextMap[bid] = Math.max(0.0, Math.min(1.0, pm / 1000.0));
        }
    }
    chargeByBeaconId = nextMap;
}

function getPlayerBeacons(snap) {
    var out = [];
    if (!snap || !snap.orbitalBeacons) return out;
    var pTeam = getPlayerTeamSafe();
    for (var i = 0; i < snap.orbitalBeacons.length; i++) {
        var b = snap.orbitalBeacons[i];
        if (!isBuildValid(b)) continue;
        if (pTeam && b.team !== pTeam) continue;
        out.push(b);
    }
    return out;
}

function hasPlayerBeacon() {
    var snap = colonyMod.getSnapshot();
    return getPlayerBeacons(snap).length > 0;
}

function getBestChargeInfo() {
    var snap = colonyMod.getSnapshot();
    var list = getPlayerBeacons(snap);
    var total = list.length;
    var ready = 0;
    var best = 0.0;
    for (var i = 0; i < total; i++) {
        var ch = chargeByBeaconId[String(list[i].id)] || 0.0;
        if (ch >= 0.999) ready++;
        if (ch > best) best = ch;
    }
    var remSec = Math.max(0, Math.ceil((1.0 - best) * CHARGE_DURATION_SEC));
    return {
        totalCount: total,
        readyCount: ready,
        bestPct: Math.min(100, Math.floor(best * 100)),
        remSec: remSec,
        armed: armed && ready > 0
    };
}

function consumeReadyBeacon(team) {
    if (isNetClient()) return null;
    var snap = colonyMod.getSnapshot();
    if (!snap || !snap.orbitalBeacons) return null;
    for (var i = 0; i < snap.orbitalBeacons.length; i++) {
        var b = snap.orbitalBeacons[i];
        if (!isBuildValid(b)) continue;
        if (team && b.team !== team) continue;
        var bid = String(b.id);
        if ((chargeByBeaconId[bid] || 0.0) >= 0.999) {
            chargeByBeaconId[bid] = 0.0;
            return bid;
        }
    }
    return null;
}

function findAutoStrikeTarget(team) {
    var snap = colonyMod.getSnapshot();
    if (!snap) return null;

    // Priority 1: Active Metastasis mutating node!
    var ms = metaMod.getPrimaryMetastasisSummary();
    if (ms && ms.hasNode && (!team || ms.team !== team)) {
        return { tx: ms.nodeTx | 0, ty: ms.nodeTy | 0 };
    }

    // Priority 2: Highest-HP enemy Tier 5 Boss!
    var bosses = snap.liveT5Bosses || [];
    var bestBoss = null;
    var bestHp = -1;
    for (var i = 0; i < bosses.length; i++) {
        var u = bosses[i];
        if (!isUnitValid(u) || (team && u.team === team)) continue;
        if (u.health > bestHp) {
            bestHp = u.health;
            bestBoss = u;
        }
    }
    if (bestBoss) {
        return { tx: Math.floor(bestBoss.x / Vars.tilesize), ty: Math.floor(bestBoss.y / Vars.tilesize) };
    }

    // Priority 3: Active enemy T5 Incubator or Spore Drop Sac
    var pods = snap.allT5Pods || [];
    for (var p = 0; p < pods.length; p++) {
        var pb = (pods[p] && pods[p].build) ? pods[p].build : pods[p];
        if (isBuildValid(pb) && (!team || pb.team !== team)) {
            return { tx: Math.floor(pb.x / Vars.tilesize), ty: Math.floor(pb.y / Vars.tilesize) };
        }
    }

    // Priority 4: Primary enemy Cardius Heart or Drop-Brood Husk
    if (snap.teamList) {
        for (var ti = 0; ti < snap.teamList.length; ti++) {
            var col = snap.teamList[ti];
            if (!col || (team && col.team === team)) continue;
            if (col.components && col.components.length > 0) {
                var c0 = col.components[0];
                if (c0.hearts && c0.hearts.length > 0 && isBuildValid(c0.hearts[0])) {
                    return { tx: Math.floor(c0.hearts[0].x / Vars.tilesize), ty: Math.floor(c0.hearts[0].y / Vars.tilesize) };
                }
                if (c0.dropHusks && c0.dropHusks.length > 0 && isBuildValid(c0.dropHusks[0])) {
                    return { tx: Math.floor(c0.dropHusks[0].x / Vars.tilesize), ty: Math.floor(c0.dropHusks[0].y / Vars.tilesize) };
                }
            }
        }
    }
    return null;
}

function enqueueStrikeVisual(strikeId, teamObj, teamId, tx, ty, isAuthoritative) {
    for (var i = 0; i < activeStrikes.length; i++) {
        if (activeStrikes[i].id === strikeId) return; // Deduplicate
    }
    var wx = tx * Vars.tilesize;
    var wy = ty * Vars.tilesize;
    activeStrikes.push({
        id: strikeId,
        x: wx,
        y: wy,
        tx: tx,
        ty: ty,
        team: teamObj,
        teamId: teamId,
        phase: "lock",
        timer: 0.0,
        duration: LOCK_DURATION_SEC,
        detonated: false,
        authoritative: !!isAuthoritative
    });
    if (!Vars.headless) {
        audioMod.playOrbitalCharge(wx, wy);
        showOrbitalBanner("[#ffad42]ORBITAL STERILIZATION LOCKED:[] Impact at (" + tx + ", " + ty + ") in 3s!");
    }
}

function triggerDetonationVisuals(wx, wy) {
    if (Vars.headless) return;
    var blastR = BLAST_RADIUS_TILES * Vars.tilesize;
    audioMod.playOrbitalStrike(wx, wy);
    try {
        if (typeof Fx !== "undefined") {
            if (Fx.massiveExplosion) Fx.massiveExplosion.at(wx, wy);
            else if (Fx.explosion) Fx.explosion.at(wx, wy);
        }
    } catch (eFx) {}
    if (impactRings.length < 20) {
        impactRings.push({ x: wx, y: wy, radius: 12, maxRadius: blastR * 1.25, alpha: 1.0, isGold: true });
        impactRings.push({ x: wx, y: wy, radius: 6, maxRadius: blastR * 0.92, alpha: 1.0, isGold: false });
    }
}

function executeAuthoritativeLaunch(team, mode, reqTx, reqTy, requestingPlayer) {
    if (isNetClient()) return false;
    if (!Vars.state || !Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return false;
    if (!team) return false;
    if (typeof Team !== "undefined" && team === Team.derelict) return false;

    // Short per-team debounce prevents accidental same-frame double-consume by teammates
    var tidKey = String(team.id);
    var lastT = lastStrikeTickByTeam[tidKey];
    if (lastT !== undefined && (Time.time - lastT) < TEAM_DEBOUNCE_TICKS) {
        sendMsgToPlayer(requestingPlayer, "[lightgray]Orbital uplink stabilizing — try again in a moment.[]");
        return false;
    }

    var targetTx = reqTx | 0;
    var targetTy = reqTy | 0;

    if (mode === "A") {
        var autoTgt = findAutoStrikeTarget(team);
        if (!autoTgt) {
            sendMsgToPlayer(requestingPlayer, "[#7be3ff]Orbital Beacon:[] No enemy Neoplasm threats detected for auto-lock.");
            return false;
        }
        targetTx = autoTgt.tx | 0;
        targetTy = autoTgt.ty | 0;
    }

    if (!isTileInBounds(targetTx, targetTy)) {
        sendMsgToPlayer(requestingPlayer, "[#ff6b88]Orbital Beacon:[] Invalid target coordinates.");
        return false;
    }

    var consumedBeaconId = consumeReadyBeacon(team);
    if (!consumedBeaconId) {
        sendMsgToPlayer(requestingPlayer, "[lightgray]Orbital Beacon:[] No charged beacon available.");
        if (requestingPlayer && requestingPlayer.con) syncChargesToConnection(requestingPlayer.con);
        return false;
    }

    lastStrikeTickByTeam[tidKey] = Time.time;

    var pTeamLocal = getPlayerTeamSafe();
    if (!requestingPlayer || (pTeamLocal && pTeamLocal === team)) {
        armed = false;
    }

    nextStrikeId++;
    var strikeId = nextStrikeId;
    enqueueStrikeVisual(strikeId, team, team.id, targetTx, targetTy, true);

    if (isNetServer()) {
        broadcastPacket(PKT_STRIKE, strikeId + "|" + team.id + "|" + targetTx + "|" + targetTy + "|" + consumedBeaconId);
        syncChargesToAllClients();
    }
    return true;
}

function handleServerStrikeRequest(player, payload) {
    if (isNetClient()) return;
    if (!player || !payload) return;

    // Reject disconnected or invalid players cleanly
    try {
        if (player.con && typeof player.con.isConnected === "function" && !player.con.isConnected()) return;
    } catch (eCon) {}

    var team = null;
    try {
        if (typeof player.team === "function") team = player.team();
    } catch (eTm) {}
    if (!team) return;

    var parts = String(payload).split("|");
    if (parts.length < 4) {
        sendMsgToPlayer(player, "[#ff6b88]Orbital Beacon:[] Malformed strike request.");
        return;
    }

    var mode = parts[0];
    if (mode !== "M" && mode !== "A") {
        sendMsgToPlayer(player, "[#ff6b88]Orbital Beacon:[] Invalid strike mode.");
        return;
    }

    var tx = parseInt(parts[1], 10);
    var ty = parseInt(parts[2], 10);
    var reqSeq = parseInt(parts[3], 10);
    if (isNaN(reqSeq)) return;
    if (mode === "M" && (isNaN(tx) || isNaN(ty))) {
        sendMsgToPlayer(player, "[#ff6b88]Orbital Beacon:[] Invalid target coordinates.");
        return;
    }

    // Deduplicate retransmitted client packets by player + monotonic sequence number
    var pKey = "";
    try {
        if (player.uuid && typeof player.uuid === "function") pKey = String(player.uuid());
        else if (player.id !== undefined) pKey = String(player.id);
    } catch (ePk) {
        pKey = "p_" + String(team.id);
    }
    var prevSeq = lastReqSeqByPlayer[pKey];
    if (prevSeq !== undefined && reqSeq <= prevSeq) return;
    lastReqSeqByPlayer[pKey] = reqSeq;

    executeAuthoritativeLaunch(team, mode, tx, ty, player);
}

function handleClientStrikeBroadcast(payload) {
    if (!isNetClient() || !payload) return;
    var parts = String(payload).split("|");
    if (parts.length < 5) return;

    var strikeId = parseInt(parts[0], 10);
    var teamId = parseInt(parts[1], 10);
    var tx = parseInt(parts[2], 10);
    var ty = parseInt(parts[3], 10);
    var beaconId = parts[4];
    if (isNaN(strikeId) || isNaN(teamId) || isNaN(tx) || isNaN(ty)) return;

    if (beaconId) chargeByBeaconId[beaconId] = 0.0;
    pendingClientReqExpire = 0;

    var pTeam = getPlayerTeamSafe();
    if (pTeam && pTeam.id === teamId) {
        armed = false;
    }

    enqueueStrikeVisual(strikeId, getTeamByIdSafe(teamId), teamId, tx, ty, false);
}

function handleClientDetonationBroadcast(payload) {
    if (!isNetClient() || !payload) return;
    var parts = String(payload).split("|");
    if (parts.length < 3) return;

    var strikeId = parseInt(parts[0], 10);
    var tx = parseInt(parts[1], 10);
    var ty = parseInt(parts[2], 10);
    if (isNaN(strikeId) || isNaN(tx) || isNaN(ty)) return;

    var sidKey = String(strikeId);
    if (detonatedStrikeIds[sidKey]) return;
    detonatedStrikeIds[sidKey] = true;

    var wx = tx * Vars.tilesize;
    var wy = ty * Vars.tilesize;
    var found = false;
    for (var i = 0; i < activeStrikes.length; i++) {
        if (activeStrikes[i].id === strikeId) {
            activeStrikes[i].phase = "beam";
            activeStrikes[i].timer = 0.0;
            activeStrikes[i].duration = BEAM_DURATION_SEC;
            activeStrikes[i].detonated = true;
            found = true;
            break;
        }
    }
    if (!found) {
        activeStrikes.push({
            id: strikeId,
            x: wx,
            y: wy,
            tx: tx,
            ty: ty,
            team: null,
            teamId: -1,
            phase: "beam",
            timer: 0.0,
            duration: BEAM_DURATION_SEC,
            detonated: true,
            authoritative: false
        });
    }
    triggerDetonationVisuals(wx, wy);
}

function sendClientStrikeRequest(mode, tx, ty) {
    if (!isNetClient()) return false;
    if (Time.time < pendingClientReqExpire) return false;
    try {
        if (typeof Call === "undefined" || typeof Call.serverPacketReliable !== "function") {
            showOrbitalBanner("[#ff6b88]Orbital Beacon:[] Multiplayer packet API unavailable on this build.");
            return false;
        }
        localReqSeq++;
        pendingClientReqExpire = Time.time + 24.0;
        armed = false;
        Call.serverPacketReliable(PKT_REQ, mode + "|" + (tx | 0) + "|" + (ty | 0) + "|" + localReqSeq);
        return true;
    } catch (eReq) {
        Log.err("[NeoplasmOrbital] Failed sending strike request: " + eReq);
        return false;
    }
}

function toggleArmTargeting() {
    var info = getBestChargeInfo();
    if (info.readyCount <= 0) {
        armed = false;
        return false;
    }
    armed = !armed;
    if (armed) {
        showOrbitalBanner("[#7be3ff]ORBITAL TARGETING ARMED:[] Tap any tile on the map to call down the Sterilization Beam!");
    } else {
        showOrbitalBanner("[lightgray]Orbital targeting disarmed.[]");
    }
    return armed;
}

function fireAutoStrike() {
    var info = getBestChargeInfo();
    if (info.readyCount <= 0) return false;

    if (isNetClient()) {
        return sendClientStrikeRequest("A", 0, 0);
    }

    var team = getPlayerTeamSafe();
    return executeAuthoritativeLaunch(team, "A", 0, 0, null);
}

var detCtxWx = 0;
var detCtxWy = 0;
var detCtxR2 = 0;
var detCtxTeam = null;
var cachedDetUnitCons = null;

function getDetUnitCons() {
    if (!cachedDetUnitCons) {
        cachedDetUnitCons = cons(function(u) {
            if (!isUnitValid(u)) return;
            if (detCtxTeam && u.team === detCtxTeam) return;
            var ux = u.x - detCtxWx;
            var uy = u.y - detCtxWy;
            if (ux * ux + uy * uy > detCtxR2) return;
            var refs = colonyMod.refs;
            if (typeof u.shield === "number" && u.shield > 0) u.shield = 0;
            if (refs.frenzyStatus && u.unapply) u.unapply(refs.frenzyStatus);
            if (refs.sterileStatus && u.apply) u.apply(refs.sterileStatus, 600);
            if (refs.shockedStatus && u.apply) u.apply(refs.shockedStatus, 360);
            var isBio = colonyMod.isNeoplasmBioUnitName(u.type ? u.type.name : "");
            u.damage(isBio ? 1800 : 900);
            if (isBio) {
                evoMod.recordPressure(u.team, "thermal", 2.4);
                evoMod.recordPressure(u.team, "containment", 1.8);
            }
        });
    }
    return cachedDetUnitCons;
}

function executeOrbitalDetonation(st) {
    if (!st || st.detonated) return;
    var sidKey = String(st.id);
    if (detonatedStrikeIds[sidKey]) {
        st.detonated = true;
        return;
    }
    st.detonated = true;
    detonatedStrikeIds[sidKey] = true;

    var wx = st.x;
    var wy = st.y;
    triggerDetonationVisuals(wx, wy);

    // Clients NEVER mutate authoritative world state!
    if (isNetClient()) return;

    if (isNetServer()) {
        broadcastPacket(PKT_DET, st.id + "|" + (st.tx | 0) + "|" + (st.ty | 0));
    }

    var team = st.team || getTeamByIdSafe(st.teamId);
    var refs = colonyMod.refs;
    var blastR = BLAST_RADIUS_TILES * Vars.tilesize;
    var blastR2 = blastR * blastR;

    // 1. Wipe all Living Vascular Creep & disrupt Ferro-Swarm Nano-Mesh / Shield Domes / Rifts / Phoenix Cores!
    creepMod.scrubCreepRadius(wx, wy, CREEP_SCRUB_TILES * Vars.tilesize, team, false);
    if (ferroMod && typeof ferroMod.onOrbitalSterilize === "function") {
        ferroMod.onOrbitalSterilize(wx, wy, blastR, team);
    }

    // 2. Cauterize 12-tile radius for 45 seconds (2700 ticks!) so cords & Escape Vesicles cannot regrow!
    var ctx = Math.floor(wx / Vars.tilesize);
    var cty = Math.floor(wy / Vars.tilesize);
    var w = Vars.world.width();
    var h = Vars.world.height();
    var cR2 = CAUTERIZE_TILES * CAUTERIZE_TILES;
    for (var dy = -CAUTERIZE_TILES; dy <= CAUTERIZE_TILES; dy++) {
        for (var dx = -CAUTERIZE_TILES; dx <= CAUTERIZE_TILES; dx++) {
            if (dx * dx + dy * dy > cR2) continue;
            var tx = ctx + dx;
            var ty = cty + dy;
            if (tx < 1 || ty < 1 || tx >= w - 1 || ty >= h - 1) continue;
            colonyMod.cauterizeTile(tx, ty, CAUTERIZE_DURATION_TICKS);
        }
    }

    // 3. Vaporize / shatter enemy buildings inside 14-tile blast (Cardius Hearts capped at 45% max HP per strike!)
    var hitBlds = {};
    for (var by = -BLAST_RADIUS_TILES; by <= BLAST_RADIUS_TILES; by++) {
        for (var bx = -BLAST_RADIUS_TILES; bx <= BLAST_RADIUS_TILES; bx++) {
            if (bx * bx + by * by > BLAST_RADIUS_TILES * BLAST_RADIUS_TILES) continue;
            var btx = ctx + bx;
            var bty = cty + by;
            if (btx < 0 || bty < 0 || btx >= w || bty >= h) continue;
            var t = Vars.world.tile(btx, bty);
            if (!t || !isBuildValid(t.build)) continue;
            var b = t.build;
            if (team && b.team === team) continue;
            if (typeof Team !== "undefined" && b.team === Team.derelict) continue;
            var bid = String(b.id);
            if (hitBlds[bid]) continue;
            hitBlds[bid] = true;

            var isNeo = colonyMod.isNeoplasmOrgan(b.block);
            var dmg = isNeo ? 2800 : 900;
            if (refs.heartBlock && b.block === refs.heartBlock) {
                dmg = Math.min(dmg, Math.max(400, b.maxHealth * 0.45));
            }
            try {
                b.damage(dmg);
                if (isNeo) {
                    evoMod.recordPressure(b.team, "thermal", 1.8);
                    evoMod.recordPressure(b.team, "containment", 1.4);
                }
            } catch (eBd) {}
        }
    }

    // 4. Shatter enemy shields, strip Adrenal Frenzy & sear enemy units in 14-tile radius (reused proxy!)
    if (Groups && Groups.unit) {
        detCtxWx = wx;
        detCtxWy = wy;
        detCtxR2 = blastR2;
        detCtxTeam = team;
        try {
            Groups.unit.intersect(wx - blastR, wy - blastR, blastR * 2, blastR * 2, getDetUnitCons());
        } catch (eUn) {}
        detCtxTeam = null;
    }
}

function registerNetworkHandlers() {
    // 1. Server-side request handler (authoritative validation)
    try {
        if (Vars.netServer && typeof Vars.netServer.addPacketHandler === "function") {
            var reqHandler = wrapCons2Safe(function(player, contents) {
                handleServerStrikeRequest(player, contents);
            });
            if (reqHandler) {
                Vars.netServer.addPacketHandler(PKT_REQ, reqHandler);
            }
        }
    } catch (eSrv) {
        Log.err("[NeoplasmOrbital] Server packet handler registration error: " + eSrv);
    }

    // 2. Client-side broadcast & sync handlers
    try {
        if (Vars.netClient && typeof Vars.netClient.addPacketHandler === "function") {
            Vars.netClient.addPacketHandler(PKT_STRIKE, cons(function(contents) {
                handleClientStrikeBroadcast(contents);
            }));
            Vars.netClient.addPacketHandler(PKT_DET, cons(function(contents) {
                handleClientDetonationBroadcast(contents);
            }));
            Vars.netClient.addPacketHandler(PKT_SYNC, cons(function(contents) {
                applyChargeSyncPayload(contents);
            }));
            Vars.netClient.addPacketHandler(PKT_MSG, cons(function(contents) {
                pendingClientReqExpire = 0;
                showOrbitalBanner(String(contents || ""));
            }));
        }
    } catch (eCli) {
        Log.err("[NeoplasmOrbital] Client packet handler registration error: " + eCli);
    }

    // 3. Sync current beacon charges to newly joined players
    try {
        if (typeof PlayerJoin !== "undefined") {
            Events.on(PlayerJoin, function(e) {
                if (!isNetServer() || !e || !e.player || !e.player.con) return;
                syncChargesToConnection(e.player.con);
            });
        }
    } catch (eJoin) {}
}

function initOrbital() {
    if (initialized) return;
    initialized = true;

    registerNetworkHandlers();

    try {
        if (typeof TapEvent !== "undefined") {
            Events.on(TapEvent, function(e) {
                if (!e || !e.tile) return;
                if (!Vars.state || !Vars.state.isPlaying() || Vars.state.isEditor()) return;
                var tx = e.tile.x | 0;
                var ty = e.tile.y | 0;
                if (!isTileInBounds(tx, ty)) return;
                var pTeam = getPlayerTeamSafe();

                // Direct diegetic block interaction: tap a charged Orbital Sterilization Beacon to arm it,
                // or tap it a second time while armed to fire an automatic priority lock!
                var tappedBeacon = false;
                try {
                    var bRef = colonyMod.refs ? colonyMod.refs.orbitalBeaconBlock : null;
                    if (e.tile.build && bRef && e.tile.build.block === bRef && (!pTeam || e.tile.build.team === pTeam)) {
                        tappedBeacon = true;
                    }
                } catch (eTb) {}

                if (tappedBeacon) {
                    if (!armed) {
                        var info = getBestChargeInfo();
                        if (info.readyCount > 0) {
                            armed = true;
                            audioMod.playOrbitalCharge(e.tile.worldx(), e.tile.worldy());
                        }
                        return;
                    } else {
                        // Double-tap on charged beacon fires automatic high-priority Orbital Strike!
                        fireAutoStrike();
                        return;
                    }
                }

                if (!armed) return;

                if (isNetClient()) {
                    sendClientStrikeRequest("M", tx, ty);
                    return;
                }

                executeAuthoritativeLaunch(pTeam, "M", tx, ty, null);
            });
        }
    } catch (eTap) {
        Log.err("[NeoplasmOrbital] TapEvent hook error: " + eTap);
    }
}

var pendingChargeByTilePos = {}; // string(tilePos) -> 0.0 .. 1.0 restored from save chunk until build is scanned

function exportPersistState() {
    var out = [];
    var snap = colonyMod.getSnapshot();
    var beacons = (snap && snap.orbitalBeacons) ? snap.orbitalBeacons : [];
    var writtenPos = {};
    for (var i = 0; i < beacons.length; i++) {
        var b = beacons[i];
        if (!isBuildValid(b) || !b.tile) continue;
        var pos = b.tile.pos();
        var pm = Math.max(0, Math.min(1000, Math.round((chargeByBeaconId[String(b.id)] || 0.0) * 1000)));
        if (pm > 0) {
            out.push(pos, pm);
            writtenPos[String(pos)] = true;
        }
    }
    for (var pk in pendingChargeByTilePos) {
        if (!Object.prototype.hasOwnProperty.call(pendingChargeByTilePos, pk) || writtenPos[pk]) continue;
        var pos2 = parseInt(pk, 10);
        var pm2 = Math.max(0, Math.min(1000, Math.round((pendingChargeByTilePos[pk] || 0.0) * 1000)));
        if (!isNaN(pos2) && pm2 > 0) {
            out.push(pos2, pm2);
        }
    }
    return out;
}

function importPersistState(arr) {
    pendingChargeByTilePos = {};
    if (!arr || typeof arr.length !== "number") return;
    for (var i = 0; i + 1 < arr.length; i += 2) {
        var pos = arr[i] | 0;
        var pm = arr[i + 1] | 0;
        if (pm <= 0) continue;
        pendingChargeByTilePos[String(pos)] = Math.max(0.0, Math.min(1.0, pm / 1000.0));
    }
}

function updateOrbital() {
    if (!Vars.state || !Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;

    var dt = Time.delta / 60.0;
    if (dt <= 0) return;

    // Update ground shockwave rings
    for (var ri = impactRings.length - 1; ri >= 0; ri--) {
        var r = impactRings[ri];
        r.radius += dt * 210;
        r.alpha = Math.max(0, 1.0 - (r.radius / r.maxRadius));
        if (r.radius >= r.maxRadius) impactRings.splice(ri, 1);
    }

    // Charge all powered Orbital Sterilization Beacons
    // (Authoritative on Host/Single-Player; smooth client interpolation snapped by PKT_SYNC every 2.0s)
    var snap = colonyMod.getSnapshot();
    var seen = {};
    var beacons = (snap && snap.orbitalBeacons) ? snap.orbitalBeacons : [];
    for (var i0 = 0; i0 < beacons.length; i0++) {
        var b0 = beacons[i0];
        if (!isBuildValid(b0) || !b0.tile) continue;
        var pk0 = String(b0.tile.pos());
        if (pendingChargeByTilePos[pk0] !== undefined) {
            chargeByBeaconId[String(b0.id)] = pendingChargeByTilePos[pk0];
            delete pendingChargeByTilePos[pk0];
        }
    }
    for (var i = 0; i < beacons.length; i++) {
        var b = beacons[i];
        if (!isBuildValid(b)) continue;
        var bid = String(b.id);
        seen[bid] = true;
        var eff = (typeof b.efficiency === "number") ? b.efficiency : 1.0;
        if (eff > 0.05) {
            var cur = chargeByBeaconId[bid] || 0.0;
            if (cur < 1.0) {
                chargeByBeaconId[bid] = Math.min(1.0, cur + (dt * eff) / CHARGE_DURATION_SEC);
            }
        }
    }
    for (var k in chargeByBeaconId) {
        if (!Object.prototype.hasOwnProperty.call(chargeByBeaconId, k)) continue;
        if (!seen[k]) delete chargeByBeaconId[k];
    }

    if (isNetServer() && beacons.length > 0) {
        syncAccumSec += dt;
        if (syncAccumSec >= NET_SYNC_INTERVAL_SEC) {
            syncAccumSec = 0;
            syncChargesToAllClients();
        }
    }

    if (armed && getBestChargeInfo().readyCount <= 0) armed = false;

    // Advance active orbital lock-ons and plasma beam columns
    var clientSide = isNetClient();
    for (var si = activeStrikes.length - 1; si >= 0; si--) {
        var st = activeStrikes[si];
        st.timer += dt;
        if (st.phase === "lock") {
            if (!clientSide && st.timer >= st.duration) {
                st.phase = "beam";
                st.timer = 0.0;
                st.duration = BEAM_DURATION_SEC;
                executeOrbitalDetonation(st);
            } else if (clientSide && st.timer >= st.duration + 2.5) {
                // Safety cleanup on client if a detonation packet was ever dropped on disconnect
                activeStrikes.splice(si, 1);
            }
        } else if (st.phase === "beam" && st.timer >= st.duration) {
            activeStrikes.splice(si, 1);
        }
    }
}

function drawOrbitalEffects() {
    if (!Vars.state || !Vars.state.isPlaying()) return;
    if (activeStrikes.length === 0 && impactRings.length === 0) return;

    try {
        var cam = Core.camera;
        if (!cam) return;
        var camX = cam.position.x;
        var camY = cam.position.y;
        var blastR = BLAST_RADIUS_TILES * Vars.tilesize;
        var halfW = cam.width * 0.5 + blastR + 48;
        var halfH = cam.height * 0.5 + blastR + 48;
        Draw.z(Layer.overlayUI);

        for (var ri = 0; ri < impactRings.length; ri++) {
            var r = impactRings[ri];
            if (Math.abs(r.x - camX) > halfW || Math.abs(r.y - camY) > halfH) continue;
            Draw.color(r.isGold ? Pal.accent : Pal.lancerLaser);
            Draw.alpha(r.alpha * 0.85);
            Lines.stroke(4.0 * r.alpha + 0.8);
            Lines.circle(r.x, r.y, r.radius);
        }

        for (var si = 0; si < activeStrikes.length; si++) {
            var st = activeStrikes[si];
            var frac = Math.max(0, Math.min(1, st.timer / Math.max(0.05, st.duration)));

            if (st.phase === "lock") {
                // Outer blast boundary ring
                Draw.color(Pal.accent);
                Draw.alpha(0.45 + 0.35 * frac);
                Lines.stroke(2.4);
                Lines.circle(st.x, st.y, blastR);

                // Contracting cyan orbital lock-on reticle
                var lockR = Math.max(12, blastR * (1.0 - frac * 0.88));
                Draw.color(Pal.lancerLaser);
                Draw.alpha(0.92);
                Lines.stroke(3.0);
                Lines.poly(st.x, st.y, 4, lockR, Time.time * 2.2);
                Lines.circle(st.x, st.y, lockR * 0.55);

                // Sky-to-ground preview targeting laser
                Draw.alpha(0.55 + 0.4 * frac);
                Lines.stroke(2.0 + 3.0 * frac);
                Lines.line(st.x, st.y, st.x, st.y + 900);
            } else {
                // Blinding vertical orbital sterilization beam column!
                var fade = 1.0 - frac;
                var wScale = Math.sin(Math.min(1.0, frac * 6.0) * Math.PI * 0.5) * fade;
                if (wScale > 0.02) {
                    // Outer amber thermal envelope
                    Draw.color(Pal.accent);
                    Draw.alpha(0.55 * fade);
                    Lines.stroke(54 * wScale);
                    Lines.line(st.x, st.y, st.x, st.y + 1100);
                    Fill.circle(st.x, st.y, 38 * wScale);

                    // Mid cryo-cyan ionization core
                    Draw.color(Pal.lancerLaser);
                    Draw.alpha(0.80 * fade);
                    Lines.stroke(28 * wScale);
                    Lines.line(st.x, st.y, st.x, st.y + 1100);
                    Fill.circle(st.x, st.y, 24 * wScale);

                    // Incandescent white-hot center shaft
                    Draw.color(Color.white);
                    Draw.alpha(0.95 * fade);
                    Lines.stroke(12 * wScale);
                    Lines.line(st.x, st.y, st.x, st.y + 1100);
                    Fill.circle(st.x, st.y, 14 * wScale);
                }
            }
        }

        Lines.stroke(1);
        Draw.reset();
    } catch (eDraw) {}
}

function resetWorld() {
    armed = false;
    chargeByBeaconId = {};
    pendingChargeByTilePos = {};
    activeStrikes = [];
    impactRings = [];
    nextStrikeId = 0;
    localReqSeq = 0;
    detonatedStrikeIds = {};
    lastReqSeqByPlayer = {};
    lastStrikeTickByTeam = {};
    syncAccumSec = 0;
    pendingClientReqExpire = 0;
}

module.exports = {
    initOrbital: initOrbital,
    updateOrbital: updateOrbital,
    drawOrbitalEffects: drawOrbitalEffects,
    hasPlayerBeacon: hasPlayerBeacon,
    getBestChargeInfo: getBestChargeInfo,
    toggleArmTargeting: toggleArmTargeting,
    fireAutoStrike: fireAutoStrike,
    exportPersistState: exportPersistState,
    importPersistState: importPersistState,
    resetWorld: resetWorld
};
