export class WsClient {
    constructor(url) {
        this.url = url;
        this.handlers = {};
        this.ws = null;
        this.connected = false;
        this.connect();
    }

    connect() {
        this.ws = new WebSocket(this.url);

        this.ws.onopen = () => {
            console.log('WebSocket connected');
            this.connected = true;
            if (this.handlers['_connected']) this.handlers['_connected']();
        };

        this.ws.onclose = () => {
            console.log('WebSocket disconnected, reconnecting...');
            this.connected = false;
            setTimeout(() => this.connect(), 2000);
        };

        this.ws.onerror = (err) => {
            console.error('WebSocket error:', err);
        };

        this.ws.onmessage = (event) => {
            try {
                const msg = JSON.parse(event.data);
                const handler = this.handlers[msg.type];
                if (handler) handler(msg);
            } catch (err) {
                console.error('Failed to parse message:', err);
            }
        };
    }

    on(type, callback) {
        this.handlers[type] = callback;
    }

    send(msg) {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify(msg));
        }
    }
}
