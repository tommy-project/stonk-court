// STONK COURT — configuration
// ============================================================
// HOW TO GO LIVE:
//   1. Deploy the StonkCourt contract to Base Sepolia.
//   2. Replace CONTRACT_ADDRESS below with the deployed address.
//   3. Deploy the $GAVEL token contract and the reward distributor
//      contract, then replace GAVEL_TOKEN_ADDRESS and
//      DISTRIBUTOR_ADDRESS below with their deployed addresses.
//   4. If any contract interface changed, replace the matching ABI
//      with the ABI from ../contract/out/abi.json (voting contract),
//      ../contract/out/abi-gavel.json (token) or
//      ../contract/out/abi-distributor.json (distributor) — copy
//      the whole file content. The minimal ABIs below match the
//      interfaces in app/README.md; if the real contracts add
//      functions, paste the full ABIs here.
// ============================================================

const CONFIG = {
  // Deployed 2026-12-09 ke Base Sepolia (tx 0xbc4d9aef772f0501017be7e91e305b261d44ab65776a84e887805cbb6614d1af).
  CONTRACT_ADDRESS: "0xbc65525C002668Bd2023753EC31C98d6FcA1A400",

  // Deployed 2026-12-09 ke Base Sepolia (tx 0xa2264370f80676723fb2c45d00bf290ca410aae3801f22ee90c70a325fc18b12).
  GAVEL_TOKEN_ADDRESS: "0xe20465867148AF7Ae937312f7371Db7CeCD22239",

  // Deployed 2026-12-09 ke Base Sepolia (tx 0x20299e258dc049ef3cfefbabd726a22e218edabda735d78ce1e47565dbc901d3).
  DISTRIBUTOR_ADDRESS: "0x2c10CC7A4772328308882fcC7448f7DD9b7bE259",

  // Base Sepolia testnet — public RPC, no API key needed.
  RPC_URL: "https://sepolia.base.org",
  // Event-log scans (Court Records + leaderboard) use this RPC instead:
  // publicnode allows 50,000-block eth_getLogs windows and sends CORS
  // headers (access-control-allow-origin: *), so browsers can call it
  // directly. sepolia.base.org caps eth_getLogs at 200 blocks, which
  // made the scan 6,346 sequential calls and froze the page (12 Des 2026).
  LOG_RPC_URL: "https://base-sepolia-rpc.publicnode.com",
  CHAIN_ID: 84532,
  CHAIN_NAME: "Base Sepolia",
  EXPLORER_URL: "https://sepolia.basescan.org",

  // Minimal ABI — matches the StonkCourt interface:
  //   createTrial(string ticker, string company, string charge, uint256 endsAt)
  //   vote(uint256 trialId, bool moon)
  //   trialCount() -> uint256
  //   getTrial(uint256) -> (string ticker, string company, string charge,
  //                         uint256 endsAt, uint256 moonVotes, uint256 doomVotes)
  //   hasVoted(uint256, address) -> bool
  //   event TrialCreated(uint256 trialId, string ticker, string charge, uint256 endsAt)
  //   event Voted(uint256 trialId, address voter, bool moon)
  //
  // NOTE: if ../contract/out/abi.json exists after deployment, copy its
  // full content here (replace this array) so new functions stay usable.
  CONTRACT_ABI: [
    "function createTrial(string ticker, string company, string charge, uint256 endsAt)",
    "function vote(uint256 trialId, bool moon)",
    "function trialCount() view returns (uint256)",
    "function getTrial(uint256) view returns (string ticker, string company, string charge, uint256 endsAt, uint256 moonVotes, uint256 doomVotes)",
    "function hasVoted(uint256 trialId, address voter) view returns (bool)",
    "event TrialCreated(uint256 indexed trialId, string ticker, string charge, uint256 endsAt)",
    "event Voted(uint256 indexed trialId, address indexed voter, bool moon)"
  ],

  // Minimal ABI — $GAVEL token (ERC20). Only the reads the app needs:
  //   balanceOf(address) -> uint256
  //   decimals() -> uint8
  //   symbol() -> string
  //
  // NOTE: if ../contract/out/abi-gavel.json exists after the token is
  // deployed, copy its full content here (replace this array).
  TOKEN_ABI: [
    "function balanceOf(address account) view returns (uint256)",
    "function decimals() view returns (uint8)",
    "function symbol() view returns (string)"
  ],

  // Minimal ABI — $GAVEL reward distributor. Only the calls the app needs:
  //   claimDaily() — claim the daily 10 GAVEL (once per day per address)
  //   claimCorrect(uint256 trialId) — claim the reward for voting on the
  //     winning side of a closed trial
  //   totalDistributed() view -> uint256 — total GAVEL paid out so far
  //     (optional: the app shows "—" if the deployed distributor does
  //     not expose this view)
  //
  // NOTE: if ../contract/out/abi-distributor.json exists after the
  // distributor is deployed, copy its full content here (replace this
  // array). If the real function names differ, update the calls in
  // app.js (claimDaily / claimCorrect) to match.
  DISTRIBUTOR_ABI: [
    "function claimDaily()",
    "function claimCorrect(uint256 trialId)",
    "function totalDistributed() view returns (uint256)"
  ],

  // $GAVEL reward amounts shown in the UI.
  GAVEL_DAILY_AMOUNT: "10",

  // Live results auto-refresh interval (ms).
  REFRESH_MS: 15000,

  // localStorage keys for the streak feature.
  STREAK_KEY: "stonkCourt.streak",
  LAST_VOTE_DATE_KEY: "stonkCourt.lastVoteDate"
};
