import { WsClient } from './wsClient.js';
import { Renderer } from './renderer.js';
import { Controls } from './controls.js';
import { ChatDisplay } from './chatDisplay.js';

const wsUrl = `ws://${window.location.host}`;
const ws = new WsClient(wsUrl);
const renderer = new Renderer();
const controls = new Controls(ws);
const chatDisplay = new ChatDisplay(ws);

ws.on('gameState', (data) => {
    renderer.renderState(data.state);
    controls.updateFromState(data.state);
});

ws.on('aiThinking', (data) => {
    renderer.showThinking(data);
});

ws.on('aiStream', (data) => {
    renderer.appendThought(data);
});

ws.on('aiAction', (data) => {
    renderer.showAction(data);
});

ws.on('chatMessage', (data) => {
    chatDisplay.addMessage(data);
});

ws.on('handOver', () => {
    // Hand is complete — state will update via gameState message
});

ws.on('error', (data) => {
    renderer.showError(data);
});

console.log('Poker AI client initialized');
