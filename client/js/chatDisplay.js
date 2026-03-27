export class ChatDisplay {
    constructor(ws) {
        this.ws = ws;
        this.chatLogEl = document.getElementById('chat-log');
        this.chatInput = document.getElementById('chat-input');
        this.btnChatSend = document.getElementById('btn-chat-send');
        this.setupListeners();
    }

    setupListeners() {
        this.btnChatSend.addEventListener('click', () => {
            const val = this.chatInput.value.trim();
            if (val !== '') {
                this.ws.send({ type: 'chatMessage', text: val });
                this.chatInput.value = '';
            }
        });

        this.chatInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.btnChatSend.click();
        });
    }

    addMessage(data) {
        const div = document.createElement('div');
        const isHuman = data.playerId === 0;
        const color = isHuman ? 'text-blue-300' : 'text-slate-300';
        const nameColor = isHuman ? 'text-white' : 'text-yellow-400';
        const name = data.name || 'Unknown';

        let formattedMsg = data.text;
        if (formattedMsg.startsWith('*') && formattedMsg.endsWith('*')) {
            formattedMsg = `<span class="italic text-slate-500">${formattedMsg}</span>`;
        }

        div.innerHTML = `<span class="${nameColor} font-bold cursor-pointer hover:underline" data-player-name="${name}">${name}</span>: <span class="${color}">${formattedMsg}</span>`;

        // Click name to @reply
        const nameSpan = div.querySelector('[data-player-name]');
        if (nameSpan) {
            nameSpan.addEventListener('click', () => {
                this.chatInput.value = `@${name} `;
                this.chatInput.focus();
            });
        }

        this.chatLogEl.appendChild(div);
        this.chatLogEl.scrollTop = this.chatLogEl.scrollHeight;
    }
}
