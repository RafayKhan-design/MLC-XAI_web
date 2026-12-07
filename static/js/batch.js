/**
 * Batch Image Classification Page JavaScript
 * Uses SSE streaming so each image card appears immediately after
 * classification, with XAI maps appearing one-by-one as they compute.
 */

function initBatchPage() {
    const dropZone      = document.getElementById('batchDropZone');
    const fileInput     = document.getElementById('batchFileInput');
    const fileList      = document.getElementById('fileList');
    const filesContainer = document.getElementById('files');
    const batchForm     = document.getElementById('batchForm');
    const submitBtn     = document.getElementById('batchSubmitBtn');
    const btnText       = document.getElementById('batchBtnText');
    const btnLoader     = document.getElementById('batchBtnLoader');
    const batchResults  = document.getElementById('batchResults');
    const resultsGrid   = document.getElementById('resultsGrid');

    let selectedFiles = [];

    // ── Drag & Drop ──────────────────────────────────────────────────────────
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(evt => {
        document.addEventListener(evt, preventDefaults, false);
        dropZone.addEventListener(evt, preventDefaults, false);
    });

    function preventDefaults(e) {
        e.preventDefault();
        e.stopPropagation();
    }

    ['dragenter', 'dragover'].forEach(evt =>
        dropZone.addEventListener(evt, () => dropZone.classList.add('dragover'), false)
    );
    ['dragleave', 'drop'].forEach(evt =>
        dropZone.addEventListener(evt, () => dropZone.classList.remove('dragover'), false)
    );

    dropZone.addEventListener('drop', e => {
        e.preventDefault();
        e.stopPropagation();
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0)
            handleFiles(Array.from(e.dataTransfer.files));
    }, false);

    dropZone.addEventListener('click', () => fileInput.click());

    fileInput.addEventListener('change', e => {
        if (e.target.files && e.target.files.length > 0)
            handleFiles(Array.from(e.target.files));
    });

    // ── File handling ─────────────────────────────────────────────────────────
    function handleFiles(files) {
        const validTypes = ['image/png', 'image/jpeg', 'image/jpg'];
        const maxSize    = 10 * 1024 * 1024;

        const validFiles = files.filter(f => {
            if (!validTypes.includes(f.type))  { showError(`Invalid file type: ${f.name}`); return false; }
            if (f.size > maxSize)              { showError(`File too large: ${f.name}`);    return false; }
            return true;
        });

        const remaining = 5 - selectedFiles.length;
        if (validFiles.length > remaining) showError(`Only ${remaining} more file(s) can be added (max 5).`);
        selectedFiles = [...selectedFiles, ...validFiles.slice(0, remaining)];
        updateFileList();
    }

    function updateFileList() {
        if (selectedFiles.length === 0) {
            fileList.classList.add('hidden');
            submitBtn.disabled = true;
            return;
        }
        fileList.classList.remove('hidden');
        submitBtn.disabled = false;
        filesContainer.innerHTML = '';

        selectedFiles.forEach((file, idx) => {
            const item = document.createElement('div');
            item.className = 'file-item';
            item.innerHTML = `
                <span class="file-name">${escapeHtml(file.name)}</span>
                <div class="flex items-center gap-2">
                    <span class="file-size">${formatFileSize(file.size)}</span>
                    <span class="remove-file cursor-pointer text-red-400 hover:text-red-300 text-lg font-bold px-1" data-index="${idx}">&times;</span>
                </div>`;
            filesContainer.appendChild(item);
        });

        document.querySelectorAll('.remove-file').forEach(btn => {
            btn.addEventListener('click', () => {
                selectedFiles.splice(parseInt(btn.dataset.index), 1);
                updateFileList();
            });
        });
    }

    function formatFileSize(bytes) {
        if (bytes < 1024)        return bytes + ' B';
        if (bytes < 1048576)     return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / 1048576).toFixed(1) + ' MB';
    }

    // ── Form submit — SSE streaming ───────────────────────────────────────────
    batchForm.addEventListener('submit', async e => {
        e.preventDefault();
        if (selectedFiles.length === 0) { showError('Please select at least one file.'); return; }

        submitBtn.disabled = true;
        btnText.classList.add('hidden');
        document.getElementById('batchBtnIcon').classList.add('hidden');
        btnLoader.classList.remove('hidden');

        // Reset error + results
        const statusMessage = document.getElementById('statusMessage');
        statusMessage.classList.add('hidden');
        resultsGrid.innerHTML = '';
        batchResults.classList.add('hidden');
        document.getElementById('xaiProgressBadge').classList.add('hidden');

        try {
            const formData = new FormData();
            selectedFiles.forEach(f => formData.append('files', f));

            const response = await fetch('/api/batch/stream', {
                method: 'POST',
                body: formData
            });

            if (!response.ok) {
                let msg = `Server error (${response.status})`;
                try { const d = await response.json(); if (d.error) msg = d.error; } catch (_) {}
                throw new Error(msg);
            }

            const ct = response.headers.get('content-type') || '';
            if (!ct.includes('text/event-stream')) {
                throw new Error('Server did not return an event stream. Are you logged in?');
            }

            batchResults.classList.remove('hidden');

            // ── read SSE line by line ──
            const reader  = response.body.getReader();
            const decoder = new TextDecoder();
            let buffer    = '';

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;

                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split('\n');
                buffer = lines.pop(); // keep incomplete last line

                for (const line of lines) {
                    if (!line.startsWith('data: ')) continue;
                    try {
                        handleBatchEvent(JSON.parse(line.slice(6)));
                    } catch (err) {
                        console.error('SSE parse error:', err, line.slice(0, 120));
                    }
                }
            }

        } catch (err) {
            console.error('Batch stream error:', err);
            const statusMessage = document.getElementById('statusMessage');
            document.getElementById('statusText').textContent = err.message || 'Classification failed';
            statusMessage.classList.remove('hidden');
        } finally {
            submitBtn.disabled = false;
            btnText.classList.remove('hidden');
            document.getElementById('batchBtnIcon').classList.remove('hidden');
            btnLoader.classList.add('hidden');
            document.getElementById('xaiProgressBadge').classList.add('hidden');
        }
    });

    // ── SSE event dispatcher ──────────────────────────────────────────────────
    function handleBatchEvent(event) {
        switch (event.type) {
            case 'image_result':
                createResultCard(event);
                batchResults.classList.remove('hidden');
                // The prediction is saved by now: show it in the history
                if (window.refreshHistory) window.refreshHistory();
                if (event.xai_available !== false) {
                    document.getElementById('xaiProgressBadge').classList.remove('hidden');
                }
                batchResults.scrollIntoView({ behavior: 'smooth', block: 'start' });
                break;
            case 'xai':
                addXaiImage(event.index, event.key, event.image, event.elapsed, event.explanation);
                break;
            case 'xai_explanations':
                applyFinalExplanations(event);
                break;
            case 'image_error':
                createErrorCard(event);
                batchResults.classList.remove('hidden');
                break;
            case 'xai_error':
                console.warn('XAI error for image', event.index, ':', event.error);
                break;
            case 'done':
                document.getElementById('xaiProgressBadge').classList.add('hidden');
                setupLightbox();
                break;
        }
    }

    // ── XAI label map ─────────────────────────────────────────────────────────
    const XAI_LABELS = {
        lime:                  'LIME',
        shap:                  'SHAP',
        score_cam:             'Score-CAM',
        saliency:              'Saliency Map',
        integrated_gradients:  'Integrated Gradients',
        smoothgrad:            'SmoothGrad',
        gradient_input:        'Gradient × Input',
        occlusion:             'Occlusion',
        deeplift:              'DeepLIFT',
    };

    // ── Create a result card when classification finishes ─────────────────────
    function createResultCard(data) {
        const card = document.createElement('div');
        card.id        = `batch-card-${data.index}`;
        card.className = 'batch-card card-fade-in';
        card.innerHTML = `
            <div class="p-3 sm:p-4">
                <img class="w-full h-44 sm:h-52 object-cover rounded-xl"
                     src="data:image/jpeg;base64,${data.image_base64}"
                     alt="${escapeHtml(data.filename)}">
            </div>
            <div class="px-4 sm:px-5 pb-4 sm:pb-5">
                <p class="batch-name text-xs text-slate-500 mb-1">${escapeHtml(data.filename)}</p>
                <h3 class="batch-class text-lg sm:text-xl font-bold text-cyan-400 mb-3">${escapeHtml(String(data.class_name).replace(/_/g, ' '))}</h3>
                <div class="mb-1 flex justify-between text-sm">
                    <span class="text-slate-400">Confidence</span>
                    <span class="font-semibold text-slate-200">${data.confidence}%</span>
                </div>
                <div class="conf-track">
                    <div class="conf-fill" style="width: ${data.confidence}%"></div>
                </div>
            </div>`;

        // General users get classification only: no explainability section
        if (data.xai_available === false) {
            resultsGrid.appendChild(card);
            return;
        }

        card.querySelector('.px-4.pb-4, .px-5.pb-5').insertAdjacentHTML('beforeend',
            '<button class="xai-toggle-btn">View XAI Explanations</button>');
        card.insertAdjacentHTML('beforeend', `
            <!-- XAI Section -->
            <div class="xai-section hidden border-t border-white/5 px-4 sm:px-5 pb-4 sm:pb-5 pt-4">
                <p class="xai-status text-xs text-slate-500 mb-3 animate-pulse">⏳ Computing XAI methods…</p>
                <div class="xai-grid grid grid-cols-2 gap-3"></div>
            </div>`);

        // expand/collapse
        card.querySelector('.xai-toggle-btn').addEventListener('click', function () {
            const sec = card.querySelector('.xai-section');
            sec.classList.toggle('hidden');
            this.textContent = sec.classList.contains('hidden') ? 'View XAI Explanations' : 'Hide XAI Explanations';
        });

        resultsGrid.appendChild(card);
    }

    // ── Add one XAI image to an existing card ─────────────────────────────────
    function addXaiImage(index, key, b64, elapsed, explanation) {
        const card = document.getElementById(`batch-card-${index}`);
        if (!card) return;

        const grid = card.querySelector('.xai-grid');
        const label = XAI_LABELS[key] || key;

        // Remove "computing" placeholder after first XAI arrives
        const statusEl = card.querySelector('.xai-status');
        if (statusEl) statusEl.remove();

        let cell = grid.querySelector(`[data-xai="${key}"]`);
        if (!cell) {
            cell = document.createElement('div');
            cell.setAttribute('data-xai', key);
            cell.className = 'card-fade-in';
            cell.innerHTML = `
                <p class="xai-label text-xs font-medium text-cyan-400/80 mb-1">
                    ${escapeHtml(label)}
                    <span class="text-slate-600 ml-1">${elapsed}s</span>
                </p>
                <img class="xai-thumb xai-method"
                     src="data:image/png;base64,${b64}" alt="${escapeHtml(label)}">
                <p class="xai-explain text-[11px] leading-snug text-slate-400 mt-1"></p>`;
            grid.appendChild(cell);
        }

        if (explanation) {
            const textEl = cell.querySelector('.xai-explain');
            textEl.textContent = explanation.interpretation || '';
            if (explanation.what_it_does) textEl.title = explanation.what_it_does;
        }

        // Auto-expand XAI section on first arrival
        const sec = card.querySelector('.xai-section');
        if (sec.classList.contains('hidden')) {
            sec.classList.remove('hidden');
            const btn = card.querySelector('.xai-toggle-btn');
            if (btn) btn.textContent = 'Hide XAI Explanations';
        }
    }

    // ── Replace measured text with the final (AI) explanations ───────────────
    function applyFinalExplanations(event) {
        const card = document.getElementById(`batch-card-${event.index}`);
        if (!card) return;

        Object.entries(event.methods || {}).forEach(([key, text]) => {
            const textEl = card.querySelector(`[data-xai="${key}"] .xai-explain`);
            if (textEl && text) textEl.textContent = text;
        });

        if (event.summary) {
            let summaryEl = card.querySelector('.xai-summary');
            if (!summaryEl) {
                summaryEl = document.createElement('p');
                summaryEl.className = 'xai-summary text-xs leading-snug text-slate-300 mb-3';
                const grid = card.querySelector('.xai-grid');
                grid.parentNode.insertBefore(summaryEl, grid);
            }
            summaryEl.textContent = event.summary;
        }

        const source = event.source === 'ai-vision'
            ? `Explanations written at run time by ${event.model}, which looked at each heatmap's highlighted area.`
            : event.source === 'ai'
                ? `Explanations written at run time by ${event.model} from measurements of each heatmap.`
                : 'Explanations generated from measurements of each heatmap.';
        let noteEl = card.querySelector('.xai-source');
        if (!noteEl) {
            noteEl = document.createElement('p');
            noteEl.className = 'xai-source text-[10px] text-slate-600 mt-3';
            card.querySelector('.xai-section').appendChild(noteEl);
        }
        noteEl.textContent = source;
    }

    // ── Create an error card ──────────────────────────────────────────────────
    function createErrorCard(data) {
        const card = document.createElement('div');
        card.className = 'batch-card card-fade-in border-red-500/30';
        card.innerHTML = `
            <div class="p-5 sm:p-6 text-center">
                <p class="text-red-400 font-semibold text-lg mb-1">Processing Error</p>
                <p class="batch-name text-slate-500 text-xs mb-2">${escapeHtml(data.filename || '')}</p>
                <p class="text-red-300 text-sm">${escapeHtml(data.error || 'Processing failed')}</p>
            </div>`;
        resultsGrid.appendChild(card);
    }

    // ── Lightbox (same as single.html) ───────────────────────────────────────
    function setupLightbox() {
        const lightbox      = document.getElementById('lightbox');
        const lightboxImage = document.getElementById('lightboxImage');
        const closeLightbox = document.getElementById('closeLightbox');

        // Re-bind all XAI thumbnails
        document.querySelectorAll('.xai-method').forEach(img => {
            const fresh = img.cloneNode(true);
            img.replaceWith(fresh);
            fresh.addEventListener('click', () => {
                lightboxImage.src = fresh.src;
                lightbox.classList.remove('hidden');
            });
        });

        if (closeLightbox && !closeLightbox._bound) {
            closeLightbox._bound = true;
            closeLightbox.addEventListener('click', () => lightbox.classList.add('hidden'));
            lightbox.addEventListener('click', e => { if (e.target === lightbox) lightbox.classList.add('hidden'); });
            document.addEventListener('keydown', e => {
                if (e.key === 'Escape' && !lightbox.classList.contains('hidden'))
                    lightbox.classList.add('hidden');
            });
        }
    }

    // ── Helpers ───────────────────────────────────────────────────────────────
    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }
}

// ── Global error helper (called from outside initBatchPage too) ───────────────
function showError(message) {
    const container = document.querySelector('.max-w-7xl') || document.body;
    const el = document.createElement('div');
    el.className = 'bg-red-900/70 border-l-4 border-red-500 text-red-200 p-4 mb-2 rounded flash-message';
    el.innerHTML = `<p>${message}</p>`;
    container.insertBefore(el, container.firstChild);
    setTimeout(() => el.remove(), 6000);
}

// ── Inject fadeIn animation if not already present ────────────────────────────
(function () {
    if (document.getElementById('batchFadeInStyle')) return;
    const s = document.createElement('style');
    s.id = 'batchFadeInStyle';
    s.textContent = `
        @keyframes fadeIn {
            from { opacity: 0; transform: scale(0.96) translateY(6px); }
            to   { opacity: 1; transform: scale(1)    translateY(0);   }
        }
        .animate-fadeIn { animation: fadeIn 0.35s ease-out both; }
    `;
    document.head.appendChild(s);
})();