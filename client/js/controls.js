export class Controls {
    constructor(ws) {
        this.ws = ws;
        this.enabled = false;

        this.controlsPanel = document.getElementById('controls-panel');
        this.raiseSlider = document.getElementById('raise-slider');
        this.raiseValue = document.getElementById('raise-value');
        this.btnCall = document.getElementById('btn-call');
        this.btnFold = document.getElementById('btn-fold');
        this.btnRaise = document.getElementById('btn-raise');
        this.btnStart = document.getElementById('btn-start');
        this.humanStatus = document.getElementById('human-status');

        this.setupListeners();
    }

    setupListeners() {
        this.btnFold.addEventListener('click', () => {
            if (!this.enabled) return;
            this.ws.send({ type: 'action', action: 'fold' });
            this.disable();
        });

        this.btnCall.addEventListener('click', () => {
            if (!this.enabled) return;
            this.ws.send({ type: 'action', action: 'call' });
            this.disable();
        });

        this.btnRaise.addEventListener('click', () => {
            if (!this.enabled) return;
            let amount = parseInt(this.raiseSlider.value);
            if (this.btnRaise.innerText === 'All In') {
                amount = this._playerChips + this._playerBet;
            }
            this.ws.send({ type: 'action', action: 'raise', amount });
            this.disable();
        });

        this.raiseSlider.addEventListener('input', (e) => {
            this.raiseValue.innerText = e.target.value;
        });

        this.btnStart.addEventListener('click', () => {
            this.ws.send({ type: 'startHand' });
            this.btnStart.classList.add('hidden');
        });
    }

    updateFromState(state) {
        const human = state.players[0];
        this._playerChips = human.chips;
        this._playerBet = human.currentBet;

        if (state.isHumanTurn && !human.folded) {
            this.enable(state);
        } else {
            this.disable();
        }

        if (state.state === 'SHOWDOWN' || state.state === 'INIT') {
            if (state.state === 'SHOWDOWN') {
                this.btnStart.innerText = 'Next Hand';
                this.btnStart.classList.remove('hidden');
                this.humanStatus.innerText = 'Hand Over.';
            }
        } else if (state.isHumanTurn) {
            this.humanStatus.innerText = 'Your turn to act.';
        } else {
            this.humanStatus.innerText = 'Waiting for AI...';
        }
    }

    enable(state) {
        this.enabled = true;
        this.controlsPanel.classList.remove('opacity-50', 'pointer-events-none');

        const human = state.players[0];
        const amountToCall = state.currentBet - human.currentBet;

        this.btnCall.innerText = amountToCall > 0 ? `Call $${amountToCall}` : 'Check';

        const minR = state.currentBet + state.minimumRaise;
        this.raiseSlider.min = minR;
        this.raiseSlider.max = human.chips + human.currentBet;

        if (human.chips <= amountToCall) {
            this.btnCall.innerText = 'All In';
            this.btnRaise.classList.add('hidden');
            this.raiseSlider.parentElement.classList.add('hidden');
        } else if (human.chips + human.currentBet < minR) {
            this.btnRaise.innerText = 'All In';
            this.btnRaise.classList.remove('hidden');
            this.raiseSlider.parentElement.classList.add('hidden');
        } else {
            this.btnRaise.classList.remove('hidden');
            this.btnRaise.innerText = 'Raise';
            this.raiseSlider.parentElement.classList.remove('hidden');
            this.raiseSlider.value = minR;
            this.raiseValue.innerText = minR;
        }
    }

    disable() {
        this.enabled = false;
        this.controlsPanel.classList.add('opacity-50', 'pointer-events-none');
    }
}
