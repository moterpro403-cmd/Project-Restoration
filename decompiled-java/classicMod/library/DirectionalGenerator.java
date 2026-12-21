/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.math.geom.Point2
 */
package classicMod.library;

import arc.math.geom.Point2;
import java.util.ArrayList;

public class DirectionalGenerator {
    public static Point2[] generateDirections(int size, boolean includeCenter) {
        ArrayList<Point2> directions = new ArrayList<Point2>();
        for (int x = -size; x <= size; ++x) {
            for (int y = -size; y <= size; ++y) {
                if (!includeCenter && x == 0 && y == 0) continue;
                directions.add(new Point2(x, y));
            }
        }
        return directions.toArray(new Point2[0]);
    }
}

