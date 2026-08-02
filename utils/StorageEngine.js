const fs = require("fs/promises");
const path = require("path");
const crypto = require("crypto");

class StorageEngine {
  constructor(root) {
    this.root = root;
    this.modelLocks = new Map();
    this.models = {
      userModel: "users.json",
      alertModel: "alerts.json",
      componentStateModel: "component-states.json",
      vehicleEventModel: "vehicle-events.json",
      vehicleInsideModel: "vehicles-inside.json",
      vehicleVisitModel: "vehicle-visits.json",
      vehicleRegistryModel: "vehicle-registry.json",
      personEventModel: "person-events.json",
      datasetImageModel: "dataset-images.json"
    };
  }

  async withModelLock(model, operation) {
    const tail = this.modelLocks.get(model) || Promise.resolve();
    let unlock;
    const lock = new Promise((resolve) => {
      unlock = resolve;
    });
    this.modelLocks.set(model, tail.then(() => lock));
    await tail;
    try {
      return await operation();
    } finally {
      unlock();
    }
  }

  async loadSeedData(file) {
    const candidates = [
      path.join(this.root, file),
      path.join(__dirname, "..", "data", file)
    ];

    for (const candidate of candidates) {
      try {
        const raw = await fs.readFile(candidate, "utf8");
        return JSON.parse(raw || "[]");
      } catch {
      }
    }

    return [];
  }

  async ensure() {
    await fs.mkdir(this.root, { recursive: true });

    await Promise.all(
      Object.values(this.models).map(async (file) => {
        const fullPath = path.join(this.root, file);
        try {
          await fs.access(fullPath);
        } catch {
          try {
            const defaultData = await this.loadSeedData(file);
            await fs.writeFile(fullPath, JSON.stringify(defaultData, null, 2), "utf8");
            console.log(`Successfully seeded ${file} to writable folder directory paths.`);
          } catch (seedError) {
            console.error(`Failed to seed ${file}, writing fallback empty array. Error:`, seedError);
            await fs.writeFile(fullPath, "[]", "utf8");
          }
        }
      })
    );
  }

  async read(model) {
    return this.withModelLock(model, async () => {
      return this.readUnlocked(model);
    });
  }

  async readUnlocked(model) {
    await this.ensure();
    const fullPath = this.pathFor(model);
    const raw = await fs.readFile(fullPath, "utf8");
    try {
      const normalized = String(raw || "")
        .replace(/\u0000/g, "")
        .trim();
      return JSON.parse(normalized || "[]");
    } catch (error) {
      if (model === "vehicleInsideModel") {
        await this.writeUnlocked(model, []);
        return [];
      }
      throw new Error(`Failed parsing ${model} (${fullPath}): ${error.message}`);
    }
  }

  async write(model, records) {
    return this.withModelLock(model, async () => {
      await this.writeUnlocked(model, records);
    });
  }

  async writeUnlocked(model, records) {
    await this.ensure();
    const fullPath = this.pathFor(model);
    await fs.writeFile(fullPath, `${JSON.stringify(records, null, 2)}\n`, "utf8");
  }

  async create(model, data) {
    return this.withModelLock(model, async () => {
      const records = await this.readUnlocked(model);
      const now = new Date().toISOString();
      const record = {
        _id: data._id || crypto.randomUUID(),
        createdAt: data.createdAt || now,
        updatedAt: now,
        ...data
      };
      records.push(record);
      await this.writeUnlocked(model, records);
      return record;
    });
  }

  async findOne(model, clause) {
    return this.withModelLock(model, async () => {
      const records = await this.readUnlocked(model);
      return records.find((record) => this.matches(record, clause)) || null;
    });
  }

  async find(model, clause = null) {
    return this.withModelLock(model, async () => {
      const records = await this.readUnlocked(model);
      if (!clause) return records;
      return records.filter((record) => this.matches(record, clause));
    });
  }

  async updateOne(model, clause, newData) {
    return this.withModelLock(model, async () => {
      const records = await this.readUnlocked(model);
      const index = records.findIndex((record) => this.matches(record, clause));
      if (index === -1) return null;
      records[index] = {
        ...records[index],
        ...newData,
        updatedAt: new Date().toISOString()
      };
      await this.writeUnlocked(model, records);
      return records[index];
    });
  }

  async updateMany(model, clause, newData) {
    return this.withModelLock(model, async () => {
      const records = await this.readUnlocked(model);
      const now = new Date().toISOString();
      let modifiedCount = 0;
      const updated = records.map((record) => {
        if (!this.matches(record, clause)) return record;
        modifiedCount += 1;
        return {
          ...record,
          ...newData,
          updatedAt: now
        };
      });
      if (modifiedCount > 0) {
        await this.writeUnlocked(model, updated);
      }
      return { modifiedCount };
    });
  }

  async deleteOne(model, clause) {
    return this.withModelLock(model, async () => {
      const records = await this.readUnlocked(model);
      const index = records.findIndex((record) => this.matches(record, clause));
      if (index === -1) return null;
      const [removed] = records.splice(index, 1);
      await this.writeUnlocked(model, records);
      return removed;
    });
  }

  async deleteMany(model, clause) {
    return this.withModelLock(model, async () => {
      const records = await this.readUnlocked(model);
      const keep = records.filter((record) => !this.matches(record, clause));
      const deletedCount = records.length - keep.length;
      await this.writeUnlocked(model, keep);
      return { deletedCount };
    });
  }

  async count(model) {
    return this.withModelLock(model, async () => {
      const records = await this.readUnlocked(model);
      return records.length;
    });
  }

  matches(record, clause) {
    return Object.entries(clause).every(([key, value]) => record[key] === value);
  }

  pathFor(model) {
    const file = this.models[model];
    if (!file) throw new Error(`Unknown storage model: ${model}`);
    return path.join(this.root, file);
  }
}

module.exports = StorageEngine;
