/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.Core
 *  arc.graphics.Color
 *  arc.graphics.Pixmap
 *  arc.graphics.Pixmaps
 *  arc.graphics.g2d.PixmapRegion
 *  arc.graphics.g2d.TextureRegion
 *  arc.util.Structs
 *  mindustry.graphics.MultiPacker
 *  mindustry.graphics.MultiPacker$PageType
 *  mindustry.graphics.Pal
 */
package classicMod.library.drawCustom;

import arc.Core;
import arc.graphics.Color;
import arc.graphics.Pixmap;
import arc.graphics.Pixmaps;
import arc.graphics.g2d.PixmapRegion;
import arc.graphics.g2d.TextureRegion;
import arc.util.Structs;
import mindustry.graphics.MultiPacker;
import mindustry.graphics.Pal;

public class Outliner {
    public static void outlineRegion(MultiPacker packer, TextureRegion textureRegion, String outputName) {
        Outliner.outlineRegion(packer, textureRegion, Pal.darkerMetal, outputName, 3);
    }

    public static void outlineRegion(MultiPacker packer, TextureRegion textureRegion, Color outlineColor, String outputName) {
        Outliner.outlineRegion(packer, textureRegion, outlineColor, outputName, 3);
    }

    public static void outlineRegion(MultiPacker packer, TextureRegion[] textures, Color outlineColor, String outputName) {
        Outliner.outlineRegion(packer, textures, outlineColor, outputName, 4);
    }

    public static void outlineRegion(MultiPacker packer, TextureRegion[] textures, Color outlineColor, String outputName, int radius) {
        for (int i = 0; i < textures.length; ++i) {
            Outliner.outlineRegion(packer, textures[i], outlineColor, outputName + "-" + i, radius);
        }
    }

    public static void outlineRegion(MultiPacker packer, TextureRegion textureRegion, Color outlineColor, String outputName, int outlineRadius) {
        if (textureRegion == null) {
            return;
        }
        PixmapRegion region = Core.atlas.getPixmap(textureRegion);
        Pixmap out = Pixmaps.outline((PixmapRegion)region, (Color)outlineColor, (int)outlineRadius);
        if (Core.settings.getBool("linear", true)) {
            Pixmaps.bleed((Pixmap)out);
        }
        packer.add(MultiPacker.PageType.main, outputName, out);
    }

    public static void outlineTemplateRegion(MultiPacker packer, TextureRegion textureRegion, Color outlineColor, String outputName) {
        if (textureRegion == null) {
            return;
        }
        PixmapRegion region = Core.atlas.getPixmap(textureRegion);
        Pixmap out = Outliner.outlineTemplate(region, outlineColor);
        if (Core.settings.getBool("linear", true)) {
            Pixmaps.bleed((Pixmap)out);
        }
        packer.add(MultiPacker.PageType.main, outputName, out);
    }

    public static void outlineRegion(MultiPacker packer, TextureRegion textureRegion, Color outlineColor, String outputName, int Xmin, int Xmax, int Ymin, int Ymax, int xOffset, int yOffset) {
        if (textureRegion == null) {
            return;
        }
        PixmapRegion region = Core.atlas.getPixmap(textureRegion);
        Pixmap out = Outliner.outline(region, outlineColor, Xmin, Xmax, Ymin, Ymax, xOffset, yOffset);
        if (Core.settings.getBool("linear", true)) {
            Pixmaps.bleed((Pixmap)out);
        }
        packer.add(MultiPacker.PageType.main, outputName, out);
    }

    public static Pixmap outlineTemplate(PixmapRegion region, Color color) {
        Pixmap out = region.crop();
        Pixmap pixmap = out.copy();
        int col = color.rgba();
        for (int x = 0; x < region.width; ++x) {
            for (int y = 0; y < region.height; ++y) {
                if (out.empty(x, y)) continue;
                pixmap.set(x, y, col);
            }
        }
        return pixmap;
    }

    public static Pixmap outline(PixmapRegion region, Color color, int Xmin, int Xmax, int Ymin, int Ymax, int xOffset, int yOffset) {
        int outlineColor = color.rgba8888();
        Pixmap out = region.crop();
        for (int x = 0; x < region.width; ++x) {
            for (int y = 0; y < region.height; ++y) {
                if (region.getA(x, y) >= 255) continue;
                boolean found = false;
                block2: for (int rx = Xmin; rx < Xmax; ++rx) {
                    for (int ry = Ymin; ry < Ymax; ++ry) {
                        if (!Structs.inBounds((int)(rx + x), (int)(ry + y), (int)region.width, (int)region.height) || Xmin < rx || Ymin < ry || region.getA(rx + x, ry + y) == 0) continue;
                        found = true;
                        break block2;
                    }
                }
                if (!found) continue;
                out.set(x + xOffset, y + yOffset, outlineColor);
            }
        }
        return out;
    }
}

