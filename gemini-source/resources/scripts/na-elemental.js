// Neoplasm: Living Infection + Apex - Water-Buff / Cryo-Freeze / Thermal Rework (v1.12.0)
// Android-safe bridge, null-guarded liquid comparisons, and round-robin organ batching
// so 3,000+ organ mega-colonies stay smooth on mobile.

var config = require("na-config");
var colonyMod = require("na-colony");
var evoMod = require("na-evolution");

var elCache = {
    ready: false,
    water: null,
    cryofluid: null,
    nitrogen: null,
    cyanogen: null,
    slag: null,
    neoplasm: null,
    wet: null,
    freezing: null,
    burning: null,
    melting: null
};

var tickAccum = 0;
var organCursor = 0;

function safeLiquid(name) {
    try {
        return Vars.content.liquid(name);
    } catch (e) {
        return null;
    }
}

function safeStatus(name) {
    try {
        return Vars.content.statusEffect(name);
    } catch (e) {
        return null;
    }
}

function ensureElementalRefs() {
    if (elCache.ready) return;
    elCache.water = safeLiquid("water");
    elCache.cryofluid = safeLiquid("cryofluid");
    elCache.nitrogen = safeLiquid("nitrogen");
    elCache.cyanogen = safeLiquid("cyanogen");
    elCache.slag = safeLiquid("slag");
    elCache.neoplasm = safeLiquid("neoplasm");

    elCache.wet = safeStatus("wet");
    elCache.freezing = safeStatus("freezing");
    elCache.burning = safeStatus("burning");
    elCache.melting = safeStatus("melting");
    elCache.ready = true;
}

function isLiq(a, target) {
    return a != null && target != null && a === target;
}

function hasStatusSafe(unit, status) {
    if (!unit || !status || !unit.hasEffect) return false;
    try {
        return !!unit.hasEffect(status);
    } catch (e) {
        return false;
    }
}

function getTileAtWorld(wx, wy) {
    try {
        return Vars.world.tileWorld(wx, wy);
    } catch (e) {
        return null;
    }
}

function getPuddleSafe(tile) {
    if (!tile || typeof Puddles === "undefined" || !Puddles.get) return null;
    try {
        return Puddles.get(tile);
    } catch (e) {
        return null;
    }
}

function hasFireAt(tile) {
    if (!tile || typeof Fires === "undefined" || !Fires.has) return false;
    try {
        return !!Fires.has(tile.x, tile.y);
    } catch (e) {
        return false;
    }
}

function depositNeoplasm(tile, amount) {
    if (!tile || !elCache.neoplasm || typeof Puddles === "undefined" || !Puddles.deposit) return;
    try {
        Puddles.deposit(tile, elCache.neoplasm, amount);
    } catch (e) {
        // Ignore
    }
}

function processBioUnits(snap, waterFuel) {
    var units = snap.bioUnits;
    if (!units || units.length === 0) return;

    var refs = colonyMod.refs;
    var frenzy = refs.frenzyStatus;
    var sterile = refs.sterileStatus;
    var antigenPurged = refs.antigenPurgedStatus;
    var naniteDissolve = refs.naniteDissolutionStatus;

    for (var i = 0; i < units.length; i++) {
        var u = units[i];
        if (!u || u.dead) continue;

        var tile = getTileAtWorld(u.x, u.y);
        var pud = getPuddleSafe(tile);
        var pLiq = (pud && pud.amount > 1.0) ? pud.liquid : null;
        var fLiq = (tile && tile.floor && tile.floor()) ? tile.floor().liquidDrop : null;

        var isPurged = hasStatusSafe(u, antigenPurged);
        var isNanite = hasStatusSafe(u, naniteDissolve);
        var purgeAmp = isPurged ? 1.25 : 1.0;

        var isFrozen = hasStatusSafe(u, elCache.freezing) ||
            isLiq(pLiq, elCache.cryofluid) || isLiq(pLiq, elCache.nitrogen) || isLiq(fLiq, elCache.cryofluid);

        var isSterile = hasStatusSafe(u, sterile) ||
            hasStatusSafe(u, elCache.burning) || hasStatusSafe(u, elCache.melting) ||
            isLiq(pLiq, elCache.slag) || isLiq(pLiq, elCache.cyanogen) || isLiq(fLiq, elCache.slag);

        // 1. Thermal / Cyanogen Sterilization Counter (feeds Thermal Evolution & obeys Ablative Heat-Scale!)
        if (isSterile) {
            evoMod.recordPressure(u.team, "thermal", 1.85);
            var tRes = isPurged ? 0 : evoMod.getThermalResist(u.team);
            var tVuln = evoMod.getThermalVulnerability(u.team);
            var tEffMult = Math.max(0.42, (1.0 - tRes) * tVuln) * purgeAmp;
            if ((tRes < 0.50 || isPurged) && frenzy && u.unapply) {
                try { u.unapply(frenzy); } catch (eUn1) {}
            }
            if (isLiq(pLiq, elCache.cyanogen) && sterile) {
                try { u.apply(sterile, Math.round(240 * Math.min(1.35, Math.max(0.45, (1.0 - tRes * 0.65) * tVuln)))); } catch (eSt) {}
                u.damage(Math.max(4, 20 * tEffMult));
            } else if (hasStatusSafe(u, sterile) && (hasStatusSafe(u, elCache.burning) || hasStatusSafe(u, elCache.melting))) {
                u.damage(Math.max(4, 22 * tEffMult));
            }
            continue;
        }

        // 2. Cryofluid / Nitrogen Freeze Counter (feeds Cryo Evolution + obeys Thermal<->Cryo trade-off!)
        if (isFrozen) {
            evoMod.recordPressure(u.team, "cryo", 1.85);
            var cRes = isPurged ? 0 : evoMod.getCryoResist(u.team);
            var cVuln = evoMod.getCryoVulnerability(u.team);
            var cEffMult = Math.max(0.42, (1.0 - cRes) * cVuln) * purgeAmp;
            if ((cRes < 0.50 || isPurged) && frenzy && u.unapply) {
                try { u.unapply(frenzy); } catch (eUn2) {}
            }
            if (elCache.freezing && (isLiq(pLiq, elCache.cryofluid) || isLiq(pLiq, elCache.nitrogen) || isLiq(fLiq, elCache.cryofluid))) {
                try { u.apply(elCache.freezing, Math.round(180 * Math.min(1.40, Math.max(0.42, (1.0 - cRes * 0.70) * cVuln)))); } catch (eFr) {}
            }
            u.damage(Math.max(4, 16 * cEffMult));
            continue;
        }

        // 3. Water Fuels Neoplasm (Vanilla Erekir reaction — suppressed by Antigen Purged or Nanite Dissolution!)
        if (waterFuel && !isPurged && !isNanite) {
            var isWet = hasStatusSafe(u, elCache.wet) || isLiq(pLiq, elCache.water) || isLiq(fLiq, elCache.water);
            if (isWet) {
                var healAmt = Math.min(45, (u.maxHealth || 200) * 0.035);
                if (u.health < u.maxHealth) {
                    u.heal(healAmt);
                }
                if (frenzy) {
                    try { u.apply(frenzy, 240); } catch (eFrz) {}
                }
                if (tile && (isLiq(pLiq, elCache.water) || isLiq(fLiq, elCache.water)) && Math.random() < 0.35) {
                    depositNeoplasm(tile, 10);
                }
            }
        }
    }
}

function processBioOrgans(snap, waterFuel) {
    var builds = snap.allNeoplasmBuilds;
    if (!builds || builds.length === 0) return;

    var refs = colonyMod.refs;
    var cordBlock = refs.cordBlock;
    var count = builds.length;
    var batchSize = Math.min(count, 140);

    for (var step = 0; step < batchSize; step++) {
        var idx = (organCursor + step) % count;
        var b = builds[idx];
        if (!b || b.dead || !b.tile) continue;
        if (b.block === refs.bioPumpBlock || b.block === refs.magmaSpitterBlock || b.block === refs.arkyicDigestorBlock) continue;

        var tile = b.tile;
        var pud = getPuddleSafe(tile);
        var pLiq = (pud && pud.amount > 1.0) ? pud.liquid : null;
        var fLiq = (tile.floor && tile.floor()) ? tile.floor().liquidDrop : null;
        var onFire = hasFireAt(tile);
        if (pLiq == null && fLiq == null && !onFire) continue;

        // 1. Cyanogen / Slag / Fire Sterilization Counter (Thermal Evolution resistant!)
        if (isLiq(pLiq, elCache.cyanogen)) {
            evoMod.recordPressure(b.team, "thermal", 1.2);
            var otRes = evoMod.getThermalResist(b.team);
            var otVuln = evoMod.getThermalVulnerability(b.team);
            try { b.lastThermalHitTime = Time.time; } catch (eTh) {}
            var isCord = (b.block === cordBlock);
            var baseDmg = isCord ? 24 : 16;
            b.damage(Math.max(4, baseDmg * Math.max(0.45, (1.0 - otRes * 0.72) * otVuln)));
            if (isCord && (b.dead || b.health <= 18)) {
                colonyMod.cauterizeTile(tile.x, tile.y, Math.round(360 * (1.0 - otRes * 0.5)));
            }
            if (pud && pud.amount > 1.5) {
                pud.amount = Math.max(0, pud.amount - 2.0);
            }
            continue;
        }
        if (onFire || isLiq(pLiq, elCache.slag) || isLiq(fLiq, elCache.slag)) {
            evoMod.recordPressure(b.team, "thermal", 0.75);
            if (onFire && evoMod.getTraitTier(b.team, "thermal") >= 3) {
                depositNeoplasm(tile, 14);
            }
            continue;
        }

        // 2. Cryofluid / Nitrogen Freeze Counter (Cryo Evolution resistant!)
        if (isLiq(pLiq, elCache.cryofluid) || isLiq(pLiq, elCache.nitrogen) || isLiq(fLiq, elCache.cryofluid)) {
            evoMod.recordPressure(b.team, "cryo", 1.1);
            var ocRes = evoMod.getCryoResist(b.team);
            var ocVuln = evoMod.getCryoVulnerability(b.team);
            var ocMult = Math.max(0.45, (1.0 - ocRes) * ocVuln);
            try {
                if (typeof b.elementalSlowTimer === "number") {
                    b.elementalSlowTimer = Math.max(b.elementalSlowTimer, 150.0 * Math.min(1.40, ocMult));
                }
            } catch (eSl) {}

            if (isLiq(pLiq, elCache.nitrogen)) {
                b.damage(Math.max(3, 10 * ocMult));
                if (pud && pud.amount > 1.5) {
                    pud.amount = Math.max(0, pud.amount - 2.0);
                }
            } else if (isLiq(fLiq, elCache.cryofluid)) {
                b.damage(Math.max(2, 8 * ocMult));
            }
            continue;
        }

        // 3. Water Fuels Neoplasm Organs
        if (waterFuel && (isLiq(pLiq, elCache.water) || isLiq(fLiq, elCache.water))) {
            try {
                if (typeof b.elementalSlowTimer === "number" && b.elementalSlowTimer > 0) {
                    b.elementalSlowTimer = 0;
                }
            } catch (eClr) {}

            var organHeal = Math.max(14, Math.min(34, (b.maxHealth || 120) * 0.05));
            if (b.health < b.maxHealth) {
                b.heal(organHeal);
            }

            if (isLiq(pLiq, elCache.water) && pud && pud.amount > 2.0) {
                pud.amount = Math.max(0, pud.amount - 3.0);
                if (Math.random() < 0.25) {
                    depositNeoplasm(tile, 8);
                    colonyMod.chargeAdrenal(b.team, 0.003);
                }
            } else if (isLiq(fLiq, elCache.water) && Math.random() < 0.08) {
                colonyMod.chargeAdrenal(b.team, 0.002);
            }
        }
    }

    organCursor = (organCursor + batchSize) % count;
}

function updateElemental() {
    if (!Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;
    if ((Vars.net && Vars.net.client())) return;

    ensureElementalRefs();

    tickAccum += Time.delta / 60.0;
    if (tickAccum < 0.85) return;
    tickAccum = 0;

    var snap = colonyMod.getSnapshot();
    if (!snap) return;

    var waterFuel = config.waterFuelEnabled();
    processBioUnits(snap, waterFuel);
    processBioOrgans(snap, waterFuel);
}

function resetWorld() {
    tickAccum = 0;
    organCursor = 0;
}

module.exports = {
    ensureElementalRefs: ensureElementalRefs,
    updateElemental: updateElemental,
    resetWorld: resetWorld
};
