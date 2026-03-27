const SUIT_SYMBOLS = { hearts: 'h', diamonds: 'd', clubs: 'c', spades: 's' };

const PERSONALITY_DESCRIPTIONS = {
    chaotic: "You are unpredictable and erratic. You make wild plays, random bluffs, and don't follow conventional strategy. You find poker hilarious and don't take it seriously.",
    passive: "You are timid and cautious. You prefer to call rather than raise, and fold when facing aggression. You avoid confrontation and play scared.",
    "weak-tight": "You only play premium hands and fold everything else. When you do play, you are passive. You are easy to exploit because you are predictable.",
    abc: "You play solid, fundamental poker. You raise with good hands, call with decent ones, fold bad ones. You follow pot odds and basic strategy.",
    aggressive: "You are a loose-aggressive player. You raise frequently, put pressure on opponents, and love to bluff. You bully smaller stacks and play fast.",
    "tight-aggressive": "You are selective but fierce. You wait for strong hands and then bet aggressively for value. You occasionally make well-timed bluffs.",
    balanced: "You play GTO (Game Theory Optimal) poker. You balance your ranges between value bets and bluffs. You are very hard to exploit.",
    shark: "You are an elite player. You exploit opponents' weaknesses, adjust to their tendencies, calculate implied odds, and make sophisticated plays. You are the best at the table."
};

function formatCards(cards) {
    if (!cards || cards.length === 0) return '[none yet]';
    return cards.map(c => `${c.rank}${SUIT_SYMBOLS[c.suit]}`).join(' ');
}

function buildSystemPrompt(profile) {
    return `You are "${profile.name}", an AI playing Texas Hold'em poker.
Personality: ${PERSONALITY_DESCRIPTIONS[profile.style]}

You must respond with a JSON object containing your decision. No other text outside the JSON.

JSON format:
{
  "thought": "Your brief internal reasoning (2-3 sentences max)",
  "action": "fold" | "call" | "check" | "raise",
  "amount": <number, only required if action is "raise">,
  "chat": "Optional short table talk message (1 sentence, in character, or empty string)"
}

Rules:
- "check" is only valid when there is nothing to call (the bet to you is $0).
- "call" matches the current bet. If you cannot afford the full call, you go all-in for what you have.
- "raise" must specify an amount that is at least the current bet + minimum raise. If your raise amount equals or exceeds your total chips, you are going all-in.
- "fold" surrenders your hand. Do NOT fold when you can check for free.
- The "amount" field for "raise" is the TOTAL bet size (not the increment).`;
}

function buildSystemPromptThinking(profile) {
    return `You are "${profile.name}", an AI playing Texas Hold'em poker.
Personality: ${PERSONALITY_DESCRIPTIONS[profile.style]}

Think through your decision step by step, then provide your answer as a JSON object.

JSON format (after your thinking):
{
  "thought": "Brief summary of your reasoning",
  "action": "fold" | "call" | "check" | "raise",
  "amount": <number, only required if action is "raise">,
  "chat": "Optional short table talk message (1 sentence, in character, or empty string)"
}

Rules:
- "check" is only valid when there is nothing to call (the bet to you is $0).
- "call" matches the current bet. If you cannot afford the full call, you go all-in for what you have.
- "raise" must specify an amount that is at least the current bet + minimum raise. If your raise amount equals or exceeds your total chips, you are going all-in.
- "fold" surrenders your hand. Do NOT fold when you can check for free.
- The "amount" field for "raise" is the TOTAL bet size (not the increment).`;
}

function buildDecisionPrompt(gameState) {
    const {
        holeCards, communityCards, pot, currentBet, playerBet,
        chips, minimumRaise, activePlayers, position,
        bettingRound, recentActions, amountToCall, canCheck
    } = gameState;

    const minRaiseTo = currentBet + minimumRaise;

    let prompt = `=== POKER HAND STATE ===
Round: ${bettingRound}
Your hole cards: ${formatCards(holeCards)}
Community cards: ${formatCards(communityCards)}

Pot: $${pot}
Current bet: $${currentBet}
Your current bet this round: $${playerBet}
Amount to call: $${amountToCall}
Minimum raise to: $${minRaiseTo}
Your chips: $${chips}

Players still in hand: ${activePlayers.map(p => `${p.name}($${p.chips}${p.allIn ? ',ALL-IN' : ''})`).join(', ')}
Your position: ${position}

Recent actions this round:
${recentActions.length > 0 ? recentActions.join('\n') : '(none yet)'}

${canCheck ? 'You can CHECK (free) or RAISE.' : `You must CALL $${amountToCall}, RAISE to at least $${minRaiseTo}, or FOLD.`}

Decide your action now. Respond ONLY with the JSON object.`;

    return prompt;
}

function buildChatPrompt(profile, context, mentionedBy = null) {
    const system = `You are "${profile.name}" at a poker table. Personality: ${PERSONALITY_DESCRIPTIONS[profile.style]}. Respond with a single short sentence of table talk. Be in character. No JSON, just the message.`;

    let user;
    if (mentionedBy) {
        user = `${mentionedBy} said something to you at the table: "${context}". Reply briefly in character.`;
    } else {
        user = `The current game situation: ${context}. Say something in character.`;
    }

    return { system, user };
}

module.exports = { buildSystemPrompt, buildSystemPromptThinking, buildDecisionPrompt, buildChatPrompt, formatCards };
