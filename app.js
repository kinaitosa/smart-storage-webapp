"use strict";

const stores = [
  {id: "workshop", name: "공유 공방 A", category: "공구와 작업 장비", slotLabels: ["A-01", "A-02"], position: "0% 0%"},
  {id: "garage", name: "레고 카페 B", category: "레고 블록과 조립 세트", slotLabels: ["B-01", "B-02"], position: "0% 100%"},
  {id: "school-lab", name: "보드게임 카페 C", category: "보드게임과 게임 구성품", slotLabels: ["C-01", "C-02"], position: "100% 0%"},
];
const photoPositions = {drill: "0% 0%", hammer: "100% 0%", wrench: "0% 100%", tape: "100% 100%"};
const statusLabels = {available: "보관 중", in_use: "사용 중"};
const eventLabels = {checked_out: "사용 시작", returned: "정상 반납", wrong_slot: "다른 위치 스캔"};
const inventoryKey = "shared-shelf-inventory-v2";
const legacyKey = "shared-shelf-preview-v1";
const byId = (id) => document.getElementById(id);
const page = document.body.dataset.page;
const storeFor = (id) => stores.find((store) => store.id === id);
const slotsFor = (store) => store.slotLabels.map((label, index) => ({
  id: store.id + "-slot-00" + (index + 1), label,
}));
const slotById = (id) => stores.flatMap(slotsFor).find((slot) => slot.id === id);
let inventory = loadInventory();
let activeStore;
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

function defaultItems() {
  const exampleByStore = [
    [
      ["전동드릴", "drill", 0], ["망치", "hammer", 1],
      ["몽키 스패너", "wrench", 0], ["줄자", "tape", 1],
    ],
    [
      ["전동 드라이버", "drill", 0], ["정비 망치", "hammer", 1],
      ["조절 렌치", "wrench", 0], ["줄자", "tape", 1],
    ],
    [
      ["실습용 전동드릴", "drill", 0], ["플라스틱 망치", "hammer", 1],
      ["몽키 스패너", "wrench", 0], ["줄자", "tape", 1],
    ],
  ];
  return stores.flatMap((store, storeIndex) => exampleByStore[storeIndex].map(([name, photo, slotIndex], itemIndex) => ({
    id: store.id + "-item-00" + (itemIndex + 1),
    storeId: store.id,
    name,
    homeSlotId: slotsFor(store)[slotIndex].id,
    photoKey: photo,
    status: "available",
    events: [],
  })));
}

function loadInventory() {
  try {
    const stored = localStorage.getItem(inventoryKey);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed.items)) return parsed;
    }
  } catch {}
  const initial = {items: defaultItems()};
  try {
    const legacy = JSON.parse(localStorage.getItem(legacyKey) ?? "{}");
    for (const item of initial.items.filter((entry) => entry.storeId === "workshop")) {
      const old = legacy[item.id.replace("workshop-", "")];
      if (old) {
        item.status = old.status ?? "available";
        item.events = Array.isArray(old.events) ? old.events : [];
      }
    }
    localStorage.setItem(inventoryKey, JSON.stringify(initial));
  } catch {}
  return initial;
}

function saveInventory() {
  try {
    localStorage.setItem(inventoryKey, JSON.stringify(inventory));
  } catch {
    throw new Error("브라우저 저장 공간에 기록하지 못했습니다.");
  }
}

function itemStatus(item) {
  return item.status ?? "available";
}

function renderStores() {
  const grid = byId("store-grid");
  if (!grid) return;
  grid.replaceChildren();
  for (const store of stores) {
    const link = document.createElement("a");
    link.className = "store-card";
    link.href = "gallery.html?store=" + encodeURIComponent(store.id);
    const image = document.createElement("span");
    image.className = "store-photo";
    image.style.backgroundPosition = store.position;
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

function setActiveStore() {
  activeStore = storeFor(new URLSearchParams(location.search).get("store"));
  if (!activeStore) {
    location.replace("index.html");
    return false;
  }
  return true;
}

function renderGallery() {
  const gallery = byId("gallery");
  if (!gallery) return;
  const visible = inventory.items.filter((item) =>
    item.storeId === activeStore.id && (activeFilter === "all" || itemStatus(item) === activeFilter));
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
    image.style.backgroundPosition = photoPositions[item.photoKey] ?? photoPositions.drill;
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

function renderDetail(message) {
  const item = selectedItem;
  const status = itemStatus(item);
  const homeSlot = slotById(item.homeSlotId);
  byId("detail-photo").style.backgroundPosition = photoPositions[item.photoKey] ?? photoPositions.drill;
  byId("detail-title").textContent = item.name;
  byId("detail-meta").textContent = statusLabels[status] + " · 지정 위치 " + (homeSlot?.label ?? "위치 미등록");
  byId("detail-result").textContent = message;
  byId("item-action").textContent = checkedSlot ? "반납 완료" : status === "available" ? "사용 시작" : "반납 위치 확인";
  const rows = (item.events ?? []).map(({type, slotId, createdAt}) => {
    const row = document.createElement("li");
    const slot = slotById(slotId);
    row.textContent = eventLabels[type] + (slot ? " · " + slot.label : "") + " · " +
      new Date(createdAt).toLocaleString("ko-KR", {dateStyle: "short", timeStyle: "short"});
    return row;
  });
  if (!rows.length) {
    const row = document.createElement("li");
    row.textContent = "저장된 기록이 없습니다.";
    rows.push(row);
  }
  byId("history").replaceChildren(...rows);
}

function isInAppBrowser() {
  return /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\/|BAND/i.test(navigator.userAgent ?? "");
}

function initJsQrScanner() {
  if (typeof jsQR !== "function") return false;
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
  if (Date.now() < cameraResumeAt) {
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
      value = jsQR(frame.data, frame.width, frame.height, {inversionAttempts: "attemptBoth"})?.data;
    }
  } catch {
    if (session !== cameraSession) return;
    byId("camera-status").textContent = "QR을 읽지 못했습니다. 카메라를 다시 맞추거나 문자열을 직접 입력해 주세요.";
    stopCamera();
    return;
  }
  if (value) {
    const handled = processGalleryQr(value);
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
  examples.replaceChildren();
  const entries = forSlot ? slotsFor(activeStore).map((slot) => [slot.id, slot.label]) :
    (step === "find" ? inventory.items.filter((item) => item.storeId === activeStore.id) : [selectedItem])
      .map((item) => [item.id, item.name]);
  for (const [id, label] of entries) {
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
function recordEvent(item, type, status, slotId = null) {
  const latest = loadInventory();
  const currentItem = latest.items.find((entry) => entry.id === item.id);
  const expectedStatus = type === "checked_out" ? "available" : "in_use";
  if (!currentItem || itemStatus(currentItem) !== expectedStatus) {
    inventory = latest;
    throw new Error("물품 상태가 변경됐습니다. 현재 상태를 다시 확인해 주세요.");
  }
  currentItem.status = status;
  currentItem.events = [{type, slotId, createdAt: new Date().toISOString()}, ...(currentItem.events ?? [])].slice(0, 10);
  inventory = latest;
  saveInventory();
  selectedItem = currentItem;
  renderGallery();
}

function processGalleryQr(value) {
  const match = /^shelf:v1:(item|slot):([a-z0-9-]+)$/.exec(value.trim());
  try {
    if (!match) throw new Error("등록된 물품 또는 위치 QR 문자열을 입력해 주세요.");
    const [, kind, id] = match;
    if (scanStep === "return-slot") {
      const slot = kind === "slot" ? slotsFor(activeStore).find((entry) => entry.id === id) : undefined;
      if (!slot) throw new Error("이 매장에 등록된 반납 위치 QR을 입력해 주세요.");
      const isHome = id === selectedItem.homeSlotId;
      if (isHome) {
        checkedSlot = id;
      } else {
        recordEvent(selectedItem, "wrong_slot", "in_use", id);
        checkedSlot = null;
      }
      stopCamera();
      byId("qr-dialog").close();
      renderDetail(isHome ? "지정 위치가 맞습니다. 물품을 놓고 반납을 완료해 주세요." :
        "지정 반납 위치는 " + slotById(selectedItem.homeSlotId)?.label + "입니다.");
      return true;
    }
    const item = kind === "item" ? inventory.items.find((entry) =>
      entry.id === id && entry.storeId === activeStore.id) : undefined;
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
    recordEvent(item, "checked_out", "in_use");
    stopCamera();
    byId("qr-dialog").close();
    renderDetail("사용 시작을 기록했습니다.");
    return true;
  } catch (error) {
    byId("qr-error").textContent = error.message;
    byId("camera-status").textContent = "QR을 확인하지 못했습니다. 다시 스캔하거나 문자열을 직접 입력해 주세요.";
    return false;
  }
}

function handleGalleryQr(event) {
  event.preventDefault();
  processGalleryQr(byId("qr-value").value);
}
function setupGallery() {
  if (!setActiveStore()) return;
  byId("store-name").textContent = activeStore.name;
  byId("store-category").textContent = activeStore.category;
  byId("gallery-title").textContent = activeStore.name;
  renderGallery();
  byId("scan").addEventListener("click", () => openQr("find"));
  byId("qr-form").addEventListener("submit", handleGalleryQr);
  byId("qr-dialog").addEventListener("close", () => {
    if (!byId("qr-dialog").open) stopCamera();
  });
  byId("retry-camera").addEventListener("click", startCamera);
  byId("item-action").addEventListener("click", () => {
    if (checkedSlot) {
      let message;
      try {
        recordEvent(selectedItem, "returned", "available", checkedSlot);
        message = "반납이 완료됐습니다.";
      } catch (error) {
        message = error.message;
      }
      checkedSlot = null;
      renderDetail(message);
      return;
    }
    openQr(itemStatus(selectedItem) === "available" ? "checkout-item" : "return-item");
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
  window.addEventListener("storage", (event) => {
    if (event.key !== inventoryKey && event.key !== null) return;
    inventory = loadInventory();
    renderGallery();
    if (byId("detail").open && selectedItem) {
      checkedSlot = null;
      selectedItem = inventory.items.find((item) => item.id === selectedItem.id) ?? selectedItem;
      renderDetail("현재 상태를 갱신했습니다.");
    }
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
  for (const item of inventory.items.filter((entry) => entry.storeId === activeStore.id)) {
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
  for (const slot of slotsFor(activeStore)) {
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
    const item = inventory.items.find((entry) => entry.id === id && entry.storeId === activeStore.id);
    const slot = slotById(id);
    if ((kind === "item" && !item) || (kind === "slot" && !slot)) continue;
    const store = storeFor(activeStore.id);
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
  const storeSelect = byId("admin-store");
  for (const store of stores) {
    const option = document.createElement("option");
    option.value = store.id;
    option.textContent = store.name;
    storeSelect.append(option);
  }
  const requestedStore = new URLSearchParams(location.search).get("store");
  if (storeFor(requestedStore)) storeSelect.value = requestedStore;
  activeStore = storeFor(storeSelect.value);
  storeSelect.addEventListener("change", () => {
    activeStore = storeFor(storeSelect.value);
    renderAdmin();
  });
  byId("item-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const name = byId("item-name").value.trim();
    const photoKey = byId("item-photo").value;
    const homeSlotId = byId("item-slot").value;
    if (!name || !slotById(homeSlotId)) return;
    const sequence = inventory.items.filter((item) => item.storeId === activeStore.id).length + 1;
    const item = {
      id: activeStore.id + "-item-" + String(sequence).padStart(3, "0"),
      storeId: activeStore.id,
      name,
      homeSlotId,
      photoKey,
      status: "available",
      events: [],
    };
    while (inventory.items.some((entry) => entry.id === item.id)) {
      const nextSequence = Number(item.id.slice(-3)) + 1;
      item.id = activeStore.id + "-item-" + String(nextSequence).padStart(3, "0");
    }
    inventory.items.push(item);
    try {
      saveInventory();
    } catch (error) {
      inventory.items.pop();
      byId("admin-message").textContent = error.message;
      return;
    }
    byId("item-name").value = "";
    byId("admin-message").textContent = "물품을 등록했습니다. QR 라벨을 인쇄해 부착하세요.";
    renderAdmin();
    issueQr("item", item.id, item.name);
  });
  byId("close-qr").addEventListener("click", () => byId("qr-dialog").close());
  byId("print-qr").addEventListener("click", printCurrentQr);
  byId("qr-print-quantity").addEventListener("input", updateQrQuantitySummary);
  byId("print-batch").addEventListener("click", printSelectedStickers);
  document.querySelectorAll("[data-print-setting]").forEach((input) => input.addEventListener("input", updatePrintSummary));
  renderAdmin();
}

function renderAdmin() {
  const slotSelect = byId("item-slot");
  slotSelect.replaceChildren();
  for (const slot of slotsFor(activeStore)) {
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
  const entries = inventory.items.filter((item) => item.storeId === activeStore.id);
  for (const item of entries) {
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
    row.append(description, button);
    list.append(row);
  }
  if (!entries.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "등록된 물품이 없습니다.";
    list.append(empty);
  }
}

function renderAdminSlots() {
  const list = byId("admin-slots");
  list.replaceChildren();
  for (const slot of slotsFor(activeStore)) {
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

function issueQr(kind, id, label) {
  const dialog = byId("qr-dialog");
  const codeBox = byId("qr-code");
  const payload = "shelf:v1:" + kind + ":" + id;
  const store = storeFor(activeStore.id);
  const item = kind === "item" ? inventory.items.find((entry) => entry.id === id) : undefined;
  const slot = slotById(id);
  const homeSlot = item ? slotById(item.homeSlotId) : undefined;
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
if (page === "stores") renderStores();
if (page === "gallery") setupGallery();
if (page === "admin") setupAdmin();










