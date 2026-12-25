import { readFileSync } from "node:fs";
/** Snapshot of openuiLibrary.toJSONSchema() from @openuidev/react-ui. */
export const openuiSchema = JSON.parse(
  readFileSync(new URL("./schema.json", import.meta.url), "utf8"),
);
