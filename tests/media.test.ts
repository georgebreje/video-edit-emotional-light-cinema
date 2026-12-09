import { describe, expect, it } from "vitest";
import { parseYavg } from "../scripts/lib/media";

describe("ffmpeg signalstats parsing", () => {
  it("parses scientific notation without dropping the exponent (regression)", () => {
    const log = [
      "[Parsed_metadata_4 @ 0x1] lavfi.signalstats.YAVG=7.71605e-06",
      "[Parsed_metadata_4 @ 0x1] lavfi.signalstats.YAVG=0.000154321",
      "[Parsed_metadata_4 @ 0x1] lavfi.signalstats.YAVG=27.11",
      "[Parsed_metadata_4 @ 0x1] lavfi.signalstats.YAVG=0",
      "[Parsed_metadata_4 @ 0x1] lavfi.signalstats.YAVG=1.2E+01",
    ].join("\n");
    expect(parseYavg(log)).toEqual([7.71605e-6, 0.000154321, 27.11, 0, 12]);
  });
});
