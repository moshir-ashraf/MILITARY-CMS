const clients = new Map();
let nextId = 1;

function writeSseEvent(res, event, payload) {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function subscribe(role, res) {
    const clientId = String(nextId++);
    clients.set(clientId, { role, res });
    writeSseEvent(res, 'connected', { ok: true, role });
    return () => {
        clients.delete(clientId);
    };
}

function broadcast(event, payload) {
    for (const client of clients.values()) {
        writeSseEvent(client.res, event, payload);
    }
}

setInterval(() => {
    for (const client of clients.values()) {
        client.res.write(': keep-alive\n\n');
    }
}, 25000);

module.exports = {
    subscribe,
    broadcast
};
