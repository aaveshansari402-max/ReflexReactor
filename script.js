
 // ==========================================
 // REFLEX REACTOR - MAIN JAVASCRIPT
 // SHARED MULTIPLAYER TARGET EDITION
 // ==========================================

 // GAME SETTINGS

 const GAME_DURATION = 30;
 const ALLOWED_DURATIONS = [30, 60, 180, 300, 420];
 const SERVER_URL = "";

 // ==========================================
 // SOUND EFFECT SYSTEM
 // ==========================================

 let soundEnabled = true;
 let audioContext = null;

 function unlockSound() {
     const AudioContextClass =
         window.AudioContext || window.webkitAudioContext;

     if (!AudioContextClass) return;

     if (!audioContext) {
         audioContext = new AudioContextClass();
     }

     if (audioContext.state === "suspended") {
         audioContext.resume();
     }
 }

 function playTone(frequency, duration, type, volume) {
     if (!soundEnabled) return;

     unlockSound();

     if (!audioContext) return;

     const oscillator = audioContext.createOscillator();
     const gain = audioContext.createGain();

     oscillator.type = type;
     oscillator.frequency.value = frequency;

     gain.gain.setValueAtTime(volume, audioContext.currentTime);

     gain.gain.exponentialRampToValueAtTime(
         0.001,
         audioContext.currentTime + duration
     );

     oscillator.connect(gain);
     gain.connect(audioContext.destination);

     oscillator.start();
     oscillator.stop(audioContext.currentTime + duration);
 }

 function playBombSound() {
     if (!soundEnabled) return;

     unlockSound();

     if (!audioContext) return;

     const oscillator = audioContext.createOscillator();
     const gain = audioContext.createGain();

     oscillator.type = "sawtooth";

     oscillator.frequency.setValueAtTime(
         190,
         audioContext.currentTime
     );

     oscillator.frequency.exponentialRampToValueAtTime(
         55,
         audioContext.currentTime + 0.35
     );

     gain.gain.setValueAtTime(
         0.09,
         audioContext.currentTime
     );

     gain.gain.exponentialRampToValueAtTime(
         0.001,
         audioContext.currentTime + 0.35
     );

     oscillator.connect(gain);
     gain.connect(audioContext.destination);

     oscillator.start();
     oscillator.stop(audioContext.currentTime + 0.35);
 }

 function playSound(name) {

     if (name === "target") {
         playTone(750, 0.07, "sine", 0.035);
     }

     if (name === "hit") {
         playTone(1200, 0.06, "square", 0.07);
     }

     if (name === "wrong") {
         playTone(260, 0.12, "sawtooth", 0.07);

         setTimeout(() => {
             playTone(150, 0.18, "sawtooth", 0.06);
         }, 100);
     }

     if (name === "bomb") {
         playBombSound();
     }

     if (name === "victory") {
         playTone(600, 0.15, "triangle", 0.08);

         setTimeout(() => {
             playTone(800, 0.15, "triangle", 0.08);
         }, 160);

         setTimeout(() => {
             playTone(1100, 0.3, "triangle", 0.08);
         }, 320);
     }
 }

 document.addEventListener(
     "pointerdown",
     unlockSound,
     { once: true }
 );


 // ==========================================
 // DIFFICULTY SETTINGS
 // ==========================================

 const DIFFICULTIES = {

     easy: {
         name: "EASY",
         targetSize: 76,
         visibleTime: 2200,
         minDelay: 700,
         maxDelay: 1100
     },

     hard: {
         name: "HARD",
         targetSize: 56,
         visibleTime: 1400,
         minDelay: 400,
         maxDelay: 800
     },

     difficult: {
         name: "DIFFICULT",
         targetSize: 52,
         visibleTime: 1100,
         minDelay: 350,
         maxDelay: 550
     }
 };

 let selectedDifficulty = "hard";
 let matchDuration = GAME_DURATION;

 function getElement(id) {
     return document.getElementById(id);
 }

 function getDifficulty() {

     const selector = getElement("difficultySelect");

     if (selector && DIFFICULTIES[selector.value]) {
         selectedDifficulty = selector.value;
     }

     return DIFFICULTIES[selectedDifficulty];
 }

 function getSelectedDuration() {

     const selector = getElement("durationSelect");

     if (!selector) return GAME_DURATION;

     const duration = Number(selector.value);

     return ALLOWED_DURATIONS.includes(duration)
         ? duration
         : GAME_DURATION;
 }

 function updateDifficultyLabels() {

     const difficulty = getDifficulty();

     [
         "multiplayerDifficulty",
         "waitingDifficulty",
         "gameDifficulty",
         "resultDifficulty"
     ].forEach(id => {

         const element = getElement(id);

         if (element) {
             element.textContent = difficulty.name;
         }

     });

 }


 // ==========================================
 // GAME STATE
 // ==========================================

 let gameMode = "single";

 let score = 0;
 let hits = 0;
 let wrongClicks = 0;

 let reactionTimes = [];

 let timeLeft = GAME_DURATION;

 let gameInterval = null;
 let targetTimeout = null;
 let countdownInterval = null;

 let targetShownAt = 0;
 let targetNumber = 0;

 let gameRunning = false;
 let isBombTarget = false;

 // MULTIPLAYER STATE

 let socket = null;

 let currentRoomCode = "";
 let playerId = null;
 let playerName = "";

 let isReady = false;
 let rematchRequested = false;

 let multiplayerPlayers = [];
 let multiplayerResults = [];

 let currentRoundId = null;

 // SHARED TARGET STATE

 let multiplayerTargetPending = false;
 let multiplayerTargetVisible = false;


 // ==========================================
 // SCREEN MANAGEMENT
 // ==========================================

 function showScreen(screenId) {

     const screens = [
         "homeScreen",
         "multiplayerScreen",
         "waitingScreen",
         "gameScreen",
         "resultsScreen"
     ];

     screens.forEach(id => {

         const element = getElement(id);

         if (element) {
             element.style.display =
                 id === screenId ? "block" : "none";
         }

     });

 }

 function stopTimers() {

     clearInterval(gameInterval);
     clearTimeout(targetTimeout);
     clearInterval(countdownInterval);

     gameInterval = null;
     targetTimeout = null;
     countdownInterval = null;

 }

 function resetGame(duration = matchDuration) {

     stopTimers();

     score = 0;
     hits = 0;
     wrongClicks = 0;

     reactionTimes = [];

     matchDuration = duration;
     timeLeft = duration;

     targetNumber = 0;
     gameRunning = false;
     isBombTarget = false;

     multiplayerTargetPending = false;
     multiplayerTargetVisible = false;

     updateGameDisplay();
     hideTarget();

 }

 function updateGameDisplay() {

     if (getElement("score")) {
         getElement("score").textContent = score;
     }

     if (getElement("hits")) {
         getElement("hits").textContent = hits;
     }

     if (getElement("timer")) {
         getElement("timer").textContent = timeLeft;
     }

 }

 function hideTarget() {

     const target = getElement("target");

     if (target) {
         target.style.display = "none";
         target.hidden = true;
         target.classList.remove("bomb-target");
     }

     multiplayerTargetVisible = false;

 }


 // ==========================================
 // DIFFICULTY CHANGE
 // ==========================================

 if (getElement("difficultySelect")) {

     getElement("difficultySelect").addEventListener(
         "change",
         () => {

             selectedDifficulty =
                 getElement("difficultySelect").value;

             updateDifficultyLabels();

         }
     );

 }


 // ==========================================
 // SINGLE PLAYER TARGET SYSTEM
 // ==========================================

 function showTarget() {

     if (!gameRunning) return;

     // Multiplayer targets come from the server.
     if (gameMode === "multi") return;

     const target = getElement("target");
     const arena = getElement("gameArena");

     if (!target || !arena) return;

     const difficulty = getDifficulty();

     isBombTarget = Math.random() < 0.20;

     target.classList.toggle(
         "bomb-target",
         isBombTarget
     );

     target.textContent = "+";

     target.style.width =
         difficulty.targetSize + "px";

     target.style.height =
         difficulty.targetSize + "px";

     target.hidden = false;
     target.style.display = "flex";

     playSound("target");

     const maxX = Math.max(
         0,
         arena.clientWidth - target.offsetWidth
     );

     const maxY = Math.max(
         0,
         arena.clientHeight - target.offsetHeight
     );

     target.style.left =
         Math.random() * maxX + "px";

     target.style.top =
         Math.random() * maxY + "px";

     targetShownAt = performance.now();

     targetNumber++;

     clearTimeout(targetTimeout);

     targetTimeout = setTimeout(() => {

         if (gameRunning) {

             hideTarget();
             scheduleNextTarget();

         }

     }, difficulty.visibleTime);

 }

 function scheduleNextTarget() {

     if (!gameRunning) return;

     // The multiplayer server schedules shared targets.
     if (gameMode === "multi") return;

     const difficulty = getDifficulty();

     const delay =
         difficulty.minDelay +
         Math.random() *
         (difficulty.maxDelay - difficulty.minDelay);

     targetTimeout = setTimeout(() => {

         showTarget();

     }, delay);

 }


 // ==========================================
 // MULTIPLAYER SHARED TARGET DISPLAY
 // ==========================================

 function displaySharedTarget(data) {

     if (!gameRunning || gameMode !== "multi") return;

     if (data.round_id !== currentRoundId) return;

     const target = getElement("target");
     const arena = getElement("gameArena");

     if (!target || !arena) return;

     // Prevent duplicate target messages.
     if (data.target_id <= targetNumber) return;

     clearTimeout(targetTimeout);

     targetNumber = data.target_id;

     isBombTarget = Boolean(data.is_bomb);

     multiplayerTargetPending = false;

     target.classList.toggle(
         "bomb-target",
         isBombTarget
     );

     target.textContent = "+";

     const difficulty = getDifficulty();

     target.style.width =
         difficulty.targetSize + "px";

     target.style.height =
         difficulty.targetSize + "px";

     target.hidden = false;
     target.style.display = "flex";

     // Use the same normalized position sent by the server.
     // Each device scales it to its own arena dimensions.

     const maxX = Math.max(
         0,
         arena.clientWidth - target.offsetWidth
     );

     const maxY = Math.max(
         0,
         arena.clientHeight - target.offsetHeight
     );

     const normalizedX = Math.max(
         0,
         Math.min(1, Number(data.x) || 0)
     );

     const normalizedY = Math.max(
         0,
         Math.min(1, Number(data.y) || 0)
     );

     target.style.left =
         normalizedX * maxX + "px";

     target.style.top =
         normalizedY * maxY + "px";

     targetShownAt = performance.now();

     multiplayerTargetVisible = true;

     playSound("target");

 }


 function resolveSharedTarget(data) {

     if (data.round_id !== currentRoundId) return;

     if (data.target_id !== targetNumber) return;

     multiplayerTargetPending = false;

     hideTarget();

 }


 // ==========================================
 // HOME SCREEN
 // ==========================================

 function closeMultiplayerConnection() {

     if (socket) {

         socket.onclose = null;

         if (
             socket.readyState === WebSocket.OPEN ||
             socket.readyState === WebSocket.CONNECTING
         ) {
             socket.close();
         }

         socket = null;

     }

     currentRoomCode = "";
     playerId = null;

     isReady = false;
     rematchRequested = false;

     currentRoundId = null;

     multiplayerTargetPending = false;
     multiplayerTargetVisible = false;

     multiplayerPlayers = [];
     multiplayerResults = [];

 }

 function goHome() {

     stopTimers();

     gameRunning = false;

     hideTarget();

     closeMultiplayerConnection();

     resetGame(getSelectedDuration());

     gameMode = "single";

     showScreen("homeScreen");

 }

 function showMultiplayer() {

     updateDifficultyLabels();

     showScreen("multiplayerScreen");

     if (getElement("roomMessage")) {
         getElement("roomMessage").textContent = "";
     }

 }


 // ==========================================
 // SINGLE PLAYER
 // ==========================================

 function startSinglePlayer() {

     unlockSound();

     closeMultiplayerConnection();

     gameMode = "single";

     updateDifficultyLabels();

     const duration = getSelectedDuration();

     resetGame(duration);

     showScreen("gameScreen");

     if (getElement("gameMessage")) {
         getElement("gameMessage").textContent = "Get ready!";
     }

     startCountdown(beginGame);

 }

 function startCountdown(callback) {

     let count = 3;

     if (getElement("gameMessage")) {
         getElement("gameMessage").textContent = count;
     }

     countdownInterval = setInterval(() => {

         count--;

         if (count > 0) {

             if (getElement("gameMessage")) {
                 getElement("gameMessage").textContent = count;
             }

         } else {

             clearInterval(countdownInterval);
             countdownInterval = null;

             if (getElement("gameMessage")) {
                 getElement("gameMessage").textContent = "GO!";
             }

             callback();

         }

     }, 1000);

 }

 function beginGame() {

     gameRunning = true;

     showTarget();

     gameInterval = setInterval(() => {

         timeLeft--;

         updateGameDisplay();

         if (timeLeft <= 0) {
             finishSinglePlayer();
         }

     }, 1000);

 }

 function singlePlayerHitTarget() {

     if (!gameRunning) return;

     const reaction = Math.round(
         performance.now() - targetShownAt
     );

     score += 10;

     if (reaction < 250) {
         score += 5;
     }

     hits++;

     reactionTimes.push(reaction);

     updateGameDisplay();

     hideTarget();

     clearTimeout(targetTimeout);

     scheduleNextTarget();

 }

 function singlePlayerHitBomb() {

     if (!gameRunning) return;

     score = Math.max(0, score - 10);

     updateGameDisplay();

     hideTarget();

     clearTimeout(targetTimeout);

     scheduleNextTarget();

 }

 function finishSinglePlayer() {

     gameRunning = false;

     stopTimers();

     hideTarget();

     showResults({

         score,
         hits,
         wrongClicks,

         averageReaction:
             calculateAverage(reactionTimes),

         fastestReaction: reactionTimes.length
             ? Math.min(...reactionTimes)
             : 0

     }, "YOUR RESULTS");

 }


 // ==========================================
 // MULTIPLAYER CONNECTION
 // ==========================================

 function getWebSocketURL(roomCode) {

     const protocol =
         location.protocol === "https:" ? "wss" : "ws";

     const host = SERVER_URL || location.host;

     return `${protocol}://${host}/ws/${roomCode}`;

 }

 function connectToRoom(code, action) {

     const enteredName = prompt("Enter your player name:");

     if (!enteredName || !enteredName.trim()) {
         return;
     }

     playerName = enteredName.trim().slice(0, 20);

     currentRoomCode = code.toUpperCase();

     const wsURL = getWebSocketURL(currentRoomCode);

     try {

         socket = new WebSocket(wsURL);

     } catch (error) {

         alert("Could not connect to the multiplayer server.");
         return;

     }

     socket.onopen = () => {

         const message = {

             action,
             name: playerName,
             difficulty: selectedDifficulty

         };

         if (action === "create") {
             message.duration = getSelectedDuration();
         }

         socket.send(JSON.stringify(message));

     };

     socket.onmessage = event => {

         try {

             const data = JSON.parse(event.data);

             handleServerMessage(data);

         } catch (error) {

             console.error(
                 "Invalid server message:",
                 error
             );

         }

     };

     socket.onerror = () => {

         alert(
             "Could not connect to the multiplayer server. Check that the server is running."
         );

     };

     socket.onclose = () => {

         if (gameMode === "multi" && gameRunning) {

             gameRunning = false;

             stopTimers();
             hideTarget();

             if (getElement("gameMessage")) {

                 getElement("gameMessage").textContent =
                     "Connection lost.";

             }

         }

     };

 }


 // ==========================================
 // CREATE AND JOIN ROOMS
 // ==========================================

 function generateRoomCode() {

     const characters =
         "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

     let code = "";

     for (let i = 0; i < 6; i++) {

         code += characters[
             Math.floor(Math.random() * characters.length)
         ];

     }

     return code;

 }

 function createRoom() {

     unlockSound();

     gameMode = "multi";

     const duration = getSelectedDuration();

     resetGame(duration);

     updateDifficultyLabels();

     multiplayerPlayers = [];
     multiplayerResults = [];

     connectToRoom(
         generateRoomCode(),
         "create"
     );

 }

 function joinRoom() {

     unlockSound();

     const input = getElement("roomCodeInput");

     if (!input) return;

     const code = input.value.trim().toUpperCase();

     if (code.length !== 6) {

         if (getElement("roomMessage")) {

             getElement("roomMessage").textContent =
                 "Enter a valid 6-character room code.";

         }

         return;

     }

     gameMode = "multi";

     resetGame(getSelectedDuration());

     updateDifficultyLabels();

     multiplayerPlayers = [];
     multiplayerResults = [];

     connectToRoom(code, "join");

 }


 // ==========================================
 // SYNCHRONIZE ROOM SETTINGS
 // ==========================================

 function applyRoomSettings(data) {

     if (
         data.difficulty &&
         DIFFICULTIES[data.difficulty]
     ) {

         selectedDifficulty = data.difficulty;

         const selector = getElement("difficultySelect");

         if (selector) {
             selector.value = selectedDifficulty;
         }

     }

     if (
         data.duration &&
         ALLOWED_DURATIONS.includes(Number(data.duration))
     ) {

         matchDuration = Number(data.duration);

         const selector = getElement("durationSelect");

         if (selector) {
             selector.value = String(matchDuration);
         }

     }

     updateDifficultyLabels();

 }


 // ==========================================
 // SERVER MESSAGE HANDLER
 // ==========================================

 function handleServerMessage(data) {

     switch (data.type) {

         // ROOM CREATED OR JOINED

         case "created":
         case "joined":

             playerId = data.player_id;

             currentRoomCode = data.room_code;

             applyRoomSettings(data);

             if (getElement("roomCodeDisplay")) {

                 getElement("roomCodeDisplay").textContent =
                     currentRoomCode;

             }

             isReady = false;
             rematchRequested = false;

             if (getElement("readyBtn")) {
                 getElement("readyBtn").textContent = "I'M READY";
             }

             showScreen("waitingScreen");

             break;


         // SERVER ERROR

         case "error":

             rematchRequested = false;

             alert(
                 data.message || "Something went wrong."
             );

             if (socket) {
                 socket.close();
                 socket = null;
             }

             break;


         // ROOM UPDATE

         case "room_update":

             applyRoomSettings(data);

             multiplayerPlayers = data.players || [];

             updatePlayersList(multiplayerPlayers);

             if (
                 data.status === "waiting" &&
                 rematchRequested
             ) {

                 rematchRequested = false;

                 isReady = false;

                 resetGame(data.duration || matchDuration);

                 if (getElement("readyBtn")) {
                     getElement("readyBtn").textContent = "I'M READY";
                 }

                 const leaderboard =
                     getElement("multiplayerResults");

                 if (leaderboard) {
                     leaderboard.remove();
                 }

                 showScreen("waitingScreen");

                 if (getElement("waitingMessage")) {

                     getElement("waitingMessage").textContent =
                         "Everyone is back in the waiting room.";

                 }

             }

             break;


         // REMATCH STATUS

         case "rematch_update":

             if (getElement("resultTitle")) {

                 getElement("resultTitle").textContent =
                     `Players ready for rematch: ${data.ready}/${data.total}. Waiting for everyone...`;

             }

             break;


         // COUNTDOWN

         case "countdown":

             rematchRequested = false;

             currentRoundId = data.round_id;

             multiplayerTargetPending = false;
             multiplayerTargetVisible = false;

             applyRoomSettings(data);

             showScreen("gameScreen");

             if (getElement("gameMessage")) {

                 getElement("gameMessage").textContent =
                     "Match starting soon!";

             }

             break;


         // GAME START

         case "game_start":

             currentRoundId = data.round_id;

             startMultiplayerGame(
                 data.duration || GAME_DURATION
             );

             break;


         // SERVER GENERATED SHARED TARGET

         case "target_spawn":

             displaySharedTarget(data);

             break;


         // SERVER RESOLVED SHARED TARGET

         case "target_resolved":

             resolveSharedTarget(data);

             break;


         // SCORE UPDATE

         case "score_update":

             multiplayerPlayers = data.players || [];

             updateMultiplayerScoreboard();

             break;


         // FINAL RESULTS

         case "results":

             gameRunning = false;

             multiplayerTargetPending = false;

             stopTimers();

             hideTarget();

             multiplayerResults = data.results || [];

             displayMultiplayerResults(
                 multiplayerResults
             );

             break;

     }

 }


 // ==========================================
 // ROOM PLAYERS
 // ==========================================

 function updatePlayersList(players) {

     const list = getElement("playersList");

     if (!list) return;

     list.innerHTML = "";

     players.forEach(player => {

         const item = document.createElement("div");

         item.textContent =
             `${player.name} - ${
                 player.ready ? "Ready" : "Waiting..."
             }`;

         list.appendChild(item);

     });

     if (getElement("waitingMessage")) {

         getElement("waitingMessage").textContent =
             `${players.length} player(s) in the room.`;

     }

 }


 // ==========================================
 // READY BUTTON
 // ==========================================

 function toggleReady() {

     if (
         !socket ||
         socket.readyState !== WebSocket.OPEN
     ) {
         return;
     }

     isReady = !isReady;

     socket.send(JSON.stringify({

         action: "ready",
         ready: isReady

     }));

     const button = getElement("readyBtn");

     if (button) {

         button.textContent = isReady
             ? "NOT READY"
             : "I'M READY";

     }

 }


 // ==========================================
 // MULTIPLAYER GAME
 // ==========================================

 function startMultiplayerGame(duration) {

     resetGame(duration);

     gameMode = "multi";

     updateDifficultyLabels();

     gameRunning = true;

     if (getElement("gameMessage")) {
         getElement("gameMessage").textContent = "GO!";
     }

     // DO NOT CALL showTarget() HERE.
     // The server sends target_spawn to every player.

     gameInterval = setInterval(() => {

         timeLeft--;

         updateGameDisplay();

         if (timeLeft <= 0) {

             gameRunning = false;

             stopTimers();

             multiplayerTargetPending = false;

             hideTarget();

             if (getElement("gameMessage")) {

                 getElement("gameMessage").textContent =
                     "Time's up! Waiting for results...";

             }

         }

     }, 1000);

 }


 // ==========================================
 // MULTIPLAYER NORMAL TARGET HIT
 // ==========================================

 function multiplayerHitTarget() {

     if (
         !gameRunning ||
         !multiplayerTargetVisible ||
         multiplayerTargetPending ||
         !socket ||
         socket.readyState !== WebSocket.OPEN
     ) {
         return;
     }

     const reaction = Math.round(
         performance.now() - targetShownAt
     );

     multiplayerTargetPending = true;

     socket.send(JSON.stringify({

         action: "hit",
         reaction,
         target_id: targetNumber,
         round_id: currentRoundId

     }));

     // Do not hide or schedule a target here.
     // Server broadcasts target_resolved to everyone.

 }


 // ==========================================
 // MULTIPLAYER BOMB HIT
 // ==========================================

 function multiplayerHitBomb() {

     if (
         !gameRunning ||
         !multiplayerTargetVisible ||
         multiplayerTargetPending ||
         !socket ||
         socket.readyState !== WebSocket.OPEN
     ) {
         return;
     }

     multiplayerTargetPending = true;

     socket.send(JSON.stringify({

         action: "bomb",
         target_id: targetNumber,
         round_id: currentRoundId

     }));

     // Server removes the bomb for all players.

 }


 // ==========================================
 // MULTIPLAYER SCOREBOARD
 // ==========================================

 function updateMultiplayerScoreboard() {

     const ownPlayer = multiplayerPlayers.find(
         player => player.id === playerId
     );

     if (ownPlayer) {

         score = ownPlayer.score || 0;

         hits = ownPlayer.hits || 0;

         wrongClicks = ownPlayer.wrongClicks || 0;

         updateGameDisplay();

     }

     const message = getElement("gameMessage");

     if (message && multiplayerPlayers.length) {

         const standings = [...multiplayerPlayers]
             .sort((a, b) => b.score - a.score)
             .map((player, index) =>
                 `${index + 1}. ${player.name}: ${player.score}`
             );

         message.textContent = standings.join(" | ");

     }

 }


 // ==========================================
 // TARGET CLICK
 // ==========================================

 function hitTarget() {

     if (!gameRunning) return;

     const target = getElement("target");

     if (
         !target ||
         target.hidden ||
         target.style.display === "none"
     ) {
         return;
     }

     // BOMB TARGET

     if (isBombTarget) {

         playSound("bomb");

         if (gameMode === "multi") {

             multiplayerHitBomb();

         } else {

             singlePlayerHitBomb();

         }

         return;

     }

     // NORMAL TARGET

     playSound("hit");

     if (gameMode === "multi") {

         multiplayerHitTarget();

     } else {

         singlePlayerHitTarget();

     }

 }


 // ==========================================
 // WRONG CLICKS
 // ==========================================

 function handleWrongClick() {

     if (!gameRunning) return;

     playSound("wrong");

     wrongClicks++;

     if (gameMode === "single") {

         score = Math.max(0, score - 5);

         updateGameDisplay();

         return;

     }

     if (
         socket &&
         socket.readyState === WebSocket.OPEN
     ) {

         socket.send(JSON.stringify({

             action: "wrong_click",
             round_id: currentRoundId

         }));

     }

 }


 // ==========================================
 // RESULTS
 // ==========================================

 function calculateAverage(times) {

     if (!times.length) return 0;

     return Math.round(
         times.reduce((total, time) => total + time, 0) /
         times.length
     );

 }

 function showResults(result, title) {

     showScreen("resultsScreen");

     updateDifficultyLabels();

     const accuracy =
         result.hits + result.wrongClicks > 0
             ? Math.round(
                 result.hits /
                 (result.hits + result.wrongClicks) * 100
             )
             : 0;

     if (getElement("resultTitle")) {

         getElement("resultTitle").textContent = title;

     }

     if (getElement("finalScore")) {

         getElement("finalScore").textContent =
             result.score;

     }

     if (getElement("averageReaction")) {

         getElement("averageReaction").textContent =
             result.averageReaction + " ms";

     }

     if (getElement("fastestReaction")) {

         getElement("fastestReaction").textContent =
             result.fastestReaction
                 ? result.fastestReaction + " ms"
                 : "--";

     }

     if (getElement("accuracy")) {

         getElement("accuracy").textContent =
             accuracy + "%";

     }

     if (getElement("wrongClicks")) {

         getElement("wrongClicks").textContent =
             result.wrongClicks;

     }

 }


 // ==========================================
 // MULTIPLAYER RESULTS LEADERBOARD
 // ==========================================

 function displayMultiplayerResults(results) {

     const sortedResults = [...results].sort(
         (a, b) => b.score - a.score
     );

     const myPosition = sortedResults.findIndex(
         player => player.id === playerId
     );

     const myResult = sortedResults[myPosition];

     if (myResult) {

         const title = myPosition === 0
             ? "YOU WON!"
             : "MATCH FINISHED";

         if (myPosition === 0) {
             playSound("victory");
         }

         showResults({

             score: myResult.score || 0,

             hits: myResult.hits || 0,

             wrongClicks: myResult.wrongClicks || 0,

             averageReaction:
                 myResult.averageReaction || 0,

             fastestReaction:
                 myResult.fastestReaction || 0

         }, title);

     } else {

         showResults({

             score,
             hits,
             wrongClicks,

             averageReaction: 0,
             fastestReaction: 0

         }, "MATCH FINISHED");

     }

     createResultsLeaderboard(sortedResults);

 }

 function createResultsLeaderboard(results) {

     const screen = getElement("resultsScreen");

     if (!screen) return;

     let leaderboard = getElement("multiplayerResults");

     if (!leaderboard) {

         leaderboard = document.createElement("div");

         leaderboard.id = "multiplayerResults";

         leaderboard.style.marginTop = "25px";
         leaderboard.style.padding = "20px";
         leaderboard.style.background = "#151D32";
         leaderboard.style.borderRadius = "14px";
         leaderboard.style.width = "100%";
         leaderboard.style.maxWidth = "500px";
         leaderboard.style.marginLeft = "auto";
         leaderboard.style.marginRight = "auto";

         screen.appendChild(leaderboard);

     }

     leaderboard.innerHTML = "";

     const heading = document.createElement("h3");

     heading.textContent = "MULTIPLAYER LEADERBOARD";

     heading.style.color = "#00D9FF";
     heading.style.marginBottom = "15px";

     leaderboard.appendChild(heading);

     results.forEach((player, index) => {

         const row = document.createElement("div");

         row.style.display = "flex";
         row.style.justifyContent = "space-between";
         row.style.alignItems = "center";
         row.style.gap = "10px";
         row.style.padding = "12px";
         row.style.marginBottom = "8px";
         row.style.borderRadius = "8px";

         row.style.background =
             player.id === playerId
                 ? "#263653"
                 : "#0B1020";

         row.style.color = "#FFFFFF";

         const playerLabel = document.createElement("span");

         let label = `${index + 1}. ${player.name}`;

         if (index === 0) {
             label += " - WINNER";
         }

         if (player.id === playerId) {
             label += " (YOU)";
         }

         playerLabel.textContent = label;

         const scoreLabel = document.createElement("strong");

         scoreLabel.textContent =
             `${player.score || 0} PTS`;

         scoreLabel.style.color = "#00D9FF";

         row.appendChild(playerLabel);
         row.appendChild(scoreLabel);

         leaderboard.appendChild(row);

     });

 }


 // ==========================================
 // COPY ROOM CODE
 // ==========================================

 function copyRoomCode() {

     if (!currentRoomCode) return;

     navigator.clipboard.writeText(currentRoomCode)

         .then(() => {
             alert("Room code copied!");
         })

         .catch(() => {
             alert("Room code: " + currentRoomCode);
         });

 }


 // ==========================================
 // RESTART / REMATCH
 // ==========================================

 function restartGame() {

     if (gameMode === "single") {

         startSinglePlayer();

         return;

     }

     if (
         !socket ||
         socket.readyState !== WebSocket.OPEN
     ) {

         alert(
             "Multiplayer connection lost. Please reconnect."
         );

         return;

     }

     if (rematchRequested) {
         return;
     }

     rematchRequested = true;

     try {

         socket.send(JSON.stringify({
             action: "rematch"
         }));

     } catch (error) {

         rematchRequested = false;

         alert(
             "Could not request a rematch. Please try again."
         );

         return;

     }

     if (getElement("resultTitle")) {

         getElement("resultTitle").textContent =
             "Waiting for other players...";

     }

 }


 // ==========================================
 // CLICK HANDLERS
 // ==========================================

 const targetElement = getElement("target");

 if (targetElement) {

     targetElement.addEventListener("click", event => {

         event.stopPropagation();

         hitTarget();

     });

 }

 const arenaElement = getElement("gameArena");

 if (arenaElement) {

     arenaElement.addEventListener("click", event => {

         if (event.target === arenaElement) {

             handleWrongClick();

         }

     });

 }


 // ==========================================
 // HTML BUTTON FUNCTIONS
 // ==========================================

 window.goHome = goHome;

 window.showMultiplayer = showMultiplayer;

 window.startSinglePlayer = startSinglePlayer;

 window.createRoom = createRoom;

 window.joinRoom = joinRoom;

 window.copyRoomCode = copyRoomCode;

 window.toggleReady = toggleReady;

 window.hitTarget = hitTarget;

 window.restartGame = restartGame;


 // ==========================================
 // INITIALIZE
 // ==========================================

 updateDifficultyLabels();
