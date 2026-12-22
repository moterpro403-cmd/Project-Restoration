// Neoplasm: Living Infection + Apex - Parasitic Erekir Turret, Factory & Generator Takeover (v1.12.1)
// Layers REAL vanilla Erekir sprites underneath custom Neoplasm overgrowth, lets Spore Infectors
// rapidly assimilate turrets/factories/generators, and turns captured factories into brood bays!

var config = require("na-config");
var colonyMod = require("na-colony");
var evoMod = require("na-evolution");
var campaignMod = require("na-campaign");
var unitInfectMod = require("na-unit-infect");

var TURRET_PAIRS = [
    { orig: "breach",    inf: "restored-mind-infested-breach",    size: 3, resist: 1.00, alert: false, kind: "turret" },
    { orig: "diffuse",   inf: "restored-mind-infested-diffuse",   size: 3, resist: 1.00, alert: false, kind: "turret" },
    { orig: "sublimate", inf: "restored-mind-infested-sublimate", size: 3, resist: 0.95, alert: false, kind: "turret" },
    { orig: "titan",     inf: "restored-mind-infested-titan",     size: 4, resist: 0.72, alert: true,  kind: "turret" },
    { orig: "disperse",  inf: "restored-mind-infested-disperse",  size: 4, resist: 0.74, alert: true,  kind: "turret" },
    { orig: "afflict",   inf: "restored-mind-infested-afflict",   size: 4, resist: 0.68, alert: true,  kind: "turret" },
    { orig: "lustre",    inf: "restored-mind-infested-lustre",    size: 4, resist: 0.70, alert: true,  kind: "turret" },
    { orig: "scathe",    inf: "restored-mind-infested-scathe",    size: 4, resist: 0.62, alert: true,  kind: "turret" },
    { orig: "smite",     inf: "restored-mind-infested-smite",     size: 5, resist: 0.48, alert: true,  kind: "turret" },
    { orig: "malign",    inf: "restored-mind-infested-malign",    size: 5, resist: 0.44, alert: true,  kind: "turret" }
];

var INDUSTRY_PAIRS = [
    { orig: "turbine-condenser",           inf: "restored-mind-infested-turbine-condenser",   size: 3, resist: 1.15, alert: false, role: "gen_vent" },
    { orig: "chemical-combustion-chamber", inf: "restored-mind-infested-combustion-chamber",  size: 3, resist: 1.05, alert: false, role: "gen_chem" },
    { orig: "pyrolysis-generator",         inf: "restored-mind-infested-pyrolysis-generator", size: 3, resist: 1.00, alert: true,  role: "gen_slag" },
    { orig: "flux-reactor",                inf: "restored-mind-infested-flux-reactor",        size: 5, resist: 0.65, alert: true,  role: "gen_flux" },
    { orig: "neoplasia-reactor",           inf: "restored-mind-infested-neoplasia-reactor",   size: 5, resist: 0.90, alert: true,  role: "gen_neo"  },
    { orig: "tank-fabricator",             inf: "restored-mind-infested-tank-fabricator",     size: 3, resist: 0.95, alert: true,  role: "bay_tank" },
    { orig: "tank-refabricator",           inf: "restored-mind-infested-tank-fabricator",     size: 3, resist: 0.85, alert: true,  role: "bay_tank" },
    { orig: "ship-fabricator",             inf: "restored-mind-infested-ship-fabricator",     size: 3, resist: 0.95, alert: true,  role: "bay_ship" },
    { orig: "ship-refabricator",           inf: "restored-mind-infested-ship-fabricator",     size: 3, resist: 0.85, alert: true,  role: "bay_ship" },
    { orig: "mech-fabricator",             inf: "restored-mind-infested-mech-fabricator",     size: 3, resist: 0.95, alert: true,  role: "bay_mech" },
    { orig: "mech-refabricator",           inf: "restored-mind-infested-mech-fabricator",     size: 3, resist: 0.85, alert: true,  role: "bay_mech" },
    { orig: "prime-refabricator",          inf: "restored-mind-infested-apex-assembler",      size: 5, resist: 0.62, alert: true,  role: "bay_apex" },
    { orig: "tank-assembler",              inf: "restored-mind-infested-apex-assembler",      size: 5, resist: 0.58, alert: true,  role: "bay_apex" },
    { orig: "ship-assembler",              inf: "restored-mind-infested-apex-assembler",      size: 5, resist: 0.58, alert: true,  role: "bay_apex" },
    { orig: "mech-assembler",              inf: "restored-mind-infested-apex-assembler",      size: 5, resist: 0.58, alert: true,  role: "bay_apex" },
    { orig: "silicon-arc-furnace",         inf: "restored-mind-infested-arc-furnace",         size: 3, resist: 1.15, alert: false, role: "craft_arc" },
    { orig: "electrolyzer",                inf: "restored-mind-infested-electrolyzer",        size: 3, resist: 1.10, alert: false, role: "craft_elec" },
    { orig: "oxidation-chamber",           inf: "restored-mind-infested-oxidation-chamber",   size: 3, resist: 1.10, alert: false, role: "craft_ox" }
];

var origToEntry = {};
var infBlockSet = {};
var infIndustryRole = {};
var drawersBound = false;
var eventsBound = false;

var infestById = {};
var isolatedSecById = {};
var industryTimerById = {};
var captureRings = [];
var tickAccum = 0;
var sustainAccum = 0;
var huntAccum = 0;
var tmpVec = null;

var liqRefs = {
    ready: false,
    neoplasm: null,
    cryofluid: null,
    nitrogen: null,
    cyanogen: null,
    slag: null
};

var spawnUnitRefs = {
    ready: false,
    mule: null,
    squid: null,
    walky: null
};

function ensureLiqRefs() {
    if (liqRefs.ready) return;
    try { liqRefs.neoplasm = Vars.content.liquid("neoplasm"); } catch (e1) {}
    try { liqRefs.cryofluid = Vars.content.liquid("cryofluid"); } catch (e2) {}
    try { liqRefs.nitrogen = Vars.content.liquid("nitrogen"); } catch (e3) {}
    try { liqRefs.cyanogen = Vars.content.liquid("cyanogen"); } catch (e4) {}
    try { liqRefs.slag = Vars.content.liquid("slag"); } catch (e5) {}
    liqRefs.ready = true;
}

function ensureSpawnUnitRefs() {
    if (spawnUnitRefs.ready) return;
    try { spawnUnitRefs.mule = Vars.content.unit("restored-mind-mule"); } catch (e1) {}
    try { spawnUnitRefs.squid = Vars.content.unit("restored-mind-flying-neoplasm-squid"); } catch (e2) {}
    try { spawnUnitRefs.walky = Vars.content.unit("restored-mind-walky"); } catch (e3) {}
    spawnUnitRefs.ready = true;
}

function safeBlock(name) {
    try {
        return Vars.content.block(name);
    } catch (e) {
        return null;
    }
}

function showTakeoverAlert(msg) {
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

function bindInfestedDrawers() {
    if (drawersBound) return;
    drawersBound = true;

    var emptyReg = null;
    var missingReg = null;
    try {
        if (typeof Core !== "undefined" && Core.atlas) {
            var er = Core.atlas.find("restored-mind-infested-empty");
            if (er && er.found && er.found()) emptyReg = er;
            missingReg = Core.atlas.find("restored-mind-no-such-region-xyz");
        }
    } catch (eReg) {}

    var boundTurrets = 0;
    var boundIndustry = 0;

    // 1. Bind all 10 Infested Erekir Turrets (real vanilla origBlk.drawer underneath rotating overgrowth!)
    for (var i = 0; i < TURRET_PAIRS.length; i++) {
        var pair = TURRET_PAIRS[i];
        var origBlk = safeBlock(pair.orig);
        var infBlk = safeBlock(pair.inf);
        if (!origBlk || !infBlk) continue;

        pair.origBlock = origBlk;
        pair.infBlock = infBlk;
        origToEntry[String(origBlk.name)] = pair;
        infBlockSet[String(infBlk.name)] = pair;

        try {
            if (origBlk.uiIcon) infBlk.uiIcon = origBlk.uiIcon;
            if (origBlk.fullIcon) infBlk.fullIcon = origBlk.fullIcon;
            if (origBlk.region) infBlk.region = origBlk.region;
            if (typeof origBlk.recoils === "number" && origBlk.recoils > 0) infBlk.recoils = origBlk.recoils;
            if (typeof origBlk.elevation === "number") infBlk.elevation = origBlk.elevation;
            if (typeof origBlk.outlineRadius === "number") infBlk.outlineRadius = origBlk.outlineRadius;
        } catch (eProp) {}

        if (!emptyReg || !origBlk.drawer || !infBlk.drawer || !infBlk.drawer.drawers) continue;
        try {
            var oldDrawers = infBlk.drawer.drawers;
            var oldLen = oldDrawers.length;
            if (oldLen < 2) continue;

            var compClass = oldDrawers.getClass().getComponentType();
            var merged = java.lang.reflect.Array.newInstance(compClass, oldLen + 1);
            merged[0] = origBlk.drawer;
            for (var k = 0; k < oldLen; k++) {
                merged[k + 1] = oldDrawers[k];
            }
            infBlk.drawer.drawers = merged;

            for (var d = 1; d < merged.length; d++) {
                var dr = merged[d];
                if (dr && dr.parts && typeof dr.base !== "undefined" && typeof dr.turret !== "undefined") {
                    dr.base = emptyReg;
                    dr.preview = emptyReg;
                    dr.turret = emptyReg;
                    if (missingReg) {
                        dr.outline = missingReg;
                        dr.heat = missingReg;
                        dr.liquid = missingReg;
                        dr.top = missingReg;
                    }
                }
            }
            boundTurrets++;
        } catch (eDraw) {
            Log.err("[NeoplasmAssimilate] Turret drawer bind error for " + pair.orig + ": " + eDraw);
        }
    }

    // 2. Bind all 12 Infested Erekir Industry Blocks (real vanilla origBlk.fullIcon underneath overgrowth!)
    var boundInfInd = {};
    for (var j = 0; j < INDUSTRY_PAIRS.length; j++) {
        var ip = INDUSTRY_PAIRS[j];
        var oBlk = safeBlock(ip.orig);
        var iBlk = safeBlock(ip.inf);
        if (!oBlk || !iBlk) continue;

        ip.origBlock = oBlk;
        ip.infBlock = iBlk;
        ip.kind = "industry";
        origToEntry[String(oBlk.name)] = ip;
        infBlockSet[String(iBlk.name)] = ip;
        infIndustryRole[String(iBlk.name)] = ip.role;

        if (boundInfInd[ip.inf]) continue;
        boundInfInd[ip.inf] = true;

        try {
            var vanReg = oBlk.fullIcon || oBlk.uiIcon || oBlk.region;
            if (oBlk.uiIcon) iBlk.uiIcon = oBlk.uiIcon;
            if (oBlk.fullIcon) iBlk.fullIcon = oBlk.fullIcon;
            if (vanReg && iBlk.drawer && iBlk.drawer.drawers && iBlk.drawer.drawers.length >= 2) {
                iBlk.drawer.drawers[0].region = vanReg;
                boundIndustry++;
            }
        } catch (eInd) {
            Log.err("[NeoplasmAssimilate] Industry sprite bind error for " + ip.orig + ": " + eInd);
        }
    }

    Log.info("[NeoplasmAssimilate] Bound " + boundTurrets + " turrets & " + boundIndustry + " industry vanilla Erekir sprites.");
}

function blockOffset(size) {
    return -Math.floor((size - 1) / 2);
}

function getPuddleSafe(tile) {
    if (!tile || typeof Puddles === "undefined" || !Puddles.get) return null;
    try { return Puddles.get(tile); } catch (e) { return null; }
}

function isProtectedByFriendlyPylon(wx, wy, team, snap) {
    if (!snap || !snap.pylons || snap.pylons.length === 0) return false;
    var r2 = 132 * 132;
    for (var i = 0; i < snap.pylons.length; i++) {
        var py = snap.pylons[i];
        if (!py || !py.build || py.build.dead) continue;
        if (py.team !== team) continue;
        var dx = wx - py.x;
        var dy = wy - py.y;
        if (dx * dx + dy * dy <= r2) return true;
    }
    return false;
}

function scanPerimeterPressure(cx, cy, size, defenderTeam, snap) {
    var off = blockOffset(size);
    var minX = cx + off;
    var maxX = minX + size - 1;
    var minY = cy + off;
    var maxY = minY + size - 1;

    var neoContacts = 0;
    var neoTeam = null;
    var neoPuddles = 0;
    var antiPuddles = 0;
    var seenBuildIds = {};
    var tethers = [];

    ensureLiqRefs();

    for (var tx = minX - 1; tx <= maxX + 1; tx++) {
        for (var ty = minY - 1; ty <= maxY + 1; ty++) {
            var tile = Vars.world.tile(tx, ty);
            if (!tile) continue;

            var pud = getPuddleSafe(tile);
            if (pud && pud.amount > 1.5 && pud.liquid) {
                if (liqRefs.neoplasm && pud.liquid === liqRefs.neoplasm) {
                    neoPuddles++;
                } else if ((liqRefs.cryofluid && pud.liquid === liqRefs.cryofluid) ||
                           (liqRefs.nitrogen && pud.liquid === liqRefs.nitrogen) ||
                           (liqRefs.cyanogen && pud.liquid === liqRefs.cyanogen) ||
                           (liqRefs.slag && pud.liquid === liqRefs.slag)) {
                    antiPuddles++;
                }
            }

            var isPerimeter = (tx < minX || tx > maxX || ty < minY || ty > maxY);
            if (!isPerimeter) continue;

            var nb = tile.build;
            if (!nb || nb.dead || nb.team === defenderTeam || !nb.block) continue;
            if (!colonyMod.isNeoplasmOrgan(nb.block)) continue;
            var nbId = String(nb.id);
            if (!seenBuildIds[nbId]) {
                seenBuildIds[nbId] = true;
                neoContacts++;
                if (!neoTeam) neoTeam = nb.team;
                if (tethers.length < 3) tethers.push({ x: nb.x, y: nb.y });
            }
        }
    }

    var nearbyUnits = 0;
    var nearbyInfectors = 0;
    var infType = colonyMod.refs.infectorUnit;

    if (snap && snap.bioUnits && snap.bioUnits.length > 0) {
        var wx = cx * Vars.tilesize;
        var wy = cy * Vars.tilesize;
        var radPx = (size * 0.5 + 5.0) * Vars.tilesize;
        var rad2 = radPx * radPx;
        for (var u = 0; u < snap.bioUnits.length; u++) {
            var unit = snap.bioUnits[u];
            if (!unit || unit.dead || unit.team === defenderTeam) continue;
            var dx = unit.x - wx;
            var dy = unit.y - wy;
            if (dx * dx + dy * dy <= rad2) {
                if (infType && unit.type === infType) {
                    nearbyInfectors++;
                    if (tethers.length < 4) tethers.push({ x: unit.x, y: unit.y });
                } else {
                    nearbyUnits++;
                }
                if (!neoTeam) neoTeam = unit.team;
                if (nearbyInfectors >= 3 && nearbyUnits >= 4) break;
            }
        }
    }

    return {
        neoContacts: neoContacts,
        neoTeam: neoTeam,
        neoPuddles: neoPuddles,
        antiPuddles: antiPuddles,
        nearbyUnits: nearbyUnits,
        nearbyInfectors: nearbyInfectors,
        tethers: tethers
    };
}

function executeTakeoverNow(tile, entry, neoTeam, hpFrac, oldRot) {
    if (!tile || !entry || !entry.infBlock || !neoTeam) return false;
    try {
        var wx = tile.worldx();
        var wy = tile.worldy();
        var initRot = (typeof oldRot === "number") ? (Math.floor(oldRot) & 3) : 0;
        colonyMod.setTileNet(tile, entry.infBlock, neoTeam, initRot);

        var nb = tile.build;
        if (nb) {
            var maxHp = entry.infBlock.health || nb.maxHealth || 1500;
            nb.health = Math.max(120, maxHp * hpFrac);
            if (typeof oldRot === "number") {
                try {
                    nb.rotation = (entry.kind === "turret") ? oldRot : (Math.floor(oldRot) & 3);
                } catch (eR) {}
            }
            try {
                if (typeof nb.onProximityUpdate === "function") nb.onProximityUpdate();
            } catch (ePx) {}
        }

        colonyMod.carveThreatRadius(neoTeam, wx, wy, 4, 0.15);

        var hFx = colonyMod.getHatchEffect();
        var aFx = colonyMod.getAdrenalEffect();
        if (hFx) hFx.at(wx, wy);
        if (aFx) aFx.at(wx, wy, Pal.neoplasm1);

        if (captureRings.length < 18) {
            captureRings.push({
                x: wx,
                y: wy,
                radius: entry.size * 4,
                maxRadius: entry.size * 22 + 38,
                alpha: 0.95
            });
        }

        if (entry.alert) {
            var cleanLabel = entry.orig.split("-").join(" ");
            showTakeoverAlert("[#fbc0ff]Neoplasm assimilated a " + cleanLabel + " at (" + tile.x + ", " + tile.y + ")![]");
        }
        return true;
    } catch (e) {
        Log.err("[NeoplasmAssimilate] Takeover execution error: " + e);
        return false;
    }
}

function canPlaceCleanlyAt(cx, cy, size) {
    var off = blockOffset(size);
    for (var dx = 0; dx < size; dx++) {
        for (var dy = 0; dy < size; dy++) {
            var t = Vars.world.tile(cx + off + dx, cy + off + dy);
            if (!t) return false;
            if (t.solid() || t.build != null) return false;
        }
    }
    return true;
}

function isAssimilableBlockName(name) {
    return !!(name && origToEntry[String(name)]);
}

function injectInternalInfestation(b, neoTeam, amount) {
    if (Vars.net && Vars.net.client()) return false;
    if (!config.assimilateEnabled() || !b || b.dead || !b.tile || !b.block || !neoTeam) return false;
    if (b.team === neoTeam) return false;
    var secProfI = campaignMod.isCampaignPacingActive() ? campaignMod.getSectorProfile() : null;
    if (secProfI && secProfI.allowAssimilate === false) return false;
    var entry = origToEntry[String(b.block.name || "")];
    if (!entry || !entry.infBlock) return false;

    var snap = colonyMod.getSnapshot();
    if (isProtectedByFriendlyPylon(b.x, b.y, b.team, snap)) return false;

    var bid = String(b.id);
    if (!infestById[bid]) {
        infestById[bid] = {
            prog: 0,
            team: neoTeam,
            x: b.x,
            y: b.y,
            size: entry.size,
            origName: entry.orig,
            build: b,
            tethers: []
        };
    }
    var st = infestById[bid];
    st.team = neoTeam;
    st.build = b;
    var gain = (typeof amount === "number" ? amount : 0.45) * Math.max(0.65, entry.resist);
    st.prog = Math.min(1.0, st.prog + gain);
    if (st.prog >= 1.0) {
        var tTile = b.tile;
        var tRot = (typeof b.rotation === "number") ? b.rotation : 90;
        delete infestById[bid];
        executeTakeoverNow(tTile, entry, neoTeam, 0.72, tRot);
        return true;
    }
    return true;
}

function applyDropInfestationShock(wx, wy, neoTeam, amount) {
    if (!config.assimilateEnabled() || !neoTeam) return;
    var secProfD = campaignMod.isCampaignPacingActive() ? campaignMod.getSectorProfile() : null;
    if (secProfD && secProfD.allowAssimilate === false) return;
    var snap = colonyMod.getSnapshot();
    if (!snap) return;

    var r2 = (7.5 * Vars.tilesize) * (7.5 * Vars.tilesize);

    function shockList(list, isTurretWrapper) {
        if (!list) return;
        for (var i = 0; i < list.length; i++) {
            var b = isTurretWrapper ? list[i].build : list[i];
            if (!b || b.dead || !b.tile || !b.block || b.team === neoTeam) continue;
            var entry = origToEntry[String(b.block.name || "")];
            if (!entry) continue;
            var dx = b.x - wx;
            var dy = b.y - wy;
            if (dx * dx + dy * dy > r2) continue;
            if (isProtectedByFriendlyPylon(b.x, b.y, b.team, snap)) continue;

            var bid = String(b.id);
            if (!infestById[bid]) {
                infestById[bid] = {
                    prog: 0,
                    team: neoTeam,
                    x: b.x,
                    y: b.y,
                    size: entry.size,
                    origName: entry.orig,
                    build: b
                };
            }
            var st = infestById[bid];
            st.team = neoTeam;
            st.prog = Math.min(1.0, st.prog + amount * entry.resist);
            if (st.prog >= 1.0) {
                var tTile = b.tile;
                var tRot = (typeof b.rotation === "number") ? b.rotation : 90;
                delete infestById[bid];
                executeTakeoverNow(tTile, entry, neoTeam, 0.78, tRot);
            }
        }
    }

    shockList(snap.enemyTurrets, true);
    shockList(snap.enemyIndustry, false);
}

function hookDestructionTakeover() {
    if (eventsBound) return;
    eventsBound = true;

    try {
        if (typeof BlockDestroyEvent === "undefined") return;
        Events.on(BlockDestroyEvent, function(e) {
            if (Vars.net && Vars.net.client()) return;
            var secProfA = campaignMod.isCampaignPacingActive() ? campaignMod.getSectorProfile() : null;
    if (secProfA && secProfA.allowAssimilate === false) return;
    if (!config.assimilateEnabled()) return;
            if (!e || !e.tile || !e.tile.build || !e.tile.build.block) return;

            var b = e.tile.build;
            var entry = origToEntry[String(b.block.name || "")];
            if (!entry || !entry.infBlock) return;

            var bid = String(b.id);
            var st = infestById[bid];
            delete infestById[bid];

            var snap = colonyMod.getSnapshot();
            if (isProtectedByFriendlyPylon(b.x, b.y, b.team, snap)) return;

            var press = scanPerimeterPressure(e.tile.x, e.tile.y, entry.size, b.team, snap);
            var hadInfest = (st && st.prog >= 0.25);
            var neoTeam = (st && st.team) ? st.team : press.neoTeam;
            if (!neoTeam) return;

            if (!hadInfest && press.neoContacts === 0 && press.nearbyInfectors === 0 && press.nearbyUnits === 0 && press.neoPuddles < 2) return;
            if (press.antiPuddles >= 2) return;

            var capX = e.tile.x;
            var capY = e.tile.y;
            var capRot = (typeof b.rotation === "number") ? b.rotation : 90;

            if (typeof Core !== "undefined" && Core.app && Core.app.post) {
                Core.app.post(run(function() {
                    try {
                        if (!Vars.state.isPlaying() || !config.assimilateEnabled()) return;
                        if (!canPlaceCleanlyAt(capX, capY, entry.size)) return;
                        var t2 = Vars.world.tile(capX, capY);
                        if (t2) {
                            executeTakeoverNow(t2, entry, neoTeam, 0.60, capRot);
                        }
                    } catch (ePost) {}
                }));
            }
        });
    } catch (eEv) {
        Log.err("[NeoplasmAssimilate] BlockDestroyEvent hook error: " + eEv);
    }
}

function processTargetInfestation(b, snap, dtSec, seen) {
    if (!b || b.dead || !b.tile || !b.block) return;
    var entry = origToEntry[String(b.block.name || "")];
    if (!entry) return;

    var bid = String(b.id);
    seen[bid] = true;

    var st = infestById[bid];
    if (isProtectedByFriendlyPylon(b.x, b.y, b.team, snap)) {
        if (st) {
            if (st.team) evoMod.recordPressure(st.team, "containment", 0.65 * dtSec);
            st.prog = Math.max(0, st.prog - dtSec * 0.35);
            if (st.prog <= 0.01) delete infestById[bid];
        }
        return;
    }

    var press = scanPerimeterPressure(b.tile.x, b.tile.y, entry.size, b.team, snap);
    var rate = 0;

    if (press.neoContacts > 0) {
        rate += Math.min(0.22, 0.070 + press.neoContacts * 0.032);
    }
    if (press.neoPuddles > 0) {
        rate += Math.min(0.09, press.neoPuddles * 0.028);
    }
    // Spore Infectors latch onto FULL-HP buildings and triple takeover speed!
    if (press.nearbyInfectors > 0) {
        rate += Math.min(0.38, press.nearbyInfectors * 0.16);
    }
    var hpFrac = (b.maxHealth > 0) ? (b.health / b.maxHealth) : 1.0;
    if (press.nearbyUnits > 0 && hpFrac < 0.80) {
        rate += Math.min(0.11, press.nearbyUnits * 0.032);
    }

    if (rate > 0 && press.antiPuddles < 2 && press.neoTeam) {
        var neoCol = (snap.teams && press.neoTeam) ? snap.teams[String(press.neoTeam.id)] : null;
        var neoStage = neoCol ? (neoCol.stage || 1) : 1;
        var isIndustry = (entry.kind === "industry" || entry.kind === "power" || entry.kind === "factory" || entry.kind === "reactor");
        // 4-Stage Assimilation Pacing:
        // S1: disabled (early game stays cords + basic factories)
        // S2: turrets only at 0.65x speed (no enemy factory/reactor assimilation yet)
        // S3: full turret + industry assimilation (1.0x)
        // S4: Apex overdrive assimilation (1.20x)
        if (neoStage < 2 || (neoStage < 3 && isIndustry)) {
            if (st) {
                st.prog = Math.max(0, st.prog - 0.18 * dtSec);
                if (st.prog <= 0.01) delete infestById[bid];
            }
            return;
        }
        var stageMult = (neoStage >= 4) ? 1.20 : (neoStage >= 3 ? 1.0 : 0.65);
        var dmgMult = hpFrac < 0.50 ? 1.45 : 1.0;
        var infMult = press.nearbyInfectors > 0 ? 1.65 : 1.0;
        var fortMult = evoMod.getAssimilateMult(press.neoTeam);
        var gain = rate * entry.resist * dmgMult * infMult * fortMult * stageMult * 0.78 * dtSec;
        if (!st) {
            st = {
                prog: 0,
                team: press.neoTeam,
                x: b.x,
                y: b.y,
                size: entry.size,
                origName: entry.orig,
                build: b
            };
            infestById[bid] = st;
        }
        st.prog = Math.min(1.0, st.prog + gain);
        st.team = press.neoTeam;
        st.x = b.x;
        st.y = b.y;
        st.tethers = press.tethers;

        if (st.prog >= 1.0) {
            var tTile = b.tile;
            var tRot = (typeof b.rotation === "number") ? b.rotation : 90;
            var capTeam = st.team;
            delete infestById[bid];
            executeTakeoverNow(tTile, entry, capTeam, 0.82, tRot);
        }
    } else if (st) {
        var decay = (press.antiPuddles > 0) ? 0.34 : 0.15;
        st.prog = Math.max(0, st.prog - decay * dtSec);
        if (st.prog <= 0.01) delete infestById[bid];
    }
}

function updateLiveInfestation(snap, dtSec) {
    var seen = {};

    var turrets = snap.enemyTurrets;
    if (turrets && turrets.length > 0) {
        for (var i = 0; i < turrets.length; i++) {
            processTargetInfestation(turrets[i].build, snap, dtSec, seen);
        }
    }

    var inds = snap.enemyIndustry;
    if (inds && inds.length > 0) {
        for (var j = 0; j < inds.length; j++) {
            processTargetInfestation(inds[j], snap, dtSec, seen);
        }
    }

    for (var k in infestById) {
        if (!Object.prototype.hasOwnProperty.call(infestById, k)) continue;
        if (!seen[k]) delete infestById[k];
    }
}

function trySpawnFromCapturedBay(b, unitType, cap) {
    if (!b || b.dead || !unitType) return false;
    try {
        if (unitType.isBanned && unitType.isBanned()) return false;
        var isCampBay = campaignMod.isCampaignPacingActive();
        if (isCampBay) {
            var snapC = colonyMod.getSnapshot();
            var colC = (snapC && snapC.teams) ? snapC.teams[String(b.team.id)] : null;
            if (!colonyMod.isTeamUnderGlobalBioCap(b.team, colC)) return false;
        }
        var effCap = cap;
        if (!isCampBay) {
            var budS = Math.max(50, Math.min(200, Core.settings.getInt("neoplasm-brood-cap", 100))) / 100.0;
            effCap = Math.max(2, Math.round(cap * 1.6 * budS));
        }
        var cur = b.team.data().countType(unitType);
        if (cur >= effCap) return false;
        var ang = Math.random() * Math.PI * 2;
        var dist = (b.block.size * 0.5 + 1.2) * Vars.tilesize;
        var u = unitType.spawn(b.team, b.x + Math.cos(ang) * dist, b.y + Math.sin(ang) * dist);
        if (u) {
            var hFx = colonyMod.getHatchEffect();
            if (hFx) hFx.at(u.x, u.y);
            return true;
        }
    } catch (e) {}
    return false;
}

function updateInfestedSustenanceAndIndustry(snap, dtSec) {
    ensureSpawnUnitRefs();
    ensureLiqRefs();
    var refs = colonyMod.refs;

    // 1. Infested Turret cord-linked regeneration / cut-off decay
    var turrets = snap.infestedTurrets || [];
    var seenIso = {};
    for (var i = 0; i < turrets.length; i++) {
        var b = turrets[i];
        if (!b || b.dead || !b.tile || !b.block) continue;
        var bid = String(b.id);
        seenIso[bid] = true;

        var sz = b.block.size || 3;
        var off = blockOffset(sz);
        var minX = b.tile.x + off;
        var maxX = minX + sz - 1;
        var minY = b.tile.y + off;
        var maxY = minY + sz - 1;
        var linked = false;

        for (var tx = minX - 1; tx <= maxX + 1 && !linked; tx++) {
            for (var ty = minY - 1; ty <= maxY + 1; ty++) {
                if (tx >= minX && tx <= maxX && ty >= minY && ty <= maxY) continue;
                var nt = Vars.world.tile(tx, ty);
                if (!nt || !nt.build || nt.build.dead || nt.build.team !== b.team) continue;
                var nbName = String(nt.build.block.name || "");
                if (colonyMod.isNeoplasmOrgan(nt.build.block) &&
                    (!infBlockSet[nbName] || !!infIndustryRole[nbName])) {
                    linked = true;
                    break;
                }
            }
        }

        if (linked) {
            isolatedSecById[bid] = 0;
            if (b.health < b.maxHealth) b.heal(Math.max(18, b.maxHealth * 0.018 * dtSec));
        } else {
            isolatedSecById[bid] = (isolatedSecById[bid] || 0) + dtSec;
            if (isolatedSecById[bid] >= 14.0) {
                b.damage(Math.max(14, b.maxHealth * 0.013 * dtSec));
            }
        }
    }

    for (var k in isolatedSecById) {
        if (!Object.prototype.hasOwnProperty.call(isolatedSecById, k)) continue;
        if (!seenIso[k]) delete isolatedSecById[k];
    }

    // 2. Active Corrupted Factories & Generators!
    var inds = snap.infestedIndustry || [];
    var seenInd = {};
    for (var j = 0; j < inds.length; j++) {
        var ib = inds[j];
        if (!ib || ib.dead || !ib.block || !ib.tile) continue;
        var iid = String(ib.id);
        seenInd[iid] = true;

        var role = infIndustryRole[String(ib.block.name || "")];
        if (!role) continue;

        // Gentle self-healing on captured industry
        if (ib.health < ib.maxHealth) ib.heal(Math.max(10, ib.maxHealth * 0.008 * dtSec));

        industryTimerById[iid] = (industryTimerById[iid] || 0) + dtSec;
        var cycle = (role.indexOf("bay_") === 0 || role === "gen_neo" || role === "gen_flux") ? 16.0 : 8.0;
        if (industryTimerById[iid] < cycle) continue;
        industryTimerById[iid] = 0;

        if (role === "gen_vent") {
            colonyMod.chargeAdrenal(ib.team, 0.032);
            // Safely grow a spreading cord on any clear, uncauterized perimeter tile around the 3x3 condenser
            if (refs.cordBlock) {
                var sides = [[2, 0], [-2, 0], [0, 2], [0, -2]];
                var startIdx = Math.floor(Math.random() * 4);
                for (var sd = 0; sd < 4; sd++) {
                    var offS = sides[(startIdx + sd) % 4];
                    var cx = ib.tile.x + offS[0];
                    var cy = ib.tile.y + offS[1];
                    if (cx < 2 || cy < 2 || cx >= Vars.world.width() - 2 || cy >= Vars.world.height() - 2) continue;
                    if (colonyMod.isTileCauterized(cx, cy)) continue;
                    var ct = Vars.world.tile(cx, cy);
                    if (!ct || ct.solid() || ct.build != null) continue;
                    var fl = ct.floor ? ct.floor() : null;
                    if (fl && ((fl.isDeep && fl.isDeep()) || (typeof fl.damageTaken === "number" && fl.damageTaken > 0))) continue;
                    try { colonyMod.setTileNet(ct, refs.cordBlock, ib.team, 0); } catch (eC) {}
                    break;
                }
            }
        } else if (role === "gen_chem") {
            colonyMod.chargeAdrenal(ib.team, 0.042);
            if (typeof Damage !== "undefined" && Damage.damage) {
                try { Damage.damage(ib.team, ib.x, ib.y, 72, 24); } catch (eD) {}
            }
        } else if (role === "gen_slag") {
            colonyMod.chargeAdrenal(ib.team, 0.048);
            if (refs.tungstenItem && ib.items && ib.items.get(refs.tungstenItem) < 16) {
                ib.items.add(refs.tungstenItem, 1);
            }
        } else if (role === "gen_flux") {
            colonyMod.chargeAdrenal(ib.team, 0.095);
            trySpawnFromCapturedBay(ib, refs.miteUnit, 8);
        } else if (role === "gen_neo") {
            colonyMod.chargeAdrenal(ib.team, 0.11);
            if (!trySpawnFromCapturedBay(ib, refs.infectorUnit, 5)) {
                trySpawnFromCapturedBay(ib, refs.miteUnit, 8);
            }
        } else if (role === "bay_tank") {
            if (!trySpawnFromCapturedBay(ib, refs.ramUnit, 3)) {
                if (!trySpawnFromCapturedBay(ib, spawnUnitRefs.mule, 4)) {
                    trySpawnFromCapturedBay(ib, refs.miteUnit, 8);
                }
            }
        } else if (role === "bay_ship") {
            if (!trySpawnFromCapturedBay(ib, refs.waspUnit, 4)) {
                if (!trySpawnFromCapturedBay(ib, refs.infectorUnit, 5)) {
                    trySpawnFromCapturedBay(ib, spawnUnitRefs.squid, 5);
                }
            }
        } else if (role === "bay_mech") {
            if (!trySpawnFromCapturedBay(ib, refs.viperUnit, 5)) {
                trySpawnFromCapturedBay(ib, spawnUnitRefs.walky, 6);
            }
        } else if (role === "bay_apex") {
            if (!trySpawnFromCapturedBay(ib, refs.colossusUnit, 2)) {
                if (!trySpawnFromCapturedBay(ib, refs.matriarchUnit, 2)) {
                    if (!trySpawnFromCapturedBay(ib, refs.infectorUnit, 5)) {
                        trySpawnFromCapturedBay(ib, refs.viperUnit, 5);
                    }
                }
            }
        } else if (role === "craft_arc") {
            if (refs.graphiteItem && ib.items && ib.items.get(refs.graphiteItem) < 16) ib.items.add(refs.graphiteItem, 1);
            if (refs.oxideItem && ib.items && ib.items.get(refs.oxideItem) < 16) ib.items.add(refs.oxideItem, 1);
        } else if (role === "craft_ox") {
            if (refs.oxideItem && ib.items && ib.items.get(refs.oxideItem) < 18) ib.items.add(refs.oxideItem, 2);
        } else if (role === "craft_elec") {
            colonyMod.chargeAdrenal(ib.team, 0.03);
            if (typeof Puddles !== "undefined" && Puddles.deposit && liqRefs.neoplasm) {
                try { Puddles.deposit(ib.tile, liqRefs.neoplasm, 22); } catch (eP) {}
            }
        }
    }

    for (var m in industryTimerById) {
        if (!Object.prototype.hasOwnProperty.call(industryTimerById, m)) continue;
        if (!seenInd[m]) delete industryTimerById[m];
    }
}

function updateInfectorHunterSteering(snap) {
    var infType = colonyMod.refs.infectorUnit;
    if (!infType || !snap || !snap.bioUnits || snap.bioUnits.length === 0) return;

    var inds = snap.enemyIndustry || [];
    var turs = snap.enemyTurrets || [];
    var eUnits = snap.erekirUnits || [];
    if (inds.length === 0 && turs.length === 0 && eUnits.length === 0) return;

    if (!tmpVec) tmpVec = new Vec2();

    for (var i = 0; i < snap.bioUnits.length; i++) {
        var u = snap.bioUnits[i];
        if (!u || u.dead || u.type !== infType) continue;
        if (!colonyMod.useColonyAI(u)) continue;

        var bestEnt = null;
        var bestX = -1;
        var bestY = -1;
        var bestScore = -999999;

        // Check enemy Factories & Generators first (high priority!)
        for (var a = 0; a < inds.length; a++) {
            var ib = inds[a];
            if (!ib || ib.dead || ib.team === u.team) continue;
            var dx = ib.x - u.x;
            var dy = ib.y - u.y;
            var d = Math.sqrt(dx * dx + dy * dy);
            if (d > 480) continue;
            var infBonus = infestById[String(ib.id)] ? 180 : 0;
            var sc = 240 + infBonus - d * 0.7;
            if (sc > bestScore) {
                bestScore = sc;
                bestEnt = ib;
                bestX = ib.x;
                bestY = ib.y;
            }
        }

        // Also check assimilable Erekir Turrets
        for (var t = 0; t < turs.length; t++) {
            var tb = turs[t].build;
            if (!tb || tb.dead || tb.team === u.team || !tb.block) continue;
            if (!origToEntry[String(tb.block.name || "")]) continue;
            var dx2 = tb.x - u.x;
            var dy2 = tb.y - u.y;
            var d2 = Math.sqrt(dx2 * dx2 + dy2 * dy2);
            if (d2 > 420) continue;
            var infBonus2 = infestById[String(tb.id)] ? 200 : 0;
            var sc2 = 190 + infBonus2 - d2 * 0.75;
            if (sc2 > bestScore) {
                bestScore = sc2;
                bestEnt = tb;
                bestX = tb.x;
                bestY = tb.y;
            }
        }

        // Also hunt vulnerable or partially-infected enemy Erekir units!
        for (var eu = 0; eu < eUnits.length; eu++) {
            var targetU = eUnits[eu];
            if (!targetU || targetU.dead || targetU.team === u.team || !targetU.type) continue;
            var uSpec = unitInfectMod.getUnitSpecByName(targetU.type.name);
            if (!uSpec) continue;
            var hpF = (targetU.maxHealth > 0) ? (targetU.health / targetU.maxHealth) : 1.0;
            var dmgBonus = (1.0 - hpF) * 85;
            var dx3 = targetU.x - u.x;
            var dy3 = targetU.y - u.y;
            var d3 = Math.sqrt(dx3 * dx3 + dy3 * dy3);
            if (d3 > 380) continue;
            var progU = unitInfectMod.getInfestedUnitProgress(targetU);
            var uBonus = (progU > 0.05) ? (230 + progU * 150) : (uSpec.tier >= 4 ? 155 : 130);
            var sc3 = uBonus + dmgBonus - d3 * 0.72;
            if (sc3 > bestScore) {
                bestScore = sc3;
                bestEnt = targetU;
                bestX = targetU.x;
                bestY = targetU.y;
            }
        }

        if (bestEnt) {
            try {
                // Feed the chosen target into native 60 FPS NeoplasmFlyingAI so flight stays silky-smooth!
                var ctrl = (typeof u.controller === "function") ? u.controller() : null;
                if (ctrl && typeof ctrl.target !== "undefined") {
                    ctrl.target = bestEnt;
                    continue;
                }
            } catch (eCtrl) {}
        }
        if (bestX >= 0) {
            var tdx = bestX - u.x;
            var tdy = bestY - u.y;
            var td2 = tdx * tdx + tdy * tdy;
            if (td2 > 26 * 26) {
                try {
                    tmpVec.set(tdx, tdy).setLength((u.type.speed || 2.2) * 0.95);
                    if (typeof u.movePref === "function") u.movePref(tmpVec);
                } catch (eSt) {}
            }
        }
    }
}

var PKT_ASSIM_SYNC = "rm-assim-sync";
var assimNetHooked = false;
var clientInfestOverlays = [];
var assimSyncAccum = 0;
var hadAssimSync = false;

function sendAssimSync(emptyClear) {
    if (!(Vars.net && Vars.net.server())) return;
    var parts = [];
    if (!emptyClear) {
        for (var id in infestById) {
            if (!Object.prototype.hasOwnProperty.call(infestById, id)) continue;
            var st = infestById[id];
            if (!st || !st.build || st.build.dead || st.prog < 0.05) continue;
            parts.push(
                Math.round(st.x) + "," +
                Math.round(st.y) + "," +
                (st.size | 0) + "," +
                Math.max(50, Math.min(1000, Math.round(st.prog * 1000)))
            );
            if (parts.length >= 24) break;
        }
    }
    try {
        if (typeof Call !== "undefined" && typeof Call.clientPacketReliable === "function") {
            Call.clientPacketReliable(PKT_ASSIM_SYNC, parts.join(";"));
        }
    } catch (eNet) {}
}

function applyAssimNetPacket(payload) {
    if (!(Vars.net && Vars.net.client())) return;
    clientInfestOverlays = [];
    if (!payload || payload.length === 0) return;
    var items = String(payload).split(";");
    for (var i = 0; i < items.length && i < 24; i++) {
        var f = items[i].split(",");
        if (f.length < 4) continue;
        var ox = parseFloat(f[0]);
        var oy = parseFloat(f[1]);
        var osz = parseInt(f[2], 10);
        var pm = parseInt(f[3], 10);
        if (isNaN(ox) || isNaN(oy) || isNaN(pm)) continue;
        clientInfestOverlays.push({
            x: ox,
            y: oy,
            size: Math.max(1, osz || 3),
            prog: Math.max(0.05, Math.min(1.0, pm / 1000.0))
        });
    }
}

function initAssimilate() {
    bindInfestedDrawers();
    hookDestructionTakeover();
    if (assimNetHooked) return;
    assimNetHooked = true;
    try {
        if (typeof Vars !== "undefined" && Vars.netClient && typeof Vars.netClient.addPacketHandler === "function") {
            Vars.netClient.addPacketHandler(PKT_ASSIM_SYNC, cons(function(payload) {
                applyAssimNetPacket(payload);
            }));
        }
    } catch (eNet) {}
}

function updateAssimilate() {
    if (!Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;

    var dtSec = Time.delta / 60.0;

    for (var i = captureRings.length - 1; i >= 0; i--) {
        var r = captureRings[i];
        r.radius += dtSec * 165;
        r.alpha = Math.max(0, 1.0 - (r.radius / r.maxRadius));
        if (r.radius >= r.maxRadius) captureRings.splice(i, 1);
    }

    if (Vars.net && Vars.net.client()) return;

    var snap = colonyMod.getSnapshot();
    if (!snap) return;

    var secProfU = campaignMod.isCampaignPacingActive() ? campaignMod.getSectorProfile() : null;
    if (config.assimilateEnabled() && (!secProfU || secProfU.allowAssimilate !== false)) {
        tickAccum += dtSec;
        if (tickAccum >= 0.65) {
            var stepDt = tickAccum;
            tickAccum = 0;
            updateLiveInfestation(snap, stepDt);
        }

        huntAccum += dtSec;
        if (huntAccum >= 0.14) {
            huntAccum = 0;
            updateInfectorHunterSteering(snap);
        }
    }

    sustainAccum += dtSec;
    if (sustainAccum >= 2.0) {
        var susDt = sustainAccum;
        sustainAccum = 0;
        updateInfestedSustenanceAndIndustry(snap, susDt);
    }

    if (Vars.net && Vars.net.server()) {
        assimSyncAccum += dtSec;
        if (assimSyncAccum >= 0.80) {
            assimSyncAccum = 0;
            var hasAnyInf = false;
            for (var ak in infestById) {
                if (Object.prototype.hasOwnProperty.call(infestById, ak) && infestById[ak] && infestById[ak].prog >= 0.05) {
                    hasAnyInf = true;
                    break;
                }
            }
            if (hasAnyInf) {
                sendAssimSync(false);
                hadAssimSync = true;
            } else if (hadAssimSync) {
                sendAssimSync(true);
                hadAssimSync = false;
            }
        }
    }
}

function drawAssimilateEffects() {
    if (!Vars.state.isPlaying()) return;

    try {
        var isClient = !!(Vars.net && Vars.net.client());
        var hasInf = false;
        if (isClient) {
            hasInf = (clientInfestOverlays.length > 0);
        } else {
            for (var k in infestById) {
                if (Object.prototype.hasOwnProperty.call(infestById, k)) {
                    hasInf = true;
                    break;
                }
            }
        }
        if (!hasInf && captureRings.length === 0) return;

        var cam = Core.camera;
        if (!cam) return;
        var camX = cam.position.x;
        var camY = cam.position.y;
        var halfW = cam.width * 0.5 + 96;
        var halfH = cam.height * 0.5 + 96;
        Draw.z(Layer.effect + 1);

        if (isClient) {
            for (var ci = 0; ci < clientInfestOverlays.length; ci++) {
                var cst = clientInfestOverlays[ci];
                if (!cst || cst.prog < 0.05) continue;
                if (Math.abs(cst.x - camX) > halfW || Math.abs(cst.y - camY) > halfH) continue;

                var cRad = cst.size * 4.4 + Math.sin(Time.time / 7.0) * 1.6;
                Draw.color(Pal.neoplasm2);
                Draw.alpha(0.30 + cst.prog * 0.55);
                Lines.stroke(1.6 + cst.prog * 2.2);
                Lines.poly(cst.x, cst.y, 6, cRad, Time.time * 1.4);

                var cBarW = cst.size * 7.5;
                var cBarY = cst.y + cst.size * 4.5 + 4;
                Draw.color(Color.black);
                Draw.alpha(0.65);
                Fill.rect(cst.x, cBarY, cBarW + 2, 4.5);
                Draw.color(cst.prog > 0.72 ? Pal.neoplasm1 : Pal.neoplasm2);
                Draw.alpha(0.95);
                Fill.rect(cst.x - cBarW * 0.5 + (cBarW * cst.prog) * 0.5, cBarY, cBarW * cst.prog, 2.6);
            }
        } else {
            for (var id in infestById) {
                if (!Object.prototype.hasOwnProperty.call(infestById, id)) continue;
                var st = infestById[id];
                if (!st || !st.build || st.build.dead || st.prog < 0.05) continue;
                if (Math.abs(st.x - camX) > halfW || Math.abs(st.y - camY) > halfH) continue;

                // Creeping bio-tethers showing which cords or Spore Infectors are infecting this target!
                if (st.tethers && st.tethers.length > 0) {
                    Draw.color(Pal.neoplasm1);
                    Draw.alpha(0.45 + st.prog * 0.40);
                    Lines.stroke(1.4 + st.prog * 1.2);
                    for (var ti = 0; ti < st.tethers.length; ti++) {
                        var tp = st.tethers[ti];
                        Lines.line(tp.x, tp.y, st.x, st.y);
                    }
                }

                var rad = st.size * 4.4 + Math.sin(Time.time / 7.0) * 1.6;
                Draw.color(Pal.neoplasm2);
                Draw.alpha(0.30 + st.prog * 0.55);
                Lines.stroke(1.6 + st.prog * 2.2);
                Lines.poly(st.x, st.y, 6, rad, Time.time * 1.4);

                var barW = st.size * 7.5;
                var barY = st.y + st.size * 4.5 + 4;
                Draw.color(Color.black);
                Draw.alpha(0.65);
                Fill.rect(st.x, barY, barW + 2, 4.5);
                Draw.color(st.prog > 0.72 ? Pal.neoplasm1 : Pal.neoplasm2);
                Draw.alpha(0.95);
                Fill.rect(st.x - barW * 0.5 + (barW * st.prog) * 0.5, barY, barW * st.prog, 2.6);
            }
        }

        for (var j = 0; j < captureRings.length; j++) {
            var cr = captureRings[j];
            if (Math.abs(cr.x - camX) > halfW || Math.abs(cr.y - camY) > halfH) continue;
            Draw.color(Pal.neoplasm1);
            Draw.alpha(cr.alpha * 0.85);
            Lines.stroke(2.8 * cr.alpha + 0.6);
            Lines.circle(cr.x, cr.y, cr.radius);
        }

        Lines.stroke(1);
        Draw.reset();
    } catch (e) {}
}

function resetWorld() {
    infestById = {};
    clientInfestOverlays = [];
    isolatedSecById = {};
    industryTimerById = {};
    captureRings = [];
    tickAccum = 0;
    sustainAccum = 0;
    huntAccum = 0;
    assimSyncAccum = 0;
    hadAssimSync = false;
}

module.exports = {
    initAssimilate: initAssimilate,
    updateAssimilate: updateAssimilate,
    drawAssimilateEffects: drawAssimilateEffects,
    applyDropInfestationShock: applyDropInfestationShock,
    injectInternalInfestation: injectInternalInfestation,
    isAssimilableBlockName: isAssimilableBlockName,
    resetWorld: resetWorld
};
