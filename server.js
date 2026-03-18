// ============================================================
// ROYAL VELVET CASINO — Serveur multijoueur
// Node.js + Express + Socket.io
// ============================================================
const express = require('express');
const http    = require('http');
const { Server } = require('socket.io');
const path    = require('path');
const crypto  = require('crypto');

const app    = express();
const server = http.createServer(app);
const io     = new Server(server, { cors: { origin: '*' } });

const PORT = process.env.PORT || 3000;

// ── Serve static files ───────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// ============================================================
// GAME LOGIC (server-side — authoritative)
// ============================================================
const SUITS  = ['♠','♥','♦','♣'];
const VALUES = ['A','2','3','4','5','6','7','8','9','10','J','Q','K'];

function makeDeck() {
  const d = [];
  for (const s of SUITS) for (const v of VALUES) d.push({ suit: s, value: v });
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

function cardValue(c) {
  if (['J','Q','K'].includes(c.value)) return 10;
  if (c.value === 'A') return 11;
  return parseInt(c.value);
}

function handTotal(hand) {
  let t = hand.reduce((s, c) => s + cardValue(c), 0);
  let aces = hand.filter(c => c.value === 'A').length;
  while (t > 21 && aces > 0) { t -= 10; aces--; }
  return t;
}

// ============================================================
// ROOM MANAGEMENT
// ============================================================
// rooms[code] = {
//   code, host, players: [{ id, name, balance, bet, hand, status }],
//   deck, dealerHand, phase, currentPlayerIdx, pot
// }
const rooms = {};

function genCode() {
  return crypto.randomBytes(2).toString('hex').toUpperCase(); // ex: "A3F2"
}

function getRoomState(room) {
  // Returns sanitized state (dealer hole card hidden during play)
  const dealerHidden = room.phase === 'playing';
  return {
    code:        room.code,
    phase:       room.phase,
    players:     room.players.map(p => ({
      id:      p.id,
      name:    p.name,
      balance: p.balance,
      bet:     p.bet,
      hand:    p.hand,
      total:   handTotal(p.hand),
      status:  p.status,
    })),
    dealerHand:  dealerHidden
      ? [room.dealerHand[0], { value: '?', suit: '?' }]
      : room.dealerHand,
    dealerTotal: dealerHidden ? cardValue(room.dealerHand[0]) : handTotal(room.dealerHand),
    currentPlayerIdx: room.currentPlayerIdx,
    message: room.message,
  };
}

function broadcastRoom(room) {
  io.to(room.code).emit('game-state', getRoomState(room));
}

function nextActivePlayer(room, fromIdx) {
  for (let i = fromIdx; i < room.players.length; i++) {
    if (room.players[i].status === 'playing') return i;
  }
  return -1; // no more active players
}

async function dealerPlay(room) {
  room.phase = 'dealer';
  broadcastRoom(room);

  // reveal hole card — already shown since dealerHidden = false when phase != 'playing'
  await delay(700);

  while (handTotal(room.dealerHand) < 17) {
    room.dealerHand.push(room.deck.pop());
    broadcastRoom(room);
    await delay(800);
  }

  endRound(room);
}

function endRound(room) {
  room.phase = 'result';
  const dt = handTotal(room.dealerHand);
  const dealerBust = dt > 21;

  room.players.forEach(p => {
    if (p.status === 'folded') {
      p.result = 'lose';
      return;
    }
    const pt = handTotal(p.hand);
    const isBlackjack = pt === 21 && p.hand.length === 2;
    const dealerBJ    = dt === 21 && room.dealerHand.length === 2;

    if (pt > 21) {
      p.result = 'bust';
    } else if (isBlackjack && !dealerBJ) {
      const gain = Math.floor(p.bet * 2.5);
      p.balance += gain;
      p.result   = 'blackjack';
      p.gain     = gain;
    } else if (dealerBust || pt > dt) {
      const gain = p.bet * 2;
      p.balance += gain;
      p.result   = 'win';
      p.gain     = gain;
    } else if (pt === dt) {
      p.balance += p.bet; // push
      p.result   = 'push';
      p.gain     = p.bet;
    } else {
      p.result = 'lose';
      p.gain   = 0;
    }
    p.status = 'done';
  });

  room.message = dealerBust ? 'Le croupier bust !' : `Croupier : ${dt}`;
  broadcastRoom(room);
}

function delay(ms) {
  return new Promise(r => setTimeout(r, ms));
}

// ============================================================
// SOCKET.IO EVENTS
// ============================================================
io.on('connection', socket => {
  console.log(`[+] ${socket.id} connecté`);

  // ── CREATE ROOM ─────────────────────────────────────────────
  socket.on('create-room', ({ name, balance }, cb) => {
    let code = genCode();
    while (rooms[code]) code = genCode();

    const player = { id: socket.id, name: name || 'Joueur', balance: balance || 1000, bet: 0, hand: [], status: 'waiting' };
    rooms[code] = {
      code,
      host: socket.id,
      players: [player],
      deck: [],
      dealerHand: [],
      phase: 'lobby',   // lobby → betting → playing → dealer → result
      currentPlayerIdx: 0,
      message: 'En attente de joueurs...',
    };

    socket.join(code);
    socket.roomCode = code;
    cb({ ok: true, code });
    broadcastRoom(rooms[code]);
    console.log(`[room] ${code} créée par ${name}`);
  });

  // ── JOIN ROOM ────────────────────────────────────────────────
  socket.on('join-room', ({ code, name, balance }, cb) => {
    const room = rooms[code];
    if (!room) return cb({ ok: false, error: 'Table introuvable' });
    if (room.players.length >= 5) return cb({ ok: false, error: 'Table complète (5 max)' });
    if (room.phase !== 'lobby' && room.phase !== 'result') return cb({ ok: false, error: 'Partie en cours' });
    if (room.players.find(p => p.id === socket.id)) return cb({ ok: false, error: 'Déjà à table' });

    const player = { id: socket.id, name: name || 'Joueur', balance: balance || 1000, bet: 0, hand: [], status: 'waiting' };
    room.players.push(player);

    socket.join(code);
    socket.roomCode = code;
    cb({ ok: true, code });
    broadcastRoom(room);
    console.log(`[room] ${name} rejoint ${code}`);
  });

  // ── LEAVE ROOM ───────────────────────────────────────────────
  socket.on('leave-room', () => {
    leaveRoom(socket);
  });

  // ── PLACE BET ────────────────────────────────────────────────
  socket.on('place-bet', ({ amount }) => {
    const room = rooms[socket.roomCode];
    if (!room || room.phase !== 'betting') return;
    const p = room.players.find(p => p.id === socket.id);
    if (!p) return;
    if (amount > p.balance) return;
    p.bet     = amount;
    p.status  = 'ready';
    broadcastRoom(room);

    // Auto-start deal when all players have bet
    if (room.players.every(p => p.status === 'ready')) {
      startDeal(room);
    }
  });

  // ── START BETTING (host only) ─────────────────────────────────
  socket.on('start-betting', () => {
    const room = rooms[socket.roomCode];
    if (!room || room.host !== socket.id) return;
    if (room.players.length < 1) return;
    room.phase = 'betting';
    room.players.forEach(p => { p.bet = 0; p.status = 'waiting'; p.hand = []; p.result = null; });
    room.dealerHand = [];
    room.message = 'Placez vos mises !';
    broadcastRoom(room);
  });

  // ── HIT ──────────────────────────────────────────────────────
  socket.on('hit', () => {
    const room = rooms[socket.roomCode];
    if (!room || room.phase !== 'playing') return;
    const p = room.players[room.currentPlayerIdx];
    if (!p || p.id !== socket.id) return;

    p.hand.push(room.deck.pop());
    const t = handTotal(p.hand);

    if (t > 21) {
      p.status = 'folded';
      advanceTurn(room);
    } else if (t === 21) {
      advanceTurn(room);
    } else {
      broadcastRoom(room);
    }
  });

  // ── STAND ────────────────────────────────────────────────────
  socket.on('stand', () => {
    const room = rooms[socket.roomCode];
    if (!room || room.phase !== 'playing') return;
    const p = room.players[room.currentPlayerIdx];
    if (!p || p.id !== socket.id) return;
    p.status = 'done';
    advanceTurn(room);
  });

  // ── DOUBLE ───────────────────────────────────────────────────
  socket.on('double', () => {
    const room = rooms[socket.roomCode];
    if (!room || room.phase !== 'playing') return;
    const p = room.players[room.currentPlayerIdx];
    if (!p || p.id !== socket.id || p.hand.length !== 2) return;
    if (p.bet > p.balance) return;

    p.balance -= p.bet;
    p.bet     *= 2;
    p.hand.push(room.deck.pop());

    if (handTotal(p.hand) > 21) p.status = 'folded';
    else p.status = 'done';

    advanceTurn(room);
  });

  // ── NEW ROUND (host only) ─────────────────────────────────────
  socket.on('new-round', () => {
    const room = rooms[socket.roomCode];
    if (!room || room.host !== socket.id) return;
    room.phase = 'lobby';
    room.message = 'Prêt pour une nouvelle partie ?';
    room.players.forEach(p => { p.bet = 0; p.status = 'waiting'; p.hand = []; p.result = null; });
    room.dealerHand = [];
    broadcastRoom(room);
  });

  // ── DISCONNECT ───────────────────────────────────────────────
  socket.on('disconnect', () => {
    leaveRoom(socket);
    console.log(`[-] ${socket.id} déconnecté`);
  });
});

// ── HELPERS ──────────────────────────────────────────────────
function startDeal(room) {
  room.phase = 'playing';
  room.deck  = makeDeck();
  room.dealerHand = [room.deck.pop(), room.deck.pop()];

  room.players.forEach(p => {
    p.balance -= p.bet;
    p.hand    = [room.deck.pop(), room.deck.pop()];
    p.status  = 'playing';
    p.result  = null;
  });

  room.currentPlayerIdx = 0;
  room.message = `Tour de ${room.players[0].name}`;
  broadcastRoom(room);

  // Check immediate blackjacks
  checkAutoAdvance(room);
}

function checkAutoAdvance(room) {
  const p = room.players[room.currentPlayerIdx];
  if (!p) { dealerPlay(room); return; }
  if (handTotal(p.hand) === 21) {
    p.status = 'done';
    advanceTurn(room);
  }
}

function advanceTurn(room) {
  const next = nextActivePlayer(room, room.currentPlayerIdx + 1);
  if (next === -1) {
    dealerPlay(room);
  } else {
    room.currentPlayerIdx = next;
    room.message = `Tour de ${room.players[next].name}`;
    broadcastRoom(room);
  }
}

function leaveRoom(socket) {
  const code = socket.roomCode;
  if (!code || !rooms[code]) return;
  const room = rooms[code];

  room.players = room.players.filter(p => p.id !== socket.id);
  socket.leave(code);

  if (room.players.length === 0) {
    delete rooms[code];
    console.log(`[room] ${code} supprimée`);
    return;
  }

  // Transfer host
  if (room.host === socket.id) room.host = room.players[0].id;

  // If mid-game, advance turn if it was their turn
  if (room.phase === 'playing') {
    const ci = room.currentPlayerIdx;
    if (ci >= room.players.length) advanceTurn(room);
    else broadcastRoom(room);
  } else {
    broadcastRoom(room);
  }
}

// ── START ─────────────────────────────────────────────────────
server.listen(PORT, () => {
  console.log(`✅  Royal Velvet Casino en ligne : http://localhost:${PORT}`);
});
