// 获取页面元素
const boardCanvas = document.getElementById("boardCanvas");
const ctx = boardCanvas.getContext("2d");
const modeLabel = document.getElementById("modeLabel");
const turnLabel = document.getElementById("turnLabel");
const timerLabel = document.getElementById("timerLabel");
const message = document.getElementById("message");
const aiModeButton = document.getElementById("aiModeButton");
const pvpModeButton = document.getElementById("pvpModeButton");
const newGameButton = document.getElementById("newGameButton");
const muteButton = document.getElementById("muteButton");

// 五子棋基础设置
const BOARD_SIZE = 15;
const EMPTY = 0;
const BLACK = 1;
const WHITE = 2;

let board = [];
let currentPlayer = BLACK;
let gameOver = false;
let gameMode = "ai";
let elapsedSeconds = 0;
let timerId = null;
let audioContext = null;
let masterGain = null;
let bgmTimer = null;
let bgmStep = 0;
let isMuted = false;

// 棋盘绘制需要的尺寸，会根据 canvas 大小自动计算
let cellSize = 0;
let boardPadding = 0;

aiModeButton.addEventListener("click", () => setMode("ai"));
pvpModeButton.addEventListener("click", () => setMode("pvp"));
newGameButton.addEventListener("click", () => startGame(true));
muteButton.addEventListener("click", toggleMute);
boardCanvas.addEventListener("click", handleBoardClick);
window.addEventListener("resize", drawBoard);

startGame(false);

function startGame(shouldPlayAudio = true) {
  // 只有用户点击按钮后才启动声音，符合浏览器自动播放规则
  if (shouldPlayAudio) {
    setupAudio();
    startBgm();
    playStartSound();
  }

  board = createEmptyBoard();
  currentPlayer = BLACK;
  gameOver = false;
  elapsedSeconds = 0;
  updateTimerText();
  updateLabels();
  message.textContent = "Black moves first.";
  drawBoard();
  startTimer();
}

function setMode(mode) {
  // 切换模式后直接开新局，避免旧棋局状态混乱
  gameMode = mode;
  aiModeButton.classList.toggle("active", mode === "ai");
  pvpModeButton.classList.toggle("active", mode === "pvp");
  startGame(true);
}

function createEmptyBoard() {
  // 生成 15 x 15 的二维数组，0 代表空位
  return Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(EMPTY));
}

function startTimer() {
  // 对局计时器，每秒刷新一次
  clearInterval(timerId);
  timerId = setInterval(() => {
    if (gameOver) {
      return;
    }

    elapsedSeconds += 1;
    updateTimerText();
  }, 1000);
}

function updateTimerText() {
  const minutes = String(Math.floor(elapsedSeconds / 60)).padStart(2, "0");
  const seconds = String(elapsedSeconds % 60).padStart(2, "0");
  timerLabel.textContent = `${minutes}:${seconds}`;
}

function updateLabels() {
  modeLabel.textContent = gameMode === "ai" ? "Human vs AI" : "Player vs Player";
  turnLabel.textContent = currentPlayer === BLACK ? "Black" : "White";
}

function handleBoardClick(event) {
  if (gameOver || (gameMode === "ai" && currentPlayer === WHITE)) {
    return;
  }

  // 如果玩家直接点棋盘开始，也在这次用户手势里启动声音和 BGM
  if (!audioContext) {
    setupAudio();
    startBgm();
  }

  const point = getBoardPointFromMouse(event);

  if (!point) {
    return;
  }

  placeStone(point.row, point.col);
}

function getBoardPointFromMouse(event) {
  // 把鼠标点击坐标换算成棋盘的行列
  const rect = boardCanvas.getBoundingClientRect();
  const scaleX = boardCanvas.width / rect.width;
  const scaleY = boardCanvas.height / rect.height;
  const x = (event.clientX - rect.left) * scaleX;
  const y = (event.clientY - rect.top) * scaleY;
  const col = Math.round((x - boardPadding) / cellSize);
  const row = Math.round((y - boardPadding) / cellSize);
  const stoneX = boardPadding + col * cellSize;
  const stoneY = boardPadding + row * cellSize;
  const distance = Math.hypot(x - stoneX, y - stoneY);

  if (row < 0 || row >= BOARD_SIZE || col < 0 || col >= BOARD_SIZE || distance > cellSize * 0.42) {
    return null;
  }

  return { row, col };
}

function placeStone(row, col) {
  // 落子前检查位置是否为空
  if (board[row][col] !== EMPTY || gameOver) {
    return false;
  }

  board[row][col] = currentPlayer;
  playStoneSound(currentPlayer);
  drawBoard();

  if (checkWinner(row, col, currentPlayer)) {
    finishGame(`${getPlayerName(currentPlayer)} wins!`);
    return true;
  }

  if (isBoardFull()) {
    finishGame("Draw game.");
    return true;
  }

  currentPlayer = currentPlayer === BLACK ? WHITE : BLACK;
  updateLabels();
  message.textContent = `${getPlayerName(currentPlayer)} to move.`;

  if (gameMode === "ai" && currentPlayer === WHITE) {
    message.textContent = "Aqua AI is thinking...";
    setTimeout(makeAiMove, 360);
  }

  return true;
}

function makeAiMove() {
  // 简单但实用的人机逻辑：能赢先赢，其次挡玩家，再选择评分最高的位置
  if (gameOver) {
    return;
  }

  const winningMove = findTacticalMove(WHITE);
  const blockingMove = findTacticalMove(BLACK);
  const move = winningMove || blockingMove || findBestScoredMove();

  if (move) {
    placeStone(move.row, move.col);
  }
}

function findTacticalMove(player) {
  // 查找某一方是否有“一步成五”的位置
  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let col = 0; col < BOARD_SIZE; col += 1) {
      if (board[row][col] !== EMPTY) {
        continue;
      }

      board[row][col] = player;
      const isWinning = checkWinner(row, col, player);
      board[row][col] = EMPTY;

      if (isWinning) {
        return { row, col };
      }
    }
  }

  return null;
}

function findBestScoredMove() {
  // AI 会偏向靠近已有棋子的点，并兼顾进攻和防守
  let bestMove = null;
  let bestScore = -Infinity;

  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let col = 0; col < BOARD_SIZE; col += 1) {
      if (board[row][col] !== EMPTY || !hasNeighbor(row, col)) {
        continue;
      }

      const attackScore = scorePoint(row, col, WHITE);
      const defenseScore = scorePoint(row, col, BLACK) * 0.9;
      const centerBonus = 12 - Math.hypot(row - 7, col - 7);
      const score = attackScore + defenseScore + centerBonus;

      if (score > bestScore) {
        bestScore = score;
        bestMove = { row, col };
      }
    }
  }

  return bestMove || { row: 7, col: 7 };
}

function hasNeighbor(row, col) {
  // 限制 AI 只考虑已有棋子附近，速度快，也更像正常下棋
  for (let r = row - 2; r <= row + 2; r += 1) {
    for (let c = col - 2; c <= col + 2; c += 1) {
      if (r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE && board[r][c] !== EMPTY) {
        return true;
      }
    }
  }

  return false;
}

function scorePoint(row, col, player) {
  // 按四个方向估算这个点的价值，连子越多分越高
  const directions = [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1]
  ];

  return directions.reduce((total, [rowStep, colStep]) => {
    const line = countLine(row, col, rowStep, colStep, player);
    return total + line * line * line;
  }, 0);
}

function countLine(row, col, rowStep, colStep, player) {
  const forward = countDirection(row, col, rowStep, colStep, player);
  const backward = countDirection(row, col, -rowStep, -colStep, player);
  return forward + backward + 1;
}

function countDirection(row, col, rowStep, colStep, player) {
  let count = 0;
  let nextRow = row + rowStep;
  let nextCol = col + colStep;

  while (
    nextRow >= 0 &&
    nextRow < BOARD_SIZE &&
    nextCol >= 0 &&
    nextCol < BOARD_SIZE &&
    board[nextRow][nextCol] === player
  ) {
    count += 1;
    nextRow += rowStep;
    nextCol += colStep;
  }

  return count;
}

function checkWinner(row, col, player) {
  // 从最后一颗棋子出发，检查四个方向是否连成五颗
  const directions = [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1]
  ];

  return directions.some(([rowStep, colStep]) => countLine(row, col, rowStep, colStep, player) >= 5);
}

function isBoardFull() {
  return board.every((row) => row.every((cell) => cell !== EMPTY));
}

function finishGame(text) {
  gameOver = true;
  clearInterval(timerId);
  message.textContent = `${text} Time: ${timerLabel.textContent}`;
  playWinSound();
  stopBgm();
}

function getPlayerName(player) {
  if (gameMode === "ai" && player === WHITE) {
    return "Aqua AI";
  }

  return player === BLACK ? "Black" : "White";
}

function drawBoard() {
  // 按 canvas 当前尺寸绘制棋盘、网格、星位和棋子
  const size = boardCanvas.width;
  ctx.clearRect(0, 0, size, size);
  boardPadding = size * 0.075;
  cellSize = (size - boardPadding * 2) / (BOARD_SIZE - 1);

  drawBoardBackground(size);
  drawGrid();
  drawStarPoints();
  drawStones();
}

function drawBoardBackground(size) {
  const boardGradient = ctx.createLinearGradient(0, 0, size, size);
  boardGradient.addColorStop(0, "rgba(245, 255, 250, 0.96)");
  boardGradient.addColorStop(0.55, "rgba(166, 238, 221, 0.9)");
  boardGradient.addColorStop(1, "rgba(77, 190, 205, 0.86)");
  ctx.fillStyle = boardGradient;
  roundRect(0, 0, size, size, 34);
  ctx.fill();

  ctx.save();
  ctx.globalAlpha = 0.42;
  ctx.fillStyle = "white";
  ctx.beginPath();
  ctx.ellipse(size * 0.2, size * 0.13, size * 0.28, size * 0.09, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawGrid() {
  ctx.strokeStyle = "rgba(0, 104, 135, 0.45)";
  ctx.lineWidth = 1.4;

  for (let i = 0; i < BOARD_SIZE; i += 1) {
    const position = boardPadding + i * cellSize;
    drawLine(boardPadding, position, boardPadding + cellSize * (BOARD_SIZE - 1), position);
    drawLine(position, boardPadding, position, boardPadding + cellSize * (BOARD_SIZE - 1));
  }
}

function drawStarPoints() {
  const starPoints = [
    [3, 3],
    [3, 7],
    [3, 11],
    [7, 3],
    [7, 7],
    [7, 11],
    [11, 3],
    [11, 7],
    [11, 11]
  ];

  ctx.fillStyle = "rgba(0, 111, 150, 0.52)";
  starPoints.forEach(([row, col]) => {
    const x = boardPadding + col * cellSize;
    const y = boardPadding + row * cellSize;
    ctx.beginPath();
    ctx.arc(x, y, 4.5, 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawStones() {
  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let col = 0; col < BOARD_SIZE; col += 1) {
      if (board[row][col] !== EMPTY) {
        drawStone(row, col, board[row][col]);
      }
    }
  }
}

function drawStone(row, col, player) {
  const x = boardPadding + col * cellSize;
  const y = boardPadding + row * cellSize;
  const radius = cellSize * 0.39;
  const gradient = ctx.createRadialGradient(x - radius * 0.35, y - radius * 0.4, radius * 0.1, x, y, radius);

  if (player === BLACK) {
    gradient.addColorStop(0, "#ffffff");
    gradient.addColorStop(0.16, "#78dff0");
    gradient.addColorStop(0.5, "#137da4");
    gradient.addColorStop(1, "#02384f");
  } else {
    gradient.addColorStop(0, "#ffffff");
    gradient.addColorStop(0.38, "#f7ffff");
    gradient.addColorStop(0.78, "#b8edf0");
    gradient.addColorStop(1, "#75b8c8");
  }

  ctx.save();
  ctx.shadowColor = "rgba(0, 74, 112, 0.28)";
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 5;
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
  ctx.beginPath();
  ctx.arc(x - radius * 0.32, y - radius * 0.36, radius * 0.18, 0, Math.PI * 2);
  ctx.fill();
}

function drawLine(x1, y1, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function roundRect(x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

function setupAudio() {
  // 浏览器需要用户交互后才允许播放声音
  if (!audioContext) {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = audioContext.createGain();
    masterGain.gain.value = isMuted ? 0 : 0.18;
    masterGain.connect(audioContext.destination);
  }

  if (audioContext.state === "suspended") {
    audioContext.resume();
  }
}

function toggleMute() {
  isMuted = !isMuted;
  muteButton.textContent = isMuted ? "Unmute" : "Mute";
  muteButton.setAttribute("aria-pressed", String(isMuted));

  if (masterGain) {
    masterGain.gain.setTargetAtTime(isMuted ? 0 : 0.18, audioContext.currentTime, 0.03);
  }
}

function playTone(frequency, duration, type = "sine", volume = 0.25, startOffset = 0) {
  // 用 Web Audio API 生成柔和音效和 BGM
  if (!audioContext || !masterGain) {
    return;
  }

  const start = audioContext.currentTime + startOffset;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();

  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain);
  gain.connect(masterGain);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.04);
}

function playStartSound() {
  playTone(640, 0.12, "triangle", 0.12);
  playTone(960, 0.18, "sine", 0.1, 0.08);
}

function playStoneSound(player) {
  const base = player === BLACK ? 360 : 500;
  playTone(base, 0.11, "triangle", 0.12);
  playTone(base * 1.5, 0.12, "sine", 0.07, 0.04);
}

function playWinSound() {
  playTone(660, 0.18, "triangle", 0.12);
  playTone(880, 0.24, "sine", 0.1, 0.12);
  playTone(1180, 0.32, "sine", 0.08, 0.24);
}

function startBgm() {
  if (!audioContext || bgmTimer) {
    return;
  }

  bgmStep = 0;
  bgmTimer = setInterval(() => {
    if (gameOver) {
      return;
    }

    const notes = [523.25, 659.25, 783.99, 659.25, 587.33, 739.99, 880, 739.99];
    playTone(notes[bgmStep % notes.length], 0.22, "triangle", 0.035);

    if (bgmStep % 2 === 0) {
      playTone(130.81 + (bgmStep % 4) * 16, 0.36, "sine", 0.025);
    }

    bgmStep += 1;
  }, 520);
}

function stopBgm() {
  clearInterval(bgmTimer);
  bgmTimer = null;
}
