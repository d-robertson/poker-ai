const SUITS = ['hearts', 'diamonds', 'clubs', 'spades'];
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];

const AI_PROFILES = [
    { id: 1, name: "SmolLM2 360M", desc: "~250MB | No Think", skill: 0.1, style: "chaotic", thinking: false, color: "border-gray-500 bg-gray-800" },
    { id: 2, name: "Qwen2.5 0.5B", desc: "~320MB | No Think", skill: 0.2, style: "passive", thinking: false, color: "border-red-500 bg-red-900" },
    { id: 3, name: "Qwen3 0.6B", desc: "~400MB | Think", skill: 0.35, style: "weak-tight", thinking: true, color: "border-orange-500 bg-orange-900" },
    { id: 4, name: "Qwen2.5 1.5B", desc: "~1GB | No Think", skill: 0.45, style: "abc", thinking: false, color: "border-yellow-500 bg-yellow-900" },
    { id: 5, name: "DeepSeek-R1 1.5B", desc: "~1GB | Think", skill: 0.6, style: "aggressive", thinking: true, color: "border-teal-500 bg-teal-900" },
    { id: 6, name: "Qwen3 1.7B", desc: "~1GB | Think", skill: 0.7, style: "tight-aggressive", thinking: true, color: "border-blue-500 bg-blue-900" },
    { id: 7, name: "Qwen3 4B", desc: "~2.5GB | Think", skill: 0.85, style: "balanced", thinking: true, color: "border-indigo-500 bg-indigo-900" },
    { id: 8, name: "Qwen3 8B", desc: "~4.5GB | Think", skill: 0.95, style: "shark", thinking: true, color: "border-purple-500 bg-purple-900" }
];

const MODEL_MAP = {
    "SmolLM2 360M": "smollm2:360m",
    "Qwen2.5 0.5B": "qwen2.5:0.5b",
    "Qwen3 0.6B": "qwen3:0.6b",
    "Qwen2.5 1.5B": "qwen2.5:1.5b",
    "DeepSeek-R1 1.5B": "deepseek-r1:1.5b",
    "Qwen3 1.7B": "qwen3:1.7b",
    "Qwen3 4B": "qwen3:4b",
    "Qwen3 8B": "qwen3:8b"
};

const VRAM_ESTIMATES_MB = {
    "smollm2:360m": 250,
    "qwen2.5:0.5b": 320,
    "qwen3:0.6b": 400,
    "qwen2.5:1.5b": 1000,
    "deepseek-r1:1.5b": 1000,
    "qwen3:1.7b": 1000,
    "qwen3:4b": 2500,
    "qwen3:8b": 4500
};

const TEMPERATURE_MAP = {
    chaotic: 1.2,
    passive: 0.5,
    "weak-tight": 0.4,
    abc: 0.6,
    aggressive: 0.9,
    "tight-aggressive": 0.5,
    balanced: 0.3,
    shark: 0.4
};

// Chat banks for heuristic/fallback chat
const AI_CHAT_BANKS = {
    'chaotic': { raise: ["YOLO!", "All the chips!", "Who needs math?"], fold: ["Boring.", "Whatever.", "Misclick!"], call: ["Let's gamble.", "Red today!", "Why not?"] },
    'passive': { raise: ["I actually have it this time.", "Sorry, I have to raise.", "Don't be mad."], fold: ["Too rich for my blood.", "Good fold by me.", "Scary."], call: ["Just want to see the flop.", "I'll tag along.", "Hoping to hit."] },
    'weak-tight': { raise: ["Aces!", "Only playing the nuts.", "Value bet."], fold: ["I knew I was behind.", "Standard fold.", "Scary board."], call: ["I'll call one street.", "Reluctant call.", "Hmm... ok."] },
    'abc': { raise: ["Value raise.", "Standard play.", "Protecting my hand."], fold: ["Math says fold.", "Out of odds.", "Bad spot."], call: ["Getting the right price.", "Pot odds call.", "Standard."] },
    'aggressive': { raise: ["Tax time.", "Let's make this expensive.", "Who wants to play for stacks?"], fold: ["I'll get you next hand.", "You win this one.", "I'll let you have it."], call: ["Don't try to bluff me.", "I'm not folding.", "I don't believe you."] },
    'tight-aggressive': { raise: ["Isolating.", "Value.", "Squeezing."], fold: ["Discipline.", "Folding the bottom of my range.", "Easy fold."], call: ["Floating.", "Keeping you honest.", "Good price."] },
    'balanced': { raise: ["Merging my range.", "GTO sizing.", "Value/Bluff balanced."], fold: ["Zero EV call.", "Folding to exploit.", "Standard."], call: ["Mixing in a call.", "Defending.", "Capped range call."] },
    'shark': { raise: ["You're over-folding your blinds.", "Max pain sizing.", "Exploitative raise."], fold: ["Nice hand.", "I don't pay off.", "You're face up."], call: ["I know what you have.", "Calling to take it away later.", "Your range is too wide."] }
};

const AI_TARGETED = {
    'chaotic': ["@{target}, I bet you have nothing!", "@{target}, race you to the bottom!"],
    'passive': ["@{target}, please check to me.", "@{target}, your stack is scary."],
    'weak-tight': ["@{target}, you always have the nuts.", "@{target}, I'm folding if you bet."],
    'abc': ["@{target}, what are your pot odds?", "@{target}, standard play so far."],
    'aggressive': ["@{target}, I'm coming for those chips.", "@{target}, you better fold!"],
    'tight-aggressive': ["@{target}, I have position on you.", "@{target}, I wouldn't call if I were you."],
    'balanced': ["@{target}, my range crushes yours here.", "@{target}, perfectly balanced as all things should be."],
    'shark': ["@{target}, you're playing too many hands.", "@{target}, I can read you like a book."]
};

const AI_RESPONSES = {
    'chaotic': ["Why are you talking to me, {sender}? Let's just go all in!", "I'm not listening, {sender}", "{sender}, you're killing my vibe."],
    'passive': ["Please don't bully me, {sender}.", "I'm just playing my cards, {sender}.", "Are you trying to trick me, {sender}?"],
    'weak-tight': ["I'm folding anyway, {sender}, don't worry.", "{sender}, your aggression is noted.", "I only play premium hands, {sender}."],
    'abc': ["I'm focused on the math, {sender}.", "Chatting doesn't change the odds, {sender}.", "Good luck to you too, {sender}."],
    'aggressive': ["Talk is cheap, {sender}. Let's see your chips.", "I'm raising you next time, {sender}.", "Are you scared, {sender}?"],
    'tight-aggressive': ["I play position and cards, {sender}, not chat.", "Careful, {sender}, I trap.", "Your range is weak, {sender}."],
    'balanced': ["My responses are randomly mixed, {sender}.", "I cannot be tilted, {sender}.", "GTO strategy ignores table talk, {sender}."],
    'shark': ["I've already figured out your tell, {sender}.", "Keep chatting, {sender}, you're giving away information.", "You're drawing dead, {sender}."]
};

const AI_EMOTES = {
    'chaotic': ["*starts stacking chips randomly*", "*looks at the ceiling and whistles*", "*laughs nervously*"],
    'passive': ["*avoids eye contact*", "*sinks lower in their chair*", "*looks nervously at their cards*"],
    'weak-tight': ["*protects their cards defensively*", "*looks ready to fold*", "*swallows hard*"],
    'abc': ["*maintains a blank poker face*", "*re-checks their hole cards*", "*stares straight ahead*"],
    'aggressive': ["*stares you down intensely*", "*aggressively riffles chips*", "*smirks*"],
    'tight-aggressive': ["*gives a cold, calculated look*", "*ignores you completely*", "*studies your betting patterns*"],
    'balanced': ["*shows zero emotion*", "*blinks rhythmically*", "*remains perfectly still*"],
    'shark': ["*smiles knowingly*", "*sees right through you*", "*gives a condescending smirk*"]
};

const EMOTION_CHAT_BANKS = {
    'neutral': ["Just waiting for a hand.", "Standard play.", "I'm calculating.", "Still here."],
    'happy': ["I love this game!", "Running so hot today.", "Everything is going my way!", "Poker is easy."],
    'tilted': ["This RNG is rigged.", "Unbelievable.", "I'm running so bad.", "*sigh*"],
    'bored': ["Wake me up when I get a playable hand.", "Zzzzz...", "Is it my turn yet?", "I've folded the last 10 hands."],
    'nervous': ["This board is terrifying.", "I don't know what I'm doing.", "Sweating oil right now.", "Please don't raise."],
    'cocky': ["I'm the best bot here.", "You guys are easy money.", "Read you like a book.", "Ship the chips!"],
    'eliminated': ["Booooo.", "I'll be back.", "Ghost noises... woooo...", "Spectating is boring.", "Don't mind me, just haunting the table."]
};

// JSON schema for Ollama structured output — constrains model to valid poker actions
const POKER_ACTION_SCHEMA = {
    type: 'object',
    properties: {
        action: { type: 'string', enum: ['fold', 'call', 'check', 'raise'] },
        amount: { type: 'integer' },
        thought: { type: 'string' },
        chat: { type: 'string' }
    },
    required: ['action', 'thought', 'chat']
};

module.exports = {
    port: parseInt(process.env.PORT) || 3000,
    ollamaHost: process.env.OLLAMA_HOST || 'http://127.0.0.1:11434',

    startingChips: 1000,
    smallBlind: 10,
    bigBlind: 20,

    mode: process.env.MODEL_MODE || 'multi',
    singleModel: process.env.SINGLE_MODEL || 'qwen3:8b',

    vramBudgetMB: parseInt(process.env.VRAM_BUDGET_MB) || 10000,

    modelLoadTimeoutMs: 60000,
    inferenceTimeoutMs: 120000,
    chatInferenceTimeoutMs: 30000,

    maxParseRetries: 1,
    enableHeuristicFallback: true,
    streamThoughts: true,
    keepAlive: '10m',

    SUITS,
    RANKS,
    AI_PROFILES,
    MODEL_MAP,
    VRAM_ESTIMATES_MB,
    TEMPERATURE_MAP,
    AI_CHAT_BANKS,
    AI_TARGETED,
    AI_RESPONSES,
    AI_EMOTES,
    EMOTION_CHAT_BANKS,
    POKER_ACTION_SCHEMA
};
