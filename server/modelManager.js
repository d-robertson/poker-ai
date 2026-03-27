const config = require('./config');

class ModelManager {
    constructor(ollamaClient) {
        this.ollama = ollamaClient;
        this.loadedModels = new Map(); // modelTag -> { loadedAt, lastUsedAt, estimatedVram }
        this.vramBudget = config.vramBudgetMB;
        this.loading = false; // Simple lock to prevent concurrent loads
    }

    getModelTag(profileName) {
        if (config.mode === 'single') return config.singleModel;
        return config.MODEL_MAP[profileName];
    }

    getVramEstimate(modelTag) {
        return config.VRAM_ESTIMATES_MB[modelTag] || 1000;
    }

    async ensureLoaded(modelTag) {
        // If already tracked as loaded, just update timestamp
        if (this.loadedModels.has(modelTag)) {
            this.loadedModels.get(modelTag).lastUsedAt = Date.now();
            return;
        }

        // Wait if another model is loading
        while (this.loading) {
            await new Promise(r => setTimeout(r, 100));
        }

        // Double check after waiting
        if (this.loadedModels.has(modelTag)) {
            this.loadedModels.get(modelTag).lastUsedAt = Date.now();
            return;
        }

        this.loading = true;
        try {
            // Check if we need to free VRAM
            const needed = this.getVramEstimate(modelTag);
            await this.evictToFreeVram(needed);

            // Load the model
            console.log(`[ModelManager] Loading ${modelTag} (~${needed}MB)...`);
            const start = Date.now();
            await this.ollama.loadModel(modelTag, config.keepAlive);
            console.log(`[ModelManager] ${modelTag} loaded in ${Date.now() - start}ms`);

            this.loadedModels.set(modelTag, {
                loadedAt: Date.now(),
                lastUsedAt: Date.now(),
                estimatedVram: needed
            });
        } finally {
            this.loading = false;
        }
    }

    async evictToFreeVram(neededMB) {
        let currentUsage = this.getCurrentVramUsage();
        let available = this.vramBudget - currentUsage;

        while (available < neededMB && this.loadedModels.size > 0) {
            const candidate = this.getEvictionCandidate();
            if (!candidate) break;

            console.log(`[ModelManager] Evicting ${candidate} to free VRAM`);
            try {
                await this.ollama.unloadModel(candidate);
            } catch (err) {
                console.error(`[ModelManager] Failed to unload ${candidate}:`, err.message);
            }

            const info = this.loadedModels.get(candidate);
            this.loadedModels.delete(candidate);
            currentUsage -= (info?.estimatedVram || 0);
            available = this.vramBudget - currentUsage;
        }
    }

    getCurrentVramUsage() {
        let total = 0;
        for (const info of this.loadedModels.values()) {
            total += info.estimatedVram;
        }
        return total;
    }

    getEvictionCandidate(keepModels = []) {
        let oldest = null;
        let oldestTime = Infinity;

        for (const [tag, info] of this.loadedModels.entries()) {
            if (keepModels.includes(tag)) continue;
            if (info.lastUsedAt < oldestTime) {
                oldestTime = info.lastUsedAt;
                oldest = tag;
            }
        }
        return oldest;
    }

    // Smarter eviction that considers upcoming turns
    setUpcomingModels(models) {
        this._upcomingModels = models;
    }

    getEvictionCandidateWithLookahead() {
        const upcoming = this._upcomingModels || [];
        // First try to evict models NOT in the upcoming list
        const candidates = [...this.loadedModels.entries()]
            .filter(([tag]) => !upcoming.includes(tag))
            .sort((a, b) => a[1].lastUsedAt - b[1].lastUsedAt);

        if (candidates.length > 0) return candidates[0][0];

        // Fallback to pure LRU
        return this.getEvictionCandidate();
    }

    async syncWithOllama() {
        try {
            const loaded = await this.ollama.listLoaded();
            const knownTags = new Set(loaded.map(m => m.name));

            // Remove from our tracking anything Ollama unloaded
            for (const tag of this.loadedModels.keys()) {
                if (!knownTags.has(tag)) {
                    console.log(`[ModelManager] ${tag} was unloaded by Ollama, removing from tracker`);
                    this.loadedModels.delete(tag);
                }
            }
        } catch {
            // Ollama might not support /api/ps, that's ok
        }
    }
}

module.exports = { ModelManager };
