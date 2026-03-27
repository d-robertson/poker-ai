const config = require('./config');

const { SUITS, RANKS, AI_PROFILES } = config;

class Card {
    constructor(rank, suit) {
        this.rank = rank;
        this.suit = suit;
        this.value = RANKS.indexOf(rank) + 2;
    }

    toJSON() {
        return { rank: this.rank, suit: this.suit, value: this.value };
    }
}

class Player {
    constructor(id, name, isHuman, chips, profile = null) {
        this.id = id;
        this.name = name;
        this.isHuman = isHuman;
        this.chips = chips;
        this.profile = profile;
        this.cards = [];
        this.currentBet = 0;
        this.investedThisHand = 0;
        this.folded = false;
        this.allIn = false;
        this.actedThisRound = false;
        this.lastAction = '';
        this.emotion = 'neutral';
    }

    toJSON() {
        return {
            id: this.id,
            name: this.name,
            isHuman: this.isHuman,
            chips: this.chips,
            profile: this.profile,
            currentBet: this.currentBet,
            investedThisHand: this.investedThisHand,
            folded: this.folded,
            allIn: this.allIn,
            actedThisRound: this.actedThisRound,
            lastAction: this.lastAction,
            emotion: this.emotion,
            hasCards: this.cards.length > 0
        };
    }
}

class PokerGame {
    constructor() {
        this.players = [];
        this.deck = [];
        this.communityCards = [];
        this.pot = 0;
        this.currentBet = 0;
        this.minimumRaise = config.bigBlind;
        this.smallBlind = config.smallBlind;
        this.bigBlind = config.bigBlind;
        this.dealerIndex = 0;
        this.currentPlayerIndex = 0;
        this.state = 'INIT';
        this.events = [];
        this.handNumber = 0;
    }

    initGame() {
        this.players = [];
        this.players.push(new Player(0, "Human", true, config.startingChips));
        AI_PROFILES.forEach((prof, idx) => {
            this.players.push(new Player(idx + 1, prof.name, false, config.startingChips, prof));
        });
        this.addEvent('system', 'Welcome to the LLM Poker Showdown. Game ready.');
        return this.getStateForClient(0);
    }

    createDeck() {
        let newDeck = [];
        for (let suit of SUITS) {
            for (let rank of RANKS) {
                newDeck.push(new Card(rank, suit));
            }
        }
        // Fisher-Yates shuffle
        for (let i = newDeck.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [newDeck[i], newDeck[j]] = [newDeck[j], newDeck[i]];
        }
        return newDeck;
    }

    startHand() {
        const activePlayersCount = this.players.filter(p => p.chips > 0).length;
        if (activePlayersCount < 2) {
            return { error: "Game Over! Not enough players with chips." };
        }

        this.handNumber++;
        this.deck = this.createDeck();
        this.communityCards = [];
        this.pot = 0;
        this.currentBet = this.bigBlind;
        this.minimumRaise = this.bigBlind;
        this.state = 'PREFLOP';
        this.events = [];

        // Advance dealer
        this.dealerIndex = (this.dealerIndex + 1) % this.players.length;
        while (this.players[this.dealerIndex].chips === 0) {
            this.dealerIndex = (this.dealerIndex + 1) % this.players.length;
        }

        // Reset players
        this.players.forEach(p => {
            p.cards = [];
            p.currentBet = 0;
            p.investedThisHand = 0;
            p.folded = p.chips === 0;
            p.allIn = false;
            p.actedThisRound = false;
            p.lastAction = '';
        });

        this.addEvent('system', '--- New Hand Started ---');

        // Post blinds
        let sbIndex, bbIndex;
        if (activePlayersCount === 2) {
            sbIndex = this.dealerIndex;
            bbIndex = this.getNextActivePlayer(sbIndex);
        } else {
            sbIndex = this.getNextActivePlayer(this.dealerIndex);
            bbIndex = this.getNextActivePlayer(sbIndex);
        }

        this.processBet(sbIndex, Math.min(this.smallBlind, this.players[sbIndex].chips));
        this.processBet(bbIndex, Math.min(this.bigBlind, this.players[bbIndex].chips));

        this.addEvent('bet', `${this.players[sbIndex].name} posts small blind $${this.players[sbIndex].currentBet}`);
        this.addEvent('bet', `${this.players[bbIndex].name} posts big blind $${this.players[bbIndex].currentBet}`);

        // Deal hole cards
        for (let i = 0; i < 2; i++) {
            this.players.forEach(p => {
                if (!p.folded) p.cards.push(this.deck.pop());
            });
        }

        this.currentPlayerIndex = this.getNextActivePlayer(bbIndex);

        return this.getStateForClient(0);
    }

    processBet(playerIdx, amount) {
        const p = this.players[playerIdx];
        p.chips -= amount;
        p.currentBet += amount;
        p.investedThisHand += amount;
        this.pot += amount;
        if (p.chips === 0) p.allIn = true;
    }

    getNextActivePlayer(startIndex) {
        let idx = (startIndex + 1) % this.players.length;
        let loopCount = 0;
        while ((this.players[idx].folded || this.players[idx].allIn || this.players[idx].chips === 0) && loopCount < this.players.length) {
            idx = (idx + 1) % this.players.length;
            loopCount++;
        }
        return loopCount < this.players.length ? idx : -1;
    }

    countActivePlayers() {
        return this.players.filter(p => !p.folded).length;
    }

    isRoundOver() {
        let maxBet = 0;
        this.players.forEach(p => {
            if (!p.folded && p.currentBet > maxBet) maxBet = p.currentBet;
        });

        let activeNotFolded = this.players.filter(p => !p.folded);
        let everyoneMatched = activeNotFolded.every(p => p.allIn || p.currentBet === maxBet);

        let activeCanAct = this.players.filter(p => !p.folded && !p.allIn);
        let everyoneActed = activeCanAct.every(p => p.actedThisRound);

        if (everyoneMatched && everyoneActed) return true;
        if (activeCanAct.length <= 1 && everyoneMatched) return true;

        return false;
    }

    // Returns true if hand continues (needs more turns), false if hand is over or waiting for human
    nextPhase() {
        this.players.forEach(p => {
            p.currentBet = 0;
            p.actedThisRound = false;
            p.lastAction = '';
        });
        this.currentBet = 0;
        this.minimumRaise = this.bigBlind;

        if (this.countActivePlayers() <= 1) {
            this.handleShowdown();
            return false;
        }

        if (this.state === 'PREFLOP') {
            this.state = 'FLOP';
            this.communityCards.push(this.deck.pop(), this.deck.pop(), this.deck.pop());
            this.addEvent('system', 'Dealing Flop');
        } else if (this.state === 'FLOP') {
            this.state = 'TURN';
            this.communityCards.push(this.deck.pop());
            this.addEvent('system', 'Dealing Turn');
        } else if (this.state === 'TURN') {
            this.state = 'RIVER';
            this.communityCards.push(this.deck.pop());
            this.addEvent('system', 'Dealing River');
        } else if (this.state === 'RIVER') {
            this.handleShowdown();
            return false;
        }

        this.currentPlayerIndex = this.getNextActivePlayer(this.dealerIndex);

        let notAllIn = this.players.filter(p => !p.folded && !p.allIn).length;

        // Auto-deal remaining cards if everyone is all-in
        if (notAllIn <= 1 && this.countActivePlayers() > 1) {
            return this.nextPhase(); // Recursive: deal next street
        }

        return true;
    }

    executeAction(playerId, action, raiseAmt = 0) {
        const p = this.players[playerId];
        const amountToCall = this.currentBet - p.currentBet;
        p.actedThisRound = true;

        if (action === 'fold') {
            if (amountToCall === 0) {
                // Can't fold when there's nothing to call — treat as check
                p.lastAction = 'Check';
                this.addEvent('fold', `${p.name} checks`);
                if (Math.random() < 0.2) p.emotion = 'bored';
            } else {
                p.folded = true;
                p.lastAction = 'Fold';
                this.addEvent('fold', `${p.name} folds`);
                if (p.investedThisHand > this.bigBlind * 2) p.emotion = 'tilted';
                else if (Math.random() < 0.3) p.emotion = 'bored';
            }
        } else if (action === 'call' || action === 'check') {
            if (amountToCall > 0) {
                const actualCall = Math.min(amountToCall, p.chips);
                this.processBet(p.id, actualCall);
                p.lastAction = `Call $${actualCall}`;
                this.addEvent('bet', `${p.name} calls $${actualCall}`);
                if (amountToCall > this.pot * 0.4) p.emotion = 'nervous';
            } else {
                p.lastAction = 'Check';
                this.addEvent('fold', `${p.name} checks`);
            }
        } else if (action === 'raise') {
            const addAmt = raiseAmt - p.currentBet;
            p.lastAction = `Raise to $${raiseAmt}`;

            if (Math.random() < 0.5) p.emotion = 'cocky';

            const actualRaiseIncrement = raiseAmt - this.currentBet;
            if (actualRaiseIncrement > this.minimumRaise) {
                this.minimumRaise = actualRaiseIncrement;
            }

            this.processBet(p.id, addAmt);
            this.currentBet = raiseAmt;

            this.players.forEach(other => {
                if (other.id !== p.id && !other.folded && !other.allIn) {
                    other.actedThisRound = false;
                }
            });

            this.addEvent('bet', `${p.name} raises to $${raiseAmt}`);
        }

        this.currentPlayerIndex = this.getNextActivePlayer(this.currentPlayerIndex);

        if (this.countActivePlayers() === 1) {
            this.handleShowdown();
            return { handOver: true };
        }

        if (this.isRoundOver()) {
            const continues = this.nextPhase();
            if (!continues) return { handOver: true };
        }

        return { handOver: false };
    }

    handleShowdown() {
        this.state = 'SHOWDOWN';
        this.addEvent('system', '--- SHOWDOWN ---');

        let active = this.players.filter(p => !p.folded);

        if (active.length === 1) {
            let winner = active[0];
            winner.chips += this.pot;
            this.addEvent('win', `${winner.name} wins $${this.pot} (Everyone else folded)`);
        } else {
            let remainingInvestments = this.players
                .filter(p => p.investedThisHand > 0)
                .map(p => ({ id: p.id, amount: p.investedThisHand, player: p }));

            remainingInvestments.sort((a, b) => a.amount - b.amount);

            let pots = [];
            let currentBase = 0;

            for (let i = 0; i < remainingInvestments.length; i++) {
                let ri = remainingInvestments[i];
                let tierAmount = ri.amount - currentBase;

                if (tierAmount > 0) {
                    let potSize = 0;
                    let eligible = [];

                    for (let j = i; j < remainingInvestments.length; j++) {
                        potSize += tierAmount;
                        if (!remainingInvestments[j].player.folded) {
                            eligible.push(remainingInvestments[j].player);
                        }
                    }

                    if (potSize > 0) pots.push({ amount: potSize, eligible });
                    currentBase = ri.amount;
                }
            }

            let totalPots = pots.length;

            pots.forEach((potObj, index) => {
                if (potObj.eligible.length === 0) return;

                let results = potObj.eligible.map(p => {
                    const evalData = evaluateHandAbsolute([...p.cards, ...this.communityCards]);
                    return { player: p, score: evalData[0], handName: evalData[1] };
                });

                results.sort((a, b) => b.score - a.score);
                let winningScore = results[0].score;
                let winners = results.filter(r => r.score === winningScore);

                let split = Math.floor(potObj.amount / winners.length);
                let oddChip = potObj.amount % winners.length;

                let potLabel = totalPots > 1 ? (index === totalPots - 1 ? "Main Pot" : `Side Pot ${index + 1}`) : "the Pot";

                if (index === 0) {
                    results.forEach(r => this.addEvent('system', `${r.player.name} shows ${r.handName}`));
                }

                winners.forEach((w, wIdx) => {
                    let payout = split + (wIdx === 0 ? oddChip : 0);
                    w.player.chips += payout;
                    w.player.emotion = w.player.chips > 1500 ? 'cocky' : 'happy';
                    if (winners.length === 1) {
                        this.addEvent('win', `${w.player.name} wins $${payout} from ${potLabel} with ${w.handName}!`);
                    } else {
                        this.addEvent('win', `${w.player.name} ties, wins $${payout} from ${potLabel} with ${w.handName}!`);
                    }
                });

                potObj.eligible.forEach(p => {
                    if (!winners.some(w => w.player.id === p.id)) {
                        p.emotion = 'tilted';
                    }
                });
            });
        }

        this.pot = 0;

        this.players.forEach(p => {
            if (p.chips === 0 && !p.folded && this.state === 'SHOWDOWN') {
                this.addEvent('system', `${p.name} has been eliminated!`);
            }
        });
    }

    getCurrentPlayerId() {
        return this.currentPlayerIndex;
    }

    isHandOver() {
        return this.state === 'SHOWDOWN' || this.state === 'INIT';
    }

    getPlayerProfile(playerId) {
        return this.players[playerId].profile;
    }

    // Get upcoming AI player models in seating order (for VRAM lookahead)
    getUpcomingModels() {
        const models = [];
        let idx = this.currentPlayerIndex;
        for (let i = 0; i < this.players.length; i++) {
            const p = this.players[idx];
            if (!p.isHuman && !p.folded && !p.allIn && p.chips > 0 && p.profile) {
                models.push(config.MODEL_MAP[p.profile.name]);
            }
            idx = (idx + 1) % this.players.length;
        }
        return models;
    }

    // State for the AI prompt — only shows that AI's own cards
    getStateForAI(playerId) {
        const p = this.players[playerId];
        const amountToCall = this.currentBet - p.currentBet;

        // Determine position relative to dealer
        let positionNames = ['Early', 'Early', 'Middle', 'Middle', 'Late', 'Late', 'Cutoff', 'Button', 'Blind'];
        let distFromDealer = (playerId - this.dealerIndex + this.players.length) % this.players.length;
        let position = positionNames[Math.min(distFromDealer, positionNames.length - 1)];

        // Recent actions this betting round
        const recentActions = [];
        this.events.forEach(e => {
            if (e.type === 'bet' || e.type === 'fold') {
                recentActions.push(e.message);
            }
        });

        // Active players info (public)
        const activePlayers = this.players
            .filter(p2 => !p2.folded)
            .map(p2 => ({
                name: p2.name,
                chips: p2.chips,
                allIn: p2.allIn,
                currentBet: p2.currentBet,
                lastAction: p2.lastAction
            }));

        return {
            holeCards: p.cards,
            communityCards: this.communityCards,
            pot: this.pot,
            currentBet: this.currentBet,
            playerBet: p.currentBet,
            chips: p.chips,
            minimumRaise: this.minimumRaise,
            activePlayers,
            position,
            bettingRound: this.state,
            recentActions: recentActions.slice(-10), // Last 10 actions
            amountToCall,
            canCheck: amountToCall === 0
        };
    }

    // State for the client — hides other players' hole cards
    getStateForClient(humanPlayerId) {
        const events = [...this.events];
        this.events = []; // Clear after sending

        return {
            players: this.players.map(p => {
                const pData = p.toJSON();
                // Only reveal cards for human player or during showdown
                if (p.id === humanPlayerId) {
                    pData.cards = p.cards.map(c => c.toJSON());
                } else if (this.state === 'SHOWDOWN' && !p.folded) {
                    pData.cards = p.cards.map(c => c.toJSON());
                } else {
                    pData.cards = null;
                }
                return pData;
            }),
            communityCards: this.communityCards.map(c => c.toJSON()),
            pot: this.pot,
            currentBet: this.currentBet,
            minimumRaise: this.minimumRaise,
            dealerIndex: this.dealerIndex,
            currentPlayerIndex: this.currentPlayerIndex,
            state: this.state,
            handNumber: this.handNumber,
            isHumanTurn: this.currentPlayerIndex === humanPlayerId && this.state !== 'SHOWDOWN' && this.state !== 'INIT',
            events
        };
    }

    addEvent(type, message) {
        this.events.push({ type, message, timestamp: new Date().toLocaleTimeString().split(' ')[0] });
    }

    // Heuristic fallback for AI decisions when LLM fails
    executeAILogicFallback(playerId) {
        const p = this.players[playerId];
        const amountToCall = this.currentBet - p.currentBet;
        const strength = evaluateHandHeuristic(p.cards, this.communityCards);
        const noise = (1 - p.profile.skill) * (Math.random() - 0.5);
        let perceivedStrength = Math.min(1, Math.max(0, strength + noise));
        const potOdds = amountToCall / (this.pot + amountToCall || 1);

        let action = 'fold';
        let raiseAmt = 0;

        if (amountToCall === 0) {
            if (perceivedStrength > 0.6 && Math.random() < p.profile.skill) {
                action = 'raise';
                raiseAmt = this.currentBet + this.minimumRaise + Math.floor(this.pot * 0.5);
            } else {
                action = 'check';
            }
        } else {
            if (p.profile.style === 'chaotic') {
                const r = Math.random();
                if (r < 0.2) action = 'raise';
                else if (r < 0.6) action = 'call';
                else action = 'fold';
            } else if (p.profile.style === 'passive') {
                if (perceivedStrength > 0.2) action = 'call';
                else action = 'fold';
            } else {
                let callThreshold = potOdds;
                let raiseThreshold = 0.7;

                if (p.profile.style === 'weak-tight') { callThreshold += 0.2; raiseThreshold = 0.85; }
                if (p.profile.style === 'aggressive') { callThreshold -= 0.1; raiseThreshold = 0.5; }
                if (p.profile.style === 'shark') {
                    if (perceivedStrength < 0.2 && Math.random() < 0.15) perceivedStrength = 0.8;
                }

                if (perceivedStrength >= raiseThreshold) {
                    action = 'raise';
                    if (p.profile.style === 'shark') raiseAmt = this.currentBet + amountToCall + this.pot;
                    else raiseAmt = this.currentBet + this.minimumRaise * 2;
                } else if (perceivedStrength >= callThreshold) {
                    action = 'call';
                } else {
                    action = 'fold';
                }
            }
        }

        if (action === 'raise') {
            if (p.chips <= amountToCall) action = 'call';
            else {
                raiseAmt = Math.min(p.chips + p.currentBet, Math.max(this.currentBet + this.minimumRaise, raiseAmt));
            }
        }

        return { action, amount: raiseAmt };
    }
}

// Hand evaluation functions (standalone, used by game engine)

function evaluateHandHeuristic(holeCards, commCards) {
    if (!holeCards || holeCards.length !== 2) return 0;
    const allCards = [...holeCards, ...commCards];
    if (commCards.length === 0) {
        const v1 = holeCards[0].value;
        const v2 = holeCards[1].value;
        let score = Math.max(v1, v2) / 14.0 * 0.4;
        if (v1 === v2) score += 0.4;
        if (holeCards[0].suit === holeCards[1].suit) score += 0.1;
        if (Math.abs(v1 - v2) === 1) score += 0.1;
        return score;
    }

    let ranks = {};
    let suits = {};
    allCards.forEach(c => {
        ranks[c.value] = (ranks[c.value] || 0) + 1;
        suits[c.suit] = (suits[c.suit] || 0) + 1;
    });

    let hasFlush = Object.values(suits).some(v => v >= 5);
    let counts = Object.values(ranks).sort((a, b) => b - a);

    let score = 0;
    if (hasFlush) score = 0.9;
    else if (counts[0] === 4) score = 0.95;
    else if (counts[0] === 3 && counts[1] >= 2) score = 0.85;
    else if (counts[0] === 3) score = 0.7;
    else if (counts[0] === 2 && counts[1] === 2) score = 0.5;
    else if (counts[0] === 2) {
        const pairRank = Object.keys(ranks).find(k => ranks[k] === 2);
        if (holeCards[0].value == pairRank || holeCards[1].value == pairRank) score = 0.4 + (pairRank / 140);
        else score = 0.2;
    } else {
        score = Math.max(holeCards[0].value, holeCards[1].value) / 30.0;
    }
    return score;
}

function evaluateHandAbsolute(cards) {
    let v = cards.map(c => c.value).sort((a, b) => b - a);
    let suits = { hearts: [], diamonds: [], clubs: [], spades: [] };
    cards.forEach(c => suits[c.suit].push(c.value));

    let flushSuit = Object.keys(suits).find(k => suits[k].length >= 5);
    let flushCards = flushSuit ? suits[flushSuit].sort((a, b) => b - a) : null;

    function getStraightHigh(vals) {
        let unique = [...new Set(vals)].sort((a, b) => b - a);
        if (unique.includes(14)) unique.push(1);
        let streak = 1;
        for (let i = 0; i < unique.length - 1; i++) {
            if (unique[i] - unique[i + 1] === 1) {
                streak++;
                if (streak === 5) return unique[i - 3];
            } else { streak = 1; }
        }
        return 0;
    }

    let straightHigh = getStraightHigh(v);
    let straightFlushHigh = flushCards ? getStraightHigh(flushCards) : 0;

    let counts = {};
    v.forEach(val => counts[val] = (counts[val] || 0) + 1);

    let quads = [], trips = [], pairs = [], singles = [];
    Object.keys(counts).forEach(val => {
        let num = parseInt(val);
        if (counts[val] === 4) quads.push(num);
        else if (counts[val] === 3) trips.push(num);
        else if (counts[val] === 2) pairs.push(num);
        else singles.push(num);
    });

    quads.sort((a, b) => b - a);
    trips.sort((a, b) => b - a);
    pairs.sort((a, b) => b - a);
    singles.sort((a, b) => b - a);

    let base = 10000000000;

    if (straightFlushHigh) return [8 * base + straightFlushHigh, straightFlushHigh === 14 ? "Royal Flush" : "Straight Flush"];
    if (quads.length > 0) return [7 * base + quads[0] * 1000 + v.find(x => x !== quads[0]), "Four of a Kind"];
    if (trips.length > 0 && (trips.length > 1 || pairs.length > 0)) {
        let pairVal = trips.length > 1 ? trips[1] : pairs[0];
        return [6 * base + trips[0] * 1000 + pairVal, "Full House"];
    }
    if (flushCards) return [5 * base + flushCards[0] * 10000 + flushCards[1] * 100 + flushCards[2], "Flush"];
    if (straightHigh) return [4 * base + straightHigh, "Straight"];
    if (trips.length > 0) {
        let k1 = v.find(x => x !== trips[0]);
        let k2 = v.find(x => x !== trips[0] && x !== k1);
        return [3 * base + trips[0] * 10000 + k1 * 100 + k2, "Three of a Kind"];
    }
    if (pairs.length >= 2) {
        let k1 = v.find(x => x !== pairs[0] && x !== pairs[1]);
        return [2 * base + pairs[0] * 10000 + pairs[1] * 100 + k1, "Two Pair"];
    }
    if (pairs.length === 1) {
        let kickers = v.filter(x => x !== pairs[0]).slice(0, 3);
        return [1 * base + pairs[0] * 1000000 + kickers[0] * 10000 + kickers[1] * 100 + kickers[2], "One Pair"];
    }
    return [v[0] * 1000000 + v[1] * 10000 + v[2] * 100 + v[3], "High Card"];
}

module.exports = { PokerGame, Card, Player, evaluateHandHeuristic, evaluateHandAbsolute };
