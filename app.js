import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { accounts, accountForAlias } from "./accounts.js";
import { app, auth } from "./firebase-client.js";
import {
  confirmBorrower, getMember, getSlots, getStore, getStores, recordCirculation,
  saveItem, watchHistory, watchItems,
} from "./firestore-data.js";

const photoPositions = {drill: "0% 0%", hammer: "100% 0%", wrench: "0% 100%", tape: "100% 100%"};
const storePhotoCatalog = {
  workshop: {
    labels: {drill: "전동드릴", hammer: "망치", wrench: "몽키 스패너", tape: "줄자"},
  },
  garage: {
    cover: "images/lego-frozen.jpg",
    images: {
      drill: "images/lego-frozen.jpg",
      hammer: "images/lego-cinderella.jpg",
      wrench: "images/lego-ninjago.jpg",
      tape: "images/lego-starwars.jpg",
    },
    labels: {drill: "겨울왕국", hammer: "신데렐라", wrench: "닌자고", tape: "스타워즈"},
  },
  "school-lab": {
    cover: "images/board-rummikub.jpg",
    images: {
      drill: "images/board-bang.jpg",
      hammer: "images/board-rummikub.jpg",
      wrench: "images/board-uno.jpg",
      tape: "images/board-halligalli.jpg",
    },
    labels: {drill: "뱅!", hammer: "루미큐브", wrench: "우노", tape: "할리갈리"},
  },
};

function applyPhotoImage(element, imageUrl, fallbackPosition) {
  if (imageUrl) {
    element.style.backgroundImage = 'url("' + imageUrl + '")';
    element.style.backgroundSize = "contain";
    element.style.backgroundPosition = "center";
    element.style.backgroundColor = "#ffffff";
  } else {
    element.style.backgroundImage = "";
    element.style.backgroundSize = "";
    element.style.backgroundColor = "";
    element.style.backgroundPosition = fallbackPosition;
  }
}

function applyItemPhoto(element, storeId, photoKey) {
  const imageUrl = storePhotoCatalog[storeId]?.images?.[photoKey];
  applyPhotoImage(element, imageUrl, photoPositions[photoKey] ?? photoPositions.drill);
}

function applyStorePhoto(element, store) {
  const coverUrl = storePhotoCatalog[store.id]?.cover;
  applyPhotoImage(element, coverUrl, store.position ?? "0% 0%");
}

function renderPhotoOptions(storeId) {
  const photoSelect = byId("item-photo");
  if (!photoSelect) return;
  const labels = storePhotoCatalog[storeId]?.labels ?? storePhotoCatalog.workshop.labels;
  for (const option of photoSelect.options) {
    if (labels[option.value]) option.textContent = labels[option.value];
  }
}
const statusLabels = {available: "보관 중", in_use: "사용 중"};
const eventLabels = {checked_out: "사용 시작", returned: "정상 반납", wrong_slot: "다른 위치 스캔"};
const byId = (id) => document.getElementById(id);
const page = document.body.dataset.page;
const slotById = (id) => slots.find((slot) => slot.id === id);
let slots = [];
let items = [];
let activeStore;
let member;
let editItemId;
let actionPending = false;
let scanReady = false;
const pendingRequests = new Map();
let currentQrJob;
let activeFilter = "all";
let selectedItem;
let scanStep;
let checkedSlot;
let cameraStream;
let cameraFrame;
let barcodeDetector;
let scannerCanvas;
let scannerContext;
let cameraSession = 0;
let cameraResumeAt = 0;

function errorMessage(error) {
  if (!navigator.onLine || ["unavailable", "deadline-exceeded", "auth/network-request-failed"].includes(error.code)) {
    return "인터넷 연결을 확인한 뒤 다시 시도해 주세요.";
  }
  if (error.code === "permission-denied") return "이 작업을 할 권한이 없습니다. 계정과 매장을 확인해 주세요.";
  if (error.code?.startsWith("auth/")) return "로그인하지 못했습니다. 아이디와 비밀번호를 확인해 주세요.";
  return error.code ? "서버에서 처리하지 못했습니다. 잠시 후 다시 시도해 주세요." : error.message;
}

function setupLogin(onChange) {
  const button = byId("account-action");
  const status = byId("account-status");
  const dialog = byId("login-dialog");
  const password = byId("login-password");
  const form = byId("login-form");
  let revision = 0;
  byId("login-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => { password.value = ""; });
  button.addEventListener("click", async () => {
    if (!auth.currentUser) {
      byId("login-error").textContent = "";
      dialog.showModal();
      return;
    }
    try { await signOut(auth); }
    catch (error) { status.textContent = errorMessage(error); }
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const account = accountForAlias(byId("login-id").value);
    const errorBox = byId("login-error");
    if (!account) {
      errorBox.textContent = "로그인하지 못했습니다. 아이디와 비밀번호를 확인해 주세요.";
      return;
    }
    if (!account.email) {
      errorBox.textContent = "시연 로그인 계정이 연결되지 않았습니다.";
      return;
    }
    const submit = byId("login-submit");
    submit.disabled = true;
    errorBox.textContent = "로그인 중입니다.";
    try {
      await signInWithEmailAndPassword(auth, account.email, password.value);
      dialog.close();
    } catch (error) {
      errorBox.textContent = errorMessage(error);
    } finally {
      password.value = "";
      submit.disabled = false;
    }
  });
  onAuthStateChanged(auth, async (user) => {
    const current = ++revision;
    member = null;
    button.textContent = user ? "로그아웃" : "로그인";
    status.textContent = user ? "계정 권한을 확인하고 있습니다." : "";
    onChange();
    if (!user) return;
    try {
      const profile = await getMember(user.uid);
      if (revision !== current) return;
      if (profile) member = { ...profile, uid: user.uid };
      const alias = accounts.find((account) => account.email === user.email)?.alias;
      status.textContent = profile ? (alias || "로그인됨") : "이 계정에 시연 권한이 설정되지 않았습니다.";
      onChange();
    } catch (error) {
      if (revision === current) status.textContent = errorMessage(error);
    }
  });
}

function itemStatus(item) {
  return item.status ?? "available";
}

function renderStores(stores) {
  const grid = byId("store-grid");
  if (!grid) return;
  grid.replaceChildren();
  for (const store of stores) {
    const link = document.createElement("a");
    link.className = "store-card";
    link.href = "gallery.html?store=" + encodeURIComponent(store.id);
    const image = document.createElement("span");
    image.className = "store-photo";
    applyStorePhoto(image, store);
    const content = document.createElement("span");
    content.className = "store-card-copy";
    const eyebrow = document.createElement("span");
    eyebrow.className = "eyebrow";
    eyebrow.textContent = "물품 둘러보기";
    const name = document.createElement("strong");
    name.textContent = store.name;
    const category = document.createElement("span");
    category.textContent = store.category;
    content.append(eyebrow, name, category);
    link.append(image, content);
    grid.append(link);
  }
}

function renderGallery() {
  const gallery = byId("gallery");
  if (!gallery) return;
  const visible = items.filter((item) => activeFilter === "all" || itemStatus(item) === activeFilter);
  gallery.replaceChildren();
  if (!visible.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "아직 등록된 물품이 없습니다.";
    gallery.append(empty);
  }
  for (const item of visible) {
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "item-card";
    const image = document.createElement("span");
    image.className = "product-photo";
    applyItemPhoto(image, item.storeId ?? activeStore?.id, item.photoKey);
    const copy = document.createElement("span");
    copy.className = "item-card-copy";
    const name = document.createElement("strong");
    name.textContent = item.name;
    const status = document.createElement("span");
    status.className = "item-status " + itemStatus(item);
    status.textContent = statusLabels[itemStatus(item)];
    copy.append(name, status);
    tile.append(image, copy);
    tile.addEventListener("click", () => showDetail(item));
    gallery.append(tile);
  }
}

function showDetail(item, message = "") {
  selectedItem = item;
  checkedSlot = null;
  const detail = byId("detail");
  if (!detail.open) detail.showModal();
  renderDetail(message);
}

function renderDetail(message, {warning = false} = {}) {
  const item = selectedItem;
  const status = itemStatus(item);
  const homeSlot = slotById(item.homeSlotId);
  applyItemPhoto(byId("detail-photo"), item.storeId ?? activeStore?.id, item.photoKey);
  byId("detail-title").textContent = item.name;
  byId("detail-meta").textContent = statusLabels[status] + " · 지정 위치 " + (homeSlot?.label ?? "위치 미등록");
  if (message !== undefined) {
    const result = byId("detail-result");
    result.textContent = message;
    result.classList.toggle("is-warning", Boolean(warning && message));
  }
  byId("item-action").disabled = actionPending;
  byId("item-action").textContent = checkedSlot ? "반납 완료" : status === "available" ? "사용 시작" : "반납 위치 확인";
}

function isInAppBrowser() {
  return /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\/|BAND/i.test(navigator.userAgent ?? "");
}

function initJsQrScanner() {
  if (typeof window.jsQR !== "function") return false;
  if (!scannerCanvas) scannerCanvas = document.createElement("canvas");
  scannerContext = scannerCanvas.getContext("2d", {willReadFrequently: true});
  return Boolean(scannerContext);
}

async function initQrDecoder() {
  barcodeDetector = undefined;
  scannerContext = undefined;
  if ("BarcodeDetector" in window) {
    try {
      const supported = typeof BarcodeDetector.getSupportedFormats === "function"
        ? await BarcodeDetector.getSupportedFormats()
        : ["qr_code"];
      if (supported.includes("qr_code")) {
        barcodeDetector = new BarcodeDetector({formats: ["qr_code"]});
        return true;
      }
    } catch {}
  }
  return initJsQrScanner();
}

async function requestCameraStream() {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {facingMode: {ideal: "environment"}},
    });
  } catch (error) {
    if (error?.name === "NotAllowedError" || error?.name === "PermissionDeniedError" || error?.name === "SecurityError") {
      throw error;
    }
    return navigator.mediaDevices.getUserMedia({audio: false, video: true});
  }
}

function stopCamera() {
  cameraSession += 1;
  cameraResumeAt = 0;
  if (cameraFrame) cancelAnimationFrame(cameraFrame);
  cameraFrame = undefined;
  if (cameraStream) {
    cameraStream.getTracks().forEach((track) => track.stop());
    cameraStream = undefined;
  }
  barcodeDetector = undefined;
  scannerContext = undefined;
  const video = byId("qr-camera");
  if (video) video.srcObject = null;
}

async function startCamera() {
  stopCamera();
  const session = ++cameraSession;
  const video = byId("qr-camera");
  const status = byId("camera-status");
  if (!video || !status) return;
  if (!window.isSecureContext) {
    status.textContent = "보안 연결(HTTPS)에서만 카메라를 열 수 있습니다. 공개 HTTPS 주소로 접속하거나 QR 문자열을 직접 입력해 주세요.";
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    status.textContent = isInAppBrowser()
      ? "현재 앱 내 브라우저에서는 카메라를 열 수 없습니다. Safari 또는 Chrome에서 열어 주세요."
      : "현재 페이지에서는 카메라를 열 수 없습니다. QR 문자열을 직접 입력해 주세요.";
    return;
  }
  try {
    status.textContent = "카메라 권한을 확인하고 있습니다.";
    const stream = await requestCameraStream();
    if (session !== cameraSession) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    cameraStream = stream;
    video.muted = true;
    video.playsInline = true;
    video.setAttribute("playsinline", "");
    video.srcObject = cameraStream;
    await video.play();
    const decoderReady = await initQrDecoder();
    if (session !== cameraSession) return;
    if (!decoderReady) {
      status.textContent = "자동 QR 읽기 기능을 불러오지 못했습니다. 문자열을 직접 입력해 주세요.";
      stopCamera();
      return;
    }
    status.textContent = "QR 코드를 화면 안에 맞춰 주세요.";
    cameraFrame = requestAnimationFrame(() => scanCamera(session));
  } catch (error) {
    if (session !== cameraSession) return;
    stopCamera();
    if (error?.name === "NotAllowedError" || error?.name === "PermissionDeniedError") {
      status.textContent = isInAppBrowser()
        ? "앱 내 브라우저에서 카메라 권한이 차단됐을 수 있습니다. Safari 또는 Chrome에서 열거나 권한을 허용해 주세요."
        : "카메라 권한을 허용하면 QR을 스캔할 수 있습니다. 권한을 거부했다면 브라우저 설정에서 허용한 뒤 다시 눌러 주세요.";
    } else if (error?.name === "NotFoundError") {
      status.textContent = "사용할 카메라를 찾지 못했습니다. QR 문자열을 직접 입력해 주세요.";
    } else if (error?.name === "NotReadableError") {
      status.textContent = "다른 앱에서 카메라를 사용 중이거나 접근할 수 없습니다. 잠시 후 다시 시도하거나 직접 입력해 주세요.";
    } else if (error?.name === "OverconstrainedError") {
      status.textContent = "카메라 설정을 맞추지 못했습니다. 카메라 다시 열기를 누르거나 직접 입력해 주세요.";
    } else if (error?.name === "SecurityError") {
      status.textContent = "보안 정책으로 카메라를 열 수 없습니다. Safari 또는 Chrome의 HTTPS 페이지에서 접속해 주세요.";
    } else {
      const code = error?.name ? " (" + error.name + ")" : "";
      status.textContent = isInAppBrowser()
        ? "앱 내 브라우저에서 카메라를 시작하지 못했습니다" + code + ". Safari 또는 Chrome에서 열어 주세요."
        : "카메라를 시작하지 못했습니다" + code + ". QR 문자열을 직접 입력해 주세요.";
    }
  }
}

async function scanCamera(session) {
  if (session !== cameraSession || !cameraStream) return;
  if (actionPending || Date.now() < cameraResumeAt) {
    cameraFrame = requestAnimationFrame(() => scanCamera(session));
    return;
  }
  const video = byId("qr-camera");
  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
    cameraFrame = requestAnimationFrame(() => scanCamera(session));
    return;
  }
  let value;
  try {
    if (barcodeDetector) {
      try {
        const results = await barcodeDetector.detect(video);
        if (session !== cameraSession) return;
        value = results[0]?.rawValue;
      } catch {
        if (session !== cameraSession) return;
        barcodeDetector = undefined;
        if (initJsQrScanner()) {
          cameraFrame = requestAnimationFrame(() => scanCamera(session));
          return;
        }
        throw new Error("QR detector failed");
      }
    } else if (scannerContext && scannerCanvas) {
      const maxWidth = 640;
      const scale = video.videoWidth > maxWidth ? maxWidth / video.videoWidth : 1;
      scannerCanvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      scannerCanvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      scannerContext.drawImage(video, 0, 0, scannerCanvas.width, scannerCanvas.height);
      const frame = scannerContext.getImageData(0, 0, scannerCanvas.width, scannerCanvas.height);
      value = window.jsQR(frame.data, frame.width, frame.height, {inversionAttempts: "attemptBoth"})?.data;
    }
  } catch {
    if (session !== cameraSession) return;
    byId("camera-status").textContent = "QR을 읽지 못했습니다. 카메라를 다시 맞추거나 문자열을 직접 입력해 주세요.";
    stopCamera();
    return;
  }
  if (value) {
    const handled = await processGalleryQr(value);
    if (session !== cameraSession || !cameraStream) return;
    if (!handled) cameraResumeAt = Date.now() + 1500;
  }
  cameraFrame = requestAnimationFrame(() => scanCamera(session));
}
function openQr(step, {keepCamera = false} = {}) {
  scanStep = step;
  const forSlot = step === "return-slot";
  const examples = byId("qr-examples");
  byId("qr-title").textContent = forSlot ? "반납 위치 QR 스캔" : "물품 QR 스캔";
  byId("qr-value").value = "";
  byId("qr-error").textContent = "";
  byId("qr-error").classList.remove("is-warning");
  examples.replaceChildren();
  const entries = forSlot ? slots.map((slot) => [slot.id, slot.label]) :
    (step === "find" ? items : [selectedItem])
      .map((item) => [item.id, item.name]);
  for (const [id, label] of import.meta.env.VITE_FIREBASE_EMULATORS === "true" ? entries : []) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label + " 예시";
    button.addEventListener("click", () => {
      byId("qr-value").value = "shelf:v1:" + (forSlot ? "slot" : "item") + ":" + id;
      byId("qr-value").focus();
    });
    examples.append(button);
  }
  const dialog = byId("qr-dialog");
  if (!dialog.open) dialog.showModal();
  if (keepCamera && cameraStream) {
    cameraResumeAt = Date.now() + 900;
    byId("camera-status").textContent = "물품 QR을 확인했습니다. 반납 위치 QR을 화면 안에 맞춰 주세요.";
    return;
  }
  byId("camera-status").textContent = "카메라를 열어 QR을 스캔합니다.";
  startCamera();
}

async function recordEvent(item, type, slotId = null) {
  if (!navigator.onLine) throw new Error("인터넷 연결을 확인한 뒤 다시 시도해 주세요.");
  const uid = member?.uid;
  if (!uid) throw new Error("로그인 후 다시 시도해 주세요.");
  const key = JSON.stringify([uid, activeStore.id, item.id, item.lastRequestId, type, slotId]);
  if (!pendingRequests.has(key)) pendingRequests.set(key, crypto.randomUUID());
  try {
    await recordCirculation(activeStore.id, item.id, uid, type, slotId, pendingRequests.get(key));
    pendingRequests.delete(key);
  } catch (error) {
    if (error.code === "permission-denied" || !error.code) pendingRequests.delete(key);
    throw error;
  }
}

async function processGalleryQr(value) {
  if (actionPending || !byId("qr-dialog").open) return false;
  const match = /^shelf:v1:(item|slot):([a-z0-9-]+)$/.exec(value.trim());
  actionPending = true;
  byId("qr-submit").disabled = true;
  try {
    if (!match) throw new Error("등록된 물품 또는 위치 QR 문자열을 입력해 주세요.");
    const [, kind, id] = match;
    if (scanStep === "return-slot") {
      const slot = kind === "slot" ? slotById(id) : undefined;
      if (!slot) throw new Error("이 매장에 등록된 반납 위치 QR을 입력해 주세요.");
      const isHome = id === selectedItem.homeSlotId;
      if (isHome) {
        checkedSlot = id;
        stopCamera();
        byId("qr-dialog").close();
        renderDetail("지정 위치가 맞습니다. 물품을 놓고 반납을 완료해 주세요.");
        return true;
      }
      const qrError = byId("qr-error");
      qrError.classList.remove("is-warning");
      qrError.textContent = "스캔 기록을 저장하고 있습니다.";
      await recordEvent(selectedItem, "wrong_slot", id);
      checkedSlot = null;
      const homeLabel = slotById(selectedItem.homeSlotId)?.label ?? "지정 위치";
      qrError.textContent = "오반납 경고: 지정 반납 위치는 " + homeLabel + "입니다. 올바른 위치 QR을 다시 스캔해 주세요.";
      qrError.classList.add("is-warning");
      byId("qr-value").value = "";
      byId("camera-status").textContent = "올바른 반납 위치(" + homeLabel + ") QR을 화면 안에 맞춰 주세요.";
      renderDetail("오반납 차단: 지정 반납 위치는 " + homeLabel + "입니다. (사용 중 상태 유지)", {warning: true});
      return false;
    }
    const item = kind === "item" ? items.find((entry) => entry.id === id) : undefined;
    if (!item) throw new Error("이 매장에 등록된 물품 QR을 입력해 주세요.");
    if (scanStep === "find") {
      stopCamera();
      byId("qr-dialog").close();
      showDetail(item);
      return true;
    }
    if (item.id !== selectedItem.id) throw new Error("선택한 물품의 QR을 입력해 주세요.");
    if (scanStep === "return-item") {
      openQr("return-slot", {keepCamera: true});
      return true;
    }
    byId("qr-error").textContent = "사용 시작을 저장하고 있습니다.";
    await recordEvent(item, "checked_out");
    stopCamera();
    byId("qr-dialog").close();
    renderDetail("사용 시작을 기록했습니다.");
    return true;
  } catch (error) {
    byId("qr-error").textContent = errorMessage(error);
    byId("camera-status").textContent = "QR을 확인하지 못했습니다. 다시 스캔하거나 문자열을 직접 입력해 주세요.";
    return false;
  } finally {
    actionPending = false;
    byId("qr-submit").disabled = false;
    if (byId("detail").open && selectedItem) renderDetail();
  }
}

function handleGalleryQr(event) {
  event.preventDefault();
  processGalleryQr(byId("qr-value").value);
}
async function setupGallery() {
  const storeId = new URLSearchParams(location.search).get("store");
  if (!storeId || !/^[a-z0-9-]{1,60}$/.test(storeId)) {
    location.replace("index.html");
    return;
  }
  setupLogin(() => {
    if (!member) {
      checkedSlot = null;
      if (byId("qr-dialog").open && scanStep !== "find") byId("qr-dialog").close();
    }
    if (byId("detail").open) renderDetail();
  });
  const [store, availableSlots] = await Promise.all([getStore(storeId), getSlots(storeId)]);
  if (!store) {
    byId("data-status").textContent = "등록된 매장을 찾을 수 없습니다.";
    return;
  }
  activeStore = store;
  slots = availableSlots;
  byId("store-name").textContent = activeStore.name;
  byId("store-category").textContent = activeStore.category;
  byId("gallery-title").textContent = activeStore.name;
  watchItems(storeId, (entries, fromCache) => {
    if (fromCache && !entries.length && !scanReady) return;
    scanReady = true;
    items = entries;
    byId("scan").disabled = false;
    byId("data-status").textContent = fromCache ? "서버에 연결 중입니다. 이전에 받은 물품 정보를 표시합니다." : "";
    renderGallery();
    if (!byId("detail").open) return;
    const latest = items.find((item) => item.id === selectedItem.id);
    if (!latest) return byId("detail").close();
    if (latest.status !== selectedItem.status && !actionPending) checkedSlot = null;
    selectedItem = latest;
    renderDetail();
  }, (error) => { byId("data-status").textContent = errorMessage(error); });
  byId("scan").addEventListener("click", () => openQr("find"));
  byId("qr-form").addEventListener("submit", handleGalleryQr);
  byId("qr-dialog").addEventListener("close", () => {
    if (!byId("qr-dialog").open) stopCamera();
  });
  byId("retry-camera").addEventListener("click", startCamera);
  byId("item-action").addEventListener("click", async () => {
    if (actionPending) return;
    if (!auth.currentUser) {
      byId("login-error").textContent = "";
      byId("login-dialog").showModal();
      return;
    }
    if (!member || (member.role === "manager" && member.storeId !== activeStore.id)) {
      renderDetail("이 매장에서 대여·반납할 수 있는 계정으로 로그인해 주세요.");
      return;
    }
    if (itemStatus(selectedItem) === "available" && !checkedSlot) {
      openQr("checkout-item");
      return;
    }
    actionPending = true;
    renderDetail(checkedSlot ? "반납을 저장하고 있습니다." : "대여 계정을 확인하고 있습니다.");
    try {
      if (checkedSlot) {
        await recordEvent(selectedItem, "returned", checkedSlot);
        checkedSlot = null;
        renderDetail("반납이 완료됐습니다.");
      } else {
        await confirmBorrower(activeStore.id, selectedItem.id, member.uid);
        if (member && byId("detail").open) openQr("return-item");
      }
    } catch (error) {
      renderDetail(errorMessage(error));
    } finally {
      actionPending = false;
      renderDetail();
    }
  });
  byId("close-detail").addEventListener("click", () => byId("detail").close());
  byId("close-qr").addEventListener("click", () => byId("qr-dialog").close());
  document.querySelectorAll("[data-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelector('[data-filter="' + activeFilter + '"]').setAttribute("aria-pressed", "false");
      activeFilter = button.dataset.filter;
      button.setAttribute("aria-pressed", "true");
      renderGallery();
    });
  });
  window.addEventListener("offline", () => {
    byId("data-status").textContent = "오프라인입니다. 대여·반납을 저장할 수 없습니다.";
  });
}

function readPrintSettings() {
  const number = (name, fallback) => {
    const value = Number(document.querySelector('[data-print-setting="' + name + '"]').value);
    return Number.isFinite(value) ? value : fallback;
  };
  return {
    columns: Math.min(6, Math.max(1, Math.round(number("columns", 3)))),
    rows: Math.min(12, Math.max(1, Math.round(number("rows", 8)))),
    margin: Math.min(30, Math.max(0, number("margin", 8))),
    sideMargin: Math.min(30, Math.max(0, number("side-margin", 8))),
    gapX: Math.min(15, Math.max(0, number("gap-x", 2))),
    gapY: Math.min(15, Math.max(0, number("gap-y", 2))),
  };
}

function renderPrintQuantities() {
  const container = byId("print-quantities");
  container.replaceChildren();
  const itemGroup = document.createElement("section");
  itemGroup.className = "print-quantity-group";
  const itemHeading = document.createElement("h3");
  itemHeading.textContent = "물품 QR";
  itemGroup.append(itemHeading);
  for (const item of items) {
    const slot = slotById(item.homeSlotId);
    itemGroup.append(createQuantityRow(
      "item",
      item.id,
      item.name,
      (slot?.label ?? "위치 미등록") + " · 물품 QR",
    ));
  }
  const slotGroup = document.createElement("section");
  slotGroup.className = "print-quantity-group";
  const slotHeading = document.createElement("h3");
  slotHeading.textContent = "반납 위치 QR";
  slotGroup.append(slotHeading);
  for (const slot of slots) {
    slotGroup.append(createQuantityRow("slot", slot.id, slot.label, "반납 위치 QR"));
  }
  container.append(itemGroup, slotGroup);
}

function createQuantityRow(kind, id, label, note) {
  const row = document.createElement("label");
  row.className = "print-quantity-row";
  const copy = document.createElement("span");
  copy.className = "print-quantity-copy";
  const name = document.createElement("strong");
  name.textContent = label;
  const detail = document.createElement("span");
  detail.textContent = note;
  copy.append(name, detail);
  const quantity = document.createElement("input");
  quantity.type = "number";
  quantity.min = "0";
  quantity.max = "100";
  quantity.step = "1";
  quantity.value = "1";
  quantity.setAttribute("aria-label", label + " 인쇄 수량");
  quantity.dataset.printKind = kind;
  quantity.dataset.printId = id;
  quantity.addEventListener("input", updatePrintSummary);
  row.append(copy, quantity);
  return row;
}

function collectPrintLabels() {
  const labels = [];
  for (const input of document.querySelectorAll("[data-print-kind]")) {
    const quantity = Math.min(100, Math.max(0, Math.floor(Number(input.value) || 0)));
    const kind = input.dataset.printKind;
    const id = input.dataset.printId;
    const item = items.find((entry) => entry.id === id);
    const slot = slotById(id);
    if ((kind === "item" && !item) || (kind === "slot" && !slot)) continue;
    const store = activeStore;
    const label = kind === "item" ? item.name : slot.label;
    const subtitle = kind === "item"
      ? store.name + " · " + (slotById(item.homeSlotId)?.label ?? "위치 미등록")
      : store.name + " · 반납 위치";
    for (let copy = 0; copy < quantity; copy += 1) {
      labels.push({
        payload: "shelf:v1:" + kind + ":" + id,
        name: label,
        subtitle,
      });
    }
  }
  return labels;
}

function createPrintPage(labels, settings) {
  const page = document.createElement("div");
  page.className = "print-page";
  page.style.setProperty("--sheet-columns", settings.columns);
  page.style.setProperty("--sheet-rows", settings.rows);
  page.style.setProperty("--sheet-margin", settings.margin + "mm");
  page.style.setProperty("--sheet-side-margin", settings.sideMargin + "mm");
  page.style.setProperty("--sheet-gap-x", settings.gapX + "mm");
  page.style.setProperty("--sheet-gap-y", settings.gapY + "mm");
  for (const label of labels) {
    const cell = document.createElement("article");
    cell.className = "sticker-label";
    const name = document.createElement("strong");
    name.className = "sticker-name";
    name.textContent = label.name;
    const code = document.createElement("div");
    code.className = "sticker-qr";
    const subtitle = document.createElement("span");
    subtitle.className = "sticker-subtitle";
    subtitle.textContent = label.subtitle;
    cell.append(name, code, subtitle);
    page.append(cell);
    new QRCode(code, {
      text: label.payload,
      width: 220,
      height: 220,
      correctLevel: QRCode.CorrectLevel.M,
    });
  }
  return page;
}

function updatePrintSummary() {
  const labels = collectPrintLabels();
  const settings = readPrintSettings();
  const capacity = settings.columns * settings.rows;
  const pageCount = Math.ceil(labels.length / capacity);
  byId("print-summary-text").textContent =
    labels.length + "개 라벨 · " + pageCount + "장 · 한 장에 " + capacity + "칸";
  byId("print-batch").disabled = labels.length === 0;
  updateQrQuantitySummary();
  const preview = byId("print-preview");
  preview.replaceChildren();
  if (labels.length && typeof QRCode !== "undefined") {
    preview.append(createPrintPage(labels.slice(0, capacity), settings));
  }
}

function updateQrQuantitySummary() {
  const quantityInput = byId("qr-print-quantity");
  if (!quantityInput || !currentQrJob) return;
  const quantity = Math.min(100, Math.max(1, Math.floor(Number(quantityInput.value) || 1)));
  const capacity = readPrintSettings().columns * readPrintSettings().rows;
  const pages = Math.ceil(quantity / capacity);
  byId("qr-quantity-summary").textContent =
    quantity + "장 라벨 · " + pages + "페이지 · 한 장에 " + capacity + "칸";
}

function printStickerLabels(labels) {
  if (typeof QRCode === "undefined") {
    byId("admin-message").textContent = "QR 인쇄 기능을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.";
    return;
  }
  if (!labels.length) return;
  const settings = readPrintSettings();
  const capacity = settings.columns * settings.rows;
  const sheet = byId("print-sheet");
  sheet.replaceChildren();
  for (let start = 0; start < labels.length; start += capacity) {
    sheet.append(createPrintPage(labels.slice(start, start + capacity), settings));
  }
  window.addEventListener("afterprint", () => document.body.classList.remove("printing"), {once: true});
  document.body.classList.add("printing");
  window.print();
}

function printSelectedStickers() {
  printStickerLabels(collectPrintLabels());
}

function printCurrentQr() {
  if (!currentQrJob) return;
  const quantity = Math.min(100, Math.max(1, Math.floor(Number(byId("qr-print-quantity").value) || 1)));
  printStickerLabels(Array.from({length: quantity}, () => currentQrJob));
}
function setupAdmin() {
  const panel = byId("admin-content");
  const message = byId("admin-message");
  const access = byId("data-status");
  const form = byId("item-form");
  let stopItems;
  let stopHistory;
  let session = 0;
  let history = [];
  setupLogin(async () => {
    const version = ++session;
    stopItems?.();
    stopHistory?.();
    panel.hidden = true;
    if (byId("qr-dialog").open) byId("qr-dialog").close();
    items = [];
    history = [];
    byId("admin-history").replaceChildren();
    if (member?.role !== "manager") {
      access.textContent = "담당 매장 관리자 계정으로 로그인해 주세요.";
      return;
    }
    access.textContent = "담당 매장을 불러오고 있습니다.";
    try {
      const storeId = member.storeId;
      const [store, availableSlots] = await Promise.all([getStore(storeId), getSlots(storeId)]);
      if (version !== session) return;
      if (!store) throw new Error("담당 매장 정보를 찾을 수 없습니다.");
      activeStore = store;
      slots = availableSlots;
      message.textContent = "";
      byId("admin-store").textContent = store.name;
      renderAdmin();
      resetItemForm();
      panel.hidden = false;
      access.textContent = "";
      stopItems = watchItems(storeId, (entries, fromCache) => {
        if (version !== session || fromCache) return;
        items = entries;
        renderAdminItems();
        renderPrintQuantities();
        updatePrintSummary();
        renderHistory(history);
      }, (error) => { access.textContent = errorMessage(error); });
      stopHistory = watchHistory(storeId, (entries) => {
        if (version !== session) return;
        history = entries;
        renderHistory(history);
      }, (error) => { access.textContent = errorMessage(error); });
    } catch (error) {
      if (version === session) access.textContent = errorMessage(error);
    }
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (member?.role !== "manager" || panel.hidden || form.querySelector("fieldset").disabled) return;
    const name = byId("item-name").value.trim();
    const photoKey = byId("item-photo").value;
    const homeSlotId = byId("item-slot").value;
    if (!name || !slotById(homeSlotId)) return;
    const controls = form.querySelector("fieldset");
    const editing = editItemId;
    const version = session;
    controls.disabled = true;
    message.textContent = "물품을 저장하고 있습니다.";
    try {
      if (!navigator.onLine) throw new Error("인터넷에 연결한 뒤 다시 시도해 주세요.");
      const id = await saveItem(activeStore.id, editing, { name, homeSlotId, photoKey });
      if (version !== session) return;
      resetItemForm();
      message.textContent = editing ? "물품 정보를 수정했습니다." : "물품을 등록했습니다. QR 라벨을 인쇄해 부착하세요.";
      if (!editing) issueQr("item", id, name, homeSlotId);
    } catch (error) {
      if (version === session) message.textContent = errorMessage(error);
    } finally {
      controls.disabled = false;
    }
  });
  byId("item-cancel").addEventListener("click", resetItemForm);
  byId("close-qr").addEventListener("click", () => byId("qr-dialog").close());
  byId("print-qr").addEventListener("click", printCurrentQr);
  byId("qr-print-quantity").addEventListener("input", updateQrQuantitySummary);
  byId("print-batch").addEventListener("click", printSelectedStickers);
  document.querySelectorAll("[data-print-setting]").forEach((input) => input.addEventListener("input", updatePrintSummary));
  window.addEventListener("offline", () => {
    access.textContent = "오프라인입니다. 변경 사항을 저장할 수 없습니다.";
  });
  window.addEventListener("online", () => { if (!panel.hidden) access.textContent = ""; });
}

function resetItemForm() {
  editItemId = null;
  byId("item-form").reset();
  byId("item-slot").disabled = false;
  byId("item-submit").textContent = "물품 등록";
  byId("item-cancel").hidden = true;
}

function editItem(item) {
  if (byId("item-form").querySelector("fieldset").disabled) return;
  editItemId = item.id;
  byId("item-name").value = item.name;
  byId("item-photo").value = item.photoKey;
  byId("item-slot").value = item.homeSlotId;
  byId("item-slot").disabled = item.status === "in_use";
  byId("item-submit").textContent = "수정 저장";
  byId("item-cancel").hidden = false;
  byId("item-name").focus();
}

function renderHistory(events) {
  const rows = events.map((event) => {
    const row = document.createElement("li");
    const item = items.find((entry) => entry.id === event.itemId);
    const slot = slotById(event.slotId);
    row.textContent = [item?.name || event.itemId, eventLabels[event.type], slot?.label, event.userId,
      event.createdAt?.toDate().toLocaleString("ko-KR")].filter(Boolean).join(" · ");
    return row;
  });
  if (!rows.length) {
    const row = document.createElement("li");
    row.textContent = "저장된 기록이 없습니다.";
    rows.push(row);
  }
  byId("admin-history").replaceChildren(...rows);
}

function renderAdmin() {
  renderPhotoOptions(activeStore?.id);
  const slotSelect = byId("item-slot");
  slotSelect.replaceChildren();
  for (const slot of slots) {
    const option = document.createElement("option");
    option.value = slot.id;
    option.textContent = slot.label;
    slotSelect.append(option);
  }
  renderAdminItems();
  renderAdminSlots();
  renderPrintQuantities();
  updatePrintSummary();
}

function renderAdminItems() {
  const list = byId("admin-items");
  list.replaceChildren();
  for (const item of items) {
    const row = document.createElement("article");
    row.className = "admin-row";
    const description = document.createElement("span");
    description.className = "admin-row-copy";
    const name = document.createElement("strong");
    name.textContent = item.name;
    const slot = slotById(item.homeSlotId);
    const meta = document.createElement("span");
    meta.textContent = (slot?.label ?? "위치 미등록") + " · " + statusLabels[itemStatus(item)];
    description.append(name, meta);
    const button = document.createElement("button");
    button.className = "secondary-button";
    button.type = "button";
    button.textContent = "QR 발급";
    button.addEventListener("click", () => issueQr("item", item.id, item.name));
    const edit = document.createElement("button");
    edit.className = "secondary-button";
    edit.type = "button";
    edit.textContent = "수정";
    edit.addEventListener("click", () => editItem(item));
    const actions = document.createElement("div");
    actions.className = "admin-actions";
    actions.append(edit, button);
    row.append(description, actions);
    list.append(row);
  }
  if (!items.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "등록된 물품이 없습니다.";
    list.append(empty);
  }
}

function renderAdminSlots() {
  const list = byId("admin-slots");
  list.replaceChildren();
  for (const slot of slots) {
    const row = document.createElement("article");
    row.className = "admin-row";
    const description = document.createElement("strong");
    description.textContent = slot.label;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary-button";
    button.textContent = "QR 발급";
    button.addEventListener("click", () => issueQr("slot", slot.id, slot.label));
    row.append(description, button);
    list.append(row);
  }
}

function issueQr(kind, id, label, homeSlotId) {
  const dialog = byId("qr-dialog");
  const codeBox = byId("qr-code");
  const payload = "shelf:v1:" + kind + ":" + id;
  const store = activeStore;
  const item = kind === "item" ? items.find((entry) => entry.id === id) : undefined;
  const homeSlot = slotById(homeSlotId || item?.homeSlotId);
  currentQrJob = {
    payload,
    name: label,
    subtitle: kind === "item"
      ? store.name + " · " + (homeSlot?.label ?? "위치 미등록")
      : store.name + " · 반납 위치",
  };
  byId("qr-dialog-title").textContent = kind === "item" ? "물품 QR" : "보관 위치 QR";
  byId("qr-label-name").textContent = label;
  byId("qr-payload").textContent = payload;
  byId("qr-print-quantity").value = "1";
  byId("qr-error").textContent = "";
  updateQrQuantitySummary();
  codeBox.replaceChildren();
  if (typeof QRCode === "undefined") {
    byId("qr-error").textContent = "QR 발급 기능을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.";
  } else {
    new QRCode(codeBox, {text: payload, width: 220, height: 220, correctLevel: QRCode.CorrectLevel.M});
  }
  if (!dialog.open) dialog.showModal();
}
async function showStores() {
  const stores = await getStores();
  renderStores(stores);
  byId("data-status").textContent = stores.length ? "" : "등록된 매장이 없습니다.";
}

function showLoadError(error) {
  byId("data-status").textContent = errorMessage(error);
}

if (!app) {
  byId("data-status").textContent = "Firebase 연결 설정이 필요합니다.";
  if (byId("account-action")) byId("account-action").disabled = true;
} else {
  if (page === "stores") showStores().catch(showLoadError);
  if (page === "gallery") setupGallery().catch(showLoadError);
  if (page === "admin") setupAdmin();
}










