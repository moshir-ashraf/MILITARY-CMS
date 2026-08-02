(function () {
    function label(name, fallback) {
        const value = document.body && document.body.dataset ? document.body.dataset[name] : '';
        return value || fallback;
    }

    function localizeStatus(value) {
        const key = String(value || '').trim().toLowerCase();
        if (key === 'model not installed') return label('healthModelNotInstalled', value);
        if (key === 'online') return label('healthOnline', value);
        if (key === 'offline') return label('healthOffline', value);
        if (key === 'disabled') return label('healthDisabled', value);
        if (key === 'unknown') return label('healthUnknown', value);
        if (key === 'healthy') return label('healthHealthy', value);
        if (key === 'degraded') return label('healthDegraded', value);
        if (key === 'running') return label('healthRunning', value);
        if (key === 'stopped') return label('healthStopped', value);
        return value;
    }

    function applyTheme(theme) {
        document.documentElement.setAttribute('data-theme', theme);
        localStorage.setItem('theme', theme);
    }

    function toggleTheme() {
        const current = document.documentElement.getAttribute('data-theme') || 'dark';
        applyTheme(current === 'dark' ? 'light' : 'dark');
    }

    function changeLocale(nextLocale) {
        const url = new URL(window.location.href);
        url.searchParams.set('lang', nextLocale);
        window.location.href = url.toString();
    }

    window.AppUi = { toggleTheme, changeLocale };
    applyTheme(localStorage.getItem('theme') || 'dark');

    async function request(url, options) {
        const response = await fetch(url, {
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            ...(options || {})
        });
        const data = await response.json();
        const successValue = data && typeof data.success === 'object' ? data.success.status : data && data.success;
        if (!response.ok || successValue !== true) {
            throw new Error(data.message || label('requestFailed', 'Request failed'));
        }
        return data && Object.prototype.hasOwnProperty.call(data, 'data') ? data.data : data;
    }

    function on(pageName, handler) {
        if (document.body.dataset.page === pageName) {
            handler();
        }
    }

    on('cameras', () => {
        const form = document.getElementById('camera-form');
        const rows = document.getElementById('camera-rows');

        async function load() {
            const data = await request('/api/cameras');
            rows.innerHTML = data.items.map((item) => `
                <tr>
                    <td>${item.name}</td>
                    <td>${item.rtspUrl}</td>
                    <td>${item.adapter || 'rtsp'}</td>
                    <td>${localizeStatus(item.streamState)}</td>
                    <td>${item.gateId || '-'}</td>
                    <td>${localizeStatus(item.health)}</td>
                    <td><button data-id="${item.id}" class="delete-camera">${label('labelDelete', 'Delete')}</button></td>
                </tr>
            `).join('');
        }

        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            await request('/api/cameras', {
                method: 'POST',
                body: JSON.stringify({
                    name: form.name.value.trim(),
                    rtspUrl: form.rtspUrl.value.trim(),
                    adapter: form.adapter.value,
                    gateId: form.gateId.value.trim(),
                    description: form.description.value.trim(),
                    enabled: form.enabled.checked
                })
            });
            form.reset();
            await load();
        });

        rows.addEventListener('click', async (event) => {
            const button = event.target.closest('.delete-camera');
            if (!button) {
                return;
            }
            await request(`/api/cameras/${encodeURIComponent(button.dataset.id)}`, { method: 'DELETE' });
            await load();
        });

        load().catch(() => {});
    });

    on('gates', () => {
        const form = document.getElementById('gate-form');
        const rows = document.getElementById('gate-rows');

        async function load() {
            const data = await request('/api/gates');
            rows.innerHTML = data.items.map((item) => `
                <tr>
                    <td>${item.name}</td>
                    <td>${(item.insideCameraIds || []).join(', ') || '-'}</td>
                    <td>${(item.outsideCameraIds || []).join(', ') || '-'}</td>
                    <td><button data-id="${item.id}" class="delete-gate">${label('labelDelete', 'Delete')}</button></td>
                </tr>
            `).join('');
        }

        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            await request('/api/gates', {
                method: 'POST',
                body: JSON.stringify({
                    name: form.name.value.trim(),
                    direction: 'entry',
                    insideCameraIds: form.insideCameraIds.value.split(',').map((value) => value.trim()).filter(Boolean),
                    outsideCameraIds: form.outsideCameraIds.value.split(',').map((value) => value.trim()).filter(Boolean),
                    crossingLine: {
                        x1: Number(form.lineX1.value || 0.2),
                        y1: Number(form.lineY1.value || 0.5),
                        x2: Number(form.lineX2.value || 0.8),
                        y2: Number(form.lineY2.value || 0.5)
                    }
                })
            });
            form.reset();
            await load();
        });

        rows.addEventListener('click', async (event) => {
            const button = event.target.closest('.delete-gate');
            if (!button) {
                return;
            }
            await request(`/api/gates/${encodeURIComponent(button.dataset.id)}`, { method: 'DELETE' });
            await load();
        });

        load().catch(() => {});
    });

    on('components', () => {
        const rows = document.getElementById('component-rows');
        const trackingForm = document.getElementById('vehicle-tracking-form');

        function applyTrackingConfig(item) {
            if (!trackingForm || !item) {
                return;
            }
            trackingForm.maxLostFrames.value = String(item.maxLostFrames ?? 24);
            trackingForm.trackHighThreshold.value = String(item.trackHighThreshold ?? 0.55);
            trackingForm.trackLowThreshold.value = String(item.trackLowThreshold ?? 0.1);
            trackingForm.newTrackThreshold.value = String(item.newTrackThreshold ?? 0.6);
            trackingForm.matchThreshold.value = String(item.matchThreshold ?? 0.8);
            trackingForm.fuseScore.checked = item.fuseScore !== false;
        }

        async function load() {
            const data = await request('/api/components');
            const trackingItem = data.items.find((item) => item.id === 'vehicle-tracking');
            applyTrackingConfig(trackingItem ? trackingItem.config : null);
            rows.innerHTML = data.items.map((item) => `
                <tr>
                    <td>${item.name}</td>
                    <td>${item.version}</td>
                    <td>${localizeStatus(item.health)}</td>
                    <td>${item.missingRequiredModels && item.missingRequiredModels.length > 0 ? item.missingRequiredModels.join(', ') : '-'}</td>
                    <td>${item.enabled ? label('labelYes', 'Yes') : label('labelNo', 'No')}</td>
                    <td>
                        <button class="toggle-component" data-id="${item.id}" data-enabled="${item.enabled ? '1' : '0'}">${item.enabled ? label('labelDisable', 'Disable') : label('labelEnable', 'Enable')}</button>
                        <button class="reload-component" data-id="${item.id}">${label('labelReload', 'Reload')}</button>
                        ${item.missingRequiredModels && item.missingRequiredModels.length > 0 ? `<button class="install-models" data-id="${item.id}">${label('labelInstallModels', 'Install Model(s)')}</button>` : ''}
                    </td>
                </tr>
            `).join('');
        }

        if (trackingForm) {
            trackingForm.addEventListener('submit', async (event) => {
                event.preventDefault();
                await request('/api/components/vehicle-tracking/configure', {
                    method: 'POST',
                    body: JSON.stringify({
                        config: {
                            maxLostFrames: Number(trackingForm.maxLostFrames.value || 24),
                            trackHighThreshold: Number(trackingForm.trackHighThreshold.value || 0.55),
                            trackLowThreshold: Number(trackingForm.trackLowThreshold.value || 0.1),
                            newTrackThreshold: Number(trackingForm.newTrackThreshold.value || 0.6),
                            matchThreshold: Number(trackingForm.matchThreshold.value || 0.8),
                            fuseScore: trackingForm.fuseScore.checked
                        }
                    })
                });
                await load();
            });
        }

        rows.addEventListener('click', async (event) => {
            const toggle = event.target.closest('.toggle-component');
            if (toggle) {
                await request(`/api/components/${encodeURIComponent(toggle.dataset.id)}/toggle`, {
                    method: 'POST',
                    body: JSON.stringify({ enabled: toggle.dataset.enabled !== '1' })
                });
                await load();
                return;
            }
            const reload = event.target.closest('.reload-component');
            if (reload) {
                await request(`/api/components/${encodeURIComponent(reload.dataset.id)}/reload`, {
                    method: 'POST',
                    body: JSON.stringify({})
                });
                await load();
                return;
            }
            const install = event.target.closest('.install-models');
            if (install) {
                await request(`/api/components/${encodeURIComponent(install.dataset.id)}/install`, {
                    method: 'POST',
                    body: JSON.stringify({ execute: true })
                });
                await load();
            }
        });

        load().catch(() => {});
    });

    on('registry', () => {
        const form = document.getElementById('registry-form');
        const rows = document.getElementById('registry-rows');

        async function load() {
            const data = await request('/api/vehicle-registry');
            rows.innerHTML = data.items.map((item) => `
                <tr>
                    <td>${item.plate || '-'}</td>
                    <td>${item.owner || '-'}</td>
                    <td>${item.department || '-'}</td>
                    <td>${Array.isArray(item.trackIds) && item.trackIds.length ? item.trackIds.join(', ') : '-'}</td>
                    <td>${Array.isArray(item.images) ? item.images.length : 0}</td>
                    <td><button data-id="${item._id}" class="delete-vehicle">${label('labelDelete', 'Delete')}</button></td>
                </tr>
            `).join('');
        }

        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            await request('/api/vehicle-registry', {
                method: 'POST',
                body: JSON.stringify({
                    plate: form.plate.value.trim(),
                    owner: form.owner.value.trim(),
                    department: form.department.value.trim(),
                    notes: form.notes.value.trim(),
                    trackIds: form.trackIds.value.split(',').map((value) => value.trim()).filter(Boolean)
                })
            });
            form.reset();
            await load();
        });

        rows.addEventListener('click', async (event) => {
            const button = event.target.closest('.delete-vehicle');
            if (!button) {
                return;
            }
            await request(`/api/vehicle-registry/${encodeURIComponent(button.dataset.id)}`, { method: 'DELETE' });
            await load();
        });

        load().catch(() => {});
    });

    on('history', () => {
        const rows = document.getElementById('visit-rows');

        async function load() {
            const data = await request('/api/vehicle-visits?limit=100');
            rows.innerHTML = data.items.map((item) => {
                const thumbnailPath = String(item.exitThumbnailPath || item.entryThumbnailPath || '').trim();
                const thumbnailName = thumbnailPath ? thumbnailPath.split(/[\\/]/).pop() : '';
                const thumbnailCell = thumbnailName
                    ? `<a href="/api/thumbnails/vehicles/${encodeURIComponent(thumbnailName)}" target="_blank" rel="noreferrer">${thumbnailName}</a>`
                    : '-';
                return `
                    <tr>
                        <td>${item.vehicleId || '-'}</td>
                        <td>${item.registryPlate || '-'}</td>
                        <td>${item.registryOwner || '-'}</td>
                        <td>${item.enteredAt || '-'}</td>
                        <td>${item.exitedAt || '-'}</td>
                        <td>${Number(item.durationSeconds || 0)}</td>
                        <td>${item.entryGateId || '-'}</td>
                        <td>${item.exitGateId || '-'}</td>
                        <td>${item.confidence != null ? Number(item.confidence).toFixed(2) : '-'}</td>
                        <td>${thumbnailCell}</td>
                    </tr>
                `;
            }).join('');
        }

        load().catch(() => {});
    });

    on('dataset', () => {
        const rows = document.getElementById('dataset-rows');
        const settingsForm = document.getElementById('dataset-settings-form');

        async function load() {
            const data = await request('/api/dataset');
            rows.innerHTML = data.items.map((item) => `
                <tr>
                    <td>${item.fileName}</td>
                    <td>${item.trackId}</td>
                    <td>${item.timestamp}</td>
                    <td>${item.label || ''}</td>
                    <td><button data-id="${item._id}" class="delete-dataset">${label('labelDelete', 'Delete')}</button></td>
                </tr>
            `).join('');
        }

        settingsForm.addEventListener('submit', async (event) => {
            event.preventDefault();
            await request('/api/dataset/settings', {
                method: 'POST',
                body: JSON.stringify({
                    datasetCollectionEnabled: settingsForm.datasetCollectionEnabled.checked,
                    datasetLimit: Number(settingsForm.datasetLimit.value)
                })
            });

            request('/api/system').then((data) => {
                settingsForm.datasetCollectionEnabled.checked = data.system.datasetCollectionEnabled === true;
                settingsForm.datasetLimit.value = String(data.system.datasetLimit || 1500);
            }).catch(() => {});
        });

        rows.addEventListener('click', async (event) => {
            const button = event.target.closest('.delete-dataset');
            if (!button) {
                return;
            }
            await request(`/api/dataset/${encodeURIComponent(button.dataset.id)}`, { method: 'DELETE' });
            await load();
        });

        load().catch(() => {});
    });

    on('dashboard', () => {
        const refresh = async () => {
            await request('/api/dashboard/stats');
        };
        setInterval(() => {
            refresh().catch(() => {});
        }, 10000);
    });
})();
