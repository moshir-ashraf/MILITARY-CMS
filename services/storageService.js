const StorageEngine = require('../utils/StorageEngine');

class StorageService {
    constructor({ rootPath }) {
        this.engine = new StorageEngine(rootPath);
    }

    async initialize() {
        await this.engine.ensure();
    }

    async list(model) {
        return this.engine.find(model);
    }

    async findOne(model, clause) {
        return this.engine.findOne(model, clause);
    }

    async create(model, payload) {
        return this.engine.create(model, payload);
    }

    async updateOne(model, clause, patch) {
        return this.engine.updateOne(model, clause, patch);
    }

    async deleteOne(model, clause) {
        return this.engine.deleteOne(model, clause);
    }

    async deleteMany(model, clause) {
        return this.engine.deleteMany(model, clause);
    }
}

module.exports = StorageService;
