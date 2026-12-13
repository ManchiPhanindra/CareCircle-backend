import crypto from "node:crypto";

type Row = Record<string, unknown>;

function clone<T>(val: T): T {
  return structuredClone(val);
}

function matchesWhere(row: Row, where: Row | undefined): boolean {
  if (!where) return true;
  for (const [key, cond] of Object.entries(where)) {
    if (key === "OR" && Array.isArray(cond)) {
      if (!cond.some((sub) => matchesWhere(row, sub as Row))) return false;
      continue;
    }
    if (key === "AND" && Array.isArray(cond)) {
      if (!cond.every((sub) => matchesWhere(row, sub as Row))) return false;
      continue;
    }
    if (key === "personId_userId" && typeof cond === "object" && cond !== null) {
      const c = cond as Row;
      if (row["personId"] !== c["personId"] || row["userId"] !== c["userId"]) {
        return false;
      }
      continue;
    }
    if (
      key === "scheduleId_scheduledLocalDate_scheduledLocalTime" &&
      typeof cond === "object" &&
      cond !== null
    ) {
      const c = cond as Row;
      if (
        row["scheduleId"] !== c["scheduleId"] ||
        row["scheduledLocalDate"] !== c["scheduledLocalDate"] ||
        row["scheduledLocalTime"] !== c["scheduledLocalTime"]
      ) {
        return false;
      }
      continue;
    }
    if (cond && typeof cond === "object" && !(cond instanceof Date)) {
      const c = cond as Row;
      if ("some" in c || "every" in c || "none" in c) {
        // Relation filter handled separately if needed
        continue;
      }
      const val = row[key];
      if ("in" in c && Array.isArray(c["in"])) {
        if (!c["in"].includes(val)) return false;
      }
      if ("not" in c) {
        if (val === c["not"]) return false;
      }
      if ("gte" in c) {
        const rhs = c["gte"] as Date | number | string;
        const lhsTime = val instanceof Date ? val.getTime() : Number(val);
        const rhsTime = rhs instanceof Date ? rhs.getTime() : Number(rhs);
        if (!(lhsTime >= rhsTime)) return false;
      }
      if ("gt" in c) {
        const rhs = c["gt"] as Date | number | string;
        const lhsTime = val instanceof Date ? val.getTime() : Number(val);
        const rhsTime = rhs instanceof Date ? rhs.getTime() : Number(rhs);
        if (!(lhsTime > rhsTime)) return false;
      }
      if ("lte" in c) {
        const rhs = c["lte"] as Date | number | string;
        const lhsTime = val instanceof Date ? val.getTime() : Number(val);
        const rhsTime = rhs instanceof Date ? rhs.getTime() : Number(rhs);
        if (!(lhsTime <= rhsTime)) return false;
      }
      if ("lt" in c) {
        const rhs = c["lt"] as Date | number | string;
        const lhsTime = val instanceof Date ? val.getTime() : Number(val);
        const rhsTime = rhs instanceof Date ? rhs.getTime() : Number(rhs);
        if (!(lhsTime < rhsTime)) return false;
      }
      continue;
    }
    if (row[key] !== cond) return false;
  }
  return true;
}

function applyUpdate(row: Row, data: Row): Row {
  const next = { ...row };
  for (const [k, v] of Object.entries(data)) {
    if (v && typeof v === "object" && !(v instanceof Date) && !Array.isArray(v)) {
      const op = v as Row;
      if ("increment" in op && typeof op["increment"] === "number") {
        next[k] = (Number(next[k] ?? 0)) + op["increment"];
        continue;
      }
    }
    next[k] = v;
  }
  next["updatedAt"] = new Date();
  return next;
}

export function createInMemoryPrisma() {
  const tables: Record<string, Row[]> = {
    user: [],
    person: [],
    familyMembership: [],
    familyContact: [],
    medicine: [],
    medicineSchedule: [],
    doseLog: [],
    appointment: [],
    vitalRecord: [],
    notification: [],
    refillTracking: [],
    parentAccessToken: [],
    auditLog: [],
  };

  function getTable(name: string): Row[] {
    return tables[name]!;
  }

  function hydrateIncludes(tableName: string, row: Row, include?: Row): Row {
    const out = clone(row);
    if (!include) return out;

    if (tableName === "person") {
      if (include["owner"]) {
        out["owner"] = clone(getTable("user").find((u) => u["id"] === row["ownerId"]) ?? null);
      }
      if (include["memberships"]) {
        const memInc = include["memberships"] as Row;
        const memWhere = memInc["where"] as Row | undefined;
        let list = getTable("familyMembership").filter(
          (m) => m["personId"] === row["id"] && matchesWhere(m, memWhere),
        );
        if (memInc["include"] && (memInc["include"] as Row)["user"]) {
          list = list.map((m) => ({
            ...clone(m),
            user: clone(getTable("user").find((u) => u["id"] === m["userId"]) ?? null),
          }));
        }
        out["memberships"] = list;
      }
      if (include["contacts"]) {
        out["contacts"] = getTable("familyContact")
          .filter((c) => c["personId"] === row["id"])
          .map(clone);
      }
      if (include["medicines"]) {
        out["medicines"] = getTable("medicine")
          .filter((m) => m["personId"] === row["id"])
          .map((m) => hydrateIncludes("medicine", m, { schedules: { where: { isActive: true } }, refillTrackings: true }));
      }
      if (include["auditLogs"]) {
        out["auditLogs"] = getTable("auditLog")
          .filter((a) => a["personId"] === row["id"])
          .map(clone);
      }
      if (include["_count"]) {
        out["_count"] = {
          medicines: getTable("medicine").filter((m) => m["personId"] === row["id"] && m["status"] === "ACTIVE").length,
          contacts: getTable("familyContact").filter((c) => c["personId"] === row["id"]).length,
          appointments: getTable("appointment").filter((a) => a["personId"] === row["id"] && a["status"] === "SCHEDULED").length,
        };
      }
    }

    if (tableName === "user" && include["_count"]) {
      out["_count"] = {
        ownedPeople: getTable("person").filter((p) => p["ownerId"] === row["id"] && p["archivedAt"] === null).length,
        memberships: getTable("familyMembership").filter((m) => m["userId"] === row["id"]).length,
      };
    }

    if (tableName === "medicine") {
      if (include["person"]) {
        out["person"] = clone(getTable("person").find((p) => p["id"] === row["personId"]) ?? null);
      }
      if (include["schedules"]) {
        const sInc = include["schedules"] as Row;
        const sWhere = typeof sInc === "object" ? (sInc["where"] as Row | undefined) : undefined;
        out["schedules"] = getTable("medicineSchedule")
          .filter((s) => s["medicineId"] === row["id"] && matchesWhere(s, sWhere))
          .map(clone);
      }
      if (include["refillTrackings"]) {
        out["refillTrackings"] = getTable("refillTracking")
          .filter((r) => r["medicineId"] === row["id"])
          .map(clone);
      }
    }

    if (tableName === "medicineSchedule" && include["medicine"]) {
      const med = getTable("medicine").find((m) => m["id"] === row["medicineId"]);
      const mInc = include["medicine"] as Row;
      out["medicine"] = med
        ? hydrateIncludes("medicine", med, typeof mInc === "object" ? (mInc["include"] as Row | undefined) : undefined)
        : null;
    }

    if (
      (tableName === "doseLog" ||
        tableName === "familyContact" ||
        tableName === "appointment" ||
        tableName === "parentAccessToken" ||
        tableName === "refillTracking") &&
      include["person"]
    ) {
      const p = getTable("person").find((x) => x["id"] === row["personId"]);
      const pInc = include["person"] as Row;
      out["person"] = p
        ? hydrateIncludes("person", p, typeof pInc === "object" ? (pInc["include"] as Row | undefined) : undefined)
        : null;
    }

    if ((tableName === "doseLog" || tableName === "refillTracking") && include["medicine"]) {
      out["medicine"] = clone(getTable("medicine").find((m) => m["id"] === row["medicineId"]) ?? null);
    }

    return out;
  }

  function makeRepo(tableName: string) {
    const rows = getTable(tableName);

    return {
      async findUnique(args: { where: Row; include?: Row; select?: Row }) {
        const found = rows.find((r) => matchesWhere(r, args.where));
        return found ? hydrateIncludes(tableName, found, args.include) : null;
      },
      async findUniqueOrThrow(args: { where: Row; include?: Row }) {
        const found = rows.find((r) => matchesWhere(r, args.where));
        if (!found) {
          throw Object.assign(new Error(`${tableName} not found`), { code: "P2025" });
        }
        return hydrateIncludes(tableName, found, args.include);
      },
      async findFirst(args?: { where?: Row; include?: Row; orderBy?: unknown }) {
        const found = rows.find((r) => matchesWhere(r, args?.where));
        return found ? hydrateIncludes(tableName, found, args?.include) : null;
      },
      async findMany(args?: {
        where?: Row;
        include?: Row;
        take?: number;
        skip?: number;
        orderBy?: unknown;
      }) {
        let filtered = rows.filter((r) => {
          if (tableName === "person" && args?.where && "OR" in args.where) {
            const orList = args.where["OR"] as Row[];
            const nonOr = { ...args.where };
            delete nonOr["OR"];
            if (!matchesWhere(r, nonOr)) return false;
            return orList.some((clause) => {
              if ("memberships" in clause) {
                const memSome = (clause["memberships"] as Row)["some"] as Row;
                return getTable("familyMembership").some(
                  (m) => m["personId"] === r["id"] && matchesWhere(m, memSome),
                );
              }
              return matchesWhere(r, clause);
            });
          }
          if (args?.where && "medicine" in args.where && typeof args.where["medicine"] === "object") {
            const med = getTable("medicine").find((m) => m["id"] === r["medicineId"]);
            if (!med || !matchesWhere(med, args.where["medicine"] as Row)) return false;
          }
          if (args?.where && "person" in args.where && typeof args.where["person"] === "object") {
            const person = getTable("person").find((p) => p["id"] === r["personId"]);
            if (!person || !matchesWhere(person, args.where["person"] as Row)) return false;
          }
          return matchesWhere(r, args?.where);
        });

        const offset = args?.skip ?? 0;
        const limit = args?.take ?? filtered.length;
        filtered = filtered.slice(offset, offset + limit);
        return filtered.map((r) => hydrateIncludes(tableName, r, args?.include));
      },
      async count(args?: { where?: Row }) {
        return rows.filter((r) => matchesWhere(r, args?.where)).length;
      },
      async create(args: { data: Row; include?: Row }) {
        const now = new Date();
        const defaults: Row =
          tableName === "person"
            ? { archivedAt: null }
            : tableName === "parentAccessToken"
              ? { revokedAt: null, lastUsedAt: null }
              : tableName === "appointment"
                ? { reminderSentAt: null }
                : tableName === "medicine"
                  ? { discontinuedAt: null, verifiedAt: null }
                  : {};
        const item: Row = {
          id: (args.data["id"] as string | undefined) ?? `${tableName}_${crypto.randomUUID().slice(0, 8)}`,
          createdAt: now,
          updatedAt: now,
          ...defaults,
          ...clone(args.data),
        };
        if (tableName === "notification") {
          const dup = rows.find((r) => r["idempotencyKey"] === item["idempotencyKey"]);
          if (dup) {
            throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
          }
          item["attempts"] = item["attempts"] ?? 0;
        }
        rows.push(item);
        return hydrateIncludes(tableName, item, args.include);
      },
      async createMany(args: { data: Row[]; skipDuplicates?: boolean }) {
        let count = 0;
        const now = new Date();
        for (const entry of args.data) {
          if (tableName === "doseLog" && args.skipDuplicates) {
            const exists = rows.some(
              (r) =>
                r["scheduleId"] === entry["scheduleId"] &&
                r["scheduledLocalDate"] === entry["scheduledLocalDate"] &&
                r["scheduledLocalTime"] === entry["scheduledLocalTime"],
            );
            if (exists) continue;
          }
          rows.push({
            id: `${tableName}_${crypto.randomUUID().slice(0, 8)}`,
            createdAt: now,
            updatedAt: now,
            ...clone(entry),
          });
          count += 1;
        }
        return { count };
      },
      async upsert(args: { where: Row; update: Row; create: Row }) {
        const idx = rows.findIndex((r) => matchesWhere(r, args.where));
        if (idx >= 0) {
          rows[idx] = applyUpdate(rows[idx]!, args.update);
          return clone(rows[idx]!);
        }
        return this.create({ data: args.create });
      },
      async update(args: { where: Row; data: Row; include?: Row }) {
        const idx = rows.findIndex((r) => matchesWhere(r, args.where));
        if (idx < 0) {
          throw Object.assign(new Error(`${tableName} not found`), { code: "P2025" });
        }
        rows[idx] = applyUpdate(rows[idx]!, args.data);
        return hydrateIncludes(tableName, rows[idx]!, args.include);
      },
      async updateMany(args: { where?: Row; data: Row }) {
        let count = 0;
        for (let i = 0; i < rows.length; i += 1) {
          if (matchesWhere(rows[i]!, args.where)) {
            rows[i] = applyUpdate(rows[i]!, args.data);
            count += 1;
          }
        }
        return { count };
      },
      async delete(args: { where: Row }) {
        const idx = rows.findIndex((r) => matchesWhere(r, args.where));
        if (idx < 0) {
          throw Object.assign(new Error(`${tableName} not found`), { code: "P2025" });
        }
        const [removed] = rows.splice(idx, 1);
        return clone(removed!);
      },
    };
  }

  const client: Record<string, unknown> = {
    user: makeRepo("user"),
    person: makeRepo("person"),
    familyMembership: makeRepo("familyMembership"),
    familyContact: makeRepo("familyContact"),
    medicine: makeRepo("medicine"),
    medicineSchedule: makeRepo("medicineSchedule"),
    doseLog: makeRepo("doseLog"),
    appointment: makeRepo("appointment"),
    vitalRecord: makeRepo("vitalRecord"),
    notification: makeRepo("notification"),
    refillTracking: makeRepo("refillTracking"),
    parentAccessToken: makeRepo("parentAccessToken"),
    auditLog: makeRepo("auditLog"),
    $queryRaw: async () => [{ "?column?": 1 }],
    $disconnect: async () => undefined,
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn(client),
    _reset() {
      for (const arr of Object.values(tables)) {
        arr.length = 0;
      }
    },
    _tables: tables,
  };

  return client;
}
