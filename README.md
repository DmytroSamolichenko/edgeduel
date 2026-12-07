# EdgeDuel

Devnet demo of a 1v1 trading duel and a spectator pool.

Program id, already deployed: `5N3GDRNtZDYxVQZSVeej7YduiUqfJCQa1p3SQWri8HAB`.

The client uses public devnet (`https://api.devnet.solana.com`) and public Pyth Hermes. No extra RPC is required.

## Run the demo

The on-chain program is already on devnet. A fresh machine only needs the web app:

```bash
cd web
npm install
npm run dev
```

Open http://localhost:5173. Install Phantom or Solflare, switch that wallet to Devnet, and use Connect wallet to pick the extension. The wallet needs a little devnet SOL for fees. Test USDC comes from the balance chip in the header.

`npm install` patches `rpc-websockets` so the Pyth client can bundle. Do not pass `--ignore-scripts`.

## Layout

- `web` — the demo UI. This is the part to share and run.
- `programs/edgeduel` — the Anchor program. Building it needs Rust, Solana CLI, and Anchor 1.2.2. The program keypair stays local and is not committed.
