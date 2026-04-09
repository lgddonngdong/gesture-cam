// 手势识别：MediaPipe Tasks Vision（HandLandmarker）
// 纯前端本地推理，适合手机浏览器 + 公网静态部署（HTTPS）

import {
  FilesetResolver,
  HandLandmarker,
  DrawingUtils,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.20/vision_bundle.mjs";

const elVideo = document.getElementById("video");
const elCanvas = document.getElementById("overlay");
const elGesture = document.getElementById("gesture");
const elGestureDetail = document.getElementById("gestureDetail");
const elStatus = document.getElementById("status");

const btnStart = document.getElementById("btnStart");
const btnStop = document.getElementById("btnStop");
const btnFlip = document.getElementById("btnFlip");

let stream = null;
let running = false;
let facingMode = "user"; // "user" | "environment"
let handLandmarker = null;
let drawingUtils = null;
let rafId = null;

function setStatus(text) {
  elStatus.textContent = text;
}

function setGesture(name, detail = "") {
  elGesture.textContent = name ?? "—";
  elGestureDetail.textContent = detail ?? "";
}

function nowMs() {
  return performance.now();
}

function clamp01(x) {
  return Math.max(0, Math.min(1, x));
}

function distance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

// 依据关键点判定每根手指是否伸直（简化规则：指尖相对 PIP 的距离 & 方向）
function getFingerStates(landmarks) {
  // MediaPipe Hands: 0 wrist
  // Thumb: 1,2,3,4
  // Index: 5,6,7,8
  // Middle: 9,10,11,12
  // Ring: 13,14,15,16
  // Pinky: 17,18,19,20

  const wrist = landmarks[0];

  const thumb_tip = landmarks[4];
  const thumb_ip = landmarks[3];
  const thumb_mcp = landmarks[2];

  const idx_tip = landmarks[8];
  const idx_pip = landmarks[6];

  const mid_tip = landmarks[12];
  const mid_pip = landmarks[10];

  const ring_tip = landmarks[16];
  const ring_pip = landmarks[14];

  const pink_tip = landmarks[20];
  const pink_pip = landmarks[18];

  // 非大拇指：tip 比 pip 离手腕更远 => 伸直（经验规则）
  const indexExtended = distance(idx_tip, wrist) > distance(idx_pip, wrist) + 0.02;
  const middleExtended = distance(mid_tip, wrist) > distance(mid_pip, wrist) + 0.02;
  const ringExtended = distance(ring_tip, wrist) > distance(ring_pip, wrist) + 0.02;
  const pinkyExtended = distance(pink_tip, wrist) > distance(pink_pip, wrist) + 0.02;

  // 大拇指：tip 比 ip 离 mcp 更远 => 伸直（更适配横向）
  const thumbExtended = distance(thumb_tip, thumb_mcp) > distance(thumb_ip, thumb_mcp) + 0.015;

  return {
    thumb: thumbExtended,
    index: indexExtended,
    middle: middleExtended,
    ring: ringExtended,
    pinky: pinkyExtended,
  };
}

function classifyGesture(landmarks) {
  const s = getFingerStates(landmarks);
  const states = [s.thumb, s.index, s.middle, s.ring, s.pinky].map((v) => (v ? 1 : 0)).join("");

  // 张开手掌：五指都伸直
  if (s.thumb && s.index && s.middle && s.ring && s.pinky) {
    return { name: "张开手掌", score: 0.9, detail: `finger=${states}` };
  }

  // 握拳：除大拇指外都不伸直（容错：大拇指可伸可不伸）
  if (!s.index && !s.middle && !s.ring && !s.pinky) {
    return { name: "握拳", score: 0.85, detail: `finger=${states}` };
  }

  // V：食指&中指伸直，其它收拢（大拇指可选）
  if (s.index && s.middle && !s.ring && !s.pinky) {
    // 额外：食指和中指要分开一点
    const sep = distance(landmarks[8], landmarks[12]);
    const score = clamp01((sep - 0.06) / 0.06) * 0.2 + 0.75; // 0.75~0.95
    return { name: "V 手势", score, detail: `finger=${states}, sep=${sep.toFixed(3)}` };
  }

  // 点赞：大拇指伸直，其他收拢
  if (s.thumb && !s.index && !s.middle && !s.ring && !s.pinky) {
    // 额外：大拇指 tip 相对 wrist 的距离更远一点
    const d = distance(landmarks[4], landmarks[0]);
    const score = clamp01((d - 0.18) / 0.12) * 0.2 + 0.75; // 0.75~0.95
    return { name: "点赞", score, detail: `finger=${states}, d=${d.toFixed(3)}` };
  }

  return { name: "未识别", score: 0.0, detail: `finger=${states}` };
}

async function ensureModel() {
  if (handLandmarker) return;

  setStatus("加载模型中…（首次可能较慢）");
  const vision = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.20/wasm"
  );

  handLandmarker = await HandLandmarker.createFromOptions(vision, {
    baseOptions: {
      // 官方手部关键点模型（task file）
      modelAssetPath:
        "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
      delegate: "GPU",
    },
    runningMode: "VIDEO",
    numHands: 1,
    minHandDetectionConfidence: 0.5,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });

  drawingUtils = new DrawingUtils(elCanvas.getContext("2d"));
  setStatus("模型已就绪");
}

async function startCamera() {
  if (stream) return;

  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("当前浏览器不支持 getUserMedia");
  }

  const constraints = {
    audio: false,
    video: {
      facingMode,
      width: { ideal: 1280 },
      height: { ideal: 720 },
    },
  };

  stream = await navigator.mediaDevices.getUserMedia(constraints);
  elVideo.srcObject = stream;

  await elVideo.play();
}

function stopCamera() {
  if (rafId) cancelAnimationFrame(rafId);
  rafId = null;
  running = false;

  if (stream) {
    stream.getTracks().forEach((t) => t.stop());
    stream = null;
  }

  elVideo.srcObject = null;
  clearCanvas();
  setGesture("—", "");
  setStatus("已停止");
  updateButtons();
}

function updateButtons() {
  btnStart.disabled = running;
  btnStop.disabled = !running;
  btnFlip.disabled = running; // 简化：运行时不切换
}

function clearCanvas() {
  const ctx = elCanvas.getContext("2d");
  ctx.clearRect(0, 0, elCanvas.width, elCanvas.height);
}

function resizeCanvasToVideo() {
  const w = elVideo.videoWidth || 0;
  const h = elVideo.videoHeight || 0;
  if (w > 0 && h > 0) {
    elCanvas.width = w;
    elCanvas.height = h;
  }
}

async function loop() {
  if (!running) return;

  resizeCanvasToVideo();
  const ts = nowMs();

  const result = handLandmarker.detectForVideo(elVideo, ts);
  const ctx = elCanvas.getContext("2d");
  ctx.save();
  ctx.clearRect(0, 0, elCanvas.width, elCanvas.height);

  let gestureName = "未识别";
  let gestureDetail = "";

  if (result?.landmarks?.length) {
    const landmarks = result.landmarks[0];

    // 画骨架
    drawingUtils.drawConnectors(landmarks, HandLandmarker.HAND_CONNECTIONS, {
      color: "#2dd4bf",
      lineWidth: 3,
    });
    drawingUtils.drawLandmarks(landmarks, {
      color: "#7c5cff",
      lineWidth: 1,
      radius: 2,
    });

    const g = classifyGesture(landmarks);
    gestureName = g.name;
    gestureDetail = g.name === "未识别" ? g.detail : `置信≈${g.score.toFixed(2)} · ${g.detail}`;
  }

  ctx.restore();
  setGesture(gestureName, gestureDetail);

  rafId = requestAnimationFrame(loop);
}

async function start() {
  try {
    btnStart.disabled = true;
    setStatus("初始化中…");
    await ensureModel();
    await startCamera();
    running = true;
    updateButtons();
    setStatus("运行中（识别在本机完成）");
    rafId = requestAnimationFrame(loop);
  } catch (err) {
    console.error(err);
    setStatus(`启动失败：${err?.message ?? String(err)}`);
    running = false;
    updateButtons();
  }
}

btnStart.addEventListener("click", start);
btnStop.addEventListener("click", stopCamera);
btnFlip.addEventListener("click", () => {
  facingMode = facingMode === "user" ? "environment" : "user";
  setStatus(`已切换到 ${facingMode === "user" ? "前置" : "后置"}（点击“开始”）`);
});

// 初始状态
updateButtons();
setGesture("—", "");

