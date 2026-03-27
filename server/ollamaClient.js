class OllamaClient {
    constructor(baseUrl = 'http://127.0.0.1:11434') {
        this.baseUrl = baseUrl;
    }

    async generate(model, prompt, system, options = {}) {
        const body = {
            model,
            prompt,
            system,
            stream: false,
            ...options
        };

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), options.timeout || 120000);

        try {
            const res = await fetch(`${this.baseUrl}/api/generate`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
                signal: controller.signal
            });
            if (!res.ok) throw new Error(`Ollama error ${res.status}: ${await res.text()}`);
            const data = await res.json();
            return data.response;
        } finally {
            clearTimeout(timeout);
        }
    }

    async *generateStream(model, prompt, system, options = {}) {
        const body = {
            model,
            prompt,
            system,
            stream: true,
            ...options
        };
        // Remove our custom keys from the body sent to Ollama
        const timeout = options.timeout || 120000;
        delete body.timeout;

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeout);

        try {
            const res = await fetch(`${this.baseUrl}/api/generate`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
                signal: controller.signal
            });

            if (!res.ok) throw new Error(`Ollama error ${res.status}: ${await res.text()}`);

            const reader = res.body;
            const decoder = new TextDecoder();
            let buffer = '';

            for await (const chunk of reader) {
                buffer += decoder.decode(chunk, { stream: true });
                const lines = buffer.split('\n');
                buffer = lines.pop(); // keep incomplete line in buffer

                for (const line of lines) {
                    if (!line.trim()) continue;
                    try {
                        const data = JSON.parse(line);
                        yield data;
                        if (data.done) return;
                    } catch {
                        // skip malformed lines
                    }
                }
            }

            // Process remaining buffer
            if (buffer.trim()) {
                try {
                    const data = JSON.parse(buffer);
                    yield data;
                } catch {
                    // skip
                }
            }
        } finally {
            clearTimeout(timer);
        }
    }

    async loadModel(model, keepAlive = '10m') {
        const res = await fetch(`${this.baseUrl}/api/generate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ model, prompt: '', keep_alive: keepAlive })
        });
        if (!res.ok) throw new Error(`Failed to load model ${model}: ${res.status}`);
        // Consume the response
        const text = await res.text();
        return true;
    }

    async unloadModel(model) {
        const res = await fetch(`${this.baseUrl}/api/generate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ model, prompt: '', keep_alive: '0' })
        });
        if (!res.ok) throw new Error(`Failed to unload model ${model}: ${res.status}`);
        await res.text();
        return true;
    }

    async listLoaded() {
        const res = await fetch(`${this.baseUrl}/api/ps`);
        if (!res.ok) throw new Error(`Failed to list loaded models: ${res.status}`);
        const data = await res.json();
        return data.models || [];
    }

    async listAvailable() {
        const res = await fetch(`${this.baseUrl}/api/tags`);
        if (!res.ok) throw new Error(`Failed to list available models: ${res.status}`);
        const data = await res.json();
        return (data.models || []).map(m => m.name);
    }

    async isReachable() {
        try {
            const res = await fetch(`${this.baseUrl}/api/tags`, { signal: AbortSignal.timeout(5000) });
            return res.ok;
        } catch {
            return false;
        }
    }
}

module.exports = { OllamaClient };
