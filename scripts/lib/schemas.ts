// JSON Schema validation (draft 2020-12) for episode data files.
import Ajv2020 from "ajv/dist/2020";
import fs from "node:fs";
import path from "node:path";

export type SchemaName = "storyboard" | "captions" | "timeline";

const ajv = new Ajv2020({ allErrors: true, strict: false });
const cache = new Map<SchemaName, ReturnType<typeof ajv.compile>>();

const compiled = (name: SchemaName) => {
  let v = cache.get(name);
  if (!v) {
    const schema = JSON.parse(fs.readFileSync(path.resolve("schemas", `${name}.schema.json`), "utf8")) as object;
    v = ajv.compile(schema);
    cache.set(name, v);
  }
  return v;
};

/** Returns readable errors (empty = valid). */
export const validateAgainst = (name: SchemaName, data: unknown): string[] => {
  const v = compiled(name);
  if (v(data)) return [];
  return (v.errors ?? []).map((e) => `${name}${e.instancePath || ""}: ${e.message ?? "invalid"}${e.params ? ` ${JSON.stringify(e.params)}` : ""}`);
};
