// Neoplasm: Living Infection + Apex - Living Vascular Creep (v1.13.0)
// Mature Cardius Hearts, Drop Husks, and frontier Caustic Cords gradually spread a pulsing
// fleshy vascular creep layer 3-5 tiles past the hive edge:
// - Neoplasm ground/leg units on friendly creep gain +24% speed, +12% reload & passive regen.
// - Enemy ground units on enemy creep are slowed (-28% speed), dragged & corroded by Bio-Rot.
// - Pyro/Cryo turrets (fire, slag, cyanogen, cryofluid, nitrogen) and Quarantine Pylons
//   scrub creep tiles clean and temporarily cauterize terrain against regrowth.

var config = require("na-config");
var colonyMod = require("na-colony");
var campaignMod = require("na-campaign");

var MAX_CREEP_TILES = 1400;

var creepByKey = {};     // packedXY -> { key, idx, cKey, cIdx, x, y, wx, wy, phase, teamId, team, strength, variant, rot }
var creepKeys = [];      // dense key array for O(1) swap-remove & batched maintenance
var creepChunks = {};    // 16x16 spatial chunkKey -> array of creep entries (fast camera-culled rendering)
var purgeRings = [];     // visual pyro/cryo scrub flashes
var cachedCreepUnitCons = null;

var PKT_CREEP_SYNC = "rm-creep-sync";
var spreadAccum = 0;
var maintAccum = 0;
var unitAccum = 0;
var netSyncAccum = 0;
var seedCursor = 0;
var maintCursor = 0;
var creepDirty = false;
var netHooked = false;

var liqCache = {
    ready: false,
    slag: null,
    cyanogen: null,
    cryofluid: null,
    nitrogen: null
};

var atlasCache = {
    ready: false,
    tile0: null,
    tile1: null
};

function packXY(x, y) {
    return ((x & 0xFFFF) << 16) | (y & 0xFFFF);
}

function safeLiq(name) {
    try { return Vars.content.liquid(name); } catch (e) { return null; }
}

function ensureCreepRefs() {
    if (!liqCache.ready) {
        liqCache.slag = safeLiq("slag");
        liqCache.cyanogen = safeLiq("cyanogen");
        liqCache.cryofluid = safeLiq("cryofluid");
        liqCache.nitrogen = safeLiq("nitrogen");
        liqCache.ready = true;
    }
    if (!atlasCache.ready && typeof Core !== "undefined" && Core.atlas) {
        try {
            var r0 = Core.atlas.find("restored-mind-neoplasm-creep-tile");
            var r1 = Core.atlas.find("restored-mind-neoplasm-creep-vein");
            if (r0 && r0.found && r0.found()) atlasCache.tile0 = r0;
            if (r1 && r1.found && r1.found()) atlasCache.tile1 = r1;
            atlasCache.ready = true;
        } catch (e) {}
    }
}

function isAntiCreepLiquid(liq) {
    if (!liq) return false;
    return liq === liqCache.slag || liq === liqCache.cyanogen ||
           liq === liqCache.cryofluid || liq === liqCache.nitrogen;
}

function isTilePurifiedByElement(tile) {
    if (!tile) return true;
    try {
        if (typeof Fires !== "undefined" && Fires.has && Fires.has(tile.x, tile.y)) return true;
        if (typeof Puddles !== "undefined" && Puddles.get) {
            var pud = Puddles.get(tile);
            if (pud && pud.amount > 1.2 && isAntiCreepLiquid(pud.liquid)) return true;
        }
        var fl = tile.floor();
        if (fl && isAntiCreepLiquid(fl.liquidDrop)) return true;
    } catch (e) {}
    return false;
}

function isCoveredByEnemyPylon(wx, wy, team, snap) {
    if (!snap || !snap.pylons || snap.pylons.length === 0) return false;
    var r2 = 132 * 132;
    for (var i = 0; i < snap.pylons.length; i++) {
        var py = snap.pylons[i];
        if (!py || !py.build || py.build.dead || py.team === team) continue;
        var dx = wx - py.x;
        var dy = wy - py.y;
        if (dx * dx + dy * dy <= r2) return true;
    }
    return false;
}

function canTileHoldCreep(tx, ty, team, snap) {
    if (tx < 2 || ty < 2 || tx >= Vars.world.width() - 2 || ty >= Vars.world.height() - 2) return false;
    if (colonyMod.isTileCauterized(tx, ty)) return false;
    var tile = Vars.world.tile(tx, ty);
    if (!tile) return false;
    try {
        // Skip cliff walls (non-building solids) and deep water/lava
        if (tile.solid() && tile.build == null) return false;
        var fl = tile.floor();
        if (!fl) return false;
        if (fl.isDeep && fl.isDeep()) return false;
        if (typeof fl.damageTaken === "number" && fl.damageTaken > 0) return false;
        if (isTilePurifiedByElement(tile)) return false;
        if (isCoveredByEnemyPylon(tx * Vars.tilesize, ty * Vars.tilesize, team, snap)) return false;
        return true;
    } catch (e) {
        return false;
    }
}

function packChunk(cx, cy) {
    return ((cx & 0xFFFF) << 16) | (cy & 0xFFFF);
}

function addOrBoostCreep(tx, ty, team) {
    var key = packXY(tx, ty);
    var cur = creepByKey[key];
    if (cur) {
        if (cur.team !== team) creepDirty = true;
        cur.team = team;
        cur.teamId = team.id;
        cur.strength = Math.min(1.0, cur.strength + 0.35);
        return true;
    }
    if (creepKeys.length >= MAX_CREEP_TILES) return false;
    var cKey = packChunk(tx >> 4, ty >> 4);
    var bucket = creepChunks[cKey];
    if (!bucket) {
        bucket = [];
        creepChunks[cKey] = bucket;
    }
    var ts = Vars.tilesize;
    var ent = {
        key: key,
        idx: creepKeys.length,
        cKey: cKey,
        cIdx: bucket.length,
        x: tx,
        y: ty,
        wx: tx * ts,
        wy: ty * ts,
        phase: tx * 0.45 + ty * 0.35,
        teamId: team.id,
        team: team,
        strength: 0.38,
        variant: ((tx * 7 + ty * 13) & 1),
        rot: (((tx * 3 + ty * 5) & 3) * 90)
    };
    creepByKey[key] = ent;
    creepKeys.push(key);
    bucket.push(ent);
    creepDirty = true;
    return true;
}

function removeCreepEnt(ent) {
    if (!ent) return false;
    delete creepByKey[ent.key];
    creepDirty = true;

    // O(1) swap-remove from dense key array
    var idx = ent.idx;
    var lastKey = creepKeys.pop();
    if (idx < creepKeys.length) {
        creepKeys[idx] = lastKey;
        var moved = creepByKey[lastKey];
        if (moved) moved.idx = idx;
    }

    // O(1) swap-remove from 16x16 spatial chunk bucket
    var bucket = creepChunks[ent.cKey];
    if (bucket) {
        var cIdx = ent.cIdx;
        var lastEnt = bucket.pop();
        if (cIdx < bucket.length) {
            bucket[cIdx] = lastEnt;
            if (lastEnt) lastEnt.cIdx = cIdx;
        }
        if (bucket.length === 0) {
            delete creepChunks[ent.cKey];
        }
    }
    return true;
}

function removeCreepAtIndex(idx) {
    var key = creepKeys[idx];
    var ent = creepByKey[key];
    if (ent) {
        removeCreepEnt(ent);
        return;
    }
    delete creepByKey[key];
    var last = creepKeys.pop();
    if (idx < creepKeys.length) {
        creepKeys[idx] = last;
        var moved = creepByKey[last];
        if (moved) moved.idx = idx;
    }
}

function removeCreepByKey(key) {
    var ent = creepByKey[key];
    if (!ent) return false;
    return removeCreepEnt(ent);
}

function getCreepAt(tx, ty) {
    return creepByKey[packXY(tx, ty)] || null;
}

function scrubCreepRadius(wx, wy, radiusPx, cleanerTeam, isCryo) {
    if (creepKeys.length === 0) return 0;
    var rTiles = Math.ceil(radiusPx / Vars.tilesize);
    var cx = Math.floor(wx / Vars.tilesize);
    var cy = Math.floor(wy / Vars.tilesize);
    var r2 = radiusPx * radiusPx;
    var removed = 0;

    for (var dx = -rTiles; dx <= rTiles; dx++) {
        for (var dy = -rTiles; dy <= rTiles; dy++) {
            var tx = cx + dx;
            var ty = cy + dy;
            var ent = creepByKey[packXY(tx, ty)];
            if (!ent) continue;
            if (cleanerTeam && ent.team === cleanerTeam) continue;
            var ddx = tx * Vars.tilesize - wx;
            var ddy = ty * Vars.tilesize - wy;
            if (ddx * ddx + ddy * ddy <= r2) {
                removeCreepByKey(ent.key);
                removed++;
            }
        }
    }

    if (removed > 0) {
        colonyMod.cauterizeTile(cx, cy, 210);
        if (purgeRings.length < 14) {
            purgeRings.push({
                x: wx,
                y: wy,
                radius: 8,
                maxRadius: Math.min(96, Math.max(28, radiusPx * 0.65)),
                alpha: 0.85,
                isCryo: !!isCryo
            });
        }
    }
    return removed;
}

function hasLiveCreepAnchorNear(tx, ty, team) {
    var refs = colonyMod.refs;
    for (var dx = -5; dx <= 5; dx += 2) {
        for (var dy = -5; dy <= 5; dy += 2) {
            if (dx * dx + dy * dy > 28) continue;
            var t = Vars.world.tile(tx + dx, ty + dy);
            if (!t || !t.build || t.build.dead || t.build.team !== team) continue;
            if (t.build.block === refs.heartBlock || t.build.block === refs.cordBlock || t.build.block === refs.dropHuskBlock) {
                return true;
            }
        }
    }
    // Check immediate tile & cardinal neighbors too for exact coverage
    var c0 = Vars.world.tile(tx, ty);
    if (c0 && c0.build && !c0.build.dead && c0.build.team === team && colonyMod.isNeoplasmOrgan(c0.build.block)) {
        return true;
    }
    return false;
}

// ==============================================================================
// 1. GRADUAL ORGANIC CREEP SPREAD (3-5 TILES PAST HEARTS, HUSKS & CORDS)
// ==============================================================================
function spreadVascularCreep(snap) {
    var maxTiles = campaignMod.getCampaignCreepCap();
    if (creepKeys.length >= maxTiles) return;

    var paceDiv = campaignMod.getCampaignPaceDivisor();
    var budget = Math.max(4, Math.round(14 / paceDiv));
    var placed = 0;

    for (var ti = 0; ti < snap.teamList.length && placed < budget; ti++) {
        var col = snap.teamList[ti];
        if (!col || col.hearts <= 0) continue;
        var team = col.team;
        var stg = col.stage || 1;
        // 4-stage Vascular Creep progression:
        // S1: subtle 2-tile ring around Hearts only (keeps early game clean)
        // S2: 3-tile Heart aura + 2-tile cord edges
        // S3: 4-tile Heart aura + 3-tile cord edges + Drop Husks
        // S4: full 5-tile Heart aura + 4-tile cord surge (+50% spread during Adrenal Surge)
        var heartReach = (stg >= 4) ? 5 : (stg === 3 ? 4 : (stg === 2 ? 3 : 2));
        var cordReach = (stg >= 4) ? 4 : (stg === 3 ? 3 : 2);
        var teamBudget = (stg >= 4 && col.adrenal) ? Math.round(budget * 1.5) : budget;

        for (var ci = 0; ci < col.components.length && placed < teamBudget; ci++) {
            var comp = col.components[ci];
            if (!comp) continue;

            // A. Spread around mature Cardius Hearts (2-5 tile radius by stage)
            var hearts = comp.hearts || [];
            var heartTries = (stg <= 1) ? 1 : 3;
            for (var h = 0; h < hearts.length && placed < teamBudget; h++) {
                var hb = hearts[h];
                if (!hb || hb.dead || !hb.tile) continue;
                for (var tries = 0; tries < heartTries && placed < teamBudget; tries++) {
                    var ang = Math.random() * Math.PI * 2.0;
                    var dist = 1.2 + Math.random() * heartReach;
                    var tx = Math.round(hb.tile.x + Math.cos(ang) * dist);
                    var ty = Math.round(hb.tile.y + Math.sin(ang) * dist);
                    if (canTileHoldCreep(tx, ty, team, snap)) {
                        if (addOrBoostCreep(tx, ty, team)) placed++;
                    }
                }
            }

            // Stage 1 stops at the subtle Heart aura — no cord-carpet creep sprawl in early game!
            if (stg < 2) continue;

            // B. Spread around Drop-Brood Husks (Stage 3+, 3-4 tile radius)
            if (stg >= 3) {
                var husks = comp.dropHusks || [];
                for (var hk = 0; hk < husks.length && placed < teamBudget; hk++) {
                    var hkb = husks[hk];
                    if (!hkb || hkb.dead || !hkb.tile) continue;
                    var angH = Math.random() * Math.PI * 2.0;
                    var distH = 1.0 + Math.random() * 3.5;
                    var htx = Math.round(hkb.tile.x + Math.cos(angH) * distH);
                    var hty = Math.round(hkb.tile.y + Math.sin(angH) * distH);
                    if (canTileHoldCreep(htx, hty, team, snap)) {
                        if (addOrBoostCreep(htx, hty, team)) placed++;
                    }
                }
            }

            // C. Spread 2-4 tiles past frontier Caustic Cords (Stage 2+)
            var cords = comp.cords || [];
            if (cords.length > 0) {
                var sampleCount = Math.min(cords.length, stg >= 3 ? 10 : 6);
                for (var s = 0; s < sampleCount && placed < teamBudget; s++) {
                    var cIdx = (seedCursor + s * 7) % cords.length;
                    var cd = cords[cIdx];
                    if (!cd || !cd.build || cd.build.dead) continue;
                    var angC = Math.random() * Math.PI * 2.0;
                    var distC = 1.0 + Math.random() * cordReach;
                    var ctx = Math.round(cd.x + Math.cos(angC) * distC);
                    var cty = Math.round(cd.y + Math.sin(angC) * distC);
                    if (canTileHoldCreep(ctx, cty, team, snap)) {
                        if (addOrBoostCreep(ctx, cty, team)) placed++;
                    }
                }
            }
        }
    }
    seedCursor = (seedCursor + 11) % 997;
}

// ==============================================================================
// 2. CREEP MATURATION, PYRO/CRYO PURIFICATION & SOURCE-LOSS WITHERING
// ==============================================================================
function maintainAndPurifyCreep(snap) {
    var total = creepKeys.length;
    if (total === 0) return;

    var batch = Math.min(total, 95);
    var checked = 0;
    while (checked < batch && creepKeys.length > 0) {
        if (maintCursor >= creepKeys.length) maintCursor = 0;
        var key = creepKeys[maintCursor];
        var ent = creepByKey[key];
        checked++;

        if (!ent) {
            removeCreepAtIndex(maintCursor);
            continue;
        }

        var tile = Vars.world.tile(ent.x, ent.y);
        if (!tile) {
            removeCreepAtIndex(maintCursor);
            continue;
        }

        // 1. Pyro/Cryo turret purification -> scrub a 2-tile patch clean!
        if (isTilePurifiedByElement(tile) || colonyMod.isTileCauterized(ent.x, ent.y)) {
            var isCryo = false;
            try {
                var pd = (typeof Puddles !== "undefined" && Puddles.get) ? Puddles.get(tile) : null;
                if (pd && (pd.liquid === liqCache.cryofluid || pd.liquid === liqCache.nitrogen)) isCryo = true;
            } catch (eC) {}
            scrubCreepRadius(ent.x * Vars.tilesize, ent.y * Vars.tilesize, 18, null, isCryo);
            continue;
        }

        // 2. Quarantine Pylon purification
        if (isCoveredByEnemyPylon(ent.x * Vars.tilesize, ent.y * Vars.tilesize, ent.team, snap)) {
            removeCreepAtIndex(maintCursor);
            continue;
        }

        // 3. Anchor check: if all nearby Hearts/Cords were destroyed, creep withers away!
        if (!hasLiveCreepAnchorNear(ent.x, ent.y, ent.team)) {
            ent.strength -= 0.28;
            if (ent.strength <= 0.08) {
                removeCreepAtIndex(maintCursor);
                continue;
            }
        } else if (ent.strength < 1.0) {
            ent.strength = Math.min(1.0, ent.strength + 0.14);
        }

        maintCursor++;
    }
}

// ==============================================================================
// 3. UNIT BUFFS & ENEMY CORROSION ON LIVING VASCULAR CREEP
// ==============================================================================
function getCreepUnitCons() {
    if (cachedCreepUnitCons) return cachedCreepUnitCons;
    cachedCreepUnitCons = cons(function(u) {
        if (!u || u.dead || !u.type || !u.team) return;
        // Vascular creep affects grounded / leg units only (not flyers)
        if (u.type.flying) return;

        var tx = Math.floor(u.x / Vars.tilesize);
        var ty = Math.floor(u.y / Vars.tilesize);
        var c = creepByKey[packXY(tx, ty)];
        if (!c || c.strength < 0.30) return;

        var refs = colonyMod.refs;
        var surgeSt = refs.creepSurgeStatus;
        var mireSt = refs.creepMireStatus;
        var rotSt = refs.rotStatus;

        if (u.team === c.team) {
            // Friendly Neoplasm ground unit on creep -> Speed + Reload + Passive Regen!
            if (surgeSt && u.apply) {
                try { u.apply(surgeSt, 85); } catch (eS) {}
            }
            var healAmt = Math.max(3, Math.min(18, (u.maxHealth || 200) * 0.014));
            if (u.health < u.maxHealth) u.heal(healAmt);
        } else {
            // Respect creep-mire immunity (e.g. Cleanser Tank & Ashgate Purifier!)
            var mireImmune = false;
            try {
                if (mireSt && typeof u.isImmune === "function" && u.isImmune(mireSt)) mireImmune = true;
            } catch (eIm) {}
            if (mireImmune) return;

            // Enemy ground unit on creep -> Slowed, dragged, and corroded!
            if (mireSt && u.apply) {
                try { u.apply(mireSt, 85); } catch (eM) {}
            }
            if (rotSt && u.apply) {
                try { u.apply(rotSt, 95); } catch (eR) {}
            }
            u.damage(4.0);
        }
    });
    return cachedCreepUnitCons;
}

function applyCreepUnitEffects() {
    if (creepKeys.length === 0 || !Groups || !Groups.unit) return;
    try {
        Groups.unit.each(getCreepUnitCons());
    } catch (eU) {}
}

function encodeCreepItem(ent) {
    var sDec = Math.max(1, Math.min(10, Math.round((ent.strength || 0.4) * 10)));
    return (ent.x | 0) + "," + (ent.y | 0) + "," + (ent.teamId | 0) + "," + sDec;
}

function sendCreepChunks(conOrNull) {
    if (!(Vars.net && Vars.net.server())) return;
    if (typeof Call === "undefined" || typeof Call.clientPacketReliable !== "function") return;
    var total = creepKeys.length;
    if (total === 0) {
        try {
            if (conOrNull) Call.clientPacketReliable(conOrNull, PKT_CREEP_SYNC, "R|");
            else Call.clientPacketReliable(PKT_CREEP_SYNC, "R|");
        } catch (e0) {}
        return;
    }
    var batchSize = 350;
    var offset = 0;
    var chunkIdx = 0;
    while (offset < total) {
        var parts = [];
        var end = Math.min(total, offset + batchSize);
        for (var i = offset; i < end; i++) {
            var ent = creepByKey[creepKeys[i]];
            if (ent) parts.push(encodeCreepItem(ent));
        }
        var pkt = (chunkIdx === 0 ? "R|" : "A|") + parts.join(";");
        try {
            if (conOrNull) Call.clientPacketReliable(conOrNull, PKT_CREEP_SYNC, pkt);
            else Call.clientPacketReliable(PKT_CREEP_SYNC, pkt);
        } catch (e1) {}
        offset = end;
        chunkIdx++;
    }
}

function applyCreepNetPacket(payload) {
    if (!(Vars.net && Vars.net.client()) || !payload) return;
    var raw = String(payload);
    var bar = raw.indexOf("|");
    if (bar < 0) return;
    var mode = raw.substring(0, bar);
    var body = raw.substring(bar + 1);
    if (mode === "R") {
        creepByKey = {};
        creepKeys = [];
        creepChunks = {};
    }
    if (body.length === 0) return;
    var items = body.split(";");
    for (var i = 0; i < items.length; i++) {
        var f = items[i].split(",");
        if (f.length < 4) continue;
        var tx = parseInt(f[0], 10);
        var ty = parseInt(f[1], 10);
        var tid = parseInt(f[2], 10);
        var sDec = parseInt(f[3], 10);
        if (isNaN(tx) || isNaN(ty) || isNaN(tid)) continue;
        var tm = null;
        try {
            if (typeof Team !== "undefined" && Team.get) tm = Team.get(tid);
        } catch (eT) {}
        if (!tm) continue;
        if (addOrBoostCreep(tx, ty, tm)) {
            var ent = creepByKey[packXY(tx, ty)];
            if (ent && !isNaN(sDec)) {
                ent.strength = Math.max(0.1, Math.min(1.0, sDec / 10.0));
            }
        }
    }
    creepDirty = false;
}

function exportPersistState() {
    var out = [];
    var total = Math.min(MAX_CREEP_TILES, creepKeys.length);
    for (var i = 0; i < total; i++) {
        var ent = creepByKey[creepKeys[i]];
        if (!ent) continue;
        var sDec = Math.max(1, Math.min(10, Math.round((ent.strength || 0.4) * 10)));
        out.push(ent.x | 0, ent.y | 0, ent.teamId | 0, sDec);
    }
    return out;
}

function importPersistState(arr) {
    creepByKey = {};
    creepKeys = [];
    creepChunks = {};
    if (!arr || typeof arr.length !== "number") return;
    for (var i = 0; i + 3 < arr.length && creepKeys.length < MAX_CREEP_TILES; i += 4) {
        var tx = arr[i] | 0;
        var ty = arr[i + 1] | 0;
        var tid = arr[i + 2] | 0;
        var sDec = arr[i + 3] | 0;
        var tm = null;
        try {
            if (typeof Team !== "undefined" && Team.get) tm = Team.get(tid);
        } catch (eT) {}
        if (!tm) continue;
        if (addOrBoostCreep(tx, ty, tm)) {
            var ent = creepByKey[packXY(tx, ty)];
            if (ent) {
                ent.strength = Math.max(0.1, Math.min(1.0, (sDec > 0 ? sDec : 4) / 10.0));
            }
        }
    }
    creepDirty = true;
}

function initCreep() {
    ensureCreepRefs();
    if (netHooked) return;
    netHooked = true;
    try {
        if (typeof Vars !== "undefined" && Vars.netClient && typeof Vars.netClient.addPacketHandler === "function") {
            Vars.netClient.addPacketHandler(PKT_CREEP_SYNC, cons(function(payload) {
                applyCreepNetPacket(payload);
            }));
        }
    } catch (eNet) {}
    try {
        if (typeof PlayerJoin !== "undefined") {
            Events.on(PlayerJoin, cons(function(e) {
                if (Vars.net && Vars.net.server() && e && e.player && e.player.con) {
                    sendCreepChunks(e.player.con);
                }
            }));
        }
    } catch (eJoin) {}
}

function updateCreep() {
    if (!Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;

    var dt = Time.delta / 60.0;
    for (var i = purgeRings.length - 1; i >= 0; i--) {
        var r = purgeRings[i];
        r.radius += dt * 130;
        r.alpha = Math.max(0, 1.0 - (r.radius / r.maxRadius));
        if (r.radius >= r.maxRadius) purgeRings.splice(i, 1);
    }

    if (Vars.net && Vars.net.client()) return;
    if (!config.creepEnabled()) return;

    ensureCreepRefs();

    var snap = colonyMod.getSnapshot();
    if (!snap) return;

    spreadAccum += dt;
    maintAccum += dt;
    unitAccum += dt;
    netSyncAccum += dt;

    var creepCadence = 1.05 * campaignMod.getCampaignPaceDivisor();
    if (spreadAccum >= creepCadence) {
        spreadAccum = 0;
        if (!campaignMod.isInCampaignGrace() && snap.teamList.length > 0) spreadVascularCreep(snap);
    }

    if (maintAccum >= 0.85) {
        maintAccum = 0;
        maintainAndPurifyCreep(snap);
    }

    if (unitAccum >= 0.50) {
        unitAccum = 0;
        applyCreepUnitEffects();
    }

    if (netSyncAccum >= 2.0) {
        netSyncAccum = 0;
        if (Vars.net && Vars.net.server() && creepDirty) {
            creepDirty = false;
            sendCreepChunks(null);
        }
    }
}

function drawCreepEffects() {
    if (!Vars.state.isPlaying() || !config.creepEnabled()) return;
    if (creepKeys.length === 0 && purgeRings.length === 0) return;

    ensureCreepRefs();

    try {
        var cam = Core.camera;
        if (!cam) return;
        var ts = Vars.tilesize;
        var halfW = cam.width * 0.5 + 32;
        var halfH = cam.height * 0.5 + 32;
        var minTX = Math.floor((cam.position.x - halfW) / ts);
        var maxTX = Math.ceil((cam.position.x + halfW) / ts);
        var minTY = Math.floor((cam.position.y - halfH) / ts);
        var maxTY = Math.ceil((cam.position.y + halfH) / ts);

        var t = Time.time;
        var r0 = atlasCache.tile0;
        var r1 = atlasCache.tile1 || r0;

        if (creepKeys.length > 0) {
            // Spatial 16x16 chunk culling: ONLY visit chunks inside the camera viewport!
            Draw.z(Layer.decal);
            if (r0) Draw.color();
            else Draw.color(Pal.neoplasm2);

            var tPhase = t * 0.085;
            var minCX = minTX >> 4;
            var maxCX = maxTX >> 4;
            var minCY = minTY >> 4;
            var maxCY = maxTY >> 4;

            for (var cy = minCY; cy <= maxCY; cy++) {
                for (var cx = minCX; cx <= maxCX; cx++) {
                    var bucket = creepChunks[packChunk(cx, cy)];
                    if (!bucket || bucket.length === 0) continue;
                    for (var i = 0; i < bucket.length; i++) {
                        var c = bucket[i];
                        if (c.x < minTX || c.x > maxTX || c.y < minTY || c.y > maxTY) continue;

                        var pulse = Math.sin(tPhase + c.phase);
                        var alpha = (0.58 + 0.14 * pulse) * c.strength;

                        if (r0) {
                            var sz = (10.4 + 0.7 * pulse) * (0.72 + 0.28 * c.strength);
                            Draw.alpha(alpha);
                            Draw.rect(c.variant === 0 ? r0 : r1, c.wx, c.wy, sz, sz, c.rot);
                        } else {
                            Draw.alpha(alpha * 0.65);
                            Fill.circle(c.wx, c.wy, 4.8 * c.strength);
                        }
                    }
                }
            }
        }

        if (purgeRings.length > 0) {
            Draw.z(Layer.effect + 0.3);
            var camX = cam.position.x;
            var camY = cam.position.y;
            for (var j = 0; j < purgeRings.length; j++) {
                var pr = purgeRings[j];
                if (Math.abs(pr.x - camX) > halfW + pr.radius || Math.abs(pr.y - camY) > halfH + pr.radius) continue;
                Draw.color(pr.isCryo ? Pal.lancerLaser : (Pal.lightFlame || Pal.accent));
                Draw.alpha(pr.alpha * 0.85);
                Lines.stroke(2.0 * pr.alpha + 0.5);
                Lines.circle(pr.x, pr.y, pr.radius);
            }
        }

        Lines.stroke(1);
        Draw.reset();
    } catch (e) {}
}


function sampleCreepPoints(maxCount, excludeTeam) {
    var out = [];
    var len = creepKeys.length;
    if (len === 0) return out;
    var step = Math.max(1, Math.floor(len / Math.max(1, maxCount || 24)));
    for (var i = 0; i < len && out.length < (maxCount || 24); i += step) {
        var ent = creepByKey[creepKeys[i]];
        if (!ent || !ent.team) continue;
        if (excludeTeam && ent.team === excludeTeam) continue;
        out.push(ent);
    }
    return out;
}

function resetWorld() {
    creepByKey = {};
    creepKeys = [];
    creepChunks = {};
    purgeRings = [];
    spreadAccum = 0;
    maintAccum = 0;
    unitAccum = 0;
    netSyncAccum = 0;
    creepDirty = false;
    seedCursor = 0;
    maintCursor = 0;
}

module.exports = {
    initCreep: initCreep,
    updateCreep: updateCreep,
    drawCreepEffects: drawCreepEffects,
    getCreepAt: getCreepAt,
    scrubCreepRadius: scrubCreepRadius,
    sampleCreepPoints: sampleCreepPoints,
    exportPersistState: exportPersistState,
    importPersistState: importPersistState,
    resetWorld: resetWorld
};
