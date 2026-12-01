# EdgeDuel

Devnet demo of a 1v1 trading duel and a spectator pool. The screens were built before the hackathon. The program and the wiring to those screens were written for it.

Program id, once deployed: `5N3GDRNtZDYxVQZSVeej7YduiUqfJCQa1p3SQWri8HAB`.

The client uses public devnet (`https://api.devnet.solana.com`) and public Pyth Hermes. No extra RPC is required.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build
npx tsx tests/edgeduel.ts
```

`npm install` also patches `rpc-websockets` so the Pyth client can bundle. Do not pass `--ignore-scripts`.

The program keypair stays in `keys/edgeduel-keypair.json` and is not committed. Before the first `anchor build`, copy it to `target/deploy/edgeduel-keypair.json` so the address above does not change. Then `anchor deploy --provider.cluster devnet`.
