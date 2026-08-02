const Result = require("../shared/Result");

let storage = null;

const CRUDInterface = {
  bindStorage(engine) {
    storage = engine;
  },

  requireStorage() {
    if (!storage) throw new Error("Storage engine has not been bound.");
    return storage;
  },

  create: async function (data, model, compareKey) {
    try {
      const engine = this.requireStorage();
      const compareClause = { [compareKey]: data[compareKey] };
      const existingRecord = await engine.findOne(model, compareClause);
      if (!existingRecord) {
        const record = await engine.create(model, data);
        return new Result(1, record, `Created new record with ${compareKey}: ${record[compareKey]}.`);
      }
      return new Result(0, null, `Record with ${compareKey}: ${data[compareKey]} already exists. Skipping creation.`);
    } catch (error) {
      return new Result(-1, null, `Error adding data: ${error.message}.`);
    }
  },

  modify: async function (primaryKey, newData, model, compareKey) {
    try {
      const engine = this.requireStorage();
      const compareClause = { [compareKey]: primaryKey };
      const record = await engine.updateOne(model, compareClause, newData);
      if (!record) {
        return new Result(0, null, `Record with ${compareKey}: ${primaryKey} not found. Skipping modification.`);
      }
      return new Result(1, record, `Updated record with ${compareKey}: ${record[compareKey]}.`);
    } catch (error) {
      return new Result(-1, null, `Error modifying data: ${error.message}.`);
    }
  },

  modifyAll: async function (primaryKey, newData, model, compareKey) {
    try {
      const engine = this.requireStorage();
      const compareClause = { [compareKey]: primaryKey };
      const result = await engine.updateMany(model, compareClause, newData);
      if (result.modifiedCount === 0) {
        return new Result(0, result, `No records found with ${compareKey}: ${primaryKey}. Skipping modification.`);
      }
      return new Result(1, result, `Updated ${result.modifiedCount} records with ${compareKey}: ${primaryKey}.`);
    } catch (error) {
      return new Result(-1, null, `Error modifying data: ${error.message}.`);
    }
  },

  remove: async function (primaryKey, model, compareKey) {
    try {
      const engine = this.requireStorage();
      const compareClause = { [compareKey]: primaryKey };
      const record = await engine.deleteOne(model, compareClause);
      if (!record) {
        return new Result(0, null, `Record with ${compareKey}: ${primaryKey} not found. Skipping deletion.`);
      }
      return new Result(1, record, `Deleted record with ${compareKey}: ${primaryKey}.`);
    } catch (error) {
      return new Result(-1, null, `Error removing data: ${error.message}.`);
    }
  },

  removeAll: async function (primaryKey, model, compareKey) {
    try {
      const engine = this.requireStorage();
      const compareClause = { [compareKey]: primaryKey };
      const result = await engine.deleteMany(model, compareClause);
      if (result.deletedCount === 0) {
        return new Result(0, null, `No records found with ${compareKey}: ${primaryKey}. Skipping deletion.`);
      }
      return new Result(1, result, `Deleted ${result.deletedCount} records with ${compareKey}: ${primaryKey}.`);
    } catch (error) {
      return new Result(-1, null, `Error removing data: ${error.message}.`);
    }
  },

  get: async function (primaryKey, model, compareKey) {
    try {
      const engine = this.requireStorage();
      const compareClause = { [compareKey]: primaryKey };
      const record = await engine.findOne(model, compareClause);
      if (record) return new Result(1, record, `Found record with ${compareKey}: ${primaryKey}.`);
      return new Result(0, null, `Record with ${compareKey}: ${primaryKey} not found.`);
    } catch (error) {
      return new Result(-1, null, `Error getting data: ${error.message}.`);
    }
  },

  getNested: async function (primaryKeys, model, compareKeys) {
    try {
      const engine = this.requireStorage();
      const compareClause = compareKeys.reduce((acc, key, index) => {
        acc[key] = primaryKeys[index];
        return acc;
      }, {});
      const record = await engine.findOne(model, compareClause);
      if (record) return new Result(1, record, `Found record with ${JSON.stringify(compareClause)}.`);
      return new Result(0, null, `Record with ${JSON.stringify(compareClause)} not found.`);
    } catch (error) {
      return new Result(-1, null, `Error getting nested data: ${error.message}.`);
    }
  },

  getAll: async function (model) {
    try {
      const engine = this.requireStorage();
      const records = await engine.find(model);
      return new Result(1, records, `Found ${records.length} records in ${model}.`);
    } catch (error) {
      return new Result(-1, null, `Error getting all data: ${error.message}.`);
    }
  },

  getAllFiltered: async function (primaryKey, model, compareKey) {
    try {
      const engine = this.requireStorage();
      const compareClause = { [compareKey]: primaryKey };
      const records = await engine.find(model, compareClause);
      return new Result(1, records, `Found ${records.length} records in ${model} with ${JSON.stringify(compareClause)}.`);
    } catch (error) {
      return new Result(-1, null, `Error getting all data: ${error.message}.`);
    }
  },

  getAllSorted: async function (model, sortBy = { createdAt: -1 }, limit = 0) {
    try {
      const engine = this.requireStorage();
      const records = await engine.find(model);
      const [sortKey, sortDirection] = Object.entries(sortBy || { createdAt: -1 })[0];
      const sorted = records.sort((a, b) => {
        if (a[sortKey] === b[sortKey]) return 0;
        return a[sortKey] > b[sortKey] ? sortDirection : -sortDirection;
      });
      const limited = limit ? sorted.slice(0, limit) : sorted;
      return new Result(1, limited, `Found ${limited.length} records in ${model} sorted by ${JSON.stringify(sortBy)}.`);
    } catch (error) {
      return new Result(-1, null, `Error getting all data: ${error.message}.`);
    }
  },

  getCount: async function (model) {
    try {
      const engine = this.requireStorage();
      const count = await engine.count(model);
      return new Result(1, count, `Counted ${count} records in ${model}.`);
    } catch (error) {
      return new Result(-1, null, `Error counting data: ${error.message}.`);
    }
  },

  getSelect: async function (primaryKey, model, compareKey, attribute) {
    const result = await this.get(primaryKey, model, compareKey);
    if (!result.success.status) return result;
    if (Object.hasOwn(result.data, attribute)) {
      return new Result(1, result.data[attribute], `Found attribute ${attribute}.`);
    }
    return new Result(0, null, `Attribute ${attribute} not found.`);
  },
};

module.exports = CRUDInterface;
