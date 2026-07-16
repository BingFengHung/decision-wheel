// Service Worker Registration
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js')
      .then(reg => console.log('Service Worker registered', reg))
      .catch(err => console.error('Service Worker registration failed', err));
  });
}

// Preset Data
const PRESETS = {
  lunch: ["日式拉麵", "港式燒臘", "麻辣火鍋", "義大利麵", "炭烤牛排", "麥當勞", "爭鮮壽司", "舒肥健康餐"],
  truth: ["真心話：初戀在幾歲", "大冒險：原地模仿樹懶", "真心話：最想跟在場誰換臉", "大冒險：給初戀發個貼圖", "真心話：說一件尷尬往事", "大冒險：唱首兒歌並帶動作"],
  payer: ["你請客 💸", "我請客 💰", "AA制 ⚖️", "右手邊請客 👉", "左手邊請客 👈", "猜拳決定 ✊"],
  numbers: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]
};

// Slices color palette
const COLORS = [
  "#f857a6", "#ff5858", "#4facfe", "#00f2fe", 
  "#38ef7d", "#11998e", "#fbc531", "#e84118", 
  "#9c27b0", "#3f51b5", "#009688", "#ff9800"
];

// State
let options = [...PRESETS.lunch];
let currentPreset = 'lunch';
let angle = 0;
let angularVelocity = 0;
let isSpinning = false;
let audioCtx = null;
let lastTickSegment = -1;

// DOM Elements
const canvas = document.getElementById('wheel-canvas');
const ctx = canvas.getContext('2d');
const spinBtn = document.getElementById('spin-btn');
const presetSelect = document.getElementById('wheel-presets');
const optionInput = document.getElementById('option-input');
const btnAddOption = document.getElementById('btn-add-option');
const optionsContainer = document.getElementById('options-container');
const resultModal = document.getElementById('result-modal');
const winnerText = document.getElementById('winner-text');
const btnCloseResult = document.getElementById('btn-close-result');

// PWA Install UI
const installBtn = document.getElementById('install-btn');
const pwaModal = document.getElementById('pwa-modal');
const modalClose = document.getElementById('modal-close');

let deferredPrompt;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  installBtn.style.display = 'block';
});

const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
if (isIOS) {
  installBtn.style.display = 'block';
}

installBtn.addEventListener('click', () => {
  if (isIOS) {
    pwaModal.style.display = 'flex';
  } else if (deferredPrompt) {
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then(() => {
      deferredPrompt = null;
    });
  } else {
    alert('您的瀏覽器已安裝或不支援自動安裝，請從 Safari 選單選擇「加入主畫面」。');
  }
});

modalClose.addEventListener('click', () => pwaModal.style.display = 'none');

// Web Audio API setup
function initAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
}

// Tick sound generator
function playTickSound() {
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(600, audioCtx.currentTime);
  
  gain.gain.setValueAtTime(0.06, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.03);
  
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  
  osc.start();
  osc.stop(audioCtx.currentTime + 0.04);
}

// Draw the wheel
function drawWheel() {
  const center = canvas.width / 2;
  const radius = center - 20;
  
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  
  const numSlices = options.length;
  const sliceAngle = (Math.PI * 2) / numSlices;
  
  ctx.save();
  ctx.translate(center, center);
  ctx.rotate(angle);
  
  // Draw Slices
  for (let i = 0; i < numSlices; i++) {
    const startAngle = i * sliceAngle;
    const endAngle = startAngle + sliceAngle;
    
    // Draw sector
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, radius, startAngle, endAngle);
    ctx.fillStyle = COLORS[i % COLORS.length];
    ctx.fill();
    ctx.strokeStyle = "rgba(9, 8, 18, 0.4)";
    ctx.lineWidth = 4;
    ctx.stroke();
    
    // Draw Text
    ctx.save();
    ctx.rotate(startAngle + sliceAngle / 2);
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 26px -apple-system, BlinkMacSystemFont, 'Segoe UI'";
    
    // Limit text length
    let label = options[i];
    if (label.length > 10) label = label.slice(0, 9) + '...';
    
    ctx.fillText(label, radius - 40, 0);
    ctx.restore();
  }
  
  // Draw Outer Ring lights / decoration
  ctx.beginPath();
  ctx.arc(0, 0, radius + 8, 0, Math.PI * 2);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 6;
  ctx.stroke();
  
  ctx.restore();
  
  // Inner cap
  ctx.beginPath();
  ctx.arc(center, center, 44, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.shadowColor = "rgba(0, 0, 0, 0.4)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 4;
}

// Wheel Spin Physics Animation Loop
function animateWheel() {
  if (angularVelocity > 0.0008) {
    angle += angularVelocity;
    
    // Friction
    angularVelocity *= 0.982;
    
    // Audio tick boundary check
    const numSlices = options.length;
    const sliceAngle = (Math.PI * 2) / numSlices;
    // Calculate current slice pointing at the arrow (top center, which is 270 deg / -90 deg)
    const currentTickSegment = Math.floor(((angle - Math.PI / 2) % (Math.PI * 2)) / sliceAngle);
    
    if (currentTickSegment !== lastTickSegment) {
      playTickSound();
      if (navigator.vibrate) navigator.vibrate(10);
      lastTickSegment = currentTickSegment;
    }
    
    drawWheel();
    requestAnimationFrame(animateWheel);
  } else {
    isSpinning = false;
    angularVelocity = 0;
    
    // Calculate Winner
    const numSlices = options.length;
    const sliceAngle = (Math.PI * 2) / numSlices;
    // Normalize angle
    let normAngle = (Math.PI * 2 - (angle % (Math.PI * 2))) % (Math.PI * 2);
    // Add arrow offset (arrow is at top, which is 3/4 way of a full circle starting from right x-axis)
    normAngle = (normAngle + Math.PI / 2) % (Math.PI * 2);
    
    const winningIdx = Math.floor(normAngle / sliceAngle);
    showWinner(options[winningIdx]);
  }
}

// Display Winner overlay
function showWinner(winnerName) {
  winnerText.textContent = winnerName;
  resultModal.classList.add('show');
}

btnCloseResult.addEventListener('click', () => {
  resultModal.classList.remove('show');
});

// Trigger Spin
spinBtn.addEventListener('click', () => {
  if (isSpinning || options.length === 0) return;
  initAudio();
  isSpinning = true;
  lastTickSegment = -1;
  // Give it a big random starting velocity
  angularVelocity = 0.35 + Math.random() * 0.35;
  animateWheel();
});

// Preset selection change
presetSelect.addEventListener('change', (e) => {
  currentPreset = e.target.value;
  if (currentPreset === 'custom') {
    const saved = localStorage.getItem('wheel_custom_options');
    options = saved ? JSON.parse(saved) : ["自訂選項 1", "自訂選項 2"];
  } else {
    options = [...PRESETS[currentPreset]];
  }
  angle = 0;
  drawWheel();
  renderOptionsList();
});

// Add new option
btnAddOption.addEventListener('click', () => {
  const value = optionInput.value.trim();
  if (value === "") return;
  
  options.push(value);
  optionInput.value = "";
  
  if (currentPreset !== 'custom') {
    currentPreset = 'custom';
    presetSelect.value = 'custom';
  }
  
  saveCustomOptions();
  angle = 0;
  drawWheel();
  renderOptionsList();
});

optionInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') {
    btnAddOption.click();
  }
});

// Delete option
function deleteOption(index) {
  if (options.length <= 2) {
    alert("至少需要保留兩個選項！");
    return;
  }
  options.splice(index, 1);
  
  if (currentPreset !== 'custom') {
    currentPreset = 'custom';
    presetSelect.value = 'custom';
  }
  
  saveCustomOptions();
  angle = 0;
  drawWheel();
  renderOptionsList();
}

function saveCustomOptions() {
  localStorage.setItem('wheel_custom_options', JSON.stringify(options));
}

// Render options list inside editor card
function renderOptionsList() {
  optionsContainer.innerHTML = "";
  options.forEach((opt, index) => {
    const item = document.createElement('div');
    item.className = "option-item";
    
    const color = COLORS[index % COLORS.length];
    
    item.innerHTML = `
      <div class="option-color-label">
        <span class="color-dot" style="background: ${color}"></span>
        <span>${opt}</span>
      </div>
      <button class="btn-delete" data-index="${index}">🗑️</button>
    `;
    optionsContainer.appendChild(item);
  });
  
  // Bind delete events
  document.querySelectorAll('.btn-delete').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const idx = parseInt(e.target.dataset.index);
      deleteOption(idx);
    });
  });
}

// Initialize
window.addEventListener('load', () => {
  drawWheel();
  renderOptionsList();
});

// Clear cache & force refresh handler
const refreshBtn = document.getElementById('refresh-btn');
if (refreshBtn) {
  refreshBtn.addEventListener('click', async () => {
    if (typeof showToast === 'function') {
      showToast('正在清除快取並重新載入...');
    } else {
      alert('正在清除快取並重新載入...');
    }
    
    // Unregister service workers
    if ('serviceWorker' in navigator) {
      try {
        const registrations = await navigator.serviceWorker.getRegistrations();
        for (const registration of registrations) {
          await registration.unregister();
        }
      } catch (e) {
        console.error('Service Worker unregistration failed:', e);
      }
    }
    
    // Clear Cache Storage
    if ('caches' in window) {
      try {
        const keys = await caches.keys();
        for (const key of keys) {
          await caches.delete(key);
        }
      } catch (e) {
        console.error('Cache deletion failed:', e);
      }
    }
    
    // Reload with cache buster
    const url = new URL(window.location.href);
    url.searchParams.set('clear-cache', Date.now().toString());
    window.location.href = url.toString();
  });
}
