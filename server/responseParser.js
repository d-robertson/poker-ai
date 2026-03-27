class ResponseParser {
    /**
     * Fast path for structured output — JSON is already schema-valid from Ollama,
     * just needs game-context validation (e.g. don't fold when check is free).
     */
    static parseStructured(rawText, gameContext) {
        try {
            const parsed = typeof rawText === 'string' ? JSON.parse(rawText.trim()) : rawText;
            const validated = this.validateAction(parsed, gameContext);
            if (validated) {
                return {
                    action: validated.action,
                    amount: validated.amount || 0,
                    thought: parsed.thought || '',
                    chat: parsed.chat || ''
                };
            }
        } catch { /* fall through to full parse */ }
        return this.parse(rawText, gameContext);
    }

    static parse(rawText, gameContext) {
        // Step 1: Extract <think> block if present
        const { thinkContent, remainder } = this.extractThinkBlock(rawText);

        // Step 2: Try JSON extraction (multiple strategies)
        const jsonResult = this.extractJSON(remainder);

        if (jsonResult) {
            const validated = this.validateAction(jsonResult, gameContext);
            if (validated) {
                return {
                    action: validated.action,
                    amount: validated.amount || 0,
                    thought: thinkContent || jsonResult.thought || '',
                    chat: jsonResult.chat || ''
                };
            }
        }

        // Step 3: Regex fallback
        const regexResult = this.regexFallback(remainder || rawText, gameContext);
        if (regexResult) {
            return {
                action: regexResult.action,
                amount: regexResult.amount || 0,
                thought: thinkContent || '',
                chat: ''
            };
        }

        // Step 4: Total failure
        return null;
    }

    static extractThinkBlock(text) {
        const match = text.match(/<think>([\s\S]*?)<\/think>/);
        if (match) {
            return {
                thinkContent: match[1].trim(),
                remainder: text.slice(match.index + match[0].length).trim()
            };
        }
        // Handle unclosed <think> block (model ran out of tokens)
        const openMatch = text.match(/<think>([\s\S]*)/);
        if (openMatch && !text.includes('</think>')) {
            // Try to find JSON after the thinking content
            const jsonStart = openMatch[1].lastIndexOf('{');
            if (jsonStart !== -1) {
                return {
                    thinkContent: openMatch[1].slice(0, jsonStart).trim(),
                    remainder: openMatch[1].slice(jsonStart).trim()
                };
            }
            return {
                thinkContent: openMatch[1].trim(),
                remainder: ''
            };
        }
        return { thinkContent: null, remainder: text };
    }

    static extractJSON(text) {
        if (!text || text.trim().length === 0) return null;

        // Strategy A: Direct JSON.parse of trimmed text
        try {
            const trimmed = text.trim();
            if (trimmed.startsWith('{')) return JSON.parse(trimmed);
        } catch { /* continue */ }

        // Strategy B: Find first { ... } block using brace matching
        try {
            const start = text.indexOf('{');
            if (start !== -1) {
                let depth = 0;
                for (let i = start; i < text.length; i++) {
                    if (text[i] === '{') depth++;
                    if (text[i] === '}') depth--;
                    if (depth === 0) {
                        return JSON.parse(text.substring(start, i + 1));
                    }
                }
            }
        } catch { /* continue */ }

        // Strategy C: JSON inside markdown code blocks
        try {
            const codeBlock = text.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/);
            if (codeBlock) return JSON.parse(codeBlock[1]);
        } catch { /* continue */ }

        // Strategy D: Find JSON-like patterns with relaxed parsing
        try {
            // Handle single quotes instead of double quotes
            const singleQuote = text.match(/\{[^}]+\}/);
            if (singleQuote) {
                const fixed = singleQuote[0].replace(/'/g, '"');
                return JSON.parse(fixed);
            }
        } catch { /* continue */ }

        return null;
    }

    static validateAction(parsed, ctx) {
        const action = (parsed.action || '').toLowerCase().trim();

        const actionMap = {
            'fold': 'fold', 'call': 'call', 'check': 'check', 'raise': 'raise',
            'bet': 'raise', 'all-in': 'raise', 'allin': 'raise', 'all in': 'raise'
        };

        const normalizedAction = actionMap[action];
        if (!normalizedAction) return null;

        // Prevent folding when check is free
        if (normalizedAction === 'fold' && ctx.amountToCall === 0) {
            return { action: 'check', amount: 0 };
        }

        // Convert check to call if there's a bet (model confused)
        if (normalizedAction === 'check' && ctx.amountToCall > 0) {
            return { action: 'call', amount: 0 };
        }

        if (normalizedAction === 'raise') {
            let amount = parseInt(parsed.amount) || 0;
            const minRaise = ctx.currentBet + ctx.minimumRaise;

            if (amount < minRaise) amount = minRaise;
            if (amount > ctx.chips + ctx.playerBet) amount = ctx.chips + ctx.playerBet;

            // If they can't even min-raise, just call
            if (ctx.chips <= ctx.amountToCall) {
                return { action: 'call', amount: 0 };
            }

            return { action: 'raise', amount };
        }

        return { action: normalizedAction, amount: 0 };
    }

    static regexFallback(text, ctx) {
        const lower = text.toLowerCase();

        // Look for explicit action words
        if (/\b(i fold|action.*fold|"fold"|'fold')\b/.test(lower)) {
            if (ctx.amountToCall === 0) return { action: 'check' };
            return { action: 'fold' };
        }
        if (/\b(i raise|action.*raise|"raise"|'raise'|i bet|action.*bet)\b/.test(lower)) {
            const numMatch = lower.match(/(?:raise|bet)[^0-9]*(\d+)/);
            let amount = numMatch ? parseInt(numMatch[1]) : ctx.currentBet + ctx.minimumRaise;
            if (amount < ctx.currentBet + ctx.minimumRaise) amount = ctx.currentBet + ctx.minimumRaise;
            if (amount > ctx.chips + ctx.playerBet) amount = ctx.chips + ctx.playerBet;
            return { action: 'raise', amount };
        }
        if (/\b(i call|action.*call|"call"|'call')\b/.test(lower)) return { action: 'call' };
        if (/\b(i check|action.*check|"check"|'check')\b/.test(lower)) {
            if (ctx.amountToCall > 0) return { action: 'call' };
            return { action: 'check' };
        }
        if (/\ball[\s-]?in\b/.test(lower)) return { action: 'raise', amount: ctx.chips + ctx.playerBet };

        return null;
    }
}

module.exports = { ResponseParser };
