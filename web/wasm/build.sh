#!/bin/bash
# Сборка ядра симуляции: Rust -> web/src/sim.wasm (нужен rustup target add wasm32-unknown-unknown)
cd "$(dirname "$0")" && export PATH="$HOME/.cargo/bin:$PATH"
RUSTFLAGS="-C target-feature=+simd128,+bulk-memory" rustup run stable cargo build --release --target wasm32-unknown-unknown --quiet && cp target/wasm32-unknown-unknown/release/kotel9_sim.wasm ../src/sim.wasm && ls -la ../src/sim.wasm
