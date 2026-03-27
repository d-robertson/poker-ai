const EMOTION_MAP = {
    'neutral': '\u{1F610}', 'happy': '\u{1F604}', 'tilted': '\u{1F92C}', 'bored': '\u{1F971}',
    'nervous': '\u{1F630}', 'cocky': '\u{1F60E}', 'eliminated': '\u{1F47B}'
};

const SUIT_ICONS = {
    'hearts': '&hearts;', 'diamonds': '&diams;', 'clubs': '&clubs;', 'spades': '&spades;'
};

export class Renderer {
    constructor() {
        this.potEl = document.getElementById('pot-amount');
        this.commCardsEl = document.getElementById('community-cards');
        this.playersContainer = document.getElementById('players-container');
        this.humanChipsEl = document.getElementById('human-chips');
        this.thinkingPanel = document.getElementById('thinking-panel');
        this.thinkingModelName = document.getElementById('thinking-model-name');
        this.thinkingContent = document.getElementById('thinking-content');
        this.layoutRendered = false;
    }

    renderCardHtml(card, faceUp = true) {
        if (!faceUp) return '<div class="playing-card facedown"></div>';
        const isRed = card.suit === 'hearts' || card.suit === 'diamonds';
        const suitIcon = SUIT_ICONS[card.suit];
        return `<div class="playing-card ${isRed ? 'red' : 'black'}">
                    <span style="position:absolute; top:2px; left:4px; font-size:10px">${card.rank}</span>
                    <div class="text-2xl">${suitIcon}</div>
                    <span style="position:absolute; bottom:2px; right:4px; font-size:10px; transform:rotate(180deg)">${card.rank}</span>
                </div>`;
    }

    renderTableLayout(players) {
        this.playersContainer.innerHTML = '';
        const w = 40, h = 35;

        players.forEach((p, i) => {
            const angle = (i * (360 / players.length)) + 90;
            const angleRad = (angle * Math.PI) / 180;
            const left = 50 + (w * Math.cos(angleRad));
            const top = 50 + (h * Math.sin(angleRad));

            const colorClass = p.isHuman ? 'border-blue-400 bg-slate-800' : (p.profile?.color || 'border-gray-500 bg-gray-800');

            const html = `
                <div id="seat-${i}" class="player-seat" style="top: ${top}%; left: ${left}%;">
                    <div class="flex flex-col items-center relative">
                        <div class="avatar-ring border-[3px] md:border-4 ${colorClass} rounded-lg p-1.5 md:p-2 text-[10px] md:text-xs w-[100px] md:w-32 shadow-xl bg-opacity-90 backdrop-blur-sm relative">
                            <div class="font-bold truncate" title="${p.name}">${p.name}</div>
                            ${!p.isHuman ? `<div class="text-[8px] md:text-[10px] text-gray-300 truncate">${p.profile?.desc || ''}</div>` : '<div class="text-[8px] md:text-[10px] text-blue-300">You</div>'}
                            <div class="text-yellow-400 font-bold mt-0.5 md:mt-1">$<span id="chips-${i}">${p.chips}</span></div>
                            <div id="action-text-${i}" class="text-white text-[9px] md:text-[10px] h-3 mt-1 italic"></div>
                            <div id="last-action-${i}" class="text-green-300 text-[9px] md:text-[11px] font-bold h-3 mt-0.5 md:mt-1 truncate w-full"></div>
                        </div>
                        <div id="emotion-${i}" class="absolute -top-2 -right-2 text-sm md:text-lg bg-slate-800 rounded-full border border-slate-600 shadow-lg w-6 h-6 md:w-8 md:h-8 flex items-center justify-center z-30 transition-transform duration-300 hover:scale-125 cursor-help" title="Neutral">${EMOTION_MAP['neutral']}</div>
                        <div id="cards-${i}" class="flex mt-1 h-[50px] md:h-[65px]"></div>
                        <div id="bet-badge-${i}" class="hidden bg-yellow-600 text-black text-[9px] md:text-xs font-bold px-2 py-0.5 md:py-1 rounded-full mt-1 border border-yellow-300 z-20"></div>
                    </div>
                </div>`;
            this.playersContainer.insertAdjacentHTML('beforeend', html);
        });

        this.layoutRendered = true;
    }

    renderState(state) {
        if (!state) return;

        // First render: lay out the table
        if (!this.layoutRendered) {
            this.renderTableLayout(state.players);
        }

        this.potEl.innerText = state.pot;
        this.humanChipsEl.innerText = state.players[0].chips;

        // Community cards
        this.commCardsEl.innerHTML = '';
        state.communityCards.forEach(c => {
            this.commCardsEl.innerHTML += this.renderCardHtml(c, true);
        });

        // Players
        state.players.forEach((p, i) => {
            const chipsEl = document.getElementById(`chips-${i}`);
            const seatEl = document.getElementById(`seat-${i}`);
            const betBadge = document.getElementById(`bet-badge-${i}`);
            const cardsEl = document.getElementById(`cards-${i}`);
            const lastActionEl = document.getElementById(`last-action-${i}`);
            const emotionEl = document.getElementById(`emotion-${i}`);
            const actionTextEl = document.getElementById(`action-text-${i}`);

            if (!seatEl) return;

            if (chipsEl) chipsEl.innerText = p.chips;
            if (lastActionEl) lastActionEl.innerText = p.lastAction;

            if (emotionEl) {
                const emotion = p.chips === 0 ? 'eliminated' : p.emotion;
                emotionEl.innerText = EMOTION_MAP[emotion] || EMOTION_MAP['neutral'];
                emotionEl.title = emotion.charAt(0).toUpperCase() + emotion.slice(1);
            }

            // Active player highlight
            if (i === state.currentPlayerIndex && state.state !== 'SHOWDOWN') {
                seatEl.classList.add('active');
            } else {
                seatEl.classList.remove('active');
            }

            // Folded
            if (p.folded) seatEl.classList.add('folded');
            else seatEl.classList.remove('folded');

            // Bet badge
            if (p.currentBet > 0) {
                betBadge.innerText = `$${p.currentBet}`;
                betBadge.classList.remove('hidden');
            } else {
                betBadge.classList.add('hidden');
            }

            // Cards
            if (cardsEl) {
                if (p.cards) {
                    cardsEl.innerHTML = p.cards.map(c => this.renderCardHtml(c, true)).join('');
                } else if (p.hasCards && !p.folded) {
                    cardsEl.innerHTML = this.renderCardHtml(null, false) + this.renderCardHtml(null, false);
                } else {
                    cardsEl.innerHTML = '';
                }
            }

            // Clear action text when state updates (unless AI is thinking)
            if (actionTextEl && state.state !== 'INIT') {
                // Keep action text if it was set by showThinking
            }
        });

        // Dealer button
        const dealerBtn = document.getElementById('dealer-btn');
        dealerBtn.classList.remove('hidden');
        const dEl = document.getElementById(`seat-${state.dealerIndex}`);
        if (dEl) {
            dealerBtn.style.top = `calc(${dEl.style.top} - 25px)`;
            dealerBtn.style.left = `calc(${dEl.style.left} - 35px)`;
        }

        // Process events (activity log)
        if (state.events) {
            const logEl = document.getElementById('action-log');
            state.events.forEach(e => {
                const div = document.createElement('div');
                let colorClass = 'text-sky-300';
                if (e.type === 'bet') colorClass = 'text-yellow-400';
                if (e.type === 'fold') colorClass = 'text-slate-400';
                if (e.type === 'win') colorClass = 'text-green-400 font-bold';
                if (e.type === 'think') colorClass = 'text-purple-400 italic';

                div.className = `mb-1 ${colorClass}`;
                div.innerHTML = `<span class="opacity-40">[${e.timestamp}]</span> ${e.message}`;
                logEl.appendChild(div);
                logEl.scrollTop = logEl.scrollHeight;
            });
        }

        // Hide thinking panel on state update
        this.hideThinking();
    }

    showThinking(data) {
        const actionTextEl = document.getElementById(`action-text-${data.playerId}`);
        if (actionTextEl) {
            if (data.status === 'loading') {
                actionTextEl.innerText = `Loading ${data.modelName}...`;
                actionTextEl.className = 'text-yellow-400 text-[9px] animate-pulse';
            } else if (data.status === 'thinking') {
                actionTextEl.innerText = 'Thinking...';
                actionTextEl.className = 'text-purple-400 text-[9px] animate-pulse';
            }
        }

        // Show thinking panel
        if (this.thinkingPanel) {
            this.thinkingPanel.classList.remove('hidden');
            this.thinkingModelName.innerText = data.modelName;
            this.thinkingContent.innerText = '';
        }
    }

    appendThought(data) {
        if (data.streamType === 'thought' && this.thinkingContent) {
            // Strip <think> tags from the display
            let token = data.token.replace(/<\/?think>/g, '');
            this.thinkingContent.innerText += token;
            this.thinkingContent.scrollTop = this.thinkingContent.scrollHeight;
        } else if (data.streamType === 'system' && this.thinkingContent) {
            this.thinkingContent.innerText = data.token;
        }
    }

    hideThinking() {
        if (this.thinkingPanel) {
            this.thinkingPanel.classList.add('hidden');
        }
        // Clear action text for all players
        for (let i = 0; i < 9; i++) {
            const el = document.getElementById(`action-text-${i}`);
            if (el) {
                el.innerText = '';
                el.className = 'text-white text-[9px] md:text-[10px] h-3 mt-1 italic';
            }
        }
    }

    showAction(data) {
        const actionTextEl = document.getElementById(`action-text-${data.playerId}`);
        if (actionTextEl) {
            let text = data.action;
            if (data.action === 'raise' && data.amount) text = `Raise $${data.amount}`;
            if (data.action === 'call') text = 'Call';
            if (data.action === 'check') text = 'Check';
            if (data.action === 'fold') text = 'Fold';

            actionTextEl.innerText = text;
            actionTextEl.className = 'text-green-300 text-[9px] font-bold';

            // Clear after a moment
            setTimeout(() => {
                actionTextEl.innerText = '';
                actionTextEl.className = 'text-white text-[9px] md:text-[10px] h-3 mt-1 italic';
            }, 1500);
        }
    }

    showError(data) {
        console.error('Server error:', data.message);
        const logEl = document.getElementById('action-log');
        const div = document.createElement('div');
        div.className = 'mb-1 text-red-400 font-bold';
        div.innerText = `ERROR: ${data.message}`;
        logEl.appendChild(div);
    }
}
