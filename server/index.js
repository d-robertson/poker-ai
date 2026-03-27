const express = require('express');
const { WebSocketServer } = require('ws');
const http = require('http');
const path = require('path');
const config = require('./config');
const { PokerGame } = require('./gameEngine');
const { OllamaClient } = require('./ollamaClient');
const { ModelManager } = require('./modelManager');
const { handleConnection } = require('./wsHandler');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

// Serve client files
app.use(express.static(path.join(__dirname, '..', 'client')));

// API endpoint for config
app.get('/api/config', (req, res) => {
    res.json({
        mode: config.mode,
        singleModel: config.singleModel,
        vramBudgetMB: config.vramBudgetMB,
        models: config.AI_PROFILES.map(p => ({
            name: p.name,
            tag: config.MODEL_MAP[p.name],
            style: p.style,
            thinking: p.thinking
        }))
    });
});

const ollama = new OllamaClient(config.ollamaHost);
const modelManager = new ModelManager(ollama);
const game = new PokerGame();

async function healthCheck() {
    console.log('=== Poker AI Server ===');
    console.log(`Mode: ${config.mode}`);
    console.log(`VRAM Budget: ${config.vramBudgetMB}MB`);
    console.log(`Ollama: ${config.ollamaHost}`);

    const reachable = await ollama.isReachable();
    if (!reachable) {
        console.warn('WARNING: Ollama is not running at ' + config.ollamaHost);
        console.warn('Start Ollama with: ollama serve');
        console.warn('The game will use heuristic fallback for AI decisions until Ollama is available.');
        return;
    }

    console.log('Ollama: Connected');

    try {
        const available = await ollama.listAvailable();
        const requiredModels = config.mode === 'single'
            ? [config.singleModel]
            : Object.values(config.MODEL_MAP);

        for (const model of requiredModels) {
            // Ollama model names may include :latest suffix
            const found = available.some(a => a === model || a.startsWith(model.split(':')[0]));
            if (found) {
                console.log(`  Model ${model}: Available`);
            } else {
                console.warn(`  Model ${model}: NOT FOUND - pull with: ollama pull ${model}`);
            }
        }
    } catch (err) {
        console.warn('Could not list models:', err.message);
    }
}

wss.on('connection', (ws) => {
    console.log('Client connected');
    handleConnection(ws, game, modelManager, ollama);
});

async function start() {
    await healthCheck();

    server.listen(config.port, () => {
        console.log(`\nPoker server running at http://localhost:${config.port}`);
        console.log('Open this URL in your browser to play!\n');
    });
}

start();
