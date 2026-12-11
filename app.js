/* STONK COURT — frontend logic
   Static single-page app. Reads votes from Base Sepolia via public RPC,
   writes votes as onchain transactions via the user's own wallet.
   No backend, no keys, testnet only. */

(function () {
  "use strict";

  // ---------- Config & deploy state ----------
  var ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
  var isDeployed = CONFIG.CONTRACT_ADDRESS &&
    CONFIG.CONTRACT_ADDRESS.toLowerCase() !== ZERO_ADDRESS;
  var isTokenDeployed = CONFIG.GAVEL_TOKEN_ADDRESS &&
    CONFIG.GAVEL_TOKEN_ADDRESS.toLowerCase() !== ZERO_ADDRESS;
  var isDistributorDeployed = CONFIG.DISTRIBUTOR_ADDRESS &&
    CONFIG.DISTRIBUTOR_ADDRESS.toLowerCase() !== ZERO_ADDRESS;

  // ---------- Seed trials (preview mode only) ----------
  // Shown ONLY while the contract is not deployed, clearly labelled.
  // Tickers are the official tokenized-stock list (NVDAc, TSLAc, AAPLc,
  // MSTRc, METAc). Charges match ../contract/script/Seed.s.sol; the
  // METAc charge is new (Seed.s.sol has no Meta trial yet).
  // endsAt offsets are computed at load so the first trial is always live.
  var nowSec = Math.floor(Date.now() / 1000);
  var SEED_TRIALS = [
    { id: 0, ticker: "NVDAc", company: "NVIDIA Corporation", charge: "Charged with being overhyped: priced like it already won the next decade", endsAt: nowSec + 20 * 3600, moonVotes: 128, doomVotes: 57 },
    { id: 1, ticker: "TSLAc", company: "Tesla Inc.", charge: "Charged with promising robotaxis every year since 2019", endsAt: nowSec - 1 * 86400, moonVotes: 96, doomVotes: 143 },
    { id: 2, ticker: "AAPLc", company: "Apple Inc.", charge: "Charged with selling the same phone with a new camera button", endsAt: nowSec - 2 * 86400, moonVotes: 201, doomVotes: 44 },
    { id: 3, ticker: "MSTRc", company: "Strategy Inc.", charge: "Charged with being a Bitcoin ETF with extra steps and extra debt", endsAt: nowSec - 3 * 86400, moonVotes: 312, doomVotes: 89 },
    { id: 4, ticker: "METAc", company: "Meta Platforms Inc.", charge: "Charged with betting the company on the metaverse and calling the pivot a vision", endsAt: nowSec - 4 * 86400, moonVotes: 154, doomVotes: 61 }
  ];

  // ---------- Seed votes (preview analytics only) ----------
  // Deterministic SYNTHETIC sample votes that add up exactly to the
  // SEED_TRIALS counts above, so Court Records can be previewed before
  // deploy. These are NOT real voters — see TESTS.md. The generator is
  // seeded, so every page load produces the same sample.
  var SEED_VOTER_POOL_SIZE = 500; // must exceed the largest single-trial vote count (401)
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function seedVoterAddress(i) {
    // Deterministic fake address from an index (FNV-1a hash, expanded).
    var h1 = 0x811c9dc5, h2 = 0x01000193;
    var s = "stonk-court-seed-voter-" + i;
    for (var k = 0; k < s.length; k++) {
      h1 = Math.imul(h1 ^ s.charCodeAt(k), 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ s.charCodeAt(k), 0x85ebca6b) >>> 0;
    }
    var hex = "";
    var x = h1, y = h2;
    while (hex.length < 40) {
      x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) >>> 0;
      y = Math.imul(y ^ (y >>> 13), 0x165667b1) >>> 0;
      hex += ("0000000" + x.toString(16)).slice(-8) + ("0000000" + y.toString(16)).slice(-8);
    }
    return "0x" + hex.slice(0, 40);
  }
  function buildSeedVotes() {
    var rand = mulberry32(20261209);
    var votes = [];
    SEED_TRIALS.forEach(function (t) {
      var total = t.moonVotes + t.doomVotes;
      // Shuffle the voter pool deterministically, take `total` distinct
      // voters (one vote per address per trial, as the contract enforces).
      var pool = [];
      for (var i = 0; i < SEED_VOTER_POOL_SIZE; i++) pool.push(i);
      for (var j = pool.length - 1; j > 0; j--) {
        var k = Math.floor(rand() * (j + 1));
        var tmp = pool[j]; pool[j] = pool[k]; pool[k] = tmp;
      }
      // Votes land inside the trial's final day (never after "now").
      var lastTs = Math.min(nowSec, t.endsAt);
      for (var v = 0; v < total; v++) {
        votes.push({
          trialId: t.id,
          voter: seedVoterAddress(pool[v]),
          moon: v < t.moonVotes,
          timestamp: lastTs - Math.floor(rand() * 20 * 3600)
        });
      }
    });
    return votes;
  }

  // ---------- DOM ----------
  function $(id) { return document.getElementById(id); }
  var el = {
    connectBtn: $("connectBtn"),
    disconnectBtn: $("disconnectBtn"),
    heroTitle: $("heroTitle"),
    heroCompany: $("heroCompany"),
    heroCharge: $("heroCharge"),
    cdDays: $("cdDays"), cdHours: $("cdHours"), cdMins: $("cdMins"), cdSecs: $("cdSecs"),
    countdownNote: $("countdownNote"),
    voteMoonBtn: $("voteMoonBtn"), voteDoomBtn: $("voteDoomBtn"),
    voteStatus: $("voteStatus"), txStatus: $("txStatus"),
    walletNotice: $("walletNotice"),
    totalVotes: $("totalVotes"),
    barMoon: $("barMoon"), barDoom: $("barDoom"),
    labelMoon: $("labelMoon"), labelDoom: $("labelDoom"),
    refreshBtn: $("refreshBtn"), lastUpdated: $("lastUpdated"),
    previewBanner: $("previewBanner"),
    docket: $("docket"),
    leaderboard: $("leaderboard"),
    streakNum: $("streakNum"), streakText: $("streakText"),
    contractLine: $("contractLine"),
    toast: $("toast"),
    // Court Records (analytics)
    anTotalVotes: $("anTotalVotes"), anUniqueVoters: $("anUniqueVoters"),
    anDAU: $("anDAU"), anWAU: $("anWAU"), anAvgTx: $("anAvgTx"),
    anTotalTrials: $("anTotalTrials"), anGavelDistributed: $("anGavelDistributed"),
    analyticsNote: $("analyticsNote"), analyticsLink: $("analyticsLink"),
    // GAVEL Rewards
    gavelTokenAddr: $("gavelTokenAddr"), gavelBalance: $("gavelBalance"),
    claimDailyBtn: $("claimDailyBtn"), claimCorrectList: $("claimCorrectList"),
    gavelNotice: $("gavelNotice"), gavelStatus: $("gavelStatus")
  };

  // ---------- State ----------
  var trials = [];
  var heroTrial = null;
  var userAddress = null;
  var userVote = null; // "moon" | "doom" | null, for heroTrial
  var readProvider = null;
  var readContract = null;
  var countdownTimer = null;

  // ---------- Helpers ----------
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.toast.classList.remove("show"); }, 4000);
  }

  function shortAddr(addr) {
    return addr.slice(0, 6) + "..." + addr.slice(-4);
  }

  function fmtDate(tsSec) {
    return new Date(tsSec * 1000).toLocaleString("en-US", {
      month: "short", day: "numeric", hour: "2-digit", minute: "2-digit"
    });
  }

  function isLive(t) { return t.endsAt * 1000 > Date.now(); }

  function voteSplit(t) {
    var total = t.moonVotes + t.doomVotes;
    var moonPct = total === 0 ? 50 : Math.round((t.moonVotes / total) * 100);
    return { total: total, moonPct: moonPct, doomPct: 100 - moonPct };
  }

  function explorerTx(hash) { return CONFIG.EXPLORER_URL + "/tx/" + hash; }
  function explorerAddr(addr) { return CONFIG.EXPLORER_URL + "/address/" + addr; }

  // ---------- Providers ----------
  function initProviders() {
    if (typeof ethers === "undefined") {
      el.heroCompany.textContent = "Could not load the ethers library (CDN unreachable). Check your connection and reload.";
      return false;
    }
    readProvider = new ethers.JsonRpcProvider(CONFIG.RPC_URL, CONFIG.CHAIN_ID);
    if (CONFIG.LOG_RPC_URL) {
      try {
        logsProvider = new ethers.JsonRpcProvider(CONFIG.LOG_RPC_URL, CONFIG.CHAIN_ID);
      } catch (err) {
        console.warn("Log RPC unavailable, scans use the main RPC:", err);
        logsProvider = null;
      }
    }
    if (isDeployed) {
      readContract = new ethers.Contract(CONFIG.CONTRACT_ADDRESS, CONFIG.CONTRACT_ABI, readProvider);
    }
    return true;
  }

  // ---------- Loading trials ----------
  async function loadTrials() {
    if (!isDeployed) {
      trials = SEED_TRIALS.slice();
      return;
    }
    var count = Number(await readContract.trialCount());
    var loaded = [];
    for (var i = 0; i < count; i++) {
      var t = await readContract.getTrial(i);
      loaded.push({
        id: i,
        ticker: t[0],
        company: t[1],
        charge: t[2],
        endsAt: Number(t[3]),
        moonVotes: Number(t[4]),
        doomVotes: Number(t[5])
      });
    }
    trials = loaded;
  }

  function pickHero() {
    var live = trials.filter(isLive).sort(function (a, b) { return a.endsAt - b.endsAt; });
    if (live.length > 0) return live[0];
    // No live trial: show the most recently closed one.
    return trials.slice().sort(function (a, b) { return b.endsAt - a.endsAt; })[0] || null;
  }

  // ---------- Rendering ----------
  function renderHero() {
    heroTrial = pickHero();
    if (!heroTrial) {
      el.heroTitle.innerHTML = "THE PEOPLE <span class=\"vs\">vs</span> <span class=\"ticker\">$&mdash;</span>";
      el.heroCompany.textContent = "No trials on the docket yet.";
      el.heroCharge.textContent = "";
      setVoteButtonsEnabled(false);
      return;
    }
    el.heroTitle.innerHTML = "THE PEOPLE <span class=\"vs\">vs</span> <span class=\"ticker\">$" +
      escapeHtml(heroTrial.ticker) + "</span>";
    el.heroCompany.textContent = heroTrial.company;
    el.heroCharge.textContent = "\u201C" + heroTrial.charge + "\u201D";
    renderResults(heroTrial);
    setVoteButtonsEnabled(isLive(heroTrial));
    updateCountdown();
    if (countdownTimer) clearInterval(countdownTimer);
    countdownTimer = setInterval(updateCountdown, 1000);
    refreshUserVote();
  }

  function renderResults(t) {
    var s = voteSplit(t);
    el.totalVotes.textContent = s.total + (s.total === 1 ? " vote cast" : " votes cast");
    el.barMoon.style.width = s.moonPct + "%";
    el.barDoom.style.width = s.doomPct + "%";
    el.labelMoon.textContent = "MOON " + s.moonPct + "% (" + t.moonVotes + ")";
    el.labelDoom.textContent = "DOOM " + s.doomPct + "% (" + t.doomVotes + ")";
    el.lastUpdated.textContent = "Updated " + new Date().toLocaleTimeString("en-US");
  }

  function renderDocket() {
    el.docket.innerHTML = "";
    if (trials.length === 0) {
      el.docket.innerHTML = "<p style=\"color: var(--text-dim)\">No trials yet.</p>";
      return;
    }
    trials.slice().sort(function (a, b) { return b.endsAt - a.endsAt; }).forEach(function (t) {
      var live = isLive(t);
      var s = voteSplit(t);
      var card = document.createElement("article");
      card.className = "trial-card" + (live ? "" : " closed");
      card.innerHTML =
        "<div class=\"tc-top\"><span class=\"tc-ticker\">$" + escapeHtml(t.ticker) + "</span>" +
        "<span class=\"status-pill " + (live ? "live" : "closed") + "\">" + (live ? "LIVE" : "CLOSED") + "</span></div>" +
        "<div class=\"tc-company\">" + escapeHtml(t.company) + "</div>" +
        "<div class=\"tc-charge\">\u201C" + escapeHtml(t.charge) + "\u201D</div>" +
        "<div class=\"tc-mini-bar\"><div class=\"m\" style=\"width:" + s.moonPct + "%\"></div>" +
        "<div class=\"d\" style=\"width:" + s.doomPct + "%\"></div></div>" +
        "<div class=\"tc-result\"><span class=\"moon-t\">MOON " + s.moonPct + "% (" + t.moonVotes + ")</span>" +
        " &middot; <span class=\"doom-t\">DOOM " + s.doomPct + "% (" + t.doomVotes + ")</span></div>" +
        "<div class=\"tc-ends\">" + (live ? "Voting closes " : "Closed ") + fmtDate(t.endsAt) + "</div>" +
        "<div class=\"tc-actions\">" +
        "<button class=\"mini-vote moon\" type=\"button\" data-trial=\"" + t.id + "\" data-moon=\"true\"" + (live ? "" : " disabled") + ">VOTE MOON</button>" +
        "<button class=\"mini-vote doom\" type=\"button\" data-trial=\"" + t.id + "\" data-moon=\"false\"" + (live ? "" : " disabled") + ">VOTE DOOM</button>" +
        "</div>";
      el.docket.appendChild(card);
    });
    el.docket.querySelectorAll(".mini-vote").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var trialId = Number(btn.getAttribute("data-trial"));
        var moon = btn.getAttribute("data-moon") === "true";
        castVote(trialId, moon, btn);
      });
    });
  }

  function renderLeaderboard(counts) {
    // counts: [{ address, votes }] sorted desc
    if (!counts || counts.length === 0) {
      el.leaderboard.innerHTML = "<div class=\"lb-empty\">No votes on record yet. Be the first juror.</div>";
      return;
    }
    el.leaderboard.innerHTML = "";
    counts.slice(0, 10).forEach(function (row, i) {
      var div = document.createElement("div");
      div.className = "lb-row";
      div.innerHTML =
        "<span class=\"lb-rank\">#" + (i + 1) + "</span>" +
        "<a class=\"lb-addr\" href=\"" + explorerAddr(row.address) + "\" target=\"_blank\" rel=\"noopener\">" +
        shortAddr(row.address) + "</a>" +
        "<span class=\"lb-votes\">" + row.votes + (row.votes === 1 ? " vote" : " votes") + "</span>";
      el.leaderboard.appendChild(div);
    });
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // ---------- Countdown ----------
  function updateCountdown() {
    if (!heroTrial) return;
    var diffMs = heroTrial.endsAt * 1000 - Date.now();
    if (diffMs <= 0) {
      el.cdDays.textContent = "0";
      el.cdHours.textContent = "00";
      el.cdMins.textContent = "00";
      el.cdSecs.textContent = "00";
      el.countdownNote.textContent = "voting closed — verdict stands";
      setVoteButtonsEnabled(false);
      return;
    }
    var totalSec = Math.floor(diffMs / 1000);
    var days = Math.floor(totalSec / 86400);
    var hours = Math.floor((totalSec % 86400) / 3600);
    var mins = Math.floor((totalSec % 3600) / 60);
    var secs = totalSec % 60;
    el.cdDays.textContent = String(days);
    el.cdHours.textContent = String(hours).padStart(2, "0");
    el.cdMins.textContent = String(mins).padStart(2, "0");
    el.cdSecs.textContent = String(secs).padStart(2, "0");
    el.countdownNote.textContent = "until the verdict";
  }

  // ---------- Wallet ----------
  function setVoteButtonsEnabled(enabled) {
    el.voteMoonBtn.disabled = !enabled;
    el.voteDoomBtn.disabled = !enabled;
  }

  function showWalletNotice(html) {
    el.walletNotice.innerHTML = html;
    el.walletNotice.classList.add("show");
  }

  function hideWalletNotice() {
    el.walletNotice.classList.remove("show");
    el.walletNotice.innerHTML = "";
  }

  async function connectWallet() {
    if (typeof window.ethereum === "undefined") {
      showWalletNotice("<strong>No wallet detected.</strong> Install " +
        "<a href=\"https://metamask.io/download/\" target=\"_blank\" rel=\"noopener\">MetaMask</a> " +
        "or another EVM wallet, then reload this page to vote onchain. You can still browse trials and live results without a wallet.");
      return null;
    }
    try {
      var provider = new ethers.BrowserProvider(window.ethereum);
      var signer = await provider.getSigner();
      userAddress = await signer.getAddress();
      var network = await provider.getNetwork();
      if (Number(network.chainId) !== CONFIG.CHAIN_ID) {
        var switched = await switchToBaseSepolia();
        if (!switched) return null;
      }
      el.connectBtn.textContent = shortAddr(userAddress);
      el.disconnectBtn.classList.remove("hidden");
      hideWalletNotice();
      toast("Wallet connected: " + shortAddr(userAddress));
      refreshUserVote();
      refreshGavelBalance();
      renderClaimCorrectList();
      return signer;
    } catch (err) {
      console.error(err);
      toast("Wallet connection failed: " + (err && err.message ? err.message : err));
      return null;
    }
  }

  // Disconnect: clear local state FIRST so the button always responds
  // immediately, then revoke the site's wallet permission in the
  // background (MetaMask honors wallet_revokePermissions, EIP-2255).
  // The old order awaited the revoke first; on MetaMask Mobile that
  // request can sit on a confirmation prompt, which left the button
  // looking dead. If the revoke is dismissed or unsupported, the site
  // stays locally disconnected (no auto-reconnect on load).
  async function disconnectWallet() {
    userAddress = null;
    el.connectBtn.textContent = "Connect Wallet";
    el.disconnectBtn.classList.add("hidden");
    refreshUserVote();
    refreshGavelBalance();
    renderClaimCorrectList();
    toast("Wallet disconnected.");
    try {
      if (window.ethereum && window.ethereum.request) {
        await window.ethereum.request({
          method: "wallet_revokePermissions",
          params: [{ eth_accounts: {} }]
        });
      }
    } catch (err) {
      console.warn("Revoke permissions unsupported, local disconnect only:", err);
    }
  }

  async function switchToBaseSepolia() {
    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: "0x" + CONFIG.CHAIN_ID.toString(16) }]
      });
      return true;
    } catch (switchErr) {
      // 4902 = chain not added to the wallet yet.
      if (switchErr && switchErr.code === 4902) {
        try {
          await window.ethereum.request({
            method: "wallet_addEthereumChain",
            params: [{
              chainId: "0x" + CONFIG.CHAIN_ID.toString(16),
              chainName: CONFIG.CHAIN_NAME,
              nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
              rpcUrls: [CONFIG.RPC_URL],
              blockExplorerUrls: [CONFIG.EXPLORER_URL]
            }]
          });
          return true;
        } catch (addErr) {
          toast("Could not add Base Sepolia to your wallet.");
          return false;
        }
      }
      toast("Please switch your wallet to Base Sepolia (chain id " + CONFIG.CHAIN_ID + ") to vote.");
      return false;
    }
  }

  async function refreshUserVote() {
    userVote = null;
    el.voteStatus.classList.remove("show", "moon", "doom");
    el.voteStatus.textContent = "";
    if (!isDeployed || !userAddress || !heroTrial) return;
    try {
      var voted = await readContract.hasVoted(heroTrial.id, userAddress);
      // hasVoted only says yes/no; direction is not stored onchain.
      // We remember the direction locally (see recordStreak / last vote).
      if (voted) {
        var dir = localStorage.getItem("stonkCourt.lastVote." + heroTrial.id);
        userVote = dir === "doom" ? "doom" : "moon";
        showVoteStatus(userVote);
      }
    } catch (err) {
      console.error("hasVoted check failed:", err);
    }
  }

  function showVoteStatus(dir) {
    el.voteStatus.textContent = dir === "moon"
      ? "You voted MOON on this trial — not guilty."
      : "You voted DOOM on this trial — guilty.";
    el.voteStatus.classList.add("show", dir);
  }

  // ---------- Voting ----------
  async function castVote(trialId, moon, btn) {
    if (!isDeployed) {
      toast("Preview mode — the contract is not deployed yet, so votes are not live.");
      showWalletNotice("<strong>Preview mode.</strong> The contract is not deployed yet. " +
        "Once it is live on Base Sepolia, this button will send a real (free, testnet) vote transaction.");
      return;
    }
    if (typeof window.ethereum === "undefined") {
      showWalletNotice("<strong>No wallet detected.</strong> Install " +
        "<a href=\"https://metamask.io/download/\" target=\"_blank\" rel=\"noopener\">MetaMask</a> " +
        "or another EVM wallet to vote onchain.");
      return;
    }
    var signer = null;
    if (!userAddress) {
      signer = await connectWallet();
      if (!signer) return;
    } else {
      var provider = new ethers.BrowserProvider(window.ethereum);
      var network = await provider.getNetwork();
      if (Number(network.chainId) !== CONFIG.CHAIN_ID) {
        var ok = await switchToBaseSepolia();
        if (!ok) return;
      }
      signer = await provider.getSigner();
    }

    var label = moon ? "MOON" : "DOOM";
    if (btn) btn.disabled = true;
    setVoteButtonsEnabled(false);
    el.txStatus.textContent = "Waiting for wallet confirmation…";
    try {
      var contract = new ethers.Contract(CONFIG.CONTRACT_ADDRESS, CONFIG.CONTRACT_ABI, signer);
      var tx = await contract.vote(trialId, moon);
      el.txStatus.innerHTML = "Vote sent — <a href=\"" + explorerTx(tx.hash) +
        "\" target=\"_blank\" rel=\"noopener\">view transaction</a> (pending)…";
      toast("Vote transaction sent: " + tx.hash.slice(0, 18) + "…");
      var receipt = await tx.wait();
      if (receipt.status === 1) {
        el.txStatus.innerHTML = "Vote confirmed — <a href=\"" + explorerTx(tx.hash) +
          "\" target=\"_blank\" rel=\"noopener\">view on BaseScan</a>.";
        toast("Your " + label + " vote is onchain.");
        localStorage.setItem("stonkCourt.lastVote." + trialId, moon ? "moon" : "doom");
        recordStreak();
        if (heroTrial && trialId === heroTrial.id) {
          userVote = moon ? "moon" : "doom";
          showVoteStatus(userVote);
        }
        await refreshAll();
      } else {
        el.txStatus.textContent = "Transaction failed onchain. No vote was recorded.";
        toast("Vote transaction failed.");
      }
    } catch (err) {
      console.error(err);
      var msg = err && err.message ? err.message : String(err);
      if (err && err.code === "ACTION_REJECTED") {
        el.txStatus.textContent = "Vote cancelled in your wallet.";
      } else {
        el.txStatus.textContent = "Vote failed: " + msg.slice(0, 200);
      }
    } finally {
      if (btn) btn.disabled = false;
      setVoteButtonsEnabled(heroTrial ? isLive(heroTrial) : false);
    }
  }

  // ---------- Voted events (shared by leaderboard + analytics) ----------
  // Returns [{ trialId, voter, moon, timestamp }] or null in preview mode.
  // Block timestamps come from eth_getBlockByNumber (one RPC call per
  // distinct block that contains a vote).
  //
  // RPC LIMIT (the Dec 12 freeze): the public Base Sepolia RPC
  // (sepolia.base.org) rejects eth_getLogs over more than 200 blocks
  // ("eth_getLogs is limited to a 200 range"). Scanning from the deploy
  // block to latest in 200-block windows meant 6,346 sequential calls
  // (x2: analytics + leaderboard), which never finished and froze the
  // page on phones. Fix: scan on the dedicated log RPC
  // (CONFIG.LOG_RPC_URL, publicnode) which allows 50,000-block windows
  // and sends CORS headers, so the same scan is ~26 calls, fetched in
  // parallel batches of 8. The result is cached in memory so the two
  // callers share one scan per page load. If the log RPC fails, fall
  // back to the old 200-block scan on the main RPC.
  var DEPLOY_BLOCK = 69260171; // StonkCourt deploy, tx 0xbc4d9aef772f0501017be7e91e305b261d44ab65776a84e887805cbb6614d1af
  var LOG_RANGE_FAST = 50000; // max blocks per eth_getLogs call on the log RPC
  var LOG_RANGE = 200; // max blocks per eth_getLogs call on sepolia.base.org (fallback)
  var logsProvider = null; // set in initProviders() when CONFIG.LOG_RPC_URL exists
  var votedEventsCache = null; // in-memory cache: one scan per page load
  async function getLogsInRange(provider, fromBlock, toBlock, topic) {
    // Fetch one window; on range-limit rejection, split and retry.
    try {
      return await provider.getLogs({
        address: CONFIG.CONTRACT_ADDRESS,
        topics: [topic],
        fromBlock: fromBlock,
        toBlock: toBlock
      });
    } catch (err) {
      if (toBlock - fromBlock <= 0) throw err; // single block still failed
      var mid = Math.floor((fromBlock + toBlock) / 2);
      var left = await getLogsInRange(provider, fromBlock, mid, topic);
      var right = await getLogsInRange(provider, mid + 1, toBlock, topic);
      return left.concat(right);
    }
  }
  async function scanVotedEvents(provider, range) {
    var iface = new ethers.Interface(CONFIG.CONTRACT_ABI);
    var topic = iface.getEvent("Voted").topicHash;
    var latest = await readProvider.getBlockNumber();
    var windows = [];
    var from = DEPLOY_BLOCK;
    while (from <= latest) {
      var to = Math.min(from + range - 1, latest);
      windows.push([from, to]);
      from = to + 1;
    }
    var logs = [];
    var BATCH = 8; // parallel windows per round
    for (var w = 0; w < windows.length; w += BATCH) {
      var batch = windows.slice(w, w + BATCH).map(function (win) {
        return getLogsInRange(provider, win[0], win[1], topic);
      });
      var parts = await Promise.all(batch);
      parts.forEach(function (chunk) { logs = logs.concat(chunk); });
    }
    var blockNums = [];
    logs.forEach(function (log) {
      if (blockNums.indexOf(log.blockNumber) === -1) blockNums.push(log.blockNumber);
    });
    var blockTs = {};
    await Promise.all(blockNums.map(function (n) {
      return readProvider.getBlock(n).then(function (b) {
        blockTs[n] = b ? Number(b.timestamp) : 0;
      });
    }));
    return logs.map(function (log) {
      var parsed = iface.parseLog(log);
      return {
        trialId: Number(parsed.args.trialId),
        voter: parsed.args.voter.toLowerCase(),
        moon: parsed.args.moon,
        timestamp: blockTs[log.blockNumber] || 0
      };
    });
  }
  async function fetchVotedEvents() {
    if (!isDeployed) return null;
    if (votedEventsCache) return votedEventsCache;
    var events;
    if (logsProvider) {
      try {
        events = await scanVotedEvents(logsProvider, LOG_RANGE_FAST);
      } catch (err) {
        console.warn("Fast log scan failed, falling back to Base Sepolia RPC:", err);
        events = await scanVotedEvents(readProvider, LOG_RANGE);
      }
    } else {
      events = await scanVotedEvents(readProvider, LOG_RANGE);
    }
    votedEventsCache = events;
    return events;
  }

  // ---------- Leaderboard (onchain Voted events) ----------
  async function loadLeaderboard() {
    if (!isDeployed) {
      el.leaderboard.innerHTML = "<div class=\"lb-empty\">Live after deploy — juror rankings appear once the contract is live and votes are cast.</div>";
      return;
    }
    try {
      var votes = await fetchVotedEvents();
      var counts = {};
      votes.forEach(function (v) {
        counts[v.voter] = (counts[v.voter] || 0) + 1;
      });
      var rows = Object.keys(counts).map(function (addr) {
        return { address: addr, votes: counts[addr] };
      }).sort(function (a, b) { return b.votes - a.votes; });
      renderLeaderboard(rows);
    } catch (err) {
      console.error("Leaderboard load failed:", err);
      el.leaderboard.innerHTML = "<div class=\"lb-empty\">Could not load juror records from the chain right now. Try refreshing.</div>";
    }
  }

  // ---------- Court Records (analytics) ----------
  // Metrics are computed from Voted events: total votes (= vote tx count),
  // unique voters, DAU / WAU (unique voters by UTC day), avg tx per user.
  // In preview mode the same math runs over the synthetic SEED votes.
  function startOfUtcDay(tsSec) {
    var d = new Date(tsSec * 1000);
    return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 1000);
  }

  function computeAnalytics(votes) {
    var totalVotes = votes.length;
    var voters = {};
    var dauVoters = {};
    var wauVoters = {};
    var now = Math.floor(Date.now() / 1000);
    var todayStart = startOfUtcDay(now);
    var weekStart = todayStart - 6 * 86400; // today + previous 6 days = 7 days
    votes.forEach(function (v) {
      voters[v.voter] = true;
      if (v.timestamp >= todayStart) dauVoters[v.voter] = true;
      if (v.timestamp >= weekStart) wauVoters[v.voter] = true;
    });
    var unique = Object.keys(voters).length;
    return {
      totalVotes: totalVotes,
      uniqueVoters: unique,
      dau: Object.keys(dauVoters).length,
      wau: Object.keys(wauVoters).length,
      avgTxPerUser: unique === 0 ? "0.00" : (totalVotes / unique).toFixed(2),
      totalTrials: trials.length
    };
  }

  function renderAnalytics(a, gavelDistributed) {
    el.anTotalVotes.textContent = String(a.totalVotes);
    el.anUniqueVoters.textContent = String(a.uniqueVoters);
    el.anDAU.textContent = String(a.dau);
    el.anWAU.textContent = String(a.wau);
    el.anAvgTx.textContent = a.avgTxPerUser;
    el.anTotalTrials.textContent = String(a.totalTrials);
    el.anGavelDistributed.textContent = gavelDistributed === null ? "—" : gavelDistributed;
  }

  async function loadAnalytics() {
    if (!isDeployed) {
      renderAnalytics(computeAnalytics(buildSeedVotes()), null);
      el.analyticsNote.textContent = "Preview data — live metrics appear once the contract is deployed. Numbers below come from the sample seed trials, not onchain votes.";
      el.analyticsLink.textContent = "Contract not deployed yet — the BaseScan link appears here once it is live.";
      return;
    }
    try {
      var votes = await fetchVotedEvents();
      var gavelDistributed = null;
      if (isDistributorDeployed) {
        try {
          var dist = new ethers.Contract(CONFIG.DISTRIBUTOR_ADDRESS, CONFIG.DISTRIBUTOR_ABI, readProvider);
          var total = await dist.totalDistributed();
          gavelDistributed = Number(ethers.formatUnits(total, 18)).toLocaleString("en-US") + " GAVEL";
        } catch (err) {
          // Optional view: the deployed distributor may not expose it.
          console.warn("totalDistributed() unavailable:", err);
          gavelDistributed = null;
        }
      }
      renderAnalytics(computeAnalytics(votes), gavelDistributed);
      el.analyticsNote.textContent = "Live data — computed from Voted events on Base Sepolia.";
      el.analyticsLink.innerHTML = "View on BaseScan Sepolia: <a href=\"" +
        explorerAddr(CONFIG.CONTRACT_ADDRESS) + "\" target=\"_blank\" rel=\"noopener\">" +
        CONFIG.CONTRACT_ADDRESS + "</a>";
    } catch (err) {
      console.error("Analytics load failed:", err);
      el.analyticsNote.textContent = "Could not load onchain records right now. Try refreshing.";
    }
  }

  // ---------- GAVEL Rewards ----------
  function trialWinner(t) {
    if (t.moonVotes > t.doomVotes) return "moon";
    if (t.doomVotes > t.moonVotes) return "doom";
    return null; // tie — no winning side
  }

  function renderGavelStatic() {
    if (isTokenDeployed) {
      el.gavelTokenAddr.innerHTML = "<a href=\"" + explorerAddr(CONFIG.GAVEL_TOKEN_ADDRESS) +
        "\" target=\"_blank\" rel=\"noopener\">" + CONFIG.GAVEL_TOKEN_ADDRESS + "</a>";
    } else {
      el.gavelTokenAddr.textContent = "not deployed yet";
    }
    if (!isTokenDeployed || !isDistributorDeployed) {
      el.gavelNotice.classList.add("show");
      el.claimDailyBtn.disabled = true;
      renderClaimCorrectList();
      return;
    }
    el.gavelNotice.classList.remove("show");
    el.claimDailyBtn.disabled = false;
    el.claimDailyBtn.textContent = "Claim daily " + CONFIG.GAVEL_DAILY_AMOUNT + " GAVEL";
  }

  async function refreshGavelBalance() {
    if (!isTokenDeployed || !userAddress) {
      el.gavelBalance.textContent = "—";
      return;
    }
    try {
      var token = new ethers.Contract(CONFIG.GAVEL_TOKEN_ADDRESS, CONFIG.TOKEN_ABI, readProvider);
      var bal = await token.balanceOf(userAddress);
      var dec = await token.decimals();
      var sym = await token.symbol();
      el.gavelBalance.textContent = Number(ethers.formatUnits(bal, dec)).toLocaleString("en-US") + " " + sym;
    } catch (err) {
      console.error("GAVEL balance read failed:", err);
      el.gavelBalance.textContent = "—";
    }
  }

  function renderClaimCorrectList() {
    el.claimCorrectList.innerHTML = "";
    if (!isDistributorDeployed) {
      el.claimCorrectList.innerHTML = "<div class=\"claim-empty\">Correct-vote rewards unlock once the distributor contract is deployed.</div>";
      return;
    }
    if (!userAddress) {
      el.claimCorrectList.innerHTML = "<div class=\"claim-empty\">Connect your wallet to see rewards for correct votes.</div>";
      return;
    }
    var claimable = trials.filter(function (t) {
      if (isLive(t)) return false;
      var dir = localStorage.getItem("stonkCourt.lastVote." + t.id);
      if (!dir) return false;
      var winner = trialWinner(t);
      return winner !== null && dir === winner;
    });
    if (claimable.length === 0) {
      el.claimCorrectList.innerHTML = "<div class=\"claim-empty\">No correct-vote rewards to claim yet — vote on the winning side of a closed trial.</div>";
      return;
    }
    claimable.forEach(function (t) {
      var row = document.createElement("div");
      row.className = "claim-row";
      row.innerHTML = "<span class=\"claim-text\">You called <strong>$" + escapeHtml(t.ticker) +
        "</strong> right — claim your GAVEL reward for trial #" + t.id + ".</span>";
      var btn = document.createElement("button");
      btn.className = "btn btn-gold";
      btn.type = "button";
      btn.textContent = "Claim reward";
      btn.addEventListener("click", function () { claimCorrect(t.id, btn); });
      row.appendChild(btn);
      el.claimCorrectList.appendChild(row);
    });
  }

  async function getSignerOrNull() {
    if (typeof window.ethereum === "undefined") {
      toast("No wallet detected — install a wallet such as MetaMask to claim.");
      return null;
    }
    if (!userAddress) {
      var signer = await connectWallet();
      return signer;
    }
    var provider = new ethers.BrowserProvider(window.ethereum);
    var network = await provider.getNetwork();
    if (Number(network.chainId) !== CONFIG.CHAIN_ID) {
      var ok = await switchToBaseSepolia();
      if (!ok) return null;
    }
    return provider.getSigner();
  }

  async function claimDaily() {
    if (!isDistributorDeployed) {
      toast("Preview mode — claims go live after the token deploys.");
      return;
    }
    var signer = await getSignerOrNull();
    if (!signer) return;
    el.claimDailyBtn.disabled = true;
    el.gavelStatus.textContent = "Waiting for wallet confirmation…";
    try {
      var dist = new ethers.Contract(CONFIG.DISTRIBUTOR_ADDRESS, CONFIG.DISTRIBUTOR_ABI, signer);
      var tx = await dist.claimDaily();
      el.gavelStatus.innerHTML = "Claim sent — <a href=\"" + explorerTx(tx.hash) +
        "\" target=\"_blank\" rel=\"noopener\">view transaction</a> (pending)…";
      var receipt = await tx.wait();
      if (receipt.status === 1) {
        el.gavelStatus.innerHTML = "Daily " + CONFIG.GAVEL_DAILY_AMOUNT + " GAVEL claimed — <a href=\"" +
          explorerTx(tx.hash) + "\" target=\"_blank\" rel=\"noopener\">view on BaseScan</a>.";
        toast("Daily " + CONFIG.GAVEL_DAILY_AMOUNT + " GAVEL claimed.");
        await refreshGavelBalance();
        await loadAnalytics();
      } else {
        el.gavelStatus.textContent = "Claim transaction failed onchain.";
      }
    } catch (err) {
      console.error(err);
      var msg = err && err.message ? err.message : String(err);
      el.gavelStatus.textContent = err && err.code === "ACTION_REJECTED"
        ? "Claim cancelled in your wallet."
        : "Claim failed: " + msg.slice(0, 200);
    } finally {
      el.claimDailyBtn.disabled = false;
    }
  }

  async function claimCorrect(trialId, btn) {
    if (!isDistributorDeployed) {
      toast("Preview mode — claims go live after the token deploys.");
      return;
    }
    var signer = await getSignerOrNull();
    if (!signer) return;
    if (btn) btn.disabled = true;
    el.gavelStatus.textContent = "Waiting for wallet confirmation…";
    try {
      var dist = new ethers.Contract(CONFIG.DISTRIBUTOR_ADDRESS, CONFIG.DISTRIBUTOR_ABI, signer);
      var tx = await dist.claimCorrect(trialId);
      el.gavelStatus.innerHTML = "Claim sent — <a href=\"" + explorerTx(tx.hash) +
        "\" target=\"_blank\" rel=\"noopener\">view transaction</a> (pending)…";
      var receipt = await tx.wait();
      if (receipt.status === 1) {
        el.gavelStatus.innerHTML = "Reward claimed for trial #" + trialId + " — <a href=\"" +
          explorerTx(tx.hash) + "\" target=\"_blank\" rel=\"noopener\">view on BaseScan</a>.";
        toast("GAVEL reward claimed for trial #" + trialId + ".");
        await refreshGavelBalance();
        await loadAnalytics();
        renderClaimCorrectList();
      } else {
        el.gavelStatus.textContent = "Claim transaction failed onchain.";
      }
    } catch (err) {
      console.error(err);
      var msg = err && err.message ? err.message : String(err);
      el.gavelStatus.textContent = err && err.code === "ACTION_REJECTED"
        ? "Claim cancelled in your wallet."
        : "Claim failed: " + msg.slice(0, 200);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  // ---------- Streak (localStorage) ----------
  function dayKey(date) {
    return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" +
      String(date.getDate()).padStart(2, "0");
  }

  function recordStreak() {
    var today = new Date();
    var todayKey = dayKey(today);
    var last = localStorage.getItem(CONFIG.LAST_VOTE_DATE_KEY);
    var streak = parseInt(localStorage.getItem(CONFIG.STREAK_KEY) || "0", 10) || 0;
    if (last === todayKey) {
      // Already voted today — streak unchanged.
    } else if (last) {
      var yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);
      streak = (last === dayKey(yesterday)) ? streak + 1 : 1;
    } else {
      streak = 1;
    }
    localStorage.setItem(CONFIG.STREAK_KEY, String(streak));
    localStorage.setItem(CONFIG.LAST_VOTE_DATE_KEY, todayKey);
    renderStreak();
  }

  function renderStreak() {
    var streak = parseInt(localStorage.getItem(CONFIG.STREAK_KEY) || "0", 10) || 0;
    el.streakNum.textContent = String(streak);
    if (streak <= 0) {
      el.streakText.innerHTML = "<strong>Your streak: 0 days.</strong> Cast your first vote to start the count.";
    } else if (streak === 1) {
      el.streakText.innerHTML = "<strong>Your streak: 1 day.</strong> Come back tomorrow and vote again to keep it alive.";
    } else {
      el.streakText.innerHTML = "<strong>Your streak: " + streak + " days.</strong> The court respects consistency. Vote again tomorrow.";
    }
  }

  // ---------- Refresh ----------
  async function refreshAll() {
    try {
      await loadTrials();
      renderHero();
      renderDocket();
      await loadAnalytics();
      renderClaimCorrectList();
    } catch (err) {
      console.error("Refresh failed:", err);
      el.heroCompany.textContent = "Could not reach Base Sepolia RPC. Check your connection and press Refresh.";
    }
  }

  // ---------- Boot ----------
  async function init() {
    // Footer contract line.
    if (isDeployed) {
      el.contractLine.innerHTML = "Contract: <a href=\"" + explorerAddr(CONFIG.CONTRACT_ADDRESS) +
        "\" target=\"_blank\" rel=\"noopener\">" + CONFIG.CONTRACT_ADDRESS + "</a> on Base Sepolia.";
    } else {
      el.contractLine.textContent = "Contract: not deployed yet — preview mode.";
      el.previewBanner.hidden = false;
    }

    renderStreak();
    renderGavelStatic();

    if (!initProviders()) return;

    el.connectBtn.addEventListener("click", connectWallet);
    el.disconnectBtn.addEventListener("click", disconnectWallet);
    el.claimDailyBtn.addEventListener("click", claimDaily);
    el.voteMoonBtn.addEventListener("click", function () {
      if (heroTrial) castVote(heroTrial.id, true, el.voteMoonBtn);
    });
    el.voteDoomBtn.addEventListener("click", function () {
      if (heroTrial) castVote(heroTrial.id, false, el.voteDoomBtn);
    });
    el.refreshBtn.addEventListener("click", async function () {
      el.refreshBtn.disabled = true;
      await refreshAll();
      await loadLeaderboard();
      el.refreshBtn.disabled = false;
      toast("Results refreshed.");
    });

    // Wallet events only — no silent auto-reconnect on load.
    // (Dec 12: removed the eth_accounts auto-reconnect that ran on every
    // page load; silent wallet probing on mount is a pattern MetaMask's
    // phishing heuristics flag. The user connects by tapping the button.)
    if (typeof window.ethereum !== "undefined") {
      window.ethereum.on("accountsChanged", function (accs) {
        userAddress = accs && accs.length > 0 ? accs[0] : null;
        el.connectBtn.textContent = userAddress ? shortAddr(userAddress) : "Connect Wallet";
        el.disconnectBtn.classList.toggle("hidden", !userAddress);
        refreshUserVote();
        refreshGavelBalance();
        renderClaimCorrectList();
      });
      window.ethereum.on("chainChanged", function () { window.location.reload(); });
    }

    await refreshAll();
    await loadLeaderboard();
    await refreshGavelBalance();

    // Live results auto-refresh every 15s.
    setInterval(async function () {
      try {
        await loadTrials();
        renderHero();
        renderDocket();
      } catch (err) { console.error("Auto-refresh failed:", err); }
    }, CONFIG.REFRESH_MS);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
