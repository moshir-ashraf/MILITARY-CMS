const fs = require("fs/promises");
const path = require("path");
const crypto = require("crypto");

class StorageEngine {
  constructor(root) {
    this.root = root;
    this.models = {
      itemModel: "items.json",
      userModel: "users.json",
      transactionModel: "transactions.json",
      providerModel: "providers.json",
      expiryLotModel: "expiry-lots.json",
      rationRuleModel: "ration-rules.json",
      signerProfileModel: "signer-profiles.json",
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

  async loadSeedData(file) {
    const candidates = [path.join(__dirname, "..", "Data", file)];
    if (process.resourcesPath) {
      candidates.push(path.join(process.resourcesPath, "Data", file));
    }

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
      }),
    );
  }


  async read(model) {
    await this.ensure();
    const fullPath = this.pathFor(model);
    const raw = await fs.readFile(fullPath, "utf8");
    return JSON.parse(raw || "[]");
  }

  async write(model, records) {
    await this.ensure();
    const fullPath = this.pathFor(model);
    await fs.writeFile(fullPath, `${JSON.stringify(records, null, 2)}\n`, "utf8");
  }

  async create(model, data) {
    const records = await this.read(model);
    const now = new Date().toISOString();
    const record = {
      _id: data._id || crypto.randomUUID(),
      createdAt: data.createdAt || now,
      updatedAt: now,
      ...data,
    };
    records.push(record);
    await this.write(model, records);
    return record;
  }

  async findOne(model, clause) {
    const records = await this.read(model);
    return records.find((record) => this.matches(record, clause)) || null;
  }

  async find(model, clause = null) {
    const records = await this.read(model);
    if (!clause) return records;
    return records.filter((record) => this.matches(record, clause));
  }

  async updateOne(model, clause, newData) {
    const records = await this.read(model);
    const index = records.findIndex((record) => this.matches(record, clause));
    if (index === -1) return null;
    records[index] = {
      ...records[index],
      ...newData,
      updatedAt: new Date().toISOString(),
    };
    await this.write(model, records);
    return records[index];
  }

  async updateMany(model, clause, newData) {
    const records = await this.read(model);
    const now = new Date().toISOString();
    let modifiedCount = 0;
    const updated = records.map((record) => {
      if (!this.matches(record, clause)) return record;
      modifiedCount += 1;
      return {
        ...record,
        ...newData,
        updatedAt: now,
      };
    });
    if (modifiedCount > 0) {
      await this.write(model, updated);
    }
    return { modifiedCount };
  }

  async deleteOne(model, clause) {
    const records = await this.read(model);
    const index = records.findIndex((record) => this.matches(record, clause));
    if (index === -1) return null;
    const [removed] = records.splice(index, 1);
    await this.write(model, records);
    return removed;
  }

  async deleteMany(model, clause) {
    const records = await this.read(model);
    const keep = records.filter((record) => !this.matches(record, clause));
    const deletedCount = records.length - keep.length;
    await this.write(model, keep);
    return { deletedCount };
  }

  async count(model) {
    const records = await this.read(model);
    return records.length;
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
