#!/bin/bash
# Pull all required models for Poker AI
# Run this once before starting the game

echo "=== Poker AI Model Setup ==="
echo "This will download all 8 AI models (~10GB total)"
echo ""

models=(
    "smollm2:360m"
    "qwen2.5:0.5b"
    "qwen3:0.6b"
    "qwen2.5:1.5b"
    "deepseek-r1:1.5b"
    "qwen3:1.7b"
    "qwen3:4b"
    "qwen3:8b"
)

for model in "${models[@]}"; do
    echo "Pulling $model..."
    ollama pull "$model"
    if [ $? -eq 0 ]; then
        echo "  OK: $model"
    else
        echo "  FAILED: $model (you may need to check the model name)"
    fi
    echo ""
done

echo "=== Setup Complete ==="
echo "Start the game with: npm start"
