class HttpEventBridge {
    constructor({ eventBus, logger, baseUrl, eventNames }) {
        this.eventBus = eventBus;
        this.logger = logger;
        this.baseUrl = this.normalizeBaseUrl(baseUrl);
        this.eventNames = Array.isArray(eventNames) ? eventNames : [];
        this.unsubscribers = [];
    }

    normalizeBaseUrl(value) {
        const candidate = String(value || '').trim().replace(/\/$/, '');
        if (!candidate) {
            return '';
        }
        if (/^https?:\/\//i.test(candidate)) {
            return candidate;
        }
        return `http://${candidate}`;
    }

    async initialize() {
        for (const eventName of this.eventNames) {
            const unsubscribe = this.eventBus.subscribe(eventName, (payload) => {
                this.forward(eventName, payload).catch((error) => {
                    this.logger.warn('Worker event bridge failed', {
                        eventName,
                        error: error.message
                    });
                });
            });
            this.unsubscribers.push(unsubscribe);
        }
    }

    async forward(eventName, payload) {
        if (!this.baseUrl) {
            return;
        }
        const response = await fetch(`${this.baseUrl}/api/internal/events`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ eventName, payload })
        });
        if (!response.ok) {
            throw new Error(`Bridge request failed with ${response.status}`);
        }
    }

    async stop() {
        for (const unsubscribe of this.unsubscribers) {
            try {
                unsubscribe();
            } catch {
            }
        }
        this.unsubscribers = [];
    }
}

module.exports = HttpEventBridge;
