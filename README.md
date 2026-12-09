# STONK COURT — The People's Court for Tokenized Stocks

Daily trials for tokenized stocks. The community votes onchain: **MOON** (not guilty) or **DOOM** (guilty). Built for the [Base Stocks Maxxing Builder Quest 2026](https://www.base.org/stocksmaxxing) — Meme and Community Economies track.

- Live app: https://tommy-project.github.io/stonk-court/
- Network: Base Sepolia testnet (chain id 84532)
- No backend, no keys, no build step. Static files only.

## How it works

Every day one tokenized stock goes on trial. Connect a wallet, vote MOON or DOOM, build a streak. Voters on the winning side earn **$GAVEL** (100 per correct vote, plus 10 per day). Court Records and the leaderboard are computed live from onchain `Voted` events.

## Contracts (Base Sepolia)

| Contract | Address |
| --- | --- |
| StonkCourt | [0xbc65525C002668Bd2023753EC31C98d6FcA1A400](https://sepolia.basescan.org/address/0xbc65525C002668Bd2023753EC31C98d6FcA1A400) |
| GavelToken ($GAVEL) | [0xe20465867148AF7Ae937312f7371Db7CeCD22239](https://sepolia.basescan.org/address/0xe20465867148AF7Ae937312f7371Db7CeCD22239) |
| GavelDistributor | [0x2c10CC7A4772328308882fcC7448f7DD9b7bE259](https://sepolia.basescan.org/address/0x2c10CC7A4772328308882fcC7448f7DD9b7bE259) |

All three contracts are verified on Sourcify (exact match). $GAVEL: 1,000,000,000 fixed supply, 600,000,000 in the distributor reward pool.

## Trials

| # | Ticker | Company | Ends (UTC) |
| --- | --- | --- | --- |
| 0 | NVDAc | NVIDIA Corporation | 2026-12-09 23:59 |
| 1 | TSLAc | Tesla Inc. | 2026-12-10 23:59 |
| 2 | AAPLc | Apple Inc. | 2026-12-11 23:59 |
| 3 | MSTRc | Strategy Inc. | 2026-12-12 23:59 |
| 4 | METAc | Meta Platforms Inc. | 2026-12-12 23:59 |

## Run locally

```bash
cd app
python3 -m http.server 8000
```

Then open http://localhost:8000 in a browser.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page structure: hero trial, docket, Court Records, GAVEL Rewards, leaderboard |
| `styles.css` | Courtroom after dark theme |
| `app.js` | RPC reads, wallet connect, voting, analytics from `Voted` events, GAVEL claims |
| `config.js` | Contract addresses, RPC URL, chain id, ABIs |
