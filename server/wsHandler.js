const config = require('./config');
const { buildSystemPrompt, buildSystemPromptThinking, buildDecisionPrompt, buildChatPrompt } = require('./promptBuilder');
const { ResponseParser } = require('./responseParser');

function broadcast(ws, msg) {
    if (ws.readyState === 1) { // WebSocket.OPEN
        ws.send(JSON.stringify(msg));
    }
}

function getRandomItem(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
}

function handleConnection(ws, game, modelManager, ollama) {
    // Send initial game state
    const initState = game.initGame();
    broadcast(ws, { type: 'gameState', state: initState });

    ws.on('message', async (raw) => {
        let msg;
        try {
            msg = JSON.parse(raw);
        } catch {
            return;
        }

        switch (msg.type) {
            case 'startHand': {
                const state = game.startHand();
                if (state.error) {
                    broadcast(ws, { type: 'error', message: state.error });
                    return;
                }
                broadcast(ws, { type: 'gameState', state: game.getStateForClient(0) });
                await runGameLoop(ws, game, modelManager, ollama);
                break;
            }

            case 'action': {
                if (game.getCurrentPlayerId() !== 0) return;
                const result = game.executeAction(0, msg.action, msg.amount);
                broadcast(ws, { type: 'gameState', state: game.getStateForClient(0) });

                if (result.handOver) {
                    broadcast(ws, { type: 'handOver' });
                } else {
                    await runGameLoop(ws, game, modelManager, ollama);
                }
                break;
            }

            case 'chatMessage': {
                handleHumanChat(ws, game, modelManager, ollama, msg.text);
                break;
            }
        }
    });

    ws.on('close', () => {
        console.log('Client disconnected');
    });
}

async function runGameLoop(ws, game, modelManager, ollama) {
    while (!game.isHandOver()) {
        const currentId = game.getCurrentPlayerId();
        if (currentId === 0) break; // Human's turn
        if (currentId === -1) break; // No players can act

        await processAITurn(ws, game, modelManager, ollama, currentId);

        // Small delay between AI actions for visual pacing
        await new Promise(r => setTimeout(r, 300));
    }

    if (game.isHandOver()) {
        broadcast(ws, { type: 'handOver' });
    }
}

async function processAITurn(ws, game, modelManager, ollama, playerId) {
    const player = game.players[playerId];
    const profile = player.profile;
    const modelTag = modelManager.getModelTag(profile.name);

    // Tell frontend this AI is thinking
    broadcast(ws, {
        type: 'aiThinking',
        playerId,
        modelName: profile.name,
        status: 'loading'
    });

    // Idle chatter from sidelined players (15% chance)
    if (profile.thinking && Math.random() < 0.15) {
        triggerIdleChatter(ws, game, playerId);
    }

    let usedFallback = false;
    let result = null;

    try {
        // Set upcoming models for smart eviction
        modelManager.setUpcomingModels(game.getUpcomingModels());

        // Load the model
        await modelManager.ensureLoaded(modelTag);

        broadcast(ws, {
            type: 'aiThinking',
            playerId,
            modelName: profile.name,
            status: 'thinking'
        });

        // Build prompt
        const gameState = game.getStateForAI(playerId);
        const isThinking = profile.thinking;
        const systemPrompt = isThinking ? buildSystemPromptThinking(profile) : buildSystemPrompt(profile);
        const userPrompt = buildDecisionPrompt(gameState);

        const temperature = config.TEMPERATURE_MAP[profile.style] || 0.6;

        // Stream inference
        let fullResponse = '';
        let inThinkBlock = false;

        const streamOptions = {
            temperature,
            num_predict: 512,
            timeout: config.inferenceTimeoutMs
        };

        // Non-thinking models use structured output for guaranteed valid actions
        if (!isThinking) {
            streamOptions.format = config.POKER_ACTION_SCHEMA;
        }

        const stream = ollama.generateStream(modelTag, userPrompt, systemPrompt, streamOptions);

        for await (const chunk of stream) {
            if (chunk.response) {
                fullResponse += chunk.response;

                // Stream thinking tokens to the UI
                if (fullResponse.includes('<think>') && !fullResponse.includes('</think>')) {
                    if (!inThinkBlock) {
                        inThinkBlock = true;
                    }
                    broadcast(ws, {
                        type: 'aiStream',
                        playerId,
                        token: chunk.response,
                        streamType: 'thought'
                    });
                } else if (inThinkBlock && fullResponse.includes('</think>')) {
                    inThinkBlock = false;
                }
            }
        }

        // Parse response
        const gameContext = {
            amountToCall: gameState.amountToCall,
            currentBet: gameState.currentBet,
            minimumRaise: gameState.minimumRaise,
            chips: gameState.chips,
            playerBet: gameState.playerBet
        };

        // Non-thinking models used structured output, so JSON is pre-validated
        result = isThinking
            ? ResponseParser.parse(fullResponse, gameContext)
            : ResponseParser.parseStructured(fullResponse, gameContext);

        if (!result) {
            console.log(`[AI] ${profile.name} parse failed. Raw: ${fullResponse.substring(0, 200)}`);

            // Retry once with structured output schema to force valid JSON
            if (config.maxParseRetries > 0) {
                const retryPrompt = userPrompt + '\n\nIMPORTANT: You MUST respond with valid JSON. Example: {"action":"call","thought":"...","chat":""}';
                const retryResponse = await ollama.generate(modelTag, retryPrompt, systemPrompt, {
                    temperature: 0.3,
                    num_predict: 256,
                    format: config.POKER_ACTION_SCHEMA,
                    timeout: config.inferenceTimeoutMs
                });
                result = ResponseParser.parseStructured(retryResponse, gameContext);
            }

            if (!result) {
                usedFallback = true;
            }
        }
    } catch (err) {
        console.error(`[AI] ${profile.name} inference error:`, err.message);
        usedFallback = true;
    }

    // Heuristic fallback
    if (usedFallback || !result) {
        result = game.executeAILogicFallback(playerId);
        result.thought = '';
        result.chat = '';
        broadcast(ws, {
            type: 'aiStream',
            playerId,
            token: '[Using backup brain]',
            streamType: 'system'
        });
    }

    // Execute the action
    const actionResult = game.executeAction(playerId, result.action, result.amount);

    broadcast(ws, {
        type: 'aiAction',
        playerId,
        action: result.action,
        amount: result.amount
    });

    // Chat message from LLM
    if (result.chat && result.chat.trim()) {
        broadcast(ws, {
            type: 'chatMessage',
            playerId,
            name: profile.name,
            text: result.chat
        });
    } else if (Math.random() < 0.20) {
        // Fallback: canned chat 20% of the time
        triggerCannedChat(ws, game, player, result.action);
    }

    // Send updated game state
    broadcast(ws, { type: 'gameState', state: game.getStateForClient(0) });
}

function triggerIdleChatter(ws, game, activePlayerId) {
    const idlePlayers = game.players.filter(p => !p.isHuman && p.id !== activePlayerId);
    if (idlePlayers.length === 0) return;

    const chatter = getRandomItem(idlePlayers);
    const currentEmotion = chatter.chips === 0 ? 'eliminated' : chatter.emotion;
    const bank = config.EMOTION_CHAT_BANKS[currentEmotion];
    if (!bank) return;

    let msg = getRandomItem(bank);

    // Occasionally direct at someone
    if (Math.random() < 0.3) {
        const others = game.players.filter(p => p.id !== chatter.id);
        if (others.length > 0) {
            const target = getRandomItem(others);
            msg = `@${target.name} ${msg}`;
        }
    }

    broadcast(ws, {
        type: 'chatMessage',
        playerId: chatter.id,
        name: chatter.name,
        text: msg
    });
}

function triggerCannedChat(ws, game, player, action) {
    const style = player.profile.style;
    const actionKey = action === 'check' ? 'call' : action;
    const bank = config.AI_CHAT_BANKS[style]?.[actionKey] || config.AI_CHAT_BANKS['abc']['call'];

    let msg;
    if (Math.random() < 0.4) {
        // Targeted
        const activeOpponents = game.players.filter(p => !p.folded && p.id !== player.id);
        if (activeOpponents.length > 0) {
            const target = getRandomItem(activeOpponents);
            const directedBanks = config.AI_TARGETED[style] || config.AI_TARGETED['abc'];
            msg = getRandomItem(directedBanks).replace('{target}', target.name);
        } else {
            msg = getRandomItem(bank);
        }
    } else {
        msg = getRandomItem(bank);
    }

    broadcast(ws, {
        type: 'chatMessage',
        playerId: player.id,
        name: player.name,
        text: msg
    });
}

function handleHumanChat(ws, game, modelManager, ollama, text) {
    // Broadcast human message
    broadcast(ws, {
        type: 'chatMessage',
        playerId: 0,
        name: 'Human',
        text
    });

    // Check for @mentions
    const lowerText = text.toLowerCase();
    for (const p of game.players) {
        if (!p.isHuman && lowerText.includes('@' + p.name.toLowerCase())) {
            // Delayed response
            setTimeout(async () => {
                let reply = '';
                const modelTag = modelManager.getModelTag(p.profile.name);

                // Try LLM chat if model is loaded
                if (modelManager.loadedModels.has(modelTag)) {
                    try {
                        const chatPrompt = buildChatPrompt(p.profile, text, 'Human');
                        reply = await ollama.generate(modelTag, chatPrompt.user, chatPrompt.system, {
                            num_predict: 64,
                            temperature: config.TEMPERATURE_MAP[p.profile.style] || 0.6,
                            timeout: config.chatInferenceTimeoutMs
                        });
                        reply = reply.trim().replace(/^["']|["']$/g, ''); // Strip quotes
                    } catch {
                        reply = ''; // Fall through to canned
                    }
                }

                // Canned fallback
                if (!reply) {
                    if (Math.random() < 0.6) {
                        if (p.folded || p.chips === 0) {
                            const emotion = p.chips === 0 ? 'eliminated' : p.emotion;
                            const bank = config.EMOTION_CHAT_BANKS[emotion];
                            reply = getRandomItem(bank);
                        } else {
                            const responses = config.AI_RESPONSES[p.profile.style] || config.AI_RESPONSES['abc'];
                            reply = getRandomItem(responses).replace('{sender}', 'Human');
                        }
                    } else {
                        const emotes = config.AI_EMOTES[p.profile.style] || config.AI_EMOTES['abc'];
                        reply = getRandomItem(emotes);
                    }
                }

                broadcast(ws, {
                    type: 'chatMessage',
                    playerId: p.id,
                    name: p.name,
                    text: reply
                });
            }, 1500 + Math.random() * 2500);

            break; // Only respond to first mention
        }
    }
}

module.exports = { handleConnection };
