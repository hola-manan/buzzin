/** Tiny JSON-file store (one file per document). Good enough for a single node; swap for a DB later. */
import { promises as fs } from "node:fs";
import path from "node:path";
import type { z } from "zod";
import { Listing, Team } from "../shared/marketplace.js";

const ROOT = path.resolve(process.env.BUZZIN_DATA ?? "data");
const dir = (...p: string[]) => path.join(ROOT, ...p);

async function ensureDirs() {
  await Promise.all(["teams", "listings"].map((d) => fs.mkdir(dir(d), { recursive: true })));
}
const ready = ensureDirs();

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as T;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}
async function writeJson(file: string, data: unknown) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2));
  await fs.rename(tmp, file);
}
const safeId = (id: string) => {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) throw new HttpError(400, "Invalid id");
  return id;
};

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

// ── collections (teams, listings) ──
function collection<S extends z.ZodType<{ id: string; updatedAt: string }>>(name: string, schema: S, label: string) {
  type T = z.infer<S>;
  const colLocks = new Map<string, Promise<unknown>>();
  const file = (id: string) => dir(name, `${safeId(id)}.json`);
  const get = async (id: string): Promise<T> => {
    await ready;
    const x = await readJson<unknown>(file(id));
    if (!x) throw new HttpError(404, `${label} not found`);
    return schema.parse(x) as T;
  };
  return {
    get,
    async list(): Promise<T[]> {
      await ready;
      const files = (await fs.readdir(dir(name))).filter((f) => f.endsWith(".json"));
      const all = await Promise.all(files.map((f) => readJson<unknown>(dir(name, f))));
      return all
        .filter((x) => !!x)
        .map((x) => schema.parse(x) as T)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    async create(x: T) {
      await ready;
      await writeJson(file(x.id), schema.parse(x));
      return x;
    },
    /** Serialised read-modify-write per document. */
    update(id: string, fn: (x: T) => void | Promise<void>): Promise<T> {
      const next = (colLocks.get(id) ?? Promise.resolve())
        .catch(() => {})
        .then(async () => {
          const x = await get(id);
          await fn(x);
          x.updatedAt = new Date().toISOString();
          await writeJson(file(id), schema.parse(x));
          return x;
        });
      colLocks.set(id, next);
      return next;
    },
    async remove(id: string) {
      await fs.rm(file(id), { force: true });
    },
  };
}

export const teamStore = collection("teams", Team, "Team");
export const listingStore = collection("listings", Listing, "Listing");
