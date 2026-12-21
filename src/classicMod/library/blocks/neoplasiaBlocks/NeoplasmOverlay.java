package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.Events;
import arc.graphics.Color;
import arc.graphics.g2d.*;
import arc.math.Mathf;
import arc.math.geom.Point2;
import arc.util.*;
import classicMod.content.NeoplasmSettings;
import mindustry.Vars;
import mindustry.game.EventType;
import mindustry.game.Team;
import mindustry.gen.Icon;
import mindustry.graphics.Layer;
import mindustry.graphics.Pal;
import mindustry.ui.Fonts;
import mindustry.ui.Styles;

/**
 * Client-side visual & HUD layer for Neoplasm: Living Infection.
 * Renders scorched cauterization tiles, the toggleable Ground vs. Air Death-Avoidance Heatmap
 * & Assault Rally Marker, the collapsible Live Colony Intel HUD panel, and non-intrusive HUD alerts.
 */
public class NeoplasmOverlay {
    private static final Color GROUND_THREAT_COLOR = Color.valueOf("ff5330");
    private static final Color AIR_THREAT_COLOR = Color.valueOf("57d7ff");
    private static final Color CAUTERIZE_COLOR = Color.valueOf("ff8833");

    private static boolean initialized = false;
    private static boolean hudCollapsed = false;
    private static float lastAlertTime = -999f;

    /** Observable telemetry for tests & diagnostics (headless-safe). */
    public static int totalAlertsTriggered = 0;
    public static String lastAlertMessage = "";

    public static void init() {
        if (initialized) return;
        initialized = true;

        Events.on(EventType.ResetEvent.class, e -> lastAlertTime = -999f);
        Events.on(EventType.WorldLoadEvent.class, e -> lastAlertTime = -999f);

        if (!Vars.headless) {
            Events.run(EventType.Trigger.drawOver, NeoplasmOverlay::drawWorldOverlay);
            Events.on(EventType.ClientLoadEvent.class, e -> registerIntelHud());
        }
    }

    /** Builds a compact, collapsible Live Colony Intel HUD widget that auto-hides when no Neoplasm colony exists. */
    private static void registerIntelHud() {
        if (Vars.headless || Vars.ui == null || Vars.ui.hudGroup == null) return;
        Vars.ui.hudGroup.fill(root -> {
            root.name = "neoplasm-intel-hud";
            root.top().left().marginTop(152f).marginLeft(6f);
            root.visible(() -> NeoplasmSettings.intelHud
                    && Vars.state != null && Vars.state.isGame()
                    && Vars.ui != null && Vars.ui.hudfrag != null && Vars.ui.hudfrag.shown
                    && NeoplasmColonyManager.getPrimaryTrackedColony() != null);

            root.table(Styles.black6, box -> {
                box.margin(6f).left();
                box.table(header -> {
                    header.left();
                    header.label(() -> {
                        var s = NeoplasmColonyManager.getPrimaryTrackedColony();
                        if (s == null) return "";
                        boolean own = Vars.player != null && Vars.player.team() == s.team;
                        String title = own
                                ? Core.bundle.get("hud.neoplasm.own-title", "[#92dd7e]Your Colony[]")
                                : Core.bundle.get("hud.neoplasm.enemy-title", "[#cd6240]Neoplasm Intel[]");
                        return title + " [lightgray]S" + s.stage + "[]";
                    }).left().padRight(8f);
                    header.button("-", Styles.cleart, () -> hudCollapsed = !hudCollapsed)
                            .update(b -> b.setText(hudCollapsed ? "+" : "-"))
                            .size(24f, 22f).right();
                }).growX().row();

                box.collapser(body -> {
                    body.left().defaults().left().padTop(2f);
                    body.label(() -> {
                        var s = NeoplasmColonyManager.getPrimaryTrackedColony();
                        if (s == null) return "";
                        if (s.evoSummaryLine != null && !s.evoSummaryLine.isEmpty()) {
                            return s.evoSummaryLine;
                        }
                        int strain = NeoplasmColonyManager.getEffectiveStrain(s.team);
                        int adapt = NeoplasmColonyManager.getAdaptationMode(s.team);
                        return "[#c370c9]" + NeoplasmColonyManager.getStrainLabel(strain) + "[] [gray]|[] [#8ead44]"
                                + NeoplasmColonyManager.getAdaptationLabel(adapt) + "[]";
                    }).fontScale(0.86f).row();

                    body.collapser(tRow -> {
                        tRow.left();
                        tRow.label(() -> {
                            var s = NeoplasmColonyManager.getPrimaryTrackedColony();
                            return (s != null && s.evoTiersLine != null) ? s.evoTiersLine : "";
                        }).fontScale(0.78f).left();
                    }, () -> {
                        var s = NeoplasmColonyManager.getPrimaryTrackedColony();
                        return s != null && s.evoTiersLine != null && !s.evoTiersLine.isEmpty();
                    }).left().row();

                    body.label(() -> {
                        var s = NeoplasmColonyManager.getPrimaryTrackedColony();
                        if (s == null) return "";
                        return "Hearts: [accent]" + s.hearts + "[]  Organs: [white]" + s.totalOrgans + "[]";
                    }).fontScale(0.86f).row();

                    body.label(() -> {
                        var s = NeoplasmColonyManager.getPrimaryTrackedColony();
                        if (s == null) return "";
                        int cap = s.unitBudget();
                        String status;
                        if (s.isAdrenalActive()) {
                            status = "[scarlet]ADRENAL " + Math.max(1, Math.round(s.adrenalTime / 60f)) + "s[]";
                        } else if (s.waveDirective == 2) {
                            status = "[#cd6240]ASSAULT (CMD)[]";
                        } else if (s.waveDirective == 1) {
                            status = "[#8ead44]HOLDING[]";
                        } else if (s.rallyPhase != null && !s.rallyPhase.isEmpty()) {
                            if ("DEFEND".equals(s.rallyPhase)) {
                                status = "[#ff6b6b]DEFEND HEART[]";
                            } else if ("ASSAULT".equals(s.rallyPhase)) {
                                status = "[#cd6240]ASSAULT[]";
                            } else if ("REGROUP".equals(s.rallyPhase)) {
                                status = "[#8ead44]REGROUP[]";
                            } else {
                                int tgt = Math.max(1, s.rallyTargetSize > 0 ? s.rallyTargetSize : s.rallyThreshold());
                                status = "[#fbc0ff]MUSTER " + s.rallyMustered + "/" + tgt + "[]";
                            }
                        } else if (s.isAssaultActive() && NeoplasmSettings.coordinatedAssaults) {
                            status = "[#cd6240]ASSAULT " + Math.max(1, Math.round(s.assaultTime / 60f)) + "s[]";
                        } else {
                            status = "[lightgray]Rally " + s.combatUnits + "/" + s.rallyThreshold() + "[]";
                        }
                        return "Brood: [white]" + s.team.data().unitCount + "/" + cap + "[]  " + status;
                    }).fontScale(0.86f).row();

                    body.collapser(aRow -> {
                        aRow.left();
                        aRow.label(() -> {
                            var s = NeoplasmColonyManager.getPrimaryTrackedColony();
                            return (s != null && s.intelAlertLine != null) ? s.intelAlertLine : "";
                        }).fontScale(0.78f).left();
                    }, () -> {
                        var s = NeoplasmColonyManager.getPrimaryTrackedColony();
                        return s != null && s.intelAlertLine != null && !s.intelAlertLine.isEmpty();
                    }).left().row();
                }, () -> !hudCollapsed).left();
            }).left();
        });
    }

    private static String stageTag(NeoplasmColonyManager.ColonyState s) {
        int st = s.stage;
        if (st >= 4) return "S4:Apex";
        float pct;
        if (st <= 1) {
            float pD = Math.min(1f, s.drills / 2f);
            float pS = Math.min(1f, s.spawners / 3f);
            float pC = Math.min(1f, s.crafters / 1f);
            float pO = Math.min(1f, s.totalOrgans / 100f);
            pct = (pD + pS + pC + pO) * 25f;
            return "S1:Vascular " + Math.min(99, Math.round(pct)) + "%";
        }
        if (st == 2) {
            float pH = Math.min(1f, s.hearts / 2f);
            float pC = Math.min(1f, s.crafters / 2f);
            float pS = Math.min(1f, s.spawners / 6f);
            float pD = Math.min(1f, s.drills / 5f);
            float pO = Math.min(1f, s.totalOrgans / 200f);
            pct = (pH + pC + pS + pD + pO) * 20f;
            return "S2:Skirmish " + Math.min(99, Math.round(pct)) + "%";
        }
        float pH = Math.min(1f, s.hearts / 3f);
        float pC = Math.min(1f, s.crafters / 2f);
        float pS = Math.min(1f, s.spawners / 9f);
        float pD = Math.min(1f, s.drills / 8f);
        float pO = Math.min(1f, s.totalOrgans / 340f);
        pct = (pH + pC + pS + pD + pO) * 20f;
        return "S3:Siege " + Math.min(99, Math.round(pct)) + "%";
    }

    /** Formats a concise status summary string (used by HUD diagnostics & tests). */
    public static String formatIntelSummary(Team team) {
        var s = NeoplasmColonyManager.get(team);
        if (s == null) return "";
        String alertPart = (s.intelAlertLine != null && !s.intelAlertLine.isEmpty()) ? (" | " + s.intelAlertLine) : "";
        String rallyPart = (s.rallyPhase != null && !s.rallyPhase.isEmpty()) ? (" | Rally=" + s.rallyPhase) : "";
        if (s.evoSummaryLine != null && !s.evoSummaryLine.isEmpty()) {
            String tiers = (s.evoTiersLine != null && !s.evoTiersLine.isEmpty()) ? (" | " + s.evoTiersLine) : "";
            return stageTag(s) + " | " + s.evoSummaryLine + tiers + rallyPart + alertPart
                    + " | Hearts=" + s.hearts + " Organs=" + s.totalOrgans
                    + " Brood=" + s.team.data().unitCount + "/" + s.unitBudget();
        }
        int strain = NeoplasmColonyManager.getEffectiveStrain(team);
        int adapt = NeoplasmColonyManager.getAdaptationMode(team);
        return stageTag(s) + " | " + NeoplasmColonyManager.getStrainLabel(strain)
                + " | " + NeoplasmColonyManager.getAdaptationLabel(adapt) + rallyPart + alertPart
                + " | Hearts=" + s.hearts + " Organs=" + s.totalOrgans
                + " Brood=" + s.team.data().unitCount + "/" + s.unitBudget();
    }

    /**
     * Dispatches a non-intrusive HUD alert toast (and records telemetry headlessly).
     */
    public static void notifyEvent(Team team, String message, boolean urgent) {
        if (message == null || message.isEmpty()) return;
        if (!NeoplasmSettings.colonyAlerts) return;

        float now = Time.time;
        if (!urgent && now - lastAlertTime < 360f) return;
        lastAlertTime = now;
        totalAlertsTriggered++;
        lastAlertMessage = message;

        if (Vars.headless || Vars.ui == null || Vars.ui.hudfrag == null) return;
        try {
            Vars.ui.hudfrag.showToast(Icon.warning, urgent ? 4.5f : 3.2f, message);
        } catch (Throwable ignored) {
            // Safe fallback on stripped/custom clients
        }
    }

    public static void drawWorldOverlay() {
        if (Vars.headless || Vars.world == null || Core.camera == null || Vars.state == null || !Vars.state.isGame()) {
            return;
        }

        Core.camera.bounds(Tmp.r1);
        float minX = Tmp.r1.x - 16f;
        float minY = Tmp.r1.y - 16f;
        float maxX = Tmp.r1.x + Tmp.r1.width + 16f;
        float maxY = Tmp.r1.y + Tmp.r1.height + 16f;

        drawCauterizedTiles(minX, minY, maxX, maxY);

        if (NeoplasmSettings.tacticalOverlay) {
            drawTacticalThreatOverlay(minX, minY, maxX, maxY);
        }
    }

    private static void drawCauterizedTiles(float minX, float minY, float maxX, float maxY) {
        if (!NeoplasmSettings.elementalCounterplay) return;
        var map = NeoplasmColonyManager.getCauterizedTiles();
        if (map == null || map.size == 0) return;

        float now = Time.time;
        Draw.z(Layer.blockUnder + 0.06f);
        var entries = map.entries();
        while (entries.hasNext) {
            var entry = entries.next();
            float remaining = entry.value - now;
            if (remaining <= 0f) continue;

            int tx = Point2.x(entry.key);
            int ty = Point2.y(entry.key);
            float wx = tx * Vars.tilesize;
            float wy = ty * Vars.tilesize;
            if (wx < minX || wx > maxX || wy < minY || wy > maxY) continue;

            float frac = Mathf.clamp(remaining / NeoplasmColonyManager.CAUTERIZE_DURATION);
            float flicker = 0.78f + Mathf.absin(Time.time + tx * 7f + ty * 13f, 8f, 0.22f);

            // Charred scorch smudge + faint glowing ember rim showing cords cannot regrow here yet.
            Draw.color(Color.black, 0.28f * frac);
            Fill.rect(wx, wy, Vars.tilesize * 0.92f, Vars.tilesize * 0.92f);

            Lines.stroke(0.8f);
            Draw.color(CAUTERIZE_COLOR, 0.42f * frac * flicker);
            Lines.rect(wx - 3.4f, wy - 3.4f, 6.8f, 6.8f);
        }
        Draw.reset();
    }

    private static void drawTacticalThreatOverlay(float minX, float minY, float maxX, float maxY) {
        int gridW = NeoplasmColonyManager.getGridW();
        int gridH = NeoplasmColonyManager.getGridH();
        int cellShift = NeoplasmColonyManager.getCellShift();
        float cellSize = Vars.tilesize * (1 << cellShift);

        int minCx = Mathf.clamp((int) (minX / cellSize), 0, Math.max(0, gridW - 1));
        int maxCx = Mathf.clamp((int) (maxX / cellSize), 0, Math.max(0, gridW - 1));
        int minCy = Mathf.clamp((int) (minY / cellSize), 0, Math.max(0, gridH - 1));
        int maxCy = Mathf.clamp((int) (maxY / cellSize), 0, Math.max(0, gridH - 1));

        Draw.z(Layer.overlayUI);
        float pulse = 0.85f + Mathf.absin(Time.time, 12f, 0.15f);

        NeoplasmColonyManager.forEachActiveColony(state -> {
            float[] ground = state.groundThreat;
            float[] air = state.airThreat;
            if (ground != null && air != null) {
                for (int cy = minCy; cy <= maxCy; cy++) {
                    int rowOff = cy * gridW;
                    float wy = (cy + 0.5f) * cellSize - Vars.tilesize * 0.5f;
                    for (int cx = minCx; cx <= maxCx; cx++) {
                        int idx = cx + rowOff;
                        if (idx < 0 || idx >= ground.length) continue;

                        float gt = ground[idx];
                        float at = idx < air.length ? air[idx] : 0f;
                        if (gt <= 0.25f && at <= 0.25f) continue;

                        float wx = (cx + 0.5f) * cellSize - Vars.tilesize * 0.5f;

                        if (gt > 0.25f) {
                            float frac = Mathf.clamp(gt / NeoplasmColonyManager.MAX_THREAT);
                            Draw.color(GROUND_THREAT_COLOR, (0.10f + frac * 0.34f) * pulse);
                            Fill.rect(wx, wy, cellSize - 1.5f, cellSize - 1.5f);
                            if (gt >= 3.5f) {
                                Lines.stroke(0.9f);
                                Draw.color(GROUND_THREAT_COLOR, 0.45f + frac * 0.35f);
                                Lines.rect(wx - cellSize * 0.5f + 1f, wy - cellSize * 0.5f + 1f, cellSize - 2f, cellSize - 2f);
                            }
                        }

                        if (at > 0.25f) {
                            float frac = Mathf.clamp(at / NeoplasmColonyManager.MAX_THREAT);
                            Lines.stroke(1.1f + frac * 0.9f);
                            Draw.color(AIR_THREAT_COLOR, (0.24f + frac * 0.52f) * pulse);
                            Lines.poly(wx, wy, 4, cellSize * 0.38f + frac * 2f, 45f);
                        }
                    }
                }
            }

            // Draw Assault Rally Point / Active Wave Beacon
            if (state.rallyX >= minX - 48f && state.rallyX <= maxX + 48f
                    && state.rallyY >= minY - 48f && state.rallyY <= maxY + 48f) {
                boolean assaulting = state.isAssaultActive();
                boolean adrenal = state.isAdrenalActive();
                Color markerColor = adrenal ? Pal.redLight : (assaulting ? Pal.neoplasm1 : Pal.neoplasm2);

                float ringRad = 18f + Mathf.absin(Time.time, assaulting ? 6f : 14f, 6f);
                Lines.stroke(assaulting ? 2.2f : 1.5f);
                Draw.color(markerColor, 0.8f);
                Lines.circle(state.rallyX, state.rallyY, ringRad);
                Lines.stroke(1.1f);
                Lines.circle(state.rallyX, state.rallyY, 8f);

                // Crosshair ticks
                for (int i = 0; i < 4; i++) {
                    float a = i * 90f + (assaulting ? Time.time * 1.5f : 0f);
                    float x1 = state.rallyX + Mathf.cosDeg(a) * (ringRad - 4f);
                    float y1 = state.rallyY + Mathf.sinDeg(a) * (ringRad - 4f);
                    float x2 = state.rallyX + Mathf.cosDeg(a) * (ringRad + 6f);
                    float y2 = state.rallyY + Mathf.sinDeg(a) * (ringRad + 6f);
                    Lines.line(x1, y1, x2, y2);
                }

                // World-space tactical label showing 5-axis adaptation stance
                int adapt = NeoplasmColonyManager.getAdaptationMode(state.team);
                String adaptTag = adapt != NeoplasmColonyManager.ADAPT_BALANCED
                        ? " [" + NeoplasmColonyManager.getAdaptationLabel(adapt).toUpperCase() + "]"
                        : "";
                String label;
                if (adrenal) {
                    label = "ADRENAL SURGE S" + state.stage + adaptTag;
                } else if (assaulting && NeoplasmSettings.coordinatedAssaults) {
                    int secs = Math.max(1, Math.round(state.assaultTime / 60f));
                    label = "ASSAULT " + secs + "s (S" + state.stage + ")" + adaptTag;
                } else {
                    label = "RALLY " + state.combatUnits + "/" + state.rallyThreshold() + " (S" + state.stage + ")" + adaptTag;
                }

                drawWorldLabel(label, state.rallyX, state.rallyY + ringRad + 10f, markerColor);
            }
        });

        Draw.reset();
    }

    private static void drawWorldLabel(String text, float wx, float wy, Color color) {
        Font font = Fonts.outline;
        if (font == null) return;
        boolean ints = font.usesIntegerPositions();
        font.setUseIntegerPositions(false);
        float prevScaleX = font.getData().scaleX;
        float prevScaleY = font.getData().scaleY;
        font.getData().setScale(0.24f);
        font.setColor(color);
        font.draw(text, wx, wy, Align.center);
        font.setColor(Color.white);
        font.getData().setScale(prevScaleX, prevScaleY);
        font.setUseIntegerPositions(ints);
    }
}
