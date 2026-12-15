// Neoplasm: Living Infection + Apex - Subterranean Rifts, Bio-Support & Antigen Countermeasures (v2.5.0)
// 1. Burrow Maw Subterranean Tunnels: Stage 3+ organ telegraphs a 5.5s seismic tremor behind enemy walls,
//    then erupts a 28s Rift Exit that spawns a Subterranean Lurker + 2 Larvae and pulls up to 4 ground
//    broods from home base through the tunnel. Quarantine Pylons collapse rifts early!
// 2. Subterranean Lurker Ambush Burrowing: submerges while far from enemies (fast dust trail & 30% dmg resist),
//    then erupts with a Neoplasm acid shockwave when closing in!
// 3. Brood Weaver Symbiosis: projects healing tendrils to wounded bio-units & accelerates Larva pupation 2x.
// 4. Siphon Maw Vampiric Pulse: leeches health from hemato-drained enemies to heal nearby Neoplasm organs.
// 5. Antigen Synthesizer (Player Countermeasure): every 45s fires a Mutagen-Purge Pulse that strips 1
//    Evolution Tier & -28 pressure from the nearest enemy Neoplasm colony and inflicts antigen-purged!
// Strictly ES5 / Rhino / Mindustry 160.7+ / Android 14+ safe (zero per-tick proxy allocations).

var config = require("na-config");
var colonyMod = require("na-colony");
var evoMod = require("na-evolution");
var creepMod = require("na-creep");
var larvaeMod = require("na-larvae");
var audioMod = require("na-audio");
var campaignMod = require("na-campaign");

var PKT_RIFT_SYNC = "rm-rift-sync";
var TREMOR_DURATION_SEC = 5.5;
var RIFT_DURATION_SEC = 28.0;
var RIFT_COOLDOWN_SEC = 105.0;
var ANTIGEN_COOLDOWN_SEC = 45.0;

var logicAccum = 0;
var stealthAccum = 0;
var riftSyncAccum = 0;
var hadRiftSync = false;
var riftNetInit = false;
var lastAntigenPurgeInfo = { text: "", expireAt: 0 };
var activeRifts = [];          // [{ team, maw, mx, my, x, y, state, timer, nextPull, pulled }]
var riftCooldownByTeam = {};   // tid -> sec remaining
var antigenChargeById = {};    // bid -> 0..ANTIGEN_COOLDOWN_SEC
var lurkerBurrowById = {};     // uid -> { submerged, lastHp, lastDustAt }
var weaverTethers = [];        // [{ x1, y1, x2, y2, alpha }]
var visualRings = [];          // [{ x, y, radius, maxRadius, alpha, colorKind }]
var visualBeams = [];          // [{ x1, y1, x2, y2, alpha, colorKind }]
var tmpVec = null;

function ensureVec() {
    if (!tmpVec) tmpVec = new Vec2();
    return tmpVec;
}

function isValidEntity(e) {
    if (!e || e.dead) return false;
    try {
        if (typeof e.isValid === "function" && !e.isValid()) return false;
    } catch (eV) {}
    return true;
}

function showRiftAlert(msg) {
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

function isTileOpenGround(tx, ty) {
    if (!Vars.world) return false;
    if (tx < 4 || ty < 4 || tx >= Vars.world.width() - 4 || ty >= Vars.world.height() - 4) return false;
    var t = Vars.world.tile(tx, ty);
    if (!t || t.solid() || t.build != null) return false;
    var fl = t.floor();
    if (fl && ((fl.isDeep && fl.isDeep()) || (typeof fl.damageTaken === "number" && fl.damageTaken > 0))) return false;
    return true;
}

function isNearEnemyPylon(wx, wy, team, snap, radPx) {
    if (!snap || !snap.pylons || snap.pylons.length === 0) return false;
    var r2 = radPx * radPx;
    for (var i = 0; i < snap.pylons.length; i++) {
        var py = snap.pylons[i];
        if (!py || !py.build || py.build.dead || py.team === team) continue;
        var dx = wx - py.x;
        var dy = wy - py.y;
        if (dx * dx + dy * dy <= r2) return true;
    }
    return false;
}

function depositNeoPuddle(wx, wy, amt) {
    if (typeof Puddles === "undefined" || !Puddles.deposit) return;
    try {
        var liq = Vars.content.liquid("neoplasm");
        var t = Vars.world.tileWorld(wx, wy);
        if (liq && t && !t.solid()) Puddles.deposit(t, liq, amt);
    } catch (eP) {}
}

// ==============================================================================
// 1. BURROW MAW SUBTERRANEAN RIFT SYSTEM
// ==============================================================================
function pickBurrowExitSpot(col, maw, snap) {
    var team = col.team;
    var candidates = [];
    var inds = snap.enemyIndustry || [];
    var turs = snap.enemyTurrets || [];
    var ts = Vars.tilesize;

    for (var i = 0; i < inds.length && candidates.length < 18; i++) {
        var b = inds[i];
        if (!isValidEntity(b) || b.team === team) continue;
        if (isNearEnemyPylon(b.x, b.y, team, snap, 140)) continue;
        candidates.push({ x: b.x, y: b.y });
    }
    for (var j = 0; j < turs.length && candidates.length < 28; j++) {
        var et = turs[j];
        if (!et || !isValidEntity(et.build) || et.team === team) continue;
        if (isNearEnemyPylon(et.x, et.y, team, snap, 140)) continue;
        candidates.push({ x: et.x, y: et.y });
    }

    if (candidates.length === 0) return null;
    for (var tries = 0; tries < 8; tries++) {
        var pick = candidates[Math.floor(Math.random() * candidates.length)];
        for (var a = 0; a < 8; a++) {
            var ang = Math.random() * Math.PI * 2.0;
            var dist = 56 + Math.random() * 68;
            var wx = pick.x + Math.cos(ang) * dist;
            var wy = pick.y + Math.sin(ang) * dist;
            var tx = Math.floor(wx / ts);
            var ty = Math.floor(wy / ts);
            if (!isTileOpenGround(tx, ty)) continue;
            if (isNearEnemyPylon(wx, wy, team, snap, 136)) continue;
            // Must be at least 18 tiles from the source Burrow Maw
            var mdx = wx - maw.x;
            var mdy = wy - maw.y;
            if (mdx * mdx + mdy * mdy < (18 * ts) * (18 * ts)) continue;
            return { x: tx * ts + 4, y: ty * ts + 4 };
        }
    }
    return null;
}

function updateBurrowRifts(snap, dtSec) {
    var refs = colonyMod.refs;
    var teams = snap.teamList || [];
    var secProf = campaignMod.isCampaignPacingActive() ? campaignMod.getSectorProfile() : null;
    var allowNewRifts = (!secProf || secProf.allowRifts !== false);

    // 1. Trigger new subterranean rifts from active Stage 3+ Burrow Maws
    for (var ti = 0; ti < teams.length; ti++) {
        var col = teams[ti];
        if (!allowNewRifts || !col || col.hearts <= 0 || col.stage < 3 || !col.autoExpand) continue;
        var main = col.components && col.components[0];
        if (!main || !main.burrowMaws || main.burrowMaws.length === 0) continue;

        var tid = String(col.team.id);
        if (riftCooldownByTeam[tid] === undefined) riftCooldownByTeam[tid] = 28.0;
        var hasRiftSov = !!(col.apexUnits && (col.apexUnits.rift || 0) > 0);
        riftCooldownByTeam[tid] = Math.max(0, riftCooldownByTeam[tid] - dtSec * (hasRiftSov ? 1.22 : 1.0));
        if (riftCooldownByTeam[tid] > 0 || activeRifts.length >= 4) continue;

        var hasTeamRift = false;
        for (var ar = 0; ar < activeRifts.length; ar++) {
            if (activeRifts[ar].team === col.team) { hasTeamRift = true; break; }
        }
        if (hasTeamRift) continue;

        var maw = main.burrowMaws[Math.floor(Math.random() * main.burrowMaws.length)];
        if (!isValidEntity(maw)) continue;
        var exitPt = pickBurrowExitSpot(col, maw, snap);
        if (!exitPt) {
            riftCooldownByTeam[tid] = 25.0;
            continue;
        }

        activeRifts.push({
            team: col.team,
            maw: maw,
            mx: maw.x,
            my: maw.y,
            x: exitPt.x,
            y: exitPt.y,
            state: "tremor",
            timer: TREMOR_DURATION_SEC,
            nextPull: 3.5,
            pulled: 0
        });
        riftCooldownByTeam[tid] = hasRiftSov ? (RIFT_COOLDOWN_SEC * 0.82) : RIFT_COOLDOWN_SEC;

        var txW = Math.round(exitPt.x / Vars.tilesize);
        var tyW = Math.round(exitPt.y / Vars.tilesize);
        showRiftAlert("[#cd6240]SEISMIC TREMOR![] Subterranean Neoplasm Burrow breaching at (" + txW + ", " + tyW + ")!");
        audioMod.playDropSiren(exitPt.x, exitPt.y);
        if (visualRings.length < 20) {
            visualRings.push({ x: exitPt.x, y: exitPt.y, radius: 10, maxRadius: 96, alpha: 0.95, colorKind: "rift" });
        }
    }

    // 2. Tick active Tremors & Open Rifts
    for (var i = activeRifts.length - 1; i >= 0; i--) {
        var r = activeRifts[i];
        if (!isValidEntity(r.maw)) {
            activeRifts.splice(i, 1);
            continue;
        }

        // Counterplay: Active Quarantine Pylon collapses subterranean rift immediately!
        if (isNearEnemyPylon(r.x, r.y, r.team, snap, 136)) {
            if (visualRings.length < 20) {
                visualRings.push({ x: r.x, y: r.y, radius: 10, maxRadius: 84, alpha: 0.95, colorKind: "cyan" });
            }
            showRiftAlert("[#7be3ff]Quarantine Pylon collapsed a Neoplasm Burrow Rift![]");
            activeRifts.splice(i, 1);
            continue;
        }

        r.timer -= dtSec;
        if (r.state === "tremor") {
            if (r.timer <= 0) {
                // ERUPT!
                r.state = "open";
                r.timer = RIFT_DURATION_SEC;
                try {
                    if (typeof Damage !== "undefined" && Damage.damage) {
                        Damage.damage(r.team, r.x, r.y, 44, 85);
                    }
                } catch (eDmg) {}
                depositNeoPuddle(r.x, r.y, 55);
                if (visualRings.length < 20) {
                    visualRings.push({ x: r.x, y: r.y, radius: 8, maxRadius: 108, alpha: 1.0, colorKind: "rift" });
                }

                // Spawn 1 Subterranean Lurker + 2 Larvae (respecting caps)
                var colR = snap.teams ? snap.teams[String(r.team.id)] : null;
                if (refs.lurkerUnit) {
                    try {
                        var curL = r.team.data().countType(refs.lurkerUnit);
                        if (curL < 6) {
                            var lu = refs.lurkerUnit.spawn(r.team, r.x, r.y);
                            if (lu) colonyMod.registerSpawnedBioUnit(lu);
                        }
                    } catch (eSpL) {}
                }
                if (typeof larvaeMod.spawnLarvaAt === "function") {
                    larvaeMod.spawnLarvaAt(r.team, r.x, r.y, colR);
                    larvaeMod.spawnLarvaAt(r.team, r.x, r.y, colR);
                }
            }
        } else {
            // Pull up to 4 ground bio-units from near the home Burrow Maw through the tunnel!
            r.nextPull -= dtSec;
            if (r.nextPull <= 0 && r.pulled < 4) {
                r.nextPull = 4.5;
                var bUnits = snap.bioUnits || [];
                for (var bui = 0; bui < bUnits.length; bui++) {
                    var bu = bUnits[bui];
                    if (!isValidEntity(bu) || bu.team !== r.team || !bu.type || bu.type.flying) continue;
                    if (bu.type === refs.larvaUnit || bu.type === refs.leviathanUnit || bu.type === refs.behemothUnit || bu.type === refs.palliumUnit) continue;
                    var dxM = bu.x - r.mx;
                    var dyM = bu.y - r.my;
                    if (dxM * dxM + dyM * dyM <= 185 * 185) {
                        try {
                            var ox = (Math.random() - 0.5) * 24;
                            var oy = (Math.random() - 0.5) * 24;
                            bu.set(r.x + ox, r.y + oy);
                            if (refs.frenzyStatus && bu.apply) bu.apply(refs.frenzyStatus, 240);
                            r.pulled++;
                            if (visualRings.length < 20) {
                                visualRings.push({ x: r.x, y: r.y, radius: 6, maxRadius: 42, alpha: 0.9, colorKind: "rift" });
                            }
                            break;
                        } catch (eTp) {}
                    }
                }
            }
            if (r.timer <= 0) {
                activeRifts.splice(i, 1);
            }
        }
    }
}

// ==============================================================================
// 2. SUBTERRANEAN LURKER AMBUSH BURROWING
// ==============================================================================
var cachedAliveBoolf = null;
function getAliveBoolf() {
    if (!cachedAliveBoolf) cachedAliveBoolf = boolf(function(o) { return o && !o.dead; });
    return cachedAliveBoolf;
}

function updateSubterraneanLurkers(snap, dtSec) {
    var refs = colonyMod.refs;
    if (!refs.lurkerUnit || !snap || !snap.bioUnits) return;

    var units = snap.bioUnits;
    var seen = {};
    var now = Time.time;

    for (var i = 0; i < units.length; i++) {
        var u = units[i];
        if (!isValidEntity(u) || u.type !== refs.lurkerUnit) continue;
        var uid = u.id;
        seen[uid] = true;

        var lst = lurkerBurrowById[uid];
        if (!lst) {
            lst = { submerged: false, lastHp: u.health, lastDustAt: 0 };
            lurkerBurrowById[uid] = lst;
        }

        var enemyClose = false;
        try {
            if (typeof Units !== "undefined" && typeof Units.closestEnemy === "function") {
                if (Units.closestEnemy(u.team, u.x, u.y, 118, getAliveBoolf())) enemyClose = true;
            }
            if (!enemyClose && typeof Units !== "undefined" && typeof Units.closestTarget === "function") {
                if (Units.closestTarget(u.team, u.x, u.y, 110)) enemyClose = true;
            }
        } catch (eEn) {}

        var nearPylon = isNearEnemyPylon(u.x, u.y, u.team, snap, 132);
        var wantSubmerge = (!enemyClose && !nearPylon && (u.health > u.maxHealth * 0.25));

        if (wantSubmerge) {
            if (!lst.submerged) {
                lst.submerged = true;
                if (visualRings.length < 20) {
                    visualRings.push({ x: u.x, y: u.y, radius: 5, maxRadius: 28, alpha: 0.75, colorKind: "dust" });
                }
            }
            // Submerged speed surge + 30% partial damage mitigation
            if (refs.frenzyStatus && u.apply) {
                try { u.apply(refs.frenzyStatus, 65); } catch (eFr) {}
            }
            if (lst.lastHp > u.health) {
                var dmgTaken = lst.lastHp - u.health;
                if (dmgTaken > 2 && dmgTaken < u.maxHealth * 0.5) {
                    u.heal(dmgTaken * 0.30);
                }
            }
            if (now - lst.lastDustAt > 36 && visualRings.length < 20) {
                lst.lastDustAt = now;
                visualRings.push({ x: u.x, y: u.y, radius: 4, maxRadius: 20, alpha: 0.55, colorKind: "dust" });
            }
        } else if (lst.submerged) {
            // AMBUSH ERUPTION!
            lst.submerged = false;
            try {
                if (typeof Damage !== "undefined" && Damage.damage) {
                    Damage.damage(u.team, u.x, u.y, 40, 75);
                }
            } catch (eEr) {}
            depositNeoPuddle(u.x, u.y, 32);
            if (visualRings.length < 20) {
                visualRings.push({ x: u.x, y: u.y, radius: 6, maxRadius: 46, alpha: 0.95, colorKind: "rift" });
            }
        }
        lst.lastHp = u.health;
    }

    for (var k in lurkerBurrowById) {
        if (!Object.prototype.hasOwnProperty.call(lurkerBurrowById, k)) continue;
        if (!seen[k]) delete lurkerBurrowById[k];
    }
}

// ==============================================================================
// 3. BROOD WEAVER SYMBIOSIS (HEALING TENDRILS + 2X LARVA PUPATION BOOST)
// ==============================================================================
function updateBroodWeavers(snap, dtSec) {
    var refs = colonyMod.refs;
    if (!refs.weaverUnit || !snap || !snap.bioUnits) return;

    var units = snap.bioUnits;
    var weavers = [];
    for (var i = 0; i < units.length; i++) {
        if (isValidEntity(units[i]) && units[i].type === refs.weaverUnit) weavers.push(units[i]);
    }
    if (weavers.length === 0) return;

    var healR2 = 132 * 132;
    for (var wi = 0; wi < weavers.length; wi++) {
        var w = weavers[wi];
        var healed = 0;
        for (var j = 0; j < units.length && healed < 3; j++) {
            var ally = units[j];
            if (!isValidEntity(ally) || ally === w || ally.team !== w.team) continue;
            var dx = ally.x - w.x;
            var dy = ally.y - w.y;
            if (dx * dx + dy * dy > healR2) continue;

            if (ally.health < ally.maxHealth * 0.96) {
                var amt = Math.min(95, (ally.maxHealth || 200) * 0.055 * dtSec);
                ally.heal(amt);
                healed++;
                if (weaverTethers.length < 18) {
                    weaverTethers.push({ x1: w.x, y1: w.y, x2: ally.x, y2: ally.y, alpha: 0.85 });
                }
            }
            if (refs.larvaUnit && ally.type === refs.larvaUnit && typeof larvaeMod.boostLarvaNear === "function") {
                larvaeMod.boostLarvaNear(ally.id, dtSec * 1.15);
            }
        }
    }
}

// ==============================================================================
// 4. SIPHON MAW VAMPIRIC ORGAN REGEN
// ==============================================================================
function updateSiphonMaws(snap, dtSec) {
    var refs = colonyMod.refs;
    if (!refs.siphonMawBlock || !snap || !snap.teamList) return;

    for (var ti = 0; ti < snap.teamList.length; ti++) {
        var col = snap.teamList[ti];
        if (!col || !col.components || !col.components[0]) continue;
        var main = col.components[0];
        var maws = main.siphonMaws || [];
        if (maws.length === 0) continue;

        var walls = main.chitinBastions || [];
        var cars = main.carapaces || [];
        for (var mi = 0; mi < maws.length; mi++) {
            var sm = maws[mi];
            if (!isValidEntity(sm)) continue;
            var nearEn = null;
            try {
                if (typeof Units !== "undefined" && typeof Units.closestEnemy === "function") {
                    nearEn = Units.closestEnemy(sm.team, sm.x, sm.y, 225, getAliveBoolf());
                }
            } catch (eSm) {}
            if (!nearEn) continue;

            // Siphon vitality from engaged enemies to mend nearby walls & self!
            if (sm.health < sm.maxHealth) sm.heal(Math.min(55, 22 * dtSec));
            for (var w = 0; w < walls.length; w++) {
                var wb = walls[w];
                if (!isValidEntity(wb) || wb.health >= wb.maxHealth) continue;
                var dx = wb.x - sm.x;
                var dy = wb.y - sm.y;
                if (dx * dx + dy * dy <= 112 * 112) {
                    wb.heal(Math.min(70, 32 * dtSec));
                    break;
                }
            }
            for (var c = 0; c < cars.length; c++) {
                var cb = cars[c];
                if (!isValidEntity(cb) || cb.health >= cb.maxHealth) continue;
                var cdx = cb.x - sm.x;
                var cdy = cb.y - sm.y;
                if (cdx * cdx + cdy * cdy <= 112 * 112) {
                    cb.heal(Math.min(45, 24 * dtSec));
                    break;
                }
            }
        }
    }
}

// ==============================================================================
// 5. ANTIGEN SYNTHESIZER (ACTIVE PLAYER EVOLUTION-PURGE COUNTERMEASURE!)
// ==============================================================================
function updateAntigenLabs(snap, dtSec) {
    var labs = snap.antigenLabs || [];
    if (labs.length === 0) return;

    var seen = {};
    var refs = colonyMod.refs;
    var oxide = refs.oxideItem;

    for (var i = 0; i < labs.length; i++) {
        var lb = labs[i];
        if (!isValidEntity(lb)) continue;
        if (lb.efficiency !== undefined && lb.efficiency < 0.25) continue;

        var bid = lb.id;
        seen[bid] = true;
        var hasOxide = !!(oxide && lb.items && lb.items.get(oxide) >= 1);
        var rate = hasOxide ? 1.50 : 1.0;
        antigenChargeById[bid] = (antigenChargeById[bid] || 0) + dtSec * rate;

        if (antigenChargeById[bid] < ANTIGEN_COOLDOWN_SEC) continue;

        // Find nearest enemy Neoplasm colony that has at least 1 active Evolution tier
        var bestCol = null;
        var bestHeart = null;
        var bestD2 = 1e14;
        var teams = snap.teamList || [];
        for (var ti = 0; ti < teams.length; ti++) {
            var col = teams[ti];
            if (!col || col.team === lb.team || col.hearts <= 0) continue;
            var evoSt = evoMod.getEvolutionState(col.team);
            if (!evoSt || !evoSt.dominant || (evoSt.dominantTier | 0) <= 0) continue;
            var main = col.components && col.components[0];
            var heart = (main && main.hearts && main.hearts[0]) ? main.hearts[0] : null;
            if (!isValidEntity(heart)) continue;
            var dx = heart.x - lb.x;
            var dy = heart.y - lb.y;
            var d2 = dx * dx + dy * dy;
            if (d2 < bestD2) {
                bestD2 = d2;
                bestCol = col;
                bestHeart = heart;
            }
        }

        if (!bestCol || !bestHeart) continue;

        // Fire Mutagen-Purge Pulse!
        antigenChargeById[bid] = 0;
        if (hasOxide && lb.items) {
            try { lb.items.remove(oxide, 1); } catch (eOx) {}
        }

        var purgedAxis = (typeof evoMod.purgeDominantTrait === "function")
            ? evoMod.purgeDominantTrait(bestCol.team, hasOxide ? 34 : 26)
            : null;

        // Apply antigen-purged debuff to enemy bio-units near the Lab (within 240px)
        if (refs.antigenPurgedStatus && snap.bioUnits) {
            var pR2 = 240 * 240;
            for (var ui = 0; ui < snap.bioUnits.length; ui++) {
                var bu = snap.bioUnits[ui];
                if (!isValidEntity(bu) || bu.team === lb.team) continue;
                var udx = bu.x - lb.x;
                var udy = bu.y - lb.y;
                if (udx * udx + udy * udy <= pR2 && bu.apply) {
                    try { bu.apply(refs.antigenPurgedStatus, 420); } catch (eAp) {}
                }
            }
        }

        if (visualRings.length < 20) {
            visualRings.push({ x: lb.x, y: lb.y, radius: 10, maxRadius: 145, alpha: 1.0, colorKind: "cyan" });
            visualRings.push({ x: bestHeart.x, y: bestHeart.y, radius: 12, maxRadius: 120, alpha: 0.95, colorKind: "cyan" });
        }
        if (visualBeams.length < 8) {
            visualBeams.push({ x1: lb.x, y1: lb.y, x2: bestHeart.x, y2: bestHeart.y, alpha: 1.0, colorKind: "cyan" });
        }
        audioMod.playPylonPulse(lb.x, lb.y);
        if (purgedAxis) {
            var axMeta = evoMod.AXIS_META && evoMod.AXIS_META[purgedAxis];
            var axNm = axMeta ? axMeta.name : purgedAxis;
            lastAntigenPurgeInfo.text = "[#7be3ff]ANTIGEN PURGE: -" + axNm + "[]";
            lastAntigenPurgeInfo.expireAt = Time.time + 60 * 14;
            try { evoMod.recordPressure(bestCol.team, "containment", 4.5); } catch (eEvA) {}
            showRiftAlert("[#7be3ff]Antigen Pulse disrupted Neoplasm " + axNm + " adaptation![]");
        }
    }

    for (var k in antigenChargeById) {
        if (!Object.prototype.hasOwnProperty.call(antigenChargeById, k)) continue;
        if (!seen[k]) delete antigenChargeById[k];
    }
}

// ==============================================================================
// MULTIPLAYER CLIENT VISUAL SYNC (rm-rift-sync)
// ==============================================================================
function sendRiftSync(emptyClear) {
    if (!Vars.net || !Vars.net.server()) return;
    try {
        var rParts = [];
        var tParts = [];
        if (!emptyClear) {
            for (var i = 0; i < activeRifts.length; i++) {
                var rf = activeRifts[i];
                if (!rf) continue;
                rParts.push(Math.round(rf.mx) + "," + Math.round(rf.my) + "," + Math.round(rf.x) + "," + Math.round(rf.y) + "," + (rf.state === "open" ? "1" : "0") + "," + Math.round(rf.timer * 10));
            }
            var tLim = Math.min(weaverTethers.length, 10);
            for (var j = 0; j < tLim; j++) {
                var wt = weaverTethers[j];
                if (!wt || wt.alpha <= 0.05) continue;
                tParts.push(Math.round(wt.x1) + "," + Math.round(wt.y1) + "," + Math.round(wt.x2) + "," + Math.round(wt.y2));
            }
        }
        Call.clientPacketUnreliable(PKT_RIFT_SYNC, rParts.join(";") + "|" + tParts.join(";"));
    } catch (eRs) {}
}

function applyRiftSyncPacket(payload) {
    if (!Vars.net || !Vars.net.client()) return;
    activeRifts = [];
    if (!payload) return;
    var str = String(payload);
    if (str.length === 0) return;
    var segs = str.split("|");
    if (segs[0] && segs[0].length > 0) {
        var rItems = segs[0].split(";");
        for (var i = 0; i < rItems.length; i++) {
            var f = rItems[i].split(",");
            if (f.length < 6) continue;
            var mx = Number(f[0]), my = Number(f[1]), rx = Number(f[2]), ry = Number(f[3]);
            var isOpen = (f[4] === "1");
            var tm = Number(f[5]) / 10.0;
            if (isNaN(rx) || isNaN(ry)) continue;
            activeRifts.push({ team: null, maw: null, mx: mx, my: my, x: rx, y: ry, state: isOpen ? "open" : "tremor", timer: tm, nextPull: 99, pulled: 0 });
        }
    }
    if (segs.length > 1 && segs[1] && segs[1].length > 0) {
        var tItems = segs[1].split(";");
        for (var j = 0; j < tItems.length; j++) {
            var tf = tItems[j].split(",");
            if (tf.length < 4) continue;
            if (weaverTethers.length < 18) {
                weaverTethers.push({ x1: Number(tf[0]), y1: Number(tf[1]), x2: Number(tf[2]), y2: Number(tf[3]), alpha: 0.9 });
            }
        }
    }
}

// ==============================================================================
// LIFECYCLE & CAMERA-CULLED VISUAL EFFECTS
// ==============================================================================
function initRiftCounter() {
    if (riftNetInit) return;
    riftNetInit = true;
    try {
        if (typeof Vars !== "undefined" && Vars.netClient && typeof Vars.netClient.addPacketHandler === "function") {
            Vars.netClient.addPacketHandler(PKT_RIFT_SYNC, cons(function(payload) {
                applyRiftSyncPacket(payload);
            }));
        }
    } catch (eNet) {}
}

function updateRiftCounter() {
    if (!Vars.state || !Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;
    var dtSec = Time.delta / 60.0;
    if (dtSec <= 0) return;

    for (var ri = visualRings.length - 1; ri >= 0; ri--) {
        var rg = visualRings[ri];
        rg.radius += dtSec * (rg.colorKind === "dust" ? 48 : 145);
        rg.alpha = Math.max(0, 1.0 - (rg.radius / rg.maxRadius));
        if (rg.radius >= rg.maxRadius) visualRings.splice(ri, 1);
    }
    for (var bi = visualBeams.length - 1; bi >= 0; bi--) {
        visualBeams[bi].alpha -= dtSec * 1.1;
        if (visualBeams[bi].alpha <= 0) visualBeams.splice(bi, 1);
    }
    for (var ti = weaverTethers.length - 1; ti >= 0; ti--) {
        weaverTethers[ti].alpha -= dtSec * 1.8;
        if (weaverTethers[ti].alpha <= 0) weaverTethers.splice(ti, 1);
    }

    if (Vars.net && Vars.net.client()) return;
    if (!config.isEnabled() || !config.riftsEnabled()) return;

    var snap = colonyMod.getSnapshot();
    if (!snap) return;

    stealthAccum += dtSec;
    if (stealthAccum >= 0.35) {
        var sDt = stealthAccum;
        stealthAccum = 0;
        updateSubterraneanLurkers(snap, sDt);
    }

    logicAccum += dtSec;
    if (logicAccum >= 0.85) {
        var lDt = logicAccum;
        logicAccum = 0;
        updateBurrowRifts(snap, lDt);
        updateBroodWeavers(snap, lDt);
        updateSiphonMaws(snap, lDt);
        updateAntigenLabs(snap, lDt);
    }

    if (Vars.net && Vars.net.server()) {
        riftSyncAccum += dtSec;
        if (riftSyncAccum >= 0.85) {
            riftSyncAccum = 0;
            if (activeRifts.length > 0 || weaverTethers.length > 0) {
                sendRiftSync(false);
                hadRiftSync = true;
            } else if (hadRiftSync) {
                sendRiftSync(true);
                hadRiftSync = false;
            }
        }
    }
}

function drawRiftCounterEffects() {
    if (!Vars.state || !Vars.state.isPlaying()) return;
    if (activeRifts.length === 0 && visualRings.length === 0 && visualBeams.length === 0 && weaverTethers.length === 0) return;

    try {
        var cam = Core.camera;
        if (!cam) return;
        var camX = cam.position.x;
        var camY = cam.position.y;
        var halfW = cam.width * 0.5 + 110;
        var halfH = cam.height * 0.5 + 110;
        var nowT = Time.time;

        // 1. Active Tremor Markers & Open Subterranean Rift Exits
        if (activeRifts.length > 0) {
            Draw.z(Layer.groundUnit - 0.5);
            for (var i = 0; i < activeRifts.length; i++) {
                var r = activeRifts[i];
                if (Math.abs(r.x - camX) > halfW || Math.abs(r.y - camY) > halfH) continue;
                var pulse = 1.0 + Math.sin(nowT * 0.25) * 0.14;
                if (r.state === "tremor") {
                    Draw.color(Pal.neoplasm1);
                    Draw.alpha(0.75);
                    Lines.stroke(2.0);
                    Lines.poly(r.x, r.y, 6, 18 * pulse, nowT * 1.8);
                    Lines.circle(r.x, r.y, 26 * (1.0 - (r.timer / TREMOR_DURATION_SEC)));
                } else {
                    Draw.color(Color.black);
                    Draw.alpha(0.75);
                    Fill.circle(r.x, r.y, 13 * pulse);
                    Draw.color(Pal.neoplasm2);
                    Draw.alpha(0.90);
                    Lines.stroke(2.6);
                    Lines.circle(r.x, r.y, 15 * pulse);
                    Draw.color(Pal.neoplasm1);
                    Draw.alpha(0.65);
                    Lines.poly(r.x, r.y, 6, 19 * pulse, -nowT * 1.1);
                }
            }
        }

        // 2. Brood Weaver Symbiotic Healing Tendrils
        if (weaverTethers.length > 0) {
            Draw.z(Layer.effect + 0.3);
            for (var wi = 0; wi < weaverTethers.length; wi++) {
                var wt = weaverTethers[wi];
                Draw.color(Pal.heal);
                Draw.alpha(wt.alpha * 0.72);
                Lines.stroke(1.8);
                Lines.line(wt.x1, wt.y1, wt.x2, wt.y2);
            }
        }

        // 3. Antigen Pulse Beams
        if (visualBeams.length > 0) {
            Draw.z(Layer.effect + 0.7);
            for (var bi = 0; bi < visualBeams.length; bi++) {
                var bm = visualBeams[bi];
                Draw.color(Pal.lancerLaser);
                Draw.alpha(bm.alpha * 0.85);
                Lines.stroke(3.2 * bm.alpha + 0.8);
                Lines.line(bm.x1, bm.y1, bm.x2, bm.y2);
            }
        }

        // 4. Visual Pulse Rings
        if (visualRings.length > 0) {
            Draw.z(Layer.effect + 0.6);
            for (var ri = 0; ri < visualRings.length; ri++) {
                var rg = visualRings[ri];
                if (Math.abs(rg.x - camX) > halfW + rg.radius || Math.abs(rg.y - camY) > halfH + rg.radius) continue;
                Draw.color(rg.colorKind === "cyan" ? Pal.lancerLaser : (rg.colorKind === "dust" ? Pal.gray : Pal.neoplasm1));
                Draw.alpha(rg.alpha * 0.85);
                Lines.stroke(2.2 * rg.alpha + 0.6);
                Lines.circle(rg.x, rg.y, rg.radius);
            }
        }

        Lines.stroke(1);
        Draw.reset();
    } catch (eDraw) {}
}

function getActiveRifts() {
    return activeRifts;
}

function getHudAlertSummary() {
    for (var i = 0; i < activeRifts.length; i++) {
        var rf = activeRifts[i];
        if (!rf) continue;
        var tx = Math.round(rf.x / Vars.tilesize);
        var ty = Math.round(rf.y / Vars.tilesize);
        var rem = Math.max(1, Math.round(rf.timer || 1));
        if (rf.state === "tremor") {
            return {
                urgent: true,
                shortText: "[#ff8844]SEISMIC RIFT (" + tx + "," + ty + ") " + rem + "s[]",
                bannerText: "[#ff8844]SEISMIC TREMOR — BURROW RIFT BREACHING IN " + rem + "s![]\n[lightgray]Coordinates: (" + tx + ", " + ty + ") — Deploy Quarantine Pylon or Cryo-Mortar to collapse![]"
            };
        }
        return {
            urgent: true,
            shortText: "[#cd6240]OPEN RIFT (" + tx + "," + ty + ") " + rem + "s[]",
            bannerText: "[#cd6240]SUBTERRANEAN RIFT OPEN (" + rem + "s REMAINING)![]\n[lightgray]Coordinates: (" + tx + ", " + ty + ") — Neoplasm reinforcements surfacing![]"
        };
    }
    if (lastAntigenPurgeInfo.text && Time.time < lastAntigenPurgeInfo.expireAt) {
        return { urgent: false, shortText: lastAntigenPurgeInfo.text, bannerText: "" };
    }
    return null;
}

function exportPersistState() {
    var rifts = [];
    for (var i = 0; i < activeRifts.length; i++) {
        var rf = activeRifts[i];
        if (!rf || !rf.team) continue;
        rifts.push([rf.team.id, Math.round(rf.mx), Math.round(rf.my), Math.round(rf.x), Math.round(rf.y), rf.state === "open" ? 1 : 0, Math.round((rf.timer || 0) * 10), rf.pulled || 0]);
    }
    var cds = {};
    var hasCd = false;
    for (var tid in riftCooldownByTeam) {
        if (!Object.prototype.hasOwnProperty.call(riftCooldownByTeam, tid)) continue;
        var v = Math.round(riftCooldownByTeam[tid] * 10) / 10;
        if (v > 0.5) { cds[tid] = v; hasCd = true; }
    }
    var ant = [];
    var snap = colonyMod.getSnapshot();
    var labs = (snap && snap.antigenLabs) ? snap.antigenLabs : [];
    for (var li = 0; li < labs.length; li++) {
        var lb = labs[li];
        if (!lb || lb.dead || !lb.tile) continue;
        var ch = antigenChargeById[String(lb.id)] || 0;
        if (ch >= 2.0) ant.push([lb.tile.x, lb.tile.y, Math.round(ch * 10) / 10]);
    }
    if (rifts.length === 0 && !hasCd && ant.length === 0) return null;
    return { r: rifts, cd: cds, a: ant };
}

function importPersistState(obj) {
    if (!obj || typeof obj !== "object") return;
    if (obj.cd && typeof obj.cd === "object") {
        for (var tid in obj.cd) {
            if (!Object.prototype.hasOwnProperty.call(obj.cd, tid)) continue;
            riftCooldownByTeam[String(tid)] = Math.max(0, Number(obj.cd[tid]) || 0);
        }
    }
    if (obj.r && obj.r.length > 0) {
        activeRifts = [];
        for (var i = 0; i < obj.r.length; i++) {
            var e = obj.r[i];
            if (!e || e.length < 7) continue;
            var tmObj = null;
            try { tmObj = Team.get(Number(e[0]) | 0); } catch (eT) {}
            if (!tmObj) continue;
            var mx = Number(e[1]), my = Number(e[2]);
            var mTile = Vars.world ? Vars.world.tile(Math.round(mx / Vars.tilesize), Math.round(my / Vars.tilesize)) : null;
            activeRifts.push({
                team: tmObj,
                maw: (mTile && mTile.build && !mTile.build.dead) ? mTile.build : null,
                mx: mx,
                my: my,
                x: Number(e[3]),
                y: Number(e[4]),
                state: (Number(e[5]) === 1) ? "open" : "tremor",
                timer: Math.max(0.5, Number(e[6]) / 10.0),
                nextPull: 3.5,
                pulled: Number(e[7]) || 0
            });
        }
    }
    if (obj.a && obj.a.length > 0 && Vars.world) {
        for (var ai = 0; ai < obj.a.length; ai++) {
            var ae = obj.a[ai];
            if (!ae || ae.length < 3) continue;
            var t = Vars.world.tile(Number(ae[0]) | 0, Number(ae[1]) | 0);
            if (t && t.build && !t.build.dead) {
                antigenChargeById[String(t.build.id)] = Math.max(0, Math.min(ANTIGEN_COOLDOWN_SEC, Number(ae[2]) || 0));
            }
        }
    }
}

function resetWorld() {
    activeRifts = [];
    riftCooldownByTeam = {};
    antigenChargeById = {};
    lurkerBurrowById = {};
    weaverTethers = [];
    visualRings = [];
    visualBeams = [];
    logicAccum = 0;
    stealthAccum = 0;
    riftSyncAccum = 0;
    hadRiftSync = false;
    lastAntigenPurgeInfo = { text: "", expireAt: 0 };
}

module.exports = {
    initRiftCounter: initRiftCounter,
    updateRiftCounter: updateRiftCounter,
    drawRiftCounterEffects: drawRiftCounterEffects,
    getActiveRifts: getActiveRifts,
    getHudAlertSummary: getHudAlertSummary,
    exportPersistState: exportPersistState,
    importPersistState: importPersistState,
    resetWorld: resetWorld
};
