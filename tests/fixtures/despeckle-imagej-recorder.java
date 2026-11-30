/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Records what ImageJ's own Process > Noise > Despeckle gives for the planes of tests/fixtures/despeckle-imagej.json
   (PI-T14). It runs the command as the menu does: IJ_Props.txt maps "Despeckle" to RankFilters("despeckle"), and
   ImageJ's PlugInFilterRunner calls setup, then showDialog (which, for despeckle, sets MEDIAN and radius 1
   without a dialog), then run.

   Not part of npm test (it needs Java and ij.jar). To record again, with ImageJ 1.54p's ij.jar:
     node tests/despeckle-model-regression.mjs --write-inputs <dir>
     javac -cp ij.jar -d <classes> tests/fixtures/despeckle-imagej-recorder.java
     java -Djava.awt.headless=true -cp ij.jar:<classes> RecordDespeckle <dir>
     node tests/despeckle-model-regression.mjs --read-outputs <dir>
   Each <name>.in is little-endian: int type (8, 16 or 32), int width, int height, then the samples (uint8,
   uint16 or float32); <name>.out is written the same way. */
import ij.IJ;
import ij.ImagePlus;
import ij.plugin.filter.RankFilters;
import ij.process.ByteProcessor;
import ij.process.FloatProcessor;
import ij.process.ImageProcessor;
import ij.process.ShortProcessor;
import java.io.File;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.file.Files;
import java.util.Arrays;

class RecordDespeckle { // not public: the file name is not the class name
  public static void main(String[] args) throws Exception {
    File dir = new File(args[0]);
    for (File f : dir.listFiles()) {
      if (!f.getName().endsWith(".in")) continue;
      ByteBuffer b = ByteBuffer.wrap(Files.readAllBytes(f.toPath())).order(ByteOrder.LITTLE_ENDIAN);
      int type = b.getInt(), w = b.getInt(), h = b.getInt(), n = w * h;
      ImageProcessor ip;
      if (type == 8) { byte[] p = new byte[n]; for (int i = 0; i < n; i++) p[i] = b.get(); ip = new ByteProcessor(w, h, p); }
      else if (type == 16) { short[] p = new short[n]; for (int i = 0; i < n; i++) p[i] = b.getShort(); ip = new ShortProcessor(w, h, p, null); }
      else { float[] p = new float[n]; for (int i = 0; i < n; i++) p[i] = b.getFloat(); ip = new FloatProcessor(w, h, p); }
      ImagePlus imp = new ImagePlus(f.getName(), ip);
      RankFilters despeckle = new RankFilters();
      despeckle.setup("despeckle", imp);
      despeckle.showDialog(imp, "Despeckle", null);
      despeckle.setNPasses(1);
      despeckle.run(ip);
      ByteBuffer out = ByteBuffer.allocate(12 + n * 4).order(ByteOrder.LITTLE_ENDIAN);
      out.putInt(type).putInt(w).putInt(h);
      for (int i = 0; i < n; i++) {
        if (type == 8) out.put((byte) ip.get(i)); else if (type == 16) out.putShort((short) ip.get(i)); else out.putFloat(ip.getf(i));
      }
      Files.write(new File(dir, f.getName().replace(".in", ".out")).toPath(), Arrays.copyOf(out.array(), out.position()));
    }
    System.out.println("Recorded with ImageJ " + IJ.getVersion());
    System.exit(0);
  }
}
