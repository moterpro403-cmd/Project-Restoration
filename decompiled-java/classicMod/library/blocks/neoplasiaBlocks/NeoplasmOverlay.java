/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.Core
 *  arc.Events
 *  arc.func.Cons
 *  arc.graphics.Color
 *  arc.graphics.g2d.Draw
 *  arc.graphics.g2d.Fill
 *  arc.graphics.g2d.Font
 *  arc.graphics.g2d.Lines
 *  arc.math.Mathf
 *  arc.math.geom.Point2
 *  arc.scene.style.Drawable
 *  arc.struct.IntFloatMap
 *  arc.struct.IntFloatMap$Entries
 *  arc.struct.IntFloatMap$Entry
 *  arc.util.Time
 *  arc.util.Tmp
 *  mindustry.Vars
 *  mindustry.game.EventType$ClientLoadEvent
 *  mindustry.game.EventType$ResetEvent
 *  mindustry.game.EventType$Trigger
 *  mindustry.game.EventType$WorldLoadEvent
 *  mindustry.game.Team
 *  mindustry.gen.Icon
 *  mindustry.graphics.Pal
 *  mindustry.ui.Fonts
 *  mindustry.ui.Styles
 */
package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.Events;
import arc.func.Cons;
import arc.graphics.Color;
import arc.graphics.g2d.Draw;
import arc.graphics.g2d.Fill;
import arc.graphics.g2d.Font;
import arc.graphics.g2d.Lines;
import arc.math.Mathf;
import arc.math.geom.Point2;
import arc.scene.style.Drawable;
import arc.struct.IntFloatMap;
import arc.util.Time;
import arc.util.Tmp;
import classicMod.content.NeoplasmSettings;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import mindustry.Vars;
import mindustry.game.EventType;
import mindustry.game.Team;
import mindustry.gen.Icon;
import mindustry.graphics.Pal;
import mindustry.ui.Fonts;
import mindustry.ui.Styles;

public class NeoplasmOverlay {
    private static final Color GROUND_THREAT_COLOR = Color.valueOf((String)"ff5330");
    private static final Color AIR_THREAT_COLOR = Color.valueOf((String)"57d7ff");
    private static final Color CAUTERIZE_COLOR = Color.valueOf((String)"ff8833");
    private static boolean initialized = false;
    private static boolean hudCollapsed = false;
    private static float lastAlertTime = -999.0f;
    public static int totalAlertsTriggered = 0;
    public static String lastAlertMessage = "";

    public static void init() {
        if (initialized) {
            return;
        }
        initialized = true;
        Events.on(EventType.ResetEvent.class, e -> {
            lastAlertTime = -999.0f;
        });
        Events.on(EventType.WorldLoadEvent.class, e -> {
            lastAlertTime = -999.0f;
        });
        if (!Vars.headless) {
            Events.run((Object)EventType.Trigger.drawOver, NeoplasmOverlay::drawWorldOverlay);
            Events.on(EventType.ClientLoadEvent.class, e -> NeoplasmOverlay.registerIntelHud());
        }
    }

    private static void registerIntelHud() {
        if (Vars.headless || Vars.ui == null || Vars.ui.hudGroup == null) {
            return;
        }
        Vars.ui.hudGroup.fill(root -> {
            root.name = "neoplasm-intel-hud";
            root.top().left().marginTop(152.0f).marginLeft(6.0f);
            root.visible(() -> NeoplasmSettings.intelHud && Vars.state != null && Vars.state.isGame() && Vars.ui != null && Vars.ui.hudfrag != null && Vars.ui.hudfrag.shown && NeoplasmColonyManager.getPrimaryTrackedColony() != null);
            root.table(Styles.black6, box -> {
                box.margin(6.0f).left();
                box.table(header -> {
                    header.left();
                    header.label(() -> {
                        NeoplasmColonyManager.ColonyState s = NeoplasmColonyManager.getPrimaryTrackedColony();
                        if (s == null) {
                            return "";
                        }
                        boolean own = Vars.player != null && Vars.player.team() == s.team;
                        String title = own ? Core.bundle.get("hud.neoplasm.own-title", "[#92dd7e]Your Colony[]") : Core.bundle.get("hud.neoplasm.enemy-title", "[#cd6240]Neoplasm Intel[]");
                        return title + " [lightgray]S" + s.stage + "[]";
                    }).left().padRight(8.0f);
                    header.button("-", Styles.cleart, () -> {
                        hudCollapsed = !hudCollapsed;
                    }).update(b -> b.setText(hudCollapsed ? "+" : "-")).size(24.0f, 22.0f).right();
                }).growX().row();
                box.collapser(body -> {
                    body.left().defaults().left().padTop(2.0f);
                    body.label(() -> {
                        NeoplasmColonyManager.ColonyState s = NeoplasmColonyManager.getPrimaryTrackedColony();
                        if (s == null) {
                            return "";
                        }
                        if (s.evoSummaryLine != null && !s.evoSummaryLine.isEmpty()) {
                            return s.evoSummaryLine;
                        }
                        int strain = NeoplasmColonyManager.getEffectiveStrain(s.team);
                        int adapt = NeoplasmColonyManager.getAdaptationMode(s.team);
                        return "[#c370c9]" + NeoplasmColonyManager.getStrainLabel(strain) + "[] [gray]|[] [#8ead44]" + NeoplasmColonyManager.getAdaptationLabel(adapt) + "[]";
                    }).fontScale(0.86f).row();
                    body.collapser(tRow -> {
                        tRow.left();
                        tRow.label(() -> {
                            NeoplasmColonyManager.ColonyState s = NeoplasmColonyManager.getPrimaryTrackedColony();
                            return s != null && s.evoTiersLine != null ? s.evoTiersLine : "";
                        }).fontScale(0.78f).left();
                    }, () -> {
                        NeoplasmColonyManager.ColonyState s = NeoplasmColonyManager.getPrimaryTrackedColony();
                        return s != null && s.evoTiersLine != null && !s.evoTiersLine.isEmpty();
                    }).left().row();
                    body.label(() -> {
                        NeoplasmColonyManager.ColonyState s = NeoplasmColonyManager.getPrimaryTrackedColony();
                        if (s == null) {
                            return "";
                        }
                        return "Hearts: [accent]" + s.hearts + "[]  Organs: [white]" + s.totalOrgans + "[]";
                    }).fontScale(0.86f).row();
                    body.label(() -> {
                        String status;
                        NeoplasmColonyManager.ColonyState s = NeoplasmColonyManager.getPrimaryTrackedColony();
                        if (s == null) {
                            return "";
                        }
                        int cap = s.unitBudget();
                        if (s.isAdrenalActive()) {
                            status = "[scarlet]ADRENAL " + Math.max(1, Math.round(s.adrenalTime / 60.0f)) + "s[]";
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
                        } else {
                            status = s.isAssaultActive() && NeoplasmSettings.coordinatedAssaults ? "[#cd6240]ASSAULT " + Math.max(1, Math.round(s.assaultTime / 60.0f)) + "s[]" : "[lightgray]Rally " + s.combatUnits + "/" + s.rallyThreshold() + "[]";
                        }
                        return "Brood: [white]" + s.team.data().unitCount + "/" + cap + "[]  " + status;
                    }).fontScale(0.86f).row();
                    body.collapser(aRow -> {
                        aRow.left();
                        aRow.label(() -> {
                            NeoplasmColonyManager.ColonyState s = NeoplasmColonyManager.getPrimaryTrackedColony();
                            return s != null && s.intelAlertLine != null ? s.intelAlertLine : "";
                        }).fontScale(0.78f).left();
                    }, () -> {
                        NeoplasmColonyManager.ColonyState s = NeoplasmColonyManager.getPrimaryTrackedColony();
                        return s != null && s.intelAlertLine != null && !s.intelAlertLine.isEmpty();
                    }).left().row();
                }, () -> !hudCollapsed).left();
            }).left();
        });
    }

    private static String stageTag(NeoplasmColonyManager.ColonyState s) {
        int st = s.stage;
        if (st >= 4) {
            return "S4:Apex";
        }
        if (st <= 1) {
            float pD = Math.min(1.0f, (float)s.drills / 2.0f);
            float pS = Math.min(1.0f, (float)s.spawners / 3.0f);
            float pC = Math.min(1.0f, (float)s.crafters / 1.0f);
            float pO = Math.min(1.0f, (float)s.totalOrgans / 100.0f);
            float pct = (pD + pS + pC + pO) * 25.0f;
            return "S1:Vascular " + Math.min(99, Math.round(pct)) + "%";
        }
        if (st == 2) {
            float pH = Math.min(1.0f, (float)s.hearts / 2.0f);
            float pC = Math.min(1.0f, (float)s.crafters / 2.0f);
            float pS = Math.min(1.0f, (float)s.spawners / 6.0f);
            float pD = Math.min(1.0f, (float)s.drills / 5.0f);
            float pO = Math.min(1.0f, (float)s.totalOrgans / 200.0f);
            float pct = (pH + pC + pS + pD + pO) * 20.0f;
            return "S2:Skirmish " + Math.min(99, Math.round(pct)) + "%";
        }
        float pH = Math.min(1.0f, (float)s.hearts / 3.0f);
        float pC = Math.min(1.0f, (float)s.crafters / 2.0f);
        float pS = Math.min(1.0f, (float)s.spawners / 9.0f);
        float pD = Math.min(1.0f, (float)s.drills / 8.0f);
        float pO = Math.min(1.0f, (float)s.totalOrgans / 340.0f);
        float pct = (pH + pC + pS + pD + pO) * 20.0f;
        return "S3:Siege " + Math.min(99, Math.round(pct)) + "%";
    }

    public static String formatIntelSummary(Team team) {
        String rallyPart;
        NeoplasmColonyManager.ColonyState s = NeoplasmColonyManager.get(team);
        if (s == null) {
            return "";
        }
        String alertPart = s.intelAlertLine != null && !s.intelAlertLine.isEmpty() ? " | " + s.intelAlertLine : "";
        String string = rallyPart = s.rallyPhase != null && !s.rallyPhase.isEmpty() ? " | Rally=" + s.rallyPhase : "";
        if (s.evoSummaryLine != null && !s.evoSummaryLine.isEmpty()) {
            String tiers = s.evoTiersLine != null && !s.evoTiersLine.isEmpty() ? " | " + s.evoTiersLine : "";
            return NeoplasmOverlay.stageTag(s) + " | " + s.evoSummaryLine + tiers + rallyPart + alertPart + " | Hearts=" + s.hearts + " Organs=" + s.totalOrgans + " Brood=" + s.team.data().unitCount + "/" + s.unitBudget();
        }
        int strain = NeoplasmColonyManager.getEffectiveStrain(team);
        int adapt = NeoplasmColonyManager.getAdaptationMode(team);
        return NeoplasmOverlay.stageTag(s) + " | " + NeoplasmColonyManager.getStrainLabel(strain) + " | " + NeoplasmColonyManager.getAdaptationLabel(adapt) + rallyPart + alertPart + " | Hearts=" + s.hearts + " Organs=" + s.totalOrgans + " Brood=" + s.team.data().unitCount + "/" + s.unitBudget();
    }

    public static void notifyEvent(Team team, String message, boolean urgent) {
        if (message == null || message.isEmpty()) {
            return;
        }
        if (!NeoplasmSettings.colonyAlerts) {
            return;
        }
        float now = Time.time;
        if (!urgent && now - lastAlertTime < 360.0f) {
            return;
        }
        lastAlertTime = now;
        ++totalAlertsTriggered;
        lastAlertMessage = message;
        if (Vars.headless || Vars.ui == null || Vars.ui.hudfrag == null) {
            return;
        }
        try {
            Vars.ui.hudfrag.showToast((Drawable)Icon.warning, urgent ? 4.5f : 3.2f, message);
        }
        catch (Throwable throwable) {
            // empty catch block
        }
    }

    public static void drawWorldOverlay() {
        if (Vars.headless || Vars.world == null || Core.camera == null || Vars.state == null || !Vars.state.isGame()) {
            return;
        }
        Core.camera.bounds(Tmp.r1);
        float minX = Tmp.r1.x - 16.0f;
        float minY = Tmp.r1.y - 16.0f;
        float maxX = Tmp.r1.x + Tmp.r1.width + 16.0f;
        float maxY = Tmp.r1.y + Tmp.r1.height + 16.0f;
        NeoplasmOverlay.drawCauterizedTiles(minX, minY, maxX, maxY);
        if (NeoplasmSettings.tacticalOverlay) {
            NeoplasmOverlay.drawTacticalThreatOverlay(minX, minY, maxX, maxY);
        }
    }

    private static void drawCauterizedTiles(float minX, float minY, float maxX, float maxY) {
        if (!NeoplasmSettings.elementalCounterplay) {
            return;
        }
        IntFloatMap map = NeoplasmColonyManager.getCauterizedTiles();
        if (map == null || map.size == 0) {
            return;
        }
        float now = Time.time;
        Draw.z((float)29.56f);
        IntFloatMap.Entries entries = map.entries();
        while (entries.hasNext) {
            IntFloatMap.Entry entry = entries.next();
            float remaining = entry.value - now;
            if (remaining <= 0.0f) continue;
            short tx = Point2.x((int)entry.key);
            short ty = Point2.y((int)entry.key);
            float wx = tx * 8;
            float wy = ty * 8;
            if (wx < minX || wx > maxX || wy < minY || wy > maxY) continue;
            float frac = Mathf.clamp((float)(remaining / 900.0f));
            float flicker = 0.78f + Mathf.absin((float)(Time.time + (float)tx * 7.0f + (float)ty * 13.0f), (float)8.0f, (float)0.22f);
            Draw.color((Color)Color.black, (float)(0.28f * frac));
            Fill.rect((float)wx, (float)wy, (float)7.36f, (float)7.36f);
            Lines.stroke((float)0.8f);
            Draw.color((Color)CAUTERIZE_COLOR, (float)(0.42f * frac * flicker));
            Lines.rect((float)(wx - 3.4f), (float)(wy - 3.4f), (float)6.8f, (float)6.8f);
        }
        Draw.reset();
    }

    private static void drawTacticalThreatOverlay(float minX, float minY, float maxX, float maxY) {
        int gridW = NeoplasmColonyManager.getGridW();
        int gridH = NeoplasmColonyManager.getGridH();
        int cellShift = NeoplasmColonyManager.getCellShift();
        float cellSize = 8 * (1 << cellShift);
        int minCx = Mathf.clamp((int)((int)(minX / cellSize)), (int)0, (int)Math.max(0, gridW - 1));
        int maxCx = Mathf.clamp((int)((int)(maxX / cellSize)), (int)0, (int)Math.max(0, gridW - 1));
        int minCy = Mathf.clamp((int)((int)(minY / cellSize)), (int)0, (int)Math.max(0, gridH - 1));
        int maxCy = Mathf.clamp((int)((int)(maxY / cellSize)), (int)0, (int)Math.max(0, gridH - 1));
        Draw.z((float)120.0f);
        float pulse = 0.85f + Mathf.absin((float)Time.time, (float)12.0f, (float)0.15f);
        NeoplasmColonyManager.forEachActiveColony((Cons<NeoplasmColonyManager.ColonyState>)((Cons)state -> {
            float[] ground = state.groundThreat;
            float[] air = state.airThreat;
            if (ground != null && air != null) {
                for (int cy = minCy; cy <= maxCy; ++cy) {
                    int rowOff = cy * gridW;
                    float wy = ((float)cy + 0.5f) * cellSize - 4.0f;
                    for (int cx = minCx; cx <= maxCx; ++cx) {
                        float frac;
                        float at;
                        int idx = cx + rowOff;
                        if (idx < 0 || idx >= ground.length) continue;
                        float gt = ground[idx];
                        float f = at = idx < air.length ? air[idx] : 0.0f;
                        if (gt <= 0.25f && at <= 0.25f) continue;
                        float wx = ((float)cx + 0.5f) * cellSize - 4.0f;
                        if (gt > 0.25f) {
                            frac = Mathf.clamp((float)(gt / 14.0f));
                            Draw.color((Color)GROUND_THREAT_COLOR, (float)((0.1f + frac * 0.34f) * pulse));
                            Fill.rect((float)wx, (float)wy, (float)(cellSize - 1.5f), (float)(cellSize - 1.5f));
                            if (gt >= 3.5f) {
                                Lines.stroke((float)0.9f);
                                Draw.color((Color)GROUND_THREAT_COLOR, (float)(0.45f + frac * 0.35f));
                                Lines.rect((float)(wx - cellSize * 0.5f + 1.0f), (float)(wy - cellSize * 0.5f + 1.0f), (float)(cellSize - 2.0f), (float)(cellSize - 2.0f));
                            }
                        }
                        if (!(at > 0.25f)) continue;
                        frac = Mathf.clamp((float)(at / 14.0f));
                        Lines.stroke((float)(1.1f + frac * 0.9f));
                        Draw.color((Color)AIR_THREAT_COLOR, (float)((0.24f + frac * 0.52f) * pulse));
                        Lines.poly((float)wx, (float)wy, (int)4, (float)(cellSize * 0.38f + frac * 2.0f), (float)45.0f);
                    }
                }
            }
            if (state.rallyX >= minX - 48.0f && state.rallyX <= maxX + 48.0f && state.rallyY >= minY - 48.0f && state.rallyY <= maxY + 48.0f) {
                String label;
                String adaptTag;
                boolean assaulting = state.isAssaultActive();
                boolean adrenal = state.isAdrenalActive();
                Color markerColor = adrenal ? Pal.redLight : (assaulting ? Pal.neoplasm1 : Pal.neoplasm2);
                float ringRad = 18.0f + Mathf.absin((float)Time.time, (float)(assaulting ? 6.0f : 14.0f), (float)6.0f);
                Lines.stroke((float)(assaulting ? 2.2f : 1.5f));
                Draw.color((Color)markerColor, (float)0.8f);
                Lines.circle((float)state.rallyX, (float)state.rallyY, (float)ringRad);
                Lines.stroke((float)1.1f);
                Lines.circle((float)state.rallyX, (float)state.rallyY, (float)8.0f);
                for (int i = 0; i < 4; ++i) {
                    float a = (float)i * 90.0f + (assaulting ? Time.time * 1.5f : 0.0f);
                    float x1 = state.rallyX + Mathf.cosDeg((float)a) * (ringRad - 4.0f);
                    float y1 = state.rallyY + Mathf.sinDeg((float)a) * (ringRad - 4.0f);
                    float x2 = state.rallyX + Mathf.cosDeg((float)a) * (ringRad + 6.0f);
                    float y2 = state.rallyY + Mathf.sinDeg((float)a) * (ringRad + 6.0f);
                    Lines.line((float)x1, (float)y1, (float)x2, (float)y2);
                }
                int adapt = NeoplasmColonyManager.getAdaptationMode(state.team);
                String string = adaptTag = adapt != 0 ? " [" + NeoplasmColonyManager.getAdaptationLabel(adapt).toUpperCase() + "]" : "";
                if (adrenal) {
                    label = "ADRENAL SURGE S" + state.stage + adaptTag;
                } else if (assaulting && NeoplasmSettings.coordinatedAssaults) {
                    int secs = Math.max(1, Math.round(state.assaultTime / 60.0f));
                    label = "ASSAULT " + secs + "s (S" + state.stage + ")" + adaptTag;
                } else {
                    label = "RALLY " + state.combatUnits + "/" + state.rallyThreshold() + " (S" + state.stage + ")" + adaptTag;
                }
                NeoplasmOverlay.drawWorldLabel(label, state.rallyX, state.rallyY + ringRad + 10.0f, markerColor);
            }
        }));
        Draw.reset();
    }

    private static void drawWorldLabel(String text, float wx, float wy, Color color) {
        Font font = Fonts.outline;
        if (font == null) {
            return;
        }
        boolean ints = font.usesIntegerPositions();
        font.setUseIntegerPositions(false);
        float prevScaleX = font.getData().scaleX;
        float prevScaleY = font.getData().scaleY;
        font.getData().setScale(0.24f);
        font.setColor(color);
        font.draw((CharSequence)text, wx, wy, 1);
        font.setColor(Color.white);
        font.getData().setScale(prevScaleX, prevScaleY);
        font.setUseIntegerPositions(ints);
    }
}

