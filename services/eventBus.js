const EventEmitter = require('events');

class EventBus {
    constructor() {
        this.emitter = new EventEmitter();
        this.emitter.setMaxListeners(100);
    }

    publish(eventName, payload) {
        this.emitter.emit(eventName, payload);
    }

    subscribe(eventName, handler) {
        this.emitter.on(eventName, handler);
        return () => {
            this.emitter.off(eventName, handler);
        };
    }
}

module.exports = EventBus;
