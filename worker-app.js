require('dotenv').config({ override: true });

const express = require('express');
const Result = require('./shared/Result');
const { bootstrapWorker } = require('./services/workerBootstrap');

function renderStatusPage({ title, summary, stats, logs, links }) {
    const recentLogs = Array.isArray(logs) ? logs : [];
    const cards = Array.isArray(stats) ? stats : [];
    const buttons = Array.isArray(links) ? links : [];
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${title}</title>
    <style>
        :root{--bg:#07111f;--surface:#101b2d;--border:#203047;--text:#eef4ff;--muted:#8ba0bc;--accent:#6ee7f9;--accent2:#3b82f6}
        *{box-sizing:border-box}
        body{margin:0;font-family:Segoe UI,Tahoma,Arial,sans-serif;background:linear-gradient(180deg,var(--bg),#040814);color:var(--text)}
        main{max-width:1100px;margin:0 auto;padding:24px;display:grid;gap:16px}
        .card{background:var(--surface);border:1px solid var(--border);border-radius:16px;padding:18px;box-shadow:0 12px 30px rgba(0,0,0,.2)}
        .hero{display:flex;justify-content:space-between;gap:16px;align-items:center}
        .eyebrow{margin:0 0 8px;color:var(--accent);text-transform:uppercase;letter-spacing:.08em;font-size:.82rem}
        h1,h2,h3,p{margin:0}
        .summary{color:var(--muted);margin-top:8px;line-height:1.5}
        .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}
        .stat{background:color-mix(in srgb,var(--surface) 82%,var(--accent2) 18%);border:1px solid var(--border);border-radius:14px;padding:14px}
        .stat strong{display:block;font-size:1.4rem;margin-top:6px}
        .links{display:flex;flex-wrap:wrap;gap:10px}
        .chip{display:inline-flex;align-items:center;gap:8px;padding:10px 14px;border-radius:999px;background:rgba(59,130,246,.18);color:var(--accent);text-decoration:none}
        .timeline{list-style:none;padding:0;margin:0;display:grid;gap:8px}
        .timeline li{display:grid;gap:4px;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.03);border:1px solid var(--border)}
        .meta{color:var(--muted);font-size:.9rem}
        .badge{display:inline-flex;padding:6px 10px;border-radius:999px;background:rgba(110,231,249,.12);color:var(--accent)}
        .section-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}
        .links-wrap{display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap}
        .links-wrap a{color:var(--accent)}
        @media (max-width:720px){.hero{flex-direction:column;align-items:flex-start}}
    </style>
</head>
<body>
<main>
    <section class="card hero">
        <div>
            <p class="eyebrow">${title}</p>
            <h1>${summary}</h1>
            <p class="summary">Background worker health, service links, and recent logs are shown here so you can verify the process without opening the console.</p>
        </div>
        <div class="badge">Running</div>
    </section>
    <section class="card">
        <div class="section-head"><h2>Quick Links</h2></div>
        <div class="links">${buttons.map((button) => `<a class="chip" href="${button.href}">${button.label}</a>`).join('')}</div>
    </section>
    <section class="grid">${cards.map((card) => `<article class="stat"><span class="meta">${card.label}</span><strong>${card.value}</strong><span class="meta">${card.detail || ''}</span></article>`).join('')}</section>
    <section class="card">
        <div class="section-head"><h2>Recent Logs</h2><span class="meta">${recentLogs.length} entries</span></div>
        ${recentLogs.length ? `<ul class="timeline">${recentLogs.map((entry) => `<li><strong>${entry.level || 'INFO'}</strong><span>${entry.message || ''}</span><small class="meta">${entry.timestamp || ''}${entry.details ? ` · ${JSON.stringify(entry.details)}` : ''}</small></li>`).join('')}</ul>` : '<p class="meta">No recent log entries.</p>'}
    </section>
</main>
</body>
</html>`;
}

async function start() {
    const app = express();
    const host = process.env.WORKER_HOST || '0.0.0.0';
    const port = Number(process.env.WORKER_PORT || 3001);
    const uiApiBaseUrl = String(process.env.UI_API_BASE_URL || '').trim().replace(/\/$/, '');
    const uiDashboardUrl = uiApiBaseUrl ? `${uiApiBaseUrl}/dashboard` : '';

    const container = await bootstrapWorker({
        rootPath: __dirname,
        uiApiBaseUrl,
        visionServiceEndpoint: process.env.VISION_SERVICE_ENDPOINT || ''
    });

    app.get('/', (req, res) => {
        const logs = container.logger && container.logger.readRecentEntries ? container.logger.readRecentEntries(10) : [];
        const html = renderStatusPage({
            title: 'Security Gate Worker',
            summary: 'Worker process status',
            stats: [
                { label: 'Cameras', value: String(container.cameraManager.list().length), detail: 'Loaded from remote config' },
                { label: 'Streams', value: String((container.streamIngestionService.getStatus() || []).length), detail: 'Ingestion workers' },
                { label: 'Health', value: 'Running', detail: 'HTTP bridge and pipeline active' }
            ],
            logs,
            links: [
                ...(uiDashboardUrl ? [{ label: 'UI Dashboard', href: uiDashboardUrl }] : []),
                { label: 'Health', href: '/health' },
                { label: 'Status JSON', href: '/status' }
            ]
        });
        res.type('html').send(html);
    });

    app.get('/health', (req, res) => {
        res.json(Result.success({
            status: 'ok',
            cameras: container.cameraManager.list().length,
            worker: 'running'
        }));
    });

    app.get('/status', (req, res) => {
        res.json(Result.success({
            cameras: container.cameraManager.list(),
            streams: container.rtspAdapterService.getStatus(),
            ingestion: container.streamIngestionService.getStatus()
        }));
    });

    const server = app.listen(port, host, () => {
        if (container.logger && container.logger.info) {
            container.logger.info('Security Gate Worker running', { host, port });
        }
    });

    async function shutdown() {
        try {
            await container.shutdown();
        } catch (error) {
            if (container.logger && container.logger.error) {
                container.logger.error('Failed stopping worker container', { error: error.message });
            }
        }
        try {
            server.close(() => process.exit(0));
        } catch {
            process.exit(0);
        }
    }

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
}

start().catch((error) => {
    console.error('Failed to start worker', error);
    process.exitCode = 1;
});
