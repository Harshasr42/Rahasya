// Every reference file in src/data/refs carries where it came from, its version and when it was taken.
export interface RefMeta {
  id: string;
  title: string;
  sourceUrl: string;
  version: string;
  retrievedAt: string;
  /** "transcribed" = typed from the source by the team; must be re-checked against the source before release. */
  status: "transcribed" | "verified";
  notes: string;
}
